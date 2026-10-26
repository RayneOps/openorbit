"""Playwright crawler for JavaScript-rendered sources. Renders pages in headless Chromium.
Does not attempt to bypass CAPTCHAs, logins or anti-bot controls: if a page is blocked it is
recorded as an error."""

from collections import deque

import httpx

from app.config import get_settings
from app.crawlers.base import (
    CrawlJob, CrawlResult, Crawler, RawDocument, canonicalize_url, clean_html, domain_of, is_relevant_link,
)
from app.crawlers.fetcher import robots_allows
from app.security.url_safety import UnsafeURLError, assert_safe_url

_BLOCK_MARKERS = ("captcha", "verify you are human", "access denied", "cf-challenge", "are you a robot")


async def _launch(pw, channel: str):
    """Launch headless Chromium. Uses the configured channel, else the bundled build, else an
    installed Chrome/Edge — so hosts that cannot download Playwright's Chromium still work."""
    if channel:
        return await pw.chromium.launch(headless=True, channel=channel)
    last_error: Exception | None = None
    for candidate in (None, "chrome", "msedge"):
        try:
            return await pw.chromium.launch(headless=True, **({"channel": candidate} if candidate else {}))
        except Exception as exc:  # noqa: BLE001 — try the next browser
            last_error = exc
    raise RuntimeError(f"No Chromium-based browser available: {str(last_error)[:200]}")


class PlaywrightCrawler(Crawler):
    name = "playwright"

    @classmethod
    def available(cls) -> tuple[bool, str]:
        try:
            from playwright.async_api import async_playwright  # noqa: F401
        except ImportError:
            return False, "playwright is not installed (pip install playwright && playwright install chromium)"
        return True, ""

    async def crawl(self, job: CrawlJob) -> CrawlResult:
        from playwright.async_api import async_playwright

        settings = get_settings()
        start_domain = domain_of(job.start_url)
        queue: deque[tuple[str, int]] = deque([(job.start_url, 0)])
        seen = {canonicalize_url(job.start_url)}
        docs: list[RawDocument] = []
        errors: list[str] = []

        async with async_playwright() as pw, httpx.AsyncClient(timeout=10) as robots_client:
            browser = await _launch(pw, settings.playwright_channel)
            context = await browser.new_context(user_agent=settings.crawler_user_agent)

            async def guard(route):
                # Re-validate every navigation/subrequest target (SSRF protection for rendered pages).
                try:
                    await assert_safe_url(route.request.url)
                except UnsafeURLError:
                    return await route.abort()
                if route.request.resource_type in ("image", "media", "font"):
                    return await route.abort()
                await route.continue_()

            await context.route("**/*", guard)
            page = await context.new_page()
            try:
                while queue and len(docs) < job.max_pages:
                    url, depth = queue.popleft()
                    try:
                        await assert_safe_url(url)
                        if not await robots_allows(url, robots_client):
                            errors.append(f"robots.txt disallows {url}")
                            continue
                        resp = await page.goto(url, wait_until="networkidle", timeout=settings.crawler_timeout_seconds * 1000)
                        if resp and resp.status >= 400:
                            errors.append(f"HTTP {resp.status} for {url}")
                            continue
                        html = await page.content()
                    except Exception as exc:  # noqa: BLE001
                        errors.append(f"{url}: {str(exc)[:300]}")
                        continue
                    if any(marker in html[:20000].lower() for marker in _BLOCK_MARKERS):
                        errors.append(f"{url}: blocked by anti-bot challenge; skipped (not bypassed)")
                        continue
                    final_url = page.url
                    title, text, links = clean_html(html, final_url, settings.crawler_max_content_chars)
                    docs.append(RawDocument(final_url, domain_of(final_url), title, text, self.name, links=links))
                    if depth >= 2:
                        continue
                    for link in links:
                        canon = canonicalize_url(link)
                        if canon in seen or (job.same_domain_only and domain_of(link) != start_domain):
                            continue
                        if not is_relevant_link(link, job.link_patterns):
                            continue
                        seen.add(canon)
                        queue.append((link, depth + 1))
                    await page.wait_for_timeout(int(settings.crawler_delay_seconds * 1000))
            finally:
                await browser.close()
        return CrawlResult(docs, errors, self.name)
