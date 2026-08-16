"""Phase 5 membership + entitlement tests.

Unit tests (no live DB):
  Entitlement service:
    - Essential plan → 1 intro/week, no advanced features
    - Premier plan via beta_access → 3 intros/week, advanced features
    - Beta override only upgrades, never downgrades
    - Expired beta is ignored
    - Revoked beta is ignored
    - DB unavailable → hardcoded defaults
    - get_intro_limit convenience function

  Membership API:
    - GET /plans returns 200 with plan list (no auth)
    - GET /plans?currency=ZAR returns ZAR prices
    - GET /plans returns 200 even when DB returns empty list
    - GET /me returns 401 when unauthenticated
    - GET /me returns membership response for authenticated user
    - POST /beta/grant returns 403 for non-admin
    - POST /beta/grant returns 200 for admin
    - POST /beta/revoke returns 403 for non-admin
    - POST /beta/revoke returns 200 for admin
    - extra fields on beta/grant rejected (422)

  Admin user endpoints (new separate endpoints):
    - POST /admin/users/{id}/suspend returns 200 for admin
    - POST /admin/users/{id}/ban returns 200 for admin
    - POST /admin/users/{id}/restore returns 200 for admin
    - Admin cannot suspend themselves
    - POST /admin/verifications/{id}/request_action returns 200 for admin
    - POST /admin/verifications/{id}/request_action returns 403 for member

  Matching service:
    - generate_introductions respects svc_client=None → DEFAULT_MAX_INTRODUCTIONS
    - generate_introductions calls get_intro_limit when svc_client is provided
    - get_intro_limit exception falls back to DEFAULT_MAX_INTRODUCTIONS
"""
from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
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


def _teardown():
    app.dependency_overrides.clear()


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
# Entitlement service unit tests (pure Python, no HTTP)
# ===========================================================================

class TestEntitlementService:
    """Tests for app.services.entitlements — calls get_entitlements directly."""

    def _make_svc(self, mem_data=None, beta_data=None, ent_rows=None):
        """Build a mock Supabase service client."""
        svc = MagicMock()

        def _table(name):
            q = MagicMock()
            for m in ("select", "eq", "in_", "maybe_single", "execute"):
                getattr(q, m).return_value = q

            if name == "user_memberships":
                single = MagicMock()
                single.execute.return_value = _mock_resp(mem_data)
                q.maybe_single.return_value = single
            elif name == "beta_access":
                single = MagicMock()
                single.execute.return_value = _mock_resp(beta_data)
                q.maybe_single.return_value = single
            elif name == "plan_entitlements":
                q.execute.return_value = _mock_resp(ent_rows or [])
            return q

        svc.table.side_effect = _table
        return svc

    def test_essential_plan_defaults(self):
        from app.services.entitlements import get_entitlements

        mem_data = {"plan_id": "p1", "status": "active", "membership_plans": {"code": "essential"}}
        svc = self._make_svc(mem_data=mem_data)
        ents = get_entitlements(svc, USER_A_ID)

        assert ents.plan_code == "essential"
        assert ents.introductions_per_week == 1
        assert ents.advanced_compatibility is False
        assert ents.beta_active is False

    def test_premier_plan_via_db(self):
        from app.services.entitlements import get_entitlements

        mem_data = {"plan_id": "p2", "status": "active", "membership_plans": {"code": "premier"}}
        ent_rows = [
            {"key": "introductions_per_week", "value_int": 3, "value_bool": None, "value_text": None},
            {"key": "advanced_compatibility", "value_bool": True, "value_int": None, "value_text": None},
        ]
        svc = self._make_svc(mem_data=mem_data, ent_rows=ent_rows)
        ents = get_entitlements(svc, USER_A_ID)

        assert ents.plan_code == "premier"
        assert ents.introductions_per_week == 3
        assert ents.advanced_compatibility is True

    def test_beta_upgrade_to_premier(self):
        from app.services.entitlements import get_entitlements

        mem_data = {"plan_id": "p1", "status": "active", "membership_plans": {"code": "essential"}}
        future = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
        beta_data = {
            "granted_plan_code": "premier",
            "expires_at": future,
            "revoked_at": None,
        }
        svc = self._make_svc(mem_data=mem_data, beta_data=beta_data)
        ents = get_entitlements(svc, USER_A_ID)

        assert ents.beta_active is True
        assert ents.plan_code == "premier"
        assert ents.introductions_per_week == 3

    def test_beta_does_not_downgrade(self):
        from app.services.entitlements import get_entitlements

        # User already has premier, beta only grants essential — should stay premier
        mem_data = {"plan_id": "p2", "status": "active", "membership_plans": {"code": "premier"}}
        future = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
        beta_data = {
            "granted_plan_code": "essential",
            "expires_at": future,
            "revoked_at": None,
        }
        svc = self._make_svc(mem_data=mem_data, beta_data=beta_data)
        ents = get_entitlements(svc, USER_A_ID)

        # Should remain premier (beta never downgrades)
        assert ents.plan_code == "premier"

    def test_expired_beta_ignored(self):
        from app.services.entitlements import get_entitlements

        mem_data = {"plan_id": "p1", "status": "active", "membership_plans": {"code": "essential"}}
        past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        beta_data = {
            "granted_plan_code": "premier",
            "expires_at": past,
            "revoked_at": None,
        }
        svc = self._make_svc(mem_data=mem_data, beta_data=beta_data)
        ents = get_entitlements(svc, USER_A_ID)

        assert ents.beta_active is False
        assert ents.plan_code == "essential"

    def test_revoked_beta_ignored(self):
        from app.services.entitlements import get_entitlements

        mem_data = {"plan_id": "p1", "status": "active", "membership_plans": {"code": "essential"}}
        future = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
        beta_data = {
            "granted_plan_code": "premier",
            "expires_at": future,
            "revoked_at": datetime.now(timezone.utc).isoformat(),
        }
        svc = self._make_svc(mem_data=mem_data, beta_data=beta_data)
        ents = get_entitlements(svc, USER_A_ID)

        assert ents.beta_active is False
        assert ents.plan_code == "essential"

    def test_db_unavailable_falls_back_to_defaults(self):
        from app.services.entitlements import get_entitlements

        svc = MagicMock()
        svc.table.side_effect = Exception("connection refused")
        ents = get_entitlements(svc, USER_A_ID)

        # Falls back to essential defaults
        assert ents.plan_code == "essential"
        assert ents.introductions_per_week == 1

    def test_get_intro_limit_essential(self):
        from app.services.entitlements import get_intro_limit

        mem_data = {"plan_id": "p1", "status": "active", "membership_plans": {"code": "essential"}}
        svc = self._make_svc(mem_data=mem_data)
        assert get_intro_limit(svc, USER_A_ID) == 1

    def test_get_intro_limit_premier(self):
        from app.services.entitlements import get_intro_limit

        mem_data = {"plan_id": "p2", "status": "active", "membership_plans": {"code": "premier"}}
        svc = self._make_svc(mem_data=mem_data)
        # DB has no entitlement rows → falls back to hardcoded premier defaults
        assert get_intro_limit(svc, USER_A_ID) == 3


