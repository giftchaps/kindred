# Phase 1 Supabase Migration Guide

## Overview

The Phase 1 migration creates three core tables with Row-Level Security (RLS) policies:

- `profiles` — User profile information
- `professional_profiles` — Professional information  
- `preferences` — Dating preferences

## Tables

### profiles
- Stores personal profile data owned by authenticated users
- Linked to `auth.users(id)` via `user_id`
- Unique constraint on `user_id` (one profile per user)
- Full audit timestamps

### professional_profiles
- Stores professional information
- Linked to `auth.users(id)` via `user_id`
- Unique constraint on `user_id` (one professional profile per user)

### preferences
- Stores dating preferences and match criteria
- Linked to `auth.users(id)` via `user_id`
- Unique constraint on `user_id` (one preference set per user)

## RLS Policies

All tables have RLS enabled with policies enforcing `auth.uid() = user_id` for:

- **SELECT** — User can read only their own record
- **INSERT** — User can create only records owned by themselves
- **UPDATE** — User can modify only records they own

This prevents cross-user access at the database level.

## How to Apply the Migration

### Option 1: Using Supabase Dashboard (Recommended for manual setup)

1. Go to [Supabase Dashboard](https://app.supabase.com)
2. Select your project: `mwvwuvzvyotffuiredat`
3. Navigate to **SQL Editor** in the left sidebar
4. Click **New Query**
5. Copy the contents of `supabase/migrations/202608140001_phase1_profiles_preferences.sql`
6. Paste into the SQL Editor
7. Click **Run**
8. Verify success — you should see each CREATE TABLE statement complete

### Option 2: Using Supabase CLI (requires local setup)

```bash
supabase link --project-ref mwvwuvzvyotffuiredat
supabase db push
```

(Note: The CLI encountered installation issues in the current environment)

## Verification

After running the migration, verify in the Supabase Dashboard:

1. **Tables** → Confirm `profiles`, `professional_profiles`, `preferences` exist
2. **Authentication** → Verify RLS is enabled on each table
3. **Policies** → Confirm 3 policies per table (SELECT, INSERT, UPDATE)

## Next Steps

After migration is applied:

1. Frontend and backend will authenticate using real Supabase Auth
2. FastAPI will verify JWTs using Supabase JWKS
3. All database requests will carry authenticated user context
4. RLS policies will enforce ownership at the database level
5. Full end-to-end tests will verify the security model

## Debugging

If the migration fails:

1. Check Supabase Dashboard → **Logs** for error details
2. Verify the project URL and credentials are correct
3. Ensure the `auth.users` table exists (created automatically by Supabase Auth)
4. Check that extensions like `pgcrypto` are available in your PostgreSQL version
