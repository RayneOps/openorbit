"""In-memory sliding-window rate limiting. Adequate for a single backend instance; swap for
Redis when scaling horizontally."""

import hashlib
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from app.config import get_settings

_hits: dict[str, deque[float]] = defaultdict(deque)


def _identity(request: Request) -> str:
    auth = request.headers.get("authorization")
    if auth:
        return "u:" + hashlib.sha256(auth.encode()).hexdigest()[:24]
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return "ip:" + (forwarded or (request.client.host if request.client else "unknown"))


def _check(key: str, limit: int, window: float = 60.0) -> None:
    now = time.monotonic()
    q = _hits[key]
    while q and q[0] <= now - window:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(429, "Too many requests — please slow down", headers={"Retry-After": str(int(window))})
    q.append(now)
    if len(_hits) > 20000:
        _hits.clear()


async def rate_limit(request: Request) -> None:
    _check("g:" + _identity(request), get_settings().rate_limit_per_minute)


async def ai_rate_limit(request: Request) -> None:
    _check("ai:" + _identity(request), get_settings().ai_rate_limit_per_minute)
