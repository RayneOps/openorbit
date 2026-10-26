"""APScheduler wiring. Jobs are defined in app/jobs.py and intervals come from settings, so the
scheduler can later be swapped for a queue/worker system without touching job logic."""

import time
from datetime import datetime, timezone

from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.config import get_settings
from app.db import NotConfiguredError, get_db
from app.jobs import JOBS
from app.logging_utils import log_event

scheduler = AsyncIOScheduler(timezone="UTC")


async def run_job(name: str) -> dict:
    fn, interval_attr = JOBS[name]
    started = time.monotonic()
    status, error, result = "success", None, {}
    try:
        result = await fn() or {}
    except NotConfiguredError as exc:
        status, error = "not_configured", str(exc)
    except Exception as exc:  # noqa: BLE001
        status, error = "failed", str(exc)
        await log_event("scheduler", "error", "job_failed", f"{name}: {exc}")
    duration = int((time.monotonic() - started) * 1000)
    try:
        db = await get_db()
        job = scheduler.get_job(name)
        await db.table("scheduler_jobs").upsert({
            "job_name": name,
            "interval_minutes": getattr(get_settings(), interval_attr),
            "last_run_at": datetime.now(timezone.utc).isoformat(),
            "last_status": status,
            "last_duration_ms": duration,
            "last_error": (error or "")[:2000] or None,
            "next_run_at": job.next_run_time.isoformat() if job and job.next_run_time else None,
        }).execute()
    except Exception:  # noqa: BLE001
        pass
    return {"job": name, "status": status, "duration_ms": duration, "error": error, "result": result}


def start_scheduler() -> None:
    settings = get_settings()
    if not settings.scheduler_enabled or scheduler.running:
        return
    for name, (_, interval_attr) in JOBS.items():
        minutes = getattr(settings, interval_attr)
        scheduler.add_job(run_job, "interval", minutes=minutes, args=[name], id=name, max_instances=1,
                          coalesce=True, misfire_grace_time=300, replace_existing=True)
    scheduler.start()


def shutdown_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)


def scheduler_status() -> list[dict]:
    return [{"job": j.id, "next_run": j.next_run_time.isoformat() if j.next_run_time else None}
            for j in scheduler.get_jobs()]
