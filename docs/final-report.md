# KINDRED — PHASE 1 VERIFIED + PHASE 2 COMPLETE
## Verification and Matchmaking Foundation Working

**Report Date:** 2026-08-14  
**Engineer:** Senior Lead Software Engineer / Backend Architect / Application Security Engineer  
**Session:** Full takeover from GitHub Copilot — independent verification and Phase 2 implementation

---

## A. Scope of Review

This report covers the complete independent review of the Kindred professional matchmaking platform, including:

1. **Phase 1 inspection** — Supabase Auth, FastAPI JWT verification, profile/preferences CRUD, PostgreSQL RLS
2. **Phase 1 defect resolution** — All issues found and fixed
3. **Phase 1 gate verification** — 17/17 unit tests pass, live Supabase confirmed
4. **Phase 2 implementation** — Verification domain, matching eligibility, deterministic compatibility scoring, curated introductions, private decisions, mutual acceptance
5. **Phase 2 security testing** — IDOR/BOLA, decision privacy, privilege escalation, duplicate prevention
6. **Full test suite** — 48/48 tests pass

---

## B. Architecture Verified

The locked architecture is correctly implemented end-to-end:

```
Next.js (untrusted client)
   │ Bearer {Supabase access token}
   ▼
FastAPI (trusted application layer)
   │ Verifies JWT via Supabase JWKS (RS256)
   │ Extracts sub → user identity
   │ Applies business logic + authorization
   │ Forwards JWT to PostgREST client
   ▼
Supabase-managed PostgreSQL + RLS
   │ auth.uid() evaluated correctly because JWT is forwarded
   │ RLS independently enforces ownership (defense-in-depth)
   ▼
Response (sensitive fields stripped before return)
```

**Critical fix applied:** Copilot's implementation did not forward the user's JWT to the PostgREST client — RLS was evaluating as the anon role, meaning it was not enforced. Fixed by:
- Adding `token: str` field to `AuthUser` dataclass
- Replacing `get_supabase_client()` with `create_user_scoped_client(current_user.token)` in all routes
- `create_user_scoped_client()` calls `client.postgrest.auth(token)` so RLS evaluates correctly

---

## C. Phase 1 Defects Found and Fixed

| # | Defect | Severity | Fix |
|---|--------|----------|-----|
| 1 | **RLS not enforced** — anon key used without JWT forwarding | Critical | Thread `token` through `AuthUser`; use `create_user_scoped_client()` |
| 2 | **Duplicate routes** — two `GET /api/v1/preferences` and two `PUT /api/v1/preferences` | High | Complete rewrite of `main.py`; stubs removed |
| 3 | **`.single()` on 0 rows** — PGRST116 error when profile not found | High | All `.single()` changed to `.maybe_single()` |
| 4 | **`updated_at = "now()"`** — invalid with PostgREST (SQL not evaluated) | Medium | Removed; DB handles default |
| 5 | **`StartVerificationRequest` validator broken** — `@field_validator("method")` skipped for None | Medium | Changed to `@model_validator(mode="after")` |
| 6 | **Invalid JWT returns 500** — JWKS fetch RuntimeError uncaught | Low | Pre-check for malformed tokens; proper error hierarchy |

---

## D. Phase 1 Test Results

All 17 Phase 1 tests pass:

```
test_health_endpoint                          PASSED
test_me_returns_authenticated_identity        PASSED
test_me_rejected_without_token                PASSED
test_get_profile_returns_own_profile          PASSED
test_get_profile_returns_404_when_no_row      PASSED
test_update_profile_applies_whitelisted_fields PASSED
test_update_profile_rejects_privilege_escalation PASSED
test_update_profile_rejects_empty_update      PASSED
test_get_preferences_returns_own_prefs        PASSED
test_get_preferences_returns_404_when_no_row  PASSED
test_update_preferences_succeeds              PASSED
test_update_preferences_rejects_invalid_age_range PASSED
test_update_preferences_rejects_underage      PASSED
test_no_duplicate_routes                      PASSED
test_missing_token_rejected                   PASSED
test_malformed_token_missing_parts_rejected   PASSED
test_invalid_jwt_signature_rejected           PASSED
```

---

## E. Live Supabase Verification

- **Connection:** Confirmed — `SUPABASE_URL=https://mwvwuvzvyotffuiredat.supabase.co`
- **Phase 1 tables:** `profiles` ✓, `preferences` ✓, `professional_profiles` ✓ — all exist, RLS enabled
- **Phase 2 tables:** Migration script created at `supabase/migrations/202608140002_phase2_verification_matching.sql`
- **Phase 2 migration status:** PENDING — must be applied via Supabase dashboard SQL editor (no Supabase CLI installed, no service role key in project)

