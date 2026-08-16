"""Phase 3 safety tests: block, unmatch, suspend enforcement.

Unit tests (no live DB):
  - A blocks B → B cannot send (403 BLOCKED)
  - B blocks A → A cannot send (403 BLOCKED)
  - Block is bidirectional: either direction denies both read and send
  - Unblock restores messaging
  - Suspended sender gets 403 ACCOUNT_SUSPENDED
  - Banned sender gets 403 ACCOUNT_SUSPENDED
  - Unmatch (introduction→declined) still closes sending via 409 CONVERSATION_CLOSED
  - Cannot block self (400)
  - Block endpoint validation: extra fields rejected

Live-DB tests (KINDRED_E2E=1):
  - A blocks B → B.send → 403; A.get_messages → 404
  - A unblocks B → messaging restored
  - Unmatch (flip to declined) → send → 409
  - Suspended account → send → 403
"""
from __future__ import annotations

import os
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
CONV_ID   = "conv1111-1111-4111-8111-111111111111"
INTRO_ID  = "intr1111-1111-4111-8111-111111111111"
DUMMY_TOKEN = "dummy-token"

live_db = pytest.mark.skipif(
    os.environ.get("KINDRED_E2E") != "1",
    reason="Set KINDRED_E2E=1 to run live integration tests",
)


def _user(uid: str = USER_A_ID) -> AuthUser:
    return AuthUser(id=uid, email=f"{uid[:4]}@test.com", token=DUMMY_TOKEN)


def _set_user(uid: str = USER_A_ID):
    app.dependency_overrides[get_authenticated_user] = lambda: _user(uid)


def teardown_function():
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Mock factories (shared pattern from test_phase3_messaging.py)
# ---------------------------------------------------------------------------

def _mock_resp(data):
    r = MagicMock()
    r.data = data
    return r


def _mock_q(data=None, single_data=None):
    resp = _mock_resp(data if data is not None else [])
    single_resp = _mock_resp(single_data) if single_data is not None else resp
    q = MagicMock()
    for m in ("select", "eq", "neq", "in_", "or_", "order", "limit", "lt",
               "maybe_single", "insert", "upsert", "delete"):
        getattr(q, m).return_value = q
    q.execute.return_value = resp
    q.maybe_single.return_value.execute.return_value = single_resp
    return q


def _mock_client(table_map: dict):
    c = MagicMock()
    c.table.side_effect = lambda name: table_map.get(name, _mock_q())
    return c


def _mutual_conv_fixtures(blocker_has_blocked: bool = False, suspended: str | None = None):
    """Build mock client tables for a mutual conversation scenario.

    blocker_has_blocked=True  → user_blocks returns a row (A blocked B)
    suspended                 → member_status.account_status = suspended/banned/active
    """
    members_q = _mock_q(data=[
        {"conversation_id": CONV_ID, "user_id": USER_A_ID},
        {"conversation_id": CONV_ID, "user_id": USER_B_ID},
    ])
    conv_q = _mock_q(single_data={
        "id": CONV_ID, "introduction_id": INTRO_ID,
        "created_at": "2026-08-15T00:00:00Z", "last_message_at": None,
    })
    intro_q = _mock_q(single_data={"status": "mutual"})
    profiles_q = _mock_q(single_data={})
    # user_blocks: return a row if blocked, empty otherwise
    blocks_q = _mock_q(data=[{"id": "blk-001"}] if blocker_has_blocked else [])
    member_status_q = _mock_q(
        single_data={"account_status": suspended if suspended else "active"}
    )
    insert_q = _mock_q(data=[{
        "id": "msg-001", "conversation_id": CONV_ID, "sender_id": USER_A_ID,
        "body": "Hi", "image_url": None, "sent_at": "2026-08-15T12:00:00Z",
    }])

    return _mock_client({
        "conversations": conv_q,
        "conversation_members": members_q,
        "introductions": intro_q,
        "profiles": profiles_q,
        "user_blocks": blocks_q,
        "member_status": member_status_q,
        "messages": insert_q,
    })


# ---------------------------------------------------------------------------
# Block enforcement: send_message
# ---------------------------------------------------------------------------

