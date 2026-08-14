# Supabase security

## Auth
Use Supabase Auth for registration, login, logout, password reset, email verification, and session persistence. The Next.js frontend should use the supported SSR patterns for a server-rendered app and keep the authentication bridge to FastAPI on the trusted server side.

## Database
User-owned Phase 1 tables are stored in PostgreSQL and protected by RLS. Each table references `auth.users(id)` and allows access only when the authenticated user identity matches the owning row.

## Storage
Profile photos and future verification documents are kept separate by storage bucket and access policy. Identity documents remain out of scope for Phase 1.

## Secrets
Only server-side environment variables are used for Supabase project URLs and privileged credentials. No `NEXT_PUBLIC_*` variable contains a private key or service-role credential.
