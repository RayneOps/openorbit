"""Scheduled job bodies. Each is safe to run on demand from the admin API as well."""

from datetime import datetime, timedelta, timezone

from app.agents.monitor_runner import run_due_monitors
from app.ai.prompts import opportunity_extraction
from app.ai.provider import get_ai
from app.ai.schemas import ExtractionResult
from app.config import get_settings
from app.crawlers.base import content_hash, relevant_section
from app.crawlers.bs4_crawler import fetch_single
from app.crawlers.discovery import run_search_discovery
from app.crawlers.manager import crawl_due_sources
from app.db import get_db
from app.logging_utils import log_event
from app.notifications.service import deadline_reminders, dispatch_pending, notify_opportunity_change
from app.processing.normalize import parse_deadline, safe_url
from app.processing.pipeline import process_pending_pages, refresh_winners_for
from app.processing.verification import verify_links


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def crawl_sources(priority: str | None = None) -> dict:
    # With a dedicated browser worker, Playwright sources are left to it (see app/workers/browser_worker.py).
    browser = False if get_settings().browser_worker_enabled else None
    return {"results": await crawl_due_sources(priority, browser=browser)}


async def crawl_browser_sources() -> dict:
    """Browser-worker job: Playwright (JS) sources only."""
    return {"results": await crawl_due_sources(None, browser=True)}


async def search_discovery() -> dict:
    return await run_search_discovery()


async def process_pending() -> dict:
    return await process_pending_pages()


async def verify_opportunities(limit: int = 50) -> dict:
    """Re-check link health of published opportunities not verified in the last 7 days."""
    db = await get_db()
    stale = (_now() - timedelta(days=7)).isoformat()
    opps = (await db.table("opportunities").select("id,title,official_url,application_url,verification_notes")
            .eq("status", "published").eq("is_demo", False).or_(f"last_verified_at.is.null,last_verified_at.lt.{stale}")
            .limit(limit).execute()).data or []
    flagged = 0
    for opp in opps:
        problems = await verify_links(opp)
        patch = {"last_verified_at": _now().isoformat()}
        if problems:
            patch.update({"status": "needs_review", "verification_status": "failed",
                          "verification_notes": (opp.get("verification_notes") or []) + problems})
            flagged += 1
            await log_event("verification", "warning", "link_check_failed", f"{opp['title']}: {problems}",
                            opportunity_id=opp["id"])
        await db.table("opportunities").update(patch).eq("id", opp["id"]).execute()
    return {"checked": len(opps), "flagged": flagged}


async def check_deadlines() -> dict:
    db = await get_db()
    res = await db.table("opportunities").update({"status": "expired", "last_updated_at": _now().isoformat()}) \
        .eq("status", "published").lt("deadline", _now().isoformat()).execute()
    reminders = await deadline_reminders()
    return {"expired": len(res.data or []), "reminders": reminders}


_VOLATILE = ("deadline", "deadline_text", "application_url", "prize", "application_fee", "funding")