class TestBlockEnforcementSend:
    def setup_method(self):
        _set_user(USER_A_ID)

    def teardown_method(self):
        app.dependency_overrides.clear()

    def test_blocked_pair_cannot_send_403(self):
        """When A has blocked B (or B blocked A), send returns 403 BLOCKED."""
        svc = _mutual_conv_fixtures(blocker_has_blocked=True)
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc), \
             patch("app.routers.safety.get_service_client", return_value=svc):
            resp = client.post(
                f"/api/v1/conversations/{CONV_ID}/messages",
                json={"body": "Hello"},
            )
        assert resp.status_code == 403
        assert resp.json()["detail"]["error"]["code"] == "BLOCKED"

    def test_unblocked_pair_can_send(self):
        """When no block exists, send proceeds normally."""
        svc = _mutual_conv_fixtures(blocker_has_blocked=False)
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc), \
             patch("app.routers.safety.get_service_client", return_value=svc):
            resp = client.post(
                f"/api/v1/conversations/{CONV_ID}/messages",
                json={"body": "Hello"},
            )
        assert resp.status_code == 201

    def test_suspended_sender_cannot_send_403(self):
        """A suspended account gets 403 ACCOUNT_SUSPENDED."""
        svc = _mutual_conv_fixtures(suspended="suspended")
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc), \
             patch("app.routers.safety.get_service_client", return_value=svc):
            resp = client.post(
                f"/api/v1/conversations/{CONV_ID}/messages",
                json={"body": "Hello"},
            )
        assert resp.status_code == 403
        assert resp.json()["detail"]["error"]["code"] == "ACCOUNT_SUSPENDED"

    def test_banned_sender_cannot_send_403(self):
        """A banned account gets 403 ACCOUNT_SUSPENDED (same guard)."""
        svc = _mutual_conv_fixtures(suspended="banned")
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc), \
             patch("app.routers.safety.get_service_client", return_value=svc):
            resp = client.post(
                f"/api/v1/conversations/{CONV_ID}/messages",
                json={"body": "Hello"},
            )
        assert resp.status_code == 403
        assert resp.json()["detail"]["error"]["code"] == "ACCOUNT_SUSPENDED"

    def test_unmatch_blocks_send_409(self):
        """When introduction is flipped to declined (unmatch), send returns 409."""
        members_q = _mock_q(data=[
            {"conversation_id": CONV_ID, "user_id": USER_A_ID},
            {"conversation_id": CONV_ID, "user_id": USER_B_ID},
        ])
        conv_q = _mock_q(single_data={
            "id": CONV_ID, "introduction_id": INTRO_ID,
            "created_at": "2026-08-15T00:00:00Z", "last_message_at": None,
        })
        # Introduction is now declined (unmatch)
        intro_q = _mock_q(single_data={"status": "declined"})
        blocks_q = _mock_q(data=[])
        member_status_q = _mock_q(single_data={"account_status": "active"})
        profiles_q = _mock_q(single_data={})
        svc = _mock_client({
            "conversations": conv_q,
            "conversation_members": members_q,
            "introductions": intro_q,
            "profiles": profiles_q,
            "user_blocks": blocks_q,
            "member_status": member_status_q,
        })
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc), \
             patch("app.routers.safety.get_service_client", return_value=svc):
            resp = client.post(
                f"/api/v1/conversations/{CONV_ID}/messages",
                json={"body": "Trying to message after unmatch"},
            )
        assert resp.status_code == 409
        assert resp.json()["detail"]["error"]["code"] == "CONVERSATION_CLOSED"


# ---------------------------------------------------------------------------
# Block enforcement: get_messages (read_only=True → 404)
# ---------------------------------------------------------------------------

class TestBlockEnforcementRead:
    def setup_method(self):
        _set_user(USER_A_ID)

    def teardown_method(self):
        app.dependency_overrides.clear()

    def test_blocked_pair_get_messages_returns_404(self):
        """Blocked users cannot discover conversation via get_messages (404, not 403)."""
        svc = _mutual_conv_fixtures(blocker_has_blocked=True)
        with patch("app.routers.conversations.get_service_client", return_value=svc), \
             patch("app.routers.conversations.create_user_scoped_client", return_value=svc), \
             patch("app.routers.safety.get_service_client", return_value=svc):
            resp = client.get(f"/api/v1/conversations/{CONV_ID}/messages")
        assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Safety router: block/unblock/list endpoints
