"""APScheduler wiring. Jobs are defined in app/jobs.py and intervals come from settings.

Exactly-once per interval across processes: before running, each job takes a database lease
(`acquire_worker_lease('job:<name>')`) that lasts slightly less than its interval. A second jobs worker,
or an API started with API_RUN_SCHEDULER=true, therefore skips jobs another instance already ran.
Manual runs from the admin API (force=True) bypass the lease.
"""

import time
from datetime import datetime, timezone

from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.config import get_settings
from app.db import NotConfiguredError, get_db
from app.jobs import JOBS
from app.logging_utils import log_event

scheduler = AsyncIOScheduler(timezone="UTC")


async def _acquire_job_lease(name: str, interval_minutes: int) -> bool:
    from app.agents.runtime import WORKER_ID

    ttl = max(60, int(interval_minutes) * 60 - 30)
    db = await get_db()
    res = await db.rpc("acquire_worker_lease", {"lease_name": f"job:{name}", "holder": WORKER_ID,
                                               "ttl_seconds": ttl}).execute()
    return bool(res.data)


async def run_job(name: str, force: bool = False) -> dict:
    fn, interval_attr = JOBS[name]
    if not force:
        try:
            if not await _acquire_job_lease(name, getattr(get_settings(), interval_attr)):
                return {"job": name, "status": "skipped", "reason": "another instance holds the lease"}
        except NotConfiguredError:
            return {"job": name, "status": "not_configured"}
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
