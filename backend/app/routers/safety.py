"""Safety endpoints — block/unblock/list-blocked.

Authorization model:
- A user may block any other user (even a stranger).
- Blocking is one-directional in the DB: blocker_id → target_id.
- FastAPI checks BOTH directions before allowing messaging (if A blocks B OR B blocks A
  → neither can message the other).
- RLS enforces that users can only see/manage their own blocker_id rows.
- The blocker_id is always taken from the verified JWT, never from the request body.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from postgrest.exceptions import APIError as PostgRESTError

from app.dependencies.auth import AuthUser, get_authenticated_user
from app.rate_limit import make_rate_limit_dep
from app.schemas import BlockRequest, ReportRequest
from app.supabase_client import create_user_scoped_client, get_service_client

router = APIRouter(prefix="/api/v1/blocks", tags=["safety"])
reports_router = APIRouter(prefix="/api/v1/reports", tags=["safety"])

_report_rate_limit = make_rate_limit_dep(max_calls=10, window_seconds=3600)


@router.get("", response_model=list[dict])
def list_blocked(
    current_user: AuthUser = Depends(get_authenticated_user),
) -> list[dict]:
    """Return all users the authenticated user has blocked."""
    client = create_user_scoped_client(current_user.token)
    try:
        resp = (
            client.table("user_blocks")
            .select("id,target_id,created_at")
            .eq("blocker_id", current_user.id)
            .order("created_at", desc=True)
            .execute()
        )
    except PostgRESTError:
        return []
    return resp.data or []


@router.post("", status_code=status.HTTP_201_CREATED)
def block_user(
    payload: BlockRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Block another user.

    Idempotent: blocking an already-blocked user returns 200-equivalent
    (the existing row is returned).
    """
    if payload.target_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "INVALID_TARGET", "message": "Cannot block yourself"}},
        )

    client = create_user_scoped_client(current_user.token)

    # Check for existing block
    try:
        existing = (
            client.table("user_blocks")
            .select("id,target_id,created_at")
            .eq("blocker_id", current_user.id)
            .eq("target_id", payload.target_id)
            .maybe_single()
            .execute()
        )
        if existing and existing.data:
            return existing.data
    except PostgRESTError:
        pass

    try:
        result = (
            client.table("user_blocks")
            .insert({"blocker_id": current_user.id, "target_id": payload.target_id})
            .execute()
        )
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "BLOCK_FAILED", "message": str(exc)}},
        ) from exc

    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "BLOCK_FAILED", "message": "Block not saved"}},
        )
    return result.data[0]


@router.delete("/{target_id}", status_code=status.HTTP_200_OK)
def unblock_user(
    target_id: str,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Remove a block. Idempotent — no error if the block did not exist."""
    client = create_user_scoped_client(current_user.token)
    try:
        client.table("user_blocks").delete().eq("blocker_id", current_user.id).eq("target_id", target_id).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "UNBLOCK_FAILED", "message": str(exc)}},
        ) from exc
    return {"ok": True}


# ---------------------------------------------------------------------------
# Internal helper used by conversations router
# ---------------------------------------------------------------------------

@reports_router.post("", status_code=status.HTTP_201_CREATED)
def report_user(
    payload: ReportRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
    _rl: None = Depends(_report_rate_limit),
) -> dict:
    """File a report against another user.

    Idempotent per (reporter, target, reason) — re-filing the same reason returns
    the existing record rather than a duplicate.
    """
    if payload.target_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": {"code": "INVALID_TARGET", "message": "Cannot report yourself"}},
        )

    client = create_user_scoped_client(current_user.token)

    # Idempotency check
    try:
        existing = (
            client.table("user_reports")
            .select("id,status,created_at")
            .eq("reporter_id", current_user.id)
            .eq("target_id", payload.target_id)
            .eq("reason", payload.reason)
            .maybe_single()
            .execute()
        )
        if existing and existing.data:
            return existing.data
    except PostgRESTError:
        pass

    try:
        insert_data: dict = {
            "reporter_id": current_user.id,
            "target_id": payload.target_id,
            "reason": payload.reason,
        }
        if payload.notes is not None:
            insert_data["notes"] = payload.notes

        result = client.table("user_reports").insert(insert_data).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "REPORT_FAILED", "message": str(exc)}},
        ) from exc

    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "REPORT_FAILED", "message": "Report not saved"}},
        )
    return result.data[0]


# ---------------------------------------------------------------------------
# Internal helper used by conversations router
# ---------------------------------------------------------------------------


def check_pair_not_blocked(
    svc_client,
    user_a_id: str,
    user_b_id: str,
    *,
    read_only: bool = False,
) -> None:
    """Raise HTTP error if either user has blocked the other.

    Uses the service client so we can check both directions without
    exposing who blocked whom to the calling user.

    read_only=True → raises 404 (caller doesn't learn the conversation exists).
    read_only=False → raises 403 BLOCKED (caller is a participant, just can't send).
    """
    try:
        resp = (
            svc_client.table("user_blocks")
            .select("id")
            .or_(
                f"and(blocker_id.eq.{user_a_id},target_id.eq.{user_b_id}),"
                f"and(blocker_id.eq.{user_b_id},target_id.eq.{user_a_id})"
            )
            .limit(1)
            .execute()
        )
        if resp.data:
            if read_only:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail={"error": {"code": "NOT_FOUND", "message": "Conversation not found"}},
                )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"error": {"code": "BLOCKED", "message": "Messaging is not available between these users"}},
            )
    except HTTPException:
        raise
    except PostgRESTError:
        # Fail open — do not block messaging on a DB read error
        pass
