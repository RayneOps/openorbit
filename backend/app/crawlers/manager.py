"""Crawler manager: picks the right crawler per source, applies the fallback chain, and stores
normalized raw documents in raw_pages for the AI pipeline. Never writes to opportunities."""

from datetime import datetime, timedelta, timezone

from app.config import get_settings
from app.crawlers.base import CrawlJob, CrawlResult, Crawler, RawDocument, relevance_score
from app.crawlers.bs4_crawler import BeautifulSoupCrawler
from app.crawlers.crawlee_crawler import CrawleeCrawler
from app.crawlers.firecrawl_crawler import FirecrawlCrawler
from app.crawlers.playwright_crawler import PlaywrightCrawler
from app.crawlers.scrapy_crawler import ScrapyCrawler
from app.db import get_db
from app.logging_utils import log_event

CRAWLERS: dict[str, type[Crawler]] = {
    "scrapy": ScrapyCrawler,
    "crawlee": CrawleeCrawler,
    "playwright": PlaywrightCrawler,
    "firecrawl": FirecrawlCrawler,
    "beautifulsoup": BeautifulSoupCrawler,
}


def crawler_status() -> dict[str, dict]:
    out = {}
    for name, cls in CRAWLERS.items():
        ok, reason = cls.available()
        out[name] = {"available": ok, "reason": reason or None}
    return out


def choose_chain(source: dict) -> list[str]:
    """Primary crawler first, then fallbacks. 'auto' decides from source traits."""
    preferred = source.get("crawler_type") or "auto"
    if preferred == "auto":
        if source.get("requires_js"):
            preferred = "playwright"
        elif (source.get("max_pages") or 25) >= 30:
            preferred = "scrapy"
        elif (source.get("max_pages") or 25) >= 10:
            preferred = "crawlee"
        else:
            preferred = "beautifulsoup"
    chain = [preferred]
    if source.get("requires_js") and "playwright" not in chain:
        chain.append("playwright")
    for fallback in ("beautifulsoup", "firecrawl"):
        if fallback not in chain:
            chain.append(fallback)
    return [c for c in chain if CRAWLERS[c].available()[0]]


def frequency_hours(source: dict) -> int:
    if source.get("crawl_frequency_hours"):
        return int(source["crawl_frequency_hours"])
    s = get_settings()
    return {
        "high": s.job_crawl_high_priority_minutes,
        "normal": s.job_crawl_normal_minutes,
        "low": s.job_crawl_low_minutes,
    }.get(source.get("priority", "normal"), s.job_crawl_normal_minutes) // 60


async def store_documents(docs: list[RawDocument], *, source_id: str | None, crawl_run_id: str | None,
                          submission_id: str | None = None, force: bool = False) -> int:
    """Insert new/changed pages as pending. Unchanged pages (same URL + hash) are skipped (cost control)."""
    settings = get_settings()
    db = await get_db()
    queued = 0
    for doc in docs:
        score = relevance_score(doc.page_title, doc.content)
        if not force and score < settings.min_relevance_score:
            continue
        if len(doc.content) < 200 and not force:
            continue
        existing = await db.table("raw_pages").select("id").eq("canonical_url", doc.canonical_url) \
            .eq("content_hash", doc.content_hash).limit(1).execute()
        if existing.data and not force:
            continue  # unchanged since last crawl
        await db.table("raw_pages").insert({
            "source_id": source_id,
            "crawl_run_id": crawl_run_id,
            "submission_id": submission_id,
            "source_url": doc.source_url,
            "canonical_url": doc.canonical_url,
            "source_domain": doc.source_domain,
            "page_title": doc.page_title[:500],
            "content": doc.content,
            "content_hash": doc.content_hash,
            "crawler": doc.crawler,
            "relevance_score": score,
            "discovered_at": doc.discovered_at,
        }).execute()
        queued += 1
    return queued


