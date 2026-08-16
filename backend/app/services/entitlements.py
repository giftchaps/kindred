"""Membership entitlement service.

Single source of truth for answering: "what can this user do?"

Architecture:
  1. Load user_memberships row → get plan_id.
  2. Check beta_access row — if active (not revoked, not expired) it overrides
     the plan for entitlement purposes only (plan row in user_memberships unchanged).
  3. Load plan_entitlements for the effective plan.
  4. Return a typed EntitlementSet.

FastAPI route handlers call `get_entitlements(svc, user_id)` or the convenience
`check_entitlement(svc, user_id, key)`. Never check `user.plan == 'premier'` inline.

Founding beta policy:
  beta_access grants the named plan's entitlements (default: 'premier') while
  beta_access.revoked_at IS NULL and (beta_access.expires_at IS NULL OR > now()).
  This is independent of the user's formal membership plan row. When billing
  activates, real Premier subscribers naturally get the same entitlements; the
  override is simply removed or ignored.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone


# ---------------------------------------------------------------------------
# Typed entitlement set
# ---------------------------------------------------------------------------

@dataclass
class EntitlementSet:
    plan_code: str                    # effective plan code ('essential', 'premier', 'signature')
    beta_active: bool = False         # true when beta_access override is in effect
    introductions_per_week: int = 1
    advanced_compatibility: bool = False
    expanded_location_preferences: bool = False
    enhanced_date_planning: bool = False
    priority_matching: bool = False
    priority_support: bool = False
    human_matchmaking: bool = False
    concierge_support: bool = False
    # Catch-all for future entitlement keys not yet reflected here
    _extra: dict = field(default_factory=dict)

    def has(self, key: str) -> bool:
        """Return True if the named entitlement is active."""
        if hasattr(self, key):
            val = getattr(self, key)
            if isinstance(val, bool):
                return val
            if isinstance(val, int):
                return val > 0
        return bool(self._extra.get(key))

    def int_value(self, key: str, default: int = 0) -> int:
        if hasattr(self, key):
            val = getattr(self, key)
            if isinstance(val, int):
                return val
        return int(self._extra.get(key, default))


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

_PLAN_DEFAULTS: dict[str, dict] = {
    "essential": {
        "introductions_per_week": 1,
        "advanced_compatibility": False,
        "expanded_location_preferences": False,
        "enhanced_date_planning": False,
        "priority_matching": False,
        "priority_support": False,
        "human_matchmaking": False,
        "concierge_support": False,
    },
    "premier": {
        "introductions_per_week": 3,
        "advanced_compatibility": True,
        "expanded_location_preferences": True,
        "enhanced_date_planning": True,
        "priority_matching": True,
        "priority_support": True,
        "human_matchmaking": False,
        "concierge_support": False,
    },
    "signature": {
        "introductions_per_week": 10,
        "advanced_compatibility": True,
        "expanded_location_preferences": True,
        "enhanced_date_planning": True,
        "priority_matching": True,
        "priority_support": True,
        "human_matchmaking": True,
        "concierge_support": True,
    },
}


def _build_from_defaults(plan_code: str, beta_active: bool) -> EntitlementSet:
    """Build an EntitlementSet from hardcoded defaults (fallback when DB unavailable)."""
    defaults = _PLAN_DEFAULTS.get(plan_code, _PLAN_DEFAULTS["essential"])
    return EntitlementSet(plan_code=plan_code, beta_active=beta_active, **defaults)


def _is_beta_active(beta_row: dict | None) -> bool:
    """Return True if the beta_access row grants active override."""
    if not beta_row:
        return False
    if beta_row.get("revoked_at") is not None:
        return False
    expires = beta_row.get("expires_at")
    if expires:
        # expires_at may be a string or datetime
        if isinstance(expires, str):
            try:
                expires_dt = datetime.fromisoformat(expires.replace("Z", "+00:00"))
                if expires_dt <= datetime.now(timezone.utc):
                    return False
            except ValueError:
                return False
        elif isinstance(expires, datetime):
            if expires <= datetime.now(timezone.utc):
                return False
    return True


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def get_entitlements(svc_client, user_id: str) -> EntitlementSet:
    """Load and return the effective entitlements for a user.

    Uses the service client so it can read membership and beta_access rows
    across users without RLS restriction. Never called with the user's own
    client for this purpose.
    """
    # 1. Get membership row
    try:
        mem_resp = (
            svc_client.table("user_memberships")
            .select("plan_id, status, membership_plans(code)")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
        mem_data = mem_resp.data if mem_resp else None
    except Exception:
        mem_data = None

    # Default to essential if no membership row
    base_plan_code = "essential"
    if mem_data:
        plans = mem_data.get("membership_plans") or {}
        if isinstance(plans, list):
            plans = plans[0] if plans else {}
        base_plan_code = plans.get("code", "essential")

    # 2. Check beta_access override
    beta_active = False
    effective_plan_code = base_plan_code
    try:
        beta_resp = (
            svc_client.table("beta_access")
            .select("granted_plan_code, expires_at, revoked_at")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
        beta_data = beta_resp.data if beta_resp else None
        if _is_beta_active(beta_data):
            beta_active = True
            granted_code = (beta_data or {}).get("granted_plan_code", "premier")
            # Only upgrade, never downgrade, via beta
            plan_order = {"essential": 0, "premier": 1, "signature": 2}
            if plan_order.get(granted_code, 0) > plan_order.get(base_plan_code, 0):
                effective_plan_code = granted_code
    except Exception:
        pass

    # 3. Load entitlements from DB
    try:
        ent_resp = (
            svc_client.table("plan_entitlements")
            .select("key, value_int, value_bool, value_text, membership_plans!inner(code)")
            .eq("membership_plans.code", effective_plan_code)
            .execute()
        )
        rows = ent_resp.data or []
    except Exception:
        rows = []

    if not rows:
        # Fallback to hardcoded defaults (DB unavailable or plan not seeded yet)
        return _build_from_defaults(effective_plan_code, beta_active)

    # 4. Build EntitlementSet from DB rows
    kwargs: dict = {}
    extra: dict = {}
    for row in rows:
        key = row.get("key", "")
        if row.get("value_bool") is not None:
            val = row["value_bool"]
        elif row.get("value_int") is not None:
            val = row["value_int"]
        else:
            val = row.get("value_text")

        if hasattr(EntitlementSet, key) and key not in ("plan_code", "beta_active", "_extra"):
            kwargs[key] = val
        else:
            extra[key] = val

    return EntitlementSet(
        plan_code=effective_plan_code,
        beta_active=beta_active,
        _extra=extra,
        **kwargs,
    )


def check_entitlement(svc_client, user_id: str, key: str) -> bool:
    """Return True if the user has the named entitlement active."""
    return get_entitlements(svc_client, user_id).has(key)


def get_intro_limit(svc_client, user_id: str) -> int:
    """Return how many introductions per week this user may receive."""
    return get_entitlements(svc_client, user_id).int_value("introductions_per_week", default=1)