# ===========================================================================
# Membership API endpoint tests
# ===========================================================================

class TestMembershipPlansEndpoint:
    def teardown_method(self, _method):
        _teardown()

    def _mock_plans_db(self, svc_mock):
        plan_id = "plan-essential-uuid"
        plans = [
            {"id": plan_id, "code": "essential", "name": "Essential", "tagline": "Verified connections",
             "description": "Core membership", "display_order": 1, "active": True,
             "highlighted": False, "badge_text": None},
        ]
        prices = [
            {"id": "pr1", "plan_id": plan_id, "currency": "USD", "amount_minor": 0,
             "billing_interval": "month", "region_code": None, "active": True},
            {"id": "pr2", "plan_id": plan_id, "currency": "ZAR", "amount_minor": 0,
             "billing_interval": "month", "region_code": "ZA", "active": True},
        ]
        entitlements = [
            {"id": "e1", "plan_id": plan_id, "key": "introductions_per_week",
             "value_int": 1, "value_bool": None, "value_text": None},
        ]

        def _table(name):
            q = MagicMock()
            for m in ("select", "eq", "neq", "in_", "or_", "order", "limit", "execute"):
                getattr(q, m).return_value = q

            if name == "membership_plans":
                q.execute.return_value = _mock_resp(plans)
            elif name == "plan_prices":
                q.execute.return_value = _mock_resp(prices)
            elif name == "plan_entitlements":
                q.execute.return_value = _mock_resp(entitlements)
            return q

        svc_mock.table.side_effect = _table

    def test_plans_endpoint_no_auth_required(self):
        # No dependency_override — plans is public
        svc = MagicMock()
        svc.table.return_value = _mock_q(data=[])

        with patch("app.routers.membership.get_service_client", return_value=svc):
            resp = client.get("/api/v1/membership/plans")
        assert resp.status_code == 200

    def test_plans_returns_list(self):
        svc = MagicMock()
        self._mock_plans_db(svc)

        with patch("app.routers.membership.get_service_client", return_value=svc):
            resp = client.get("/api/v1/membership/plans")

        assert resp.status_code == 200
        data = resp.json()
        assert isinstance(data, list)
        assert len(data) == 1
        assert data[0]["code"] == "essential"
        assert isinstance(data[0]["features"], list)

    def test_plans_currency_filter(self):
        svc = MagicMock()
        self._mock_plans_db(svc)

        with patch("app.routers.membership.get_service_client", return_value=svc):
            resp = client.get("/api/v1/membership/plans?currency=ZAR")

        assert resp.status_code == 200
        data = resp.json()
        assert len(data) == 1
        prices = data[0]["prices"]
        # Should only include ZAR prices (filter applied by endpoint)
        assert any(p["currency"] == "ZAR" for p in prices)

    def test_plans_empty_db_returns_empty_list(self):
        svc = MagicMock()
        svc.table.return_value = _mock_q(data=[])

        with patch("app.routers.membership.get_service_client", return_value=svc):
            resp = client.get("/api/v1/membership/plans")

        assert resp.status_code == 200
        assert resp.json() == []


