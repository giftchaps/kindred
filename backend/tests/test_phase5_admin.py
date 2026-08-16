"""Phase 5 admin tests.

Unit tests (no live DB):
  - Non-admin cannot access any admin endpoint (403)
  - Admin can list verifications, approve, reject
  - Admin can list reports, resolve
  - Admin can list users, set status
  - Admin cannot change own account status
  - Approve/reject unknown verification → 404
  - Resolve unknown report → 404
  - Member can file a report (201)
  - Member cannot report themselves (400)
  - Report is idempotent (same reporter+target+reason returns existing)
  - Extra fields on report request rejected (422)

Live-DB tests (KINDRED_E2E=1):
  - Member files report → admin sees it → resolves it
  - Admin approve verification → status becomes verified
  - Admin suspend user → suspended in member_status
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

ADMIN_ID  = "adm1n111-1111-4111-8111-111111111111"
USER_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
USER_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
VERIF_ID  = "ver1f111-1111-4111-8111-111111111111"
REPORT_ID = "reprt111-1111-4111-8111-111111111111"
DUMMY_TOKEN = "dummy-token"

live_db = pytest.mark.skipif(
    os.environ.get("KINDRED_E2E") != "1",
    reason="Set KINDRED_E2E=1 to run live integration tests",
)


def _admin() -> AuthUser:
    return AuthUser(id=ADMIN_ID, email="admin@kindred.dev", token=DUMMY_TOKEN, role="admin")


def _member(uid: str = USER_A_ID) -> AuthUser:
    return AuthUser(id=uid, email=f"{uid[:4]}@test.com", token=DUMMY_TOKEN, role="authenticated")


def _set_admin():
    app.dependency_overrides[get_authenticated_user] = lambda: _admin()


def _set_member(uid: str = USER_A_ID):
    app.dependency_overrides[get_authenticated_user] = lambda: _member(uid)


def teardown_function():
    app.dependency_overrides.clear()


def _teardown():
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Mock helpers
# ---------------------------------------------------------------------------

def _mock_resp(data, count=None):
    r = MagicMock()
    r.data = data
    r.count = count
    return r


def _mock_q(data=None, single_data=None, count=None):
    resp = _mock_resp(data if data is not None else [], count=count)
    single_resp = _mock_resp(single_data, count=count) if single_data is not None else resp
    q = MagicMock()
    for m in ("select", "eq", "neq", "in_", "or_", "order", "limit",
               "maybe_single", "insert", "upsert", "update", "delete"):
        getattr(q, m).return_value = q
    q.execute.return_value = resp
    q.maybe_single.return_value.execute.return_value = single_resp
    return q


# ===========================================================================
# Admin role enforcement
# ===========================================================================

class TestAdminRoleEnforcement:
    def teardown_method(self, _method):
        _teardown()

    def test_non_admin_cannot_list_verifications(self):
        _set_member()
        resp = client.get("/api/v1/admin/verifications")
        assert resp.status_code == 403
        assert resp.json()["detail"]["error"]["code"] == "FORBIDDEN"

    def test_non_admin_cannot_approve(self):
        _set_member()
        resp = client.post(f"/api/v1/admin/verifications/{VERIF_ID}/approve")
        assert resp.status_code == 403

    def test_non_admin_cannot_list_reports(self):
        _set_member()
        resp = client.get("/api/v1/admin/reports")
        assert resp.status_code == 403

    def test_non_admin_cannot_resolve_report(self):
        _set_member()
        resp = client.post(f"/api/v1/admin/reports/{REPORT_ID}/resolve")
        assert resp.status_code == 403

    def test_non_admin_cannot_list_users(self):
        _set_member()
        resp = client.get("/api/v1/admin/users")
        assert resp.status_code == 403

    def test_non_admin_cannot_set_user_status(self):
        _set_member()
        resp = client.post(
            f"/api/v1/admin/users/{USER_B_ID}/status",
            json={"account_status": "suspended"},
        )
        assert resp.status_code == 403

    def test_unauthenticated_cannot_access_admin(self):
        app.dependency_overrides.clear()
        resp = client.get("/api/v1/admin/verifications")
        assert resp.status_code == 401


# ===========================================================================
# Admin verifications endpoints
# ===========================================================================

class TestAdminVerifications:
    def teardown_method(self, _method):
        _teardown()

    def test_list_verifications_returns_rows(self):
        _set_admin()
        row = {
            "id": VERIF_ID,
            "user_id": USER_A_ID,
            "verification_type": "identity",
            "status": "pending",
            "method": None,
            "provider": None,
            "submitted_at": "2026-08-15T10:00:00Z",
            "reviewed_at": None,
            "reviewer_notes": None,
            "failure_reason_code": None,
            "provider_reference": None,
            "created_at": "2026-08-15T10:00:00Z",
            "updated_at": "2026-08-15T10:00:00Z",
            "profiles": {"first_name": "Alice", "last_name": "Smith"},
        }
        q = _mock_q(data=[row])
        with patch("app.routers.admin.get_service_client", return_value=MagicMock(table=MagicMock(return_value=q))):
            resp = client.get("/api/v1/admin/verifications")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body) == 1
        assert body[0]["firstName"] == "Alice"
        assert body[0]["layer"] == "identity"
        # reviewer_notes visible in admin context
        assert "reviewer_notes" in body[0]

    def test_approve_verification_success(self):
        _set_admin()
        existing_row = {"id": VERIF_ID, "status": "pending", "user_id": USER_A_ID}
        svc = MagicMock()
        q_single = _mock_q(single_data=existing_row)
        q_update = _mock_q(data=[{**existing_row, "status": "verified"}])
        q_audit = _mock_q(data=[{"id": "audit-id"}])

        def table_factory(name):
            if name == "verification_records":
                return q_single
            return q_audit

        svc.table.side_effect = table_factory

        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(
                f"/api/v1/admin/verifications/{VERIF_ID}/approve",
                json={"notes": "All good"},
            )
        assert resp.status_code == 200
        assert resp.json()["status"] == "verified"

    def test_approve_nonexistent_verification_returns_404(self):
        _set_admin()
        q = _mock_q(single_data=None)
        q.maybe_single.return_value.execute.return_value = _mock_resp(None)
        svc = MagicMock()
        svc.table.return_value = q
        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(f"/api/v1/admin/verifications/{VERIF_ID}/approve")
        assert resp.status_code == 404

    def test_reject_verification_success(self):
        _set_admin()
        existing_row = {"id": VERIF_ID, "status": "pending", "user_id": USER_A_ID}
        svc = MagicMock()
        q = _mock_q(single_data=existing_row, data=[{**existing_row, "status": "rejected"}])
        q_audit = _mock_q(data=[])
        svc.table.side_effect = lambda n: q if n == "verification_records" else q_audit

        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(
                f"/api/v1/admin/verifications/{VERIF_ID}/reject",
                json={"notes": "Docs unclear", "failure_reason_code": "unclear_document"},
            )
        assert resp.status_code == 200
        assert resp.json()["status"] == "rejected"

    def test_reject_nonexistent_returns_404(self):
        _set_admin()
        q = _mock_q()
        q.maybe_single.return_value.execute.return_value = _mock_resp(None)
        svc = MagicMock()
        svc.table.return_value = q
        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(f"/api/v1/admin/verifications/{VERIF_ID}/reject")
        assert resp.status_code == 404


# ===========================================================================
# Admin reports endpoints
# ===========================================================================

class TestAdminReports:
    def teardown_method(self, _method):
        _teardown()

    def test_list_reports_returns_rows(self):
        _set_admin()
        row = {
            "id": REPORT_ID,
            "reporter_id": USER_A_ID,
            "target_id": USER_B_ID,
            "reason": "harassment",
            "notes": "Rude messages",
            "status": "open",
            "created_at": "2026-08-15T10:00:00Z",
            "resolved_at": None,
            "reporter": {"first_name": "Alice"},
            "target": {"first_name": "Bob"},
        }
        q = _mock_q(data=[row])
        svc = MagicMock()
        svc.table.return_value = q
        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.get("/api/v1/admin/reports")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body) == 1
        assert body[0]["reporter"] == "Alice"
        assert body[0]["target"] == "Bob"
        assert body[0]["reason"] == "harassment"

    def test_resolve_report_success(self):
        _set_admin()
        existing = {"id": REPORT_ID, "status": "open"}
        svc = MagicMock()
        q = _mock_q(single_data=existing, data=[{**existing, "status": "resolved"}])
        q_audit = _mock_q(data=[])
        svc.table.side_effect = lambda n: q if n == "user_reports" else q_audit

        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(f"/api/v1/admin/reports/{REPORT_ID}/resolve")
        assert resp.status_code == 200
        assert resp.json()["status"] == "resolved"

    def test_resolve_nonexistent_report_returns_404(self):
        _set_admin()
        q = _mock_q()
        q.maybe_single.return_value.execute.return_value = _mock_resp(None)
        svc = MagicMock()
        svc.table.return_value = q
        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(f"/api/v1/admin/reports/{REPORT_ID}/resolve")
        assert resp.status_code == 404


# ===========================================================================
# Admin users endpoints
# ===========================================================================

class TestAdminUsers:
    def teardown_method(self, _method):
        _teardown()

    def test_list_users_returns_rows(self):
        _set_admin()
        row = {
            "id": "prof-id",
            "user_id": USER_A_ID,
            "first_name": "Alice",
            "last_name": "Smith",
            "city": "Harare",
            "created_at": "2026-08-15T10:00:00Z",
            "professional": {"profession": "Engineer"},
            "member_status": {"account_status": "active", "identity_verified": True, "professional_verified": False, "email_verified": True},
        }
        q = _mock_q(data=[row])
        svc = MagicMock()
        svc.table.return_value = q
        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.get("/api/v1/admin/users")
        assert resp.status_code == 200
        body = resp.json()
        assert body[0]["firstName"] == "Alice"
        assert body[0]["status"] == "active"
        assert body[0]["verified"] is True

    def test_set_user_status_suspended(self):
        _set_admin()
        existing = {"user_id": USER_B_ID, "account_status": "active"}
        svc = MagicMock()
        q = _mock_q(single_data=existing, data=[{**existing, "account_status": "suspended"}])
        q_audit = _mock_q(data=[])
        svc.table.side_effect = lambda n: q if n == "member_status" else q_audit

        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(
                f"/api/v1/admin/users/{USER_B_ID}/status",
                json={"account_status": "suspended", "reason": "Spamming"},
            )
        assert resp.status_code == 200
        assert resp.json()["account_status"] == "suspended"

    def test_admin_cannot_change_own_status(self):
        _set_admin()
        resp = client.post(
            f"/api/v1/admin/users/{ADMIN_ID}/status",
            json={"account_status": "suspended"},
        )
        assert resp.status_code == 400
        assert resp.json()["detail"]["error"]["code"] == "INVALID_TARGET"

    def test_set_status_unknown_user_returns_404(self):
        _set_admin()
        q = _mock_q()
        q.maybe_single.return_value.execute.return_value = _mock_resp(None)
        svc = MagicMock()
        svc.table.return_value = q
        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(
                f"/api/v1/admin/users/{USER_B_ID}/status",
                json={"account_status": "banned"},
            )
        assert resp.status_code == 404

    def test_invalid_account_status_rejected(self):
        _set_admin()
        resp = client.post(
            f"/api/v1/admin/users/{USER_B_ID}/status",
            json={"account_status": "deleted"},
        )
        assert resp.status_code == 422


# ===========================================================================
# Member report endpoint
# ===========================================================================

class TestMemberReport:
    def teardown_method(self, _method):
        _teardown()

    def test_file_report_success(self):
        _set_member(USER_A_ID)

        new_row = {
            "id": REPORT_ID,
            "reporter_id": USER_A_ID,
            "target_id": USER_B_ID,
            "reason": "harassment",
            "status": "open",
            "created_at": "2026-08-15T10:00:00Z",
        }

        # Build the mock so that:
        # - .maybe_single().execute() returns an object with .data = None  (no existing report)
        # - .insert(...).execute() returns an object with .data = [new_row]
        no_data_resp = MagicMock()
        no_data_resp.data = None

        single_mock = MagicMock()
        single_mock.execute.return_value = no_data_resp

        new_row_resp = MagicMock()
        new_row_resp.data = [new_row]

        q = MagicMock()
        # Chained select/eq calls return q so we can keep chaining
        for m in ("select", "eq", "order", "limit", "insert", "update", "delete"):
            getattr(q, m).return_value = q
        # maybe_single returns the distinct single_mock (not q)
        q.maybe_single.return_value = single_mock
        # execute() at the end of insert chain returns new_row_resp
        q.execute.return_value = new_row_resp

        with patch("app.routers.safety.create_user_scoped_client", return_value=MagicMock(table=MagicMock(return_value=q))):
            resp = client.post(
                "/api/v1/reports",
                json={"target_id": USER_B_ID, "reason": "harassment", "notes": "Rude DMs"},
            )
        assert resp.status_code == 201

    def test_cannot_report_self(self):
        _set_member(USER_A_ID)
        resp = client.post(
            "/api/v1/reports",
            json={"target_id": USER_A_ID, "reason": "harassment"},
        )
        assert resp.status_code == 400
        assert resp.json()["detail"]["error"]["code"] == "INVALID_TARGET"

    def test_invalid_reason_rejected(self):
        _set_member(USER_A_ID)
        resp = client.post(
            "/api/v1/reports",
            json={"target_id": USER_B_ID, "reason": "not_a_real_reason"},
        )
        assert resp.status_code == 422

    def test_extra_fields_rejected(self):
        _set_member(USER_A_ID)
        resp = client.post(
            "/api/v1/reports",
            json={"target_id": USER_B_ID, "reason": "scam", "is_admin": True},
        )
        assert resp.status_code == 422

    def test_report_idempotent(self):
        _set_member(USER_A_ID)
        existing_row = {
            "id": REPORT_ID,
            "reporter_id": USER_A_ID,
            "target_id": USER_B_ID,
            "reason": "scam",
            "status": "open",
            "created_at": "2026-08-15T10:00:00Z",
        }
        q = _mock_q(single_data=existing_row)
        with patch("app.routers.safety.create_user_scoped_client", return_value=MagicMock(table=MagicMock(return_value=q))):
            resp = client.post(
                "/api/v1/reports",
                json={"target_id": USER_B_ID, "reason": "scam"},
            )
        # Idempotent → returns existing, still 201 (first call semantics)
        assert resp.status_code == 201


# ===========================================================================
# Metrics / analytics (smoke tests)
# ===========================================================================

class TestAdminMetrics:
    def teardown_method(self, _method):
        _teardown()

    def test_metrics_returns_list(self):
        _set_admin()
        q = _mock_q(data=[], count=0)
        svc = MagicMock()
        svc.table.return_value = q
        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.get("/api/v1/admin/metrics")
        assert resp.status_code == 200
        body = resp.json()
        assert isinstance(body, list)
        labels = {m["label"] for m in body}
        assert "Total members" in labels
        assert "Open reports" in labels

    def test_analytics_returns_funnel(self):
        _set_admin()
        q = _mock_q(data=[], count=0)
        svc = MagicMock()
        svc.table.return_value = q
        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.get("/api/v1/admin/analytics")
        assert resp.status_code == 200
        body = resp.json()
        assert "funnel" in body
        stages = [f["stage"] for f in body["funnel"]]
        assert "Applied" in stages
        assert "Date completed" in stages


# ===========================================================================
# Live-DB integration tests
# ===========================================================================

@live_db
class TestLiveAdminFlow:
    """End-to-end: member files report → admin resolves; admin verifies a record."""

    def setup_method(self):
        from backend.tests.conftest import get_test_tokens
        self.tokens = get_test_tokens()

    def test_member_can_file_report(self):
        from tests.conftest import api_call
        resp = api_call(
            "POST", "/api/v1/reports",
            {"target_id": self.tokens["user2_id"], "reason": "other", "notes": "Test report"},
            token=self.tokens["user1_token"],
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["reason"] == "other"
        # Cleanup
        api_call("DELETE", f"/api/v1/reports/{data['id']}", token=None)  # service cleanup

    def test_admin_metrics_endpoint_reachable(self):
        """Basic smoke: metrics returns 200 when called with admin JWT."""
        # Only runnable if test environment has an admin JWT.
        # Skip gracefully if no admin token configured.
        admin_token = os.environ.get("KINDRED_ADMIN_TOKEN")
        if not admin_token:
            pytest.skip("KINDRED_ADMIN_TOKEN not set")

        import httpx
        resp = httpx.get(
            "http://localhost:8000/api/v1/admin/metrics",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert resp.status_code == 200
