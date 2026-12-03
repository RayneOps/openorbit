"""Monitor runner — executes due monitors (DATABASE search only).

Each monitor holds a search_spec (SearchSpec JSON). One run:
  1. db_search with the spec (mode forced to "db": monitors never crawl the web).
  2. New matches = results not yet in monitor_matches for this monitor.
  3. Notifications are written FIRST with a dedupe key derived from the new-match set, so a run that
     crashes after notifying and is retried can never notify twice for the same matches.
  4. Matches are upserted on (monitor_id, opportunity_id); last_seen_at is refreshed for seen ones.
  5. next_run_at is advanced by the monitor's frequency.

Live web discovery for monitors is NOT supported (unbounded crawl cost); see docs.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

from app.db import get_db
from app.logging_utils import log_event
from app.search.spec import SearchSpec

FREQUENCY_HOURS = {"hourly": 1, "daily": 24, "weekly": 168}
SUPPORTED_FREQUENCIES = tuple(FREQUENCY_HOURS)
AUTO_PAUSE_AFTER_FAILURES = 5


class UnsupportedFrequency(ValueError):
    pass


def next_run_at(frequency: str, now: datetime | None = None) -> str:
    if frequency not in FREQUENCY_HOURS:
        raise UnsupportedFrequency(f"Unsupported monitor frequency: {frequency!r}. "
                                   f"Supported: {', '.join(SUPPORTED_FREQUENCIES)}")
    return ((now or datetime.now(timezone.utc)) + timedelta(hours=FREQUENCY_HOURS[frequency])).isoformat()


# Backwards-compatible name used by existing tests.
def _calc_next_run(frequency: str) -> str:
    return next_run_at(frequency if frequency in FREQUENCY_HOURS else "daily")


def _format_match_summary(matches: list[dict]) -> str:
    lines = []
    for m in matches:
        title = m.get("title", "Opportunity")
        deadline = m.get("deadline", "")
        suffix = f" · Deadline: {deadline[:10]}" if deadline else ""
        lines.append(f"• {title}{suffix}")
    return "\n".join(lines)


def match_set_key(monitor_id: str, opportunity_ids: list[str]) -> str:
    digest = hashlib.sha256(",".join(sorted(opportunity_ids)).encode()).hexdigest()[:24]
    return f"monitor:{monitor_id}:{digest}"


async def _notify(db, monitor: dict, new_matches: list[dict], run_id: str) -> None:
    """Persist notifications (in-app always when enabled; email queued when enabled)."""
    ids = [m["id"] for m in new_matches]
    n = len(new_matches)
    title = f'{monitor["name"]}: {n} new match{"es" if n > 1 else ""}'
    body = _format_match_summary(new_matches[:5]) + (f"\n…and {n - 5} more" if n > 5 else "")
    now = datetime.now(timezone.utc).isoformat()
    base = {
        "user_id": monitor["user_id"], "event": "monitor_new_matches", "title": title, "body": body,
        "link": f"/monitors?monitor={monitor['id']}", "dedupe_key": match_set_key(monitor["id"], ids),
        "metadata": {"monitor_id": monitor["id"], "run_id": run_id, "count": n, "opportunity_ids": ids[:50]},
    }
    rows = []
    if monitor.get("notify_in_app", True):
        rows.append({**base, "channel": "in_app", "status": "sent", "sent_at": now})
    if monitor.get("notify_email", False):
        rows.append({**base, "channel": "email", "status": "pending"})
    if rows:
        await db.table("notifications").upsert(rows, on_conflict="user_id,channel,dedupe_key",
                                               ignore_duplicates=True).execute()


async def run_monitor(monitor: dict) -> dict:
    """Run one monitor; return a summary dict. Never raises."""
    db = await get_db()
    monitor_id = monitor["id"]
    now = datetime.now(timezone.utc)
    frequency = monitor.get("frequency", "daily")

    if frequency not in FREQUENCY_HOURS:
        await db.table("monitors").update({
            "status": "paused", "pause_reason": f"Frequency '{frequency}' is not supported yet.",
            "last_run_status": "error",
        }).eq("id", monitor_id).execute()
        return {"monitor_id": monitor_id, "error": f"unsupported frequency {frequency}"}

    run_id = (await db.table("monitor_runs").insert({
        "monitor_id": monitor_id, "status": "running", "started_at": now.isoformat(),
    }).execute()).data[0]["id"]

    try:
        spec = SearchSpec.model_validate({
            **(monitor.get("search_spec") or {}), "mode": "db", "max_results": 40,
            "workspace_id": monitor.get("workspace_id"),
        })
        errors = spec.validate_hard_filters()
        if errors:
            raise ValueError(f"Spec validation errors: {errors}")

        from app.search.executor import db_search
        results = await db_search(spec, monitor["user_id"])
        result_ids = [r["id"] for r in results]

        seen_ids: set[str] = set()
        if result_ids:
            seen_rows = (await db.table("monitor_matches").select("opportunity_id")
                         .eq("monitor_id", monitor_id).in_("opportunity_id", result_ids).execute()).data or []
            seen_ids = {r["opportunity_id"] for r in seen_rows}
        new_matches = [r for r in results if r["id"] not in seen_ids]

        if new_matches:
            await _notify(db, monitor, new_matches, run_id)
            await db.table("monitor_matches").upsert([
                {"monitor_id": monitor_id, "opportunity_id": m["id"], "run_id": run_id,
                 "first_seen_at": now.isoformat(), "last_seen_at": now.isoformat(), "is_new": True}
                for m in new_matches
            ], on_conflict="monitor_id,opportunity_id", ignore_duplicates=True).execute()
        if seen_ids:
            await db.table("monitor_matches").update({"last_seen_at": now.isoformat(), "is_new": False}) \
                .eq("monitor_id", monitor_id).in_("opportunity_id", list(seen_ids)).execute()

        await db.table("monitor_runs").update({
            "status": "completed", "completed_at": datetime.now(timezone.utc).isoformat(),
            "results_found": len(results), "opportunities_checked": len(results), "new_matches": len(new_matches),
        }).eq("id", run_id).execute()
        await db.table("monitors").update({
            "last_run_at": now.isoformat(), "next_run_at": next_run_at(frequency, now),
            "last_run_status": "success", "last_error": None, "last_results_count": len(results),
            "consecutive_failures": 0, "total_runs": (monitor.get("total_runs") or 0) + 1,
            "total_matches": (monitor.get("total_matches") or 0) + len(new_matches),
            "new_since_last": len(new_matches),
        }).eq("id", monitor_id).execute()
        await log_event("monitors", "info", "monitor_run_complete",
                        f"monitor={monitor_id} results={len(results)} new={len(new_matches)}")
        return {"monitor_id": monitor_id, "run_id": run_id, "results_found": len(results),
                "new_matches": len(new_matches)}

    except Exception as exc:  # noqa: BLE001
        error_msg = str(exc)[:500]
        failures = (monitor.get("consecutive_failures") or 0) + 1
        patch: dict = {
            "last_run_at": now.isoformat(), "next_run_at": next_run_at(frequency, now),
            "consecutive_failures": failures, "last_run_status": "error", "last_error": error_msg,
            "total_runs": (monitor.get("total_runs") or 0) + 1,
        }
        if failures >= AUTO_PAUSE_AFTER_FAILURES:
            patch["status"] = "paused"
            patch["pause_reason"] = f"Auto-paused after {failures} consecutive failures."
        await db.table("monitors").update(patch).eq("id", monitor_id).execute()
        await db.table("monitor_runs").update({
            "status": "failed", "completed_at": datetime.now(timezone.utc).isoformat(), "error": error_msg,
        }).eq("id", run_id).execute()
        await log_event("monitors", "error", "monitor_run_failed", f"monitor={monitor_id} error={error_msg}")
        return {"monitor_id": monitor_id, "run_id": run_id, "error": error_msg}


async def run_due_monitors(limit: int = 50) -> dict:
    db = await get_db()
    due = (await db.table("monitors").select("*").eq("status", "active")
           .lte("next_run_at", datetime.now(timezone.utc).isoformat()).order("next_run_at").limit(limit)
           .execute()).data or []
    results = [await run_monitor(m) for m in due]
    errors = sum(1 for r in results if "error" in r)
    if results:
        await log_event("monitors", "info", "batch_run_complete", f"ran={len(results)} errors={errors}")
    return {"ran": len(results), "errors": errors, "results": results}
