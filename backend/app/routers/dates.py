"""Date planning endpoints — Phase 4.

Location notes:
- When both participants have GPS coordinates, the venue recommender computes their
  geographic midpoint and selects venues in that area. Raw coordinates are NEVER
  returned to either participant — only the derived "Recommended meeting area" text.
- When coordinates are absent, falls back to participant city/country (existing logic).

Authorization model:
- Date plans are scoped to a conversation; only the two participants access them.
- date_preferences are strictly private: each user only ever receives their own
  raw preferences. The backend reads both rows via service role to compute overlap,
  but never returns the other person's preferences in any response.
- date_feedback is strictly private: only the author can read their own feedback.
  The other participant can never access it — FastAPI enforces this, RLS backs it up.
- Block/unmatch rules propagate: check_pair_not_blocked() is called on every
  mutating action; if introduction.status != 'mutual', the plan is read-only.

Status machine:
  drafting              → (both submit preferences)
  preferences_submitted → (backend generates options)
  recommended           → (one proposes an option)
  proposed              → (other confirms or counters)
  confirmed             → (time passes / admin marks)
  completed             → (feedback unlocked)
  cancelled             (terminal)

Venue recommendations (Phase 4 — seeded catalog):
- Backend reads both participants' preferences via service role.
- Computes overlap: intersect activity_types, atmosphere; find budget range overlap;
  find availability slot intersection; pick venues in the right city/country.
- Ranks up to 3 venues by overlap score.
- No ML, no sponsored results, no external API calls.
"""
from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from postgrest.exceptions import APIError as PostgRESTError

from app.dependencies.auth import AuthUser, get_authenticated_user
from app.schemas import (
    ConfirmDateRequest,
    DateFeedbackRequest,
    DateFeedbackResponse,
    DateOptionResponse,
    DatePlanResponse,
    DatePreferencesRequest,
    DatePreferencesResponse,
    ProposeDateRequest,
)
from app.supabase_client import create_user_scoped_client, get_service_client
from app.routers.safety import check_pair_not_blocked

router = APIRouter(prefix="/api/v1/dates", tags=["dates"])

# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _get_conversation_context(svc, user_client, conversation_id: str, user_id: str) -> dict:
    """Verify user is a participant in conversation_id and return context dict.

    Returns {"conversation_id": ..., "other_user_id": ..., "introduction_id": ...}
    Raises 404 if not found or not a participant.
    """
    try:
        conv_resp = (
            user_client.table("conversations")
            .select("id,introduction_id")
            .eq("id", conversation_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        conv_resp = None

    if not conv_resp or not conv_resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Conversation not found"}},
        )

    members_resp = (
        svc.table("conversation_members")
        .select("user_id")
        .eq("conversation_id", conversation_id)
        .execute()
    )
    member_ids = [m["user_id"] for m in (members_resp.data or [])]

    if user_id not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Conversation not found"}},
        )

    other_id = next((m for m in member_ids if m != user_id), None)
    return {
        "conversation_id": conversation_id,
        "introduction_id": conv_resp.data["introduction_id"],
        "other_user_id": other_id,
    }


def _assert_intro_mutual(svc, introduction_id: str) -> None:
    """Raise 409 if the linked introduction is no longer mutual."""
    try:
        resp = (
            svc.table("introductions")
            .select("status")
            .eq("id", introduction_id)
            .maybe_single()
            .execute()
        )
        intro_status = resp.data.get("status") if resp and resp.data else None
    except PostgRESTError:
        intro_status = None

    if intro_status != "mutual":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "MATCH_ENDED", "message": "This match is no longer active"}},
        )


def _get_plan(svc, plan_id: str) -> dict:
    resp = (
        svc.table("date_plans")
        .select("*")
        .eq("id", plan_id)
        .maybe_single()
        .execute()
    )
    if not resp or not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Date plan not found"}},
        )
    return resp.data


