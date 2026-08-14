# Authorization matrix

## Roles
- Anonymous
- Authenticated member
- Admin (future)

## Phase 1 resource access

| Resource | Anonymous | Authenticated Member | Admin |
|---|---|---|---|
| GET /health | Allow | Allow | Allow |
| GET /api/v1/me | Deny | Allow for self | Allow |
| GET /api/v1/profile | Deny | Allow for self | Allow |
| PUT /api/v1/profile | Deny | Allow for self | Allow |
| GET /api/v1/preferences | Deny | Allow for self | Allow |
| PUT /api/v1/preferences | Deny | Allow for self | Allow |
| GET /api/v1/profile for another user | Deny | Deny | Allow (future admin policy) |
| GET /api/v1/preferences for another user | Deny | Deny | Allow (future admin policy) |

## Security rule
The authenticated subject is always derived from the validated Supabase token and never from a client-supplied user id.