class TestMembershipMeEndpoint:
    def teardown_method(self, _method):
        _teardown()

    def test_me_requires_auth(self):
        resp = client.get("/api/v1/membership/me")
        assert resp.status_code == 401

    def test_me_returns_membership_for_authenticated_user(self):
        _set_member()

        from app.services.entitlements import EntitlementSet
        mock_ents = EntitlementSet(
            plan_code="premier",
            beta_active=True,
            introductions_per_week=3,
            advanced_compatibility=True,
        )

        # Build proper chained mocks for the two table queries membership.py makes
        def _make_single_q(data_dict):
            execute_resp = _mock_resp(data_dict)
            single_mock = MagicMock()
            single_mock.execute.return_value = execute_resp
            q = MagicMock()
            for m in ("select", "eq"):
                getattr(q, m).return_value = q
            q.maybe_single.return_value = single_mock
            return q

        plan_q = _make_single_q({"name": "Premier"})
        mem_q = _make_single_q({"status": "active"})

        svc = MagicMock()
        call_count = {"n": 0}

        def _table(name):
            if name == "membership_plans":
                return plan_q
            return mem_q

        svc.table.side_effect = _table

        with patch("app.routers.membership.get_service_client", return_value=svc), \
             patch("app.routers.membership.get_entitlements", return_value=mock_ents):
            resp = client.get("/api/v1/membership/me")

        assert resp.status_code == 200
        data = resp.json()
        assert data["plan_code"] == "premier"
        assert data["beta_active"] is True
        assert data["introductions_per_week"] == 3
        assert data["advanced_compatibility"] is True


class TestBetaGrantRevoke:
    def teardown_method(self, _method):
        _teardown()

    def test_non_admin_cannot_grant_beta(self):
        _set_member()
        resp = client.post(
            "/api/v1/membership/beta/grant",
            json={"user_id": USER_B_ID, "granted_plan_code": "premier"},
        )
        assert resp.status_code == 403

    def test_admin_can_grant_beta(self):
        _set_admin()

        svc = MagicMock()
        q = _mock_q(data=[{"user_id": USER_B_ID}])
        svc.table.return_value = q

        with patch("app.routers.membership.get_service_client", return_value=svc), \
             patch("app.routers.membership._write_audit_log"):
            resp = client.post(
                "/api/v1/membership/beta/grant",
                json={"user_id": USER_B_ID, "granted_plan_code": "premier", "note": "Founding member"},
            )

        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["user_id"] == USER_B_ID
        assert data["granted_plan_code"] == "premier"

    def test_non_admin_cannot_revoke_beta(self):
        _set_member()
        resp = client.post(
            "/api/v1/membership/beta/revoke",
            json={"user_id": USER_B_ID},
        )
        assert resp.status_code == 403

    def test_admin_can_revoke_beta(self):
        _set_admin()

        svc = MagicMock()
        svc.table.return_value = _mock_q()

        with patch("app.routers.membership.get_service_client", return_value=svc), \
             patch("app.routers.membership._write_audit_log"):
            resp = client.post(
                "/api/v1/membership/beta/revoke",
                json={"user_id": USER_B_ID},
            )

        assert resp.status_code == 200
        assert resp.json()["ok"] is True

    def test_extra_fields_on_beta_grant_rejected(self):
        _set_admin()
        resp = client.post(
            "/api/v1/membership/beta/grant",
            json={"user_id": USER_B_ID, "granted_plan_code": "premier", "is_admin": True},
        )
        assert resp.status_code == 422


