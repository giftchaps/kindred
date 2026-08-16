"""Membership endpoints.

Member-facing:
  GET  /api/v1/membership/plans      — public plan catalog with localized prices
  GET  /api/v1/membership/me         — authenticated user's current membership + entitlements

Admin-facing (require_admin_role):
  POST /api/v1/membership/beta/grant  — grant founding-beta override to a user
  POST /api/v1/membership/beta/revoke — revoke founding-beta override

Security:
  - Plan catalog is public-readable (no auth required for plan list).
  - /me uses the authenticated user's JWT — user_id comes from JWT, never payload.
  - Admin endpoints enforce require_admin_role (403 for non-admins).
  - Membership state can only be changed by admin/service role.
  - No Stripe fields are exposed; billing columns exist but are null during beta.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from postgrest.exceptions import APIError as PostgRESTError

from app.dependencies.auth import AuthUser, get_authenticated_user
from app.routers.admin import require_admin_role, _write_audit_log
from app.schemas import (
    BetaAccessGrantRequest,
    BetaAccessRevokeRequest,
    PlanResponse,
    PlanPriceResponse,
    UserMembershipResponse,
)
from app.services.entitlements import get_entitlements
from app.supabase_client import get_service_client

router = APIRouter(prefix="/api/v1/membership", tags=["membership"])


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

_FEATURE_LABELS: dict[str, str] = {
    "introductions_per_week":        "{n} curated introduction{s} each week",
    "advanced_compatibility":        "Advanced compatibility insights",
    "expanded_location_preferences": "Expanded location preferences",
    "enhanced_date_planning":        "Enhanced date planning",
    "priority_matching":             "Priority matching consideration",
    "priority_support":              "Priority support",
    "human_matchmaking":             "Human-assisted matchmaking",
    "concierge_support":             "Concierge date planning & post-date support",
}

_ALWAYS_ON_FEATURES = [
    "Verified membership",
    "Secure messaging",
    "Date planning",
    "Safety & reporting tools",
]


def _build_features(entitlement_rows: list[dict]) -> list[str]:
    """Build human-readable feature list from entitlement rows for the pricing UI."""
    features = list(_ALWAYS_ON_FEATURES)
    for row in entitlement_rows:
        key = row.get("key", "")
        if key not in _FEATURE_LABELS:
            continue
        label_template = _FEATURE_LABELS[key]
        if row.get("value_bool") is True:
            features.append(label_template.format(n="", s="").strip())
        elif row.get("value_int") is not None:
            n = row["value_int"]
            s = "s" if n != 1 else ""
            features.append(label_template.format(n=n, s=s))
    return features


def _map_plan(plan_row: dict, price_rows: list[dict], entitlement_rows: list[dict]) -> dict:
    prices = [
        PlanPriceResponse(
            currency=p["currency"],
            amount_minor=p["amount_minor"],
            billing_interval=p["billing_interval"],
            region_code=p.get("region_code"),
        )
        for p in price_rows
        if p.get("plan_id") == plan_row["id"]
    ]
    ents = [e for e in entitlement_rows if e.get("plan_id") == plan_row["id"]]
    return PlanResponse(
        id=plan_row["id"],
        code=plan_row["code"],
        name=plan_row["name"],
        tagline=plan_row["tagline"],
        description=plan_row["description"],
        display_order=plan_row["display_order"],
        highlighted=plan_row["highlighted"],
        badge_text=plan_row.get("badge_text"),
        prices=prices,
        features=_build_features(ents),
    ).model_dump()


# ---------------------------------------------------------------------------
# Plan catalog (no auth required)
# ---------------------------------------------------------------------------

@router.get("/plans", response_model=list[PlanResponse])
def list_plans(
    currency: str = Query(default="USD", min_length=3, max_length=3),
) -> list[dict]:
    """Return all active membership plans with localized prices.

    The `currency` query parameter selects which price to return.
    Falls back to USD if no price exists for the requested currency.
    Plans are ordered by display_order ascending.
    """
    svc = get_service_client()

    try:
        plans_resp = (
            svc.table("membership_plans")
            .select("*")
            .eq("active", True)
            .order("display_order")
            .execute()
        )
        plans = plans_resp.data or []
    except PostgRESTError:
        plans = []

    if not plans:
        return []

    plan_ids = [p["id"] for p in plans]

    try:
        prices_resp = (
            svc.table("plan_prices")
            .select("*")
            .in_("plan_id", plan_ids)
            .eq("active", True)
            .execute()
        )
        all_prices = prices_resp.data or []
    except PostgRESTError:
        all_prices = []

    try:
        ents_resp = (
            svc.table("plan_entitlements")
            .select("*")
            .in_("plan_id", plan_ids)
            .execute()
        )
        all_ents = ents_resp.data or []
    except PostgRESTError:
        all_ents = []

    # Filter prices by requested currency, falling back to USD
    def _prices_for_plan(plan_id: str) -> list[dict]:
        currency_prices = [p for p in all_prices if p["plan_id"] == plan_id and p["currency"] == currency.upper()]
        if currency_prices:
            return currency_prices
        return [p for p in all_prices if p["plan_id"] == plan_id and p["currency"] == "USD"]

    result = []
    for plan in plans:
        prices = _prices_for_plan(plan["id"])
        ents = [e for e in all_ents if e["plan_id"] == plan["id"]]
        result.append(_map_plan(plan, prices, ents))
    return result


# ---------------------------------------------------------------------------
# Current user membership
# ---------------------------------------------------------------------------

@router.get("/me", response_model=UserMembershipResponse)
def get_my_membership(
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Return the authenticated user's current membership plan and entitlements.

    user_id comes from the verified JWT — never from the request payload.
    """
    svc = get_service_client()
    ents = get_entitlements(svc, current_user.id)

    # Get the display plan name
    try:
        plan_resp = (
            svc.table("membership_plans")
            .select("name")
            .eq("code", ents.plan_code)
            .maybe_single()
            .execute()
        )
        plan_name = (plan_resp.data or {}).get("name", ents.plan_code.title()) if plan_resp else ents.plan_code.title()
    except Exception:
        plan_name = ents.plan_code.title()

    # Get formal membership status
    try:
        mem_resp = (
            svc.table("user_memberships")
            .select("status")
            .eq("user_id", current_user.id)
            .maybe_single()
            .execute()
        )
        mem_status = (mem_resp.data or {}).get("status", "active") if mem_resp else "active"
    except Exception:
        mem_status = "active"

    return UserMembershipResponse(
        plan_code=ents.plan_code,
        plan_name=plan_name,
        status=mem_status,
        beta_active=ents.beta_active,
        effective_plan_code=ents.plan_code,
        introductions_per_week=ents.introductions_per_week,
        advanced_compatibility=ents.advanced_compatibility,
        expanded_location_preferences=ents.expanded_location_preferences,
        enhanced_date_planning=ents.enhanced_date_planning,
        priority_matching=ents.priority_matching,
        priority_support=ents.priority_support,
        human_matchmaking=ents.human_matchmaking,
        concierge_support=ents.concierge_support,
    ).model_dump()


