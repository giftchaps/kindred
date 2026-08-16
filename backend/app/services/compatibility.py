"""Deterministic compatibility scoring engine.

Scoring is explicit, explainable, and configurable through ``WEIGHTS``.
No machine learning — every score can be traced to specific profile data.

Scoring dimensions:
    - values           : overlap in stated values list
    - relationship_goals: alignment in relationship_intention
    - family_intentions: alignment in family JSONB (wants_children)
    - lifestyle        : overlap in religion, smoking, drinking
    - location         : Haversine km distance when GPS available, else city text
    - interests        : overlap in interests list

Final score = weighted average of populated dimensions, normalised 0-100.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

# Weight for each dimension (must sum to 1.0)
WEIGHTS: dict[str, float] = {
    "values": 0.25,
    "relationship_goals": 0.20,
    "family_intentions": 0.20,
    "lifestyle": 0.15,
    "location": 0.10,
    "interests": 0.10,
}


@dataclass(frozen=True)
class CompatibilityBreakdown:
    overall_score: int                  # 0-100
    values_score: int | None
    relationship_goals_score: int | None
    family_intentions_score: int | None
    lifestyle_score: int | None
    location_score: int | None
    interests_score: int | None
    strong_alignments: list[str]        # dimensions ≥ 70
    weak_alignments: list[str]          # dimensions < 40


def _list_overlap_score(a: list[str], b: list[str]) -> int:
    """Return Jaccard-inspired overlap score 0-100."""
    if not a or not b:
        return 50                        # neutral when data absent
    set_a, set_b = set(a), set(b)
    intersection = len(set_a & set_b)
    union = len(set_a | set_b)
    return round((intersection / union) * 100) if union else 50


def _exact_match_score(a: str | None, b: str | None) -> int:
    """100 if equal, 50 if either is missing, 0 if different."""
    if not a or not b:
        return 50
    return 100 if a.strip().lower() == b.strip().lower() else 0


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in kilometres between two GPS coordinates."""
    R = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _location_score(profile_a: dict, profile_b: dict) -> int:
    """Score location compatibility.

    Prefers Haversine distance when both profiles have GPS coordinates.
    Falls back to city/country text comparison when coordinates are absent.

    Distance thresholds (km → score):
      ≤ 20   → 100  (same neighbourhood / city)
      ≤ 50   → 90
      ≤ 100  → 80
      ≤ 200  → 65
      ≤ 500  → 45
      > 500  → 20   (long distance)
    """
    lat_a = profile_a.get("latitude")
    lon_a = profile_a.get("longitude")
    lat_b = profile_b.get("latitude")
    lon_b = profile_b.get("longitude")

    if lat_a is not None and lon_a is not None and lat_b is not None and lon_b is not None:
        km = _haversine_km(lat_a, lon_a, lat_b, lon_b)
        if km <= 20:
            return 100
        if km <= 50:
            return 90
        if km <= 100:
            return 80
        if km <= 200:
            return 65
        if km <= 500:
            return 45
        return 20

    # Fallback: text comparison
    city_a = (profile_a.get("city") or "").strip().lower()
    city_b = (profile_b.get("city") or "").strip().lower()
    country_a = (profile_a.get("country") or "").strip().lower()
    country_b = (profile_b.get("country") or "").strip().lower()

    if not city_a or not city_b:
        return 50
    if city_a == city_b:
        return 100
    if country_a == country_b:
        return 70
    return 20


def _family_score(profile_a: dict, profile_b: dict, pref_a: dict, pref_b: dict) -> int:
    """Score family intentions compatibility."""
    wants_a = (profile_a.get("family") or {}).get("wants_children")
    wants_b = (profile_b.get("family") or {}).get("wants_children")

    if not wants_a or not wants_b:
        return 50

    compatible_pairs = {
        ("yes", "yes"), ("yes", "open"), ("open", "yes"),
        ("open", "open"), ("no", "no"),
        ("undecided", "yes"), ("undecided", "no"), ("undecided", "open"),
        ("yes", "undecided"), ("no", "undecided"), ("open", "undecided"),
    }
    pair = (wants_a.lower(), wants_b.lower())
    if pair in compatible_pairs:
        return 90
    if "open" in pair or "undecided" in pair:
        return 60
    return 10


