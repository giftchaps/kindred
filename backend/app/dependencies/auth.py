import os
from dataclasses import dataclass
from typing import Annotated, Any
from functools import lru_cache

import jwt
import httpx
from fastapi import HTTPException, Header, status
from app.config import settings


@dataclass
class AuthUser:
    id: str
    email: str
    token: str          # raw access token, forwarded to user-scoped DB client
    role: str = "authenticated"


@lru_cache(maxsize=1)
def _fetch_jwks() -> list[dict[str, Any]]:
    """Fetch all Supabase JWKS keys (cached per process)."""
    supabase_url = (settings.supabase_url or os.getenv("SUPABASE_URL", "")).rstrip("/")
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
            return keys
    except Exception as exc:
        raise RuntimeError(f"Failed to fetch Supabase JWKS: {exc}") from exc


def _get_public_key(kid: str | None, alg: str) -> Any:
    """Return the public key object for the given kid/alg from the cached JWKS."""
    try:
        keys = _fetch_jwks()
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "JWKS_ERROR", "message": str(exc)}},
        )

    # Find matching key by kid; fall back to first key if kid not provided
    jwks_key = keys[0]
    if kid:
        for k in keys:
            if k.get("kid") == kid:
                jwks_key = k
                break

    key_alg = jwks_key.get("alg", alg)
    if key_alg.startswith("RS"):
        from jwt.algorithms import RSAAlgorithm
        return RSAAlgorithm.from_jwk(jwks_key)
    elif key_alg.startswith("ES"):
        from jwt.algorithms import ECAlgorithm
        return ECAlgorithm.from_jwk(jwks_key)
    else:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "JWKS_ERROR", "message": f"Unsupported key algorithm: {key_alg}"}},
        )


async def get_authenticated_user(
    authorization: Annotated[str | None, Header(alias="Authorization")] = None,
) -> AuthUser:
    """Cryptographically verify the Supabase JWT and return the authenticated user.

    Supports both RS256 and ES256 tokens (Supabase migrated to ES256).
    Identity is always derived from the verified 'sub' claim — never client input.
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

    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "INVALID_TOKEN", "message": "Malformed token"}},
        )

    # Peek at the unverified header to extract kid and alg so we can select the right key
    try:
        unverified_header = jwt.get_unverified_header(token)
    except jwt.DecodeError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "INVALID_TOKEN", "message": "Malformed token header"}},
        )

    token_kid = unverified_header.get("kid")
    token_alg = unverified_header.get("alg", "ES256")

    supabase_url = (settings.supabase_url or os.getenv("SUPABASE_URL", "")).rstrip("/")
    expected_issuer = f"{supabase_url}/auth/v1"

    try:
        public_key = _get_public_key(token_kid, token_alg)

        decoded = jwt.decode(
            token,
            public_key,
            algorithms=["RS256", "ES256"],
            issuer=expected_issuer,
            options={
                "verify_exp": True,
                "verify_iss": True,
                "verify_aud": False,
                "require": ["sub", "exp", "iss"],
            },
        )

        user_id: str | None = decoded.get("sub")
        if not user_id:
            raise jwt.InvalidTokenError("Missing 'sub' claim")

        email: str = decoded.get("email", "")

        # Role is stored in app_metadata by Supabase custom claims
        app_metadata: dict = decoded.get("app_metadata") or {}
        role: str = app_metadata.get("role") or decoded.get("role") or "authenticated"

        return AuthUser(id=user_id, email=email, token=token, role=role)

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
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": {"code": "TOKEN_ERROR", "message": "Token verification failed"}},
        )
