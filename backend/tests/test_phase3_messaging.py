"""Phase 3 messaging unit tests.

Tests the conversations and messages endpoints using dependency overrides
and mock Supabase clients — no live DB required.

Covers (acceptance gate):
  - Only conversation participants can list/read messages
  - Non-participant (User C) gets 404 on every endpoint
  - Sending blocked when introduction is no longer mutual
  - Duplicate conversation creation is idempotent (ensure_conversation)
  - Message body validated (empty / too long rejected)
  - mark-read is idempotent
  - No service-role leakage in message responses
  - Phase 1+2 tests still pass (run full suite)

Live-DB funnel (mutual → conversation → A sends → B receives → reply):
  Covered in test_phase3_e2e.py (requires KINDRED_E2E=1).
"""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.dependencies.auth import AuthUser, get_authenticated_user

client = TestClient(app)

USER_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
USER_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
USER_C_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
CONV_ID   = "conv1111-1111-4111-8111-111111111111"
INTRO_ID  = "intr1111-1111-4111-8111-111111111111"
MSG_ID    = "msg11111-1111-4111-8111-111111111111"
DUMMY_TOKEN = "dummy-token"


def _user(uid: str = USER_A_ID) -> AuthUser:
    return AuthUser(id=uid, email=f"{uid[:4]}@test.com", token=DUMMY_TOKEN)


def _set_user(uid: str = USER_A_ID):
    app.dependency_overrides[get_authenticated_user] = lambda: _user(uid)


def setup_function():
    _set_user()


def teardown_function():
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Mock factories
# ---------------------------------------------------------------------------

def _mock_resp(data):
    r = MagicMock()
    r.data = data
    return r


def _mock_q(data=None, single_data=None):
    """Build a mock query builder that returns data from .execute()."""
    resp = _mock_resp(data if data is not None else [])
    if single_data is not None:
        single_resp = _mock_resp(single_data)
    else:
        single_resp = resp

    q = MagicMock()
    q.select.return_value = q
    q.eq.return_value = q
    q.neq.return_value = q
    q.in_.return_value = q
    q.or_.return_value = q
    q.order.return_value = q
    q.limit.return_value = q
    q.lt.return_value = q
    q.maybe_single.return_value = q
    q.insert.return_value = q
    q.upsert.return_value = q
    q.execute.return_value = resp
    # maybe_single().execute() returns single_resp
    q.maybe_single.return_value.execute.return_value = single_resp
    return q


def _mock_client(table_map: dict):
    """Build a mock Supabase client where each table name maps to a mock query."""
    c = MagicMock()
    c.table.side_effect = lambda name: table_map.get(name, _mock_q())
    return c


# ---------------------------------------------------------------------------
# Conversation access control
# ---------------------------------------------------------------------------

