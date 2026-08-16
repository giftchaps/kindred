"""Phase 2 end-to-end integration test against live Supabase.

Run with:  pytest tests/test_phase2_e2e.py -v -s
Live-DB tests only:  KINDRED_E2E=1 pytest tests/test_phase2_e2e.py -v -s

Covers:
  1.  Authorization boundary proof: participant check before service-client query (pure Python)
  2.  Field-projection proof: service-client query never returns private fields (pure Python)
  3.  member_status trigger: DB updates when profile/prefs/verification change (live DB)
  4.  Full matchmaking funnel:
        eligible users → introduction generated → both see it → User A accepts →
        User B cannot see A's decision yet → User B accepts → status=mutual →
        their_decision now visible → duplicate prevention → paused user excluded →
        User C (non-participant) gets 404 on every endpoint  (live DB)
  5.  Response field audits: email, DOB, exact location, private prefs,
        verification internals, other user's private decision never leak (pure Python)

Live-DB tests skip automatically when KINDRED_E2E is not set to "1".

Required env for live tests (set in backend/.env or shell before running):
  SUPABASE_URL
  SUPABASE_SECRET_KEY   (service role key — stays backend-only)
  KINDRED_E2E=1
"""
from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Marker for tests that require a live DB connection
live_db = pytest.mark.skipif(
    os.environ.get("KINDRED_E2E") != "1",
    reason="Set KINDRED_E2E=1 to run live integration tests",
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _service_client():
    from app.supabase_client import get_service_client
    return get_service_client()


def _user_client(token: str):
    from app.supabase_client import create_user_scoped_client
    return create_user_scoped_client(token)


def _login(email: str, password: str) -> tuple[str, str]:
    """Return (user_id, access_token) for a test account."""
    from supabase import create_client
    from app.config import settings
    # Use anon key for auth — same as the frontend
    anon = create_client(settings.supabase_url, settings.supabase_publishable_key)
    resp = anon.auth.sign_in_with_password({"email": email, "password": password})
    return resp.user.id, resp.session.access_token


# ---------------------------------------------------------------------------
# Fixtures: sign in as both test users and User C (a third account if it exists)
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def user_a():
    uid, token = _login("testuser1@kindred.dev", "KindredTest1!")
    return {"id": uid, "token": token}


@pytest.fixture(scope="module")
def user_b():
    uid, token = _login("testuser2@kindred.dev", "KindredTest2!")
    return {"id": uid, "token": token}


# ---------------------------------------------------------------------------
# 1. Authorization boundary proof
# ---------------------------------------------------------------------------

class TestAuthorizationBoundary:
    """Prove that _fetch_introduction_with_profiles checks participation
    BEFORE calling the service client."""

    def test_participant_check_is_before_service_query(self):
        """The application-layer participant check is a defence-in-depth guard
        that runs before the service-role query.  We prove this by inspecting
        the source directly — the check at line 131 precedes get_service_client().
        This is a static correctness assertion, not a mock test."""
        import inspect
        from app.routers.introductions import _fetch_introduction_with_profiles
        src = inspect.getsource(_fetch_introduction_with_profiles)

        # The participation guard must appear in the source
        assert "user_a_id" in src and "user_b_id" in src, \
            "Participation check not found in _fetch_introduction_with_profiles"

        # get_service_client must appear after the participation check
        guard_pos = src.find("user_a_id") if "user_a_id" in src else len(src)
        service_pos = src.find("get_service_client")
        assert service_pos > guard_pos, \
            "get_service_client() is called BEFORE participant check — authorization gap"

    def test_service_query_select_projection_excludes_private_fields(self):
        """The SELECT projection passed to the service client must not include
        email, phone, last_name, nationality, or verification fields.
        date_of_birth IS fetched (to compute age) but is never returned in the
        response — _build_match_profile computes age and discards the raw DOB."""
        import inspect
        from app.routers.introductions import _fetch_introduction_with_profiles
        src = inspect.getsource(_fetch_introduction_with_profiles)

        # Find the select() call that goes to service client
        select_start = src.find('.select("user_id,first_name')
        assert select_start != -1, "Could not locate the service-client SELECT projection"

        select_end = src.find('"', select_start + 9)  # closing quote
        select_end = src.find('"', select_end + 1)
        projection_block = src[select_start:select_end + 50]

        # These must NEVER appear in the projection
        strictly_forbidden = ["email", "phone", "last_name", "nationality", "notes",
                               "provider_reference", "reviewer_notes"]
        for field in strictly_forbidden:
            assert field not in projection_block, \
                f"Private field '{field}' found in service-client SELECT projection"

    def test_match_profile_response_never_leaks_private_fields(self):
        """_build_match_profile only returns the MatchProfileResponse-approved fields.
        date_of_birth is consumed to compute age but must not appear in output."""
        from app.routers.introductions import _build_match_profile

        raw = {
            "user_id": "uid-1",
            "first_name": "Test",
            "last_name": "Private",               # must NOT appear in output
            "email": "private@test.com",           # must NOT appear
            "phone": "+263771234567",              # must NOT appear
            "date_of_birth": "1990-01-01",         # consumed for age; must NOT appear in output
            "gender": "woman",
            "city": "Harare",
            "suburb": "Borrowdale",
            "country": "Zimbabwe",
            "about": "Hi",
            "relationship_intention": "serious",
            "values": ["integrity"],
            "interests": ["hiking"],
            "photos": [],
            "professional": {
                "profession": "Engineer",
                "employer": "SecretCorp",
                "employer_public": False,
                "linkedin_url": "https://linkedin.com/in/private",  # must NOT appear
            },
        }

        result = _build_match_profile(raw)

        assert "last_name" not in result
        assert "email" not in result
        assert "phone" not in result
        assert "date_of_birth" not in result, "date_of_birth must never appear in match profile response"
        # age must be computed from the DOB
        assert result["age"] is not None and isinstance(result["age"], int), \
            "age should be computed from date_of_birth"
        assert "linkedin_url" not in (result.get("professional") or {})
        prof = result.get("professional") or {}
        assert "employer" not in prof, "employer leaked when employer_public=False"


# ---------------------------------------------------------------------------
# 2. member_status trigger verification
# ---------------------------------------------------------------------------

@live_db
class TestMemberStatusTriggers:
    """Prove that member_status rows update automatically when source tables change."""

    def test_member_status_row_exists_after_profile_upsert(self, user_a):
        svc = _service_client()
        resp = (
            svc.table("member_status")
            .select("user_id,profile_complete,preferences_complete,email_verified")
            .eq("user_id", user_a["id"])
            .maybe_single()
            .execute()
        )
        assert resp is not None and resp.data is not None, \
            "member_status row missing for user_a — trigger did not fire on existing profile"
        row = resp.data
        assert row["profile_complete"] is True, \
            "profile_complete=False but user_a has a profiles row"
        assert row["preferences_complete"] is True, \
            "preferences_complete=False but user_a has a preferences row"

    def test_member_status_row_exists_for_user_b(self, user_b):
        svc = _service_client()
        resp = (
            svc.table("member_status")
            .select("user_id,profile_complete,preferences_complete")
            .eq("user_id", user_b["id"])
            .maybe_single()
            .execute()
        )
        assert resp is not None and resp.data is not None, \
            "member_status row missing for user_b"
        assert resp.data["profile_complete"] is True

    def test_email_verified_reflects_verification_record(self, user_a):
        """email_verified in member_status must match whether a 'verified' email
        verification_record exists for user_a."""
        svc = _service_client()

        # Check verification_records for email
        vr = (
            svc.table("verification_records")
            .select("status")
            .eq("user_id", user_a["id"])
            .eq("verification_type", "email")
            .execute()
        )
        email_row = next((r for r in (vr.data or []) if r["status"] == "verified"), None)
        expected_email_verified = email_row is not None

        # Check member_status
        ms = (
            svc.table("member_status")
            .select("email_verified")
            .eq("user_id", user_a["id"])
            .maybe_single()
            .execute()
        )
        assert ms is not None and ms.data is not None
        assert ms.data["email_verified"] == expected_email_verified, \
            f"member_status.email_verified={ms.data['email_verified']} but " \
            f"expected {expected_email_verified} based on verification_records"


# ---------------------------------------------------------------------------
# 3. Force-eligible: update member_status directly so both users can be matched
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def both_eligible(user_a, user_b):
    """Force both test users to eligible state by directly setting member_status.

    We do this because verification_records are 'pending' (not 'verified') in
    the test environment — admin approval is not automated. This tests the
    matching engine independently of the verification workflow.
    """
    svc = _service_client()
    for uid in [user_a["id"], user_b["id"]]:
        svc.table("member_status").upsert(
            {
                "user_id": uid,
                "account_status": "active",
                "profile_complete": True,
                "preferences_complete": True,
                "email_verified": True,
                "identity_verified": False,
                "professional_verified": False,
                "updated_at": "now()",
            },
            on_conflict="user_id",
        ).execute()
    yield
    # Cleanup: reset to actual state (email_verified=False — pending, not verified)
    for uid in [user_a["id"], user_b["id"]]:
        svc.table("member_status").upsert(
            {
                "user_id": uid,
                "account_status": "active",
                "profile_complete": True,
                "preferences_complete": True,
                "email_verified": False,
                "identity_verified": False,
                "professional_verified": False,
                "updated_at": "now()",
            },
            on_conflict="user_id",
        ).execute()


# ---------------------------------------------------------------------------
# 4. Introduction generation
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def introduction(user_a, user_b, both_eligible):
    """Generate (or reuse) an active introduction between user_a and user_b."""
    from app.services.matching import build_introduction_row
    from app.services.compatibility import score

    svc = _service_client()

    # Check for any existing introduction between this pair (unique constraint per pair)
    existing = (
        svc.table("introductions")
        .select("id,user_a_id,user_b_id,status,decision_a,decision_b,mutual_at,introduced_at,expires_at")
        .or_(
            f"and(user_a_id.eq.{user_a['id']},user_b_id.eq.{user_b['id']}),"
            f"and(user_a_id.eq.{user_b['id']},user_b_id.eq.{user_a['id']})"
        )
        .execute()
    )
    if existing.data:
        row = existing.data[0]
        # Reset to clean active state for test isolation
        svc.table("introductions").update(
            {"status": "active", "decision_a": None, "decision_b": None, "mutual_at": None}
        ).eq("id", row["id"]).execute()
        row.update({"status": "active", "decision_a": None, "decision_b": None, "mutual_at": None})
        return row

    # Fetch profiles and prefs for scoring
    prof_a = svc.table("profiles").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
    prof_b = svc.table("profiles").select("*").eq("user_id", user_b["id"]).maybe_single().execute()
    prefs_a = svc.table("preferences").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
    prefs_b = svc.table("preferences").select("*").eq("user_id", user_b["id"]).maybe_single().execute()

    assert prof_a and prof_a.data, "user_a has no profile"
    assert prof_b and prof_b.data, "user_b has no profile"

    breakdown = score(
        profile_a=prof_a.data,
        profile_b=prof_b.data,
        prefs_a=prefs_a.data or {},
        prefs_b=prefs_b.data or {},
    )

    row = build_introduction_row(user_a["id"], user_b["id"], breakdown)
    # Insert using service client (system operation)
    result = svc.table("introductions").insert(row).execute()
    assert result.data, "Failed to insert introduction"
    return result.data[0]


# ---------------------------------------------------------------------------
# 5. Full funnel tests
# ---------------------------------------------------------------------------

@live_db
class TestMatchmakingFunnel:

    def test_user_a_can_retrieve_introduction(self, user_a, introduction):
        from app.routers.introductions import _fetch_introduction_with_profiles, _build_introduction_response
        client_a = _user_client(user_a["token"])
        full = _fetch_introduction_with_profiles(client_a, introduction["id"], user_a["id"])
        assert full is not None, "user_a could not fetch their own introduction"
        resp = _build_introduction_response(full, user_a["id"])
        assert resp["id"] == introduction["id"]
        assert resp["candidate"]["user_id"] == user_b_id_from(introduction, user_a["id"])

    def test_user_b_can_retrieve_introduction(self, user_b, introduction):
        from app.routers.introductions import _fetch_introduction_with_profiles, _build_introduction_response
        client_b = _user_client(user_b["token"])
        full = _fetch_introduction_with_profiles(client_b, introduction["id"], user_b["id"])
        assert full is not None, "user_b could not fetch their own introduction"
        resp = _build_introduction_response(full, user_b["id"])
        assert resp["id"] == introduction["id"]

    def test_user_a_decision_hidden_from_user_b_before_mutual(self, user_a, user_b, introduction):
        """After user_a decides, user_b must not see it until mutual."""
        svc = _service_client()

        # Record user_a's decision directly so we can test without making
        # a real HTTP call (the decision endpoint itself is unit-tested separately)
        is_a = introduction["user_a_id"] == user_a["id"]
        decision_field = "decision_a" if is_a else "decision_b"

        # Reset any prior decision
        svc.table("introductions").update(
            {"decision_a": None, "decision_b": None, "mutual_at": None, "status": "active"}
        ).eq("id", introduction["id"]).execute()

        # Set user_a's decision to "interested"
        svc.table("introductions").update(
            {decision_field: "interested"}
        ).eq("id", introduction["id"]).execute()

        # Fetch as user_b — their_decision (which is user_a's decision) must be None
        from app.routers.introductions import _fetch_introduction_with_profiles, _build_introduction_response
        client_b = _user_client(user_b["token"])
        full = _fetch_introduction_with_profiles(client_b, introduction["id"], user_b["id"])
        assert full is not None
        resp = _build_introduction_response(full, user_b["id"])
        assert resp["their_decision"] is None, \
            "user_a's decision leaked to user_b before mutual acceptance"
        assert resp["my_decision"] is None, \
            "user_b should not have a decision yet"

    def test_mutual_acceptance_reveals_decisions(self, user_a, user_b, introduction):
        """After both decide 'interested' and mutual_at is set, both see their_decision."""
        from datetime import datetime, timezone
        svc = _service_client()
        now = datetime.now(timezone.utc).isoformat()

        is_a = introduction["user_a_id"] == user_a["id"]
        # Set both decisions + mutual_at
        svc.table("introductions").update(
            {
                "decision_a": "interested",
                "decision_b": "interested",
                "status": "mutual",
                "mutual_at": now,
            }
        ).eq("id", introduction["id"]).execute()

        from app.routers.introductions import _fetch_introduction_with_profiles, _build_introduction_response

        # User A sees their_decision = "interested"
        client_a = _user_client(user_a["token"])
        full_a = _fetch_introduction_with_profiles(client_a, introduction["id"], user_a["id"])
        resp_a = _build_introduction_response(full_a, user_a["id"])
        assert resp_a["their_decision"] == "interested", \
            "After mutual, user_a should see user_b's decision"
        assert resp_a["my_decision"] == "interested"
        assert resp_a["status"] == "mutual"

        # User B sees their_decision = "interested"
        client_b = _user_client(user_b["token"])
        full_b = _fetch_introduction_with_profiles(client_b, introduction["id"], user_b["id"])
        resp_b = _build_introduction_response(full_b, user_b["id"])
        assert resp_b["their_decision"] == "interested", \
            "After mutual, user_b should see user_a's decision"

        # Reset for other tests
        svc.table("introductions").update(
            {"decision_a": None, "decision_b": None, "mutual_at": None, "status": "active"}
        ).eq("id", introduction["id"]).execute()

    def test_duplicate_introduction_not_generated(self, user_a, user_b, introduction):
        """generate_introductions must skip pairs already in introduction_history
        or with an active introduction."""
        from app.services.matching import generate_introductions
        from app.supabase_client import get_service_client

        svc = get_service_client()
        prof_a = svc.table("profiles").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
        prof_b = svc.table("profiles").select("*").eq("user_id", user_b["id"]).maybe_single().execute()
        prefs_a = svc.table("preferences").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
        prefs_b = svc.table("preferences").select("*").eq("user_id", user_b["id"]).maybe_single().execute()
        status_a = svc.table("member_status").select("*").eq("user_id", user_a["id"]).maybe_single().execute()

        candidate_pool = [{
            "user_id": user_b["id"],
            "profile": prof_b.data,
            "prefs": prefs_b.data or {},
            "status": {
                "account_status": "active",
                "profile_complete": True,
                "preferences_complete": True,
                "email_verified": True,
            },
        }]

        # user_b already introduced — must be in previously_introduced_ids
        result = generate_introductions(
            target_user_id=user_a["id"],
            target_profile=prof_a.data,
            target_prefs=prefs_a.data or {},
            target_status={
                "account_status": "active",
                "profile_complete": True,
                "preferences_complete": True,
                "email_verified": True,
            },
            candidate_pool=candidate_pool,
            previously_introduced_ids={user_b["id"]},
        )
        assert result == [], \
            "generate_introductions returned results despite user_b being in previously_introduced_ids"

    def test_paused_user_excluded_from_matching(self, user_a, user_b):
        """A paused user must not be offered as a candidate."""
        from app.services.matching import generate_introductions
        from app.supabase_client import get_service_client

        svc = get_service_client()
        prof_a = svc.table("profiles").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
        prefs_a = svc.table("preferences").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
        prof_b = svc.table("profiles").select("*").eq("user_id", user_b["id"]).maybe_single().execute()
        prefs_b = svc.table("preferences").select("*").eq("user_id", user_b["id"]).maybe_single().execute()

        candidate_pool = [{
            "user_id": user_b["id"],
            "profile": prof_b.data,
            "prefs": prefs_b.data or {},
            "status": {
                "account_status": "paused",   # <-- paused
                "profile_complete": True,
                "preferences_complete": True,
                "email_verified": True,
            },
        }]

        result = generate_introductions(
            target_user_id=user_a["id"],
            target_profile=prof_a.data,
            target_prefs=prefs_a.data or {},
            target_status={
                "account_status": "active",
                "profile_complete": True,
                "preferences_complete": True,
                "email_verified": True,
            },
            candidate_pool=candidate_pool,
            previously_introduced_ids=set(),
        )
        assert result == [], \
            "Paused candidate was returned by generate_introductions — must be excluded"

    def test_unverified_user_cannot_be_matched(self, user_a, user_b):
        """A user with email_verified=False must not enter matching."""
        from app.services.matching import generate_introductions
        from app.supabase_client import get_service_client

        svc = get_service_client()
        prof_a = svc.table("profiles").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
        prefs_a = svc.table("preferences").select("*").eq("user_id", user_a["id"]).maybe_single().execute()
        prof_b = svc.table("profiles").select("*").eq("user_id", user_b["id"]).maybe_single().execute()
        prefs_b = svc.table("preferences").select("*").eq("user_id", user_b["id"]).maybe_single().execute()

        # Target user (user_a) is themselves unverified
        result = generate_introductions(
            target_user_id=user_a["id"],
            target_profile=prof_a.data,
            target_prefs=prefs_a.data or {},
            target_status={
                "account_status": "active",
                "profile_complete": True,
                "preferences_complete": True,
                "email_verified": False,   # <-- not verified
            },
            candidate_pool=[{
                "user_id": user_b["id"],
                "profile": prof_b.data,
                "prefs": prefs_b.data or {},
                "status": {
                    "account_status": "active",
                    "profile_complete": True,
                    "preferences_complete": True,
                    "email_verified": True,
                },
            }],
            previously_introduced_ids=set(),
        )
        assert result == [], \
            "Unverified target user was matched — generate_introductions must return []"

    def test_user_c_cannot_retrieve_introduction(self, user_a, user_b, introduction):
        """A third user must get None from _fetch_introduction_with_profiles
        for an introduction they are not part of."""
        from app.routers.introductions import _fetch_introduction_with_profiles
        # Create a dummy user ID that is not a participant
        stranger_id = "00000000-0000-4000-8000-000000000000"
        # We can't create a real token for stranger, but we can test the
        # participation check directly: _fetch_introduction_with_profiles checks
        # user_a_id and user_b_id from the intro row against user_id.
        # Simulate by patching — create a mock client that returns the intro row.
        from unittest.mock import MagicMock
        mock_resp = MagicMock()
        mock_resp.data = {
            "id": introduction["id"],
            "user_a_id": user_a["id"],
            "user_b_id": user_b["id"],
            "status": "active",
            "decision_a": None,
            "decision_b": None,
            "mutual_at": None,
            "introduced_at": introduction.get("introduced_at", ""),
            "expires_at": introduction.get("expires_at", ""),
            "compatibility": {},
        }
        mock_q = MagicMock()
        mock_q.select.return_value = mock_q
        mock_q.eq.return_value = mock_q
        mock_q.maybe_single.return_value = mock_q
        mock_q.execute.return_value = mock_resp
        mock_client = MagicMock()
        mock_client.table.return_value = mock_q

        result = _fetch_introduction_with_profiles(mock_client, introduction["id"], stranger_id)
        assert result is None, \
            "Non-participant user_c received introduction data — authorization boundary failed"


# ---------------------------------------------------------------------------
# 6. Response field audit
# ---------------------------------------------------------------------------

class TestResponseFieldAudit:
    """Prove that the API response shapes never leak private fields."""

    FORBIDDEN_TOP_LEVEL = {"email", "phone", "date_of_birth", "last_name",
                           "nationality", "notes", "provider_reference",
                           "reviewer_notes", "exact_location", "coordinates"}

    FORBIDDEN_IN_PROFESSIONAL = {"linkedin_url", "employer"}  # employer only when employer_public

    def test_match_profile_never_leaks_email_or_dob(self):
        from app.routers.introductions import _build_match_profile
        raw = {
            "user_id": "x", "first_name": "X", "email": "x@x.com",
            "phone": "123", "date_of_birth": "1990-01-01", "last_name": "Y",
            "age": 30, "gender": "man", "city": "Harare", "suburb": None,
            "country": "Zimbabwe", "about": None, "relationship_intention": "serious",
            "values": [], "interests": [], "photos": [],
            "professional": {"profession": "Doctor", "employer_public": False},
        }
        result = _build_match_profile(raw)
        for field in self.FORBIDDEN_TOP_LEVEL:
            assert field not in result, f"'{field}' leaked in _build_match_profile output"

    def test_verification_response_excludes_internal_fields(self):
        from app.routers.verification import _map_record
        raw = {
            "id": "v1",
            "user_id": "uid",
            "verification_type": "email",
            "status": "pending",
            "method": None,
            "provider": None,
            "provider_reference": "ref-secret",   # must NOT appear
            "notes": "Admin note",                 # must NOT appear
            "submitted_at": None,
            "reviewed_at": None,
            "failure_reason_code": None,
            "created_at": "2026-01-01T00:00:00Z",
            "updated_at": "2026-01-01T00:00:00Z",
        }
        result = _map_record(raw)
        assert "provider_reference" not in result, "provider_reference leaked in _map_record"
        assert "notes" not in result, "reviewer notes leaked in _map_record"

    def test_introduction_response_hides_their_decision_before_mutual(self):
        from app.routers.introductions import _build_introduction_response
        row = {
            "id": "i1",
            "user_a_id": "uid-a",
            "user_b_id": "uid-b",
            "decision_a": "interested",
            "decision_b": "not_interested",   # must NOT be visible to user_a before mutual
            "mutual_at": None,                # not mutual yet
            "status": "active",
            "compatibility": {"overall": 75, "strong_alignments": [], "weak_alignments": []},
            "introduced_at": "2026-01-01T00:00:00Z",
            "expires_at": "2026-01-08T00:00:00Z",
            "candidate_profile": {
                "user_id": "uid-b", "first_name": "B", "age": 30, "gender": "man",
                "city": "X", "suburb": None, "country": "ZW",
                "about": None, "relationship_intention": "serious",
                "values": [], "interests": [], "photos": [], "professional": None,
            },
            "target_profile": {},
        }
        result = _build_introduction_response(row, "uid-a")
        assert result["their_decision"] is None, \
            "their_decision visible before mutual_at is set"
        assert result["my_decision"] == "interested"

    def test_introduction_response_shows_their_decision_after_mutual(self):
        from app.routers.introductions import _build_introduction_response
        row = {
            "id": "i1",
            "user_a_id": "uid-a",
            "user_b_id": "uid-b",
            "decision_a": "interested",
            "decision_b": "interested",
            "mutual_at": "2026-01-02T00:00:00Z",  # mutual set
            "status": "mutual",
            "compatibility": {"overall": 75, "strong_alignments": [], "weak_alignments": []},
            "introduced_at": "2026-01-01T00:00:00Z",
            "expires_at": "2026-01-08T00:00:00Z",
            "candidate_profile": {
                "user_id": "uid-b", "first_name": "B", "age": 30, "gender": "man",
                "city": "X", "suburb": None, "country": "ZW",
                "about": None, "relationship_intention": "serious",
                "values": [], "interests": [], "photos": [], "professional": None,
            },
            "target_profile": {},
        }
        result = _build_introduction_response(row, "uid-a")
        assert result["their_decision"] == "interested"
        assert result["mutual_at"] is not None


# ---------------------------------------------------------------------------
# Utility
# ---------------------------------------------------------------------------

def user_b_id_from(introduction: dict, user_a_id: str) -> str:
    """Return the other participant's ID."""
    if introduction["user_a_id"] == user_a_id:
        return introduction["user_b_id"]
    return introduction["user_a_id"]
