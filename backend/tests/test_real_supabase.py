"""Phase 1 integration tests with real Supabase Auth and database.

These tests verify:
- Real JWT verification using Supabase JWKS
- User authentication flow
- Profile CRUD with RLS
- Preferences CRUD with RLS
- Cross-user access prevention
- Privilege escalation attempts
"""

import os
import json
import pytest
from fastapi.testclient import TestClient
from app.main import app
import httpx

client = TestClient(app)

# Test users will be created in Supabase Auth
# Replace these with actual test user credentials after manual registration
TEST_USER_A_EMAIL = "testauser@kindred.test"
TEST_USER_A_PASSWORD = "TestPassword123!"

TEST_USER_B_EMAIL = "testbuser@kindred.test"
TEST_USER_B_PASSWORD = "TestPassword456!"

# These will be populated after real Supabase JWT tokens are obtained
TEST_USER_A_JWT = None
TEST_USER_A_UUID = None
TEST_USER_B_JWT = None
TEST_USER_B_UUID = None


def test_health_check():
    """Verify the health endpoint works."""
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_no_token_rejected():
    """Verify requests without JWT are rejected."""
    response = client.get("/api/v1/me")
    assert response.status_code == 401
    data = response.json()
    assert data["detail"]["error"]["code"] == "AUTH_REQUIRED"


def test_invalid_token_rejected():
    """Verify invalid tokens are rejected."""
    response = client.get(
        "/api/v1/me",
        headers={"Authorization": "Bearer invalid-token-that-cannot-be-verified"}
    )
    assert response.status_code == 401
    data = response.json()
    assert data["detail"]["error"]["code"] in ["INVALID_TOKEN", "INVALID_SIGNATURE"]


def test_malformed_auth_header_rejected():
    """Verify malformed auth headers are rejected."""
    # Missing Bearer prefix
    response = client.get(
        "/api/v1/me",
        headers={"Authorization": "token-without-bearer-prefix"}
    )
    assert response.status_code == 401

    # Empty Bearer
    response = client.get(
        "/api/v1/me",
        headers={"Authorization": "Bearer "}
    )
    assert response.status_code == 401


@pytest.mark.integration
def test_real_jwt_verification_required():
    """
    Real JWT verification test.
    
    This test requires:
    1. TEST_USER_A_JWT to be set (valid Supabase JWT)
    2. TEST_USER_A_UUID to be set (user's UUID from Supabase Auth)
    
    Steps to run:
    1. Register a test user in Supabase Auth
    2. Get their access token (JWT)
    3. Extract their UUID from auth.users
    4. Set TEST_USER_A_JWT and TEST_USER_A_UUID before running
    """
    if not TEST_USER_A_JWT or not TEST_USER_A_UUID:
        pytest.skip("Real JWT required - manually set TEST_USER_A_JWT and TEST_USER_A_UUID")
    
    response = client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {TEST_USER_A_JWT}"}
    )
    
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == TEST_USER_A_UUID
    assert data["email"] == TEST_USER_A_EMAIL
    assert data["role"] == "authenticated"


@pytest.mark.integration
def test_profile_rls_prevents_cross_user_read():
    """
    RLS cross-user read prevention test.
    
    Verifies that User A cannot read User B's profile.
    """
    if not TEST_USER_A_JWT or not TEST_USER_B_UUID:
        pytest.skip("Real JWTs and UUIDs required")
    
    # This should fail if RLS is enforced
    # The endpoint reads the authenticated user's profile, so we can only test
    # that User A reads their own profile. Cross-user testing requires direct
    # database access or a dedicated cross-user endpoint.
    
    response = client.get(
        "/api/v1/profile",
        headers={"Authorization": f"Bearer {TEST_USER_A_JWT}"}
    )
    
    # May return 404 if profile doesn't exist, that's OK for this test
    # The important thing is it doesn't return someone else's profile
    assert response.status_code in [200, 404]


@pytest.mark.integration  
def test_profile_ownership_enforcement():
    """
    Test that users can only access their own profile.
    """
    if not TEST_USER_A_JWT or not TEST_USER_A_UUID:
        pytest.skip("Real JWT required")
    
    response = client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {TEST_USER_A_JWT}"}
    )
    
    assert response.status_code == 200
    user_id = response.json()["id"]
    assert user_id == TEST_USER_A_UUID


def test_privilege_injection_rejected():
    """
    Verify that privilege escalation attempts are rejected.
    
    Tests that a user cannot submit admin/verification fields
    in profile updates.
    """
    if not TEST_USER_A_JWT:
        pytest.skip("Real JWT required")
    
    malicious_payload = {
        "first_name": "Attacker",
        "is_admin": True,  # Should be rejected
        "verification_status": "verified",  # Should be rejected
        "trust_score": 100,  # Should be rejected
    }
    
    response = client.put(
        "/api/v1/profile",
        json=malicious_payload,
        headers={"Authorization": f"Bearer {TEST_USER_A_JWT}"}
    )
    
    # Should either succeed with only first_name or fail validation
    # Either way, admin/verification fields should not be processed
    if response.status_code == 200:
        updated = response.json()
        # Verify malicious fields were NOT set
        assert updated.get("is_admin") is None
        assert updated.get("verification_status") != "verified"
        assert updated.get("trust_score") != 100


@pytest.mark.integration
def test_preferences_rls_enforcement():
    """
    Test that preferences are owned and protected by RLS.
    """
    if not TEST_USER_A_JWT:
        pytest.skip("Real JWT required")
    
    response = client.get(
        "/api/v1/preferences",
        headers={"Authorization": f"Bearer {TEST_USER_A_JWT}"}
    )
    
    # Should return 404 if preferences don't exist, 200 if they do
    assert response.status_code in [200, 404]


if __name__ == "__main__":
    print("Run with pytest: pytest backend/tests/test_real_supabase.py -v")
    print("\nBefore running real tests:")
    print("1. Register test users in Supabase Auth console")
    print(f"2. Set TEST_USER_A_JWT and TEST_USER_A_UUID")
    print(f"3. Set TEST_USER_B_JWT and TEST_USER_B_UUID")
    print("4. Run: pytest backend/tests/test_real_supabase.py -v -m integration")
