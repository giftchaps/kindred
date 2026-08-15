from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ProfessionalProfileInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profession: str | None = Field(default=None, min_length=1, max_length=200)
    industry: str | None = Field(default=None, min_length=1, max_length=200)
    education: str | None = Field(default=None, min_length=1, max_length=200)
    qualification: str | None = Field(default=None, min_length=1, max_length=200)
    career_level: str | None = Field(default=None, min_length=1, max_length=120)
    employer: str | None = Field(default=None, min_length=1, max_length=200)
    employer_public: bool = False
    linkedin_url: str | None = Field(default=None, max_length=500)
    years_experience: int | None = Field(default=None, ge=0, le=80)

    @field_validator("linkedin_url")
    @classmethod
    def validate_linkedin_url(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return value
        if not value.startswith("http://") and not value.startswith("https://"):
            raise ValueError("linkedin_url must be a valid URL")
        return value


class LocationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    country: str = Field(..., min_length=1, max_length=200)
    city: str = Field(..., min_length=1, max_length=200)
    suburb: str | None = Field(default=None, max_length=200)


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    first_name: str | None = Field(default=None, min_length=1, max_length=120)
    last_name: str | None = Field(default=None, min_length=1, max_length=120)
    date_of_birth: date | None = None
    gender: Literal["woman", "man", "non_binary"] | None = None
    nationality: str | None = Field(default=None, min_length=1, max_length=200)
    country: str | None = Field(default=None, min_length=1, max_length=200)
    city: str | None = Field(default=None, min_length=1, max_length=200)
    suburb: str | None = Field(default=None, max_length=200)
    languages: list[str] | None = Field(default=None, max_length=10)
    about: str | None = Field(default=None, max_length=2000)
    relationship_intention: Literal["serious", "marriage", "open_to_marriage", "companionship", "undecided"] | None = None
    family: dict | None = None
    lifestyle: dict | None = None
    values: list[str] | None = Field(default=None, max_length=40)
    interests: list[str] | None = Field(default=None, max_length=40)
    personality: dict | None = None
    photos: list[str] | None = Field(default=None, max_length=20)
    professional: ProfessionalProfileInput | None = None

    @field_validator("languages", "values", "interests", "photos")
    @classmethod
    def validate_non_empty_items(cls, values):
        if values is None:
            return values
        if not all(bool(v) for v in values):
            raise ValueError("List entries must be non-empty")
        return values


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    first_name: str | None = None
    last_name: str | None = None
    date_of_birth: date | None = None
    age: int | None = None
    gender: str | None = None
    nationality: str | None = None
    country: str | None = None
    city: str | None = None
    suburb: str | None = None
    languages: list[str] = []
    about: str | None = None
    relationship_intention: str | None = None
    family: dict | None = None
    lifestyle: dict | None = None
    values: list[str] = []
    interests: list[str] = []
    personality: dict | None = None
    photos: list[str] = []
    professional: dict | None = None
    completeness: int | None = None


class PreferenceValueInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: list[str] | str | None = None
    strength: Literal["required", "preferred"] = "preferred"


class PreferencesUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    age_range: list[int] | None = Field(default=None, min_length=2, max_length=2)
    gender_preference: list[Literal["woman", "man", "non_binary"]] | None = Field(default=None, max_length=3)
    relationship_intention: list[Literal["serious", "marriage", "open_to_marriage", "companionship", "undecided"]] | None = Field(default=None, max_length=5)
    max_distance_km: int | None = Field(default=None, ge=1, le=5000)
    geographic_mode: Literal["local", "countrywide", "diaspora", "relocation"] | None = None
    nationality: PreferenceValueInput | None = None
    religion: PreferenceValueInput | None = None
    education: PreferenceValueInput | None = None
    profession: PreferenceValueInput | None = None
    lifestyle: PreferenceValueInput | None = None
    family_plans: PreferenceValueInput | None = None
    children: PreferenceValueInput | None = None
    smoking: PreferenceValueInput | None = None
    drinking: PreferenceValueInput | None = None
    values: PreferenceValueInput | None = None

    @field_validator("age_range")
    @classmethod
    def validate_age_range(cls, value):
        if value is None:
            return value
        if value[0] > value[1]:
            raise ValueError("minimum age must be less than or equal to maximum age")
        if value[0] < 18 or value[1] > 80:
            raise ValueError("age range must be within a reasonable dating range")
        return value


class PreferencesResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    age_range: list[int]
    gender_preference: list[str]
    relationship_intention: list[str]
    max_distance_km: int
    geographic_mode: str
    nationality: dict | None = None
    religion: dict | None = None
    education: dict | None = None
    profession: dict | None = None
    lifestyle: dict | None = None
    family_plans: dict | None = None
    children: dict | None = None
    smoking: dict | None = None
    drinking: dict | None = None
    values: dict | None = None


class ErrorResponse(BaseModel):
    error: dict[str, str]


# ---------------------------------------------------------------------------
# Phase 2 — Verification
# ---------------------------------------------------------------------------

VerificationType = Literal["email", "phone", "identity", "professional"]
VerificationStatus = Literal["not_started", "pending", "verified", "rejected", "requires_action", "expired"]
ProfessionalVerificationMethod = Literal["work_email", "linkedin", "professional_registration", "document"]


class VerificationRecordResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    verification_type: str
    status: str
    method: str | None = None
    provider: str | None = None
    submitted_at: str | None = None
    reviewed_at: str | None = None
    failure_reason_code: str | None = None
    # reviewer notes and provider_reference are NEVER returned to members
    created_at: str
    updated_at: str


class StartVerificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    verification_type: VerificationType
    method: ProfessionalVerificationMethod | None = None

    @model_validator(mode="after")
    def method_required_for_professional(self) -> "StartVerificationRequest":
        if self.verification_type == "professional" and self.method is None:
            raise ValueError("method is required for professional verification")
        if self.verification_type != "professional" and self.method is not None:
            raise ValueError("method is only applicable to professional verification")
        return self


class EligibilityResponse(BaseModel):
    eligible: bool
    codes: list[str]


# ---------------------------------------------------------------------------
# Phase 2 — Introductions (curated matches)
# ---------------------------------------------------------------------------

class CompatibilityScoreResponse(BaseModel):
    overall: int
    values: int | None = None
    relationship_goals: int | None = None
    family_intentions: int | None = None
    lifestyle: int | None = None
    location: int | None = None
    interests: int | None = None
    strong_alignments: list[str] = []
    weak_alignments: list[str] = []


class MatchProfileResponse(BaseModel):
    """Public-safe profile subset shown in an introduction.

    Never includes: email, phone, exact DOB, exact residential coordinates,
    private preferences, verification internals, reports, moderation info.
    """
    user_id: str
    first_name: str
    age: int | None = None
    gender: str | None = None
    city: str | None = None
    suburb: str | None = None
    country: str | None = None
    about: str | None = None
    relationship_intention: str | None = None
    values: list[str] = []
    interests: list[str] = []
    photos: list[str] = []
    professional: dict | None = None     # only employer_public fields


class IntroductionResponse(BaseModel):
    """Introduction as seen by a participant.

    Privacy rule: ``their_decision`` is only populated when ``mutual_at`` is set.
    Route handlers MUST enforce this — never return the other party's decision before mutual.
    """
    id: str
    candidate: MatchProfileResponse
    compatibility: CompatibilityScoreResponse
    status: str
    my_decision: str | None = None
    their_decision: str | None = None   # only after mutual — enforced in handler
    introduced_at: str
    expires_at: str
    mutual_at: str | None = None


class DecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["interested", "not_interested", "later"]