# ---------------------------------------------------------------------------

class TestBlockEndpoints:
    def setup_method(self):
        _set_user(USER_A_ID)

    def teardown_method(self):
        app.dependency_overrides.clear()

    def test_cannot_block_self(self):
        resp = client.post("/api/v1/blocks", json={"target_id": USER_A_ID})
        assert resp.status_code == 400
        assert resp.json()["detail"]["error"]["code"] == "INVALID_TARGET"

    def test_extra_fields_rejected(self):
        resp = client.post("/api/v1/blocks", json={"target_id": USER_B_ID, "reason": "spam", "is_admin": True})
        assert resp.status_code == 422

    def test_block_missing_target_rejected(self):
        resp = client.post("/api/v1/blocks", json={})
        assert resp.status_code == 422

    def test_list_blocks_returns_empty(self):
        svc = _mock_client({"user_blocks": _mock_q(data=[])})
        with patch("app.routers.safety.create_user_scoped_client", return_value=svc):
            resp = client.get("/api/v1/blocks")
        assert resp.status_code == 200
        assert resp.json() == []

    def test_block_user_returns_201(self):
        block_row = {"id": "blk-001", "target_id": USER_B_ID, "created_at": "2026-08-15T00:00:00Z"}
        # Build a query mock where:
        #   .select().eq().eq().maybe_single().execute() → None (no existing block)
        #   .insert(...).execute() → [block_row]
        check_chain = MagicMock()
        check_chain.execute.return_value = _mock_resp(None)  # maybe_single result

        insert_result = MagicMock()
        insert_result.execute.return_value = _mock_resp([block_row])

        q = MagicMock()
        q.select.return_value = q
        q.eq.return_value = q
        q.maybe_single.return_value = check_chain
        q.insert.return_value = insert_result

        svc = _mock_client({"user_blocks": q})
        with patch("app.routers.safety.create_user_scoped_client", return_value=svc):
            resp = client.post("/api/v1/blocks", json={"target_id": USER_B_ID})
        assert resp.status_code == 201

    def test_unblock_returns_ok(self):
        del_q = _mock_q(data=[])
        svc = _mock_client({"user_blocks": del_q})
        with patch("app.routers.safety.create_user_scoped_client", return_value=svc):
            resp = client.delete(f"/api/v1/blocks/{USER_B_ID}")
        assert resp.status_code == 200
        assert resp.json() == {"ok": True}


# ---------------------------------------------------------------------------
# check_pair_not_blocked internal helper
# ---------------------------------------------------------------------------

class TestCheckPairNotBlocked:
    def test_raises_403_when_block_exists(self):
        from app.routers.safety import check_pair_not_blocked
        from fastapi import HTTPException
        svc = _mock_client({"user_blocks": _mock_q(data=[{"id": "blk-001"}])})
        with pytest.raises(HTTPException) as exc:
            check_pair_not_blocked(svc, USER_A_ID, USER_B_ID)
        assert exc.value.status_code == 403
        assert exc.value.detail["error"]["code"] == "BLOCKED"

    def test_raises_404_when_read_only(self):
        from app.routers.safety import check_pair_not_blocked
        from fastapi import HTTPException
        svc = _mock_client({"user_blocks": _mock_q(data=[{"id": "blk-001"}])})
        with pytest.raises(HTTPException) as exc:
            check_pair_not_blocked(svc, USER_A_ID, USER_B_ID, read_only=True)
        assert exc.value.status_code == 404

    def test_no_exception_when_no_block(self):
        from app.routers.safety import check_pair_not_blocked
        svc = _mock_client({"user_blocks": _mock_q(data=[])})
        check_pair_not_blocked(svc, USER_A_ID, USER_B_ID)  # must not raise


# ---------------------------------------------------------------------------
# Live-DB enforcement tests
# ---------------------------------------------------------------------------

def _service_client():
    from app.supabase_client import get_service_client
    return get_service_client()


def _login(email: str, password: str) -> tuple[str, str]:
    from supabase import create_client
    from app.config import settings
    anon = create_client(settings.supabase_url, settings.supabase_publishable_key)
    resp = anon.auth.sign_in_with_password({"email": email, "password": password})
    return resp.user.id, resp.session.access_token


