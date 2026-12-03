"""Minimal durable task runtime for agent tasks.

The database row is the source of truth; no work lives only in process memory.

  queued ──claim──▶ planning/running ──▶ completed | failed | cancelled
                         │  ▲
                         ▼  │ approve (re-queued with approved_at)
                   waiting_approval ──decline──▶ paused

* Claiming is atomic (`claim_agent_task` / `claim_agent_tasks` SQL functions, FOR UPDATE SKIP LOCKED),
  so an inline API runner and a jobs worker can never execute the same task twice.
* Every claim takes a lease. A worker that dies leaves an expired lease; the next claim pass re-queues
  the task (or fails it after max_attempts). That is the restart-recovery path.
* Cancellation is cooperative: the API sets `cancel_requested`, and the orchestrator checks it before
  every step and before every external call.

Execution mode:
  AGENT_INLINE_EXECUTION=true  → the API process also runs tasks it just created (dev / single box).
  AGENT_INLINE_EXECUTION=false → only `python -m app.workers.jobs_worker` runs tasks (production).
"""

from __future__ import annotations

import asyncio
import os
import socket
import uuid

from app.config import get_settings
from app.db import get_db
from app.logging_utils import log_event

WORKER_ID = f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4().hex[:8]}"

_running: set[asyncio.Task] = set()  # strong references so tasks are not garbage-collected


class TaskCancelled(Exception):
    """Raised inside the orchestrator when cancellation was requested."""


async def claim_task(task_id: str) -> dict | None:
    db = await get_db()
    res = await db.rpc("claim_agent_task", {
        "task_id": task_id, "holder": WORKER_ID, "lease_seconds": get_settings().agent_lease_seconds,
    }).execute()
    rows = res.data or []
    return rows[0] if rows else None


async def claim_batch(max_n: int) -> list[dict]:
    db = await get_db()
    res = await db.rpc("claim_agent_tasks", {
        "holder": WORKER_ID, "lease_seconds": get_settings().agent_lease_seconds, "max_n": max_n,
    }).execute()
    return res.data or []


async def renew_lease(task_id: str) -> bool:
    db = await get_db()
    res = await db.rpc("renew_agent_task_lease", {
        "task_id": task_id, "holder": WORKER_ID, "lease_seconds": get_settings().agent_lease_seconds,
    }).execute()
    return bool(res.data)


def _spawn(task_row: dict) -> asyncio.Task:
    from app.agents.orchestrator import run_claimed_task

    t = asyncio.create_task(run_claimed_task(task_row, WORKER_ID))
    _running.add(t)
    t.add_done_callback(_running.discard)
    return t


async def dispatch(task_id: str) -> bool:
    """Called after a task is created or re-queued. Runs it inline when enabled; otherwise the
    jobs worker picks it up. Returns True if it started inline."""
    if not get_settings().agent_inline_execution:
        return False
    row = await claim_task(task_id)
    if not row:
        return False
    _spawn(row)
    return True


async def run_worker_tick(max_n: int | None = None) -> int:
    """One claim pass for the jobs worker. Returns the number of tasks started."""
    capacity = (max_n or get_settings().agent_worker_concurrency) - len(_running)
    if capacity <= 0:
        return 0
    rows = await claim_batch(capacity)
    for row in rows:
        _spawn(row)
    if rows:
        await log_event("orchestrator", "info", "tasks_claimed", f"worker={WORKER_ID} n={len(rows)}")
    return len(rows)


async def drain(timeout: float = 30) -> None:
    """Wait for in-flight tasks (used on shutdown and in tests)."""
    if _running:
        await asyncio.wait(set(_running), timeout=timeout)
