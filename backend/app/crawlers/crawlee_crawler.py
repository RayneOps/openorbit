"""Crawlee crawler (Python edition) for medium-sized sites that benefit from Crawlee's request
queue, automatic retries and session handling. Uses the BeautifulSoup flavour; JS-heavy sources
should use the Playwright crawler instead."""

import os
import re

from app.config import get_settings
from app.crawlers.base import (
    CrawlJob, CrawlResult, Crawler, RawDocument, canonicalize_url, clean_html, domain_of, is_relevant_link,
)
from app.security.url_safety import UnsafeURLError, assert_safe_url, validate_url_syntax


class CrawleeCrawler(Crawler):
    name = "crawlee"

    @classmethod
    def available(cls) -> tuple[bool, str]:
        try:
            from crawlee.crawlers import BeautifulSoupCrawler  # noqa: F401
        except ImportError:
            return False, "crawlee[beautifulsoup] is not installed"
        return True, ""

    async def crawl(self, job: CrawlJob) -> CrawlResult:
        from crawlee import ConcurrencySettings
        from crawlee.crawlers import BeautifulSoupCrawler, BeautifulSoupCrawlingContext

        try:
            await assert_safe_url(job.start_url)
        except UnsafeURLError as exc:
            return CrawlResult([], [f"Blocked URL: {exc}"], self.name)

        settings = get_settings()
        os.environ.setdefault("CRAWLEE_PURGE_ON_START", "true")
        os.environ.setdefault("CRAWLEE_STORAGE_DIR", "./storage/crawlee")
        start_domain = domain_of(job.start_url)
        docs: list[RawDocument] = []
        errors: list[str] = []
        seen = {canonicalize_url(job.start_url)}

        crawler = BeautifulSoupCrawler(
            max_requests_per_crawl=job.max_pages,
            max_request_retries=settings.crawler_max_retries,
            respect_robots_txt_file=True,
            concurrency_settings=ConcurrencySettings(desired_concurrency=1, max_concurrency=2, max_tasks_per_minute=int(60 / max(settings.crawler_delay_seconds, 0.5))),
        )

        @crawler.router.default_handler
        async def handler(context: BeautifulSoupCrawlingContext) -> None:
            url = context.request.loaded_url or context.request.url
            if domain_of(url) != start_domain:
                return  # redirected off-site
            title, text, links = clean_html(str(context.soup), url, settings.crawler_max_content_chars)
            docs.append(RawDocument(url, domain_of(url), title, text, self.name, links=links))
            follow: list[str] = []
            for link in links:
                canon = canonicalize_url(link)
                if canon in seen or domain_of(link) != start_domain:
                    continue
                if not is_relevant_link(link, job.link_patterns):
                    continue
                try:
                    validate_url_syntax(link)
                except UnsafeURLError:
                    continue
                seen.add(canon)
                follow.append(link)
            if follow:
                await context.add_requests(follow)

        @crawler.failed_request_handler
        async def failed(context, error: Exception) -> None:
            message = re.sub(r"\s+", " ", str(error))[:300]
            errors.append(f"{context.request.url}: {message}")

        try:
            await crawler.run([job.start_url])
        except Exception as exc:  # noqa: BLE001
            errors.append(f"crawlee failure: {exc}")
        return CrawlResult(docs, errors, self.name)