# ===========================================================================
# Admin separate suspend/ban/restore + request_action endpoints
# ===========================================================================

class TestAdminSeparateStatusEndpoints:
    def teardown_method(self, _method):
        _teardown()

    def _member_status_row(self, account_status="active"):
        return {"user_id": USER_B_ID, "account_status": account_status}

    def test_admin_can_suspend_user(self):
        _set_admin()
        svc = MagicMock()
        single_mock = MagicMock()
        single_mock.execute.return_value = _mock_resp(self._member_status_row())
        q = _mock_q()
        q.maybe_single.return_value = single_mock
        svc.table.return_value = q

        with patch("app.routers.admin.get_service_client", return_value=svc), \
             patch("app.routers.admin._write_audit_log"):
            resp = client.post(f"/api/v1/admin/users/{USER_B_ID}/suspend")

        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["account_status"] == "suspended"

    def test_admin_can_ban_user(self):
        _set_admin()
        svc = MagicMock()
        single_mock = MagicMock()
        single_mock.execute.return_value = _mock_resp(self._member_status_row())
        q = _mock_q()
        q.maybe_single.return_value = single_mock
        svc.table.return_value = q

        with patch("app.routers.admin.get_service_client", return_value=svc), \
             patch("app.routers.admin._write_audit_log"):
            resp = client.post(f"/api/v1/admin/users/{USER_B_ID}/ban")

        assert resp.status_code == 200
        assert resp.json()["account_status"] == "banned"

    def test_admin_can_restore_user(self):
        _set_admin()
        svc = MagicMock()
        single_mock = MagicMock()
        single_mock.execute.return_value = _mock_resp(self._member_status_row("suspended"))
        q = _mock_q()
        q.maybe_single.return_value = single_mock
        svc.table.return_value = q

        with patch("app.routers.admin.get_service_client", return_value=svc), \
             patch("app.routers.admin._write_audit_log"):
            resp = client.post(f"/api/v1/admin/users/{USER_B_ID}/restore")

        assert resp.status_code == 200
        assert resp.json()["account_status"] == "active"

    def test_admin_cannot_suspend_themselves(self):
        _set_admin()
        resp = client.post(f"/api/v1/admin/users/{ADMIN_ID}/suspend")
        assert resp.status_code == 400
        assert resp.json()["detail"]["error"]["code"] == "INVALID_TARGET"

    def test_suspend_unknown_user_returns_404(self):
        _set_admin()
        svc = MagicMock()
        single_mock = MagicMock()
        single_mock.execute.return_value = _mock_resp(None)
        q = _mock_q()
        q.maybe_single.return_value = single_mock
        svc.table.return_value = q

        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(f"/api/v1/admin/users/{USER_B_ID}/suspend")

        assert resp.status_code == 404

    def test_member_cannot_use_suspend_endpoint(self):
        _set_member()
        resp = client.post(f"/api/v1/admin/users/{USER_B_ID}/suspend")
        assert resp.status_code == 403

    def test_member_cannot_use_ban_endpoint(self):
        _set_member()
        resp = client.post(f"/api/v1/admin/users/{USER_B_ID}/ban")
        assert resp.status_code == 403

    def test_member_cannot_use_restore_endpoint(self):
        _set_member()
        resp = client.post(f"/api/v1/admin/users/{USER_B_ID}/restore")
        assert resp.status_code == 403


class TestRequestActionVerification:
    def teardown_method(self, _method):
        _teardown()

    def test_admin_can_request_action(self):
        _set_admin()
        svc = MagicMock()
        single_mock = MagicMock()
        single_mock.execute.return_value = _mock_resp(
            {"id": VERIF_ID, "status": "pending", "user_id": USER_A_ID}
        )
        q = _mock_q()
        q.maybe_single.return_value = single_mock
        svc.table.return_value = q

        with patch("app.routers.admin.get_service_client", return_value=svc), \
             patch("app.routers.admin._write_audit_log"):
            resp = client.post(
                f"/api/v1/admin/verifications/{VERIF_ID}/request_action",
                json={"notes": "Please provide clearer photo of your ID"},
            )

        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["status"] == "requires_action"

    def test_member_cannot_request_action(self):
        _set_member()
        resp = client.post(f"/api/v1/admin/verifications/{VERIF_ID}/request_action")
        assert resp.status_code == 403

    def test_request_action_unknown_verification_returns_404(self):
        _set_admin()
        svc = MagicMock()
        single_mock = MagicMock()
        single_mock.execute.return_value = _mock_resp(None)
        q = _mock_q()
        q.maybe_single.return_value = single_mock
        svc.table.return_value = q

        with patch("app.routers.admin.get_service_client", return_value=svc):
            resp = client.post(f"/api/v1/admin/verifications/{VERIF_ID}/request_action")

        assert resp.status_code == 404


