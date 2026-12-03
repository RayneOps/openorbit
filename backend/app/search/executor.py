"""Search executor — bridges SearchSpec to the database and to live discovery.

Two modes:
  db     — query the existing opportunities database (published, non-merged only).
  live   — create a durable agent task that runs the discovery pipeline; returns a task_id.

Every value that is interpolated into a PostgREST filter string is either taken from a closed
vocabulary (categories, academic levels, stages) or sanitised by `_safe_term` so it cannot change
the filter's logic (no commas, parentheses, quotes or braces).
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from typing import Any

from app.db import get_db
from app.logging_utils import log_event
from app.processing.geo import continent_of
from app.search.spec import SearchSpec

# Columns that exist on public.opportunities (see supabase/migrations/0001_init.sql).
_DB_FIELDS = (
    "id,title,slug,short_description,type,scope,country,continent,location,format,organizer,deadline,"
    "application_fee,currency,prize,prize_amount_usd,funding,eligibility,min_age,max_age,academic_levels,"
    "eligible_countries,eligible_continents,education_requirement,nationality_requirement,requirements,"
    "project_stage,min_team_size,max_team_size,technologies,industry,themes,skills,competitiveness_level,"
    "status,is_demo,official_url,application_url"
)

_SAFE_TERM = re.compile(r"^[\w .'&/+-]{1,80}$", re.UNICODE)
LIVE_SEARCH_MAX_ACTIVE = 3


class SpecFilterError(ValueError):
    """The spec contains a value that cannot be used as a filter."""


def _safe_term(value: str, field: str) -> str:
    v = (value or "").strip()
    if not _SAFE_TERM.match(v) or "," in v or "(" in v or ")" in v:
        raise SpecFilterError(f"{field}: unsupported characters in {value!r}")
    return v


def _pg_array(values: list[str]) -> str:
    """PostgREST array literal with each element double-quoted: {"a","b"}."""
    return "{" + ",".join(f'"{v}"' for v in values) + "}"


def _apply_or_groups(q, groups: list[str]):
    """AND together several OR groups. PostgREST's `and=(or(...),or(...))` keeps each group intact."""
    groups = [g for g in groups if g]
    if not groups:
        return q
    if len(groups) == 1:
        return q.or_(groups[0])
    q.request.params = q.request.params.add("and", "(" + ",".join(f"or({g})" for g in groups) + ")")
    return q


def build_filters(spec: SearchSpec, now: datetime | None = None) -> dict[str, Any]:
    """Pure translation of a spec into filter parts. Kept separate so it can be unit-tested."""
    now = now or datetime.now(timezone.utc)
    simple: list[tuple[str, str, Any]] = []   # (method, column, value)
    or_groups: list[str] = []

    if spec.application_status == "closed":
        simple.append(("lt", "deadline", now.isoformat()))
    elif spec.open_only or spec.application_status == "open":
        or_groups.append(f"deadline.is.null,deadline.gte.{now.isoformat()}")

    if spec.deadline_within_days:
        simple.append(("gte", "deadline", now.isoformat()))
        simple.append(("lte", "deadline", (now + timedelta(days=spec.deadline_within_days)).isoformat()))
    if spec.deadline_after:
        try:
            simple.append(("gte", "deadline", date.fromisoformat(spec.deadline_after).isoformat()))
        except ValueError as exc:
            raise SpecFilterError(f"deadline_after is not an ISO date: {spec.deadline_after!r}") from exc

    if spec.categories:
        simple.append(("in_", "type", spec.categories))
    if spec.scope:
        simple.append(("eq", "scope", spec.scope))
    if spec.format:
        simple.append(("in_", "format", [spec.format, "Hybrid"]))

    if spec.free_only or spec.max_fee_usd == 0:
        simple.append(("eq", "application_fee", 0))
    elif spec.max_fee_usd is not None:
        simple.append(("lte", "application_fee", spec.max_fee_usd))
    if spec.has_prize:
        simple.append(("not_null", "prize", None))
    if spec.min_prize_usd:
        simple.append(("gte", "prize_amount_usd", spec.min_prize_usd))
    if spec.has_funding or spec.fully_funded:
        simple.append(("not_null", "funding", None))

    # Age: an opportunity with no stated bound is not excluded.
    if spec.min_age is not None:
        or_groups.append(f"max_age.is.null,max_age.gte.{int(spec.min_age)}")
    if spec.max_age is not None:
        or_groups.append(f"min_age.is.null,min_age.lte.{int(spec.max_age)}")

    # Arrays are NOT NULL DEFAULT '{}' — an empty array means "no restriction stated".
    if spec.academic_levels:
        or_groups.append(f"academic_levels.ov.{_pg_array(spec.academic_levels)},academic_levels.eq.{{}}")
    if spec.startup_stage:
        or_groups.append(f"project_stage.ov.{_pg_array(spec.startup_stage)},project_stage.eq.{{}}")

    # Geography. Nationality and residency are both matched against the stated eligible countries /
    # continents (the schema has no separate residency column); International opportunities and those
    # without any country restriction stay in.
    geo: list[str] = []
    places = list(dict.fromkeys(spec.countries + spec.nationality + spec.residency))
    for raw in places:
        country = _safe_term(raw, "country")
        geo += [f'eligible_countries.cs.{{"{country}"}}', f'country.eq."{country}"']
        cont = continent_of(country)
        if cont:
            geo += [f'eligible_continents.cs.{{"{cont}"}}', f'and(scope.eq.Continental,continent.eq."{cont}")']
    for raw in spec.continents:
        cont = _safe_term(raw, "continent")
        geo += [f'eligible_continents.cs.{{"{cont}"}}', f'continent.eq."{cont}"']
    if geo:
        geo.append("scope.eq.International")
        if spec.nationality or spec.residency:
            # unrestricted-by-country opportunities are open to any nationality
            geo.append("and(eligible_countries.eq.{},eligible_continents.eq.{})")
        or_groups.append(",".join(dict.fromkeys(geo)))

    excluded = {k.lower() for k in spec.excluded_keywords}
    terms = [t.strip() for t in spec.keywords + spec.industries + spec.technologies
             if t and t.strip() and t.lower() not in excluded]
    text_query = " or ".join(dict.fromkeys(_safe_term(t, "keyword") for t in terms)) if terms else None

    return {"simple": simple, "or_groups": or_groups, "text": text_query}


