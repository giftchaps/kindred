# Frontend ↔ Backend Integration Contract

This document maps every frontend feature to its service abstraction, the REST endpoint it expects, the request/response shape, and the auth requirement. 

**Phase 1 Implementation:**
- **Authentication**: Supabase Auth (not FastAPI endpoints)
- **Data APIs**: FastAPI at `{NEXT_PUBLIC_API_BASE_URL}/api/v1`

---

## Auth requirements legend
- **Public** — no token required
- **Supabase Auth** — Handled by Supabase, not FastAPI
- **Bearer** — `Authorization: Bearer <jwt>` header required (injected by `apiFetch`)
- **Bearer + RLS** — Bearer token + database RLS enforces user ownership

---

## 1. Authentication (Supabase Auth — Not FastAPI)

Authentication is handled entirely by Supabase Auth, not FastAPI endpoints.

**Implementation:**
- Frontend uses `@supabase/ssr` and `@supabase/supabase-js`
- Auth flows: `lib/supabase/auth.ts`
- No FastAPI endpoints for auth
- Session automatically managed by Supabase SDK

**Operations:**
| Operation | Client Method | Details |
|-----------|--------------|---------|
| Register | `supabase.auth.signUp({ email, password })` | Creates user in Supabase Auth |
| Login | `supabase.auth.signInWithPassword({ email, password })` | Returns session + JWT |
| Logout | `supabase.auth.signOut()` | Clears session |
| Get Session | `supabase.auth.getSession()` | Returns current session or null |
| Forgot Password | `supabase.auth.resetPasswordForEmail(email)` | Sends password reset email |
| Verify Email OTP | `supabase.auth.verifyOtp(...)` | Verifies email confirmation code |
| Verify Phone OTP | `supabase.auth.verifyOtp(...)` | Verifies SMS confirmation code |

**JWT Details:**
- **Header**: `Authorization: Bearer <access_token>`
- **Token Type**: RS256 (RSA signed)
- **Payload Contains**:
  - `sub` — User UUID (from `auth.users.id`)
  - `email` — User email
  - `aud` — Audience (authenticated)
  - `iss` — Issuer (Supabase project)
  - `exp` — Expiration timestamp

**FastAPI JWT Verification:**
- Fetches Supabase JWKS from `{SUPABASE_URL}/auth/v1/.well-known/jwks.json`
- Verifies RSA signature using public key
- Validates expiration, issuer, claims
- Extracts user UUID from `sub` claim
- Rejects forged, expired, or invalid tokens

---

## 2. Current User (`/api/v1/me`)

| Method | Endpoint | Auth | Response |
|--------|----------|------|----------|
| GET | `/api/v1/me` | Bearer | `{ id, email, role }` |

**Details:**
- Returns authenticated user's basic information
- Identity derived from JWT `sub` claim (cannot be overridden by client)
- No request parameters (uses authenticated user only)
- Role is "authenticated" for ordinary users, "admin" for admins

