"""Server-side opportunity queries from a SearchIntent (used by the advisor and project matching)."""

from datetime import datetime, timedelta, timezone

from app.ai.schemas import SearchIntent
from app.db import get_db
from app.processing.geo import continent_of

LIST_FIELDS = (
    "id,title,slug,short_description,type,scope,country,continent,location,format,organizer,deadline,"
    "application_fee,currency,prize,prize_amount_usd,funding,eligibility,min_age,max_age,academic_levels,"
    "eligible_countries,eligible_continents,education_requirement,requirements,project_stage,min_team_size,"
    "max_team_size,technologies,industry,themes,skills,competitiveness_level,status,is_demo,official_url,application_url"
)


async def search_opportunities(intent: SearchIntent, limit: int = 60) -> list[dict]:
    db = await get_db()
    q = db.table("opportunities").select(LIST_FIELDS).eq("status", "published").is_("merged_into", "null")
    now = datetime.now(timezone.utc)
    if intent.open_only:
        q = q.or_(f"deadline.is.null,deadline.gte.{now.isoformat()}")
    if intent.deadline_within_days:
        q = q.gte("deadline", now.isoformat()).lte("deadline", (now + timedelta(days=intent.deadline_within_days)).isoformat())
    if intent.types:
        q = q.in_("type", intent.types)
    if intent.scope:
        q = q.eq("scope", intent.scope)
    if intent.format:
        q = q.in_("format", [intent.format, "Hybrid"])
    if intent.free_only:
        q = q.eq("application_fee", 0)
    if intent.has_prize:
        q = q.not_.is_("prize", "null")
    if intent.has_funding:
        q = q.not_.is_("funding", "null")

    geo_clauses: list[str] = []
    for country in intent.countries:
        geo_clauses += [f'eligible_countries.cs.{{"{country}"}}', f'country.eq."{country}"']
        cont = continent_of(country)
        if cont:
            geo_clauses += [f'eligible_continents.cs.{{"{cont}"}}', f'and(scope.eq.Continental,continent.eq."{cont}")']
    for cont in intent.continents:
        geo_clauses += [f'eligible_continents.cs.{{"{cont}"}}', f'continent.eq."{cont}"']
    if geo_clauses:
        geo_clauses.append("scope.eq.International")
        q = q.or_(",".join(dict.fromkeys(geo_clauses)))

    terms = [t for t in intent.keywords + intent.industries + intent.technologies if t]
    if terms:
        # websearch_to_tsquery via filter() — text_search() returns a builder that cannot be ordered/limited.
        q = q.filter("search", "wfts(english)", " or ".join(dict.fromkeys(terms)))

    res = await q.order("deadline", desc=False, nullsfirst=False).limit(limit).execute()
    rows = res.data or []
    if not rows and terms:
        # Keywords too narrow — retry without text filter; the matching engine ranks relevance.
        relaxed = intent.model_copy(update={"keywords": [], "industries": [], "technologies": []})
        return await search_opportunities(relaxed, limit)
    return rows