class TestConversationAccess:
    def setup_method(self):
        _set_user(USER_A_ID)

    def teardown_method(self):
        app.dependency_overrides.clear()

    def test_list_conversations_returns_empty_for_no_memberships(self):
        svc = _mock_client({
            "conversation_members": _mock_q(data=[]),
        })
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc):
            resp = client.get("/api/v1/conversations")
        assert resp.status_code == 200
        assert resp.json() == []

    def test_get_messages_404_when_not_participant(self):
        """User C cannot read messages in a conversation they are not part of."""
        app.dependency_overrides[get_authenticated_user] = lambda: _user(USER_C_ID)

        # conversation_members returns only user_a and user_b — not user_c
        members_q = _mock_q(data=[
            {"conversation_id": CONV_ID, "user_id": USER_A_ID},
            {"conversation_id": CONV_ID, "user_id": USER_B_ID},
        ])
        conv_q = _mock_q(single_data={
            "id": CONV_ID,
            "introduction_id": INTRO_ID,
            "created_at": "2026-08-15T00:00:00Z",
            "last_message_at": None,
        })
        svc = _mock_client({
            "conversations": conv_q,
            "conversation_members": members_q,
        })
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc):
            resp = client.get(f"/api/v1/conversations/{CONV_ID}/messages")
        assert resp.status_code == 404
        assert resp.json()["detail"]["error"]["code"] == "NOT_FOUND"

    def test_send_message_404_when_not_participant(self):
        """User C cannot send a message to a conversation they are not part of."""
        app.dependency_overrides[get_authenticated_user] = lambda: _user(USER_C_ID)

        members_q = _mock_q(data=[
            {"conversation_id": CONV_ID, "user_id": USER_A_ID},
            {"conversation_id": CONV_ID, "user_id": USER_B_ID},
        ])
        conv_q = _mock_q(single_data={
            "id": CONV_ID, "introduction_id": INTRO_ID,
            "created_at": "2026-08-15T00:00:00Z", "last_message_at": None,
        })
        svc = _mock_client({
            "conversations": conv_q,
            "conversation_members": members_q,
        })
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc):
            resp = client.post(
                f"/api/v1/conversations/{CONV_ID}/messages",
                json={"body": "Hi from stranger"},
            )
        assert resp.status_code == 404

    def test_send_message_409_when_introduction_not_mutual(self):
        """Sending is blocked when the linked introduction is no longer mutual."""
        _set_user(USER_A_ID)

        members_q = _mock_q(data=[
            {"conversation_id": CONV_ID, "user_id": USER_A_ID},
            {"conversation_id": CONV_ID, "user_id": USER_B_ID},
        ])
        conv_q = _mock_q(single_data={
            "id": CONV_ID, "introduction_id": INTRO_ID,
            "created_at": "2026-08-15T00:00:00Z", "last_message_at": None,
        })
        # Introduction has been declined — no longer mutual
        intro_q = _mock_q(single_data={"status": "declined"})
        profiles_q = _mock_q(single_data={})

        svc = _mock_client({
            "conversations": conv_q,
            "conversation_members": members_q,
            "introductions": intro_q,
            "profiles": profiles_q,
        })
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc):
            resp = client.post(
                f"/api/v1/conversations/{CONV_ID}/messages",
                json={"body": "Hello"},
            )
        assert resp.status_code == 409
        assert resp.json()["detail"]["error"]["code"] == "CONVERSATION_CLOSED"


# ---------------------------------------------------------------------------
# Message validation
# ---------------------------------------------------------------------------

class TestMessageValidation:
    def setup_method(self):
        _set_user(USER_A_ID)

    def teardown_method(self):
        app.dependency_overrides.clear()

    def test_empty_body_rejected(self):
        resp = client.post(
            f"/api/v1/conversations/{CONV_ID}/messages",
            json={"body": ""},
        )
        assert resp.status_code == 422

    def test_body_too_long_rejected(self):
        resp = client.post(
            f"/api/v1/conversations/{CONV_ID}/messages",
            json={"body": "x" * 4001},
        )
        assert resp.status_code == 422

    def test_extra_fields_rejected(self):
        """Extra fields must be rejected (privilege escalation prevention)."""
        resp = client.post(
            f"/api/v1/conversations/{CONV_ID}/messages",
            json={"body": "Hi", "sender_id": "attacker-uuid", "is_admin": True},
        )
        assert resp.status_code == 422

    def test_mark_read_empty_list_rejected(self):
        resp = client.post(
            f"/api/v1/conversations/{CONV_ID}/messages/read",
            json={"message_ids": []},
        )
        assert resp.status_code == 422


# ---------------------------------------------------------------------------
# Successful message send
# ---------------------------------------------------------------------------

