# Security Decisions — Phase 1 Architecture

## 1. Supabase Auth as Identity System

**Decision**: Use Supabase Auth as the sole identity provider.

**Why**:
- Avoids building a second password/session system
- Handles password reset, email verification, MFA natively
- Session lifecycle managed automatically
- Reduces attack surface (fewer custom auth mechanisms)

**Implementation**:
- Frontend: Real Supabase Auth via `@supabase/ssr`
- Backend: Validates JWT signature using Supabase JWKS
- No mock authentication in production
- User identity always derived from verified JWT `sub` claim

**Never**:
- Creating custom user/password tables
- Building application-level token generation
- Accepting unverified tokens
- Trusting client-supplied user IDs

## 2. FastAPI as Trusted Boundary

**Decision**: FastAPI is the application layer between frontend and database.

**Why**:
- Validates all requests (schema, authorization)
- Enforces business rules
- Converts generic database queries into domain operations
- Prevents direct client-to-database access

**Responsibilities**:
- Receive JWT in Authorization header
- Verify JWT signature cryptographically
- Extract authenticated user identity
- Validate request payload with Pydantic
- Perform authorization checks
- Execute database operations with user context
- Return domain-shaped responses

**Never**:
- Skipping JWT verification
- Accepting unverified identities
- Allowing raw database access from frontend
- Bypassing business rules

## 3. Database Ownership Model

**Decision**: User-owned tables reference `auth.users(id)` and enforce RLS with `auth.uid() = user_id`.

