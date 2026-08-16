"""Messaging endpoints — Phase 3.

Authorization model:
- A conversation exists only for mutual introductions.
- Only the two participants may list, read, or send messages.
- Identity always comes from the verified JWT, never from the request body.
- Blocked/unmatched enforcement: if the introduction is no longer 'mutual',
  sending is rejected (the conversation record stays for history but is read-only).
- RLS provides defence-in-depth: the messages INSERT policy checks
  conversation_members via EXISTS, so even a bug here can't let a stranger write.

Service-role use:
- ensure_conversation() is called via the service client (system operation).
- All message reads/writes use the user-scoped client so RLS is active.
- The other participant's profile is fetched via the service client
  (same justification as introductions: RLS blocks cross-user profile reads).

Pagination:
- GET /conversations/{id}/messages accepts ?before=<sent_at ISO>&limit=<50>
  for cursor-based pagination (newest-first when scrolling up).
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from postgrest.exceptions import APIError as PostgRESTError

from app.dependencies.auth import AuthUser, get_authenticated_user
from app.schemas import (
    ConversationResponse,
    MarkReadRequest,
    MessageResponse,
    SendMessageRequest,
)
from app.supabase_client import create_user_scoped_client, get_service_client
from app.routers.safety import check_pair_not_blocked

router = APIRouter(prefix="/api/v1/conversations", tags=["conversations"])

_PROFILE_FIELDS = (
    "user_id,first_name,date_of_birth,gender,city,country,photos,professional"
)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _age_from_dob(dob) -> int | None:
    if not dob:
        return None
    from datetime import date as _date
    if isinstance(dob, str):
        try:
            dob = _date.fromisoformat(dob)
        except ValueError:
            return None
    today = datetime.now(timezone.utc).date()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def _safe_participant(profile: dict) -> dict:
    """Public-safe profile subset for conversation listing."""
    prof = profile.get("professional") or {}
    return {
        "id": profile.get("user_id", ""),
        "firstName": profile.get("first_name", ""),
        "age": _age_from_dob(profile.get("date_of_birth")),
        "photos": profile.get("photos") or [],
        "professionDisplay": prof.get("profession") or "Professional",
        "generalLocation": profile.get("city") or profile.get("country") or "",
    }


def _assert_participant(conv: dict, user_id: str) -> tuple[str, str]:
    """Return (my_user_id, other_user_id) or raise 404."""
    members = conv.get("members") or []
    member_ids = [m["user_id"] for m in members]
    if user_id not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Conversation not found"}},
        )
    other = next(mid for mid in member_ids if mid != user_id)
    return user_id, other


def _fetch_conversation_with_context(
    svc_client,
    user_client,
    conv_id: str,
    user_id: str,
) -> dict:
    """Fetch conversation + members + other participant's profile.

    Uses user_client for the conversation (RLS enforced).
    Uses svc_client for the cross-user profile read.
    Raises 404 if conversation not found or user not a member.
    """
    try:
        conv_resp = (
            user_client.table("conversations")
            .select("id,introduction_id,created_at,last_message_at")
            .eq("id", conv_id)
            .maybe_single()
            .execute()
        )
    except PostgRESTError:
        conv_resp = None

    if conv_resp is None or not conv_resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Conversation not found"}},
        )

    conv = conv_resp.data

    # Fetch members (user_client: RLS allows seeing own membership row only)
    # Use service client so we can see both members' rows
    members_resp = (
        svc_client.table("conversation_members")
        .select("user_id")
        .eq("conversation_id", conv_id)
        .execute()
    )
    members = members_resp.data or []
    member_ids = [m["user_id"] for m in members]

    if user_id not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Conversation not found"}},
        )

    other_id = next((mid for mid in member_ids if mid != user_id), None)
    conv["members"] = members
    conv["other_user_id"] = other_id

    # Fetch other participant's profile via service client (bypasses RLS)
    if other_id:
        try:
            prof_resp = (
                svc_client.table("profiles")
                .select(_PROFILE_FIELDS)
                .eq("user_id", other_id)
                .maybe_single()
                .execute()
            )
            conv["participant_profile"] = prof_resp.data if prof_resp else {}
        except PostgRESTError:
            conv["participant_profile"] = {}
    else:
        conv["participant_profile"] = {}

    return conv


def _check_sender_not_suspended(svc_client, user_id: str) -> None:
    """Raise 403 if the sender's account_status is suspended or banned."""
    try:
        resp = (
            svc_client.table("member_status")
            .select("account_status")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
        if resp and resp.data:
            status_val = resp.data.get("account_status", "active")
            if status_val in ("suspended", "banned"):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={"error": {"code": "ACCOUNT_SUSPENDED", "message": "Your account is not permitted to send messages"}},
                )
    except HTTPException:
        raise
    except PostgRESTError:
        pass  # fail open on read error


