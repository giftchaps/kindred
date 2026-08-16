"""Phase 2 unit tests — verification domain, eligibility, compatibility scoring,
introduction authorization, private decision privacy.

These tests use dependency overrides and mock Supabase clients.
They do NOT hit the live Supabase project.
"""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.dependencies.auth import AuthUser, get_authenticated_user
from app.services.eligibility import EligibilityResult, is_eligible_for_matching
from app.services.compatibility import score as compatibility_score

client = TestClient(app)

USER_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
USER_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
USER_C_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
DUMMY_TOKEN = "dummy-test-token"


def _user(uid: str = USER_A_ID, email: str = "a@test.com") -> AuthUser:
    return AuthUser(id=uid, email=email, token=DUMMY_TOKEN)


def _set_user(uid: str = USER_A_ID, email: str = "a@test.com"):
    app.dependency_overrides[get_authenticated_user] = lambda: _user(uid, email)


def setup_function():
    _set_user()


def teardown_function():
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Eligibility service
# ---------------------------------------------------------------------------

class TestEligibility:
    def setup_method(self):
        _set_user()

    def teardown_method(self):
        app.dependency_overrides.clear()

    def test_eligible_when_all_flags_set(self):
        status_row = {
            "account_status": "active",
            "profile_complete": True,
            "preferences_complete": True,
            "email_verified": True,
        }
        result = is_eligible_for_matching(status_row)
        assert result.eligible is True
        assert len(result.codes) == 0

    def test_blocked_when_status_row_is_none(self):
        result = is_eligible_for_matching(None)
        assert result.eligible is False
        assert "STATUS_NOT_INITIALIZED" in result.codes

    def test_blocked_when_account_paused(self):
        status_row = {
            "account_status": "paused",
            "profile_complete": True,
            "preferences_complete": True,
            "email_verified": True,
        }
        result = is_eligible_for_matching(status_row)
        assert result.eligible is False
        assert "ACCOUNT_NOT_ACTIVE" in result.codes

    def test_blocked_when_suspended(self):
        result = is_eligible_for_matching({"account_status": "suspended", "profile_complete": True, "preferences_complete": True, "email_verified": True})
        assert result.eligible is False

    def test_blocked_when_profile_incomplete(self):
        status_row = {
            "account_status": "active",
            "profile_complete": False,
            "preferences_complete": True,
            "email_verified": True,
        }
        result = is_eligible_for_matching(status_row)
        assert result.eligible is False
        assert "PROFILE_INCOMPLETE" in result.codes

    def test_blocked_when_preferences_incomplete(self):
        status_row = {
            "account_status": "active",
            "profile_complete": True,
            "preferences_complete": False,
            "email_verified": True,
        }
        result = is_eligible_for_matching(status_row)
        assert result.eligible is False
        assert "PREFERENCES_INCOMPLETE" in result.codes

    def test_blocked_when_email_not_verified(self):
        status_row = {
            "account_status": "active",
            "profile_complete": True,
            "preferences_complete": True,
            "email_verified": False,
        }
        result = is_eligible_for_matching(status_row)
        assert result.eligible is False
        assert "EMAIL_NOT_VERIFIED" in result.codes

    def test_multiple_blocking_codes_returned(self):
        status_row = {
            "account_status": "active",
            "profile_complete": False,
            "preferences_complete": False,
            "email_verified": False,
        }
        result = is_eligible_for_matching(status_row)
        assert result.eligible is False
        assert len(result.codes) == 3


# ---------------------------------------------------------------------------
# Compatibility scoring
# ---------------------------------------------------------------------------

