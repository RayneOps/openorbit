"""Structured logging to stdout and to the system_logs table. Never logs secrets."""

import logging
import re
from typing import Any

logger = logging.getLogger("openorbit")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
# httpx/httpcore log every request URL at INFO. Telegram Bot API URLs contain the bot token
# (https://api.telegram.org/bot<token>/...), so these loggers must stay at WARNING.
for _noisy in ("httpx", "httpcore", "hpack", "urllib3"):
    logging.getLogger(_noisy).setLevel(logging.WARNING)

_SECRET_PATTERNS = [
    re.compile(r"bot\d{6,12}:[A-Za-z0-9_\-]{30,}"),                       # Telegram bot token in URLs
    re.compile(r"\b\d{6,12}:AA[A-Za-z0-9_\-]{30,}\b"),                   # bare Telegram bot token
    re.compile(r"nvapi-[A-Za-z0-9_\-]{20,}"),                            # NVIDIA API keys
    re.compile(r"sb_(secret|publishable)_[A-Za-z0-9_\-]{10,}"),          # Supabase keys
    re.compile(r"(?i)bearer\s+[A-Za-z0-9._\-]{16,}"),                    # before the generic rule below
    re.compile(r"(key|token|secret|password|authorization)[\"']?\s*[:=]\s*[\"']?[^\s\"',]+", re.I),
    re.compile(r"AIza[0-9A-Za-z_\-]{20,}"),                              # Google API keys
    re.compile(r"eyJ[0-9A-Za-z_\-]+\.[0-9A-Za-z_\-]+\.[0-9A-Za-z_\-]+"),  # JWTs
]


def redact(text: str) -> str:
    text = str(text)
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
