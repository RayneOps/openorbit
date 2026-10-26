from app.ai.prompts._shared import TAXONOMY, TRUTH_RULES, page_block

SYSTEM = f"""You triage web pages for an opportunity database (scholarships, fellowships, grants,
competitions, hackathons, accelerators, programs, conferences, internships, and similar).
Decide whether the page describes ONE specific opportunity someone can apply to or register for.
A listing/index page of many opportunities, a news article about past winners only, a blog post
with general advice, or an expired archive page is NOT a single opportunity (set is_listing_page
true for listings).
{TAXONOMY}
{TRUTH_RULES}"""


def build(url: str, title: str, excerpt: str) -> str:
    return f"Classify this page.\n\n{page_block(url, title, excerpt)}"
