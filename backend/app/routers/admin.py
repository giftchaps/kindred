"""Admin-only endpoints.

Authorization: every route requires the caller's JWT role claim == "admin".
Supabase sets this via custom claims (app_metadata.role). FastAPI is the
enforcement boundary — `require_admin_role` runs before any handler logic.

Security notes:
- reviewer_notes and provider_reference are visible here (admin context only).
- Suspension/ban writes to member_status.account_status via service client.
- All admin actions are written to audit_logs for accountability.
- No member data is returned beyond what is necessary for moderation.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from postgrest.exceptions import APIError as PostgRESTError
from pydantic import BaseModel, ConfigDict, Field

from app.dependencies.auth import AuthUser, get_authenticated_user
from app.supabase_client import get_service_client

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])


# ---------------------------------------------------------------------------
# Admin role dependency
# ---------------------------------------------------------------------------

def require_admin_role(current_user: AuthUser = Depends(get_authenticated_user)) -> AuthUser:
    """Reject non-admin callers with 403 before any handler logic runs.

    Supabase stores the role in app_metadata, which the JWT library exposes
    on the decoded payload. get_authenticated_user already extracts it onto
    AuthUser.role — we just check it here.
    """
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "Admin access required"}},
        )
    return current_user


# ---------------------------------------------------------------------------
# Schemas (admin-only, not shared with members)
# ---------------------------------------------------------------------------

class VerificationDecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    notes: str | None = Field(default=None, max_length=2000)
    failure_reason_code: str | None = Field(default=None, max_length=120)


class UserStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    account_status: Literal["active", "paused", "suspended", "banned"]
    reason: str | None = Field(default=None, max_length=500)


class UserActionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str | None = Field(default=None, max_length=500)


class RequestActionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    notes: str | None = Field(default=None, max_length=2000)
    failure_reason_code: str | None = Field(default=None, max_length=120)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _write_audit_log(
    svc,
    admin_id: str,
    action: str,
    target_type: str | None,
    target_id: str | None,
    metadata: dict | None = None,
) -> None:
    """Append an audit log entry. Non-fatal on failure — never block the action."""
    try:
        svc.table("audit_logs").insert({
            "admin_id": admin_id,
            "action": action,
            "target_type": target_type,
            "target_id": target_id,
            "metadata": metadata or {},
        }).execute()
    except Exception:
        pass  # audit failure must not abort the admin action


# ---------------------------------------------------------------------------
# Verifications queue
# ---------------------------------------------------------------------------

@router.get("/verifications")
def list_pending_verifications(
    admin: AuthUser = Depends(require_admin_role),
) -> list[dict]:
    """Return all verification records with their submitter's name for the queue."""
    svc = get_service_client()

    resp = (
        svc.table("verification_records")
        .select(
            "id,user_id,verification_type,status,method,provider,"
            "submitted_at,reviewed_at,reviewer_notes,failure_reason_code,"
            "provider_reference,created_at,updated_at,"
            "profiles(first_name,last_name)"
        )
        .order("submitted_at", desc=False)
        .execute()
    )

    rows = []
    for r in (resp.data or []):
        profile = r.get("profiles") or {}
        rows.append({
            "id": r.get("id"),
            "user_id": r.get("user_id"),
            "firstName": profile.get("first_name", ""),
            "lastName": profile.get("last_name", ""),
            "layer": r.get("verification_type"),
            "method": r.get("method"),
            "status": r.get("status"),
            "provider": r.get("provider"),
            "provider_reference": r.get("provider_reference"),
            "reviewer_notes": r.get("reviewer_notes"),
            "failure_reason_code": r.get("failure_reason_code"),
            "submittedAt": r.get("submitted_at"),
            "reviewed_at": r.get("reviewed_at"),
            "created_at": r.get("created_at"),
        })
    return rows