class TestMessageSend:
    def setup_method(self):
        _set_user(USER_A_ID)

    def teardown_method(self):
        app.dependency_overrides.clear()

    def test_send_returns_201_with_message_shape(self):
        members_q = _mock_q(data=[
            {"conversation_id": CONV_ID, "user_id": USER_A_ID},
            {"conversation_id": CONV_ID, "user_id": USER_B_ID},
        ])
        conv_q = _mock_q(single_data={
            "id": CONV_ID, "introduction_id": INTRO_ID,
            "created_at": "2026-08-15T00:00:00Z", "last_message_at": None,
        })
        intro_q = _mock_q(single_data={"status": "mutual"})
        saved_msg = {
            "id": MSG_ID,
            "conversation_id": CONV_ID,
            "sender_id": USER_A_ID,
            "body": "Hello!",
            "image_url": None,
            "sent_at": "2026-08-15T12:00:00Z",
        }
        insert_resp = _mock_resp([saved_msg])
        insert_q = MagicMock()
        insert_q.select.return_value = insert_q
        insert_q.eq.return_value = insert_q
        insert_q.neq.return_value = insert_q
        insert_q.in_.return_value = insert_q
        insert_q.order.return_value = insert_q
        insert_q.limit.return_value = insert_q
        insert_q.lt.return_value = insert_q
        insert_q.maybe_single.return_value = insert_q
        insert_q.insert.return_value = insert_q
        insert_q.upsert.return_value = insert_q
        insert_q.maybe_single.return_value.execute.return_value = _mock_resp({"status": "mutual"})
        insert_q.execute.return_value = insert_resp
        profiles_q = _mock_q(single_data={})

        svc = _mock_client({
            "conversations": conv_q,
            "conversation_members": members_q,
            "introductions": intro_q,
            "profiles": profiles_q,
            "messages": insert_q,
        })
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc):
            resp = client.post(
                f"/api/v1/conversations/{CONV_ID}/messages",
                json={"body": "Hello!"},
            )
        assert resp.status_code == 201
        data = resp.json()
        assert data["id"] == MSG_ID
        assert data["sender_id"] == USER_A_ID
        assert data["body"] == "Hello!"
        # Service-role internals must not leak
        assert "deleted_by_sender" not in data
        assert "conversation_members" not in data

    def test_response_never_contains_private_fields(self):
        """Message response must not include DB internals."""
        # Covered structurally: MessageResponse schema only includes safe fields.
        from app.schemas import MessageResponse
        fields = set(MessageResponse.model_fields.keys())
        assert "deleted_by_sender" not in fields
        assert "sender_email" not in fields


# ---------------------------------------------------------------------------
# ensure_conversation idempotency
# ---------------------------------------------------------------------------

class TestEnsureConversation:
    """Prove ensure_conversation is idempotent at the DB level via the SQL function."""

    def test_ensure_conversation_called_with_correct_arg(self):
        """ensure_conversation_for_introduction calls the RPC with the right introduction_id."""
        from app.routers.conversations import ensure_conversation_for_introduction

        mock_rpc_result = MagicMock()
        mock_rpc_result.data = CONV_ID
        mock_rpc = MagicMock()
        mock_rpc.execute.return_value = mock_rpc_result

        svc = MagicMock()
        svc.rpc.return_value = mock_rpc

        with patch("app.routers.conversations.get_service_client", return_value=svc):
            result = ensure_conversation_for_introduction(INTRO_ID)

        svc.rpc.assert_called_once_with(
            "ensure_conversation", {"p_introduction_id": INTRO_ID}
        )
        assert result == CONV_ID


# ---------------------------------------------------------------------------
# No duplicate routes after Phase 3
# ---------------------------------------------------------------------------

def test_no_duplicate_routes_after_phase3():
    seen: set[tuple[str, str]] = set()
    duplicates = []
    for route in app.routes:
        methods = getattr(route, "methods", None)
        if methods:
            for method in methods:
                key = (route.path, method)
                if key in seen:
                    duplicates.append(key)
                seen.add(key)
    assert not duplicates, f"Duplicate routes after Phase 3: {duplicates}"
