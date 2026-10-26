"""Subprocess entry point for Scrapy crawls. Prints one JSON object per line to stdout.

Usage: python -m app.crawlers.scrapy_runner '<json args>'
"""

import json
import sys

import scrapy
from scrapy.crawler import CrawlerProcess
from scrapy.linkextractors import LinkExtractor

from app.crawlers.base import canonicalize_url, clean_html, domain_of, is_relevant_link
from app.security.url_safety import UnsafeURLError, validate_url_syntax


def emit(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


class OpportunitySpider(scrapy.Spider):
    name = "opportunities"

    def __init__(self, args: dict, **kwargs):
        super().__init__(**kwargs)
        self.args = args
        self.start_urls = [args["start_url"]]
        domain = domain_of(args["start_url"])
        self.allowed_domains = [domain, f"www.{domain}"]
        self.extractor = LinkExtractor(allow_domains=self.allowed_domains)
        self.seen: set[str] = set()

    def parse(self, response):
        if not hasattr(response, "text"):
            return
        title, content, links = clean_html(response.text, response.url, self.args["max_chars"])
        emit({"url": response.url, "title": title, "content": content, "links": links[:300]})
        if response.meta.get("depth", 0) >= 2:
            return
        for link in self.extractor.extract_links(response):
            canon = canonicalize_url(link.url)
            if canon in self.seen or not is_relevant_link(link.url, self.args["link_patterns"]):
                continue
            try:
                validate_url_syntax(link.url)
            except UnsafeURLError:
                continue
            self.seen.add(canon)
            yield response.follow(link.url, callback=self.parse)


def main() -> None:
    args = json.loads(sys.argv[1])
    process = CrawlerProcess(settings={
        "USER_AGENT": args["user_agent"],
        "ROBOTSTXT_OBEY": True,
        "DOWNLOAD_DELAY": args["delay"],
        "AUTOTHROTTLE_ENABLED": True,
        "CONCURRENT_REQUESTS_PER_DOMAIN": 2,
        "DOWNLOAD_TIMEOUT": args["timeout"],
        "RETRY_TIMES": 2,
        "CLOSESPIDER_PAGECOUNT": args["max_pages"],
        "DEPTH_LIMIT": 2,
        "LOG_LEVEL": "ERROR",
        "TELNETCONSOLE_ENABLED": False,
        "REDIRECT_MAX_TIMES": 5,
    })
    process.crawl(OpportunitySpider, args=args)
    process.start()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        emit({"error": f"scrapy runner failure: {exc}"})
        sys.exit(1)
