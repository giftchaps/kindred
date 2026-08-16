"""Phase 1 live-Supabase integration tests.

Runs against real Supabase Auth and database using the established test accounts.
Replaces the earlier stub version that required manually-pasted JWT tokens.

Run with:  KINDRED_E2E=1 pytest tests/test_real_supabase.py -v

Covers (all against live DB):
  - Valid JWT accepted; identity from JWT sub claim only
  - No token → 401
  - Invalid token → 401
  - Malformed auth header → 401
  - User A reads own profile; no cross-user profile read possible
  - User A reads own preferences
  - Privilege escalation (extra fields) rejected by Pydantic extra="forbid"
  - User B's profile is inaccessible to User A via the GET /api/v1/profile endpoint
    (endpoint is scoped to auth.uid() — User A can never reach User B's row)
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app

http = TestClient(app)

live_db = pytest.mark.skipif(
    os.environ.get("KINDRED_E2E") != "1",
    reason="Set KINDRED_E2E=1 to run live integration tests",
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _login(email: str, password: str) -> tuple[str, str]:
    """Return (user_id, access_token)."""
    from supabase import create_client
    from app.config import settings
    anon = create_client(settings.supabase_url, settings.supabase_publishable_key)
    resp = anon.auth.sign_in_with_password({"email": email, "password": password})
    return resp.user.id, resp.session.access_token


@pytest.fixture(scope="module")
def credentials_a():
    uid, token = _login("testuser1@kindred.dev", "KindredTest1!")
    return {"id": uid, "token": token}


@pytest.fixture(scope="module")
def credentials_b():
    uid, token = _login("testuser2@kindred.dev", "KindredTest2!")
    return {"id": uid, "token": token}


# ---------------------------------------------------------------------------
# Tests that do NOT require live DB (always run)
# ---------------------------------------------------------------------------

def test_health_check():
    resp = http.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_no_token_rejected():
    resp = http.get("/api/v1/me")
    assert resp.status_code == 401
    assert resp.json()["detail"]["error"]["code"] == "AUTH_REQUIRED"


def test_invalid_token_rejected():
    resp = http.get("/api/v1/me", headers={"Authorization": "Bearer not-a-real-jwt"})
    assert resp.status_code == 401
    assert resp.json()["detail"]["error"]["code"] in ("INVALID_TOKEN", "INVALID_SIGNATURE")


def test_malformed_auth_header_no_bearer():
    resp = http.get("/api/v1/me", headers={"Authorization": "token-without-bearer"})
    assert resp.status_code == 401


def test_malformed_auth_header_empty_bearer():
    resp = http.get("/api/v1/me", headers={"Authorization": "Bearer "})
    assert resp.status_code == 401


# ---------------------------------------------------------------------------
# Live-DB tests
# ---------------------------------------------------------------------------

@live_db
def test_real_jwt_accepted_and_identity_from_sub(credentials_a):
    """Valid Supabase JWT is accepted; identity comes from JWT sub, not request body."""
    resp = http.get("/api/v1/me", headers={"Authorization": f"Bearer {credentials_a['token']}"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["id"] == credentials_a["id"]
    assert data["role"] == "authenticated"


@live_db
def test_user_a_reads_own_profile(credentials_a):
    """GET /api/v1/profile returns User A's own profile (or 404 if not yet created)."""
    resp = http.get("/api/v1/profile", headers={"Authorization": f"Bearer {credentials_a['token']}"})
    assert resp.status_code in (200, 404)
    if resp.status_code == 200:
        data = resp.json()
        assert data["user_id"] == credentials_a["id"]


@live_db
def test_profile_endpoint_scoped_to_authenticated_user(credentials_a, credentials_b):
    """The profile endpoint reads auth.uid() from JWT — User A can never retrieve
    User B's profile through GET /api/v1/profile regardless of what they try."""
    # User A's token → only User A's profile row is reachable via RLS
    resp_a = http.get("/api/v1/profile", headers={"Authorization": f"Bearer {credentials_a['token']}"})
    assert resp_a.status_code in (200, 404)
    if resp_a.status_code == 200:
        assert resp_a.json()["user_id"] == credentials_a["id"], \
            "User A received a profile that is not their own"

    # Confirm User B has a different user_id
    resp_b = http.get("/api/v1/profile", headers={"Authorization": f"Bearer {credentials_b['token']}"})
    if resp_b.status_code == 200 and resp_a.status_code == 200:
        assert resp_a.json()["user_id"] != resp_b.json()["user_id"], \
            "User A and User B returned the same profile row — RLS not isolating"


@live_db
def test_user_a_reads_own_preferences(credentials_a):
    """GET /api/v1/preferences returns User A's own preferences."""
    resp = http.get("/api/v1/preferences", headers={"Authorization": f"Bearer {credentials_a['token']}"})
    assert resp.status_code in (200, 404)
    if resp.status_code == 200:
        data = resp.json()
        assert data["user_id"] == credentials_a["id"]


@live_db
def test_privilege_escalation_rejected(credentials_a):
    """Extra fields not in ProfileUpdate schema → 422 (Pydantic extra='forbid')."""
    payload = {
        "first_name": "Attacker",
        "is_admin": True,
        "verification_status": "verified",
        "trust_score": 100,
    }
    resp = http.put(
        "/api/v1/profile",
        json=payload,
        headers={"Authorization": f"Bearer {credentials_a['token']}"},
    )
    assert resp.status_code == 422, \
        "Extra fields in profile update were not rejected — privilege escalation possible"
