"""Member endpoints: NL search parsing, matching, recommendations, advisor, submissions."""

from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field

from app.advisor import service as advisor
from app.auth import CurrentUser, get_current_user
from app.config import get_settings
from app.crawlers.bs4_crawler import fetch_single
from app.crawlers.manager import store_documents
from app.db import get_db
from app.logging_utils import log_event
from app.matching.engine import match, rank
from app.processing.pipeline import process_pending_pages
from app.search.nl_query import parse_with_ai
from app.search.query import LIST_FIELDS
from app.security.rate_limit import ai_rate_limit
from app.security.url_safety import UnsafeURLError, assert_safe_url
from app.services.user_context import load_profile, load_project

router = APIRouter(tags=["member"])


# ---------------------------------------------------------------- search
class ParseRequest(BaseModel):
    q: str = Field(min_length=1, max_length=500)


@router.post("/search/parse", dependencies=[Depends(ai_rate_limit)])
async def parse_search(body: ParseRequest, user: CurrentUser = Depends(get_current_user)):
    intent, method = await parse_with_ai(body.q, user.id)
    return {"filters": intent.model_dump(), "method": method}


# ---------------------------------------------------------------- matching
class BatchMatchRequest(BaseModel):
    opportunity_ids: list[str] = Field(max_length=100)
    project_id: str | None = None


@router.post("/match/batch")
async def match_batch(body: BatchMatchRequest, user: CurrentUser = Depends(get_current_user)):
    if not body.opportunity_ids:
        return {"matches": {}}
    db = await get_db()
    profile = await load_profile(user.id)
    project = await load_project(user.id, body.project_id)
    q = db.table("opportunities").select(LIST_FIELDS).in_("id", body.opportunity_ids)
    if not user.is_admin:  # service role bypasses RLS: enforce the same visibility rule here
        q = q.in_("status", ["published", "expired"])
    opps = (await q.execute()).data or []
    return {"matches": {o["id"]: match(profile, o, project).to_dict() for o in opps}}


@router.get("/match/recommendations")
async def recommendations(project_id: str | None = None, limit: int = 12, include_ineligible: bool = False,
                          user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    profile = await load_profile(user.id)
    project = await load_project(user.id, project_id)
    now = datetime.now(timezone.utc).isoformat()
    candidates = (await db.table("opportunities").select(LIST_FIELDS).eq("status", "published")
                  .is_("merged_into", "null").or_(f"deadline.is.null,deadline.gte.{now}")
                  .order("first_discovered_at", desc=True).limit(400).execute()).data or []
    ranked = rank(profile, candidates, project, limit=min(max(limit, 1), 50), include_ineligible=include_ineligible)
    return {
        "project_id": project_id,
        "results": [{"opportunity": o, "match": r.to_dict()} for o, r in ranked],
        "profile_incomplete": not (profile.get("country") or profile.get("nationality")) or not profile.get("academic_level"),
    }


# ---------------------------------------------------------------- advisor
class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: str | None = None
    mode: str = "find"
    project_id: str | None = None
    opportunity_id: str | None = None


@router.post("/advisor/chat", dependencies=[Depends(ai_rate_limit)])
async def advisor_chat(body: ChatRequest, user: CurrentUser = Depends(get_current_user)):
    try:
        return await advisor.chat(user.id, body.message, body.conversation_id, body.mode, body.project_id,
                                  body.opportunity_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from None


@router.get("/advisor/conversations")
async def list_conversations(user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    rows = (await db.table("advisor_conversations").select("id,title,mode,project_id,opportunity_id,updated_at")
            .eq("user_id", user.id).order("updated_at", desc=True).limit(50).execute()).data
    return {"conversations": rows or []}


@router.get("/advisor/conversations/{conversation_id}")
async def get_conversation(conversation_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    conv = await db.table("advisor_conversations").select("*").eq("id", conversation_id).eq("user_id", user.id) \
        .maybe_single().execute()
    if not conv or not conv.data:
        raise HTTPException(404, "Conversation not found")
    msgs = (await db.table("advisor_messages").select("id,role,content,metadata,created_at")
            .eq("conversation_id", conversation_id).order("created_at").execute()).data
    return {"conversation": conv.data, "messages": msgs or []}


@router.delete("/advisor/conversations/{conversation_id}")
async def delete_conversation(conversation_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    await db.table("advisor_conversations").delete().eq("id", conversation_id).eq("user_id", user.id).execute()
    return {"ok": True}


# ---------------------------------------------------------------- submissions
class SubmissionRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2048)
    title: str | None = Field(default=None, max_length=300)
    short_description: str | None = Field(default=None, max_length=1000)
    reason: str | None = Field(default=None, max_length=1000)


async def ingest_submission(submission_id: str, url: str) -> None:
    """Fetch → store raw page → run the AI pipeline (if configured). Admin review follows."""
    db = await get_db()
    try:
        doc = await fetch_single(url)
        await store_documents([doc], source_id=None, crawl_run_id=None, submission_id=submission_id, force=True)
    except Exception as exc:  # noqa: BLE001
        await db.table("submissions").update({"status": "failed", "error": f"Could not fetch page: {exc}"[:1000]}) \
            .eq("id", submission_id).execute()
        await log_event("pipeline", "warning", "submission_fetch_failed", f"{url}: {exc}", submission_id=submission_id)
        return
    if get_settings().gemini_configured:
        await process_pending_pages(limit=3)
    else:
        await db.table("submissions").update({"status": "needs_review", "review_notes": "AI extraction not configured"}) \
            .eq("id", submission_id).execute()


@router.post("/submissions", dependencies=[Depends(ai_rate_limit)])
async def create_submission(body: SubmissionRequest, background: BackgroundTasks,
                            user: CurrentUser = Depends(get_current_user)):
    try:
        url = await assert_safe_url(body.url)
    except UnsafeURLError as exc:
        raise HTTPException(422, f"URL not accepted: {exc}") from None
    db = await get_db()
    recent = (await db.table("submissions").select("id", count="exact").eq("user_id", user.id)
              .gte("created_at", datetime.now(timezone.utc).replace(hour=0, minute=0, second=0).isoformat())
              .execute())
    if (recent.count or 0) >= 20:
        raise HTTPException(429, "Daily submission limit reached")
    row = (await db.table("submissions").insert({
        "user_id": user.id, "url": url, "title": body.title, "short_description": body.short_description,
        "reason": body.reason,
    }).execute()).data[0]
    background.add_task(ingest_submission, row["id"], url)
    return {"submission": row}