# ===========================================================================
# Matching service entitlement wiring
# ===========================================================================

class TestMatchingEntitlementWiring:
    """Unit tests for generate_introductions svc_client integration."""

    def _make_profile(self, uid: str, gender: str = "woman") -> dict:
        return {
            "user_id": uid,
            "gender": gender,
            "relationship_intention": "serious",
            "age": 30,
            "city": "London",
            "country": "GB",
            "values": ["family"],
            "interests": [],
            "lifestyle": {},
            "family": {},
        }

    def _make_prefs(self) -> dict:
        return {
            "gender_preference": ["man", "woman"],
            "relationship_intention": ["serious", "marriage"],
            "age_range": [25, 40],
        }

    def _eligible_status(self) -> dict:
        return {
            "account_status": "active",
            "profile_complete": True,
            "preferences_complete": True,
            "identity_verified": True,
            "professional_verified": True,
            "email_verified": True,
        }

    def _make_candidate(self, uid: str, gender: str = "man") -> dict:
        return {
            "user_id": uid,
            "profile": self._make_profile(uid, gender),
            "prefs": self._make_prefs(),
            "status": self._eligible_status(),
        }

    def test_no_svc_client_uses_default_limit(self):
        from app.services.matching import generate_introductions, DEFAULT_MAX_INTRODUCTIONS

        candidates = [self._make_candidate(f"cand{i:04d}-aaaa-4aaa-8aaa-aaaaaaaaaaaa") for i in range(5)]

        results = generate_introductions(
            target_user_id=USER_A_ID,
            target_profile=self._make_profile(USER_A_ID),
            target_prefs=self._make_prefs(),
            target_status=self._eligible_status(),
            candidate_pool=candidates,
            previously_introduced_ids=set(),
            svc_client=None,
        )
        assert len(results) <= DEFAULT_MAX_INTRODUCTIONS

    def test_svc_client_limit_applied(self):
        from app.services.matching import generate_introductions

        candidates = [self._make_candidate(f"cand{i:04d}-aaaa-4aaa-8aaa-aaaaaaaaaaaa") for i in range(5)]

        mock_svc = MagicMock()
        with patch("app.services.matching.get_intro_limit", return_value=3) as mock_limit:
            results = generate_introductions(
                target_user_id=USER_A_ID,
                target_profile=self._make_profile(USER_A_ID),
                target_prefs=self._make_prefs(),
                target_status=self._eligible_status(),
                candidate_pool=candidates,
                previously_introduced_ids=set(),
                svc_client=mock_svc,
            )
            mock_limit.assert_called_once_with(mock_svc, USER_A_ID)
        assert len(results) <= 3

    def test_svc_client_exception_falls_back_to_default(self):
        from app.services.matching import generate_introductions, DEFAULT_MAX_INTRODUCTIONS

        candidates = [self._make_candidate(f"cand{i:04d}-aaaa-4aaa-8aaa-aaaaaaaaaaaa") for i in range(5)]

        mock_svc = MagicMock()
        with patch("app.services.matching.get_intro_limit", side_effect=Exception("DB down")):
            results = generate_introductions(
                target_user_id=USER_A_ID,
                target_profile=self._make_profile(USER_A_ID),
                target_prefs=self._make_prefs(),
                target_status=self._eligible_status(),
                candidate_pool=candidates,
                previously_introduced_ids=set(),
                svc_client=mock_svc,
            )
        assert len(results) <= DEFAULT_MAX_INTRODUCTIONS


# ===========================================================================
# Live-DB integration tests (KINDRED_E2E=1)
# ===========================================================================

@live_db
def test_live_plans_endpoint_returns_three_plans():
    resp = client.get("/api/v1/membership/plans")
    assert resp.status_code == 200
    data = resp.json()
    codes = {p["code"] for p in data}
    assert "essential" in codes
    assert "premier" in codes
    assert "signature" in codes


@live_db
def test_live_plans_zar_prices_exist():
    resp = client.get("/api/v1/membership/plans?currency=ZAR")
    assert resp.status_code == 200
    data = resp.json()
    for plan in data:
        if plan["code"] in ("premier", "signature"):
            prices = plan["prices"]
            assert any(p["currency"] == "ZAR" for p in prices), \
                f"Plan {plan['code']} missing ZAR price"