class TestCompatibilityScoring:
    def setup_method(self):
        _set_user()

    def teardown_method(self):
        app.dependency_overrides.clear()

    def _base_profile(self, uid: str = USER_A_ID) -> dict:
        return {
            "user_id": uid,
            "relationship_intention": "serious",
            "values": ["integrity", "growth", "family"],
            "interests": ["hiking", "reading", "travel"],
            "family": {"wants_children": "yes"},
            "lifestyle": {"religion": "Christian", "smoking": "never", "drinking": "occasionally"},
            "city": "Harare",
            "country": "Zimbabwe",
        }

    def _base_prefs(self) -> dict:
        return {
            "gender_preference": ["woman"],
            "relationship_intention": ["serious", "marriage"],
            "age_range": [25, 40],
        }

    def test_identical_profiles_score_high(self):
        profile = self._base_profile()
        breakdown = compatibility_score(profile, profile, self._base_prefs(), self._base_prefs())
        assert breakdown.overall_score >= 70

    def test_incompatible_profiles_score_lower(self):
        profile_a = {
            **self._base_profile(),
            "relationship_intention": "casual",
            "values": ["adventure"],
            "interests": ["extreme sports"],
            "lifestyle": {"smoking": "often", "drinking": "often"},
            "city": "London",
            "country": "UK",
        }
        profile_b = {
            **self._base_profile(USER_B_ID),
            "relationship_intention": "marriage",
            "values": ["stability", "faith"],
            "interests": ["prayer", "cooking"],
            "lifestyle": {"smoking": "never", "drinking": "never"},
            "city": "Harare",
            "country": "Zimbabwe",
        }
        breakdown = compatibility_score(profile_a, profile_b, self._base_prefs(), self._base_prefs())
        assert breakdown.overall_score < 70

    def test_score_is_bounded_0_to_100(self):
        profile = self._base_profile()
        breakdown = compatibility_score(profile, profile, self._base_prefs(), self._base_prefs())
        assert 0 <= breakdown.overall_score <= 100

    def test_strong_alignments_populated_when_high_score(self):
        profile = self._base_profile()
        breakdown = compatibility_score(profile, profile, self._base_prefs(), self._base_prefs())
        assert len(breakdown.strong_alignments) > 0

    def test_same_city_scores_higher_than_different_country(self):
        profile_same_city = {**self._base_profile(), "city": "Harare", "country": "Zimbabwe"}
        profile_diff_country = {**self._base_profile(USER_B_ID), "city": "London", "country": "UK"}
        prefs = self._base_prefs()

        breakdown_same = compatibility_score(profile_same_city, profile_same_city, prefs, prefs)
        breakdown_diff = compatibility_score(profile_same_city, profile_diff_country, prefs, prefs)
        assert breakdown_same.location_score > breakdown_diff.location_score

    def test_family_incompatibility_detected(self):
        profile_wants = {**self._base_profile(), "family": {"wants_children": "yes"}}
        profile_no = {**self._base_profile(USER_B_ID), "family": {"wants_children": "no"}}
        prefs = self._base_prefs()
        breakdown = compatibility_score(profile_wants, profile_no, prefs, prefs)
        assert breakdown.family_intentions_score < 50


# ---------------------------------------------------------------------------
# Verification endpoints
# ---------------------------------------------------------------------------

def _mock_supabase(data):
    mock_resp = MagicMock()
    mock_resp.data = data
    q = MagicMock()
    q.select.return_value = q
    q.eq.return_value = q
    q.or_.return_value = q
    q.update.return_value = q
    q.insert.return_value = q
    q.not_.return_value = q
    q.in_.return_value = q
    q.order.return_value = q
    q.limit.return_value = q
    q.maybe_single.return_value = q
    q.execute.return_value = mock_resp
    c = MagicMock()
    c.table.return_value = q
    return c


