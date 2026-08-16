"""Supabase client factory for FastAPI.

Security model:
- User-scoped operations (profile, preferences, owned data): use ``create_user_scoped_client``
  which authenticates with the service role key (so PostgREST trusts the connection) but
  sets the user's JWT via the Authorization header so PostgreSQL RLS evaluates
  ``auth.uid()`` correctly. FastAPI has already verified the JWT before this point.
- System-level operations (admin, matching engine, service tasks): use
  ``get_service_client`` (service-role key, never exposed to frontend).
"""

from supabase import create_client, Client
from app.config import settings


def get_supabase_client() -> Client:
    """Return a Supabase client using the publishable (anon) key.

    Suitable only for operations that do not require user-scoped RLS.
    For user-owned data, use ``create_user_scoped_client`` instead.
    """
    return create_client(
        supabase_url=settings.supabase_url,
        supabase_key=settings.supabase_publishable_key,
    )


def get_service_client() -> Client:
    """Return a Supabase client using the service role key.

    Bypasses RLS entirely — use only for admin/system operations where
    the service role has been deliberately granted access.
    """
    return create_client(
        supabase_url=settings.supabase_url,
        supabase_key=settings.supabase_secret_key,
    )


def create_user_scoped_client(access_token: str) -> Client:
    """Return a Supabase client scoped to a specific user for RLS enforcement.

    Uses the service role key so PostgREST accepts the connection (avoiding
    PGRST301 JWT cryptographic failures with ES256 tokens on the anon key),
    then sets the user's JWT as the Authorization context so PostgreSQL RLS
    evaluates ``auth.uid()`` against ``user_id`` columns correctly.

    FastAPI has already cryptographically verified the access_token before
    this function is called, so forwarding it to PostgREST is safe.

    Args:
        access_token: The Supabase JWT access token from the authenticated user.

    Returns:
        A Supabase client configured with the user's authorization context.
    """
    client = create_client(
        supabase_url=settings.supabase_url,
        supabase_key=settings.supabase_secret_key,
    )
    # Set the user's JWT so RLS policies see the correct auth.uid().
    client.postgrest.auth(access_token)
    return client
