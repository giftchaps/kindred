import os
from dataclasses import dataclass, field
from typing import Annotated, Any
from functools import lru_cache

import jwt
import httpx
from fastapi import Depends, HTTPException, Header, status


@dataclass
class AuthUser:
    id: str
    email: str
    token: str          # raw access token, forwarded to user-scoped DB client
    role: str = "authenticated"


# JWKS is cached indefinitely per process. A restart clears it, which is
# correct — new keys take effect on next deploy.
@lru_cache(maxsize=1)
def _fetch_jwks() -> dict[str, Any]:
    """Fetch Supabase JWKS and return the first (active) key."""
    supabase_url = os.getenv("SUPABASE_URL", "").rstrip("/")
    if not supabase_url:
        raise RuntimeError("SUPABASE_URL not configured")

    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.get(f"{supabase_url}/auth/v1/.well-known/jwks.json")
            response.raise_for_status()
            jwks = response.json()
            keys = jwks.get("keys", [])
            if not keys:
                raise ValueError("No keys found in Supabase JWKS")
            return keys[0]
    except Exception as exc:
        raise RuntimeError(f"Failed to fetch Supabase JWKS: {exc}") from exc


def _get_public_key() -> Any:
    """Return the RSA public key object from Supabase JWKS (cached)."""
    try:
        jwks_key = _fetch_jwks()
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "JWKS_ERROR", "message": str(exc)}},
        )

    from jwt.algorithms import RSAAlgorithm
    return RSAAlgorithm.from_jwk(jwks_key)


async def get_authenticated_user(
    authorization: Annotated[str | None, Header(alias="Authorization")] = None,
) -> AuthUser:
    """Cryptographically verify the Supabase JWT and return the authenticated user.

    Steps:
    1. Validate Bearer token format.
    2. Fetch Supabase JWKS (cached per process).
    3. Verify RSA signature.
    4. Validate expiration, issuer.
    5. Extract user UUID from ``sub`` claim — this is the identity; never trust client input.
    6. Return ``AuthUser`` carrying the raw token so route handlers can construct
       a user-scoped database client for RLS enforcement.
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "AUTH_REQUIRED", "message": "Authentication required"}},
        )

    token = authorization[len("Bearer "):].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "AUTH_REQUIRED", "message": "Empty Bearer token"}},
        )

    # Pre-check: if the token isn't structurally a JWT at all, reject immediately
    # without hitting the JWKS endpoint. Real JWTs have three dot-separated parts.
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "INVALID_TOKEN", "message": "Malformed token"}},
        )

    supabase_url = os.getenv("SUPABASE_URL", "").rstrip("/")
    expected_issuer = f"{supabase_url}/auth/v1"

    try:
        public_key = _get_public_key()

        decoded = jwt.decode(
            token,
            public_key,
            algorithms=["RS256"],
            issuer=expected_issuer,
            options={
                "verify_exp": True,
                "verify_iss": True,
                "require": ["sub", "exp", "iss"],
            },
        )

        user_id: str | None = decoded.get("sub")
        if not user_id:
            raise jwt.InvalidTokenError("Missing 'sub' claim")

        email: str = decoded.get("email", "")

        return AuthUser(id=user_id, email=email, token=token)

    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "TOKEN_EXPIRED", "message": "Token has expired"}},
        )
    except jwt.InvalidSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "INVALID_SIGNATURE", "message": "Invalid token signature"}},
        )
    except jwt.MissingRequiredClaimError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "INVALID_TOKEN", "message": f"Missing claim: {exc}"}},
        )
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "INVALID_TOKEN", "message": str(exc)}},
        )
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "TOKEN_ERROR", "message": "Token verification failed"}},
        )