async def crawl_source(source: dict) -> dict:
    db = await get_db()
    settings = get_settings()
    chain = choose_chain(source)
    if not chain:
        await log_event("crawler", "error", "no_crawler_available", f"No crawler available for {source['name']}")
        return {"status": "failed", "error": "no crawler available"}

    await db.table("sources").update({"status": "running"}).eq("id", source["id"]).execute()
    run = await db.table("crawl_runs").insert({"source_id": source["id"], "crawler": chain[0]}).execute()
    run_id = run.data[0]["id"]
    job = CrawlJob(start_url=source["base_url"], max_pages=source.get("max_pages") or 25,
                   link_patterns=source.get("link_patterns") or [])

    result = CrawlResult([], [], chain[0])
    all_errors: list[str] = []
    for name in chain:
        try:
            result = await CRAWLERS[name]().crawl(job)
        except Exception as exc:  # noqa: BLE001
            result = CrawlResult([], [f"{name} crashed: {exc}"], name)
        all_errors += [f"[{name}] {e}" for e in result.errors]
        if result.documents:
            break
        await log_event("crawler", "warning", "crawler_fallback",
                        f"{name} found nothing for {source['name']}; trying next", errors=result.errors[:5])

    queued = await store_documents(result.documents, source_id=source["id"], crawl_run_id=run_id)
    robots_blocked = any("robots.txt" in e for e in all_errors) and not result.documents
    status = "success" if result.documents and not all_errors else "partial" if result.documents else "failed"
    now = datetime.now(timezone.utc)
    failures = 0 if result.documents else (source.get("consecutive_failures") or 0) + 1

    await db.table("crawl_runs").update({
        "crawler": result.crawler, "finished_at": now.isoformat(), "status": status,
        "pages_discovered": len(result.documents), "pages_queued": queued,
        "error": "\n".join(all_errors[:20])[:4000] or None,
    }).eq("id", run_id).execute()
    await db.table("sources").update({
        "last_crawled": now.isoformat(),
        "next_crawl": (now + timedelta(hours=frequency_hours(source))).isoformat(),
        "status": "error" if failures >= settings.source_failure_threshold else ("ok" if result.documents else "error"),
        "last_error": all_errors[0][:1000] if all_errors else None,
        "consecutive_failures": failures,
        "robots_status": "disallowed" if robots_blocked else "allowed",
    }).eq("id", source["id"]).execute()

    level = "error" if status == "failed" else "info"
    await log_event("crawler", level, f"crawl_{status}",
                    f"{source['name']}: {len(result.documents)} pages, {queued} queued via {result.crawler}",
                    source_id=source["id"], errors=all_errors[:10])
    return {"status": status, "pages": len(result.documents), "queued": queued, "crawler": result.crawler,
            "errors": all_errors[:10]}


def needs_browser(source: dict) -> bool:
    """True when this source is crawled with Playwright (runs in the browser worker if one is enabled)."""
    return "playwright" in choose_chain(source)[:1]


async def crawl_due_sources(priority: str | None = None, browser: bool | None = None) -> list[dict]:
    """browser=None: all due sources; True: only Playwright sources; False: only non-browser sources."""
    db = await get_db()
    now = datetime.now(timezone.utc).isoformat()
    query = db.table("sources").select("*").eq("enabled", True).or_(f"next_crawl.is.null,next_crawl.lte.{now}")
    if priority:
        query = query.eq("priority", priority)
    sources = (await query.execute()).data or []
    if browser is not None:
        sources = [s for s in sources if needs_browser(s) == browser]
    results = []
    for source in sources:
        if source.get("status") == "running":
            continue
        try:
            results.append({"source": source["name"], **await crawl_source(source)})
        except Exception as exc:  # noqa: BLE001
            await log_event("crawler", "error", "crawl_crash", f"{source['name']}: {exc}", source_id=source["id"])
            await db.table("sources").update({"status": "error", "last_error": str(exc)[:1000]}).eq("id", source["id"]).execute()
    return results
