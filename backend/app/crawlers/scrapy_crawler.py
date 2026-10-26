"""Scrapy crawler for large, static, well-structured sites (listing pages → many detail pages).

Scrapy's Twisted reactor cannot share FastAPI's asyncio loop cleanly, so each crawl runs in an
isolated subprocess (app/crawlers/scrapy_runner.py) that streams JSON lines back.
"""

import asyncio
import json
import sys
from pathlib import Path

from app.config import get_settings
from app.crawlers.base import CrawlJob, CrawlResult, Crawler, RawDocument, domain_of
from app.security.url_safety import UnsafeURLError, assert_safe_url

_BACKEND_DIR = Path(__file__).resolve().parents[2]


class ScrapyCrawler(Crawler):
    name = "scrapy"

    @classmethod
    def available(cls) -> tuple[bool, str]:
        try:
            import scrapy  # noqa: F401
        except ImportError:
            return False, "scrapy is not installed"
        return True, ""

    async def crawl(self, job: CrawlJob) -> CrawlResult:
        try:
            await assert_safe_url(job.start_url)
        except UnsafeURLError as exc:
            return CrawlResult([], [f"Blocked URL: {exc}"], self.name)
        settings = get_settings()
        args = json.dumps({
            "start_url": job.start_url,
            "max_pages": job.max_pages,
            "link_patterns": job.link_patterns,
            "user_agent": settings.crawler_user_agent,
            "delay": settings.crawler_delay_seconds,
            "timeout": settings.crawler_timeout_seconds,
            "max_chars": settings.crawler_max_content_chars,
        })
        proc = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "app.crawlers.scrapy_runner", args,
            cwd=str(_BACKEND_DIR),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=60 + job.max_pages * 15)
        except asyncio.TimeoutError:
            proc.kill()
            return CrawlResult([], ["Scrapy crawl timed out"], self.name)

        docs: list[RawDocument] = []
        errors: list[str] = []
        for line in stdout.decode(errors="replace").splitlines():
            if not line.startswith("{"):
                continue
            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue
            if item.get("error"):
                errors.append(item["error"])
                continue
            docs.append(RawDocument(
                item["url"], domain_of(item["url"]), item.get("title", ""), item.get("content", ""),
                self.name, links=item.get("links", []),
            ))
        if proc.returncode != 0 and not docs:
            errors.append(f"Scrapy exited with {proc.returncode}: {stderr.decode(errors='replace')[-500:]}")
        return CrawlResult(docs, errors, self.name)