class TestVerificationEndpoints:
    def setup_method(self):
        _set_user()

    def teardown_method(self):
        app.dependency_overrides.clear()

    def test_list_verifications_returns_records(self):
        records = [
            {"id": "v1", "user_id": USER_A_ID, "verification_type": "email", "status": "verified",
             "method": None, "provider": None, "submitted_at": None, "reviewed_at": None,
             "failure_reason_code": None, "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-01T00:00:00Z"}
        ]
        mock_client = _mock_supabase(records)
        with patch("app.routers.verification.create_user_scoped_client", return_value=mock_client):
            response = client.get("/api/v1/verification")
        assert response.status_code == 200
        data = response.json()
        assert len(data) == 1
        assert data[0]["verification_type"] == "email"
        # Reviewer notes must never appear
        assert "notes" not in data[0]
        assert "provider_reference" not in data[0]

    def test_verification_summary_returns_all_layers(self):
        records = [
            {"verification_type": "email", "status": "verified"},
            {"verification_type": "phone", "status": "not_started"},
        ]
        mock_client = _mock_supabase(records)
        with patch("app.routers.verification.create_user_scoped_client", return_value=mock_client):
            response = client.get("/api/v1/verification/summary")
        assert response.status_code == 200
        summary = response.json()
        assert summary["email"] == "verified"
        assert summary["phone"] == "not_started"
        assert "identity" in summary
        # frontend canonical key is "profession"; backend normalises "professional" → "profession"
        assert "profession" in summary

    def test_start_verification_requires_method_for_professional(self):
        response = client.post(
            "/api/v1/verification/start",
            json={"verification_type": "professional"},  # missing method
        )
        assert response.status_code == 422

    def test_start_verification_rejects_method_for_non_professional(self):
        response = client.post(
            "/api/v1/verification/start",
            json={"verification_type": "email", "method": "linkedin"},
        )
        assert response.status_code == 422

    def test_start_verification_creates_record(self):
        existing_mock = MagicMock()
        existing_mock.data = None  # no existing record

        new_record = {
            "id": "new-v-id",
            "user_id": USER_A_ID,
            "verification_type": "email",
            "status": "pending",
            "method": None,
            "provider": None,
            "submitted_at": "2026-01-01T00:00:00Z",
            "reviewed_at": None,
            "failure_reason_code": None,
            "created_at": "2026-01-01T00:00:00Z",
            "updated_at": "2026-01-01T00:00:00Z",
        }
        insert_mock = MagicMock()
        insert_mock.data = [new_record]

        q = MagicMock()
        q.select.return_value = q
        q.eq.return_value = q
        q.insert.return_value = q
        q.update.return_value = q
        q.maybe_single.return_value = q

        call_count = [0]

        def execute():
            call_count[0] += 1
            if call_count[0] == 1:
                return existing_mock   # first call: check existing
            return insert_mock         # second call: insert

        q.execute.side_effect = execute
        mock_client = MagicMock()
        mock_client.table.return_value = q

        with patch("app.routers.verification.create_user_scoped_client", return_value=mock_client):
            response = client.post(
                "/api/v1/verification/start",
                json={"verification_type": "email"},
            )
        assert response.status_code == 201
        assert response.json()["status"] == "pending"

    def test_eligibility_returns_eligible_when_all_set(self):
        status_row = {
            "account_status": "active",
            "profile_complete": True,
            "preferences_complete": True,
            "email_verified": True,
            "eligible_for_matching": True,
        }
        mock_client = _mock_supabase(status_row)
        with patch("app.routers.verification.create_user_scoped_client", return_value=mock_client):
            response = client.get("/api/v1/verification/eligibility")
        assert response.status_code == 200
        data = response.json()
        assert data["eligible"] is True
        assert data["codes"] == []

    def test_eligibility_returns_blocking_codes(self):
        mock_client = _mock_supabase(None)  # no status row
        with patch("app.routers.verification.create_user_scoped_client", return_value=mock_client):
            response = client.get("/api/v1/verification/eligibility")
        assert response.status_code == 200
        data = response.json()
        assert data["eligible"] is False
        assert "STATUS_NOT_INITIALIZED" in data["codes"]


# ---------------------------------------------------------------------------
# Introduction authorization + privacy
# ---------------------------------------------------------------------------