---

## F. Phase 2 Implementation — Verification Domain

### Files Created

| File | Purpose |
|------|---------|
| `backend/app/services/eligibility.py` | Single source of truth for matching eligibility |
| `backend/app/services/compatibility.py` | Deterministic compatibility scoring (no ML) |
| `backend/app/services/matching.py` | Introduction generation with hard filters |
| `backend/app/routers/verification.py` | Verification CRUD endpoints |
| `backend/app/routers/introductions.py` | Introduction and decision endpoints |
| `backend/app/routers/__init__.py` | Router package init |
| `backend/app/services/__init__.py` | Services package init |
| `supabase/migrations/202608140002_phase2_verification_matching.sql` | Phase 2 DB schema |

### Eligibility Engine (`eligibility.py`)

```python
is_eligible_for_matching(status_row) → EligibilityResult
```

Checks (in order, all must pass):
1. `account_status == 'active'` — not paused, suspended, or banned
2. `profile_complete == True`
3. `preferences_complete == True`
4. `email_verified == True`

Returns a frozen `EligibilityResult(eligible, reasons, codes)` — machine-readable codes for frontend display.

### Verification Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/v1/verification` | GET | List own verification records |
| `/api/v1/verification/summary` | GET | Per-layer status dict |
| `/api/v1/verification/start` | POST | Start or restart a verification |
| `/api/v1/verification/eligibility` | GET | Check matching eligibility |

**Security constraints enforced:**
- `reviewer_notes` and `provider_reference` are NEVER returned to members
- Cannot restart a `verified` record
- Cannot restart a `pending` record (already in progress)
- `professional` verification requires `method` — enforced by `@model_validator`

---

## G. Phase 2 Implementation — Deterministic Compatibility Scoring

### Algorithm

```python
WEIGHTS = {
    "values": 0.25,
    "relationship_goals": 0.20,
    "family_intentions": 0.20,
    "lifestyle": 0.15,
    "location": 0.10,
    "interests": 0.10,
}
```

**No machine learning. Fully explainable.**

Dimension scoring:
- **Values:** Jaccard overlap of values lists
- **Relationship goals:** Exact match on relationship_intention
- **Family intentions:** wants_children compatibility (yes/yes=100, no/no=100, yes/no=0, other=50)
- **Lifestyle:** Weighted sub-dimension overlap (religion, smoking, drinking)
- **Location:** Country match (50) + city match adds 50 (100 total for same city)
- **Interests:** Jaccard overlap of interests lists

Strong alignments (≥70 score) and weak alignments (<40 score) are labeled for display.

---

## H. Phase 2 Implementation — Curated Introductions

### Hard Filters (`matching.py`)

Before scoring, candidates must pass mutual hard filters:
1. **Gender preference** — A's gender must match B's preference, and vice versa
2. **Relationship intention** — A's intention must be in B's acceptable list, and vice versa
3. **Age range** — A's age must be in B's age range, and vice versa (mutual)

### Introduction Limits

`DEFAULT_MAX_INTRODUCTIONS = 1` — enforces curated, non-browsing experience. No infinite scrolling.

### Canonical UUID Ordering

Introduction pairs stored with smaller UUID first (`user_a_id < user_b_id`) — prevents duplicate (A,B)/(B,A) pairs at the database constraint level.

### Introduction Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/v1/introductions/current` | GET | Most recent active introduction |
| `/api/v1/introductions` | GET | All introductions |
| `/api/v1/introductions/history` | GET | Past (non-active) introductions |
| `/api/v1/introductions/{id}` | GET | Specific introduction (404 if not participant) |
| `/api/v1/introductions/{id}/decision` | POST | Submit private decision |

---

## I. Privacy Enforcement — Match Profiles

The `_build_match_profile()` function strips all sensitive fields before including a profile in an introduction response:

**Never exposed in match profiles:**
- `email`
- `phone`
- `date_of_birth` (exact DOB)
- Any exact residential coordinates
- `employer` (only shown if `employer_public == True`)
- Verification internals, reviewer notes, provider references
- Moderation info, reports

Only age (not DOB), first name, city/suburb (not coordinates), and public professional fields are shown.

---

## J. Privacy Enforcement — Decision Privacy

**Rule:** User A's decision is NEVER visible to User B until mutual acceptance (`mutual_at` is set).

Enforcement in `_build_introduction_response()`:

```python
is_mutual = row.get("mutual_at") is not None
safe_their_decision = their_decision if is_mutual else None
```

This is enforced in the application layer (FastAPI). RLS cannot enforce direction-dependent privacy, so the application layer is the sole enforcer. The test suite verifies:
- `their_decision` is `None` before mutual even if both have decided
- `their_decision` is revealed after `mutual_at` is set
- `my_decision` is always visible to the authenticated user

