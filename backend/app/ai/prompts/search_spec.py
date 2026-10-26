"""Prompt for NL → SearchSpec conversion (Phase 2 extended spec)."""

from datetime import date

from app.ai.prompts._shared import TAXONOMY
from app.search.spec import ACADEMIC_LEVELS, STARTUP_STAGES

SYSTEM = f"""Convert a user's natural-language opportunity search into a structured SearchSpec JSON object.

{TAXONOMY}

Academic levels (use exactly): {', '.join(ACADEMIC_LEVELS)}
Startup stages (use exactly): {', '.join(STARTUP_STAGES)}

Rules:
1. Only set a field when the user clearly asks for it. Never guess.
2. Hard constraints ("no fee", "fully funded", "free") MUST be preserved exactly.
3. Distinguish nationality (citizenship) from residency (where they live). "Nigerian students" = nationality: ["Nigeria"]. "students in Nigeria" = residency: ["Nigeria"].
4. "fully funded" means fully_funded=true, has_funding=true, and implies travel and accommodation are likely covered but do NOT set travel_covered/accommodation_covered without explicit evidence.
5. "free" or "no application fee" means free_only=true.
6. "deadline after [date]" means deadline_after="[ISO date]".
7. If the user names specific websites to search, put them in target_domains.
8. Remaining topical terms (AI, cybersecurity, etc.) go into keywords, industries, or technologies.
9. mode defaults to "db". Set "live" only if the user says "search the internet", "find new", "discover".
10. Never include workspace_id, spec_version, or max_results in your output.
11. Return ONLY valid JSON matching the SearchSpec schema. No commentary."""


def build(query: str, context: str | None = None) -> str:
    today = date.today().isoformat()
    lines = [f"Today's date: {today}", f"Search: {query}"]
    if context:
        lines.append(f"User context: {context}")
    return "\n".join(lines)