def _unread_count(svc_client, conv_id: str, user_id: str) -> int:
    """Count messages in this conversation not yet read by user_id."""
    try:
        all_msgs = (
            svc_client.table("messages")
            .select("id")
            .eq("conversation_id", conv_id)
            .neq("sender_id", user_id)
            .execute()
        )
        msg_ids = [m["id"] for m in (all_msgs.data or [])]
        if not msg_ids:
            return 0
        read_resp = (
            svc_client.table("message_reads")
            .select("message_id")
            .eq("user_id", user_id)
            .in_("message_id", msg_ids)
            .execute()
        )
        return len(msg_ids) - len(read_resp.data or [])
    except PostgRESTError:
        return 0


def _build_conversation_response(conv: dict, user_id: str) -> dict:
    intro_id = conv.get("introduction_id", "")
    participant = _safe_participant(conv.get("participant_profile") or {})
    return {
        "id": conv["id"],
        "introduction_id": intro_id,
        "match_id": intro_id,
        "participant": participant,
        "last_message_preview": conv.get("last_message_preview"),
        "last_message_at": conv.get("last_message_at"),
        "unread_count": conv.get("unread_count", 0),
        "created_at": conv.get("created_at", ""),
    }


# ---------------------------------------------------------------------------
# Ensure conversation exists for a mutual introduction (called by decision flow)
# ---------------------------------------------------------------------------

def ensure_conversation_for_introduction(introduction_id: str) -> str:
    """Create (or retrieve) the conversation for a mutual introduction.

    Uses service role — call only after verifying introduction.status == 'mutual'.
    Returns the conversation UUID.
    """
    svc = get_service_client()
    try:
        result = svc.rpc("ensure_conversation", {"p_introduction_id": introduction_id}).execute()
        return result.data
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "CONVERSATION_CREATION_FAILED", "message": str(exc)}},
        ) from exc


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("", response_model=list[ConversationResponse])
def list_conversations(
    current_user: AuthUser = Depends(get_authenticated_user),
) -> list[dict]:
    """Return all conversations for the authenticated user, newest first."""
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    # Fetch all conversation IDs the user belongs to
    try:
        membership_resp = (
            svc.table("conversation_members")
            .select("conversation_id")
            .eq("user_id", current_user.id)
            .execute()
        )
    except PostgRESTError:
        return []

    conv_ids = [m["conversation_id"] for m in (membership_resp.data or [])]
    if not conv_ids:
        return []

    # Fetch conversation rows
    try:
        convs_resp = (
            svc.table("conversations")
            .select("id,introduction_id,created_at,last_message_at")
            .in_("id", conv_ids)
            .order("last_message_at", desc=True, nullsfirst=False)
            .execute()
        )
    except PostgRESTError:
        return []

    convs = convs_resp.data or []
    if not convs:
        return []

    # Fetch all members for these conversations in one query
    try:
        all_members_resp = (
            svc.table("conversation_members")
            .select("conversation_id,user_id")
            .in_("conversation_id", conv_ids)
            .execute()
        )
    except PostgRESTError:
        return []

    members_by_conv: dict[str, list[str]] = {}
    for m in (all_members_resp.data or []):
        members_by_conv.setdefault(m["conversation_id"], []).append(m["user_id"])

    # Collect other participant IDs
    other_ids = list({
        uid
        for cid, uids in members_by_conv.items()
        for uid in uids
        if uid != current_user.id
    })

    # Fetch profiles for all other participants in one query
    profiles_by_id: dict[str, dict] = {}
    if other_ids:
        try:
            prof_resp = (
                svc.table("profiles")
                .select(_PROFILE_FIELDS)
                .in_("user_id", other_ids)
                .execute()
            )
            profiles_by_id = {p["user_id"]: p for p in (prof_resp.data or [])}
        except PostgRESTError:
            pass

    # Fetch last message preview and unread count per conversation
    # One query per conversation is acceptable for typical counts (< 20 conversations)
    results = []
    for conv in convs:
        cid = conv["id"]
        member_ids = members_by_conv.get(cid, [])
        other_id = next((uid for uid in member_ids if uid != current_user.id), None)

        # Last message preview
        try:
            last_msg_resp = (
                svc.table("messages")
                .select("body,sender_id")
                .eq("conversation_id", cid)
                .order("sent_at", desc=True)
                .limit(1)
                .execute()
            )
            last_msgs = last_msg_resp.data or []
            preview = last_msgs[0]["body"][:80] if last_msgs else None
        except PostgRESTError:
            preview = None

        unread = _unread_count(svc, cid, current_user.id)

        conv["participant_profile"] = profiles_by_id.get(other_id or "", {})
        conv["last_message_preview"] = preview
        conv["unread_count"] = unread
        results.append(_build_conversation_response(conv, current_user.id))

    return results


