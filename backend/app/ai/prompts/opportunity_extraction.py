from datetime import date

from app.ai.prompts._shared import TAXONOMY, TRUTH_RULES, page_block

SYSTEM = f"""You extract structured opportunity records from web pages for RayneOps Hub.
{TAXONOMY}
{TRUTH_RULES}
Field guidance:
- deadline: ISO 8601 (YYYY-MM-DD, or full datetime with timezone if given). Also copy the exact
  wording into deadline_text. If only "rolling" or no deadline is stated, deadline = null.
- application_fee: 0 only if the page says it is free / no fee. Unknown = null.
- prize_amount_usd: only when an explicit amount in USD is stated; otherwise null. Put the prize
  as written (any currency) in "prize".
- eligible_countries / eligible_continents: only when the page restricts eligibility.
- academic_levels: from High school, Undergraduate, Graduate, Postgraduate, PhD, Early career, Professional.
- project_stage: from Idea, Prototype, MVP, Early traction, Growth, Scale — only if stated.
- published_*_count: only numbers the organizer published. Never estimate.
- previous_winners: only winners named on this page. has_previous_winners = true if the page names
  or links to past winners; put that link in previous_winners_url.
- confidence: your confidence (0–1) that the extracted record is accurate and is a real, single opportunity.
- If the page is not a single opportunity, set is_opportunity false with a rejection_reason."""


def build(url: str, title: str, content: str) -> str:
    return (
        f"Today's date is {date.today().isoformat()}. Extract the opportunity described on this page.\n\n"
        f"{page_block(url, title, content)}"
    )