def _lifestyle_score(profile_a: dict, profile_b: dict) -> int:
    """Score lifestyle compatibility (religion, smoking, drinking)."""
    ls_a = profile_a.get("lifestyle") or {}
    ls_b = profile_b.get("lifestyle") or {}

    scores: list[int] = []

    religion_a = (ls_a.get("religion") or "").strip().lower()
    religion_b = (ls_b.get("religion") or "").strip().lower()
    if religion_a and religion_b:
        scores.append(100 if religion_a == religion_b else 40)

    smoking_a = (ls_a.get("smoking") or "").strip().lower()
    smoking_b = (ls_b.get("smoking") or "").strip().lower()
    if smoking_a and smoking_b:
        if smoking_a == smoking_b:
            scores.append(100)
        elif "never" in (smoking_a, smoking_b):
            scores.append(20)          # never vs any is a dealbreaker-adjacent
        else:
            scores.append(60)

    drinking_a = (ls_a.get("drinking") or "").strip().lower()
    drinking_b = (ls_b.get("drinking") or "").strip().lower()
    if drinking_a and drinking_b:
        if drinking_a == drinking_b:
            scores.append(100)
        elif "never" in (drinking_a, drinking_b):
            scores.append(40)
        else:
            scores.append(70)

    return round(sum(scores) / len(scores)) if scores else 50


def score(
    profile_a: dict,
    profile_b: dict,
    prefs_a: dict,
    prefs_b: dict,
) -> CompatibilityBreakdown:
    """Compute a full compatibility breakdown between two members.

    Args:
        profile_a / profile_b: Rows from ``public.profiles``.
        prefs_a / prefs_b:     Rows from ``public.preferences``.

    Returns:
        ``CompatibilityBreakdown`` with per-dimension and overall scores.
    """
    dim: dict[str, int] = {}

    dim["values"] = _list_overlap_score(
        profile_a.get("values") or [],
        profile_b.get("values") or [],
    )

    intention_a = profile_a.get("relationship_intention")
    intention_b = profile_b.get("relationship_intention")
    dim["relationship_goals"] = _exact_match_score(intention_a, intention_b)

    dim["family_intentions"] = _family_score(profile_a, profile_b, prefs_a, prefs_b)

    dim["lifestyle"] = _lifestyle_score(profile_a, profile_b)

    dim["location"] = _location_score(profile_a, profile_b)

    dim["interests"] = _list_overlap_score(
        profile_a.get("interests") or [],
        profile_b.get("interests") or [],
    )

    # Weighted average
    total_weight = sum(WEIGHTS[k] for k in dim)
    overall = round(sum(WEIGHTS[k] * dim[k] for k in dim) / total_weight) if total_weight else 50
    overall = max(0, min(100, overall))

    STRONG_THRESHOLD = 70
    WEAK_THRESHOLD = 40

    label_map = {
        "values": "Shared values",
        "relationship_goals": "Relationship goals",
        "family_intentions": "Family intentions",
        "lifestyle": "Lifestyle compatibility",
        "location": "Location",
        "interests": "Shared interests",
    }

    strong = [label_map[k] for k, v in dim.items() if v >= STRONG_THRESHOLD]
    weak = [label_map[k] for k, v in dim.items() if v < WEAK_THRESHOLD]

    return CompatibilityBreakdown(
        overall_score=overall,
        values_score=dim.get("values"),
        relationship_goals_score=dim.get("relationship_goals"),
        family_intentions_score=dim.get("family_intentions"),
        lifestyle_score=dim.get("lifestyle"),
        location_score=dim.get("location"),
        interests_score=dim.get("interests"),
        strong_alignments=strong,
        weak_alignments=weak,
    )
