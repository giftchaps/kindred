# Frontend Route & Feature Coverage

_Generated: August 2026 — Phase 5 Production Readiness audit_

## Route Inventory

| Route | Status | Auth Required | Notes |
|-------|--------|---------------|-------|
| `/` | ✅ Implemented | No | Landing page — Hero, HowItWorks, Verification, Membership, Stories, CTA sections |
| `/apply` | ✅ Implemented | No | Multi-step application form: account creation + email confirmation |
| `/sign-in` | ✅ Implemented | No | Two-panel auth shell; email/password with Supabase PKCE |
| `/forgot-password` | ✅ Implemented | No | Password reset via Supabase email |
| `/privacy` | ✅ Implemented | No | Privacy Policy page (added in audit) |
| `/terms` | ✅ Implemented | No | Terms of Service page (added in audit) |
| `/onboarding` | ✅ Implemented | Yes | Multi-step onboarding flow (profile, preferences) |
| `/app` | ✅ Implemented | Yes | Dashboard — current match card, verification summary |
| `/app/matches` | ✅ Implemented | Yes | Tabbed: Current / Connections / Past; decisions (interested / not / maybe) |
| `/app/matches/[id]` | ✅ Implemented | Yes | Match detail — photo gallery, compatibility ring, decision CTAs |
| `/app/messages` | ✅ Implemented | Yes | Split-panel conversation list + realtime thread |
| `/app/dates` | ✅ Implemented | Yes | Date plan — activity/atmosphere/availability preferences, venue suggestions |
| `/app/feedback` | ✅ Implemented | Yes | Post-date feedback (met?/see again?/qualities/note) — accessed via `?match=&date=` params |
| `/app/profile` | ✅ Implemented | Yes | Edit profile — photos, bio, preferences |
| `/app/settings` | ✅ Implemented | Yes | Settings — sign out, delete account (two-click) |
| `/app/membership` | ✅ Implemented | Yes | Plans (Essential/Premier/Signature), currency selector, beta banner |
| `/app/verification` | ✅ Implemented | Yes | 4-layer: Email / Phone / Identity / Profession; OTP + upload flows |
| `/admin` | ✅ Implemented | Admin | Dashboard: metrics cards, verification queue, open reports |
| `/admin/users` | ✅ Implemented | Admin | User list, status management |
| `/admin/verifications` | ✅ Implemented | Admin | Verification queue: approve / reject / request-action |
| `/admin/reports` | ✅ Implemented | Admin | Safety report list: resolve / escalate |
| `/admin/matches` | ✅ Implemented | Admin | Intro management |
| `/admin/venues` | ✅ Implemented | Admin | Venue management |
| `/admin/analytics` | ✅ Implemented | Admin | Platform analytics |

**Total routes: 24** (including both `/privacy` and `/terms` added during audit)

## Feature Coverage

### Authentication & Onboarding
- [x] Email/password sign-up with Supabase PKCE
- [x] Email confirmation flow (link + OTP fallback)
- [x] Sign in
- [x] Password reset via email
- [x] Session persistence via `sb-*-auth-token` cookies
- [x] Protected route middleware (unauthenticated → sign-in redirect)
- [x] Multi-step onboarding (profile + preferences)

### Matching (curated, no swipe)
- [x] One active introduction at a time
- [x] Decision: Interested / Not interested / Maybe later
- [x] Mutual match detection (`mutual_at` timestamp)
- [x] Match detail with photo carousel, compatibility ring, verification badges
- [x] Match history (connections + past tabs)

### Messaging (realtime)
- [x] Conversation list panel
- [x] Realtime message thread (Supabase Realtime)
- [x] Send message with Enter key
- [x] Date planning link from conversation header
- [x] Report conversation member link
- [x] Empty state when no conversations

### Date Planning
- [x] Activity preferences (8 options)
- [x] Atmosphere preferences (6 options)
- [x] Availability (days + time slots)
- [x] AI-suggested venues from backend
- [x] Save preferences
- [x] Confirm date plan with match

### Post-Date Feedback
- [x] Did you meet? (yes/no)
- [x] See again? (yes/maybe/no)
- [x] Quality checkboxes (5 options)
- [x] Private note textarea
- [x] Submit disabled until required field selected
- [x] Confirmation screen with back-to-dashboard

### Verification (4 layers)
- [x] Email verification (OTP)
- [x] Phone verification (OTP)
- [x] Identity (government ID — human review flow)
- [x] Professional (work email / LinkedIn / registration / document)
- [x] Status badges: verified / in-review / needs-info / rejected / not-started
- [x] Progress counter (X/4 verified)

### Membership
- [x] Plans display: Essential / Premier / Signature
- [x] Multi-currency prices: USD / ZAR / GBP / EUR
- [x] Currency selector dropdown
- [x] "Founding beta" banner when `beta_active=true`
- [x] "Current plan" indicator
- [x] "Coming soon" for Signature
- [x] Beta plan: "Included in beta"

### Settings
- [x] Sign out
- [x] Delete account (two-click confirmation)
- [x] Real API call on delete (`DELETE /api/v1/user`)

### Safety
- [x] Report member from conversation
- [x] Report reasons: harassment, fake profile, abusive language, inappropriate photos, other
- [x] Block member from profile/conversation
- [x] Rate limit: 10 reports/hour per IP

### Admin Panel
- [x] Dashboard metrics cards with % delta
- [x] Verification queue — approve / reject / request-action
- [x] Safety reports — resolve / escalate
- [x] User management — view, suspend, ban, restore
- [x] Match/intro management
- [x] Venue management
- [x] Analytics view

## API Integration Status

| Endpoint Group | Status |
|----------------|--------|
| `/api/v1/me` | ✅ Real API |
| `/api/v1/profile` | ✅ Real API |
| `/api/v1/preferences` | ✅ Real API |
| `/api/v1/verification/*` | ✅ Real API |
| `/api/v1/introductions/*` | ✅ Real API |
| `/api/v1/conversations/*` | ✅ Real API |
| `/api/v1/reports` | ✅ Real API |
| `/api/v1/dates/*` | ✅ Real API |
| `/api/v1/feedback/*` | ✅ Real API |
| `/api/v1/membership/*` | ✅ Real API |
| `/api/v1/admin/*` | ✅ Real API |
| `NEXT_PUBLIC_USE_MOCK_API` | `false` — mocks disabled |

## Known Limitations (Non-blockers for Beta)

1. **Admin tests skipped in CI** — Playwright admin tests require `KINDRED_ADMIN_EMAIL`/`KINDRED_ADMIN_PASSWORD` env vars. These work correctly when credentials are provided.
2. **Member E2E tests skipped in CI** — Same pattern; require `KINDRED_MEMBER_EMAIL`/`KINDRED_MEMBER_PASSWORD`.
3. **Signature plan** — "Coming soon" — no payment flow yet (by design for founding beta).
4. **Date planning venue suggestions** — Requires venues seeded in DB to show suggestions.
5. **Realtime messaging** — Requires two authenticated sessions; covered by separate `realtime.spec.ts`.