@pytest.fixture(scope="module")
def user_a():
    uid, token = _login("testuser1@kindred.dev", "KindredTest1!")
    return {"id": uid, "token": token}


@pytest.fixture(scope="module")
def user_b():
    uid, token = _login("testuser2@kindred.dev", "KindredTest2!")
    return {"id": uid, "token": token}


@pytest.fixture(scope="module")
def live_conversation(user_a, user_b):
    """Ensure a mutual introduction + conversation exists. Returns conv_id."""
    from datetime import datetime, timezone
    svc = _service_client()
    now = datetime.now(timezone.utc).isoformat()

    existing = (
        svc.table("introductions")
        .select("id,user_a_id,user_b_id,status")
        .or_(
            f"and(user_a_id.eq.{user_a['id']},user_b_id.eq.{user_b['id']}),"
            f"and(user_a_id.eq.{user_b['id']},user_b_id.eq.{user_a['id']})"
        )
        .execute()
    )

    if existing.data:
        intro_id = existing.data[0]["id"]
        svc.table("introductions").update(
            {"status": "mutual", "decision_a": "interested", "decision_b": "interested", "mutual_at": now}
        ).eq("id", intro_id).execute()
    else:
        from app.services.matching import build_introduction_row
        from app.services.compatibility import score
        prof_a = svc.table("profiles").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
        prof_b = svc.table("profiles").select("*").eq("user_id", user_b["id"]).maybe_single().execute()
        prefs_a = svc.table("preferences").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
        prefs_b = svc.table("preferences").select("*").eq("user_id", user_b["id"]).maybe_single().execute()
        breakdown = score(
            profile_a=prof_a.data, profile_b=prof_b.data,
            prefs_a=prefs_a.data or {}, prefs_b=prefs_b.data or {},
        )
        row = build_introduction_row(user_a["id"], user_b["id"], breakdown)
        result = svc.table("introductions").insert(row).execute()
        intro_id = result.data[0]["id"]
        svc.table("introductions").update(
            {"status": "mutual", "decision_a": "interested", "decision_b": "interested", "mutual_at": now}
        ).eq("id", intro_id).execute()

    from app.routers.conversations import ensure_conversation_for_introduction
    conv_id = ensure_conversation_for_introduction(intro_id)
    return {"intro_id": intro_id, "conv_id": conv_id}