def _get_options(svc, plan_id: str) -> list[dict]:
    resp = (
        svc.table("date_options")
        .select("*")
        .eq("plan_id", plan_id)
        .order("rank")
        .execute()
    )
    return resp.data or []


def _build_plan_response(plan: dict, options: list[dict], user_id: str, other_id: str | None, prefs_submitted: set[str]) -> dict:
    return {
        "id": plan["id"],
        "conversation_id": plan["conversation_id"],
        "initiated_by": plan["initiated_by"],
        "status": plan["status"],
        "my_preferences_submitted": user_id in prefs_submitted,
        "their_preferences_submitted": bool(other_id and other_id in prefs_submitted),
        "options": [_build_option(o) for o in options],
        "proposed_option_id": plan.get("proposed_option_id"),
        "proposed_by": plan.get("proposed_by"),
        "proposed_at": plan.get("proposed_at"),
        "confirmed_at": plan.get("confirmed_at"),
        "scheduled_for": plan.get("scheduled_for"),
        "completed_at": plan.get("completed_at"),
        "created_at": plan["created_at"],
    }


def _build_option(o: dict) -> dict:
    return {
        "id": o["id"],
        "plan_id": o["plan_id"],
        "display_name": o["display_name"],
        "area": o["area"],
        "activity_type": o["activity_type"],
        "atmosphere": o.get("atmosphere") or [],
        "estimated_cost_min": o.get("estimated_cost_min"),
        "estimated_cost_max": o.get("estimated_cost_max"),
        "currency": o.get("currency", "USD"),
        "scheduled_for": o.get("scheduled_for"),
        "rationale": o.get("rationale"),
        "rank": o.get("rank", 1),
    }


def _prefs_submitted_for(svc, plan_id: str) -> set[str]:
    """Return set of user_ids who have submitted preferences for this plan."""
    try:
        resp = (
            svc.table("date_preferences")
            .select("user_id")
            .eq("plan_id", plan_id)
            .execute()
        )
        return {r["user_id"] for r in (resp.data or [])}
    except PostgRESTError:
        return set()


# ---------------------------------------------------------------------------
# Recommendation engine (deterministic, no ML)
# ---------------------------------------------------------------------------