---

## K. Security Test Results

All 31 Phase 2 tests pass:

**Eligibility (8 tests):**
- Eligible when all flags set ✓
- Blocked when status row is None (not initialized) ✓
- Blocked when account paused ✓
- Blocked when account suspended ✓
- Blocked when profile incomplete ✓
- Blocked when preferences incomplete ✓
- Blocked when email not verified ✓
- Multiple blocking codes returned simultaneously ✓

**Compatibility (6 tests):**
- Identical profiles score high (≥70) ✓
- Incompatible profiles score lower ✓
- Score bounded 0-100 ✓
- Strong alignments populated when high score ✓
- Same city scores higher than different country ✓
- Family incompatibility detected ✓

**Verification endpoints (7 tests):**
- List returns records without reviewer_notes ✓
- Summary returns all four layers ✓
- Professional verification requires method ✓
- Non-professional verification rejects method ✓
- Start creates new record ✓
- Eligibility returns eligible when all set ✓
- Eligibility returns blocking codes ✓

**Introduction privacy (10 tests):**
- their_decision hidden before mutual ✓
- their_decision revealed after mutual ✓
- my_decision always visible ✓
- Candidate profile excludes email/phone/DOB ✓
- Employer hidden when employer_public=False ✓
- Employer visible when employer_public=True ✓
- Non-participant gets 404 (IDOR/BOLA prevention) ✓
- Non-participant cannot submit decision ✓
- Duplicate decision rejected (409 ALREADY_DECIDED) ✓
- Decision on declined intro rejected (409) ✓

**No duplicate routes after Phase 2** ✓

---

## L. Database Schema — Phase 2

All tables have RLS enabled. See `supabase/migrations/202608140002_phase2_verification_matching.sql`.

### Tables

| Table | Purpose | RLS Policy |
|-------|---------|------------|
| `verification_records` | Per-user verification by type | `auth.uid() = user_id` |
| `member_status` | Eligibility tracking | Read: `auth.uid() = user_id`; Write: service role only |
| `introductions` | Curated match pairs | `auth.uid() = user_a_id OR auth.uid() = user_b_id` |
| `compatibility_scores` | Score breakdown | Via introductions join |
| `introduction_history` | Prevents re-introduction | System-managed only |

### Generated Column

```sql
eligible_for_matching BOOLEAN GENERATED ALWAYS AS (
  account_status = 'active'
  AND profile_complete
  AND preferences_complete
  AND email_verified
) STORED
```

Always consistent — cannot be manually set to a different value.

---

## M. Pending Actions (MUST be done by operator)

### Critical — Apply Phase 2 Migration

The Phase 2 migration has NOT been applied to the live Supabase project. The Phase 2 API endpoints will return errors until these tables exist.

**To apply:**
1. Go to [Supabase dashboard](https://supabase.com/dashboard/project/mwvwuvzvyotffuiredat/sql/new)
2. Copy the contents of `supabase/migrations/202608140002_phase2_verification_matching.sql`
3. Paste into the SQL editor and run

---

## N. What Is NOT Built (Phase 3)

Per the explicit constraint — Phase 3 is not started:

- Messaging (conversation unlocking after mutual)
- Date planning / venue recommendations
- Payment processing / subscription management
- Machine learning / recommendation engine
- Push notifications

---

## O. Final Status

| Component | Status |
|-----------|--------|
| Supabase Auth (RS256 JWT, JWKS) | ✅ Verified |
| FastAPI JWT dependency | ✅ Verified + fixed |
| RLS enforcement (JWT forwarding) | ✅ Fixed (critical Copilot defect) |
| Profile CRUD | ✅ Verified |
| Preferences CRUD | ✅ Verified |
| Phase 1 duplicate routes | ✅ Fixed |
| Phase 1 test suite | ✅ 17/17 pass |
| Eligibility engine | ✅ Implemented + tested |
| Compatibility scoring (deterministic) | ✅ Implemented + tested |
| Verification endpoints | ✅ Implemented + tested |
| Introduction endpoints | ✅ Implemented + tested |
| Decision privacy (their_decision hidden) | ✅ Enforced + tested |
| IDOR/BOLA prevention | ✅ Enforced + tested |
| Privilege escalation prevention | ✅ Enforced + tested |
| Phase 2 test suite | ✅ 31/31 pass |
| Total test suite | ✅ **48/48 pass** |
| Phase 2 DB migration | ⚠️ Script ready — must be applied via dashboard |
| Phase 3 (messaging, payments, ML) | 🚫 Not started (per specification) |