async def detect_changed_pages(limit: int = 25) -> dict:
    """Re-fetch official pages; if content changed, re-extract volatile fields (deadline, links, prize)."""
    settings = get_settings()
    if not settings.gemini_configured:
        return {"skipped": "Gemini not configured"}
    db = await get_db()
    opps = (await db.table("opportunities").select("*").in_("status", ["published", "expired"])
            .eq("is_demo", False).order("last_verified_at", desc=False, nullsfirst=True).limit(limit).execute()).data or []
    changed = 0
    for opp in opps:
        url = opp.get("official_url") or opp.get("source_url")
        try:
            doc = await fetch_single(url)
        except Exception as exc:  # noqa: BLE001
            await log_event("verification", "warning", "change_check_fetch_failed", f"{url}: {exc}", opportunity_id=opp["id"])
            continue
        new_hash = content_hash(doc.content)
        patch: dict = {"last_verified_at": _now().isoformat()}
        if new_hash != opp.get("content_hash"):
            patch["content_hash"] = new_hash
            x = await get_ai().generate_json(
                "opportunity_extraction", opportunity_extraction.SYSTEM,
                opportunity_extraction.build(doc.source_url, doc.page_title,
                                             relevant_section(doc.content, settings.ai_max_input_chars)),
                ExtractionResult, light=True,
            )
            if x.is_opportunity:
                new_deadline = parse_deadline(x.deadline)
                updates = {
                    "deadline": new_deadline.isoformat() if new_deadline else None,
                    "deadline_text": x.deadline_text, "application_url": safe_url(x.application_url),
                    "prize": x.prize, "application_fee": x.application_fee, "funding": x.funding,
                }
                for key in _VOLATILE:
                    if updates[key] is not None and updates[key] != opp.get(key):
                        patch[key] = updates[key]
                if "deadline" in patch and opp.get("deadline") and patch["deadline"][:10] != str(opp["deadline"])[:10]:
                    changed += 1
                    if opp["status"] == "expired" and new_deadline and new_deadline > _now():
                        patch["status"] = "published"
                        await notify_opportunity_change(opp["id"], "opportunity_reopened",
                                                        f"Applications reopened. New deadline: {patch['deadline'][:10]}")
                    else:
                        await notify_opportunity_change(opp["id"], "deadline_changed",
                                                        f"Deadline changed from {str(opp['deadline'])[:10]} to {patch['deadline'][:10]}")
                elif len(patch) > 2:
                    await notify_opportunity_change(opp["id"], "saved_update", "Details were updated on the official page.")
                if len(patch) > 2:
                    patch["last_updated_at"] = _now().isoformat()
        await db.table("opportunities").update(patch).eq("id", opp["id"]).execute()
    return {"checked": len(opps), "deadline_changes": changed}


async def refresh_previous_winners(limit: int = 10) -> dict:
    if not get_settings().gemini_configured:
        return {"skipped": "Gemini not configured"}
    db = await get_db()
    opps = (await db.table("opportunities").select("id,title,previous_winners_url")
            .not_.is_("previous_winners_url", "null").in_("status", ["published", "expired"]).limit(limit).execute()).data or []
    added = 0
    for opp in opps:
        try:
            added += await refresh_winners_for(opp, opp["previous_winners_url"])
        except Exception as exc:  # noqa: BLE001
            await log_event("pipeline", "warning", "winner_refresh_failed", f"{opp['title']}: {exc}", opportunity_id=opp["id"])
    return {"opportunities": len(opps), "winners_added": added}


async def cleanup_expired() -> dict:
    db = await get_db()
    old = (_now() - timedelta(days=30)).isoformat()
    very_old = (_now() - timedelta(days=90)).isoformat()
    pages = await db.table("raw_pages").delete().in_("status", ["rejected", "duplicate", "failed"]).lt("discovered_at", old).execute()
    logs = await db.table("system_logs").delete().lt("created_at", very_old).in_("level", ["debug", "info"]).execute()
    return {"raw_pages_deleted": len(pages.data or []), "logs_deleted": len(logs.data or [])}


async def dispatch_notifications() -> dict:
    return await dispatch_pending()


async def run_monitors() -> dict:
    return await run_due_monitors()


JOBS = {
    "crawl_high_priority": (lambda: crawl_sources("high"), "job_crawl_high_priority_minutes"),
    "crawl_normal": (lambda: crawl_sources("normal"), "job_crawl_normal_minutes"),
    "crawl_low": (lambda: crawl_sources("low"), "job_crawl_low_minutes"),
    "search_discovery": (search_discovery, "job_search_discovery_minutes"),
    "process_pending_pages": (process_pending, "job_process_pending_minutes"),
    "verify_opportunities": (verify_opportunities, "job_verify_opportunities_minutes"),
    "check_deadlines": (check_deadlines, "job_check_deadlines_minutes"),
    "detect_changed_pages": (detect_changed_pages, "job_detect_changed_pages_minutes"),
    "refresh_previous_winners": (refresh_previous_winners, "job_refresh_winners_minutes"),
    "cleanup_expired_opportunities": (cleanup_expired, "job_cleanup_expired_minutes"),
    "dispatch_notifications": (dispatch_notifications, "job_dispatch_notifications_minutes"),
    "run_monitors": (run_monitors, "job_run_monitors_minutes"),
}
