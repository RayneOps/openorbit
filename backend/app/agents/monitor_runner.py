"""Monitor runner — executes due monitors on a schedule.

Each monitor holds a search_spec (SearchSpec JSON). The runner:
  1. Finds monitors whose next_run_at is due.
  2. Runs db_search with the spec.
  3. Compares results against previously seen opportunity IDs.
  4. Stores new matches in monitor_matches.
  5. Dispatches in-app notifications for new matches.
  6. Updates next_run_at.

Security:
  - Monitors are always scoped to the owning user (user_id).
  - search_spec stored in the DB is treated as data, never executed as code.
  - Live mode is NOT supported in automated monitor runs to prevent unbounded
    crawl costs; monitors always use db mode.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.db import get_db
from app.logging_utils import log_event
from app.search.spec import SearchSpec


# ---------------------------------------------------------------------------
# Single monitor execution
# ---------------------------------------------------------------------------

async def run_monitor(monitor: dict) -> dict:
    """Run one monitor; return a summary dict."""
    db = await get_db()
    monitor_id = monitor["id"]
    user_id = monitor["user_id"]
    workspace_id = monitor.get("workspace_id")
    spec_raw: dict = monitor.get("search_spec") or {}
    now = datetime.now(timezone.utc)

    # Record a run
    run_row = (await db.table("monitor_runs").insert({
        "monitor_id": monitor_id,
        "status": "running",
        "started_at": now.isoformat(),
    }).execute()).data[0]
    run_id = run_row["id"]

    try:
        # Build SearchSpec from stored JSON — treat as data, never execute strings
        spec = SearchSpec.model_validate({
            **spec_raw,
            "mode": "db",           # monitors always use DB mode
            "max_results": 40,
            "workspace_id": workspace_id,
        })

        # Validate hard filters; if broken, skip silently and record
        errors = spec.validate_hard_filters()
        if errors:
            raise ValueError(f"Spec validation errors: {errors}")

        from app.search.executor import db_search
        results = await db_search(spec, user_id)

        # Fetch already-seen opportunity IDs for this monitor
        seen_rows = (await db.table("monitor_matches")
                     .select("opportunity_id")
                     .eq("monitor_id", monitor_id)
                     .execute()).data or []
        seen_ids = {r["opportunity_id"] for r in seen_rows}

        # Determine new matches
        new_matches = [r for r in results if r["id"] not in seen_ids]

        # Store new matches
        if new_matches:
            await db.table("monitor_matches").insert([
                {
                    "monitor_id": monitor_id,
                    "opportunity_id": m["id"],
                    "run_id": run_id,
                    "matched_at": now.isoformat(),
                }
                for m in new_matches
            ]).execute()

            # Dispatch in-app notification
            if monitor.get("notify_in_app", True):
                await db.table("notifications").insert({
                    "user_id": user_id,
                    "kind": "monitor_new_matches",
                    "title": f'{monitor["name"]}: {len(new_matches)} new match{"es" if len(new_matches) > 1 else ""}',
                    "body": _format_match_summary(new_matches[:5]),
                    "link": f"/discover?monitor={monitor_id}",
                    "metadata": {"monitor_id": monitor_id, "count": len(new_matches)},
                }).execute()

        # Update run status
        await db.table("monitor_runs").update({
            "status": "completed",
            "completed_at": now.isoformat(),
            "results_found": len(results),
            "new_matches": len(new_matches),
        }).eq("id", run_id).execute()

        # Schedule next run
        next_run = _calc_next_run(monitor.get("frequency", "daily"))
        await db.table("monitors").update({
            "last_run_at": now.isoformat(),
            "next_run_at": next_run,
            "last_results_count": len(results),
            "consecutive_failures": 0,
        }).eq("id", monitor_id).execute()

        await log_event("monitors", "info", "monitor_run_complete",
                        f"monitor={monitor_id} results={len(results)} new={len(new_matches)}")

        return {
            "monitor_id": monitor_id,
            "run_id": run_id,
            "results_found": len(results),
            "new_matches": len(new_matches),
        }

    except Exception as exc:  # noqa: BLE001
        error_msg = str(exc)[:500]

        # Record failure and increment consecutive_failures
        failures = (monitor.get("consecutive_failures") or 0) + 1
        next_run = _calc_next_run(monitor.get("frequency", "daily"))
        patch: dict = {
            "last_run_at": now.isoformat(),
            "next_run_at": next_run,
            "consecutive_failures": failures,
        }
        # Auto-pause after 5 consecutive failures to avoid noise
        if failures >= 5:
            patch["status"] = "paused"
            patch["pause_reason"] = f"Auto-paused after {failures} consecutive failures."

        await db.table("monitors").update(patch).eq("id", monitor_id).execute()
        await db.table("monitor_runs").update({
            "status": "failed",
            "completed_at": now.isoformat(),
            "error": error_msg,
        }).eq("id", run_id).execute()

        await log_event("monitors", "error", "monitor_run_failed",
                        f"monitor={monitor_id} error={error_msg}")

        return {"monitor_id": monitor_id, "run_id": run_id, "error": error_msg}


# ---------------------------------------------------------------------------
# Batch runner (called by the scheduler job)
# ---------------------------------------------------------------------------

async def run_due_monitors() -> dict:
    """Find and run all monitors whose next_run_at is due."""
    db = await get_db()
    now = datetime.now(timezone.utc)

    due = (await db.table("monitors")
           .select("*")
           .eq("status", "active")
           .lte("next_run_at", now.isoformat())
           .limit(50)   # safety: process max 50 per tick
           .execute()).data or []

    if not due:
        return {"ran": 0, "skipped": 0}

    results = []
    for monitor in due:
        r = await run_monitor(monitor)
        results.append(r)

    errors = sum(1 for r in results if "error" in r)
    await log_event("monitors", "info", "batch_run_complete",
                    f"ran={len(results)} errors={errors}")
    return {"ran": len(results), "errors": errors, "results": results}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _calc_next_run(frequency: str) -> str:
    now = datetime.now(timezone.utc)
    if frequency == "weekly":
        return (now + timedelta(hours=168)).isoformat()
    return (now + timedelta(hours=24)).isoformat()


def _format_match_summary(matches: list[dict]) -> str:
    lines = []
    for m in matches:
        title = m.get("title", "Opportunity")
        deadline = m.get("deadline", "")
        suffix = f" · Deadline: {deadline[:10]}" if deadline else ""
        lines.append(f"• {title}{suffix}")
    return "\n".join(lines)
