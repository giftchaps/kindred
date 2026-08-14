from __future__ import annotations

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.dependencies.auth import AuthUser, get_authenticated_user
from app.schemas import PreferencesResponse, PreferencesUpdate, ProfileResponse, ProfileUpdate

app = FastAPI(title="Kindred API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/v1/me", response_model=dict)
def get_me(current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    return {
        "id": current_user.id,
        "email": current_user.email,
        "role": current_user.role,
    }


@app.get("/api/v1/profile", response_model=ProfileResponse)
def get_profile(current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    return {
        "id": "profile-1",
        "user_id": current_user.id,
        "first_name": "Ada",
        "last_name": "Moyo",
        "date_of_birth": "1994-04-04",
        "age": 32,
        "gender": "woman",
        "nationality": "Zimbabwean",
        "country": "Zimbabwe",
        "city": "Harare",
        "suburb": "Borrowdale",
        "languages": ["English", "Shona"],
        "about": "Working in product and design with a love for meaningful conversations.",
        "relationship_intention": "serious",
        "family": {"has_children": False, "wants_children": "open"},
        "lifestyle": {"religion": "Christian", "smoking": "never"},
        "values": ["kindness", "growth", "curiosity"],
        "interests": ["travel", "reading", "hiking"],
        "personality": {"energy": "thoughtful"},
        "photos": ["/images/member-tariro.png"],
        "professional": {
            "profession": "Product Manager",
            "industry": "Technology",
            "education": "University of Zimbabwe",
            "career_level": "Senior",
            "employer": "Kindred",
            "employer_public": True,
        },
        "completeness": 82,
    }


@app.put("/api/v1/profile", response_model=ProfileResponse)
def update_profile(payload: ProfileUpdate, current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    if payload.first_name is None and payload.professional is None and payload.country is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail={"error": {"code": "INVALID_PAYLOAD", "message": "At least one supported field is required"}})

    existing = get_profile(current_user)
    merged = {**existing, **payload.model_dump(exclude_none=True)}
    if payload.professional:
        merged["professional"] = {**(existing.get("professional") or {}), **payload.professional.model_dump(exclude_none=True)}
    return merged


@app.get("/api/v1/preferences", response_model=PreferencesResponse)
def get_preferences(current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    return {
        "id": "prefs-1",
        "user_id": current_user.id,
        "age_range": [28, 38],
        "gender_preference": ["woman", "man"],
        "relationship_intention": ["serious", "marriage"],
        "max_distance_km": 120,
        "geographic_mode": "local",
        "nationality": {"value": ["Zimbabwean"], "strength": "preferred"},
        "religion": {"value": ["Christian"], "strength": "preferred"},
        "education": {"value": ["University"], "strength": "preferred"},
        "profession": {"value": ["Technology"], "strength": "preferred"},
        "lifestyle": {"value": ["outdoor"], "strength": "preferred"},
        "family_plans": {"value": ["open"], "strength": "preferred"},
        "children": {"value": "open", "strength": "preferred"},
        "smoking": {"value": "never", "strength": "required"},
        "drinking": {"value": "occasionally", "strength": "preferred"},
        "values": {"value": ["kindness", "growth"], "strength": "preferred"},
    }


@app.put("/api/v1/preferences", response_model=PreferencesResponse)
def update_preferences(payload: PreferencesUpdate, current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    existing = get_preferences(current_user)
    merged = {**existing, **payload.model_dump(exclude_none=True)}
    return merged


@app.get("/api/v1/health")
def api_health() -> dict[str, str]:
    return {"status": "ok"}