**Example Response:**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "user@example.com",
  "role": "authenticated"
}
```

---

## 3. Profile (`/api/v1/profile`)

| Method | Endpoint | Auth | Request | Response |
|--------|----------|------|---------|----------|
| GET | `/api/v1/profile` | Bearer + RLS | — | `Profile` |
| PUT | `/api/v1/profile` | Bearer + RLS | `ProfileUpdate` | `Profile` |

**Details:**
- Only the authenticated user's profile can be accessed/modified
- RLS enforces ownership at database level
- User cannot modify privileged fields (is_admin, verification_status, etc.)
- Returns 404 if profile doesn't exist

**`Profile` Response Schema:**
```ts
{
  id: string                  // UUID
  user_id: string            // UUID (authenticated user)
  first_name: string
  last_name: string
  date_of_birth: string      // YYYY-MM-DD
  gender: "woman" | "man" | "non_binary"
  nationality: string
  country: string
  city: string
  suburb: string
  languages: string[]
  about: string
  relationship_intention: "serious" | "marriage" | "open_to_marriage" | "companionship" | "undecided"
  family: {
    has_children?: boolean
    wants_children?: "yes" | "no" | "open" | "undecided"
  }
  lifestyle: {
    religion?: string
    smoking?: "never" | "occasionally" | "often"
    drinking?: "never" | "occasionally" | "often"
  }
  values: string[]
  interests: string[]
  personality: object        // Arbitrary personality traits
  photos: string[]           // Photo URLs
  professional: {
    profession?: string
    industry?: string
    education?: string
    career_level?: string
    employer?: string
    employer_public?: boolean
  }
  completeness: number       // 0-100 percentage
}
```

**`ProfileUpdate` Request Schema:**
```ts
{
  first_name?: string
  last_name?: string
  date_of_birth?: string
  gender?: string
  nationality?: string
  country?: string
  city?: string
  suburb?: string
  languages?: string[]
  about?: string
  relationship_intention?: string
  family?: object
  lifestyle?: object
  values?: string[]
  interests?: string[]
  personality?: object
  photos?: string[]
  professional?: {
    profession?: string
    industry?: string
    education?: string
    career_level?: string
    employer?: string
    employer_public?: boolean
  }
  completeness?: number
}
```

**Security:**
- Cannot set `is_admin`, `verification_status`, `trust_score`, or other privileged fields
- Pydantic schema explicitly lists allowed fields
- Database schema doesn't include privileged columns
- RLS ensures user can only update their own profile

**Persistence:**
- Stored in Supabase PostgreSQL `profiles` table
- Survives logout, browser refresh, application restart
- Auditable via `created_at` and `updated_at` timestamps

---

## 4. Professional Profile

Professional profile information is embedded in the main `Profile` under the `professional` field.

A separate `professional_profiles` table exists for future use but is not currently exposed via API.

---

## 5. Preferences (`/api/v1/preferences`)

| Method | Endpoint | Auth | Request | Response |
|--------|----------|------|---------|----------|
| GET | `/api/v1/preferences` | Bearer + RLS | — | `Preferences` |
| PUT | `/api/v1/preferences` | Bearer + RLS | `PreferencesUpdate` | `Preferences` |

**Details:**
- Only authenticated user's preferences can be accessed/modified
- RLS enforces ownership
- User cannot modify privileged fields
- Returns 404 if preferences don't exist

**`Preferences` Response Schema:**
```ts
{
  id: string
  user_id: string           // Authenticated user UUID
  age_range: [number, number]              // [min, max]
  gender_preference: string[]              // "woman", "man", "non_binary"
  relationship_intention: string[]         // Must match Profile values
  max_distance_km: number
  geographic_mode: "local" | "countrywide" | "diaspora" | "relocation"
  nationality?: object                      // Preferences
  religion?: object
  education?: object
  profession?: object
  lifestyle?: object
  family_plans?: object
  children?: object
  smoking?: object
  drinking?: object
  values?: object
}
```

**`PreferencesUpdate` Request Schema:**
```ts
{
  age_range?: [number, number]
  gender_preference?: string[]
  relationship_intention?: string[]
  max_distance_km?: number
  geographic_mode?: string
  nationality?: object
  religion?: object
  education?: object
  profession?: object
  lifestyle?: object
  family_plans?: object
  children?: object
  smoking?: object
  drinking?: object
  values?: object
}
```

**Security:**
- Cannot set privileged fields
- RLS: user can only see/modify own preferences
- Database constraints: unique(user_id) ensures one preference set per user

---

## 6. Verification (Future Phase)

Not implemented in Phase 1. Verification flows (email, phone, identity, profession) are defined but not yet wired to backend.

**Planned Endpoints:**
- `GET /api/v1/verification` — Current verification state
- `POST /api/v1/verification/start` — Start verification process
- (Will use Supabase service-role key for verification provider integration)

---

## 7. Matching (Future Phase)

Not implemented in Phase 1.

---

## CORS Configuration

FastAPI allows requests from:
- **Development**: `http://localhost:3000`
- **Production**: Configured via `FRONTEND_URL` environment variable