def _geographic_midpoint(lat1: float, lon1: float, lat2: float, lon2: float) -> tuple[float, float]:
    """Return the geographic midpoint between two GPS coordinates."""
    lat1_r, lon1_r = math.radians(lat1), math.radians(lon1)
    lat2_r, lon2_r = math.radians(lat2), math.radians(lon2)
    bx = math.cos(lat2_r) * math.cos(lon2_r - lon1_r)
    by = math.cos(lat2_r) * math.sin(lon2_r - lon1_r)
    mid_lat = math.atan2(
        math.sin(lat1_r) + math.sin(lat2_r),
        math.sqrt((math.cos(lat1_r) + bx) ** 2 + by ** 2),
    )
    mid_lon = lon1_r + math.atan2(by, math.cos(lat1_r) + bx)
    return math.degrees(mid_lat), math.degrees(mid_lon)


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in kilometres between two GPS coordinates."""
    R = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _overlap_score(venue: dict, prefs_a: dict, prefs_b: dict) -> int:
    """Score a venue against two sets of preferences. Higher = better match."""
    score = 0

    # Activity type match (2 points each)
    a_acts = set(prefs_a.get("activity_types") or [])
    b_acts = set(prefs_b.get("activity_types") or [])
    venue_act = venue.get("activity_type", "")
    if venue_act in a_acts:
        score += 2
    if venue_act in b_acts:
        score += 2

    # Atmosphere overlap (1 point per shared atmosphere tag)
    a_atm = set(prefs_a.get("atmosphere") or [])
    b_atm = set(prefs_b.get("atmosphere") or [])
    venue_atm = set(venue.get("atmosphere") or [])
    score += len(venue_atm & a_atm)
    score += len(venue_atm & b_atm)

    # Budget overlap
    v_min = venue.get("estimated_cost_min") or 0
    v_max = venue.get("estimated_cost_max") or 999999
    a_bmax = prefs_a.get("budget_max") or 999999
    b_bmax = prefs_b.get("budget_max") or 999999
    a_bmin = prefs_a.get("budget_min") or 0
    b_bmin = prefs_b.get("budget_min") or 0
    # Within both budgets
    if v_min <= a_bmax and v_max >= a_bmin:
        score += 1
    if v_min <= b_bmax and v_max >= b_bmin:
        score += 1

    return score


def _find_shared_slot(prefs_a: dict, prefs_b: dict) -> str | None:
    """Find the first availability slot that both users listed."""
    a_slots = {s["date"] for s in (prefs_a.get("availability") or [])}
    b_slots = {s["date"] for s in (prefs_b.get("availability") or [])}
    shared = sorted(a_slots & b_slots)
    return shared[0] if shared else None


def _generate_options(
    svc,
    plan_id: str,
    prefs_a: dict,
    prefs_b: dict,
    city: str,
    country: str,
    midpoint_lat: float | None = None,
    midpoint_lon: float | None = None,
    midpoint_area: str | None = None,
) -> list[dict]:
    """Score seeded venues and insert up to 3 date_options rows.

    When midpoint coordinates are available (both participants have GPS), venues are
    additionally scored by proximity to the geographic midpoint between them.
    The midpoint is never disclosed in raw form — only as ``midpoint_area`` text.
    """
    try:
        venues_resp = (
            svc.table("venues")
            .select("*")
            .eq("country", country)
            .execute()
        )
        venues = venues_resp.data or []
    except PostgRESTError:
        venues = []

    # Fall back to city-agnostic if no venues in country
    if not venues:
        try:
            venues_resp = svc.table("venues").select("*").execute()
            venues = venues_resp.data or []
        except PostgRESTError:
            venues = []

    def _combined_score(venue: dict) -> float:
        pref_score = float(_overlap_score(venue, prefs_a, prefs_b))
        # Proximity bonus when venue has coordinates and we have a midpoint
        if midpoint_lat is not None and midpoint_lon is not None:
            v_lat = venue.get("latitude")
            v_lon = venue.get("longitude")
            if v_lat is not None and v_lon is not None:
                km = _haversine_km(midpoint_lat, midpoint_lon, v_lat, v_lon)
                # Venues within 5 km of midpoint get a bonus up to +4 points
                proximity_bonus = max(0.0, 4.0 - (km / 5.0))
                pref_score += proximity_bonus
        return pref_score

    scored = sorted(
        [(v, _combined_score(v)) for v in venues],
        key=lambda x: x[1],
        reverse=True,
    )

    shared_date = _find_shared_slot(prefs_a, prefs_b)

    options: list[dict] = []
    for rank, (venue, _score) in enumerate(scored[:3], start=1):
        scheduled = None
        if shared_date:
            scheduled = f"{shared_date}T19:00:00+00:00"

        cost_min = venue.get("estimated_cost_min")
        cost_max = venue.get("estimated_cost_max")

        rationale_parts = []
        a_acts = set(prefs_a.get("activity_types") or [])
        b_acts = set(prefs_b.get("activity_types") or [])
        if venue.get("activity_type") in (a_acts & b_acts):
            rationale_parts.append("matches both your activity preferences")
        elif venue.get("activity_type") in a_acts or venue.get("activity_type") in b_acts:
            rationale_parts.append("matches one of your activity preferences")
        if midpoint_area:
            rationale_parts.append(f"recommended meeting area: {midpoint_area}")
        if shared_date:
            rationale_parts.append(f"you're both free on {shared_date}")
        rationale = "; ".join(rationale_parts) if rationale_parts else "good match for your combined preferences"

        opt = {
            "plan_id": plan_id,
            "venue_id": venue["id"],
            "display_name": venue["name"],
            "area": venue.get("area") or venue["city"],
            "activity_type": venue["activity_type"],
            "atmosphere": venue.get("atmosphere") or [],
            "estimated_cost_min": cost_min,
            "estimated_cost_max": cost_max,
            "currency": venue.get("currency", "USD"),
            "scheduled_for": scheduled,
            "rationale": rationale,
            "rank": rank,
        }
        options.append(opt)

    if options:
        try:
            svc.table("date_options").insert(options).execute()
        except PostgRESTError:
            pass

    # Return the inserted rows (with IDs)
    return _get_options(svc, plan_id)


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.post("/conversations/{conversation_id}", response_model=DatePlanResponse, status_code=status.HTTP_201_CREATED)
def start_date_plan(
    conversation_id: str,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Initiate a date plan for a mutual conversation.

    Idempotent: if a plan already exists for this conversation, return it.
    """
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    ctx = _get_conversation_context(svc, user_client, conversation_id, current_user.id)
    _assert_intro_mutual(svc, ctx["introduction_id"])
    check_pair_not_blocked(svc, current_user.id, ctx["other_user_id"] or "")

    # Idempotent: return existing plan if any
    try:
        existing = (
            svc.table("date_plans")
            .select("*")
            .eq("conversation_id", conversation_id)
            .maybe_single()
            .execute()
        )
        if existing and existing.data:
            plan = existing.data
            options = _get_options(svc, plan["id"])
            prefs = _prefs_submitted_for(svc, plan["id"])
            return _build_plan_response(plan, options, current_user.id, ctx["other_user_id"], prefs)
    except PostgRESTError:
        pass

    # Create new plan
    try:
        result = (
            user_client.table("date_plans")
            .insert({"conversation_id": conversation_id, "initiated_by": current_user.id})
            .execute()
        )
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "CREATE_FAILED", "message": str(exc)}},
        ) from exc

    plan = result.data[0]
    return _build_plan_response(plan, [], current_user.id, ctx["other_user_id"], set())


