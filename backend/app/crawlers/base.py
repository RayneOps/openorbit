"""Shared crawler primitives: the normalized RawDocument, URL canonicalization,
content cleaning and deterministic relevance scoring (cost control before Gemini)."""

import hashlib
import re
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

from bs4 import BeautifulSoup


@dataclass
class RawDocument:
    source_url: str
    source_domain: str
    page_title: str
    content: str
    crawler: str
    discovered_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    links: list[str] = field(default_factory=list)

    @property
    def canonical_url(self) -> str:
        return canonicalize_url(self.source_url)

    @property
    def content_hash(self) -> str:
        return content_hash(self.content)

    def to_dict(self) -> dict:
        return {
            "source_url": self.source_url,
            "source_domain": self.source_domain,
            "page_title": self.page_title,
            "content": self.content,
            "discovered_at": self.discovered_at,
            "crawler": self.crawler,
        }


@dataclass
class CrawlJob:
    start_url: str
    max_pages: int = 25
    link_patterns: list[str] = field(default_factory=list)
    same_domain_only: bool = True


@dataclass
class CrawlResult:
    documents: list[RawDocument]
    errors: list[str] = field(default_factory=list)
    crawler: str = ""


class Crawler(ABC):
    name: str = "base"

    @classmethod
    def available(cls) -> tuple[bool, str]:
        """Whether this crawler can run here (dependency installed, key configured)."""
        return True, ""

    @abstractmethod
    async def crawl(self, job: CrawlJob) -> CrawlResult: ...


# ---------------------------------------------------------------------------
# URL canonicalization
# ---------------------------------------------------------------------------
_TRACKING_PARAMS = re.compile(r"^(utm_\w+|fbclid|gclid|mc_cid|mc_eid|ref|ref_src|igshid|_hs\w+|s_cid)$", re.I)


def canonicalize_url(url: str) -> str:
    """Lowercase scheme/host, drop fragments, default ports, tracking params, trailing slash, and 'www.'."""
    parts = urlsplit(url.strip())
    scheme = (parts.scheme or "https").lower()
    if scheme == "http":
        scheme = "https"
    host = (parts.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    port = parts.port
    netloc = host if port in (None, 80, 443) else f"{host}:{port}"
    path = re.sub(r"/{2,}", "/", parts.path or "/")
    if len(path) > 1 and path.endswith("/"):
        path = path[:-1]
    query = urlencode(sorted((k, v) for k, v in parse_qsl(parts.query) if not _TRACKING_PARAMS.match(k)))
    return urlunsplit((scheme, netloc, path, query, ""))


def domain_of(url: str) -> str:
    host = (urlsplit(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def content_hash(text: str) -> str:
    normalized = re.sub(r"\s+", " ", text).strip().lower()
    return hashlib.sha256(normalized.encode()).hexdigest()


# ---------------------------------------------------------------------------
# Content cleaning
# ---------------------------------------------------------------------------
_NOISE_TAGS = ["script", "style", "noscript", "svg", "iframe", "form", "nav", "footer", "header", "aside"]
_NOISE_SELECTORS = [
    "[role=navigation]", "[role=banner]", "[role=contentinfo]", ".cookie", "#cookie",
    ".newsletter", ".share", ".social", ".sidebar", ".related", ".comments", ".advert", ".ads",
]


def extract_title(soup: BeautifulSoup) -> str:
    og = soup.find("meta", property="og:title")
    if og and og.get("content"):
        return og["content"].strip()
    if soup.title and soup.title.string:
        return soup.title.string.strip()
    h1 = soup.find("h1")
    return h1.get_text(" ", strip=True) if h1 else ""


def extract_links(soup: BeautifulSoup, base_url: str) -> list[str]:
    links: list[str] = []
    seen: set[str] = set()
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if href.startswith(("mailto:", "tel:", "javascript:", "#")):
            continue
        absolute = urljoin(base_url, href)
        if not absolute.startswith(("http://", "https://")):
            continue
        canon = canonicalize_url(absolute)
        if canon not in seen:
            seen.add(canon)
            links.append(absolute)
    return links


def clean_html(html: str, base_url: str, max_chars: int = 60_000) -> tuple[str, str, list[str]]:
    """Returns (title, cleaned_text, links). Strips navigation/footer/boilerplate and repeated lines."""
    soup = BeautifulSoup(html, "lxml")
    title = extract_title(soup)
    links = extract_links(soup, base_url)
    for tag in soup(_NOISE_TAGS):
        tag.decompose()
    for selector in _NOISE_SELECTORS:
        for el in soup.select(selector):
            el.decompose()
    root = soup.find("main") or soup.find("article") or soup.body or soup
    text = root.get_text("\n", strip=True)
    return title, dedupe_lines(text)[:max_chars], links


def dedupe_lines(text: str) -> str:
    seen: set[str] = set()
    out: list[str] = []
    for line in text.splitlines():
        line = re.sub(r"\s+", " ", line).strip()
        if len(line) < 2:
            continue
        key = line.lower()
        if key in seen and len(line) < 200:
            continue
        seen.add(key)
        out.append(line)
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Relevance scoring (deterministic, pre-AI)
# ---------------------------------------------------------------------------
_STRONG = [
    "apply now", "application deadline", "deadline", "eligibility", "eligible", "applications open",
    "call for applications", "call for proposals", "how to apply", "prize", "grant", "scholarship",
    "fellowship", "hackathon", "competition", "accelerator", "incubator", "bootcamp", "internship",
    "award", "challenge", "cohort", "funding", "stipend", "fully funded", "summit", "conference",
    "pitch", "exchange program", "research opportunity", "volunteer",
]
_WEAK = ["register", "submission", "judges", "finalists", "winners", "open to", "requirements", "benefits"]
_LINK_HINTS = re.compile(
    r"(scholar|fellow|grant|hackathon|competition|challenge|accelerat|incubat|bootcamp|internship|award|"
    r"opportunit|program|programme|call|apply|summit|conference|prize|pitch|cohort|exchange|research)",
    re.I,
)


def relevance_score(title: str, content: str) -> float:
    text = f"{title}\n{content[:15000]}".lower()
    score = sum(2.0 for kw in _STRONG if kw in text) + sum(0.5 for kw in _WEAK if kw in text)
    if re.search(r"\b(20\d\d)\b", text):
        score += 0.5
    return round(score, 2)


def is_relevant_link(url: str, patterns: list[str] | None = None) -> bool:
    if patterns:
        return any(re.search(p, url, re.I) for p in patterns)
    return bool(_LINK_HINTS.search(url))


def relevant_section(content: str, max_chars: int) -> str:
    """Pick the most opportunity-dense window of the content to send to the AI (cost control)."""
    if len(content) <= max_chars:
        return content
    lines = content.splitlines()
    scores = [sum(1 for kw in _STRONG if kw in ln.lower()) for ln in lines]
    best_start, best_score, window_score = 0, -1, 0
    start = 0
    size = 0
    for end, line in enumerate(lines):
        size += len(line) + 1
        window_score += scores[end]
        while size > max_chars and start < end:
            size -= len(lines[start]) + 1
            window_score -= scores[start]
            start += 1
        if window_score > best_score:
            best_score, best_start = window_score, start
    out: list[str] = []
    total = 0
    for line in lines[best_start:]:
        if total + len(line) + 1 > max_chars:
            break
        out.append(line)
        total += len(line) + 1
    return "\n".join(out)