@router.post("/verifications/{verification_id}/approve", status_code=status.HTTP_200_OK)
def approve_verification(
    verification_id: str,
    payload: VerificationDecisionRequest = VerificationDecisionRequest(),
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Mark a verification record as verified."""
    svc = get_service_client()
    now = datetime.now(timezone.utc).isoformat()

    try:
        existing = (
            svc.table("verification_records")
            .select("id,status,user_id")
            .eq("id", verification_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        existing = None

    if existing is None or not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Verification record not found"}},
        )

    record = existing.data

    update: dict = {
        "status": "verified",
        "reviewed_at": now,
        "updated_at": now,
        "failure_reason_code": None,
    }
    if payload.notes is not None:
        update["reviewer_notes"] = payload.notes

    try:
        result = (
            svc.table("verification_records")
            .update(update)
            .eq("id", verification_id)
            .execute()
        )
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "UPDATE_FAILED", "message": str(exc)}},
        ) from exc

    _write_audit_log(
        svc, admin.id,
        "verification.approve",
        "verification", verification_id,
        {"user_id": record.get("user_id"), "previous_status": record.get("status")},
    )

    return {"ok": True, "id": verification_id, "status": "verified"}


@router.post("/verifications/{verification_id}/reject", status_code=status.HTTP_200_OK)
def reject_verification(
    verification_id: str,
    payload: VerificationDecisionRequest = VerificationDecisionRequest(),
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Mark a verification record as rejected."""
    svc = get_service_client()
    now = datetime.now(timezone.utc).isoformat()

    try:
        existing = (
            svc.table("verification_records")
            .select("id,status,user_id")
            .eq("id", verification_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        existing = None

    if existing is None or not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Verification record not found"}},
        )

    record = existing.data

    update: dict = {
        "status": "rejected",
        "reviewed_at": now,
        "updated_at": now,
    }
    if payload.notes is not None:
        update["reviewer_notes"] = payload.notes
    if payload.failure_reason_code is not None:
        update["failure_reason_code"] = payload.failure_reason_code

    try:
        svc.table("verification_records").update(update).eq("id", verification_id).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "UPDATE_FAILED", "message": str(exc)}},
        ) from exc

    _write_audit_log(
        svc, admin.id,
        "verification.reject",
        "verification", verification_id,
        {
            "user_id": record.get("user_id"),
            "previous_status": record.get("status"),
            "failure_reason_code": payload.failure_reason_code,
        },
    )

    return {"ok": True, "id": verification_id, "status": "rejected"}


@router.post("/verifications/{verification_id}/request_action", status_code=status.HTTP_200_OK)
def request_action_verification(
    verification_id: str,
    payload: RequestActionRequest = RequestActionRequest(),
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Set a verification record to requires_action, requesting more info from the member."""
    svc = get_service_client()
    now = datetime.now(timezone.utc).isoformat()

    try:
        existing = (
            svc.table("verification_records")
            .select("id,status,user_id")
            .eq("id", verification_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        existing = None

    if existing is None or not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Verification record not found"}},
        )

    record = existing.data

    update: dict = {
        "status": "requires_action",
        "reviewed_at": now,
        "updated_at": now,
    }
    if payload.notes is not None:
        update["reviewer_notes"] = payload.notes
    if payload.failure_reason_code is not None:
        update["failure_reason_code"] = payload.failure_reason_code

    try:
        svc.table("verification_records").update(update).eq("id", verification_id).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "UPDATE_FAILED", "message": str(exc)}},
        ) from exc

    _write_audit_log(
        svc, admin.id,
        "verification.request_action",
        "verification", verification_id,
        {
            "user_id": record.get("user_id"),
            "previous_status": record.get("status"),
            "failure_reason_code": payload.failure_reason_code,
        },
    )

    return {"ok": True, "id": verification_id, "status": "requires_action"}


# ---------------------------------------------------------------------------
# Reports queue
# ---------------------------------------------------------------------------

@router.get("/reports")
def list_reports(
    admin: AuthUser = Depends(require_admin_role),
) -> list[dict]:
    """Return all user reports with reporter and target names."""
    svc = get_service_client()

    resp = (
        svc.table("user_reports")
        .select(
            "id,reporter_id,target_id,reason,notes,status,created_at,resolved_at,"
            "reporter:profiles!user_reports_reporter_id_fkey(first_name),"
            "target:profiles!user_reports_target_id_fkey(first_name)"
        )
        .order("created_at", desc=True)
        .execute()
    )

    rows = []
    for r in (resp.data or []):
        reporter_profile = r.get("reporter") or {}
        target_profile = r.get("target") or {}
        rows.append({
            "id": r.get("id"),
            "reporter": reporter_profile.get("first_name", r.get("reporter_id", "")),
            "reporter_id": r.get("reporter_id"),
            "target": target_profile.get("first_name", r.get("target_id", "")),
            "target_id": r.get("target_id"),
            "reason": r.get("reason"),
            "notes": r.get("notes"),
            "status": r.get("status"),
            "createdAt": r.get("created_at"),
            "resolved_at": r.get("resolved_at"),
        })
    return rows


@router.post("/reports/{report_id}/resolve", status_code=status.HTTP_200_OK)
def resolve_report(
    report_id: str,
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Mark a report as resolved."""
    svc = get_service_client()
    now = datetime.now(timezone.utc).isoformat()

    try:
        existing = (
            svc.table("user_reports")
            .select("id,status")
            .eq("id", report_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        existing = None

    if existing is None or not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Report not found"}},
        )

    try:
        svc.table("user_reports").update({
            "status": "resolved",
            "resolved_at": now,
            "resolved_by": admin.id,
        }).eq("id", report_id).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "UPDATE_FAILED", "message": str(exc)}},
        ) from exc

    _write_audit_log(svc, admin.id, "report.resolve", "report", report_id, {})

    return {"ok": True, "id": report_id, "status": "resolved"}


