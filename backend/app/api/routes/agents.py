"""Agent task endpoints — create, track, and manage multi-agent workflow tasks."""

from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.db import get_db
from app.logging_utils import log_event

router = APIRouter(tags=["agents"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class TaskCreate(BaseModel):
    instructions: str = Field(min_length=10, max_length=4000,
                               description="Natural-language description of what the agents should do.")
    workspace_id: str | None = None
    title: str | None = Field(default=None, max_length=200)


class TaskApprove(BaseModel):
    approved: bool
    notes: str | None = Field(default=None, max_length=1000)


# ---------------------------------------------------------------------------
# Background task runner (Phase 1 stub — runs planning only)
# Real orchestration is wired in Phase 2 with LangGraph.
# ---------------------------------------------------------------------------

async def _plan_and_queue(task_id: str, user_id: str, instructions: str) -> None:
    """Hand off to the real orchestrator."""
    from app.agents.orchestrator import run_task
    await run_task(task_id, user_id)


def _select_agents(instructions: str) -> list[str]:
    """Deterministically select relevant agent roles from the instruction text."""
    low = instructions.lower()
    agents = ["Chief Orchestrator"]
    if any(w in low for w in ["find", "discover", "search", "look for"]):
        agents += ["Search Planner", "Discovery Agent"]
    if any(w in low for w in ["crawl", "scrape", "fetch", "website", "page"]):
        agents.append("Crawling Agent")
    if any(w in low for w in ["extract", "details", "information", "requirements"]):
        agents.append("Extraction Agent")
    if any(w in low for w in ["eligible", "eligibility", "qualify", "match", "fit"]):
        agents.append("Eligibility Agent")
    if any(w in low for w in ["research", "organizer", "winners", "past", "previous"]):
        agents.append("Research Agent")
    if any(w in low for w in ["apply", "application", "write", "essay", "answer", "draft"]):
        agents.append("Application Writer Agent")
    if any(w in low for w in ["monitor", "track", "alert", "notify", "watch"]):
        agents.append("Monitoring Agent")
    return agents


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/agents/tasks")
async def list_tasks(
    status: str | None = None,
    workspace_id: str | None = None,
    limit: int = 20,
    user: CurrentUser = Depends(get_current_user),
):
    db = await get_db()
    q = (db.table("agent_tasks")
         .select("id,title,instructions,status,agents_involved,progress_summary,requires_approval,approval_prompt,tokens_used,queued_at,started_at,completed_at,created_at,updated_at")
         .eq("user_id", user.id)
         .order("created_at", desc=True)
         .limit(min(max(limit, 1), 100)))
    if status:
        q = q.eq("status", status)
    if workspace_id:
        q = q.eq("workspace_id", workspace_id)
    rows = (await q.execute()).data or []
    return {"tasks": rows}


@router.post("/agents/tasks", status_code=201)
async def create_task(
    body: TaskCreate,
    background: BackgroundTasks,
    user: CurrentUser = Depends(get_current_user),
):
    db = await get_db()

    # Rate-limit: max 10 active tasks per user
    active_count = (await db.table("agent_tasks")
                    .select("id", count="exact", head=True)
                    .eq("user_id", user.id)
                    .in_("status", ["queued", "planning", "running", "waiting_approval"])
                    .execute()).count or 0
    if active_count >= 10:
        raise HTTPException(429, "Too many active tasks. Wait for running tasks to complete.")

    # Validate workspace ownership
    if body.workspace_id:
        ws = (await db.table("workspaces").select("id")
              .eq("id", body.workspace_id).eq("owner_id", user.id)
              .maybe_single().execute()).data
        if not ws:
            raise HTTPException(404, "Workspace not found")

    title = body.title or _derive_title(body.instructions)
    row = (await db.table("agent_tasks").insert({
        "user_id": user.id,
        "workspace_id": body.workspace_id,
        "title": title,
        "instructions": body.instructions,
        "status": "queued",
    }).execute()).data[0]

    background.add_task(_plan_and_queue, row["id"], user.id, body.instructions)
    return {"task": row}


@router.get("/agents/tasks/{task_id}")
async def get_task(task_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    task = (await db.table("agent_tasks").select("*")
            .eq("id", task_id).eq("user_id", user.id)
            .maybe_single().execute()).data
    if not task:
        raise HTTPException(404, "Task not found")

    steps = (await db.table("agent_task_steps").select("*")
             .eq("task_id", task_id).order("step_index").execute()).data or []

    return {"task": task, "steps": steps}


@router.post("/agents/tasks/{task_id}/approve")
async def approve_task(task_id: str, body: TaskApprove,
                       user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    task = (await db.table("agent_tasks").select("id,status")
            .eq("id", task_id).eq("user_id", user.id)
            .maybe_single().execute()).data
    if not task:
        raise HTTPException(404, "Task not found")
    if task["status"] != "waiting_approval":
        raise HTTPException(400, f"Task is not awaiting approval (current: {task['status']})")

    if body.approved:
        await db.table("agent_tasks").update({
            "approved_at": datetime.now(timezone.utc).isoformat(),
            "approved_by": user.id,
            "status": "running",
            "progress_summary": "Approved — resuming execution…",
        }).eq("id", task_id).execute()
        await log_event("agents", "info", "task_approved", f"task={task_id}")
    else:
        await db.table("agent_tasks").update({
            "status": "paused",
            "progress_summary": "Paused by user after approval declined.",
            "error": body.notes or "Approval declined",
        }).eq("id", task_id).execute()
        await log_event("agents", "info", "task_approval_declined", f"task={task_id}")

    return {"ok": True}


@router.post("/agents/tasks/{task_id}/cancel")
async def cancel_task(task_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    task = (await db.table("agent_tasks").select("id,status")
            .eq("id", task_id).eq("user_id", user.id)
            .maybe_single().execute()).data
    if not task:
        raise HTTPException(404, "Task not found")
    if task["status"] in ("completed", "failed", "cancelled"):
        raise HTTPException(400, f"Task already {task['status']}")

    await db.table("agent_tasks").update({
        "status": "cancelled",
        "completed_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", task_id).execute()
    return {"ok": True}


def _derive_title(instructions: str) -> str:
    """Generate a short title from the first sentence of the instructions."""
    first = instructions.split(".")[0].strip()
    return (first[:80] + "…") if len(first) > 80 else first
