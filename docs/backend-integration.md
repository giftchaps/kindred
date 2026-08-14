# Frontend ↔ Backend Integration Contract

This document maps every frontend feature to its service abstraction, the REST endpoint it expects, the request/response shape, and the auth requirement. The FastAPI backend must satisfy every entry here exactly.

All endpoints are prefixed with `/api/v1` (configured in `lib/api/config.ts` via `NEXT_PUBLIC_API_BASE_URL`).

---

## Auth requirements legend
- **Public** — no token required
- **Bearer** — `Authorization: Bearer <jwt>` header required (injected by `apiFetch`)
- **Admin** — Bearer + `role == "admin"` check in backend

---

## 1. Authentication  (`services/auth`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| POST | `/auth/register` | Public | `{ email, password, phone? }` | `AuthSession` |
| POST | `/auth/login` | Public | `{ email, password }` | `AuthSession` |
| POST | `/auth/logout` | Bearer | — | 204 |
| GET | `/auth/session` | Bearer | — | `AuthSession \| null` |
| POST | `/auth/forgot-password` | Public | `{ email }` | 204 |
| POST | `/auth/request-otp` | Bearer | `{ channel: "email" \| "phone" }` | 204 |
| POST | `/auth/verify-email` | Bearer | `{ code }` | `User` |
| POST | `/auth/verify-phone` | Bearer | `{ code }` | `User` |

**`AuthSession` shape:**
```ts
{
  user: User         // see types/index.ts
  token: string      // JWT
  expiresAt: string  // ISO date
}
```

Cookie: backend should also set `kindred_session=<opaque>; HttpOnly; Secure; SameSite=Lax` so the Next.js middleware can check authentication without reading localStorage.

---

## 2. Profile  (`services/profile`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| GET | `/profile` | Bearer | — | `Profile` |
| PUT | `/profile` | Bearer | `Partial<Profile>` | `Profile` |
| POST | `/profile/photos` | Bearer | `multipart/form-data` (field: `file`) | `{ url: string }` |

`Profile` includes: `firstName`, `lastName`, `dateOfBirth`, `gender`, `location`, `bio`, `photos`, `professional`, `family`, `personality`, `values`, `intentions`, `lifestyle`.

---

## 3. Preferences  (`services/preferences`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| GET | `/preferences` | Bearer | — | `Preferences` |
| PUT | `/preferences` | Bearer | `Partial<Preferences>` | `Preferences` |

`Preferences` includes: age range, location radius, profession filters, lifestyle requirements, dealbreakers.

---

## 4. Verification  (`services/verification`)

| Method | Endpoint | Auth | Request body | Response |
|--------|----------|------|-------------|----------|
| GET | `/verification` | Bearer | — | `VerificationItem[]` |
| GET | `/verification/summary` | Bearer | — | `VerificationSummary` |
| POST | `/verification/start` | Bearer | `{ layer, method? }` | `VerificationItem` |

**Layers:** `email`, `phone`, `identity`, `profession`  
**Methods (profession):** `linkedin`, `company_email`, `payslip`, `license`  
**Status values:** `not_started`, `started`, `pending`, `verified`, `needs_info`, `rejected`

---

## 5. Matching  (`services/matching`)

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