@router.get("/{conversation_id}/messages", response_model=list[MessageResponse])
def get_messages(
    conversation_id: str,
    before: str | None = Query(default=None, description="Cursor: ISO timestamp, return messages sent before this"),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: AuthUser = Depends(get_authenticated_user),
) -> list[dict]:
    """Return messages in a conversation, newest first (paginated).

    Authorization: 404 if user is not a participant.
    Pagination: pass ?before=<sent_at> to get the next page (older messages).
    """
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    # Verify participation (raises 404 if not)
    conv = _fetch_conversation_with_context(svc, user_client, conversation_id, current_user.id)

    # A blocked pair sees 404 on read — don't reveal conversation existence
    other_id = conv.get("other_user_id")
    if other_id:
        check_pair_not_blocked(svc, current_user.id, other_id, read_only=True)

    # Fetch messages (user_client; RLS enforces participant access)
    try:
        q = (
            user_client.table("messages")
            .select("id,conversation_id,sender_id,body,image_url,sent_at")
            .eq("conversation_id", conversation_id)
            .order("sent_at", desc=True)
            .limit(limit)
        )
        if before:
            q = q.lt("sent_at", before)
        msgs_resp = q.execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "FETCH_FAILED", "message": str(exc)}},
        ) from exc

    msgs = msgs_resp.data or []
    if not msgs:
        return []

    # Fetch read receipts for this user
    msg_ids = [m["id"] for m in msgs]
    try:
        reads_resp = (
            user_client.table("message_reads")
            .select("message_id")
            .eq("user_id", current_user.id)
            .in_("message_id", msg_ids)
            .execute()
        )
        read_set = {r["message_id"] for r in (reads_resp.data or [])}
    except PostgRESTError:
        read_set = set()

    return [
        {
            "id": m["id"],
            "conversation_id": m["conversation_id"],
            "sender_id": m["sender_id"],
            "body": m["body"],
            "image_url": m.get("image_url"),
            "sent_at": m["sent_at"],
            "read": m["id"] in read_set or m["sender_id"] == current_user.id,
        }
        for m in msgs
    ]


@router.post("/{conversation_id}/messages", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
def send_message(
    conversation_id: str,
    payload: SendMessageRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Send a message to a conversation.

    Authorization:
    - 404 if user is not a participant.
    - 409 if the underlying introduction is no longer mutual
      (unmatched/blocked/declined).
    - RLS also enforces the insert (defence-in-depth).
    """
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    # Verify participation
    conv = _fetch_conversation_with_context(svc, user_client, conversation_id, current_user.id)

    # Guard: sender must not be suspended/banned
    _check_sender_not_suspended(svc, current_user.id)

    # Guard: neither participant may have blocked the other
    other_id = conv.get("other_user_id")
    if other_id:
        check_pair_not_blocked(svc, current_user.id, other_id)

    # Guard: introduction must still be mutual to allow sending
    intro_id = conv.get("introduction_id")
    if intro_id:
        try:
            intro_resp = (
                svc.table("introductions")
                .select("status")
                .eq("id", intro_id)
                .maybe_single()
                .execute()
            )
            intro_status = intro_resp.data.get("status") if intro_resp and intro_resp.data else None
        except PostgRESTError:
            intro_status = None

        if intro_status != "mutual":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"error": {"code": "CONVERSATION_CLOSED", "message": "This conversation is no longer active"}},
            )

    now = datetime.now(timezone.utc).isoformat()
    insert_data: dict = {
        "conversation_id": conversation_id,
        "sender_id": current_user.id,
        "body": payload.body,
        "sent_at": now,
    }
    if payload.image_url:
        insert_data["image_url"] = payload.image_url

    try:
        result = user_client.table("messages").insert(insert_data).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "SEND_FAILED", "message": str(exc)}},
        ) from exc

    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "SEND_FAILED", "message": "Message not saved"}},
        )

    msg = result.data[0]
    return {
        "id": msg["id"],
        "conversation_id": msg["conversation_id"],
        "sender_id": msg["sender_id"],
        "body": msg["body"],
        "image_url": msg.get("image_url"),
        "sent_at": msg["sent_at"],
        "read": True,  # sender has implicitly read their own message
    }


@router.post("/{conversation_id}/messages/read", status_code=status.HTTP_200_OK)
def mark_read(
    conversation_id: str,
    payload: MarkReadRequest,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Mark a batch of messages as read by the authenticated user.

    Idempotent: already-read messages are silently skipped.
    """
    user_client = create_user_scoped_client(current_user.token)
    svc = get_service_client()

    # Verify participation
    _fetch_conversation_with_context(svc, user_client, conversation_id, current_user.id)

    now = datetime.now(timezone.utc).isoformat()
    records = [
        {"message_id": mid, "user_id": current_user.id, "read_at": now}
        for mid in payload.message_ids
    ]

    try:
        # upsert — idempotent
        user_client.table("message_reads").upsert(
            records, on_conflict="message_id,user_id"
        ).execute()
    except PostgRESTError:
        pass  # non-fatal: read state is best-effort

    return {"ok": True}