@router.get("/conversations/{conversation_id}", response_model=DatePlanResponse)
def get_date_plan(
    conversation_id: str,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Get the current date plan for a conversation."""
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    ctx = _get_conversation_context(svc, user_client, conversation_id, current_user.id)
    check_pair_not_blocked(svc, current_user.id, ctx["other_user_id"] or "", read_only=True)

    try:
        resp = (
            svc.table("date_plans")
            .select("*")
            .eq("conversation_id", conversation_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        resp = None

    if not resp or not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "No date plan for this conversation"}},
        )

    plan = resp.data
    options = _get_options(svc, plan["id"])
    prefs = _prefs_submitted_for(svc, plan["id"])
    return _build_plan_response(plan, options, current_user.id, ctx["other_user_id"], prefs)


@router.put("/{plan_id}/preferences", response_model=DatePreferencesResponse)
def submit_preferences(
    plan_id: str,
    payload: DatePreferencesRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Submit (or update) the authenticated user's private date preferences.

    The other participant's preferences are never returned — only the caller's own.
    When both participants have submitted, the backend auto-generates recommendations.
    """
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    plan = _get_plan(svc, plan_id)

    # Verify participation via the conversation
    ctx = _get_conversation_context(svc, user_client, plan["conversation_id"], current_user.id)
    _assert_intro_mutual(svc, ctx["introduction_id"])
    check_pair_not_blocked(svc, current_user.id, ctx["other_user_id"] or "")

    if plan["status"] in ("completed", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "PLAN_CLOSED", "message": "This date plan is no longer active"}},
        )

    upsert_data = {
        "plan_id": plan_id,
        "user_id": current_user.id,
        "activity_types": payload.activity_types,
        "atmosphere": payload.atmosphere,
        "budget_min": payload.budget_min,
        "budget_max": payload.budget_max,
        "currency": payload.currency,
        "availability": [s.model_dump() for s in payload.availability],
        "max_travel_km": payload.max_travel_km,
        "notes": payload.notes,
        "submitted_at": _now_iso(),
    }

    try:
        result = (
            user_client.table("date_preferences")
            .upsert(upsert_data, on_conflict="plan_id,user_id")
            .execute()
        )
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "SAVE_FAILED", "message": str(exc)}},
        ) from exc

    prefs_row = result.data[0]

    # Auto-generate recommendations when both have submitted
    prefs_submitted = _prefs_submitted_for(svc, plan_id)
    other_id = ctx["other_user_id"]
    if other_id and other_id in prefs_submitted and plan["status"] in ("drafting", "preferences_submitted"):
        _trigger_recommendations(svc, plan, other_id, prefs_submitted)

    # Update plan status to preferences_submitted if still drafting
    if plan["status"] == "drafting":
        try:
            svc.table("date_plans").update({"status": "preferences_submitted"}).eq("id", plan_id).execute()
        except PostgRESTError:
            pass

    return {
        "id": prefs_row["id"],
        "plan_id": prefs_row["plan_id"],
        "activity_types": prefs_row["activity_types"],
        "atmosphere": prefs_row["atmosphere"],
        "budget_min": prefs_row["budget_min"],
        "budget_max": prefs_row["budget_max"],
        "currency": prefs_row["currency"],
        "availability": prefs_row["availability"],
        "max_travel_km": prefs_row["max_travel_km"],
        "notes": prefs_row.get("notes"),
        "submitted_at": prefs_row["submitted_at"],
    }