No requests from other origins are accepted.

---

## Error Response Format

All errors follow this format:

```json
{
  "detail": {
    "error": {
      "code": "ERROR_CODE",
      "message": "Human-readable message"
    }
  }
}
```

**Common Codes:**
- `AUTH_REQUIRED` — No JWT provided (401)
- `INVALID_TOKEN` — Token failed verification (401)
- `NOT_FOUND` — Resource not found (404)
- `INVALID_PAYLOAD` — Request validation failed (400)
- `DATABASE_ERROR` — Database operation failed (500)

---

## Testing Integration

**Manual**: Follow [PHASE1_MANUAL_TEST_GUIDE.md](./PHASE1_MANUAL_TEST_GUIDE.md)

**Automated**: `pytest backend/tests/test_real_supabase.py -v`

---

## Summary: Phase 1 Data Flow

```
Frontend (React/Next.js)
    ↓
Supabase Auth (signup, login, logout)
    ↓ [returns JWT]
Frontend stores JWT in secure cookie
    ↓
User navigates to /app/profile
    ↓
Component calls apiFetch("/api/v1/profile")
    ↓
apiFetch injects JWT in Authorization header
    ↓
FastAPI receives request
    ↓
FastAPI verifies JWT signature via JWKS
    ↓
FastAPI extracts user UUID from JWT 'sub'
    ↓
FastAPI queries Supabase: SELECT * FROM profiles WHERE user_id = <UUID>
    ↓
Supabase RLS checks: auth.uid() = user_id ✓
    ↓
Profile returned to frontend
    ↓
User updates profile and POSTs back
    ↓
FastAPI validates ProfileUpdate schema
    ↓
FastAPI updates: UPDATE profiles SET ... WHERE user_id = <UUID>
    ↓
Supabase RLS checks: auth.uid() = user_id ✓
    ↓
Changes persisted
    ↓
Frontend shows updated profile
    ↓
Browser refresh
    ↓
Session persisted in Supabase cookie
    ↓
Profile still available (from database)
```

---

## Authorization Matrix

See [docs/security/authorization-matrix.md](./security/authorization-matrix.md) for detailed permission matrix by user role and data type.

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| GET | `/matches/current` | Bearer | — | `Match \| null` |
| GET | `/matches` | Bearer | — | `Match[]` |
| GET | `/matches/:id` | Bearer | — | `Match` |
| POST | `/matches/:id/decision` | Bearer | `{ decision: "interested" \| "not_interested" }` | `Match` |
| GET | `/matches/history` | Bearer | — | `Match[]` |

**Privacy rule:** the `theirDecision` field must only be populated by the backend when both users have decided (mutual match). Backend must never expose one party's decision before mutual acceptance.

**`Match` shape (abridged):**
```ts
{
  id: string
  candidate: MatchCandidate   // public-safe profile subset
  compatibilityScore: CompatibilityScore
  myDecision?: "interested" | "not_interested"
  theirDecision?: "interested" | "not_interested"  // only after mutual
  status: "new" | "awaiting_them" | "mutual" | "declined" | "expired"
  introducedAt: string
  decidedAt?: string
  mutualAt?: string
}
```

---

## 6. Messaging  (`services/messages`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| GET | `/conversations` | Bearer | — | `Conversation[]` |
| GET | `/conversations/:id/messages` | Bearer | — | `Message[]` |
| POST | `/conversations/:id/messages` | Bearer | `{ body, imageUrl? }` | `Message` |

Messaging is only available after a mutual match. The conversation is created automatically by the backend when a match becomes mutual.

---

