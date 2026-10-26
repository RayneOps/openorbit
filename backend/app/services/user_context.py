"""Loads a user's profile/projects and produces compact summaries for AI prompts
(the full profile is never sent to the model)."""

from datetime import date

from fastapi import HTTPException

from app.db import get_db
from app.matching.engine import age_on

OPP_AI_FIELDS = (
    "id,title,type,scope,country,continent,location,format,organizer,deadline,deadline_text,application_fee,"
    "currency,prize,funding,eligibility,age_requirement,education_requirement,nationality_requirement,"
    "experience_requirement,team_requirement,project_stage,technologies,industry,themes,benefits,requirements,"
    "application_process,selection_stages,judging_criteria,previous_winner_information,competition_edition,"
    "published_applicant_count,published_finalist_count,published_winner_count,competitiveness_level,"
    "competitiveness_reasons,application_url,official_url,short_description"
)


async def load_profile(user_id: str) -> dict:
    db = await get_db()
    res = await db.table("profiles").select("*").eq("id", user_id).maybe_single().execute()
    return (res.data if res else None) or {}


async def load_projects(user_id: str) -> list[dict]:
    db = await get_db()
    return (await db.table("projects").select("*").eq("user_id", user_id).order("updated_at", desc=True).execute()).data or []


async def load_project(user_id: str, project_id: str | None) -> dict | None:
    if not project_id:
        return None
    db = await get_db()
    res = await db.table("projects").select("*").eq("id", project_id).eq("user_id", user_id).maybe_single().execute()
    if not res or not res.data:
        raise HTTPException(404, "Project not found")
    return res.data


async def load_opportunity(opportunity_id: str, fields: str = "*", allow_unpublished: bool = False) -> dict:
    db = await get_db()
    res = await db.table("opportunities").select(fields).eq("id", opportunity_id).maybe_single().execute()
    opp = res.data if res else None
    if not opp or (not allow_unpublished and opp.get("status") not in (None, "published", "expired")):
        raise HTTPException(404, "Opportunity not found")
    return opp


def profile_summary(p: dict) -> dict:
    return {k: v for k, v in {
        "age": age_on(p.get("date_of_birth"), date.today()),
        "nationality": p.get("nationality"),
        "country": p.get("country"),
        "academic_level": p.get("academic_level"),
        "field_of_study": p.get("field_of_study"),
        "institution": p.get("institution"),
        "graduation_year": p.get("graduation_year"),
        "skills": (p.get("skills") or [])[:12],
        "programming_languages": (p.get("programming_languages") or [])[:8],
        "awards": [a.get("title") if isinstance(a, dict) else a for a in (p.get("awards") or [])][:5],
        "interests": (p.get("interests") or "")[:400] or None,
    }.items() if v not in (None, [], "")}


def project_summary(p: dict | None) -> dict | None:
    if not p:
        return None
    keys = ("id", "name", "description", "problem", "solution", "target_users", "industry", "stage", "technologies",
            "team_size", "country", "users", "revenue", "funding")
    return {k: (p.get(k)[:600] if isinstance(p.get(k), str) else p.get(k)) for k in keys if p.get(k) not in (None, [], "")}
