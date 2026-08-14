# Phase 1 threat model

## Assets
- Supabase Auth identities and sessions
- private profile data
- professional profile data
- relationship preferences
- future verification files
- account moderation metadata

## Trust boundaries
- Browser to Supabase Auth
- Browser to FastAPI
- FastAPI to Supabase data layer
- Supabase API to PostgreSQL

## Threats considered
- account takeover via stolen session or forged JWT
- IDOR / BOLA on profile and preference endpoints
- privilege escalation through mass assignment
- RLS misconfiguration allowing cross-user access
- excessive request sizes or malformed payloads
- accidental disclosure of private profile fields
- service-role key leakage in frontend or logs

## Phase 1 mitigations
- Supabase Auth owns session issuance and refresh management.
- FastAPI verifies the bearer token before trusting `sub`.
- RLS policies require `auth.uid() = user_id` for owner-only access.
- Pydantic schemas forbid unexpected privileged fields.
- Sensitive data remains intentionally excluded from match-facing responses.