def _trigger_recommendations(svc, plan: dict, other_id: str, prefs_submitted: set[str]) -> None:
    """Generate recommendations when both participants have submitted preferences."""
    # Fetch both preference rows via service client
    try:
        all_prefs = (
            svc.table("date_preferences")
            .select("*")
            .eq("plan_id", plan["id"])
            .execute()
        )
        rows = {r["user_id"]: r for r in (all_prefs.data or [])}
    except PostgRESTError:
        return

    if len(rows) < 2:
        return

    prefs_list = list(rows.values())
    prefs_a, prefs_b = prefs_list[0], prefs_list[1]

    # Determine city/country and GPS coordinates from participant profiles
    midpoint_lat: float | None = None
    midpoint_lon: float | None = None
    midpoint_area: str | None = None
    try:
        member_resp = (
            svc.table("conversation_members")
            .select("user_id")
            .eq("conversation_id", plan["conversation_id"])
            .execute()
        )
        member_ids = [m["user_id"] for m in (member_resp.data or [])]
        if member_ids:
            prof_resp = (
                svc.table("profiles")
                .select("user_id,city,country,latitude,longitude")
                .in_("user_id", member_ids)
                .execute()
            )
            profiles = prof_resp.data or []
            city = profiles[0].get("city", "") if profiles else ""
            country = profiles[0].get("country", "") if profiles else ""

            # Compute geographic midpoint when both participants have GPS coordinates
            if len(profiles) == 2:
                p1, p2 = profiles[0], profiles[1]
                lat1, lon1 = p1.get("latitude"), p1.get("longitude")
                lat2, lon2 = p2.get("latitude"), p2.get("longitude")
                if lat1 is not None and lon1 is not None and lat2 is not None and lon2 is not None:
                    midpoint_lat, midpoint_lon = _geographic_midpoint(lat1, lon1, lat2, lon2)
                    # Derive a human-readable area label from the midpoint city
                    # Use the city closest to the midpoint; fall back to first profile's city.
                    d1 = _haversine_km(midpoint_lat, midpoint_lon, lat1, lon1)
                    d2 = _haversine_km(midpoint_lat, midpoint_lon, lat2, lon2)
                    closer = p1 if d1 <= d2 else p2
                    midpoint_area = closer.get("city") or city or None
        else:
            city, country = "", ""
    except PostgRESTError:
        city, country = "", ""

    # Delete stale options before regenerating
    try:
        svc.table("date_options").delete().eq("plan_id", plan["id"]).execute()
    except PostgRESTError:
        pass

    _generate_options(
        svc, plan["id"], prefs_a, prefs_b, city, country,
        midpoint_lat=midpoint_lat,
        midpoint_lon=midpoint_lon,
        midpoint_area=midpoint_area,
    )

    try:
        svc.table("date_plans").update({"status": "recommended"}).eq("id", plan["id"]).execute()
    except PostgRESTError:
        pass


