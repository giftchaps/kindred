"""Matching / introduction generation engine.

Responsibilities:
- Apply hard filters to find mutually eligible candidates
- Exclude previously introduced pairs (no repeat introductions)
- Exclude blocked pairs (when blocking is implemented)
- Score and rank candidates via compatibility engine
- Create introduction rows (system operation — uses service role)
- Respect per-plan introduction frequency limits

This is the ONLY place introductions are created.
Never create introduction rows directly in route handlers.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from app.services.compatibility import CompatibilityBreakdown, _haversine_km, score
from app.services.eligibility import EligibilityResult, is_eligible_for_matching
from app.services.entitlements import get_intro_limit

# Fallback maximum when entitlement service is unavailable
DEFAULT_MAX_INTRODUCTIONS = 1


def _passes_hard_filters(profile: dict, prefs_a: dict, my_profile: dict | None = None) -> bool:
    """Return True if ``profile`` satisfies the hard filters in ``prefs_a``.

    ``my_profile`` is the requesting user's own profile row, needed to compute
    Haversine distance when both parties have GPS coordinates.
    """
    # Gender preference
    gender_prefs = prefs_a.get("gender_preference") or []
    if gender_prefs and profile.get("gender") not in gender_prefs:
        return False

    # Relationship intention overlap
    intention_prefs = prefs_a.get("relationship_intention") or []
    profile_intention = profile.get("relationship_intention")
    if intention_prefs and profile_intention and profile_intention not in intention_prefs:
        return False

    # Age range
    age_range = prefs_a.get("age_range") or []
    candidate_age = profile.get("age")
    if len(age_range) == 2 and candidate_age is not None:
        if not (age_range[0] <= candidate_age <= age_range[1]):
            return False

    # Distance filter — only applied when both profiles have GPS coordinates
    max_dist = prefs_a.get("max_distance_km")
    if max_dist and my_profile:
        lat_me = my_profile.get("latitude")
        lon_me = my_profile.get("longitude")
        lat_them = profile.get("latitude")
        lon_them = profile.get("longitude")
        if (lat_me is not None and lon_me is not None
                and lat_them is not None and lon_them is not None):
            km = _haversine_km(lat_me, lon_me, lat_them, lon_them)
            if km > max_dist:
                return False

    return True


def generate_introductions(
    target_user_id: str,
    target_profile: dict,
    target_prefs: dict,
    target_status: dict | None,
    candidate_pool: list[dict],   # list of (profile, prefs, status) dicts
    previously_introduced_ids: set[str],
    svc_client=None,              # service client for entitlement lookup (None → use default)
) -> list[tuple[dict, CompatibilityBreakdown]]:
    """Select and rank candidates for a new introduction.

    Args:
        target_user_id: The UUID of the user receiving the introduction.
        target_profile: The target user's profile row.
        target_prefs: The target user's preferences row.
        target_status: The target user's member_status row.
        candidate_pool: List of dicts, each with keys:
                        ``user_id``, ``profile``, ``prefs``, ``status``
        previously_introduced_ids: Set of user_ids already introduced to target.

    Returns:
        List of (candidate_info, breakdown) tuples ordered by overall score,
        limited to ``DEFAULT_MAX_INTRODUCTIONS``.
    """
    eligibility = is_eligible_for_matching(target_status)
    if not eligibility.eligible:
        return []

    # Resolve per-plan introduction limit
    if svc_client is not None:
        try:
            max_introductions = get_intro_limit(svc_client, target_user_id)
        except Exception:
            max_introductions = DEFAULT_MAX_INTRODUCTIONS
    else:
        max_introductions = DEFAULT_MAX_INTRODUCTIONS

    ranked: list[tuple[dict, CompatibilityBreakdown]] = []

    for candidate in candidate_pool:
        candidate_id = candidate["user_id"]

        # Never introduce to self
        if candidate_id == target_user_id:
            continue

        # Skip already-introduced pairs
        if candidate_id in previously_introduced_ids:
            continue

        # Check candidate eligibility
        cand_eligibility = is_eligible_for_matching(candidate.get("status"))
        if not cand_eligibility.eligible:
            continue

        # Hard filters: target's preferences vs candidate's profile
        if not _passes_hard_filters(candidate["profile"], target_prefs, my_profile=target_profile):
            continue

        # Hard filters: candidate's preferences vs target's profile (mutual)
        if not _passes_hard_filters(target_profile, candidate["prefs"], my_profile=candidate["profile"]):
            continue

        breakdown = score(
            profile_a=target_profile,
            profile_b=candidate["profile"],
            prefs_a=target_prefs,
            prefs_b=candidate["prefs"],
        )

        ranked.append((candidate, breakdown))

    # Sort by overall score descending
    ranked.sort(key=lambda x: x[1].overall_score, reverse=True)

    return ranked[:max_introductions]


def build_introduction_row(
    user_a_id: str,
    user_b_id: str,
    breakdown: CompatibilityBreakdown,
    expires_in_days: int = 7,
) -> dict:
    """Build the insertion dict for an ``introductions`` row.

    Canonical ordering: smaller UUID first so (A→B) and (B→A) are the same row.
    The matching engine should call this before inserting.
    """
    # Enforce canonical ordering
    a, b = (user_a_id, user_b_id) if user_a_id < user_b_id else (user_b_id, user_a_id)

    now = datetime.now(timezone.utc)
    from datetime import timedelta

    return {
        "id": str(uuid.uuid4()),
        "user_a_id": a,
        "user_b_id": b,
        "compatibility": {
            "overall": breakdown.overall_score,
            "values": breakdown.values_score,
            "relationship_goals": breakdown.relationship_goals_score,
            "family_intentions": breakdown.family_intentions_score,
            "lifestyle": breakdown.lifestyle_score,
            "location": breakdown.location_score,
            "interests": breakdown.interests_score,
            "strong_alignments": breakdown.strong_alignments,
            "weak_alignments": breakdown.weak_alignments,
        },
        "overall_score": breakdown.overall_score,
        "status": "active",
        "introduced_at": now.isoformat(),
        "expires_at": (now + timedelta(days=expires_in_days)).isoformat(),
    }
