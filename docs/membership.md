# Membership & Entitlements

## Overview

Kindred uses a three-tier membership model. The entitlement system is the single source of truth for what any user can do — never check `plan == "premier"` inline; always call the entitlement service.

## Plans

| Plan | Code | Introductions/week | Price (USD) |
|------|------|--------------------|-------------|
| Essential | `essential` | 1 | Free |
| Premier | `premier` | 3 | $29/month |
| Signature | `signature` | 10 | $99/month (Coming soon) |

Prices per region:

| Plan | USD | ZAR | GBP | EUR |
|------|-----|-----|-----|-----|
| Essential | $0 | R0 | £0 | €0 |
| Premier | $29 | R499 | £24 | €29 |
| Signature | $99 | R1,799 | £89 | €99 |

All prices are stored as integer minor units (e.g. 2900 = $29.00 USD). No floating-point arithmetic, no live FX conversion — prices are explicit business decisions per region.

## Database Schema

Five tables created by `supabase/migrations/202608150006_phase5_membership.sql`:

- **`membership_plans`** — Plan catalogue (code, name, tagline, display order, active flag)
- **`plan_prices`** — Prices per (plan, currency, billing_interval, region_code)
- **`plan_entitlements`** — Named capability flags per plan (`key`, `value_int`, `value_bool`, `value_text`)
- **`user_memberships`** — One row per user, current plan assignment and Stripe columns (null during beta)
- **`beta_access`** — Founding-beta override rows (auditable, expiry-aware, revocable)

## Entitlement Service

**`backend/app/services/entitlements.py`**

```python
from app.services.entitlements import get_entitlements, check_entitlement, get_intro_limit

# Full entitlement set
ents = get_entitlements(svc_client, user_id)
ents.introductions_per_week  # int
ents.advanced_compatibility  # bool
ents.beta_active             # bool — true when founding-beta override is in effect

# Convenience
can = check_entitlement(svc_client, user_id, "enhanced_date_planning")
limit = get_intro_limit(svc_client, user_id)
```

### Founding Beta Override

`beta_access` rows grant a named plan's entitlements without changing the user's formal `user_memberships.plan_id`. The override:

- Is **only additive** — never downgrades a higher plan
- Expires when `beta_access.expires_at` passes (if set)
- Is revoked by setting `beta_access.revoked_at` (admin only)
- Is audited via `audit_logs`

### Fallback

`_PLAN_DEFAULTS` is hardcoded in `entitlements.py`. If the DB is unavailable or the plan is not yet seeded, the service falls back to these defaults rather than failing.

## API Endpoints

### Plan Catalog (public)

```
GET /api/v1/membership/plans?currency=USD
```

Returns all active plans with prices for the requested currency (falls back to USD). No authentication required.

Response shape:
```json
[
  {
    "code": "premier",
    "name": "Premier",
    "tagline": "...",
    "prices": [{"currency": "USD", "amount_minor": 2900, "billing_interval": "month"}],
    "features": ["3 curated introductions each week", "Advanced compatibility insights", ...]
  }
]
```

### Current User Membership (authenticated)

```
GET /api/v1/membership/me
```

Returns the authenticated user's effective entitlements including any beta override.

### Admin: Grant/Revoke Beta (admin only)

```
POST /api/v1/membership/beta/grant
{ "user_id": "...", "granted_plan_code": "premier", "note": "Founding member", "expires_at": null }

POST /api/v1/membership/beta/revoke
{ "user_id": "..." }
```

Both operations are idempotent and write to `audit_logs`.

## Adding Billing Later

When Stripe billing activates:

1. Populate `user_memberships.stripe_customer_id` and `stripe_subscription_id` via webhook handler
2. Implement the checkout endpoint in `services/billing.py` (the skeleton exists)
3. Beta access rows are left in place — once a user pays, their formal plan matches the beta entitlement and the override becomes a no-op
4. The `plan_prices` table already has all pricing data Stripe needs

No schema changes required — all nullable Stripe columns are present.