def _apply(q, parts: dict[str, Any]):
    for method, column, value in parts["simple"]:
        if method == "not_null":
            q = q.not_.is_(column, "null")
        else:
            q = getattr(q, method)(column, value)
    q = _apply_or_groups(q, parts["or_groups"])
    if parts["text"]:
        q = q.filter("search", "wfts(english)", parts["text"])
    return q


async def db_search(spec: SearchSpec, user_id: str) -> list[dict[str, Any]]:
    """Query published, non-merged opportunities using the full SearchSpec.

    Opportunities are platform-wide (not workspace-scoped); `user_id` is used for logging only.
    Returns at most spec.max_results rows, ordered by deadline (soonest first, nulls last).
    """
    db = await get_db()
    parts = build_filters(spec)
    q = db.table("opportunities").select(_DB_FIELDS).eq("status", "published").is_("merged_into", "null")
    res = await _apply(q, parts).order("deadline", desc=False, nullsfirst=False).limit(spec.max_results).execute()
    rows: list[dict] = res.data or []

    # If the text filter alone produced nothing, retry once without it (other filters still apply).
    if not rows and parts["text"]:
        relaxed = {**parts, "text": None}
        q = db.table("opportunities").select(_DB_FIELDS).eq("status", "published").is_("merged_into", "null")
        res = await _apply(q, relaxed).order("deadline", desc=False, nullsfirst=False).limit(spec.max_results).execute()
        rows = res.data or []

    if spec.excluded_keywords and rows:
        excl = {kw.lower() for kw in spec.excluded_keywords}
        rows = [r for r in rows if not any(
            ex in " ".join([str(r.get("title") or ""), str(r.get("short_description") or ""),
                            str(r.get("themes") or "")]).lower() for ex in excl)]

    await log_event("search", "info", "db_search_done", f"user={user_id} results={len(rows)} spec_mode={spec.mode}")
    return rows


async def count_active_live_searches(user_id: str) -> int:
    db = await get_db()
    res = await (db.table("agent_tasks").select("id", count="exact", head=True)
                 .eq("user_id", user_id).eq("metadata->>origin", "live_search")
                 .in_("status", ["queued", "planning", "running", "waiting_approval"]).execute())
    return res.count or 0


class LiveSearchLimitError(RuntimeError):
    pass


async def live_search(spec: SearchSpec, user_id: str, workspace_id: str | None = None) -> dict[str, Any]:
    """Create a durable live-discovery agent task and hand it to the task runtime.

    Returns immediately; the task runs inline (if enabled) or on the jobs worker.
    """
    from app.agents.runtime import dispatch

    if await count_active_live_searches(user_id) >= LIVE_SEARCH_MAX_ACTIVE:
        raise LiveSearchLimitError("Too many active live discovery tasks. Please wait for one to finish.")

    description = spec.describe()
    instructions = (
        f"Live discovery search: {description}. "
        f"Find new opportunities matching: {', '.join(spec.keywords + spec.categories) or 'general opportunities'}."
    )
    if spec.target_domains:
        instructions += f" Restrict to: {', '.join(spec.target_domains[:10])}."

    db = await get_db()
    row = (await db.table("agent_tasks").insert({
        "user_id": user_id,
        "workspace_id": workspace_id,
        "title": f"Live Discovery: {description[:80]}",
        "instructions": instructions,
        "status": "queued",
        "agents_involved": ["Chief Orchestrator", "Search Planner", "Discovery Agent", "Crawling Agent",
                            "Extraction Agent"],
        "metadata": {"spec": spec.model_dump(mode="json"), "origin": "live_search"},
    }).execute()).data[0]

    await dispatch(row["id"])
    await log_event("search", "info", "live_search_queued", f"user={user_id} task={row['id']}")
    return {"task_id": row["id"], "status": "queued", "description": description}