# ---------------------------------------------------------------------------
# Users list + status management
# ---------------------------------------------------------------------------

@router.get("/users")
def list_users(
    admin: AuthUser = Depends(require_admin_role),
) -> list[dict]:
    """Return all member profiles with account status for the admin user list."""
    svc = get_service_client()

    resp = (
        svc.table("profiles")
        .select(
            "id,user_id,first_name,last_name,city,created_at,"
            "professional,"
            "member_status(account_status,identity_verified,professional_verified,email_verified)"
        )
        .order("created_at", desc=True)
        .execute()
    )

    # Fetch verification emails from auth.users is not directly available via PostgREST;
    # use verification_records to determine verified state instead (already joined above).
    # For email we use the profiles join to auth.users via a separate query only if needed.
    # For beta (25-50 users) this is fine; can be optimised later.

    rows = []
    for r in (resp.data or []):
        ms = r.get("member_status") or {}
        # member_status may be a list (joined) or a dict (single)
        if isinstance(ms, list):
            ms = ms[0] if ms else {}
        prof = r.get("professional") or {}
        rows.append({
            "id": r.get("user_id"),
            "firstName": r.get("first_name", ""),
            "lastName": r.get("last_name", ""),
            "email": "",   # not stored in profiles — omitted intentionally
            "profession": prof.get("profession", ""),
            "city": r.get("city", ""),
            "status": ms.get("account_status", "active"),
            "verified": ms.get("identity_verified", False) or ms.get("professional_verified", False),
            "joinedAt": r.get("created_at", ""),
        })
    return rows


@router.post("/users/{user_id}/status", status_code=status.HTTP_200_OK)
def set_user_status(
    user_id: str,
    payload: UserStatusRequest,
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Change a user's account status (suspend, ban, reactivate)."""
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "INVALID_TARGET", "message": "Cannot change your own account status"}},
        )

    svc = get_service_client()

    # Check the user has a member_status row
    try:
        existing = (
            svc.table("member_status")
            .select("user_id,account_status")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        existing = None

    if existing is None or not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "User not found"}},
        )

    previous_status = existing.data.get("account_status")

    try:
        svc.table("member_status").update({
            "account_status": payload.account_status,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }).eq("user_id", user_id).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "UPDATE_FAILED", "message": str(exc)}},
        ) from exc

    action = f"user.{payload.account_status}"
    _write_audit_log(
        svc, admin.id, action, "user", user_id,
        {"previous_status": previous_status, "reason": payload.reason},
    )

    return {"ok": True, "user_id": user_id, "account_status": payload.account_status}


def _apply_account_status(
    admin: AuthUser,
    user_id: str,
    new_status: str,
    reason: str | None,
) -> dict:
    """Shared logic for suspend / ban / restore — only the target status differs."""
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "INVALID_TARGET", "message": "Cannot change your own account status"}},
        )

    svc = get_service_client()

    try:
        existing = (
            svc.table("member_status")
            .select("user_id,account_status")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        existing = None

    if existing is None or not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "User not found"}},
        )

    previous_status = existing.data.get("account_status")

    try:
        svc.table("member_status").update({
            "account_status": new_status,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }).eq("user_id", user_id).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "UPDATE_FAILED", "message": str(exc)}},
        ) from exc

    _write_audit_log(
        svc, admin.id, f"user.{new_status}", "user", user_id,
        {"previous_status": previous_status, "reason": reason},
    )

    return {"ok": True, "user_id": user_id, "account_status": new_status}


