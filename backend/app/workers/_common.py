"""Shared worker plumbing: config validation, DB check, heartbeat, signal handling."""

from __future__ import annotations

import asyncio
import signal
import sys

from app.config import get_settings
from app.db import get_db
from app.logging_utils import logger


def fail_fast(service: str) -> None:
    problems = get_settings().problems(service)
    if problems:
        for p in problems:
            logger.error(f"[{service}] configuration: {p}")
        sys.exit(2)


async def check_database() -> bool:
    try:
        db = await get_db()
        await db.table("opportunity_categories").select("name").limit(1).execute()
        await db.rpc("acquire_worker_lease", {"lease_name": "healthcheck", "holder": "healthcheck",
                                             "ttl_seconds": 1}).execute()
        return True
    except Exception as exc:  # noqa: BLE001
        logger.error(f"database check failed: {type(exc).__name__}")
        return False


async def heartbeat(name: str, worker_id: str, ttl: int = 90) -> None:
    db = await get_db()
    await db.rpc("acquire_worker_lease", {"lease_name": f"heartbeat:{name}:{worker_id}", "holder": worker_id,
                                         "ttl_seconds": ttl}).execute()


def install_stop_event() -> asyncio.Event:
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except (NotImplementedError, RuntimeError):  # Windows event loops
            signal.signal(sig, lambda *_: loop.call_soon_threadsafe(stop.set))
    return stop


def run_check(service: str) -> None:
    fail_fast(service)
    ok = asyncio.run(check_database())
    print(f"{service}: {'ok' if ok else 'database unavailable'}")
    sys.exit(0 if ok else 1)