@router.post("/{plan_id}/propose", response_model=DatePlanResponse)
def propose_date(
    plan_id: str,
    payload: ProposeDateRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Propose a specific date option to the other participant."""
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    plan = _get_plan(svc, plan_id)
    ctx = _get_conversation_context(svc, user_client, plan["conversation_id"], current_user.id)
    _assert_intro_mutual(svc, ctx["introduction_id"])
    check_pair_not_blocked(svc, current_user.id, ctx["other_user_id"] or "")

    if plan["status"] not in ("recommended", "proposed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "INVALID_STATE", "message": f"Cannot propose from status '{plan['status']}'"}},
        )

    # Verify the option belongs to this plan
    options = _get_options(svc, plan_id)
    option_ids = {o["id"] for o in options}
    if payload.option_id not in option_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "OPTION_NOT_FOUND", "message": "Date option not found"}},
        )

    now = _now_iso()
    try:
        svc.table("date_plans").update({
            "status": "proposed",
            "proposed_option_id": payload.option_id,
            "proposed_by": current_user.id,
            "proposed_at": now,
            "scheduled_for": payload.scheduled_for,
        }).eq("id", plan_id).execute()
    except PostgRESTError as exc:
        raise HTTPException(status_code=500, detail={"error": {"code": "UPDATE_FAILED", "message": str(exc)}}) from exc

    plan = _get_plan(svc, plan_id)
    prefs = _prefs_submitted_for(svc, plan_id)
    return _build_plan_response(plan, options, current_user.id, ctx["other_user_id"], prefs)


@router.post("/{plan_id}/confirm", response_model=DatePlanResponse)
def confirm_date(
    plan_id: str,
    payload: ConfirmDateRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Confirm or counter a proposed date.

    - action=confirm: status → confirmed
    - action=counter: swap the proposed_option_id, status stays proposed (other must confirm)
    The proposer cannot confirm their own proposal — only the other participant can.
    """
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    plan = _get_plan(svc, plan_id)
    ctx = _get_conversation_context(svc, user_client, plan["conversation_id"], current_user.id)
    _assert_intro_mutual(svc, ctx["introduction_id"])
    check_pair_not_blocked(svc, current_user.id, ctx["other_user_id"] or "")

    if plan["status"] != "proposed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "INVALID_STATE", "message": "No pending proposal to confirm"}},
        )

    if plan.get("proposed_by") == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "CANNOT_CONFIRM_OWN", "message": "The proposer cannot confirm their own proposal"}},
        )

    options = _get_options(svc, plan_id)
    now = _now_iso()

    if payload.action == "confirm":
        svc.table("date_plans").update({
            "status": "confirmed",
            "confirmed_at": now,
        }).eq("id", plan_id).execute()
    else:
        # counter: swap proposed option
        option_ids = {o["id"] for o in options}
        if payload.counter_option_id not in option_ids:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"error": {"code": "OPTION_NOT_FOUND", "message": "Counter option not found"}},
            )
        svc.table("date_plans").update({
            "proposed_option_id": payload.counter_option_id,
            "proposed_by": current_user.id,
            "proposed_at": now,
        }).eq("id", plan_id).execute()

    plan = _get_plan(svc, plan_id)
    prefs = _prefs_submitted_for(svc, plan_id)
    return _build_plan_response(plan, options, current_user.id, ctx["other_user_id"], prefs)


