"""OpenOrbit Advisor. Gemini handles conversation and interpretation; the database search and the
matching engine decide which opportunities are shown and how well they fit."""

from app.ai.prompts import advisor as advisor_prompt
from app.ai.prompts import application_preparation, competition_analysis
from app.ai.provider import get_ai
from app.ai.schemas import AdvisorTurn, ApplicationChecklist, CompetitionAnalysis, SearchIntent
from app.db import get_db
from app.matching.engine import match, rank
from app.search.query import search_opportunities
from app.services.user_context import (
    OPP_AI_FIELDS, load_opportunity, load_profile, load_project, load_projects, profile_summary, project_summary,
)

MODES = set(advisor_prompt.MODES)


def _card(opp: dict, result) -> dict:
    return {
        "id": opp["id"], "slug": opp["slug"], "title": opp["title"], "type": opp["type"], "scope": opp.get("scope"),
        "deadline": opp.get("deadline"), "prize": opp.get("prize"), "organizer": opp.get("organizer"),
        "application_fee": opp.get("application_fee"), "competitiveness_level": opp.get("competitiveness_level"),
        "is_demo": opp.get("is_demo", False), "match": result.to_dict(),
    }


def _merge_project_facts(project: dict | None, learned: dict) -> dict | None:
    """Facts learned in chat augment (never overwrite) the stored project for matching purposes."""
    if not learned:
        return project
    merged = dict(project or {"name": "Your project"})
    if learned.get("stage") and not merged.get("stage"):
        merged["stage"] = learned["stage"].strip().title() if learned["stage"].lower() != "mvp" else "MVP"
    if learned.get("industry") and not merged.get("industry"):
        merged["industry"] = [s.strip() for s in learned["industry"].split(",")]
    if learned.get("country") and not merged.get("country"):
        merged["country"] = learned["country"]
    if learned.get("team_size") and not merged.get("team_size"):
        try:
            merged["team_size"] = int("".join(ch for ch in learned["team_size"] if ch.isdigit()) or 0) or None
        except ValueError:
            pass
    if learned.get("problem") and not merged.get("description"):
        merged["description"] = learned["problem"]
    return merged


async def chat(user_id: str, message: str, conversation_id: str | None, mode: str,
               project_id: str | None, opportunity_id: str | None) -> dict:
    db = await get_db()
    mode = mode if mode in MODES else "find"

    if conversation_id:
        conv = (await db.table("advisor_conversations").select("*").eq("id", conversation_id)
                .eq("user_id", user_id).maybe_single().execute())
        conv = conv.data if conv else None
        if not conv:
            raise ValueError("Conversation not found")
        project_id = project_id or conv.get("project_id")
        opportunity_id = opportunity_id or conv.get("opportunity_id")
    else:
        conv = (await db.table("advisor_conversations").insert({
            "user_id": user_id, "mode": mode, "title": message[:80], "project_id": project_id,
            "opportunity_id": opportunity_id,
        }).execute()).data[0]

    history = (await db.table("advisor_messages").select("role,content").eq("conversation_id", conv["id"])
               .order("created_at").limit(40).execute()).data or []
    await db.table("advisor_messages").insert({"conversation_id": conv["id"], "role": "user", "content": message}).execute()

    profile = await load_profile(user_id)
    project = await load_project(user_id, project_id)
    learned: dict = dict(conv.get("context") or {})
    results: list[dict] = []
    analysis: dict | None = None

    if mode in ("competition", "winners", "prepare") and opportunity_id:
        reply, analysis = await _opportunity_mode(mode, user_id, opportunity_id, profile, project)
    else:
        projects = [project_summary(p) for p in (await load_projects(user_id))[:6]]
        turn = await get_ai().generate_json(
            "advisor", advisor_prompt.SYSTEM,
            advisor_prompt.build(mode, history, profile_summary(profile), projects, project_summary(project),
                                 learned, message),
            AdvisorTurn, user_id=user_id,
        )
        learned.update({k: str(v)[:300] for k, v in turn.learned_facts.items()})
        reply = turn.reply
        if turn.ready_to_search:
            intent = turn.search or SearchIntent()
            from app.processing.normalize import normalize_type

            intent.types = [t for t in (normalize_type(t) for t in intent.types) if t]
            candidates = await search_opportunities(intent, limit=80)
            match_project = _merge_project_facts(project, learned) if mode in ("idea", "project", "find") else project
            ranked = rank(profile, candidates, match_project, limit=8)
            results = [_card(o, r) for o, r in ranked]
            if not results:
                reply += ("\n\nI couldn't find matching open opportunities in the database right now. "
                          "New opportunities are added continuously — try broadening the criteria, or check back later.")

    await db.table("advisor_messages").insert({
        "conversation_id": conv["id"], "role": "assistant", "content": reply,
        "opportunity_ids": [r["id"] for r in results],
        "metadata": {"results": results, "analysis": analysis},
    }).execute()
    await db.table("advisor_conversations").update({"context": learned, "mode": mode}).eq("id", conv["id"]).execute()
    return {"conversation_id": conv["id"], "reply": reply, "results": results, "analysis": analysis,
            "learned_facts": learned}


async def _opportunity_mode(mode: str, user_id: str, opportunity_id: str, profile: dict, project: dict | None):
    opp = await load_opportunity(opportunity_id, OPP_AI_FIELDS)
    full = await load_opportunity(opportunity_id)
    m = match(profile, full, project).to_dict()
    db = await get_db()
    winners = (await db.table("previous_winners").select(
        "year,edition,winner_name,winner_country,organization,project_name,project_description,industry,"
        "technologies,project_stage,prize,verified").eq("opportunity_id", opportunity_id)
        .order("year", desc=True).limit(30).execute()).data or []

    if mode == "prepare":
        checklist = await get_ai().generate_json(
            "application_preparation", application_preparation.SYSTEM,
            application_preparation.build(opp, profile_summary(profile), project_summary(project)),
            ApplicationChecklist, user_id=user_id,
        )
        return f"Here's an application checklist for {opp['title']}, based on its published requirements.", \
            {"kind": "checklist", **checklist.model_dump()}

    if mode == "winners" and not winners:
        return (f"{opp['title']} has no documented previous winners in our database yet, so I can't make a "
                "grounded comparison. I won't guess what past winners looked like."), None

    result = await get_ai().generate_json(
        "competition_analysis" if mode == "competition" else "winner_comparison",
        competition_analysis.SYSTEM,
        competition_analysis.build(opp, winners, profile_summary(profile), project_summary(project), m, mode),
        CompetitionAnalysis, user_id=user_id,
    )
    return result.summary, {"kind": mode, "match": m, "winners_count": len(winners), **result.model_dump()}
