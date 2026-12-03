"""Jobs worker: scheduled jobs (crawl, process, verify, monitors, notifications) + agent task runner.

    python -m app.workers.jobs_worker           run
    python -m app.workers.jobs_worker --check   validate config + DB, exit 0/1

Safe to run more than one instance: scheduled jobs are protected by per-job database leases and
agent tasks are claimed atomically. Recommended: one instance.
"""

from __future__ import annotations

import asyncio
import sys

from app.agents import runtime
from app.config import get_settings
from app.logging_utils import log_event, logger
from app.scheduler import shutdown_scheduler, start_scheduler
from app.workers._common import fail_fast, heartbeat, install_stop_event, run_check


async def main() -> None:
    fail_fast("jobs")
    settings = get_settings()
    stop = install_stop_event()
    if settings.scheduler_enabled:
        start_scheduler()
    else:
        logger.warning("SCHEDULER_ENABLED=false: only agent tasks will run")
    await log_event("worker", "info", "jobs_worker_started", f"worker={runtime.WORKER_ID}")
    try:
        while not stop.is_set():
            try:
                await runtime.run_worker_tick()
                await heartbeat("jobs", runtime.WORKER_ID)
            except Exception as exc:  # noqa: BLE001 — keep the worker alive; the DB may be briefly unreachable
                logger.error(f"jobs worker tick failed: {type(exc).__name__}: {exc}")
            try:
                await asyncio.wait_for(stop.wait(), timeout=settings.agent_worker_poll_seconds)
            except asyncio.TimeoutError:
                pass
    finally:
        shutdown_scheduler()
        await runtime.drain(timeout=20)  # unfinished tasks keep their lease and are recovered later
        await log_event("worker", "info", "jobs_worker_stopped", f"worker={runtime.WORKER_ID}")


if __name__ == "__main__":
    if "--check" in sys.argv:
        run_check("jobs")
    asyncio.run(main())
