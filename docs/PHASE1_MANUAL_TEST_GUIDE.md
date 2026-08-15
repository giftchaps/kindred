# Phase 1 Real Supabase Implementation — Manual Test Guide

## Overview

This guide walks through verifying the complete Phase 1 implementation with:
- Real Supabase Auth
- Real FastAPI JWT verification
- Real database persistence
- Real RLS enforcement

## Prerequisites

1. **Supabase project created** ✓ (mwvwuvzvyotffuiredat)
2. **Migration applied** — Follow PHASE1_MIGRATION_GUIDE.md first
3. **Frontend `.env.local` configured** ✓ (created)
4. **Backend `.env` configured** ✓ (created)
5. **Frontend running** — `pnpm dev` on port 3000
6. **Backend running** — `cd backend && uvicorn app.main:app --reload` on port 8000

## Step 1: Apply the Database Migration

Follow [PHASE1_MIGRATION_GUIDE.md](./PHASE1_MIGRATION_GUIDE.md) to apply the migration.

After applying, verify in Supabase Dashboard:
- Tables exist: `profiles`, `professional_profiles`, `preferences`
- RLS is enabled
- Policies are active

## Step 2: Start the Services

Terminal 1 (Frontend):
```bash
pnpm dev
# Navigate to http://localhost:3000
```

Terminal 2 (Backend):
```bash
cd backend
uvicorn app.main:app --reload
```

## Step 3: Test Real User Registration Flow

### 3.1 Frontend: Register New User

1. Open http://localhost:3000
2. Click **"Apply for membership"** or navigate to `/apply`
3. Fill in the form:
   - Email: `testuser1@example.com`
   - Password: `TestPassword123!` (must meet Supabase requirements)
   - Phone: `+1 555 123 4567`
4. Click **"Create Account"**
5. Verify success message appears

### 3.2 Verify User Created in Supabase

1. Go to [Supabase Dashboard](https://app.supabase.com)
2. Select your project
3. Navigate to **Authentication** → **Users**
4. Verify `testuser1@example.com` appears in the users list
5. Note the UUID (this is the `auth.users.id`)

### 3.3 Verify Session Token Generated

1. Return to frontend
2. Open browser DevTools (F12)
3. Go to **Application** → **Cookies**
4. Verify `sb-xxx-auth-token` cookie exists (contains user's session)

## Step 4: Test Backend Authentication

### 4.1 Get User's Access Token

1. In browser DevTools → **Console**, run:
```javascript
const { data, error } = await supabase.auth.getSession();
console.log(data.session.access_token);
// Copy the full JWT token
```

2. Or from network tab, inspect the auth call to see the token

### 4.2 Test `/api/v1/me` Endpoint

Using curl or Postman:

```bash
curl -X GET http://localhost:8000/api/v1/me \
  -H "Authorization: Bearer <YOUR_ACCESS_TOKEN>"
```

Expected response:
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "testuser1@example.com",
  "role": "authenticated"
}
```

### 4.3 Test Invalid Token Rejection

```bash
curl -X GET http://localhost:8000/api/v1/me \
  -H "Authorization: Bearer invalid-token"
```

Expected: **401 Unauthorized**

## Step 5: Test Profile CRUD

### 5.1 Create Profile via Frontend

1. After login, navigate to `/app/profile`
2. Fill in profile information:
   - Name: Test User
   - Country: United States
   - City: New York
   - About: "Test profile"
3. Click **Save**
4. Verify success message

### 5.2 Verify Profile in Database

In Supabase Dashboard:
1. Go to **SQL Editor**
2. Run:
```sql
SELECT * FROM public.profiles WHERE user_id = '550e8400-e29b-41d4-a716-446655440000';
```
Replace UUID with the actual user ID.

3. Verify profile data is persisted

### 5.3 Test Profile Read via API

```bash
curl -X GET http://localhost:8000/api/v1/profile \
  -H "Authorization: Bearer <YOUR_ACCESS_TOKEN>"
```

Expected: Profile data returned (201 OK)

### 5.4 Test Profile Update via API

```bash
curl -X PUT http://localhost:8000/api/v1/profile \
  -H "Authorization: Bearer <YOUR_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "first_name": "Updated Name",
    "country": "Canada"
  }'
```

Expected: Updated profile returned (200 OK)

## Step 6: Test Preferences CRUD

Similar to profiles:

### 6.1 Get Preferences
```bash
curl -X GET http://localhost:8000/api/v1/preferences \
  -H "Authorization: Bearer <YOUR_ACCESS_TOKEN>"
