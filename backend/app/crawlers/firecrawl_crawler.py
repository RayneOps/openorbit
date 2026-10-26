"""Firecrawl: specialized fallback for pages the local crawlers cannot render or clean well,
and an optional web-search provider. Calls the Firecrawl REST API directly."""

import httpx

from app.config import get_settings
from app.crawlers.base import CrawlJob, CrawlResult, Crawler, RawDocument, dedupe_lines, domain_of
from app.security.url_safety import UnsafeURLError, assert_safe_url

_API = "https://api.firecrawl.dev/v1"


class FirecrawlCrawler(Crawler):
    name = "firecrawl"

    @classmethod
    def available(cls) -> tuple[bool, str]:
        if not get_settings().firecrawl_configured:
            return False, "FIRECRAWL_API_KEY is not configured"
        return True, ""

    async def scrape(self, url: str) -> RawDocument:
        await assert_safe_url(url)
        settings = get_settings()
        async with httpx.AsyncClient(timeout=90) as client:
            resp = await client.post(
                f"{_API}/scrape",
                headers={"Authorization": f"Bearer {settings.firecrawl_api_key}"},
                json={"url": url, "formats": ["markdown", "links"], "onlyMainContent": True},
            )
        if resp.status_code >= 400:
            raise RuntimeError(f"Firecrawl HTTP {resp.status_code}: {resp.text[:200]}")
        data = resp.json().get("data") or {}
        meta = data.get("metadata") or {}
        final_url = meta.get("sourceURL") or url
        content = dedupe_lines(data.get("markdown") or "")[: settings.crawler_max_content_chars]
        return RawDocument(final_url, domain_of(final_url), meta.get("title") or "", content, self.name,
                           links=data.get("links") or [])

    async def crawl(self, job: CrawlJob) -> CrawlResult:
        # Firecrawl is billed per page, so as a fallback it only scrapes the start page.
        try:
            return CrawlResult([await self.scrape(job.start_url)], [], self.name)
        except (UnsafeURLError, RuntimeError, httpx.HTTPError) as exc:
            return CrawlResult([], [f"firecrawl: {exc}"], self.name)


async def firecrawl_search(query: str, limit: int = 10) -> list[dict]:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            f"{_API}/search",
            headers={"Authorization": f"Bearer {settings.firecrawl_api_key}"},
            json={"query": query, "limit": limit},
        )
    resp.raise_for_status()
    return [{"url": r.get("url"), "title": r.get("title", "")} for r in resp.json().get("data", []) if r.get("url")]