# ---------------------------------------------------------------------------
# Admin: grant / revoke founding-beta override
# ---------------------------------------------------------------------------

@router.post("/beta/grant", status_code=status.HTTP_200_OK)
def grant_beta_access(
    payload: BetaAccessGrantRequest,
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Grant founding-beta access override to a user.

    Idempotent: re-granting a user who already has beta access updates the row.
    """
    svc = get_service_client()
    now = datetime.now(timezone.utc).isoformat()

    upsert_data: dict = {
        "user_id": payload.user_id,
        "granted_plan_code": payload.granted_plan_code,
        "granted_by": admin.id,
        "note": payload.note,
        "revoked_at": None,   # clear any prior revocation
        "created_at": now,
    }
    if payload.expires_at:
        upsert_data["expires_at"] = payload.expires_at

    try:
        result = (
            svc.table("beta_access")
            .upsert(upsert_data, on_conflict="user_id")
            .execute()
        )
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "BETA_GRANT_FAILED", "message": str(exc)}},
        ) from exc

    _write_audit_log(
        svc, admin.id, "beta.grant", "user", payload.user_id,
        {"granted_plan_code": payload.granted_plan_code, "note": payload.note},
    )

    return {"ok": True, "user_id": payload.user_id, "granted_plan_code": payload.granted_plan_code}


@router.post("/beta/revoke", status_code=status.HTTP_200_OK)
def revoke_beta_access(
    payload: BetaAccessRevokeRequest,
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Revoke founding-beta access override for a user.

    Idempotent: revoking a user without beta access is a no-op.
    """
    svc = get_service_client()
    now = datetime.now(timezone.utc).isoformat()

    try:
        svc.table("beta_access").update({
            "revoked_at": now,
        }).eq("user_id", payload.user_id).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "BETA_REVOKE_FAILED", "message": str(exc)}},
        ) from exc

    _write_audit_log(
        svc, admin.id, "beta.revoke", "user", payload.user_id, {},
    )

    return {"ok": True, "user_id": payload.user_id}
