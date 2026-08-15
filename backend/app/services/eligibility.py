"""Matching eligibility service.

Single source of truth for whether a member can receive an introduction.
All eligibility checks route through ``is_eligible_for_matching``; never
duplicate this logic in individual route handlers or the matching engine.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence


@dataclass(frozen=True)
class EligibilityResult:
    eligible: bool
    reasons: tuple[str, ...]       # human-readable (for internal logging only)
    codes: tuple[str, ...]         # machine-readable (for API responses)

    @classmethod
    def ok(cls) -> "EligibilityResult":
        return cls(eligible=True, reasons=(), codes=())

    @classmethod
    def blocked(cls, reasons: Sequence[str], codes: Sequence[str]) -> "EligibilityResult":
        return cls(eligible=False, reasons=tuple(reasons), codes=tuple(codes))


def is_eligible_for_matching(status_row: dict | None) -> EligibilityResult:
    """Evaluate matching eligibility from a ``member_status`` row.

    Args:
        status_row: A row from ``public.member_status``, or ``None`` if the
                    row has not been created yet (implies not eligible).

    Returns:
        ``EligibilityResult`` describing eligibility and any blocking reasons.
    """
    if status_row is None:
        return EligibilityResult.blocked(
            reasons=["Member status record does not exist"],
            codes=["STATUS_NOT_INITIALIZED"],
        )

    reasons: list[str] = []
    codes: list[str] = []

    account_status = status_row.get("account_status", "")
    active_statuses = {"active"}

    if account_status not in active_statuses:
        reasons.append(f"Account status is '{account_status}', must be 'active'")
        codes.append("ACCOUNT_NOT_ACTIVE")

    if not status_row.get("profile_complete"):
        reasons.append("Profile is incomplete")
        codes.append("PROFILE_INCOMPLETE")

    if not status_row.get("preferences_complete"):
        reasons.append("Preferences have not been set")
        codes.append("PREFERENCES_INCOMPLETE")

    if not status_row.get("email_verified"):
        reasons.append("Email address has not been verified")
        codes.append("EMAIL_NOT_VERIFIED")

    if reasons:
        return EligibilityResult.blocked(reasons=reasons, codes=codes)

    return EligibilityResult.ok()
