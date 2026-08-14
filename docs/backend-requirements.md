# Backend Requirements

Stack: **Python 3.12 · FastAPI · PostgreSQL 16 · SQLAlchemy 2 (async) · Alembic · Redis**

---

## Module breakdown

### 1. Auth module (`/auth`)
- JWT issuance (HS256, 24h TTL)
- Refresh token rotation stored in Redis
- bcrypt password hashing
- OTP generation + validation via email (SendGrid) and SMS (Twilio)
- Session cookie (`kindred_session`) set alongside JWT for middleware detection
- Endpoints: register, login, logout, session, forgot-password, request-otp, verify-email, verify-phone

### 2. Profile module (`/profile`)
- CRUD for `profiles` table
- Photo upload → S3/Cloudflare R2 (pre-signed URL or direct server upload)
- Never expose exact home address — store `latitude/longitude` + `suburb` string; API returns only suburb

### 3. Preferences module (`/preferences`)
- CRUD for `member_preferences` table
- Preferences drive the matching algorithm

### 4. Verification module (`/verification`)
- State machine per layer: `not_started → started → pending → verified | needs_info | rejected`
- Email: verify OTP sent during registration
- Phone: Twilio verify
- Identity: webhook from Stripe Identity or Jumio
- Profession: LinkedIn OAuth token check OR manual document review queue

### 5. Matching module (`/matches`)
- Weekly batch job (APScheduler or Celery beat) — creates one match per eligible member
- Compatibility scoring: weighted sum of preference overlap, values alignment, lifestyle similarity
- **Privacy enforced at API layer:** `their_decision` only included in response payload when `mutual_at IS NOT NULL`
- Decision endpoint updates match status per state machine: `new → awaiting_them | declined`, `awaiting_them → mutual | declined`

### 6. Messaging module (`/conversations`)
- Conversation created automatically by matching module when `status = mutual`
- Messages stored in `messages` table; read receipts updated on GET
- Optional: WebSocket upgrade for real-time delivery

### 7. Date planning module (`/date-plans`)
- Venues loaded from `venues` table (admin-managed)
- Recommendation logic: filter venues by both members' atmosphere/price preferences, sort sponsored first
- Exact venue address hidden until `status = confirmed`

### 8. Feedback module (`/feedback`)
- Stores post-date rating; used by matching algorithm to improve future introductions

### 9. Safety module (`/reports`, `/blocks`)
- Reports trigger async admin notification
- Blocks are mutual-hidden: if A blocks B, neither appears in each other's data

### 10. Billing module (`/subscription`)
- Stripe Checkout for plan upgrades
- Stripe webhook handler: `checkout.session.completed`, `invoice.payment_failed`, `customer.subscription.deleted`
- Plan limits enforced at matching job time (max introductions per week)

### 11. Notifications module (`/notifications`)
- Push: Firebase Cloud Messaging
- In-app: stored in `notifications` table
- Preference matrix: per-event, per-channel (email/push/sms) on/off flags

### 12. Admin module (`/admin`)
- Role guard: `current_user.role == "admin"`
- Metrics: aggregate counts via SQL (total members, verified %, pending verifications, open reports)
- Analytics: monthly growth, funnel stages, introduction/date counts — pre-computed or direct aggregate queries
- User management: list, view, suspend, ban
- Verification review queue: list pending, approve/reject
- Report queue: list open, resolve
- Venue management: list, create, update partner venues

---

## PostgreSQL data model

