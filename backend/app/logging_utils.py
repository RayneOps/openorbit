"""Structured logging to stdout and to the system_logs table. Never logs secrets."""

import logging
import re
from typing import Any

logger = logging.getLogger("rayneops")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

_SECRET_PATTERNS = [
    re.compile(r"(key|token|secret|password|authorization)[\"']?\s*[:=]\s*[\"']?[^\s\"',]+", re.I),
    re.compile(r"AIza[0-9A-Za-z_\-]{20,}"),         # Google API keys
    re.compile(r"eyJ[0-9A-Za-z_\-]+\.[0-9A-Za-z_\-]+\.[0-9A-Za-z_\-]+"),  # JWTs
]


def redact(text: str) -> str:
    for pattern in _SECRET_PATTERNS:
        text = pattern.sub("[REDACTED]", text)
    return text


def _clean_context(context: dict[str, Any]) -> dict[str, Any]:
    cleaned: dict[str, Any] = {}
    for k, v in context.items():
        if any(s in k.lower() for s in ("key", "token", "secret", "password")):
            continue
        cleaned[k] = redact(v) if isinstance(v, str) else v
    return cleaned


async def log_event(component: str, level: str, event: str, message: str, **context: Any) -> None:
    """Log to stdout and persist to system_logs. Persistence failures never raise."""
    message = redact(message)[:4000]
    ctx = _clean_context(context)
    getattr(logger, level if level != "warning" else "warning")(f"[{component}] {event}: {message} {ctx or ''}")
    if level == "debug":
        return
    try:
        from app.db import get_db

        db = await get_db()
        await db.table("system_logs").insert(
            {"component": component, "level": level, "event": event, "message": message, "context": ctx}
        ).execute()
    except Exception as exc:  # noqa: BLE001 — logging must not break callers
        logger.warning(f"could not persist log: {exc}")
