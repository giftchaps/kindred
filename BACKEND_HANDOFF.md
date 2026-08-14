# Kindred — Backend Integration Guide

This document describes how the frontend is structured, what the API contract looks like, and how to progressively replace the mock services with the real FastAPI backend.

---

## 1. Project Structure

```
app/                    Next.js App Router pages
  page.tsx              Landing page (public)
  sign-in/              Auth pages
  apply/
  forgot-password/
  onboarding/
  app/                  Protected member area (/app/*)
    layout.tsx          Auth guard (AppShell)
    page.tsx            Dashboard
    matches/
      page.tsx          Match list + current introduction
      [id]/page.tsx     Match detail + compatibility breakdown
    messages/page.tsx   Conversations + messaging thread
    dates/page.tsx      Date planning flow
    feedback/page.tsx   Post-date feedback
    profile/page.tsx    Profile management
    verification/page.tsx Verification centre
    membership/page.tsx Subscription plans
    settings/page.tsx   Account, notifications, privacy
  admin/                Protected admin area (/admin/*)

components/
  ui/                   Shared primitives (Button, Card, Badge, …)
  app/                  Member-facing feature components
  auth/                 Auth form components
  admin/                Admin shell + data table
  marketing/            Landing page sections
  onboarding/           Multi-step onboarding flow

features/               Domain module re-exports (types + hooks per feature)
  auth/ matching/ profile/ verification/ preferences/
  messaging/ dates/ feedback/ safety/ billing/

services/
  interfaces.ts         TypeScript service contracts (the API boundary)
  index.ts              Service registry — USE_MOCK flag switches implementations
  mock/index.ts         In-memory mock implementations
  api/index.ts          REST implementations (calls FastAPI)

lib/
  api/config.ts         API_BASE_URL + all endpoint paths in one place
  api/http.ts           apiFetch wrapper (injects Bearer token, handles errors)
  hooks.ts              SWR data-fetching hooks for every resource
  session.tsx           SessionContext — holds AuthSession, handles sign-out
  options.ts            Dropdown/chip options shared across forms

types/index.ts          All domain TypeScript interfaces
mocks/data.ts           Realistic fixture data for demo/development
```

---

## 2. API Service Architecture

Every page and component talks **only** to the service registry:

```typescript
import { services } from '@/services'

const profile = await services.profile.get()
const match   = await services.matching.getCurrent()
```

The registry exports one implementation per service, selected at startup by the `USE_MOCK` env flag:

```typescript
// services/index.ts
export const services = USE_MOCK ? mockRegistry : apiRegistry
```

**To connect the FastAPI backend**, set in `.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=https://api.yourdomain.com/api/v1
NEXT_PUBLIC_USE_MOCK_API=false
```

No component or hook needs to change. Only the registry swaps.

---

## 3. Environment Variables

Copy `.env.example` to `.env.local`:

| Variable | Purpose | Default |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | FastAPI base URL | `http://localhost:8000/api/v1` |
| `NEXT_PUBLIC_USE_MOCK_API` | Use mock services | `true` |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Maps (venue phase) | — |

---

## 4. Mock Service Implementation

`services/mock/index.ts` holds fully interactive in-memory implementations of every service interface. State is kept in module-level variables and survives React re-renders within a session. `localStorage` persists the auth token so page refreshes stay logged in.

Demo login:
- Any email + any password → member session
- Email starting with `admin` → admin session

---

## 5. Switching Mock → FastAPI (Module by Module)

You can connect services one at a time without breaking the UI. The cleanest approach:

1. Keep `NEXT_PUBLIC_USE_MOCK_API=true` globally.
2. In `services/index.ts`, replace individual service entries:

```typescript
const apiRegistry: ServiceRegistry = {
  auth:     api.apiAuthService,     // ← replaced first
  profile:  mock.mockProfileService,// ← still mock
  // …
}
```

3. Move entries from mock to api progressively as each FastAPI module is ready.

---

## 6. Expected REST API Endpoints

All paths are relative to `NEXT_PUBLIC_API_BASE_URL`. The exact mapping lives in `lib/api/config.ts`.

