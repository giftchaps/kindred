"""Verification endpoints.

Members manage their own verification records through these endpoints.
Reviewer operations (approve/reject) are admin-only and handled separately.

Security:
- reviewer_notes and provider_reference are NEVER returned to members
- Members can only update records in 'not_started' or 'requires_action' state
- The verification_type + user_id uniqueness is enforced at DB level
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from app.dependencies.auth import AuthUser, get_authenticated_user
from app.rate_limit import make_rate_limit_dep
from app.schemas import (
    EligibilityResponse,
    StartVerificationRequest,
    VerificationRecordResponse,
)
from app.services.eligibility import is_eligible_for_matching
from app.supabase_client import create_user_scoped_client

_verif_rate_limit = make_rate_limit_dep(max_calls=5, window_seconds=3600)

router = APIRouter(prefix="/api/v1/verification", tags=["verification"])


def _map_record(row: dict) -> dict:
    """Map a verification_records row to the member-safe response shape."""
    return {
        "id": row.get("id"),
        "user_id": row.get("user_id"),
        "verification_type": row.get("verification_type"),
        "status": row.get("status"),
        "method": row.get("method"),
        "provider": row.get("provider"),
        "submitted_at": row.get("submitted_at"),
        "reviewed_at": row.get("reviewed_at"),
        "failure_reason_code": row.get("failure_reason_code"),
        # reviewer notes and provider_reference intentionally omitted
        "created_at": row.get("created_at") or "",
        "updated_at": row.get("updated_at") or "",
    }


@router.get("", response_model=list[VerificationRecordResponse])
def list_verifications(current_user: AuthUser = Depends(get_authenticated_user)) -> list[dict]:
    """Return all verification records for the authenticated user."""
    client = create_user_scoped_client(current_user.token)

    response = (
        client.table("verification_records")
        .select("id,user_id,verification_type,status,method,provider,submitted_at,reviewed_at,failure_reason_code,created_at,updated_at")
        .eq("user_id", current_user.id)
        .order("created_at")
        .execute()
    )

    return [_map_record(row) for row in (response.data or [])]


@router.get("/summary")
def verification_summary(current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    """Return a condensed summary of each verification layer's status."""
    client = create_user_scoped_client(current_user.token)

    response = (
        client.table("verification_records")
        .select("verification_type,status")
        .eq("user_id", current_user.id)
        .execute()
    )

    rows = response.data or []
    # "professional" is the DB/backend term; frontend uses "profession"
    summary: dict[str, str] = {
        "email": "not_started",
        "phone": "not_started",
        "identity": "not_started",
        "profession": "not_started",
    }
    for row in rows:
        vtype = row.get("verification_type")
        # normalise DB value "professional" → frontend key "profession"
        key = "profession" if vtype == "professional" else vtype
        if key in summary:
            summary[key] = row.get("status", "not_started")

    return summary


@router.post("/start", response_model=VerificationRecordResponse, status_code=status.HTTP_201_CREATED)
def start_verification(
    payload: StartVerificationRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
    _rl: None = Depends(_verif_rate_limit),
) -> dict:
    """Start or restart a verification for the authenticated user.

    - If no record exists, creates one in 'pending' state.
    - If a record exists in 'not_started' or 'requires_action', updates it.
    - Cannot restart a 'verified' record.
    - Cannot restart a 'pending' record (already in progress).
    """
    client = create_user_scoped_client(current_user.token)

    from postgrest.exceptions import APIError as PostgRESTError

    try:
        existing = (
            client.table("verification_records")
            .select("id,status")
            .eq("user_id", current_user.id)
            .eq("verification_type", payload.verification_type)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        existing = None

    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).isoformat()

    existing_data = existing.data if existing is not None else None

    if existing_data:
        current_status = existing_data.get("status", "")
        if current_status == "verified":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"error": {"code": "ALREADY_VERIFIED", "message": "This layer is already verified"}},
            )
        if current_status == "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"error": {"code": "VERIFICATION_IN_PROGRESS", "message": "Verification is already in progress"}},
            )

        # Update existing record
        update_data: dict = {
            "status": "pending",
            "submitted_at": now,
            "updated_at": now,
            "failure_reason_code": None,
        }
        if payload.method:
            update_data["method"] = payload.method

        response = (
            client.table("verification_records")
            .update(update_data)
            .eq("id", existing_data["id"])
            .execute()
        )
    else:
        # Insert new record
        insert_data: dict = {
            "user_id": current_user.id,
            "verification_type": payload.verification_type,
            "status": "pending",
            "submitted_at": now,
        }
        if payload.method:
            insert_data["method"] = payload.method

        response = (
            client.table("verification_records")
            .insert(insert_data)
            .execute()
        )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "OPERATION_FAILED", "message": "Failed to start verification"}},
        )

    return _map_record(response.data[0])


