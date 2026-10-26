"""Natural-language search → structured filters.

The deterministic parser handles the common patterns instantly and for free. Gemini is used
only to refine queries the parser could not fully interpret (when configured)."""

import calendar
import re
from datetime import date

from app.ai.schemas import SearchIntent
from app.processing.geo import ALL_COUNTRIES, CONTINENT_DEMONYMS, DEMONYMS, normalize_continent

_TYPE_PHRASES: list[tuple[str, list[str]]] = [
    ("startup competition", ["Startup Competitions"]),
    ("pitch competition", ["Pitch Competitions"]),
    ("innovation challenge", ["Innovation Competitions"]),
    ("innovation competition", ["Innovation Competitions"]),
    ("business challenge", ["Business Challenges"]),
    ("research opportunit", ["Research Opportunities"]),
    ("exchange program", ["Exchange Programs"]),
    ("entrepreneurship program", ["Entrepreneurship Programs"]),
    ("training program", ["Training Programs"]),
    ("scholarship", ["Scholarships"]),
    ("fellowship", ["Fellowships"]),
    ("grant", ["Grants"]),
    ("hackathon", ["Hackathons"]),
    ("incubator", ["Incubators"]),
    ("accelerator", ["Accelerators"]),
    ("bootcamp", ["Bootcamps"]),
    ("conference", ["Conferences"]),
    ("summit", ["Summits"]),
    ("award", ["Awards"]),
    ("internship", ["Internships"]),
    ("volunteer", ["Volunteering"]),
    ("challenge", ["Innovation Competitions", "Business Challenges", "Hackathons"]),
    ("competition", ["Hackathons", "Pitch Competitions", "Innovation Competitions", "Startup Competitions",
                     "Business Challenges"]),
]
_STOP = set("""find show me list any all some the a an for of to in on with and or that are is my i
currently open now available please opportunities opportunity which who what where closing close
applications application this month week soon next days day free cash prizes prize funded fully
students student graduates graduate startups startup program programs programme international global
worldwide competitions competition challenges challenge""".split())


def parse(query: str, today: date | None = None) -> tuple[SearchIntent, bool]:
    """Returns (intent, confident). confident=False means Gemini refinement may help."""
    today = today or date.today()
    q = " " + query.lower().strip() + " "
    intent = SearchIntent()
    consumed: set[str] = set()

    specific: list[str] = []
    generic: list[str] = []
    for phrase, types in _TYPE_PHRASES:
        if phrase in q:
            target = generic if phrase in ("challenge", "competition") else specific
            target.extend(t for t in types if t not in target)
            consumed.update(phrase.split())
            if target is specific:
                q = q.replace(phrase, " ")
    # A specific type ("startup competition") wins over the generic expansion of "competition".
    intent.types = specific or generic

    if re.search(r"\b(international|global|worldwide)\b", q):
        intent.scope = "International"
    for dem, cont in CONTINENT_DEMONYMS.items():
        if re.search(rf"\b{dem}s?\b", q):
            intent.continents.append(cont)
            consumed.add(dem)
    for word in re.findall(r"[a-z]+", q):
        cont = normalize_continent(word)
        if cont and cont != "Global" and cont not in intent.continents:
            intent.continents.append(cont)
            consumed.add(word)
    for dem, country in DEMONYMS.items():
        if re.search(rf"\b{dem}s?\b", q) and country not in intent.countries:
            intent.countries.append(country)
            consumed.update(dem.split())
    for country in ALL_COUNTRIES:
        if re.search(rf"\b{re.escape(country.lower())}\b", q) and country not in intent.countries:
            intent.countries.append(country)
            consumed.update(country.lower().split())

    if re.search(r"\bfree\b|no (application )?fee", q):
        intent.free_only = True
    if re.search(r"cash prize|prize money|\bprizes?\b", q):
        intent.has_prize = True
    if re.search(r"fully[- ]funded|\bfunded\b|funding|stipend", q):
        intent.has_funding = True
    if re.search(r"\b(online|virtual|remote)\b", q):
        intent.format = "Online"
    elif re.search(r"in[- ]person|on[- ]?site", q):
        intent.format = "In-person"

    if "this month" in q:
        intent.deadline_within_days = calendar.monthrange(today.year, today.month)[1] - today.day
    elif "this week" in q:
        intent.deadline_within_days = 7
    elif m := re.search(r"next (\d{1,3}) days", q):
        intent.deadline_within_days = int(m.group(1))
    elif re.search(r"closing soon|deadline soon|ending soon|urgent", q):
        intent.deadline_within_days = 14

    if re.search(r"\bstudents?\b|undergrad", q):
        intent.audience = "students"
    elif re.search(r"\bgraduates?\b", q):
        intent.audience = "graduates"
    elif re.search(r"\bstartups?\b|founders?", q):
        intent.audience = "startups"

    words = [w.strip(".") for w in re.findall(r"[a-z0-9+#.]+", q)]
    words = [w for w in words if w not in _STOP and w not in consumed and w.rstrip("s") not in consumed and len(w) > 1]
    words = [w for w in words if not re.fullmatch(r"(20\d\d|nigerians?|africans?)", w)]
    intent.keywords = words[:8]

    understood = bool(intent.types or intent.countries or intent.continents or intent.scope
                      or intent.deadline_within_days or intent.free_only)
    confident = understood and len(intent.keywords) <= 3
    return intent, confident


async def parse_with_ai(query: str, user_id: str | None = None) -> tuple[SearchIntent, str]:
    """Deterministic first; Gemini only when the parser is unsure and Gemini is configured."""
    intent, confident = parse(query)
    if confident:
        return intent, "rules"
    from app.config import get_settings

    if not get_settings().gemini_configured:
        return intent, "rules"
    from app.ai.prompts import search_parse
    from app.ai.provider import AIError, get_ai
    from app.processing.normalize import normalize_type

    try:
        ai_intent = await get_ai().generate_json("search_parse", search_parse.SYSTEM, search_parse.build(query),
                                                 SearchIntent, light=True, user_id=user_id)
    except AIError:
        return intent, "rules"
    ai_intent.types = [t for t in (normalize_type(t) for t in ai_intent.types) if t]
    return ai_intent, "ai"
