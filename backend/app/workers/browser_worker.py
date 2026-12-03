"""Browser worker: the only backend process that launches Playwright/Chromium.

    python -m app.workers.browser_worker           run
    python -m app.workers.browser_worker --check   validate config, DB and Chromium, exit 0/1

Phase 0 scope: crawls JS-rendered sources (sources whose crawler chain starts with Playwright).
Enable with BROWSER_WORKER_ENABLED=true on BOTH the jobs worker and this worker, so the jobs worker
skips those sources. Every browser request is SSRF-checked by app/crawlers/playwright_crawler.py.

Network: run this container on an egress-restricted network (no route to private ranges or cloud
metadata). The in-process URL checks are a second layer, not a substitute (DNS rebinding).

Application form-filling (the Telegram prototype's engine) moves here in a later phase.
"""

from __future__ import annotations

import asyncio
import sys

from app.agents.runtime import WORKER_ID
from app.config import get_settings
from app.logging_utils import log_event, logger
from app.workers._common import check_database, fail_fast, heartbeat, install_stop_event


async def chromium_ok() -> bool:
    from app.crawlers.playwright_crawler import _launch
    from playwright.async_api import async_playwright

    try:
        async with async_playwright() as pw:
            browser = await _launch(pw, get_settings().playwright_channel)
            await browser.close()
        return True
    except Exception as exc:  # noqa: BLE001
        logger.error(f"chromium unavailable: {type(exc).__name__}: {str(exc)[:200]}")
        return False


async def _tick() -> None:
    from app.jobs import crawl_browser_sources
    from app.scheduler import _acquire_job_lease

    interval = get_settings().job_crawl_normal_minutes
    if await _acquire_job_lease("crawl_browser_sources", interval):
        result = await crawl_browser_sources()
        await log_event("worker", "info", "browser_crawl_done", f"sources={len(result['results'])}")


async def main() -> None:
    fail_fast("browser")
    settings = get_settings()
    if not settings.browser_worker_enabled:
        logger.warning("BROWSER_WORKER_ENABLED is false: the jobs worker also crawls Playwright sources. "
                       "Set it to true on both workers to route JS sources here only.")
    if not await chromium_ok():
        sys.exit(3)
    stop = install_stop_event()
    await log_event("worker", "info", "browser_worker_started", f"worker={WORKER_ID}")
    while not stop.is_set():
        try:
            await _tick()
            await heartbeat("browser", WORKER_ID)
        except Exception as exc:  # noqa: BLE001
            logger.error(f"browser worker tick failed: {type(exc).__name__}: {exc}")
        try:
            await asyncio.wait_for(stop.wait(), timeout=60)
        except asyncio.TimeoutError:
            pass


async def _check() -> int:
    fail_fast("browser")
    db_ok, chrome_ok = await check_database(), await chromium_ok()
    print(f"browser: database={'ok' if db_ok else 'unavailable'} chromium={'ok' if chrome_ok else 'unavailable'}")
    return 0 if db_ok and chrome_ok else 1


if __name__ == "__main__":
    if "--check" in sys.argv:
        sys.exit(asyncio.run(_check()))
    asyncio.run(main())