```
POST   /auth/register
POST   /auth/login
POST   /auth/logout
GET    /auth/session
POST   /auth/forgot-password
POST   /auth/verify-email
POST   /auth/verify-phone
POST   /auth/request-otp

GET    /profile
PUT    /profile
POST   /profile/photos          (multipart/form-data)

GET    /preferences
PUT    /preferences

GET    /verification
POST   /verification/start
GET    /verification/summary

GET    /matches
GET    /matches/current
GET    /matches/{id}
POST   /matches/{id}/decision
GET    /matches/history

GET    /conversations
GET    /conversations/{id}/messages
POST   /conversations/{id}/messages

POST   /date-plans
GET    /date-plans/{id}
PUT    /date-plans/{id}
POST   /date-plans/{id}/preferences
GET    /date-plans/{id}/recommendations

POST   /feedback

POST   /reports
POST   /blocks
GET    /blocks
DELETE /blocks/{targetUserId}

GET    /subscription
GET    /subscription/plans
POST   /subscription/checkout

GET    /notifications
GET    /notifications/preferences
PUT    /notifications/preferences
POST   /notifications/{id}/read

GET    /admin/metrics
GET    /admin/users
GET    /admin/verifications
GET    /admin/reports
GET    /admin/venues
```

---

## 7. Domain TypeScript Types

All types live in `types/index.ts` and map directly to backend database entities.

Key types:

| Type | Maps to |
|---|---|
| `User` | `users` table |
| `Profile` | `profiles` + `professional_profiles` + `lifestyle_preferences` |
| `Preferences` | `preferences` table |
| `VerificationItem` | `verification_records` table |
| `Match` | `matches` + `match_scores` + `match_reasons` |
| `MatchCandidate` | Privacy-filtered view of another user's profile |
| `Conversation` | `conversations` + preview fields |
| `Message` | `messages` table |
| `DatePlan` | `date_plans` table |
| `DatePreference` | `date_preferences` table |
| `Venue` | `venues` table |
| `VenueRecommendation` | Computed recommendation result |
| `Feedback` | `feedback` table |
| `Report` | `reports` table |
| `Plan` | Static or DB-backed subscription plans |
| `Subscription` | `subscriptions` table |
| `AppNotification` | `notifications` table |

---

## 8. Authentication Assumptions

- The backend returns a `{ user, token, expiresAt }` object on login/register.
- The token is stored in `localStorage` under the key `kindred_token`.
- `apiFetch` automatically injects `Authorization: Bearer <token>` on every request.
- A `401` response triggers `ApiError` with `code: 'unauthorized'` — the `SessionContext` should handle redirect to sign-in.
- Session refresh is handled by `GET /auth/session` called on app load.
- Cookie-based sessions are also supported (`credentials: 'include'` is set on all fetches).

---

## 9. Realtime Messaging Assumptions

The current `MessageService` is polling-based (SWR refetch). For production:

- Replace with WebSocket or Supabase Realtime on the backend.
- The `MessageService` interface in `services/interfaces.ts` only needs a `send()` and `getMessages()` method — streaming can be layered in behind that interface without changing components.
- A `typing` indicator placeholder exists in the UI but is not yet wired to a service method.

---

## 10. Maps / Venue Integration Assumptions

- `Venue` objects carry optional `approxLat` / `approxLng` — never exact home addresses.
- The date planning system uses suburb/city-level location for privacy.
- Venue recommendations are currently mock data. The real implementation should call a places/maps API on the backend and return `VenueRecommendation[]`.
- Sponsored venues are flagged with `venue.sponsored = true`. The frontend labels them clearly. Suitability scoring must happen server-side before the sponsored flag is applied.
- `venue.reservationUrl` is a direct link to the venue's booking page — no reservation proxy needed for MVP.

---

## 11. Running Locally

```bash
# Install dependencies
pnpm install

# Start in mock mode (default)
pnpm dev

# Start against a local FastAPI backend
NEXT_PUBLIC_USE_MOCK_API=false \
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1 \
pnpm dev
```

The app runs on `http://localhost:3000`.

Admin demo: sign in with any email starting with `admin` (e.g. `admin@test.com`).