```sql
-- Enums
CREATE TYPE account_status AS ENUM ('active','paused','taking_break','dating_someone','in_relationship');
CREATE TYPE user_role AS ENUM ('member','admin');
CREATE TYPE gender AS ENUM ('woman','man','non_binary');
CREATE TYPE relationship_intention AS ENUM ('serious','marriage','open_to_marriage','companionship','undecided');
CREATE TYPE verification_layer AS ENUM ('email','phone','identity','profession');
CREATE TYPE verification_status AS ENUM ('not_started','started','pending','verified','needs_info','rejected');
CREATE TYPE professional_verification_method AS ENUM ('linkedin','company_email','payslip','license');
CREATE TYPE match_status AS ENUM ('new','awaiting_them','mutual','declined','expired');
CREATE TYPE match_decision AS ENUM ('interested','not_interested');
CREATE TYPE date_plan_status AS ENUM ('collecting','proposed','awaiting_confirmation','confirmed','completed','cancelled');
CREATE TYPE report_reason AS ENUM ('harassment','fake_identity','inappropriate_content','dishonesty','scam','safety_concern','other');
CREATE TYPE report_status AS ENUM ('open','reviewing','resolved');
CREATE TYPE subscription_status AS ENUM ('active','cancelled','past_due','trialing');

-- Core user account
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_complete BOOLEAN NOT NULL DEFAULT FALSE,
  account_status account_status NOT NULL DEFAULT 'active',
  role          user_role NOT NULL DEFAULT 'member',
  stripe_customer_id TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Member profile
CREATE TABLE profiles (
  user_id       UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  first_name    TEXT NOT NULL,
  last_name     TEXT NOT NULL,
  date_of_birth DATE NOT NULL,
  gender        gender NOT NULL,
  suburb        TEXT NOT NULL,
  city          TEXT NOT NULL,
  country       TEXT NOT NULL DEFAULT 'ZW',
  latitude      NUMERIC(9,6),
  longitude     NUMERIC(9,6),
  bio           TEXT,
  height_cm     SMALLINT,
  -- JSONB columns for flexible nested data
  photos        JSONB NOT NULL DEFAULT '[]',          -- [{url, order, isMain}]
  professional  JSONB NOT NULL DEFAULT '{}',          -- {title, company, industry, ...}
  family        JSONB NOT NULL DEFAULT '{}',          -- {hasChildren, wantsChildren, ...}
  personality   TEXT[] NOT NULL DEFAULT '{}',         -- MBTI / Big5 tags
  values        TEXT[] NOT NULL DEFAULT '{}',
  interests     TEXT[] NOT NULL DEFAULT '{}',
  lifestyle     JSONB NOT NULL DEFAULT '{}',          -- {religion, diet, smoking, drinking}
  relationship_intention relationship_intention,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Preferences (what this member wants in a partner)
CREATE TABLE member_preferences (
  user_id       UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  age_min       SMALLINT,
  age_max       SMALLINT,
  max_distance_km SMALLINT,
  genders       gender[],
  intentions    relationship_intention[],
  professions   TEXT[],
  min_height_cm SMALLINT,
  max_height_cm SMALLINT,
  lifestyle_req JSONB DEFAULT '{}',   -- {religion?, diet?, smoking?, drinking?}
  dealbreakers  TEXT[] DEFAULT '{}',
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Verification
CREATE TABLE verifications (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  layer         verification_layer NOT NULL,
  status        verification_status NOT NULL DEFAULT 'not_started',
  method        professional_verification_method,
  submitted_at  TIMESTAMPTZ,
  reviewed_at   TIMESTAMPTZ,
  reviewed_by   UUID REFERENCES users(id),
  notes         TEXT,
  UNIQUE (user_id, layer)
);

-- Matches
CREATE TABLE matches (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a_id       UUID NOT NULL REFERENCES users(id),
  user_b_id       UUID NOT NULL REFERENCES users(id),
  compatibility   JSONB NOT NULL DEFAULT '{}',   -- scored breakdown
  decision_a      match_decision,
  decision_b      match_decision,
  status          match_status NOT NULL DEFAULT 'new',
  introduced_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at      TIMESTAMPTZ,
  mutual_at       TIMESTAMPTZ,
  expires_at      TIMESTAMPTZ,
  UNIQUE (user_a_id, user_b_id)
);
CREATE INDEX matches_user_a ON matches(user_a_id);
CREATE INDEX matches_user_b ON matches(user_b_id);

-- Conversations (one per mutual match)
CREATE TABLE conversations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id    UUID NOT NULL UNIQUE REFERENCES matches(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE conversation_members (
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       UUID NOT NULL REFERENCES users(id),
  body            TEXT NOT NULL,
  image_url       TEXT,
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at         TIMESTAMPTZ
);
CREATE INDEX messages_convo ON messages(conversation_id, sent_at DESC);

-- Date planning
CREATE TABLE date_plans (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id        UUID NOT NULL UNIQUE REFERENCES matches(id) ON DELETE CASCADE,
  status          date_plan_status NOT NULL DEFAULT 'collecting',
  preference_a    JSONB,                         -- DatePreference for user_a
  preference_b    JSONB,                         -- DatePreference for user_b
  selected_venue_id UUID REFERENCES venues(id),
  scheduled_for   TIMESTAMPTZ,
  general_location TEXT,
  price_estimate  NUMERIC(10,2),
  confirmed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Venues (partner venue directory)
CREATE TABLE venues (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  category    TEXT NOT NULL,           -- 'restaurant', 'cafe', 'rooftop', etc.
  suburb      TEXT NOT NULL,
  city        TEXT NOT NULL,
  address     TEXT NOT NULL,           -- hidden until date confirmed
  latitude    NUMERIC(9,6),
  longitude   NUMERIC(9,6),
  image_url   TEXT,
  rating      NUMERIC(3,1),
  price_level SMALLINT NOT NULL CHECK (price_level BETWEEN 1 AND 4),
  atmosphere  TEXT[] NOT NULL DEFAULT '{}',
  sponsored   BOOLEAN NOT NULL DEFAULT FALSE,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Post-date feedback
CREATE TABLE feedback (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id        UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id),
  met_in_person   BOOLEAN NOT NULL,
  rating          SMALLINT CHECK (rating BETWEEN 1 AND 5),
  would_recommend BOOLEAN,
  notes           TEXT,
  submitted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, user_id)
);

-- Safety: reports
CREATE TABLE reports (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES users(id),
  target_id   UUID NOT NULL REFERENCES users(id),
  reason      report_reason NOT NULL,
  notes       TEXT,
  status      report_status NOT NULL DEFAULT 'open',
  resolved_by UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safety: blocks
CREATE TABLE blocks (
  blocker_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id)
);

-- Billing
CREATE TABLE subscriptions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  plan_id             TEXT NOT NULL,                  -- 'essential', 'premier', 'signature'
  stripe_sub_id       TEXT UNIQUE,
  status              subscription_status NOT NULL DEFAULT 'active',
  current_period_end  TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Notifications
CREATE TABLE notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,       -- 'new_match', 'mutual_match', 'message', 'date_confirmed', etc.
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  read        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE notification_preferences (
  user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  preferences JSONB NOT NULL DEFAULT '{}'   -- { new_match: {email,push,sms}, ... }
);

-- Refresh tokens
CREATE TABLE refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## Backend development order

Build in this sequence — each phase is independently testable against the frontend:

### Phase 1 — Auth + Profile (unblock frontend login)
1. `users` table + Alembic migration
2. `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/session`
3. JWT middleware + session cookie
4. `profiles` table
5. `/profile` GET + PUT
6. `/profile/photos` (S3 upload)

**Milestone:** flip `NEXT_PUBLIC_USE_MOCK_API=false`, log in, view/edit profile.

### Phase 2 — Verification
1. `verifications` table + seed rows (one per layer per user on registration)
2. `/verification` GET + summary
3. `/verification/start` — trigger OTP (email/phone) or mark pending (identity/profession)
4. Webhook handlers for identity provider

**Milestone:** full verification centre works end-to-end.

### Phase 3 — Preferences + Matching
1. `member_preferences` table
2. `/preferences` GET + PUT
3. `matches` table
4. Matching batch job (compatibility scorer)
5. `/matches` endpoints including decision + mutual detection

**Milestone:** a match appears on the dashboard; approve/decline updates status.

### Phase 4 — Messaging
1. `conversations` + `messages` tables
2. `/conversations` + `/conversations/:id/messages` endpoints
3. Optional: WebSocket `/ws/conversations/:id`

**Milestone:** mutual matched users can chat.

### Phase 5 — Date planning + Feedback
1. `venues` table + seed data
2. `date_plans` table
3. `/date-plans` endpoints including recommendations + venue selection
4. `feedback` table + `/feedback` endpoint

**Milestone:** full date-planning flow from preference to confirmed.

### Phase 6 — Safety + Billing
1. `reports` + `blocks` tables + endpoints
2. Stripe integration: checkout + webhooks
3. `subscriptions` table

**Milestone:** block/report works; Stripe checkout upgrades plan.

### Phase 7 — Notifications + Admin
1. `notifications` + `notification_preferences` tables + endpoints
2. FCM push integration
3. `/admin/*` endpoints (protected by role guard)
4. Admin metrics + analytics aggregate queries

**Milestone:** full admin console works; notifications delivered.

---

## Infrastructure checklist

- [ ] PostgreSQL 16 (RDS or Supabase)
- [ ] Redis (session tokens, rate limiting)
- [ ] S3-compatible object store (profile photos, verification documents)
- [ ] SendGrid (transactional email — OTP, notifications)
- [ ] Twilio Verify (SMS OTP)
- [ ] Stripe (billing + Stripe Identity for ID verification)
- [ ] Firebase Cloud Messaging (push notifications)
- [ ] APScheduler or Celery + Redis (weekly matching batch)
- [ ] Sentry (error tracking)
- [ ] Render / Railway / Fly.io (FastAPI deployment)