## 7. Date Planning  (`services/dates`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| POST | `/date-plans` | Bearer | `{ matchId }` | `DatePlan` |
| GET | `/date-plans/:id` | Bearer | — | `DatePlan` |
| PUT | `/date-plans/:id` | Bearer | `{ status?, venueId?, scheduledFor? }` | `DatePlan` |
| POST | `/date-plans/:id/preferences` | Bearer | `DatePreference` | `DatePlan` |
| GET | `/date-plans/:id/recommendations` | Bearer | — | `VenueRecommendation[]` |

**`DatePlan` status flow:** `collecting` → `proposed` → `awaiting_confirmation` → `confirmed` → `completed` / `cancelled`

**Privacy rule:** `generalLocation` (suburb name only) is exposed instead of exact venue address until both parties confirm. Exact address shown only post-confirmation.

---

## 8. Feedback  (`services/feedback`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| POST | `/feedback` | Bearer | `Feedback` | 204 |

`Feedback` includes: `matchId`, `metInPerson: boolean`, `rating: 1-5`, `wouldRecommend: boolean`, `notes?: string`.

---

## 9. Safety  (`services/safety`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| POST | `/reports` | Bearer | `Report` | 204 |
| POST | `/blocks` | Bearer | `{ targetUserId }` | 204 |
| DELETE | `/blocks/:targetUserId` | Bearer | — | 204 |
| GET | `/blocks` | Bearer | — | `{ id, firstName }[]` |

`Report.reason` values: `harassment`, `fake_identity`, `inappropriate_content`, `dishonesty`, `scam`, `safety_concern`, `other`.

---

## 10. Billing  (`services/billing`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| GET | `/subscription/plans` | Public | — | `Plan[]` |
| GET | `/subscription` | Bearer | — | `Subscription` |
| POST | `/subscription/checkout` | Bearer | `{ planId }` | `{ url: string, sessionId: string }` |

Checkout returns a Stripe redirect URL. After Stripe redirect, a webhook updates the subscription status — the frontend polls `/subscription` on the membership page.

---

## 11. Notifications  (`services/notifications`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| GET | `/notifications` | Bearer | — | `AppNotification[]` |
| GET | `/notifications/preferences` | Bearer | — | `NotificationPreferences` |
| PUT | `/notifications/preferences` | Bearer | `NotificationPreferences` | `NotificationPreferences` |
| POST | `/notifications/:id/read` | Bearer | — | 204 |

---

## 12. Admin  (`services/admin`) — all Admin auth

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| GET | `/admin/metrics` | Admin | — | `AdminMetric[]` |
| GET | `/admin/analytics` | Admin | — | `AdminAnalyticsData` |
| GET | `/admin/users` | Admin | — | `AdminUserRow[]` |
| GET | `/admin/verifications` | Admin | — | `AdminVerificationRow[]` |
| POST | `/admin/verifications/:id/approve` | Admin | — | 204 |
| POST | `/admin/verifications/:id/reject` | Admin | — | 204 |
| GET | `/admin/reports` | Admin | — | `AdminReportRow[]` |
| POST | `/admin/reports/:id/resolve` | Admin | — | 204 |
| GET | `/admin/venues` | Admin | — | `Venue[]` |

---

## Error envelope

All errors from the backend must use this shape so `apiFetch` can extract the message and code:

```json
{
  "message": "Human-readable error",
  "code": "machine_readable_code",
  "detail": "Optional extended detail"
}
```

HTTP 401 is caught specially and triggers logout/redirect to `/sign-in`.

---

## Environment variables required by frontend

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_API_BASE_URL` | FastAPI base URL (default: `http://localhost:8000/api/v1`) |
| `NEXT_PUBLIC_USE_MOCK_API` | `false` to connect real backend (default: `true`) |

Set `NEXT_PUBLIC_USE_MOCK_API=false` and `NEXT_PUBLIC_API_BASE_URL=https://api.yourdomain.com/api/v1` to switch from mock to real backend. No other frontend changes required.
