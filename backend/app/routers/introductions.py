"""Introduction (curated match) endpoints.

Authorization model:
- A user can only retrieve introductions where they are user_a or user_b.
- A user can only submit a decision for themselves — identity from JWT, never from request body.
- their_decision is NEVER returned until mutual_at is set (mutual acceptance).
- IDOR/BOLA: every query filters by authenticated user_id.

RLS provides defense-in-depth:
- The introductions table has a policy: auth.uid() = user_a_id OR auth.uid() = user_b_id.
- Even if route logic had a bug, the DB would reject cross-user reads.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from app.dependencies.auth import AuthUser, get_authenticated_user
from app.schemas import DecisionRequest, IntroductionResponse, MatchProfileResponse
from app.supabase_client import create_user_scoped_client, get_service_client

router = APIRouter(prefix="/api/v1/introductions", tags=["introductions"])


def _age_from_dob(date_of_birth) -> int | None:
    """Compute age in years from a date_of_birth value (date, str, or None)."""
    if not date_of_birth:
        return None
    from datetime import date
    if isinstance(date_of_birth, str):
        try:
            date_of_birth = date.fromisoformat(date_of_birth)
        except ValueError:
            return None
    today = date.today()
    return today.year - date_of_birth.year - (
        (today.month, today.day) < (date_of_birth.month, date_of_birth.day)
    )


def _build_match_profile(profile: dict) -> dict:
    """Build the public-safe candidate profile for display in an introduction.

    Privacy rules enforced here:
    - No email, phone, exact DOB (age computed from DOB; DOB not returned)
    - Only suburb/city (no coordinates)
    - Professional: only employer_public = True fields
    - No linkedin_url, verification internals, or reports
    """
    raw_professional = profile.get("professional") or {}
    safe_professional: dict = {}
    if raw_professional:
        safe_professional["profession"] = raw_professional.get("profession")
        safe_professional["industry"] = raw_professional.get("industry")
        safe_professional["career_level"] = raw_professional.get("career_level")
        if raw_professional.get("employer_public"):
            safe_professional["employer"] = raw_professional.get("employer")
        safe_professional["education"] = raw_professional.get("education")
        # Remove None values; linkedin_url intentionally excluded
        safe_professional = {k: v for k, v in safe_professional.items() if v is not None}

    # Compute age from date_of_birth; never return the raw DOB
    age = profile.get("age") or _age_from_dob(profile.get("date_of_birth"))

    return {
        "user_id": profile.get("user_id"),
        "first_name": profile.get("first_name", ""),
        "age": age,
        "gender": profile.get("gender"),
        "city": profile.get("city"),
        "suburb": profile.get("suburb"),
        "country": profile.get("country"),
        "about": profile.get("about"),
        "relationship_intention": profile.get("relationship_intention"),
        "values": profile.get("values") or [],
        "interests": profile.get("interests") or [],
        "photos": profile.get("photos") or [],
        "professional": safe_professional or None,
    }


def _build_introduction_response(row: dict, current_user_id: str) -> dict:
    """Build an IntroductionResponse from an introduction row.

    Determines which participant is 'me' vs 'candidate' and enforces
    the privacy rule: their_decision is hidden until mutual.
    """
    is_user_a = row.get("user_a_id") == current_user_id

    if is_user_a:
        my_decision = row.get("decision_a")
        their_decision = row.get("decision_b")
        candidate_profile = row.get("candidate_profile") or {}
    else:
        my_decision = row.get("decision_b")
        their_decision = row.get("decision_a")
        candidate_profile = row.get("target_profile") or {}

    is_mutual = row.get("mutual_at") is not None

    # PRIVACY RULE: only expose their_decision when mutual
    safe_their_decision = their_decision if is_mutual else None

    compatibility_raw = row.get("compatibility") or {}

    return {
        "id": row.get("id"),
        "candidate": _build_match_profile(candidate_profile),
        "compatibility": {
            "overall": compatibility_raw.get("overall", 0),
            "values": compatibility_raw.get("values"),
            "relationship_goals": compatibility_raw.get("relationship_goals"),
            "family_intentions": compatibility_raw.get("family_intentions"),
            "lifestyle": compatibility_raw.get("lifestyle"),
            "location": compatibility_raw.get("location"),
            "interests": compatibility_raw.get("interests"),
            "strong_alignments": compatibility_raw.get("strong_alignments", []),
            "weak_alignments": compatibility_raw.get("weak_alignments", []),
        },
        "status": row.get("status"),
        "my_decision": my_decision,
        "their_decision": safe_their_decision,
        "introduced_at": row.get("introduced_at") or "",
        "expires_at": row.get("expires_at") or "",
        "mutual_at": row.get("mutual_at"),
    }


def _fetch_introduction_with_profiles(client, intro_id: str, user_id: str) -> dict | None:
    """Fetch an introduction row and join in both profiles."""
    from postgrest.exceptions import APIError as PostgRESTError

    # Fetch the introduction (user-scoped client; RLS enforces participant access)
    try:
        intro_resp = (
            client.table("introductions")
            .select("*")
            .eq("id", intro_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        return None

    if intro_resp is None or not intro_resp.data:
        return None

    intro = intro_resp.data

    # Verify this user is a participant (belt-and-suspenders beyond RLS)
    if intro.get("user_a_id") != user_id and intro.get("user_b_id") != user_id:
        return None

    # Fetch profiles for both participants using the service client so that
    # RLS (auth.uid() = user_id) doesn't block reading the other user's profile.
    user_a_id = intro["user_a_id"]
    user_b_id = intro["user_b_id"]

    service = get_service_client()
    profiles_resp = (
        service.table("profiles")
        .select("user_id,first_name,date_of_birth,gender,city,suburb,country,about,relationship_intention,values,interests,photos,professional")
        .in_("user_id", [user_a_id, user_b_id])
        .execute()
    )

    profiles_by_id = {p["user_id"]: p for p in (profiles_resp.data or [])}

    intro["target_profile"] = profiles_by_id.get(user_a_id, {})
    intro["candidate_profile"] = profiles_by_id.get(user_b_id, {})

    return intro


@router.get("/current")
def get_current_introduction(
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict | None:
    """Return the most recent active introduction for the authenticated user.

    Returns null if there is no current active introduction.
    """
    client = create_user_scoped_client(current_user.token)

    # Fetch active introductions where user is a participant
    response = (
        client.table("introductions")
        .select("*")
        .or_(f"user_a_id.eq.{current_user.id},user_b_id.eq.{current_user.id}")
        .eq("status", "active")
        .order("introduced_at", desc=True)
        .limit(1)
        .execute()
    )

    if not response.data:
        return None

    intro = response.data[0]
    intro_id = intro["id"]

    # Fetch with profiles
    full_intro = _fetch_introduction_with_profiles(client, intro_id, current_user.id)
    if not full_intro:
        return None

    return _build_introduction_response(full_intro, current_user.id)


@router.get("")
def list_introductions(
    current_user: AuthUser = Depends(get_authenticated_user),
) -> list[dict]:
    """Return all introductions for the authenticated user."""
    client = create_user_scoped_client(current_user.token)

    response = (
        client.table("introductions")
        .select("id")
        .or_(f"user_a_id.eq.{current_user.id},user_b_id.eq.{current_user.id}")
        .order("introduced_at", desc=True)
        .execute()
    )

    results = []
    for row in (response.data or []):
        full = _fetch_introduction_with_profiles(client, row["id"], current_user.id)
        if full:
            results.append(_build_introduction_response(full, current_user.id))

    return results


@router.get("/history")
def list_introduction_history(
    current_user: AuthUser = Depends(get_authenticated_user),
) -> list[dict]:
    """Return past (non-active) introductions."""
    client = create_user_scoped_client(current_user.token)

    response = (
        client.table("introductions")
        .select("id")
        .or_(f"user_a_id.eq.{current_user.id},user_b_id.eq.{current_user.id}")
        .not_.eq("status", "active")
        .order("introduced_at", desc=True)
        .execute()
    )

    results = []
    for row in (response.data or []):
        full = _fetch_introduction_with_profiles(client, row["id"], current_user.id)
        if full:
            results.append(_build_introduction_response(full, current_user.id))

    return results


@router.get("/{introduction_id}")
def get_introduction(
    introduction_id: str,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Return a specific introduction.

    Authorization: returns 404 if the authenticated user is not a participant,
    preventing IDOR/BOLA.
    """
    client = create_user_scoped_client(current_user.token)

    full = _fetch_introduction_with_profiles(client, introduction_id, current_user.id)

    if not full:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Introduction not found"}},
        )

    return _build_introduction_response(full, current_user.id)


