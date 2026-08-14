import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.dependencies.auth import AuthUser, get_authenticated_user


client = TestClient(app)


def _user() -> AuthUser:
    return AuthUser(
        id="11111111-1111-4111-8111-111111111111",
        email="usera@example.com",
        role="authenticated",
    )


def setup_function():
    app.dependency_overrides[get_authenticated_user] = lambda: _user()


def teardown_function():
    app.dependency_overrides.clear()


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_me_endpoint_returns_authenticated_user():
    response = client.get("/api/v1/me")
    assert response.status_code == 200
    payload = response.json()
    assert payload["id"] == _user().id
    assert payload["email"] == _user().email


def test_profile_crud_for_owner():
    response = client.get("/api/v1/profile")
    assert response.status_code == 200
    profile = response.json()
    assert profile["user_id"] == _user().id

    update = client.put(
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
    assert update.status_code == 200
    assert update.json()["first_name"] == "Ada"


def test_preferences_crud_for_owner():
    response = client.get("/api/v1/preferences")
    assert response.status_code == 200
    assert response.json()["user_id"] == _user().id

    update = client.put(
        "/api/v1/preferences",
        json={
            "age_range": [28, 38],
            "gender_preference": ["woman", "man"],
            "relationship_intention": ["serious", "marriage"],
            "max_distance_km": 120,
            "geographic_mode": "local",
            "nationality": {"value": ["Zimbabwean"], "strength": "preferred"},
        },
    )
    assert update.status_code == 200
    assert update.json()["age_range"] == [28, 38]


def test_missing_token_is_rejected():
    app.dependency_overrides.clear()
    response = client.get("/api/v1/me")
    assert response.status_code == 401
