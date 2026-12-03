"""Admin endpoints. All require role=admin (checked server-side on every request)."""

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field

from app.ai.prompts import social_post_generation
from app.ai.provider import get_ai
from app.ai.schemas import SocialPosts
from app.auth import CurrentUser, require_admin
from app.crawlers.manager import crawl_source, crawler_status
from app.db import get_db
from app.jobs import JOBS
from app.logging_utils import log_event
from app.processing.pipeline import process_pending_pages
from app.scheduler import run_job, scheduler_status
from app.security.url_safety import UnsafeURLError, assert_safe_url

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/stats")
async def stats(_: CurrentUser = Depends(require_admin)):
    db = await get_db()
    return (await db.rpc("admin_stats").execute()).data


@router.get("/system")
async def system(_: CurrentUser = Depends(require_admin)):
    db = await get_db()
    jobs = (await db.table("scheduler_jobs").select("*").order("job_name").execute()).data or []
    errors = (await db.table("system_logs").select("*").in_("level", ["error", "warning"])
              .order("created_at", desc=True).limit(50).execute()).data or []
    usage = (await db.table("ai_usage_log").select("task,success,input_tokens,output_tokens,latency_ms,created_at")
             .order("created_at", desc=True).limit(200).execute()).data or []
    return {"crawlers": crawler_status(), "scheduler": scheduler_status(), "jobs": jobs, "recent_errors": errors,
            "recent_ai_calls": usage}


@router.post("/jobs/{name}/run")
async def trigger_job(name: str, background: BackgroundTasks, user: CurrentUser = Depends(require_admin)):
    if name not in JOBS:
        raise HTTPException(404, "Unknown job")
    background.add_task(run_job, name, True)  # manual run bypasses the per-interval lease
    await log_event("scheduler", "info", "manual_trigger", f"{name} triggered by admin", user_id=user.id)
    return {"started": name}


# ---------------------------------------------------------------- sources
class SourceIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    base_url: str
    source_type: str = "other"
    crawler_type: Literal["auto", "scrapy", "crawlee", "playwright", "firecrawl", "beautifulsoup"] = "auto"
    requires_js: bool = False
    priority: Literal["high", "normal", "low"] = "normal"
    enabled: bool = True
    trusted: bool = False
    crawl_frequency_hours: int | None = Field(default=None, ge=1, le=24 * 30)
    max_pages: int = Field(default=25, ge=1, le=200)
    link_patterns: list[str] = []


@router.post("/sources")
async def create_source(body: SourceIn, _: CurrentUser = Depends(require_admin)):
    try:
        await assert_safe_url(body.base_url)
    except UnsafeURLError as exc:
        raise HTTPException(422, f"URL not accepted: {exc}") from None
    db = await get_db()
    return (await db.table("sources").insert(body.model_dump()).execute()).data[0]


@router.put("/sources/{source_id}")
async def update_source(source_id: str, body: SourceIn, _: CurrentUser = Depends(require_admin)):
    try:
        await assert_safe_url(body.base_url)
    except UnsafeURLError as exc:
        raise HTTPException(422, f"URL not accepted: {exc}") from None
    db = await get_db()
    return (await db.table("sources").update(body.model_dump()).eq("id", source_id).execute()).data


@router.post("/sources/{source_id}/crawl")
async def crawl_now(source_id: str, background: BackgroundTasks, _: CurrentUser = Depends(require_admin)):
    db = await get_db()
    res = await db.table("sources").select("*").eq("id", source_id).maybe_single().execute()
    if not res or not res.data:
        raise HTTPException(404, "Source not found")

    async def _run():
        await crawl_source(res.data)
        await process_pending_pages()

    background.add_task(_run)
    return {"started": True}


# ---------------------------------------------------------------- review
class ReviewAction(BaseModel):
    action: Literal["approve", "reject", "expire", "verify", "merge", "unpublish"]
    merge_into: str | None = None
    notes: str | None = Field(default=None, max_length=2000)


