"""BeautifulSoup crawler: lightweight httpx + BS4 breadth-first crawl of a single site.
Also the fallback crawler, and the only crawler used for user-submitted URLs (fully SSRF-checked per hop)."""

from collections import deque

import httpx

from app.config import get_settings
from app.crawlers.base import (
    CrawlJob, CrawlResult, Crawler, RawDocument, canonicalize_url, clean_html, domain_of, is_relevant_link,
)
from app.crawlers.fetcher import FetchError, fetch_html


class BeautifulSoupCrawler(Crawler):
    name = "beautifulsoup"

    async def crawl(self, job: CrawlJob) -> CrawlResult:
        settings = get_settings()
        start_domain = domain_of(job.start_url)
        queue: deque[tuple[str, int]] = deque([(job.start_url, 0)])
        seen = {canonicalize_url(job.start_url)}
        docs: list[RawDocument] = []
        errors: list[str] = []

        async with httpx.AsyncClient(timeout=settings.crawler_timeout_seconds) as client:
            while queue and len(docs) < job.max_pages:
                url, depth = queue.popleft()
                try:
                    final_url, html = await fetch_html(url, client)
                except FetchError as exc:
                    errors.append(str(exc))
                    continue
                title, text, links = clean_html(html, final_url, settings.crawler_max_content_chars)
                docs.append(RawDocument(final_url, domain_of(final_url), title, text, self.name, links=links))
                if depth >= 2:
                    continue
                for link in links:
                    canon = canonicalize_url(link)
                    if canon in seen:
                        continue
                    if job.same_domain_only and domain_of(link) != start_domain:
                        continue
                    if not is_relevant_link(link, job.link_patterns):
                        continue
                    seen.add(canon)
                    queue.append((link, depth + 1))
        return CrawlResult(docs, errors, self.name)


async def fetch_single(url: str) -> RawDocument:
    """Fetch and clean exactly one page (submissions, change detection, winner pages)."""
    settings = get_settings()
    final_url, html = await fetch_html(url)
    title, text, links = clean_html(html, final_url, settings.crawler_max_content_chars)
    return RawDocument(final_url, domain_of(final_url), title, text, "beautifulsoup", links=links)
