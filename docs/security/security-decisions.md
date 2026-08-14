# Security decisions

## Supabase Auth
Supabase Auth is the identity system for the product. FastAPI validates the bearer token and uses the validated `sub` claim as the canonical user identity. The app never creates a second password-based auth system inside the application database.

## FastAPI
FastAPI remains the trusted application boundary. It enforces request validation, authorization, and business rules before interacting with the Supabase data layer.

## Database ownership model
User-owned tables reference `auth.users(id)` and enforce RLS with `auth.uid() = user_id`. This provides defense in depth against direct cross-user access.

## Privileged access
The service-role key remains server-side only. It is not used for ordinary profile or preference CRUD during Phase 1.

## Privacy model
Private, match-visible, and admin-only data remain separate. Match-facing responses hide private details such as email, phone, exact home location, and moderation data.