```

### 6.2 Update Preferences
```bash
curl -X PUT http://localhost:8000/api/v1/preferences \
  -H "Authorization: Bearer <YOUR_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "age_range": [25, 35],
    "gender_preference": ["man"],
    "max_distance_km": 50
  }'
```

## Step 7: Test Two-User Security (RLS Enforcement)

### 7.1 Create Second User

Register another user: `testuser2@example.com`

Note their UUID from auth.users.

### 7.2 Verify User 1 Cannot Read User 2's Profile

In Supabase Dashboard SQL Editor:

```sql
-- User 1's JWT for the query (simulating User 1 accessing User 2's data)
-- In real scenario, you can't directly bypass RLS in dashboard,
-- but you can verify policies are applied

SELECT * FROM public.profiles WHERE user_id != auth.uid();
```

This should return 0 rows (RLS blocks access to other users' data).

### 7.3 Test via API (Cross-User Attempt)

If your API allowed a `user_id` parameter (it shouldn't), trying to query:
```
GET /api/v1/profile?user_id=<OTHER_USER_UUID>
```

The current implementation uses the authenticated JWT's identity, so it automatically fetches the correct user. RLS enforces this at the database level.

## Step 8: Test Privilege Escalation Prevention

### 8.1 Attempt to Set Admin Flag via Profile Update

```bash
curl -X PUT http://localhost:8000/api/v1/profile \
  -H "Authorization: Bearer <YOUR_ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "first_name": "Hacker",
    "is_admin": true,
    "verification_status": "verified"
  }'
```

Expected: 
- Request should succeed or fail validation
- Profile should be updated with `first_name`
- `is_admin` and `verification_status` should NOT be set (schema doesn't allow them)

### 8.2 Verify Database Record

```sql
SELECT * FROM public.profiles WHERE user_id = '<USER_UUID>';
```

Confirm no `is_admin` or `verification_status` columns exist (schema doesn't include them).

## Step 9: Test Logout and Session Expiry

### 9.1 Logout from Frontend

1. Click **Logout** in app
2. Verify redirect to `/` or `/sign-in`
3. Verify auth cookies are cleared

### 9.2 Test Invalid Token After Logout

```bash
curl -X GET http://localhost:8000/api/v1/me \
  -H "Authorization: Bearer <OLD_TOKEN>"
```

Expected: **401 Unauthorized** (token is no longer valid or expired)

## Step 10: Test Session Persistence

### 10.1 Refresh Browser

1. Login to app
2. Navigate to `/app/profile`
3. Refresh the browser (F5)
4. Verify:
   - User remains authenticated
   - Profile still displays
   - No new login required

### 10.2 Update Profile and Verify Persistence

1. Update profile information
2. Click Save
3. Refresh browser
4. Verify changes persist

## Step 11: Test Email Verification (If Enabled)

Check Supabase Auth settings:
1. Dashboard → **Auth** → **Providers** → **Email**
2. Verify email confirmation setting

If "Confirm email" is enabled:
- Registration should send confirmation email
- User must verify email to access app
- Update `.env.local` to handle email verification flow

## Troubleshooting

### Backend Won't Start
```bash
python app/main.py
# Check for import errors or missing dependencies
pip install -r requirements.txt
```

### JWT Verification Fails
- Verify `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env`
- Check backend logs for JWKS fetch errors
- Verify Supabase project is accessible

### Profile Endpoints Return 404
- Create a profile via frontend first, or
- Insert test data via SQL:
```sql
INSERT INTO public.profiles (user_id, first_name, last_name)
VALUES ('<USER_UUID>', 'Test', 'User');
```

### RLS Blocking All Queries
- Verify tables have RLS enabled
- Verify policies reference `auth.uid()`
- Check Supabase logs for policy violation errors

## Security Verification Checklist

- [ ] Real Supabase Auth works
- [ ] FastAPI JWT verification works
- [ ] Database persistence works
- [ ] RLS prevents cross-user access
- [ ] Privilege injection is prevented
- [ ] Session persistence works
- [ ] Logout invalidates access
- [ ] Both users can maintain separate profiles
- [ ] User A cannot read User B's profile (RLS enforced)

## Next Steps

Once all tests pass:

1. Run automated test suite: `pytest backend/tests/ -v`
2. Document any findings
3. Ready for Phase 2 (matching, compatibility, etc.)
