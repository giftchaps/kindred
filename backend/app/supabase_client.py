"""Supabase client factory for FastAPI.

Security model:
- User-scoped operations (profile, preferences, owned data): use ``create_user_scoped_client``
  which sets the user's JWT so PostgreSQL RLS evaluates ``auth.uid()`` correctly.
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


def create_user_scoped_client(access_token: str) -> Client:
    """Return a Supabase client with the user's JWT set as the auth header.

    This ensures every PostgREST request executes with the user's security
    context so PostgreSQL RLS can evaluate ``auth.uid()`` against ``user_id``
    columns.  Without this, RLS policies based on ``auth.uid()`` would see
    the anon role and block all access.

    Args:
        access_token: The Supabase JWT access token from the authenticated user.

    Returns:
        A Supabase client configured with the user's authorization context.
    """
    client = get_supabase_client()
    # Set the JWT on the PostgREST sub-client so every query carries it.
    client.postgrest.auth(access_token)
    return client
