"""Natural-language → SearchSpec.

Deterministic rules first, AI refinement when available and needed.
Hard filters (free_only, fully_funded, etc.) are NEVER silently dropped.
"""

import re
from datetime import date

from app.search.nl_query import parse as _legacy_parse
from app.search.spec import ACADEMIC_LEVELS, STARTUP_STAGES, SearchSpec


# ---------------------------------------------------------------------------
# Deterministic parser
# ---------------------------------------------------------------------------

def parse_spec(query: str, today: date | None = None) -> tuple[SearchSpec, bool]:
    """
    Returns (spec, confident).
    confident=True means the deterministic parser is certain enough; no AI needed.
    """
    today = today or date.today()
    # Re-use existing deterministic parser for the well-tested fields.
    intent, confident = _legacy_parse(query, today)
    spec = SearchSpec(
        categories=intent.types,
        keywords=intent.keywords,
        scope=intent.scope,
        countries=intent.countries,
        continents=intent.continents,
        format=intent.format,
        free_only=intent.free_only,
        has_prize=intent.has_prize,
        has_funding=intent.has_funding,
        deadline_within_days=intent.deadline_within_days,
        open_only=intent.open_only,
        industries=intent.industries,
        technologies=intent.technologies,
    )

    q = " " + query.lower() + " "

    # Hard constraint: fully funded
    if re.search(r"fully[- ]?funded|full[- ]?scholarship|all expenses? (paid|covered)", q):
        spec.fully_funded = True
        spec.has_funding = True

    # Travel and accommodation
    if re.search(r"travel (covered|paid|sponsored|included|grant)|flight(s)? (paid|covered|included)", q):
        spec.travel_covered = True
    if re.search(r"accommodation (covered|paid|included|provided)|lodging (covered|provided|included)", q):
        spec.accommodation_covered = True

    # Nationality vs residency
    if re.search(r"nigerian students|nigerian applicants|open to nigerians|for nigerians", q):
        if "Nigeria" not in spec.nationality:
            spec.nationality.append("Nigeria")
    if re.search(r"students in nigeria|based in nigeria|living in nigeria|resident.*nigeria", q):
        if "Nigeria" not in spec.residency:
            spec.residency.append("Nigeria")

    # Generalised nationality extraction (user says "[country] students/applicants")
    from app.processing.geo import ALL_COUNTRIES, DEMONYMS
    for dem, country in DEMONYMS.items():
        if re.search(rf"\b{dem}s?\b", q) and country not in spec.nationality:
            spec.nationality.append(country)
    for country in ALL_COUNTRIES:
        if re.search(rf"\bstudents in {re.escape(country.lower())}\b", q) and country not in spec.residency:
            spec.residency.append(country)

    # Academic level
    for level in ACADEMIC_LEVELS:
        if level.lower() in q:
            if level not in spec.academic_levels:
                spec.academic_levels.append(level)
    if re.search(r"\bundergrad(uate)?\b", q) and "Undergraduate" not in spec.academic_levels:
        spec.academic_levels.append("Undergraduate")
    if re.search(r"\bpostgrad(uate)?\b|\bmasters?\b|\bmscs?\b", q) and "Postgraduate" not in spec.academic_levels:
        spec.academic_levels.append("Postgraduate")
    if re.search(r"\bphd\b|\bdoctoral\b|\bdoctorate\b", q) and "PhD" not in spec.academic_levels:
        spec.academic_levels.append("PhD")

    # Startup stage
    for stage in STARTUP_STAGES:
        if stage.lower() in q:
            if stage not in spec.startup_stage:
                spec.startup_stage.append(stage)

    # Age requirements
    if m := re.search(r"under (\d{2})", q):
        spec.max_age = int(m.group(1)) - 1
    if m := re.search(r"above (\d{2})|over (\d{2})", q):
        spec.min_age = int(m.group(1) or m.group(2))
    if m := re.search(r"aged? (\d{2})(?:\s*[-–]\s*(\d{2}))?", q):
        spec.min_age = int(m.group(1))
        if m.group(2):
            spec.max_age = int(m.group(2))

    # Prize floor
    if m := re.search(r"\$\s*([\d,]+)\s*(k|thousand)?.*prize", q):
        try:
            amount = float(m.group(1).replace(",", ""))
            if m.group(2):
                amount *= 1000
            spec.min_prize_usd = amount
            spec.has_prize = True
        except ValueError:
            pass

    # Mode: live discovery
    if re.search(r"\bsearch (the )?(internet|web|online)\b|find new|discover new|live search", q):
        spec.mode = "live"

    # Deadline after
    if m := re.search(r"after (\w+ \d{4}|\d{4}-\d{2}-\d{2}|january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})?", q):
        raw = m.group(0).replace("after ", "").strip()
        # Try ISO first
        try:
            date.fromisoformat(raw)
            spec.deadline_after = raw
        except ValueError:
            pass  # Non-ISO month name — leave for AI

    # Excluded keywords
    for m in re.finditer(r"(?:without|not|exclude|except|no)\s+([a-z][a-z\s]{2,20}?)(?:\s|$|,)", q):
        word = m.group(1).strip().rstrip(" ,.")
        if word and word not in spec.excluded_keywords:
            spec.excluded_keywords.append(word)

    # Target domains
    for m in re.finditer(r"on\s+([a-z0-9\-]+\.(?:com|org|net|io|edu|gov|africa|app))", q):
        dom = m.group(1)
        if dom not in spec.target_domains:
            spec.target_domains.append(dom)

    errors = spec.validate_hard_filters()
    # confident = legacy parser was confident AND no extra fields needed AI
    new_confident = confident and not errors

    return spec, new_confident


async def plan_with_ai(
    query: str,
    user_id: str | None = None,
    context: str | None = None,
    workspace_id: str | None = None,
) -> tuple[SearchSpec, str]:
    """
    Full pipeline: deterministic parse first, AI only when needed.
    Returns (spec, method) where method is 'rules' or 'ai'.
    """
    spec, confident = parse_spec(query)
    if workspace_id:
        spec.workspace_id = workspace_id

    if confident:
        return spec, "rules"

    from app.config import get_settings
    if not get_settings().gemini_configured:
        return spec, "rules"

    from app.ai.prompts import search_spec as spec_prompt
    from app.ai.provider import AIError, get_ai

    try:
        ai_spec = await get_ai().generate_json(
            "search_spec",
            spec_prompt.SYSTEM,
            spec_prompt.build(query, context),
            SearchSpec,
            light=True,
            user_id=user_id,
        )
        # Preserve hard constraints from deterministic pass
        # — never let AI drop free_only, fully_funded, or nationality
        if spec.free_only:
            ai_spec.free_only = True
            ai_spec.max_fee_usd = 0.0
        if spec.fully_funded:
            ai_spec.fully_funded = True
            ai_spec.has_funding = True
        if spec.nationality:
            for nat in spec.nationality:
                if nat not in ai_spec.nationality:
                    ai_spec.nationality.append(nat)

        if workspace_id:
            ai_spec.workspace_id = workspace_id

        ai_spec.validate_hard_filters()
        return ai_spec, "ai"
    except AIError:
        return spec, "rules"