@router.post("/{introduction_id}/decision")
def submit_decision(
    introduction_id: str,
    payload: DecisionRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Submit a private match decision for the authenticated user.

    Identity comes from the verified JWT — user cannot submit for someone else.
    The other party's decision remains private until mutual acceptance.
    """
    client = create_user_scoped_client(current_user.token)

    from postgrest.exceptions import APIError as PostgRESTError

    # Fetch the introduction (RLS enforces participation)
    try:
        intro_resp = (
            client.table("introductions")
            .select("id,user_a_id,user_b_id,decision_a,decision_b,status")
            .eq("id", introduction_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        intro_resp = None

    if intro_resp is None or not intro_resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Introduction not found"}},
        )

    intro = intro_resp.data

    # Verify participation (defense-in-depth)
    is_user_a = intro.get("user_a_id") == current_user.id
    is_user_b = intro.get("user_b_id") == current_user.id

    if not is_user_a and not is_user_b:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Introduction not found"}},
        )

    if intro.get("status") not in ("active",):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "DECISION_NOT_ALLOWED", "message": "Decision cannot be submitted for this introduction"}},
        )

    # Check if already decided
    existing_decision = intro.get("decision_a") if is_user_a else intro.get("decision_b")
    if existing_decision is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "ALREADY_DECIDED", "message": "Decision has already been submitted"}},
        )

    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).isoformat()

    # Determine new decision fields
    decision_field = "decision_a" if is_user_a else "decision_b"
    decided_at_field = "decided_by_a_at" if is_user_a else "decided_by_b_at"

    update_data: dict = {
        decision_field: payload.decision,
        decided_at_field: now,
    }

    # Check for mutual acceptance
    other_decision = intro.get("decision_b") if is_user_a else intro.get("decision_a")
    going_mutual = payload.decision == "interested" and other_decision == "interested"
    if going_mutual:
        update_data["status"] = "mutual"
        update_data["mutual_at"] = now
    elif payload.decision == "not_interested":
        update_data["status"] = "declined"

    # Perform the update
    update_resp = (
        client.table("introductions")
        .update(update_data)
        .eq("id", introduction_id)
        .execute()
    )

    if not update_resp.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "UPDATE_FAILED", "message": "Failed to record decision"}},
        )

    # On mutual match: idempotently create the conversation (system operation)
    if going_mutual:
        from app.routers.conversations import ensure_conversation_for_introduction
        try:
            ensure_conversation_for_introduction(introduction_id)
        except Exception:
            # Non-fatal: conversation creation failure does not roll back the decision.
            # The conversation can be created retroactively.
            pass

    # Fetch profiles to build full response
    full = _fetch_introduction_with_profiles(client, introduction_id, current_user.id)
    if not full:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "FETCH_FAILED", "message": "Failed to retrieve updated introduction"}},
        )

    return _build_introduction_response(full, current_user.id)
