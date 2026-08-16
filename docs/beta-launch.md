# Founding Beta Launch Guide

## Beta Model

Kindred's founding beta is **free access** for 25–50 carefully selected members. Duration: 60–90 days. No payment required, no Stripe integration during beta.

Every beta member receives **Premier entitlements** via the `beta_access` table — without changing their formal plan row. This means:

- 3 curated introductions per week
- Advanced compatibility insights
- Enhanced date planning
- Priority matching and support
- Access to all non-Signature features

## Granting Beta Access

Use the admin endpoint to grant beta access to a founding member:

```bash
curl -X POST https://api.kindred.dev/api/v1/membership/beta/grant \
  -H "Authorization: Bearer <admin-jwt>" \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": "<supabase-user-uuid>",
    "granted_plan_code": "premier",
    "note": "Founding member — Beta cohort 1",
    "expires_at": "2026-11-14T00:00:00Z"
  }'
```

Set `expires_at` to 90 days from launch date. Leave as `null` for indefinite access.

## Revoking Beta Access

```bash
curl -X POST https://api.kindred.dev/api/v1/membership/beta/revoke \
  -H "Authorization: Bearer <admin-jwt>" \
  -H "Content-Type: application/json" \
  -d '{"user_id": "<supabase-user-uuid>"}'
```

Revocation is immediate and audited. The member's formal plan (Essential) takes effect on the next entitlement check.

## Applying the Membership Migration

Before launching, apply the Phase 5 membership migration:

```powershell
$env:DB_PASS = "your-supabase-db-password"
python "scratchpad/apply_phase5_membership.py"
Remove-Item Env:\DB_PASS
```

**Security**: `DB_PASS` must only ever be passed as an environment variable. Never write it to any project file. The migration file itself contains no credentials.

## What to Measure During Beta

Track these signals to inform pricing decisions at beta close:

| Signal | How to track |
|--------|-------------|
| Profile completion rate | `profiles.completeness` column |
| Introduction acceptance rate | `introductions.status` transitions |
| Second-date interest | `date_feedback.would_meet_again` |
| Messaging engagement | `conversations` + message count |
| Willingness to pay | End-of-beta survey (off-platform) |
| Suggested price points | Survey: "R150/R250/R350/month?" |

## Membership Page (Frontend)

The membership page (`/membership`) shows:

- **Beta banner**: "Founding Beta — Premier access is included free during the beta period."
- **Currency selector**: USD / ZAR / GBP / EUR — changes displayed prices
- **Plan CTAs**: Disabled during beta, showing "Included in beta" / "Coming soon" for Signature
- Plan features are derived from the entitlement DB, not hardcoded in the frontend

## Post-Beta Transition

At beta close:

1. Survey members for willingness-to-pay data
2. Decide pricing confirmation (prices already in DB, adjust via migration if needed)
3. Add Stripe integration to `backend/app/routers/membership.py` checkout endpoint
4. Wire `user_memberships.stripe_*` fields from Stripe webhook
5. Set `beta_access.expires_at` or revoke rows — members revert to Essential unless they subscribe
6. Update frontend CTAs to enable checkout flow

The schema, entitlement service, and frontend currency selector are already in place for this transition.