class TestIntroductionPrivacy:
    def setup_method(self):
        _set_user()

    def teardown_method(self):
        app.dependency_overrides.clear()

    def _intro_row(self, status: str = "active", mutual_at=None,
                   decision_a=None, decision_b=None) -> dict:
        return {
            "id": "intro-1",
            "user_a_id": USER_A_ID,
            "user_b_id": USER_B_ID,
            "compatibility": {
                "overall": 78,
                "strong_alignments": ["Shared values"],
                "weak_alignments": [],
            },
            "overall_score": 78,
            "status": status,
            "decision_a": decision_a,
            "decision_b": decision_b,
            "decided_by_a_at": None,
            "decided_by_b_at": None,
            "introduced_at": "2026-08-14T00:00:00Z",
            "mutual_at": mutual_at,
            "expires_at": "2026-08-21T00:00:00Z",
            "target_profile": {
                "user_id": USER_A_ID, "first_name": "Tariro",
                "age": 32, "gender": "woman", "city": "Harare",
                "suburb": "Borrowdale", "country": "Zimbabwe",
                "about": "...", "relationship_intention": "serious",
                "values": ["integrity"], "interests": ["hiking"],
                "photos": [], "professional": {},
            },
            "candidate_profile": {
                "user_id": USER_B_ID, "first_name": "Rudo",
                "age": 35, "gender": "man", "city": "Harare",
                "suburb": "Avondale", "country": "Zimbabwe",
                "about": "...", "relationship_intention": "serious",
                "values": ["integrity"], "interests": ["hiking"],
                "photos": [], "professional": {},
            },
        }

    def test_their_decision_hidden_before_mutual(self):
        from app.routers.introductions import _build_introduction_response
        intro = self._intro_row(
            status="active",
            mutual_at=None,
            decision_a="interested",  # user A has decided
            decision_b="interested",   # user B has decided — but not mutual yet
        )
        # Even if both decided, if mutual_at is None, their_decision is hidden
        response = _build_introduction_response(intro, USER_A_ID)
        assert response["their_decision"] is None

    def test_their_decision_revealed_after_mutual(self):
        from app.routers.introductions import _build_introduction_response
        intro = self._intro_row(
            status="mutual",
            mutual_at="2026-08-14T10:00:00Z",
            decision_a="interested",
            decision_b="interested",
        )
        response = _build_introduction_response(intro, USER_A_ID)
        assert response["their_decision"] == "interested"

    def test_my_decision_always_visible(self):
        from app.routers.introductions import _build_introduction_response
        intro = self._intro_row(
            status="active",
            mutual_at=None,
            decision_a="not_interested",
            decision_b=None,
        )
        response = _build_introduction_response(intro, USER_A_ID)
        assert response["my_decision"] == "not_interested"

    def test_candidate_profile_excludes_sensitive_fields(self):
        from app.routers.introductions import _build_match_profile
        raw_profile = {
            "user_id": USER_B_ID,
            "first_name": "Rudo",
            "email": "rudo@private.com",      # must NOT appear
            "phone": "+263771234567",           # must NOT appear
            "date_of_birth": "1990-01-01",      # must NOT appear
            "age": 36,
            "gender": "man",
            "city": "Harare",
            "suburb": "Avondale",
            "country": "Zimbabwe",
            "about": "Engineer.",
            "relationship_intention": "serious",
            "values": ["integrity"],
            "interests": ["hiking"],
            "photos": [],
            "professional": {
                "profession": "Engineer",
                "employer": "SecretCorp",
                "employer_public": False,          # employer NOT shown
            },
        }
        match_profile = _build_match_profile(raw_profile)
        assert "email" not in match_profile
        assert "phone" not in match_profile
        assert "date_of_birth" not in match_profile
        prof = match_profile.get("professional") or {}
        assert prof.get("employer") is None      # employer_public=False → hidden

    def test_employer_visible_when_employer_public(self):
        from app.routers.introductions import _build_match_profile
        raw_profile = {
            "user_id": USER_B_ID,
            "first_name": "Rudo",
            "age": 36, "gender": "man",
            "city": "Harare", "suburb": "Avondale", "country": "Zimbabwe",
            "about": "", "relationship_intention": "serious",
            "values": [], "interests": [], "photos": [],
            "professional": {
                "profession": "Engineer",
                "employer": "PublicCorp",
                "employer_public": True,            # employer SHOWN
            },
        }
        match_profile = _build_match_profile(raw_profile)
        assert match_profile["professional"]["employer"] == "PublicCorp"

    def test_get_introduction_returns_404_for_non_participant(self):
        """User C should get 404 when trying to access A-B introduction."""
        app.dependency_overrides[get_authenticated_user] = lambda: _user(USER_C_ID, "c@test.com")

        not_found_mock = MagicMock()
        not_found_mock.data = None  # RLS / filter returns nothing for user C
        q = MagicMock()
        q.select.return_value = q
        q.eq.return_value = q
        q.maybe_single.return_value = q
        q.execute.return_value = not_found_mock
        mock_client = MagicMock()
        mock_client.table.return_value = q

        with patch("app.routers.introductions.create_user_scoped_client", return_value=mock_client):
            response = client.get(f"/api/v1/introductions/intro-1")

        assert response.status_code == 404

    def test_decision_rejected_when_not_participant(self):
        """User C cannot submit a decision on A-B introduction."""
        app.dependency_overrides[get_authenticated_user] = lambda: _user(USER_C_ID, "c@test.com")

        not_found_mock = MagicMock()
        not_found_mock.data = None
        q = MagicMock()
        q.select.return_value = q
        q.eq.return_value = q
        q.maybe_single.return_value = q
        q.execute.return_value = not_found_mock
        mock_client = MagicMock()
        mock_client.table.return_value = q

        with patch("app.routers.introductions.create_user_scoped_client", return_value=mock_client):
            response = client.post(
                "/api/v1/introductions/intro-1/decision",
                json={"decision": "interested"},
            )

        assert response.status_code == 404

    def test_duplicate_decision_rejected(self):
        """Cannot submit a second decision for the same introduction."""
        intro_with_existing_decision = {
            "id": "intro-1",
            "user_a_id": USER_A_ID,
            "user_b_id": USER_B_ID,
            "decision_a": "interested",    # already decided by User A
            "decision_b": None,
            "status": "active",
        }
        decision_mock = MagicMock()
        decision_mock.data = intro_with_existing_decision
        q = MagicMock()
        q.select.return_value = q
        q.eq.return_value = q
        q.maybe_single.return_value = q
        q.execute.return_value = decision_mock
        mock_client = MagicMock()
        mock_client.table.return_value = q

        with patch("app.routers.introductions.create_user_scoped_client", return_value=mock_client):
            response = client.post(
                "/api/v1/introductions/intro-1/decision",
                json={"decision": "not_interested"},
            )

        assert response.status_code == 409
        assert response.json()["detail"]["error"]["code"] == "ALREADY_DECIDED"

    def test_decision_on_declined_intro_rejected(self):
        """Cannot submit a decision on a declined introduction."""
        declined_intro = {
            "id": "intro-1",
            "user_a_id": USER_A_ID,
            "user_b_id": USER_B_ID,
            "decision_a": None,
            "decision_b": "not_interested",
            "status": "declined",
        }
        mock_resp = MagicMock()
        mock_resp.data = declined_intro
        q = MagicMock()
        q.select.return_value = q
        q.eq.return_value = q
        q.maybe_single.return_value = q
        q.execute.return_value = mock_resp
        mock_client = MagicMock()
        mock_client.table.return_value = q

        with patch("app.routers.introductions.create_user_scoped_client", return_value=mock_client):
            response = client.post(
                "/api/v1/introductions/intro-1/decision",
                json={"decision": "interested"},
            )

        assert response.status_code == 409


# ---------------------------------------------------------------------------
# No duplicate routes after Phase 2
# ---------------------------------------------------------------------------

def test_no_duplicate_routes_after_phase2():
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
    assert not duplicates, f"Duplicate routes: {duplicates}"