@router.post("/opportunities/{opportunity_id}/review")
async def review(opportunity_id: str, body: ReviewAction, user: CurrentUser = Depends(require_admin)):
    db = await get_db()
    now = datetime.now(timezone.utc).isoformat()
    patch: dict = {"last_updated_at": now}
    if body.action == "approve":
        patch.update({"status": "published", "verification_status": "passed", "last_verified_at": now})
    elif body.action == "verify":
        patch.update({"verification_status": "passed", "last_verified_at": now})
    elif body.action == "reject":
        patch["status"] = "rejected"
    elif body.action == "expire":
        patch["status"] = "expired"
    elif body.action == "unpublish":
        patch["status"] = "needs_review"
    elif body.action == "merge":
        if not body.merge_into or body.merge_into == opportunity_id:
            raise HTTPException(422, "merge_into must be another opportunity id")
        patch.update({"status": "rejected", "merged_into": body.merge_into})
        # Previous winners move to the surviving record; users' saves/applications stay on the merged
        # record, which remains readable and shows a link to the surviving one.
        await db.table("previous_winners").update({"opportunity_id": body.merge_into})             .eq("opportunity_id", opportunity_id).execute()
    res = await db.table("opportunities").update(patch).eq("id", opportunity_id).execute()
    if not res.data:
        raise HTTPException(404, "Opportunity not found")
    if body.action == "approve":
        await db.table("submissions").update({"status": "approved", "reviewed_by": user.id, "reviewed_at": now,
                                              "review_notes": body.notes}).eq("opportunity_id", opportunity_id).execute()
        from app.notifications.service import notify_new_opportunity

        await notify_new_opportunity(opportunity_id)
    elif body.action == "reject":
        await db.table("submissions").update({"status": "rejected", "reviewed_by": user.id, "reviewed_at": now,
                                              "review_notes": body.notes}).eq("opportunity_id", opportunity_id).execute()
    await log_event("api", "info", "admin_review", f"{body.action} {opportunity_id}", user_id=user.id)
    return res.data[0]


@router.post("/submissions/{submission_id}/reprocess")
async def reprocess_submission(submission_id: str, background: BackgroundTasks, _: CurrentUser = Depends(require_admin)):
    from app.api.routes.member import ingest_submission

    db = await get_db()
    res = await db.table("submissions").select("*").eq("id", submission_id).maybe_single().execute()
    if not res or not res.data:
        raise HTTPException(404, "Submission not found")
    await db.table("submissions").update({"status": "pending", "error": None}).eq("id", submission_id).execute()
    background.add_task(ingest_submission, submission_id, res.data["url"])
    return {"started": True}


# ---------------------------------------------------------------- social
_SOCIAL_FIELDS = "id,title,organizer,type,scope,deadline,eligibility,prize,funding,application_url,official_url,status,is_demo"


@router.post("/opportunities/{opportunity_id}/social")
async def generate_social(opportunity_id: str, user: CurrentUser = Depends(require_admin)):
    db = await get_db()
    res = await db.table("opportunities").select(_SOCIAL_FIELDS).eq("id", opportunity_id).maybe_single().execute()
    opp = res.data if res else None
    if not opp:
        raise HTTPException(404, "Opportunity not found")
    if opp["status"] != "published" or opp.get("is_demo"):
        raise HTTPException(422, "Social content can only be generated for verified, published, non-demo opportunities")
    data = {k: v for k, v in opp.items() if k not in ("id", "status", "is_demo") and v not in (None, [], "")}
    data["deadline"] = (opp.get("deadline") or "")[:10] or None
    data["link"] = opp.get("application_url") or opp.get("official_url")
    posts = await get_ai().generate_json("social_post_generation", social_post_generation.SYSTEM,
                                         social_post_generation.build(data), SocialPosts, user_id=user.id)
    x_post = posts.x if len(posts.x) <= 280 else posts.x[:277].rsplit(" ", 1)[0] + "…"
    rows = [
        {"opportunity_id": opportunity_id, "platform": "linkedin", "content": posts.linkedin, "created_by": user.id},
        {"opportunity_id": opportunity_id, "platform": "x", "content": x_post, "created_by": user.id},
    ]
    await db.table("social_posts").insert(rows).execute()
    return {"linkedin": posts.linkedin, "x": x_post}


# ---------------------------------------------------------------- users
class RoleUpdate(BaseModel):
    role: Literal["admin", "member"]


@router.get("/users")
async def list_users(_: CurrentUser = Depends(require_admin)):
    db = await get_db()
    rows = (await db.table("profiles").select("id,email,full_name,role,country,academic_level,created_at")
            .order("created_at", desc=True).execute()).data
    return {"users": rows or []}


@router.patch("/users/{user_id}")
async def set_role(user_id: str, body: RoleUpdate, user: CurrentUser = Depends(require_admin)):
    if user_id == user.id and body.role != "admin":
        raise HTTPException(422, "You cannot remove your own admin role")
    db = await get_db()
    res = await db.table("profiles").update({"role": body.role}).eq("id", user_id).execute()
    await log_event("api", "info", "role_changed", f"{user_id} → {body.role}", user_id=user.id)
    return res.data
