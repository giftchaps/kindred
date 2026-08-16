"""Phase 1 unit tests — use dependency overrides and a mock Supabase client.

These tests do NOT hit the live Supabase project. They verify:
- Auth dependency enforcement
- Route handler logic (field mapping, empty-update rejection)
- Pydantic schema validation (extra field rejection = privilege escalation prevention)
- No duplicate routes
"""
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.dependencies.auth import AuthUser, get_authenticated_user

client = TestClient(app)

DUMMY_TOKEN = "dummy-test-token"
USER_A_ID = "11111111-1111-4111-8111-111111111111"
USER_A_EMAIL = "usera@example.com"


def _user_a() -> AuthUser:
    return AuthUser(id=USER_A_ID, email=USER_A_EMAIL, token=DUMMY_TOKEN)


def setup_function():
    app.dependency_overrides[get_authenticated_user] = lambda: _user_a()


def teardown_function():
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


# ---------------------------------------------------------------------------
# /api/v1/me
# ---------------------------------------------------------------------------

def test_me_returns_authenticated_identity():
    response = client.get("/api/v1/me")
    assert response.status_code == 200
    payload = response.json()
    assert payload["id"] == USER_A_ID
    assert payload["email"] == USER_A_EMAIL
    assert payload["role"] == "authenticated"


def test_me_rejected_without_token():
    app.dependency_overrides.clear()
    response = client.get("/api/v1/me")
    assert response.status_code == 401
    assert response.json()["detail"]["error"]["code"] == "AUTH_REQUIRED"


# ---------------------------------------------------------------------------
# /api/v1/profile
# ---------------------------------------------------------------------------

def _mock_profile_row(user_id: str = USER_A_ID) -> dict:
    return {
        "id": "prof-uuid-1",
        "user_id": user_id,
        "first_name": "Tariro",
        "last_name": "Moyo",
        "date_of_birth": "1992-03-15",
        "age": 34,
        "gender": "woman",
        "nationality": "Zimbabwean",
        "country": "Zimbabwe",
        "city": "Harare",
        "suburb": "Borrowdale",
        "languages": ["English", "Shona"],
        "about": "Software architect and passionate reader.",
        "relationship_intention": "serious",
        "family": {"hasChildren": False, "wantsChildren": "yes"},
        "lifestyle": {"religion": "Christian"},
        "values": ["integrity", "growth"],
        "interests": ["hiking", "reading"],
        "personality": {"mbti": "INTJ"},
        "photos": [],
        "professional": {"profession": "Software Architect"},
        "completeness": 72,
        "created_at": "2026-08-14T00:00:00Z",
        "updated_at": "2026-08-14T00:00:00Z",
    }


def _make_supabase_mock(data, is_list=False):
    """Build a mock Supabase client that returns the given data."""
    mock_response = MagicMock()
    mock_response.data = data

    mock_query = MagicMock()
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.update.return_value = mock_query
    mock_query.upsert.return_value = mock_query
    mock_query.insert.return_value = mock_query
    mock_query.maybe_single.return_value = mock_query
    mock_query.execute.return_value = mock_response

    mock_client = MagicMock()
    mock_client.table.return_value = mock_query

    return mock_client


def test_get_profile_returns_own_profile():
    mock_client = _make_supabase_mock(_mock_profile_row())

    with patch("app.main.create_user_scoped_client", return_value=mock_client):
        response = client.get("/api/v1/profile")

    assert response.status_code == 200
    profile = response.json()
    assert profile["user_id"] == USER_A_ID
    assert profile["first_name"] == "Tariro"


def test_get_profile_returns_404_when_no_row():
    mock_client = _make_supabase_mock(None)

    with patch("app.main.create_user_scoped_client", return_value=mock_client):
        response = client.get("/api/v1/profile")

    assert response.status_code == 404
    assert response.json()["detail"]["error"]["code"] == "NOT_FOUND"


def test_update_profile_applies_whitelisted_fields():
    updated_row = {**_mock_profile_row(), "first_name": "Ada", "country": "Zimbabwe"}
    mock_client = _make_supabase_mock([updated_row])

    with patch("app.main.create_user_scoped_client", return_value=mock_client):
        response = client.put(
            "/api/v1/profile",
            json={
                "first_name": "Ada",
                "date_of_birth": "1994-04-04",
                "gender": "woman",
                "nationality": "Zimbabwean",
                "country": "Zimbabwe",
                "city": "Harare",
                "relationship_intention": "serious",
                "professional": {
                    "profession": "Software Engineer",
                    "industry": "Technology",
                    "employer_public": True,
                },
            },
        )

    assert response.status_code == 200
    assert response.json()["first_name"] == "Ada"


def test_update_profile_rejects_privilege_escalation():
    """Pydantic extra='forbid' must reject admin/privilege fields."""
    response = client.put(
        "/api/v1/profile",
        json={
            "first_name": "Attacker",
            "is_admin": True,
            "role": "admin",
            "verification_status": "verified",
            "trust_score": 100,
        },
    )
    assert response.status_code == 422


def test_update_profile_empty_body_upserts_ok():
    """An empty patch body is valid — PUT now upserts with just user_id set."""
    updated_row = _mock_profile_row()
    mock_client = _make_supabase_mock([updated_row])

    with patch("app.main.create_user_scoped_client", return_value=mock_client):
        response = client.put("/api/v1/profile", json={})

    assert response.status_code == 200


