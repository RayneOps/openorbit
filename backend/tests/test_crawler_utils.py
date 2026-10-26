from app.crawlers.base import (
    canonicalize_url, clean_html, content_hash, dedupe_lines, extract_links, is_relevant_link,
    relevance_score, relevant_section,
)
from bs4 import BeautifulSoup


def test_canonicalize_strips_tracking_www_fragment_and_slash():
    assert canonicalize_url("http://WWW.Example.com/path/?utm_source=x&b=2&a=1#frag") == "https://example.com/path?a=1&b=2"


def test_canonicalize_keeps_meaningful_query_and_nonstandard_port():
    assert canonicalize_url("https://example.com:8443/a?id=5") == "https://example.com:8443/a?id=5"


def test_duplicate_pages_share_canonical_url():
    a = canonicalize_url("https://example.com/hackathon?fbclid=abc")
    b = canonicalize_url("https://www.example.com/hackathon/")
    assert a == b


def test_extract_links_absolute_and_deduped():
    soup = BeautifulSoup(
        '<a href="/apply">Apply</a><a href="https://example.com/apply#x">dup</a>'
        '<a href="mailto:x@y.z">m</a><a href="javascript:void(0)">j</a>', "lxml")
    assert extract_links(soup, "https://example.com/page") == ["https://example.com/apply"]


def test_clean_html_removes_navigation_and_footer():
    html = """<html><head><title>Global AI Hackathon</title></head><body>
      <nav>Home About Contact</nav><main><h1>Global AI Hackathon</h1>
      <p>Application deadline: 1 March 2027</p></main><footer>Copyright</footer></body></html>"""
    title, text, _ = clean_html(html, "https://example.com")
    assert title == "Global AI Hackathon"
    assert "Application deadline" in text
    assert "Home About" not in text and "Copyright" not in text


def test_dedupe_lines_removes_repeats():
    assert dedupe_lines("Apply now\nApply now\nDeadline soon") == "Apply now\nDeadline soon"


def test_content_hash_ignores_whitespace_and_case():
    assert content_hash("Hello   World") == content_hash("hello world")


def test_relevance_scoring_separates_opportunities_from_noise():
    opp = relevance_score("Fellowship 2027", "Applications open. Eligibility: students. Deadline: May 1. Stipend provided.")
    noise = relevance_score("About us", "We are a team that loves coffee.")
    assert opp >= 6 and noise < 2


def test_link_relevance_default_and_patterns():
    assert is_relevant_link("https://x.org/scholarships/2027-abc")
    assert not is_relevant_link("https://x.org/about-us")
    assert is_relevant_link("https://x.org/2027/01/02/post", [r"/\d{4}/\d{2}/\d{2}/"])


def test_relevant_section_respects_budget_and_prefers_dense_region():
    filler = "\n".join(f"filler line {i}" for i in range(500))
    dense = "Eligibility: students\nDeadline: 1 May\nPrize: $1000\nHow to apply: online"
    text = filler + "\n" + dense + "\n" + filler
    section = relevant_section(text, 400)
    assert len(section) <= 400
    assert "Eligibility" in section