@router.post("/users/{user_id}/suspend", status_code=status.HTTP_200_OK)
def suspend_user(
    user_id: str,
    payload: UserActionRequest = UserActionRequest(),
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Temporarily suspend a member's account."""
    return _apply_account_status(admin, user_id, "suspended", payload.reason)


@router.post("/users/{user_id}/ban", status_code=status.HTTP_200_OK)
def ban_user(
    user_id: str,
    payload: UserActionRequest = UserActionRequest(),
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Permanently ban a member's account."""
    return _apply_account_status(admin, user_id, "banned", payload.reason)


@router.post("/users/{user_id}/restore", status_code=status.HTTP_200_OK)
def restore_user(
    user_id: str,
    payload: UserActionRequest = UserActionRequest(),
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Restore a suspended or banned account to active."""
    return _apply_account_status(admin, user_id, "active", payload.reason)


# ---------------------------------------------------------------------------
# Metrics / analytics (lightweight for beta dashboard)
# ---------------------------------------------------------------------------

@router.get("/metrics")
def get_metrics(
    admin: AuthUser = Depends(require_admin_role),
) -> list[dict]:
    """Return high-level platform counts for the admin dashboard."""
    svc = get_service_client()

    try:
        total_users = svc.table("profiles").select("id", count="exact").execute().count or 0
    except Exception:
        total_users = 0

    try:
        pending_verifications = (
            svc.table("verification_records")
            .select("id", count="exact")
            .eq("status", "pending")
            .execute()
            .count or 0
        )
    except Exception:
        pending_verifications = 0

    try:
        open_reports = (
            svc.table("user_reports")
            .select("id", count="exact")
            .eq("status", "open")
            .execute()
            .count or 0
        )
    except Exception:
        open_reports = 0

    try:
        active_conversations = (
            svc.table("conversations")
            .select("id", count="exact")
            .execute()
            .count or 0
        )
    except Exception:
        active_conversations = 0

    return [
        {"key": "total_members", "label": "Total members", "value": total_users},
        {"key": "pending_verifications", "label": "Pending verifications", "value": pending_verifications},
        {"key": "open_reports", "label": "Open reports", "value": open_reports},
        {"key": "active_conversations", "label": "Active conversations", "value": active_conversations},
    ]


@router.get("/analytics")
def get_analytics(
    admin: AuthUser = Depends(require_admin_role),
) -> dict:
    """Return funnel analytics for the admin analytics page."""
    svc = get_service_client()

    def _count(table: str, **filters) -> int:
        try:
            q = svc.table(table).select("id", count="exact")
            for col, val in filters.items():
                q = q.eq(col, val)
            return q.execute().count or 0
        except Exception:
            return 0

    return {
        "funnel": [
            {"stage": "Applied", "count": _count("profiles")},
            {
                "stage": "Email verified",
                "count": _count("verification_records", verification_type="email", status="verified"),
            },
            {
                "stage": "Identity verified",
                "count": _count("verification_records", verification_type="identity", status="verified"),
            },
            {
                "stage": "Matched",
                "count": _count("introductions", status="mutual"),
            },
            {
                "stage": "Messaging",
                "count": _count("conversations"),
            },
            {
                "stage": "Date planned",
                "count": _count("date_plans"),
            },
            {
                "stage": "Date completed",
                "count": _count("date_plans", status="completed"),
            },
        ]
    }


@router.get("/venues")
def list_venues(
    admin: AuthUser = Depends(require_admin_role),
) -> list[dict]:
    """Return the seeded venue catalog."""
    svc = get_service_client()

    try:
        resp = (
            svc.table("venues")
            .select("id,name,city,country,area,activity_type,atmosphere,estimated_cost_min,estimated_cost_max,currency,active")
            .order("country")
            .order("city")
            .execute()
        )
        return resp.data or []
    except PostgRESTError:
        return []
