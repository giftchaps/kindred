import os
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, Header, status


@dataclass
class AuthUser:
    id: str
    email: str
    role: str = "authenticated"


async def get_authenticated_user(
    authorization: Annotated[str | None, Header(alias="Authorization")] = None,
) -> AuthUser:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail={"error": {"code": "AUTH_REQUIRED", "message": "Authentication required"}})

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail={"error": {"code": "AUTH_REQUIRED", "message": "Authentication required"}})

    # Phase 1 accepts a Supabase-style token from the trusted gateway layer.
    # The real runtime should validate JWT signature and claim set via Supabase JWKS.
    if os.getenv("ALLOW_DEMO_TOKENS", "false").lower() == "true":
        if token == "demo-token":
            return AuthUser(id="11111111-1111-4111-8111-111111111111", email="demo@kindred.test", role="authenticated")

    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail={"error": {"code": "INVALID_TOKEN", "message": "Invalid or expired token"}})
