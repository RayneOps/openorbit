"""Polite, SSRF-safe HTTP fetching shared by crawlers: robots.txt, rate limiting, retries,
and per-hop redirect validation."""

import asyncio
import time
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpx

from app.config import get_settings
from app.security.url_safety import UnsafeURLError, assert_safe_url


class FetchError(Exception):
    def __init__(self, message: str, status_code: int | None = None, retryable: bool = False):
        super().__init__(message)
        self.status_code = status_code
        self.retryable = retryable


class RobotsDisallowed(FetchError):
    pass


_robots_cache: dict[str, tuple[float, RobotFileParser | None]] = {}
_domain_last_hit: dict[str, float] = {}
_domain_locks: dict[str, asyncio.Lock] = {}
_ROBOTS_TTL = 6 * 3600
_MAX_REDIRECTS = 5
_MAX_BYTES = 5_000_000


def _headers() -> dict[str, str]:
    return {
        "User-Agent": get_settings().crawler_user_agent,
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        "Accept-Language": "en;q=0.9",
    }


async def robots_allows(url: str, client: httpx.AsyncClient) -> bool:
    parts = urlsplit(url)
    origin = f"{parts.scheme}://{parts.netloc}"
    cached = _robots_cache.get(origin)
    if not cached or cached[0] < time.time():
        parser: RobotFileParser | None = RobotFileParser()
        try:
            resp = await client.get(f"{origin}/robots.txt", headers=_headers(), timeout=10, follow_redirects=True)
            if resp.status_code >= 400:
                parser = None  # no robots.txt → allowed
            else:
                parser.parse(resp.text.splitlines())
        except httpx.HTTPError:
            parser = None
        _robots_cache[origin] = (time.time() + _ROBOTS_TTL, parser)
        cached = _robots_cache[origin]
    parser = cached[1]
    return True if parser is None else parser.can_fetch(get_settings().crawler_user_agent, url)


async def _polite_wait(domain: str) -> None:
    lock = _domain_locks.setdefault(domain, asyncio.Lock())
    async with lock:
        delay = get_settings().crawler_delay_seconds
        elapsed = time.monotonic() - _domain_last_hit.get(domain, 0)
        if elapsed < delay:
            await asyncio.sleep(delay - elapsed)
        _domain_last_hit[domain] = time.monotonic()


async def fetch_html(url: str, client: httpx.AsyncClient | None = None, check_robots: bool = True) -> tuple[str, str]:
    """Fetch a page. Returns (final_url, html). Retries transient errors with backoff."""
    settings = get_settings()
    own_client = client is None
    client = client or httpx.AsyncClient(timeout=settings.crawler_timeout_seconds)
    try:
        attempts = settings.crawler_max_retries + 1
        last_exc: FetchError | None = None
        for attempt in range(attempts):
            try:
                return await _fetch_once(url, client, check_robots)
            except FetchError as exc:
                last_exc = exc
                if not exc.retryable or attempt == attempts - 1:
                    raise
                await asyncio.sleep(2 ** attempt * 2)
        raise last_exc or FetchError("unknown fetch failure")
    finally:
        if own_client:
            await client.aclose()


async def _fetch_once(url: str, client: httpx.AsyncClient, check_robots: bool) -> tuple[str, str]:
    current = url
    for _ in range(_MAX_REDIRECTS + 1):
        try:
            await assert_safe_url(current)
        except UnsafeURLError as exc:
            raise FetchError(f"Blocked URL {current}: {exc}") from None
        if check_robots and not await robots_allows(current, client):
            raise RobotsDisallowed(f"robots.txt disallows {current}")
        await _polite_wait(urlsplit(current).hostname or "")
        try:
            async with client.stream("GET", current, headers=_headers(), follow_redirects=False) as resp:
                if resp.is_redirect:
                    location = resp.headers.get("location")
                    if not location:
                        raise FetchError("Redirect without location", resp.status_code)
                    current = urljoin(current, location)
                    continue
                if resp.status_code in (429, 500, 502, 503, 504):
                    raise FetchError(f"HTTP {resp.status_code} for {current}", resp.status_code, retryable=True)
                if resp.status_code >= 400:
                    raise FetchError(f"HTTP {resp.status_code} for {current}", resp.status_code)
                ctype = resp.headers.get("content-type", "")
                if "html" not in ctype and "xml" not in ctype and "text" not in ctype:
                    raise FetchError(f"Unsupported content type {ctype!r} for {current}")
                chunks: list[bytes] = []
                size = 0
                async for chunk in resp.aiter_bytes():
                    size += len(chunk)
                    if size > _MAX_BYTES:
                        raise FetchError(f"Response too large for {current}")
                    chunks.append(chunk)
                encoding = resp.encoding or "utf-8"
                return current, b"".join(chunks).decode(encoding, errors="replace")
        except httpx.TimeoutException:
            raise FetchError(f"Timeout fetching {current}", retryable=True) from None
        except httpx.TransportError as exc:
            raise FetchError(f"Transport error fetching {current}: {exc}", retryable=True) from None
    raise FetchError(f"Too many redirects for {url}")