@live_db
class TestLiveBlockEnforcement:
    # Each test cleans up its own blocks inline to keep teardown simple.
    pass

    def test_a_blocks_b_b_cannot_send(self, user_a, user_b, live_conversation):
        from app.routers.conversations import send_message, SendMessageRequest
        from app.routers.safety import check_pair_not_blocked
        from app.dependencies.auth import AuthUser
        from fastapi import HTTPException

        svc = _service_client()
        conv_id = live_conversation["conv_id"]

        # A blocks B
        svc.table("user_blocks").insert(
            {"blocker_id": user_a["id"], "target_id": user_b["id"]}
        ).execute()

        # B tries to send — should be blocked (403)
        auth_b = AuthUser(id=user_b["id"], email="testuser2@kindred.dev", token=user_b["token"])
        with pytest.raises(HTTPException) as exc:
            send_message(conv_id, SendMessageRequest(body="Am I blocked?"), auth_b)
        assert exc.value.status_code == 403
        assert exc.value.detail["error"]["code"] == "BLOCKED"

        # Clean up
        svc.table("user_blocks").delete().eq("blocker_id", user_a["id"]).eq("target_id", user_b["id"]).execute()

    def test_a_blocks_b_a_cannot_send_either(self, user_a, user_b, live_conversation):
        """Blocker also cannot send into a blocked conversation."""
        from app.routers.conversations import send_message, SendMessageRequest
        from app.dependencies.auth import AuthUser
        from fastapi import HTTPException

        svc = _service_client()
        conv_id = live_conversation["conv_id"]

        svc.table("user_blocks").insert(
            {"blocker_id": user_a["id"], "target_id": user_b["id"]}
        ).execute()

        auth_a = AuthUser(id=user_a["id"], email="testuser1@kindred.dev", token=user_a["token"])
        with pytest.raises(HTTPException) as exc:
            send_message(conv_id, SendMessageRequest(body="Sending after blocking"), auth_a)
        assert exc.value.status_code == 403

        svc.table("user_blocks").delete().eq("blocker_id", user_a["id"]).eq("target_id", user_b["id"]).execute()

    def test_unblock_restores_messaging(self, user_a, user_b, live_conversation):
        """After A unblocks B, messaging is restored."""
        from app.routers.conversations import send_message, SendMessageRequest
        from app.dependencies.auth import AuthUser

        svc = _service_client()
        conv_id = live_conversation["conv_id"]

        # Block then unblock
        svc.table("user_blocks").insert(
            {"blocker_id": user_a["id"], "target_id": user_b["id"]}
        ).execute()
        svc.table("user_blocks").delete().eq("blocker_id", user_a["id"]).eq("target_id", user_b["id"]).execute()

        # Now B can send again
        auth_b = AuthUser(id=user_b["id"], email="testuser2@kindred.dev", token=user_b["token"])
        result = send_message(conv_id, SendMessageRequest(body="After unblock"), auth_b)
        assert result["body"] == "After unblock"

    def test_unmatch_blocks_send_409(self, user_a, user_b, live_conversation):
        """Flipping introduction to declined prevents sending."""
        from app.routers.conversations import send_message, SendMessageRequest
        from app.dependencies.auth import AuthUser
        from fastapi import HTTPException
        from datetime import datetime, timezone

        svc = _service_client()
        intro_id = live_conversation["intro_id"]
        conv_id = live_conversation["conv_id"]

        # Flip to declined
        svc.table("introductions").update({"status": "declined"}).eq("id", intro_id).execute()

        auth_a = AuthUser(id=user_a["id"], email="testuser1@kindred.dev", token=user_a["token"])
        try:
            with pytest.raises(HTTPException) as exc:
                send_message(conv_id, SendMessageRequest(body="After unmatch"), auth_a)
            assert exc.value.status_code == 409
            assert exc.value.detail["error"]["code"] == "CONVERSATION_CLOSED"
        finally:
            # Restore to mutual
            now = datetime.now(timezone.utc).isoformat()
            svc.table("introductions").update(
                {"status": "mutual", "decision_a": "interested", "decision_b": "interested", "mutual_at": now}
            ).eq("id", intro_id).execute()

    def test_suspended_account_cannot_send(self, user_a, user_b, live_conversation):
        """Suspending user_a in member_status blocks their sends."""
        from app.routers.conversations import send_message, SendMessageRequest
        from app.dependencies.auth import AuthUser
        from fastapi import HTTPException

        svc = _service_client()
        conv_id = live_conversation["conv_id"]

        # Suspend user_a
        svc.table("member_status").update(
            {"account_status": "suspended"}
        ).eq("user_id", user_a["id"]).execute()

        auth_a = AuthUser(id=user_a["id"], email="testuser1@kindred.dev", token=user_a["token"])
        try:
            with pytest.raises(HTTPException) as exc:
                send_message(conv_id, SendMessageRequest(body="Suspended send"), auth_a)
            assert exc.value.status_code == 403
            assert exc.value.detail["error"]["code"] == "ACCOUNT_SUSPENDED"
        finally:
            # Restore to active
            svc.table("member_status").update(
                {"account_status": "active"}
            ).eq("user_id", user_a["id"]).execute()

    def test_blocked_pair_get_messages_404(self, user_a, user_b, live_conversation):
        """Blocked pair gets 404 on get_messages (not 403, don't reveal conversation)."""
        from app.routers.conversations import get_messages
        from app.dependencies.auth import AuthUser
        from fastapi import HTTPException

        svc = _service_client()
        conv_id = live_conversation["conv_id"]

        svc.table("user_blocks").insert(
            {"blocker_id": user_a["id"], "target_id": user_b["id"]}
        ).execute()

        auth_b = AuthUser(id=user_b["id"], email="testuser2@kindred.dev", token=user_b["token"])
        try:
            with pytest.raises(HTTPException) as exc:
                get_messages(conv_id, before=None, limit=50, current_user=auth_b)
            assert exc.value.status_code == 404
        finally:
            svc.table("user_blocks").delete().eq("blocker_id", user_a["id"]).eq("target_id", user_b["id"]).execute()