**Why**:
- Defense in depth — RLS enforces at database level
- Survives application bugs (app can't accidentally expose data)
- Integrates with Supabase Auth identity
- Prevents privilege escalation at data layer
- Auditable in PostgreSQL logs

**Implementation**:
```sql
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  ...
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Profiles are readable by owner only"
  ON public.profiles
  FOR SELECT
  USING (auth.uid() = user_id);

-- Similar policies for INSERT, UPDATE
```

**Guarantees**:
- PostgreSQL function `auth.uid()` returns JWT's `sub` (user UUID)
- Queries automatically filtered by ownership
- No bypass possible without compromising PostgreSQL itself

## 4. PublishableKey Model (Not Service-Role)

**Decision**: User profile/preference operations use Supabase publishable key, never service-role key.

**Why**:
- Publishable key is safe (only allows authenticated operations via RLS)
- Service-role key is dangerous (bypasses RLS)
- Keeps privilege boundaries clear
- Forces application to trust RLS, not bypass it

**Current Use**:
- Phase 1 user profile/preference CRUD uses publishable key
- All operations filtered by RLS
- Database is the enforcement layer

**Future Use**:
- Service-role key reserved for admin/system operations
- Verification provider integration
- Analytics and reporting

**Never in Phase 1**:
- Service-role key in application logic for user operations
- Assuming RLS might not work (it does)
- Hardcoding user IDs in queries (identity from JWT only)

## 5. JWT Verification Strategy

**Decision**: Cryptographically verify Supabase JWT using JWKS.

**Why**:
- Prevents forged tokens
- Verifies Supabase signed the token
- Checks expiration
- Validates issuer claim
- No single point of failure (JWKS cached, rotates automatically)

**Implementation**:
```python
# Fetch JWKS from Supabase
response = client.get(f"{supabase_url}/auth/v1/.well-known/jwks.json")
jwks = response.json()
public_key = RSAAlgorithm.from_jwk(jwks["keys"][0])

# Verify JWT
decoded = jwt.decode(
    token,
    public_key,
    algorithms=["RS256"],
    issuer=f"{supabase_url}/auth/v1",
    options={"verify_exp": True},
)
user_id = decoded["sub"]
```

**Never**:
- Decoding JWT without verification
- Trusting `aud` or `iss` without verifying signature
- Accepting expired tokens
- Hard-coding public keys (use JWKS rotation)

## 6. No Privilege Escalation via Request Payload

**Decision**: Request schemas reject admin/privileged fields.

**Why**:
- Even if application code is buggy, schema validation prevents setting `is_admin`, `verification_status`, `trust_score`
- Database schema doesn't include these fields for user tables
- Double defense (schema + database)

**Implementation**:
```python
class ProfileUpdate(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    country: str | None = None
    # ... user-editable fields only
    # NO is_admin, verification_status, trust_score, etc.
```

**Database Level**:
- Tables literally don't have columns for privileged fields
- `ALTER TABLE ONLY` ensures no one can add them without migration

## 7. User Context Propagation to Database

**Decision**: FastAPI sends user's JWT to Supabase for every request, enabling RLS evaluation.

**Why**:
- RLS `auth.uid()` resolves to the authenticated user
- Database sees who is making the request
- Prevents queries from executing "as nobody"

**Flow**:
```
FastAPI receives:
  Authorization: Bearer <user_jwt>

FastAPI verifies JWT, extracts user UUID

FastAPI sends to Supabase:
  Authorization: Bearer <user_jwt>

Supabase/PostgreSQL:
  auth.uid() = <user_uuid>
  
RLS Policy:
  USING (auth.uid() = user_id)
  
Result:
  Only user's own records returned
```

**Never**:
- Making queries without the user's JWT
- Using a different identity
- Hardcoding user IDs in query filters (let RLS do it)

## 8. CORS is Explicit

**Decision**: CORS allows only the configured frontend URL.

**Why**:
- Prevents requests from untrusted origins
- Even if someone steals a token, requests from wrong origin are blocked
- Configurable per environment

**Implementation**:
```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],  # http://localhost:3000
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["*"],
)
```

## 9. Secrets Never in Git or Browser

**Decision**: Private keys and service-role credentials never committed or exposed to browser.

**Why**:
- Prevents credential leakage
- Service-role key could bypass RLS if exposed
- Credentials are rotating/revocable if leaked

**Policy**:
- `.env` never committed (in `.gitignore`)
- `.env.local` never committed (development only)
- `NEXT_PUBLIC_*` contains only publishable config
- Backend reads from `.env` at startup

**Audit**:
Run before committing:
```bash
git diff --cached | grep -i "supabase_service_role_key\|service_role\|secret"
```

## 10. No Mixed Authentication Models

**Decision**: Don't combine mock auth + real auth.

**Why**:
- Confusion about which is active
- Risk of accidentally using mock in production
- Testing false positives

**Implementation**:
- `NEXT_PUBLIC_USE_MOCK_API=false` disables all mocks
- Real auth is the only option in production
- Development can use mocks only if explicitly flagged and isolated

## Privacy Model (Future)

**Note**: Implemented in endpoints but not yet used by matching:

- **Private Data** — Email, phone, exact location (hidden from matches)
- **Match-Visible Data** — Name, age, city, interests, values (shown to matches)
- **Admin-Only Data** — Verification status, reports, account status (hidden from users)

Endpoints will eventually filter responses based on requester relationship to target user.

## Audit & Logging

**Future**:
- PostgreSQL `pgaudit` extension for sensitive operations
- FastAPI request/response logging (excluding tokens)
- Supabase Auth logs for authentication events
- Alert on suspicious patterns (too many failed auth attempts, etc.)

## Known Attacks & Mitigations

| Attack | Layer 1: Frontend | Layer 2: FastAPI | Layer 3: Database | Result |
|--------|------------------|-----------------|-------------------|--------|
| Forged JWT | — | Signature verification fails | — | Rejected (401) |
| Expired JWT | — | Token check fails | — | Rejected (401) |
| Cross-user access | JWT scoped to user | User context enforced | RLS filters results | Prevented |
| Privilege escalation | N/A | Schema rejects privileged fields | Table columns don't exist | Prevented |
| Token theft + reuse | HTTP-only cookie | Any origin denied by CORS | — | Blocked by CORS |
| CSRF | (POST has CORS) | CORS origin check | — | Blocked by CORS |
| SQL injection | N/A | Pydantic validates input | Prepared statements | Prevented |
| API bypass | (needs valid JWT) | Validates every request | RLS applies to all | Prevented |

## Conclusion

Phase 1 security is built on three principles:

1. **Verified identity** — JWT signature + JWKS verify user is who they claim
2. **User context propagation** — Database requests carry authenticated user's JWT
3. **Enforcement at multiple layers** — Application + database both check ownership

This prevents:
- Impersonation (forged tokens rejected)
- Cross-user access (RLS + application checks)
- Privilege escalation (schema + validation)
- Credential exposure (secrets server-side only)