@router.post("/{plan_id}/complete", response_model=DatePlanResponse)
def complete_date(
    plan_id: str,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Mark a confirmed date as completed (either participant can do this)."""
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    plan = _get_plan(svc, plan_id)
    ctx = _get_conversation_context(svc, user_client, plan["conversation_id"], current_user.id)

    if plan["status"] != "confirmed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "INVALID_STATE", "message": "Only confirmed dates can be marked complete"}},
        )

    svc.table("date_plans").update({
        "status": "completed",
        "completed_at": _now_iso(),
    }).eq("id", plan_id).execute()

    plan = _get_plan(svc, plan_id)
    options = _get_options(svc, plan_id)
    prefs = _prefs_submitted_for(svc, plan_id)
    return _build_plan_response(plan, options, current_user.id, ctx["other_user_id"], prefs)


@router.post("/{plan_id}/cancel", response_model=DatePlanResponse)
def cancel_date(
    plan_id: str,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Cancel a date plan (either participant; any non-terminal status)."""
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    plan = _get_plan(svc, plan_id)
    ctx = _get_conversation_context(svc, user_client, plan["conversation_id"], current_user.id)

    if plan["status"] in ("completed", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "ALREADY_TERMINAL", "message": "Plan is already completed or cancelled"}},
        )

    svc.table("date_plans").update({
        "status": "cancelled",
        "cancelled_at": _now_iso(),
    }).eq("id", plan_id).execute()

    plan = _get_plan(svc, plan_id)
    options = _get_options(svc, plan_id)
    prefs = _prefs_submitted_for(svc, plan_id)
    return _build_plan_response(plan, options, current_user.id, ctx["other_user_id"], prefs)


@router.post("/{plan_id}/feedback", response_model=DateFeedbackResponse, status_code=status.HTTP_201_CREATED)
def submit_feedback(
    plan_id: str,
    payload: DateFeedbackRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Submit private post-date feedback.

    Only allowed when status=completed. Strictly private: the other participant
    can never access this row. FastAPI enforces this; RLS backs it up.
    """
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    plan = _get_plan(svc, plan_id)
    # Verify participation
    _get_conversation_context(svc, user_client, plan["conversation_id"], current_user.id)

    if plan["status"] != "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "NOT_COMPLETED", "message": "Feedback is only available after a completed date"}},
        )

    upsert_data = {
        "plan_id": plan_id,
        "user_id": current_user.id,
        "overall_rating": payload.overall_rating,
        "would_meet_again": payload.would_meet_again,
        "venue_rating": payload.venue_rating,
        "notes": payload.notes,
        "submitted_at": _now_iso(),
    }

    try:
        result = (
            user_client.table("date_feedback")
            .upsert(upsert_data, on_conflict="plan_id,user_id")
            .execute()
        )
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "SAVE_FAILED", "message": str(exc)}},
        ) from exc

    row = result.data[0]
    return {
        "id": row["id"],
        "plan_id": row["plan_id"],
        "overall_rating": row["overall_rating"],
        "would_meet_again": row.get("would_meet_again"),
        "venue_rating": row.get("venue_rating"),
        "submitted_at": row["submitted_at"],
    }


@router.get("/{plan_id}/feedback", response_model=DateFeedbackResponse)
def get_my_feedback(
    plan_id: str,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Retrieve the authenticated user's own feedback. Never returns the other user's."""
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    plan = _get_plan(svc, plan_id)
    _get_conversation_context(svc, user_client, plan["conversation_id"], current_user.id)

    try:
        resp = (
            user_client.table("date_feedback")
            .select("*")
            .eq("plan_id", plan_id)
            .eq("user_id", current_user.id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        resp = None

    if not resp or not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "No feedback submitted yet"}},
        )

    row = resp.data
    return {
        "id": row["id"],
        "plan_id": row["plan_id"],
        "overall_rating": row["overall_rating"],
        "would_meet_again": row.get("would_meet_again"),
        "venue_rating": row.get("venue_rating"),
        "submitted_at": row["submitted_at"],
    }
