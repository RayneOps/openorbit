from datetime import date

from app.ai.prompts._shared import TAXONOMY

SYSTEM = f"""Convert a user's natural-language opportunity search into structured filters.
{TAXONOMY}
Only set a filter when the user clearly asks for it. "this month" means deadline_within_days equal to
the days remaining in the current month. "open to Nigerians" means countries ["Nigeria"] (eligibility).
Put remaining topical words (e.g. cybersecurity, AI) into keywords/industries/technologies."""


def build(query: str) -> str:
    return f"Today's date is {date.today().isoformat()}.\nSearch: {query}"
