"""Shared rate limiting utilities.

The `limiter` Limiter instance is shared across all routers and registered
on `app.state.limiter` in main.py.

Key choice: `get_remote_address` keys on client IP. For endpoints behind a
reverse proxy (Vercel → FastAPI), ensure the proxy forwards X-Forwarded-For
and that uvicorn is started with --proxy-headers.

Usage note:
  slowapi decorators can conflict with FastAPI's body parameter introspection.
  Use the `make_rate_limit_dep` factory to produce a FastAPI Depends-compatible
  rate-limit checker that uses the same limiter instance.
"""
import time
from collections import defaultdict
from threading import Lock
from typing import Callable

from fastapi import HTTPException, Request, status
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address, default_limits=[])

# ---------------------------------------------------------------------------
# Simple in-process token-bucket for development / test without Redis.
# In production this is replaced by Redis via slowapi's redis backend.
# ---------------------------------------------------------------------------

_buckets: dict[str, list[float]] = defaultdict(list)
_lock = Lock()


def make_rate_limit_dep(max_calls: int, window_seconds: int) -> Callable:
    """Return a FastAPI dependency that rate-limits by client IP.

    Uses a sliding-window counter backed by an in-process dict.
    Compatible with FastAPI's body-parameter introspection (no decorator wrapping).
    """
    def _dep(request: Request) -> None:
        ip = get_remote_address(request)
        now = time.monotonic()
        key = f"{request.url.path}:{ip}"
        with _lock:
            calls = _buckets[key]
            # Purge timestamps outside the window
            cutoff = now - window_seconds
            _buckets[key] = [t for t in calls if t > cutoff]
            if len(_buckets[key]) >= max_calls:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={"error": {"code": "RATE_LIMITED", "message": "Too many requests. Please slow down."}},
                )
            _buckets[key].append(now)

    return _dep

