"""Authentication: verify Supabase access tokens and load the caller's role."""

import hashlib
import time
from dataclasses import dataclass

from fastapi import Depends, Header, HTTPException, status

from app.db import get_db


@dataclass
class CurrentUser:
    id: str
    email: str | None
    role: str

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"


_CACHE_TTL = 60
_cache: dict[str, tuple[float, CurrentUser]] = {}


async def get_current_user(authorization: str | None = Header(default=None)) -> CurrentUser:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
    token = authorization.split(" ", 1)[1].strip()
    key = hashlib.sha256(token.encode()).hexdigest()

    cached = _cache.get(key)
    if cached and cached[0] > time.time():
        return cached[1]

    db = await get_db()
    try:
        resp = await db.auth.get_user(token)
    except Exception:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session") from None
    if not resp or not resp.user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session")

    profile = (
        await db.table("profiles").select("role").eq("id", resp.user.id).maybe_single().execute()
    )
    role = (profile.data or {}).get("role", "member") if profile else "member"
    user = CurrentUser(id=resp.user.id, email=resp.user.email, role=role)

    if len(_cache) > 5000:
        _cache.clear()
    _cache[key] = (time.time() + _CACHE_TTL, user)
    return user


async def require_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if not user.is_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin access required")
    return user