@router.post("/confirm-otp", response_model=VerificationRecordResponse)
def confirm_otp_verification(
    layer: str,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Mark email or phone as verified after the client confirms a Supabase OTP.

    Security: user_id comes from the verified JWT (unforgeable). The backend
    independently checks Supabase Auth to confirm the email/phone is actually
    confirmed before writing 'verified' status — the client cannot self-grant
    verification by calling this endpoint without a real OTP having been confirmed.

    Only 'email' and 'phone' are accepted — identity and profession require admin review.
    """
    from postgrest.exceptions import APIError as PostgRESTError
    from app.supabase_client import get_service_client
    import os, httpx

    if layer not in ("email", "phone"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "INVALID_LAYER", "message": "Only email and phone can be self-confirmed"}},
        )

    # Independently verify the Supabase Auth user record
    supabase_url = os.getenv("SUPABASE_URL", "").rstrip("/")
    secret_key = os.getenv("SUPABASE_SECRET_KEY", "")

    confirmed = False
    if supabase_url and secret_key:
        try:
            with httpx.Client(timeout=10.0) as http:
                resp = http.get(
                    f"{supabase_url}/auth/v1/admin/users/{current_user.id}",
                    headers={"Authorization": f"Bearer {secret_key}", "apikey": secret_key},
                )
                if resp.status_code == 200:
                    user_data = resp.json()
                    if layer == "email":
                        confirmed = bool(user_data.get("email_confirmed_at"))
                    else:
                        confirmed = bool(user_data.get("phone_confirmed_at"))
        except Exception:
            pass

    if not confirmed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"error": {"code": "NOT_CONFIRMED", "message": f"{layer.title()} has not been confirmed in Supabase Auth yet"}},
        )

    from datetime import datetime, timezone
    svc = get_service_client()
    now = datetime.now(timezone.utc).isoformat()

    # Map frontend layer name to backend verification_type
    vtype = "email" if layer == "email" else "phone"

    try:
        existing = (
            svc.table("verification_records")
            .select("id,status")
            .eq("user_id", current_user.id)
            .eq("verification_type", vtype)
            .maybe_single()
            .execute()
        )
        existing_data = existing.data if existing else None
    except PostgRESTError:
        existing_data = None

    if existing_data:
        if existing_data.get("status") == "verified":
            return _map_record(existing_data | {"updated_at": now, "reviewed_at": now, "created_at": now})
        response = (
            svc.table("verification_records")
            .update({"status": "verified", "reviewed_at": now, "updated_at": now})
            .eq("id", existing_data["id"])
            .execute()
        )
    else:
        response = (
            svc.table("verification_records")
            .insert({
                "user_id": current_user.id,
                "verification_type": vtype,
                "status": "verified",
                "submitted_at": now,
                "reviewed_at": now,
            })
            .execute()
        )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "OPERATION_FAILED", "message": "Failed to confirm verification"}},
        )

    return _map_record(response.data[0])


@router.get("/eligibility", response_model=EligibilityResponse)
def check_eligibility(current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    """Return the authenticated user's matching eligibility status."""
    client = create_user_scoped_client(current_user.token)

    from postgrest.exceptions import APIError as PostgRESTError

    try:
        response = (
            client.table("member_status")
            .select("*")
            .eq("user_id", current_user.id)
            .maybe_single()
            .execute()
        )
        status_data = response.data if response is not None else None
    except PostgRESTError:
        status_data = None

    result = is_eligible_for_matching(status_data)

    return {
        "eligible": result.eligible,
        "codes": list(result.codes),
    }
