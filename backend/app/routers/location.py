"""Device location endpoint.

Receives a GPS fix from the member's device and stores it on their profile row.
Coordinates are stored server-side ONLY — they are never returned to other members.
Match profiles expose only a derived "City • about X km away" string.

Authorization:
  - Must be authenticated.
  - user_id is always taken from the verified JWT sub claim, never from the payload.
  - Uses a user-scoped Supabase client so RLS enforces ownership at the DB level.

Rate: 60 requests / hour per user (location refreshes once on app open, not continuously).
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from postgrest.exceptions import APIError as PostgRESTError
from pydantic import BaseModel, ConfigDict, Field

from app.dependencies.auth import AuthUser, get_authenticated_user
from app.rate_limit import limiter
from app.supabase_client import create_user_scoped_client

router = APIRouter(prefix="/api/v1/location", tags=["location"])


class LocationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    accuracy_m: float | None = Field(default=None, ge=0.0, le=50_000.0)


@router.put("", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("60/hour")
def update_location(
    request: Request,
    payload: LocationUpdate,
    current_user: AuthUser = Depends(get_authenticated_user),
) -> None:
    """Store the member's latest device GPS fix.

    Called once on app open / return from background. Not polled continuously.
    Returns 204 No Content — raw coordinates are never echoed back.
    """
    client = create_user_scoped_client(current_user.token)

    update_data = {
        "latitude": payload.latitude,
        "longitude": payload.longitude,
        "location_updated_at": datetime.now(timezone.utc).isoformat(),
        "location_source": "device",
    }
    if payload.accuracy_m is not None:
        update_data["location_accuracy_m"] = payload.accuracy_m

    try:
        client.table("profiles").update(update_data).eq("user_id", current_user.id).execute()
    except PostgRESTError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "LOCATION_SAVE_FAILED", "message": str(exc)}},
        ) from exc
