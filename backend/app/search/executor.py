"""Search executor — bridges SearchSpec to the discovery pipeline.

Two modes:
  db     — query the existing opportunities database.
  live   — launch an agent task that runs the discovery pipeline and returns a task_id.

The caller decides which mode based on spec.mode. The /api/search route handles both.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from app.db import get_db
from app.logging_utils import log_event
from app.processing.geo import continent_of
from app.search.spec import SearchSpec


# ---------------------------------------------------------------------------
# DB search
# ---------------------------------------------------------------------------

_DB_FIELDS = (
    "id,title,slug,short_description,type,scope,country,continent,location,format,organizer,deadline,"
    "application_fee,currency,prize,prize_amount_usd,funding,eligibility,min_age,max_age,academic_levels,"
    "eligible_countries,eligible_continents,education_requirement,requirements,project_stage,min_team_size,"
    "max_team_size,technologies,industry,themes,skills,competitiveness_level,status,is_demo,official_url,"
    "application_url,nationality_requirements,residency_requirements"
)


async def db_search(spec: SearchSpec, user_id: str) -> list[dict[str, Any]]:
    """Query published opportunities using the full SearchSpec.

    Returns at most spec.max_results rows, ranked by deadline ascending.
    Never exposes cross-workspace data; all spec fields are applied server-side.
    """
    db = await get_db()
    now = datetime.now(timezone.utc)

    q = (db.table("opportunities")
         .select(_DB_FIELDS)
         .eq("status", "published")
         .is_("merged_into", "null"))

    # --- Deadline / open filters -------------------------------------------
    if spec.open_only or spec.application_status == "open":
        q = q.or_(f"deadline.is.null,deadline.gte.{now.isoformat()}")
    if spec.application_status == "closed":
        q = q.lt("deadline", now.isoformat())

    if spec.deadline_within_days:
        cutoff = (now + timedelta(days=spec.deadline_within_days)).isoformat()
        q = q.gte("deadline", now.isoformat()).lte("deadline", cutoff)

    if spec.deadline_after:
        q = q.gte("deadline", spec.deadline_after)

    # --- Category -----------------------------------------------------------
    if spec.categories:
        q = q.in_("type", spec.categories)

    # --- Scope and format ---------------------------------------------------
    if spec.scope:
        q = q.eq("scope", spec.scope)
    if spec.format:
        q = q.in_("format", [spec.format, "Hybrid"])

    # --- Financial ----------------------------------------------------------
    if spec.free_only or spec.max_fee_usd == 0:
        q = q.eq("application_fee", 0)
    elif spec.max_fee_usd is not None:
        q = q.lte("application_fee", spec.max_fee_usd)

    if spec.has_prize:
        q = q.not_.is_("prize", "null")
    if spec.min_prize_usd:
        q = q.gte("prize_amount_usd", spec.min_prize_usd)
    if spec.has_funding or spec.fully_funded:
        q = q.not_.is_("funding", "null")

    # --- Age ----------------------------------------------------------------
    if spec.min_age is not None:
        # Opportunities with no max_age restriction or whose max_age >= our min
        q = q.or_(f"max_age.is.null,max_age.gte.{spec.min_age}")
    if spec.max_age is not None:
        q = q.or_(f"min_age.is.null,min_age.lte.{spec.max_age}")

    # --- Academic levels ----------------------------------------------------
    if spec.academic_levels:
        level_clauses = ",".join(
            f'academic_levels.cs.{{"{lv}"}}'
            for lv in spec.academic_levels
        )
        q = q.or_(f"{level_clauses},academic_levels.is.null")

    # --- Startup stage ------------------------------------------------------
    if spec.startup_stage:
        stage_clauses = ",".join(
            f'project_stage.eq."{s}"'
            for s in spec.startup_stage
        )
        q = q.or_(stage_clauses)

    # --- Geographic (countries + nationality + residency) -------------------
    geo_clauses: list[str] = []
    all_countries = list(dict.fromkeys(spec.countries + spec.nationality + spec.residency))
    for country in all_countries:
        geo_clauses += [
            f'eligible_countries.cs.{{"{country}"}}',
            f'country.eq."{country}"',
        ]
        cont = continent_of(country)
        if cont:
            geo_clauses += [
                f'eligible_continents.cs.{{"{cont}"}}',
                f'and(scope.eq.Continental,continent.eq."{cont}")',
            ]
    for cont in spec.continents:
        geo_clauses += [
            f'eligible_continents.cs.{{"{cont}"}}',
            f'continent.eq."{cont}"',
        ]
    if geo_clauses:
        geo_clauses.append("scope.eq.International")
        q = q.or_(",".join(dict.fromkeys(geo_clauses)))

    # --- Full-text (keywords + industries + technologies) -------------------
    terms = [
        t for t in spec.keywords + spec.industries + spec.technologies
        if t and t not in spec.excluded_keywords
    ]
    if terms:
        q = q.filter("search", "wfts(english)", " or ".join(dict.fromkeys(terms)))

    res = await q.order("deadline", desc=False, nullsfirst=False).limit(spec.max_results).execute()
    rows: list[dict] = res.data or []

    # Keyword fallback: if the text filter produced nothing, retry without it
    if not rows and terms:
        spec_relaxed = spec.model_copy(update={"keywords": [], "industries": [], "technologies": []})
        return await db_search(spec_relaxed, user_id)

    # Post-filter: remove excluded keywords (can't do this efficiently server-side)
    if spec.excluded_keywords and rows:
        excl = {kw.lower() for kw in spec.excluded_keywords}
        filtered = []
        for row in rows:
            text = " ".join([
                str(row.get("title") or ""),
                str(row.get("short_description") or ""),
                str(row.get("themes") or ""),
            ]).lower()
            if not any(ex in text for ex in excl):
                filtered.append(row)
        rows = filtered

    await log_event(
        "search", "info", "db_search_done",
        f"user={user_id} results={len(rows)} spec_mode={spec.mode}",
    )
    return rows


# ---------------------------------------------------------------------------
# Live discovery (agent task)
# ---------------------------------------------------------------------------

async def live_search(
    spec: SearchSpec,
    user_id: str,
    workspace_id: str | None = None,
) -> dict[str, Any]:
    """Launch a discovery agent task for the given spec.

    Does NOT block — returns immediately with the task_id so the caller can poll.
    The agent orchestrator picks up the queued task and runs the discovery pipeline.
    """
    from app.search.planner import parse_spec

    intent = spec.to_search_intent()
    description = spec.describe()

    # Build natural-language instructions for the orchestrator
    instructions = (
        f"Live discovery search: {description}. "
        f"Use the discovery pipeline to find new opportunities matching: "
        f"{', '.join(spec.keywords + spec.categories) or 'general opportunities'}. "
        f"Workspace: {workspace_id or 'personal'}."
    )
    if spec.custom_instructions:
        instructions += f" Extra instructions: {spec.custom_instructions}"
    if spec.target_domains:
        instructions += f" Restrict crawling to: {', '.join(spec.target_domains)}."

    db = await get_db()

    # Rate-limit: max 3 concurrent live searches per user
    active = (await db.table("agent_tasks")
              .select("id", count="exact", head=True)
              .eq("user_id", user_id)
              .eq("title", "Live Discovery")
              .in_("status", ["queued", "planning", "running"])
              .execute()).count or 0
    if active >= 3:
        raise ValueError("Too many active live discovery tasks. Please wait for one to finish.")

    import json
    row = (await db.table("agent_tasks").insert({
        "user_id": user_id,
        "workspace_id": workspace_id,
        "title": f"Live Discovery: {description[:80]}",
        "instructions": instructions,
        "status": "queued",
        "agents_involved": ["Chief Orchestrator", "Search Planner", "Discovery Agent", "Crawling Agent", "Extraction Agent"],
        "metadata": {"spec": json.loads(spec.model_dump_json()), "origin": "live_search"},
    }).execute()).data[0]

    task_id = row["id"]

    # Schedule orchestrator to pick it up (import here to avoid circular)
    from app.agents.orchestrator import run_task_background
    import asyncio
    asyncio.ensure_future(run_task_background(task_id, user_id))

    await log_event(
        "search", "info", "live_search_queued",
        f"user={user_id} task={task_id} spec={description[:60]}",
    )
    return {"task_id": task_id, "status": "queued", "description": description}
