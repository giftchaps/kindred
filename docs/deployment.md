# Deployment Guide

## Architecture

```
Browser → Vercel (Next.js frontend)
              ↓
         FastAPI backend (Docker / any container host)
              ↓
         Supabase (PostgreSQL + Auth + Storage)
```

## Environment Variables

### Frontend (Vercel)

| Variable | Example | Notes |
|----------|---------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://mwvwuvzvyotffuiredat.supabase.co` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `eyJ...` | Supabase anon/public key |
| `NEXT_PUBLIC_API_BASE_URL` | `https://api.kindred.dev/api/v1` | FastAPI backend base URL |
| `NEXT_PUBLIC_USE_MOCK_API` | `false` | Must be `false` in production |

**Never** expose `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_URL` as `NEXT_PUBLIC_*` — service role is server-side only.

### Backend (Docker / server)

| Variable | Example | Notes |
|----------|---------|-------|
| `SUPABASE_URL` | `https://mwvwuvzvyotffuiredat.supabase.co` | Not public |
| `SUPABASE_ANON_KEY` | `eyJ...` | Supabase anon key |
| `SUPABASE_SECRET_KEY` | `eyJ...` | Service role key (never expose) |
| `SUPABASE_JWT_SECRET` | `your-jwt-secret` | From Supabase > Settings > API |
| `ALLOWED_ORIGINS` | `https://kindred.dev,https://www.kindred.dev` | CORS origins |
| `PORT` | `8000` | Server port (default 8000) |

**DB password** (`DB_PASS`) is only used for migration scripts — never passed to the running backend.

## Backend Deployment

### Docker

```dockerfile
# Build
docker build -t kindred-api ./backend

# Run
docker run -p 8000:8000 \
  -e SUPABASE_URL=... \
  -e SUPABASE_ANON_KEY=... \
  -e SUPABASE_SECRET_KEY=... \
  -e SUPABASE_JWT_SECRET=... \
  -e ALLOWED_ORIGINS=https://kindred.dev \
  kindred-api
```

The `Dockerfile` is at `backend/Dockerfile`. It uses `python:3.12-slim`, runs as a non-root `kindred` user, and starts with 2 uvicorn workers.

### Behind a Reverse Proxy

If deploying behind nginx or a cloud load balancer, start uvicorn with `--proxy-headers` so rate limiting by IP works correctly:

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers
```

## Frontend Deployment (Vercel)

1. Connect the GitHub repository to Vercel
2. Set root directory to `.` (the repo root, not `app/`)
3. Set the environment variables above in Vercel Dashboard > Settings > Environment Variables
4. Security headers are pre-configured in `vercel.json` (CSP, X-Frame-Options, etc.)

## Database Migrations

Migrations are in `supabase/migrations/` and must be applied in numerical order. Each migration is idempotent (`create if not exists`, `do $$ begin ... exception when duplicate_object then null; end $$`).

### Applying a Migration

```powershell
$env:DB_PASS = "your-db-password"
python scratchpad/apply_phase5_membership.py
Remove-Item Env:\DB_PASS
```

Replace the script path with the appropriate migration script. The DB host is `db.mwvwuvzvyotffuiredat.supabase.co` (Supabase project `mwvwuvzvyotffuiredat`).

**Security rules**:
- `DB_PASS` is only ever set as an environment variable, cleared immediately after use
- Never write `DB_PASS` to any project file
- `backend/.env` is excluded from git via `.gitignore`

### Migration Order

| File | Phase | Contents |
|------|-------|----------|
| `202608140001_phase1_profiles_preferences.sql` | 1 | Profiles, preferences |
| `202608140002_phase2_verification_matching.sql` | 2 | Verification, introductions |
| `202608150001_member_status_triggers.sql` | 2.5 | Member status + triggers |
| `202608150002_phase3_messaging.sql` | 3 | Conversations, messages |
| `202608150003_phase3_blocks_safety.sql` | 3 | Blocks |
| `202608150004_phase4_date_planning.sql` | 4 | Date plans, venues |
| `202608150005_phase5_admin_reports.sql` | 5 | User reports, audit logs |
| `202608150006_phase5_membership.sql` | 5 | Membership, plans, beta access |

## CI/CD

`.github/workflows/ci.yml` runs on every push:

- **Backend**: `pytest tests/` (unit tests, no live DB), Docker build smoke test
- **Frontend**: `tsc --noEmit` (TypeScript), `eslint` (lint)

Live DB integration tests (`KINDRED_E2E=1`) are not run in CI — they require Supabase credentials and should be run manually before major releases.

## Security Headers

`vercel.json` sets these headers on all frontend responses:

- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Content-Security-Policy: default-src 'self'; ...`

## Rate Limiting

Sensitive backend endpoints have sliding-window rate limits (in-process for beta, upgrade to Redis for scale):

| Endpoint | Limit |
|----------|-------|
| `POST /api/v1/reports` | 10 requests/hour per IP |
| `POST /api/v1/verification/start` | 5 requests/hour per IP |

## Logging

Structured JSON logging is enabled in the backend. Every request gets a `correlation_id` (from `X-Correlation-ID` request header or auto-generated UUID). Logs include:

```json
{"time":"...", "level":"INFO", "correlation_id":"...", "message":"request_start method=POST path=/api/v1/reports"}
```

The `X-Correlation-ID` header is echoed back on every response.
