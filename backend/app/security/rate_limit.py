"""In-memory sliding-window rate limiting (single instance; move to Postgres/Redis to scale out).

Identity rules (Phase 0 hardening):
  * The global limiter keys on the client address only. It never trusts the Authorization header
    (previously, sending a different random header per request created a fresh bucket each time).
    Behind a reverse proxy, run uvicorn with --proxy-headers and set FORWARDED_ALLOW_IPS to the proxy
    address so request.client.host is the real client. Raw X-Forwarded-For is not read here.
  * The AI limiter runs after authentication and keys on the verified user id.
"""

import time
from collections import defaultdict, deque

from fastapi import Depends, HTTPException, Request

from app.auth import CurrentUser, get_current_user
from app.config import get_settings

_hits: dict[str, deque[float]] = defaultdict(deque)
_MAX_KEYS = 20000


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _check(key: str, limit: int, window: float = 60.0) -> None:
    now = time.monotonic()
    q = _hits[key]
    while q and q[0] <= now - window:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(429, "Too many requests — please slow down", headers={"Retry-After": str(int(window))})
    q.append(now)
    if len(_hits) > _MAX_KEYS:
        # drop idle buckets rather than resetting everyone
        for k in [k for k, v in _hits.items() if not v or v[-1] <= now - window]:
            _hits.pop(k, None)


async def rate_limit(request: Request) -> None:
    _check("ip:" + _client_ip(request), get_settings().rate_limit_per_minute)


async def ai_rate_limit(user: CurrentUser = Depends(get_current_user)) -> None:
    _check("ai:" + user.id, get_settings().ai_rate_limit_per_minute)


def reset() -> None:
    """Test helper."""
    _hits.clear()