# ---------------------------------------------------------------------------
# /api/v1/preferences
# ---------------------------------------------------------------------------

def _mock_prefs_row(user_id: str = USER_A_ID) -> dict:
    return {
        "id": "pref-uuid-1",
        "user_id": user_id,
        "age_range": [28, 40],
        "gender_preference": ["woman"],
        "relationship_intention": ["serious", "marriage"],
        "max_distance_km": 80,
        "geographic_mode": "local",
        "nationality": {"value": ["Zimbabwean"], "strength": "preferred"},
        "religion": None,
        "education": None,
        "profession": None,
        "lifestyle": None,
        "family_plans": None,
        "children": None,
        "smoking": {"value": "never", "strength": "required"},
        "drinking": None,
        "values": None,
    }


def test_get_preferences_returns_own_prefs():
    mock_client = _make_supabase_mock(_mock_prefs_row())

    with patch("app.main.create_user_scoped_client", return_value=mock_client):
        response = client.get("/api/v1/preferences")

    assert response.status_code == 200
    prefs = response.json()
    assert prefs["user_id"] == USER_A_ID
    assert prefs["age_range"] == [28, 40]


def test_get_preferences_returns_404_when_no_row():
    mock_client = _make_supabase_mock(None)

    with patch("app.main.create_user_scoped_client", return_value=mock_client):
        response = client.get("/api/v1/preferences")

    assert response.status_code == 404


def test_update_preferences_succeeds():
    updated_row = {**_mock_prefs_row(), "age_range": [25, 35]}
    mock_client = _make_supabase_mock([updated_row])

    with patch("app.main.create_user_scoped_client", return_value=mock_client):
        response = client.put(
            "/api/v1/preferences",
            json={
                "age_range": [25, 35],
                "gender_preference": ["woman"],
                "relationship_intention": ["serious"],
                "max_distance_km": 80,
                "geographic_mode": "local",
            },
        )

    assert response.status_code == 200
    assert response.json()["age_range"] == [25, 35]


def test_update_preferences_rejects_invalid_age_range():
    with patch("app.main.create_user_scoped_client"):
        response = client.put(
            "/api/v1/preferences",
            json={"age_range": [50, 30]},  # min > max
        )
    assert response.status_code == 422


def test_update_preferences_rejects_underage():
    with patch("app.main.create_user_scoped_client"):
        response = client.put(
            "/api/v1/preferences",
            json={"age_range": [16, 30]},  # below 18
        )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# No duplicate routes
# ---------------------------------------------------------------------------

def test_no_duplicate_routes():
    """Verify each (path, method) combination is registered at most once."""
    seen: set[tuple[str, str]] = set()
    duplicates: list[tuple[str, str]] = []

    for route in app.routes:
        methods = getattr(route, "methods", None)
        if methods:
            for method in methods:
                key = (route.path, method)
                if key in seen:
                    duplicates.append(key)
                seen.add(key)

    assert not duplicates, f"Duplicate routes found: {duplicates}"


# ---------------------------------------------------------------------------
# Security: missing / invalid token
# ---------------------------------------------------------------------------

def test_missing_token_rejected():
    app.dependency_overrides.clear()
    for path in ["/api/v1/me", "/api/v1/profile", "/api/v1/preferences"]:
        response = client.get(path)
        assert response.status_code == 401, f"{path} should require auth"


def test_malformed_token_missing_parts_rejected():
    """Token without 3 dot-separated parts is rejected before JWKS fetch."""
    app.dependency_overrides.clear()
    response = client.get("/api/v1/me", headers={"Authorization": "Bearer notajwtatall"})
    assert response.status_code == 401
    assert response.json()["detail"]["error"]["code"] == "INVALID_TOKEN"


def test_invalid_jwt_signature_rejected():
    """A properly structured JWT with an invalid signature is rejected."""
    app.dependency_overrides.clear()
    # Three-part token with fake header.payload.signature — JWKS fetch needed
    # Mock JWKS to return cleanly but JWT verification should fail signature
    from unittest.mock import patch
    from jwt.algorithms import RSAAlgorithm
    import json, base64

    # Use a real RSA key pair to sign with wrong private key — simulates forged token
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.backends import default_backend

    wrong_key = rsa.generate_private_key(
        public_exponent=65537, key_size=2048, backend=default_backend()
    )
    wrong_public = wrong_key.public_key()

    import jwt as pyjwt
    forged_token = pyjwt.encode(
        {"sub": "attacker-uuid", "email": "attacker@evil.com", "exp": 9999999999,
         "iss": "https://fake.supabase.co/auth/v1"},
        wrong_key,
        algorithm="RS256",
    )

    # The server's JWKS will return a DIFFERENT public key → signature invalid
    real_key = rsa.generate_private_key(
        public_exponent=65537, key_size=2048, backend=default_backend()
    )
    real_public = real_key.public_key()

    with patch("app.dependencies.auth._get_public_key", return_value=real_public):
        response = client.get("/api/v1/me", headers={"Authorization": f"Bearer {forged_token}"})

    assert response.status_code == 401
    assert response.json()["detail"]["error"]["code"] in ["INVALID_SIGNATURE", "INVALID_TOKEN"]
