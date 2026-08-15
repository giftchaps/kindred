from __future__ import annotations

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.dependencies.auth import AuthUser, get_authenticated_user
from app.schemas import PreferencesResponse, PreferencesUpdate, ProfileResponse, ProfileUpdate
from app.supabase_client import create_user_scoped_client
from app.routers import verification as verification_router
from app.routers import introductions as introductions_router

app = FastAPI(title="Kindred API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(verification_router.router)
app.include_router(introductions_router.router)


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Current user identity
# ---------------------------------------------------------------------------

@app.get("/api/v1/me")
def get_me(current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    """Return the authenticated user's basic information.

    Identity is derived exclusively from the verified JWT ``sub`` claim.
    The client cannot override it.
    """
    return {
        "id": current_user.id,
        "email": current_user.email,
        "role": current_user.role,
    }


# ---------------------------------------------------------------------------
# Profile
# ---------------------------------------------------------------------------

def _map_profile(profile: dict) -> dict:
    """Map a profiles table row to the ProfileResponse shape."""
    return {
        "id": profile.get("id"),
        "user_id": profile.get("user_id"),
        "first_name": profile.get("first_name", ""),
        "last_name": profile.get("last_name", ""),
        "date_of_birth": profile.get("date_of_birth"),
        "age": profile.get("age"),
        "gender": profile.get("gender"),
        "nationality": profile.get("nationality"),
        "country": profile.get("country"),
        "city": profile.get("city"),
        "suburb": profile.get("suburb"),
        "languages": profile.get("languages") or [],
        "about": profile.get("about"),
        "relationship_intention": profile.get("relationship_intention"),
        "family": profile.get("family") or {},
        "lifestyle": profile.get("lifestyle") or {},
        "values": profile.get("values") or [],
        "interests": profile.get("interests") or [],
        "personality": profile.get("personality") or {},
        "photos": profile.get("photos") or [],
        "professional": profile.get("professional") or {},
        "completeness": profile.get("completeness", 0),
    }


@app.get("/api/v1/profile", response_model=ProfileResponse)
def get_profile(current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    """Fetch the authenticated user's profile.

    Uses a user-scoped Supabase client so the database request carries the
    user's JWT, allowing PostgreSQL RLS to evaluate ``auth.uid()`` correctly.
    Returns 404 if the profile has not yet been created.
    """
    client = create_user_scoped_client(current_user.token)

    response = (
        client.table("profiles")
        .select("*")
        .eq("user_id", current_user.id)
        .maybe_single()
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Profile not found"}},
        )

    return _map_profile(response.data)


@app.put("/api/v1/profile", response_model=ProfileResponse)
def update_profile(
    payload: ProfileUpdate,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Update the authenticated user's profile.

    Only fields explicitly listed in ``ProfileUpdate`` are accepted — Pydantic
    ``extra="forbid"`` rejects any additional fields including privilege-
    escalation attempts (``is_admin``, ``verification_status``, etc.).

    Uses a user-scoped Supabase client so RLS enforces ownership at the
    database level (defense-in-depth beyond FastAPI authorization).
    """
    update_data: dict = {}

    if payload.first_name is not None:
        update_data["first_name"] = payload.first_name
    if payload.last_name is not None:
        update_data["last_name"] = payload.last_name
    if payload.date_of_birth is not None:
        update_data["date_of_birth"] = payload.date_of_birth.isoformat()
    if payload.gender is not None:
        update_data["gender"] = payload.gender
    if payload.nationality is not None:
        update_data["nationality"] = payload.nationality
    if payload.country is not None:
        update_data["country"] = payload.country
    if payload.city is not None:
        update_data["city"] = payload.city
    if payload.suburb is not None:
        update_data["suburb"] = payload.suburb
    if payload.languages is not None:
        update_data["languages"] = payload.languages
    if payload.about is not None:
        update_data["about"] = payload.about
    if payload.relationship_intention is not None:
        update_data["relationship_intention"] = payload.relationship_intention
    if payload.family is not None:
        update_data["family"] = payload.family
    if payload.lifestyle is not None:
        update_data["lifestyle"] = payload.lifestyle
    if payload.values is not None:
        update_data["values"] = payload.values
    if payload.interests is not None:
        update_data["interests"] = payload.interests
    if payload.personality is not None:
        update_data["personality"] = payload.personality
    if payload.photos is not None:
        update_data["photos"] = payload.photos
    if payload.professional is not None:
        update_data["professional"] = payload.professional.model_dump(exclude_none=True)

    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": {"code": "EMPTY_UPDATE", "message": "No valid fields to update"}},
        )

    client = create_user_scoped_client(current_user.token)

    response = (
        client.table("profiles")
        .update(update_data)
        .eq("user_id", current_user.id)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Profile not found — create it first"}},
        )

    return _map_profile(response.data[0])


@app.post("/api/v1/profile", response_model=ProfileResponse, status_code=status.HTTP_201_CREATED)
def create_profile(
    payload: ProfileUpdate,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Create the profile row for a newly registered user.

    Called once after successful onboarding. ``user_id`` is set from the
    verified JWT — the client cannot supply a different owner.
    """
    insert_data: dict = {"user_id": current_user.id, "first_name": ""}

    if payload.first_name is not None:
        insert_data["first_name"] = payload.first_name
    if payload.last_name is not None:
        insert_data["last_name"] = payload.last_name
    if payload.date_of_birth is not None:
        insert_data["date_of_birth"] = payload.date_of_birth.isoformat()
    if payload.gender is not None:
        insert_data["gender"] = payload.gender
    if payload.nationality is not None:
        insert_data["nationality"] = payload.nationality
    if payload.country is not None:
        insert_data["country"] = payload.country
    if payload.city is not None:
        insert_data["city"] = payload.city
    if payload.suburb is not None:
        insert_data["suburb"] = payload.suburb
    if payload.languages is not None:
        insert_data["languages"] = payload.languages
    if payload.about is not None:
        insert_data["about"] = payload.about
    if payload.relationship_intention is not None:
        insert_data["relationship_intention"] = payload.relationship_intention
    if payload.family is not None:
        insert_data["family"] = payload.family
    if payload.lifestyle is not None:
        insert_data["lifestyle"] = payload.lifestyle
    if payload.values is not None:
        insert_data["values"] = payload.values
    if payload.interests is not None:
        insert_data["interests"] = payload.interests
    if payload.personality is not None:
        insert_data["personality"] = payload.personality
    if payload.photos is not None:
        insert_data["photos"] = payload.photos
    if payload.professional is not None:
        insert_data["professional"] = payload.professional.model_dump(exclude_none=True)
    # completeness is managed server-side, not accepted from clients

    client = create_user_scoped_client(current_user.token)

    response = client.table("profiles").insert(insert_data).execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "CREATE_FAILED", "message": "Failed to create profile"}},
        )

    return _map_profile(response.data[0])


# ---------------------------------------------------------------------------
# Preferences
# ---------------------------------------------------------------------------

def _map_preferences(prefs: dict) -> dict:
    """Map a preferences table row to the PreferencesResponse shape."""
    return {
        "id": prefs.get("id"),
        "user_id": prefs.get("user_id"),
        "age_range": prefs.get("age_range") or [18, 45],
        "gender_preference": prefs.get("gender_preference") or [],
        "relationship_intention": prefs.get("relationship_intention") or [],
        "max_distance_km": prefs.get("max_distance_km", 100),
        "geographic_mode": prefs.get("geographic_mode", "local"),
        "nationality": prefs.get("nationality"),
        "religion": prefs.get("religion"),
        "education": prefs.get("education"),
        "profession": prefs.get("profession"),
        "lifestyle": prefs.get("lifestyle"),
        "family_plans": prefs.get("family_plans"),
        "children": prefs.get("children"),
        "smoking": prefs.get("smoking"),
        "drinking": prefs.get("drinking"),
        "values": prefs.get("values"),
    }


@app.get("/api/v1/preferences", response_model=PreferencesResponse)
def get_preferences(current_user: AuthUser = Depends(get_authenticated_user)) -> dict:
    """Fetch the authenticated user's partner preferences."""
    client = create_user_scoped_client(current_user.token)

    response = (
        client.table("preferences")
        .select("*")
        .eq("user_id", current_user.id)
        .maybe_single()
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Preferences not found"}},
        )

    return _map_preferences(response.data)


@app.put("/api/v1/preferences", response_model=PreferencesResponse)
def update_preferences(
    payload: PreferencesUpdate,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Update the authenticated user's partner preferences."""
    update_data: dict = {}

    if payload.age_range is not None:
        update_data["age_range"] = payload.age_range
    if payload.gender_preference is not None:
        update_data["gender_preference"] = payload.gender_preference
    if payload.relationship_intention is not None:
        update_data["relationship_intention"] = payload.relationship_intention
    if payload.max_distance_km is not None:
        update_data["max_distance_km"] = payload.max_distance_km
    if payload.geographic_mode is not None:
        update_data["geographic_mode"] = payload.geographic_mode
    if payload.nationality is not None:
        update_data["nationality"] = payload.nationality.model_dump()
    if payload.religion is not None:
        update_data["religion"] = payload.religion.model_dump()
    if payload.education is not None:
        update_data["education"] = payload.education.model_dump()
    if payload.profession is not None:
        update_data["profession"] = payload.profession.model_dump()
    if payload.lifestyle is not None:
        update_data["lifestyle"] = payload.lifestyle.model_dump()
    if payload.family_plans is not None:
        update_data["family_plans"] = payload.family_plans.model_dump()
    if payload.children is not None:
        update_data["children"] = payload.children.model_dump()
    if payload.smoking is not None:
        update_data["smoking"] = payload.smoking.model_dump()
    if payload.drinking is not None:
        update_data["drinking"] = payload.drinking.model_dump()
    if payload.values is not None:
        update_data["values"] = payload.values.model_dump()

    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": {"code": "EMPTY_UPDATE", "message": "No valid fields to update"}},
        )

    client = create_user_scoped_client(current_user.token)

    response = (
        client.table("preferences")
        .update(update_data)
        .eq("user_id", current_user.id)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Preferences not found — create them first"}},
        )

    return _map_preferences(response.data[0])


@app.post("/api/v1/preferences", response_model=PreferencesResponse, status_code=status.HTTP_201_CREATED)
def create_preferences(
    payload: PreferencesUpdate,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> dict:
    """Create the preferences row for a newly registered user."""
    insert_data: dict = {
        "user_id": current_user.id,
        "age_range": payload.age_range or [18, 45],
        "gender_preference": payload.gender_preference or [],
        "relationship_intention": payload.relationship_intention or [],
        "max_distance_km": payload.max_distance_km or 100,
        "geographic_mode": payload.geographic_mode or "local",
    }

    for field_name in ("nationality", "religion", "education", "profession",
                       "lifestyle", "family_plans", "children", "smoking", "drinking", "values"):
        val = getattr(payload, field_name, None)
        if val is not None:
            insert_data[field_name] = val.model_dump()

    client = create_user_scoped_client(current_user.token)

    response = client.table("preferences").insert(insert_data).execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "CREATE_FAILED", "message": "Failed to create preferences"}},
        )

    return _map_preferences(response.data[0])
