"""Agent task endpoints — create, track, approve, cancel. Execution: see app/agents/runtime.py."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.agents.runtime import dispatch
from app.auth import CurrentUser, get_current_user
from app.db import get_db
from app.logging_utils import log_event

router = APIRouter(tags=["agents"])

ACTIVE = ["queued", "planning", "running", "waiting_approval"]
TERMINAL = ("completed", "failed", "cancelled")


class TaskCreate(BaseModel):
    instructions: str = Field(min_length=10, max_length=4000,
                              description="Natural-language description of what the agents should do.")
    workspace_id: str | None = None
    title: str | None = Field(default=None, max_length=200)
    require_approval: bool = Field(default=False,
                                   description="Pause before any external crawl and wait for approval.")


class TaskApprove(BaseModel):
    approved: bool
    notes: str | None = Field(default=None, max_length=1000)
    payload_hash: str | None = Field(default=None, max_length=64,
                                     description="Hash shown with the approval prompt; if sent, it must match.")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _own_task(task_id: str, user_id: str, fields: str = "*") -> dict:
    db = await get_db()
    res = await db.table("agent_tasks").select(fields).eq("id", task_id).eq("user_id", user_id) \
        .maybe_single().execute()
    if not res or not res.data:
        raise HTTPException(404, "Task not found")
    return res.data


@router.get("/agents/tasks")
async def list_tasks(status: str | None = None, workspace_id: str | None = None, limit: int = 20,
                     user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    q = (db.table("agent_tasks")
         .select("id,title,instructions,status,agents_involved,progress_summary,requires_approval,approval_prompt,"
                 "tokens_used,cancel_requested,queued_at,started_at,completed_at,created_at,updated_at,workspace_id")
         .eq("user_id", user.id).order("created_at", desc=True).limit(min(max(limit, 1), 100)))
    if status:
        q = q.eq("status", status)
    if workspace_id:
        q = q.eq("workspace_id", workspace_id)
    return {"tasks": (await q.execute()).data or []}


@router.post("/agents/tasks", status_code=201)
async def create_task(body: TaskCreate, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    active = (await db.table("agent_tasks").select("id", count="exact", head=True)
              .eq("user_id", user.id).in_("status", ACTIVE).execute()).count or 0
    if active >= 10:
        raise HTTPException(429, "Too many active tasks. Wait for running tasks to complete.")
    if body.workspace_id:
        ws = (await db.table("workspaces").select("id").eq("id", body.workspace_id).eq("owner_id", user.id)
              .maybe_single().execute())
        if not ws or not ws.data:
            raise HTTPException(404, "Workspace not found")

    row = (await db.table("agent_tasks").insert({
        "user_id": user.id, "workspace_id": body.workspace_id,
        "title": body.title or _derive_title(body.instructions), "instructions": body.instructions,
        "status": "queued", "metadata": {"require_approval": body.require_approval},
    }).execute()).data[0]
    await dispatch(row["id"])
    return {"task": row}


@router.get("/agents/tasks/{task_id}")
async def get_task(task_id: str, user: CurrentUser = Depends(get_current_user)):
    task = await _own_task(task_id, user.id)
    db = await get_db()
    steps = (await db.table("agent_task_steps").select("*").eq("task_id", task_id).order("step_index")
             .execute()).data or []
    calls = (await db.table("agent_tool_calls").select("id,step_id,agent_name,tool_name,error,duration_ms,called_at")
             .eq("task_id", task_id).order("called_at").execute()).data or []
    return {"task": task, "steps": steps, "tool_calls": calls}


@router.post("/agents/tasks/{task_id}/approve")
async def approve_task(task_id: str, body: TaskApprove, user: CurrentUser = Depends(get_current_user)):
    task = await _own_task(task_id, user.id, "id,status,approval_payload")
    if task["status"] != "waiting_approval":
        raise HTTPException(409, f"Task is not awaiting approval (current: {task['status']})")
    payload = task.get("approval_payload") or {}
    if body.payload_hash and body.payload_hash != payload.get("hash"):
        raise HTTPException(409, "The approval request changed. Review it again.")

    db = await get_db()
    if body.approved:
        # Re-queue; the orchestrator resumes at the gated stage using exactly approval_payload.
        res = await db.table("agent_tasks").update({
            "status": "queued", "approved_at": _now(), "approved_by": user.id,
            "progress_summary": "Approved — resuming…", "claimed_by": None, "lease_expires_at": None,
        }).eq("id", task_id).eq("status", "waiting_approval").execute()
        if not res.data:
            raise HTTPException(409, "Task state changed; refresh and try again.")
        await log_event("agents", "info", "task_approved", f"task={task_id}")
        await dispatch(task_id)
        return {"ok": True, "status": "queued"}

    await db.table("agent_tasks").update({
        "status": "paused", "progress_summary": "Paused: approval declined.",
        "error": body.notes or "Approval declined",
    }).eq("id", task_id).eq("status", "waiting_approval").execute()
    await log_event("agents", "info", "task_approval_declined", f"task={task_id}")
    return {"ok": True, "status": "paused"}


@router.post("/agents/tasks/{task_id}/cancel")
async def cancel_task(task_id: str, user: CurrentUser = Depends(get_current_user)):
    task = await _own_task(task_id, user.id, "id,status")
    if task["status"] in TERMINAL:
        raise HTTPException(409, f"Task already {task['status']}")
    db = await get_db()
    if task["status"] in ("queued", "waiting_approval", "paused"):
        # Not executing: cancel immediately (the claim functions skip cancel_requested rows anyway).
        await db.table("agent_tasks").update({
            "status": "cancelled", "cancel_requested": True, "completed_at": _now(), "progress_summary": "Cancelled.",
        }).eq("id", task_id).in_("status", ["queued", "waiting_approval", "paused"]).execute()
        return {"ok": True, "status": "cancelled"}
    # Executing: ask the runner to stop before its next step / external call.
    await db.table("agent_tasks").update({"cancel_requested": True, "progress_summary": "Cancelling…"}) \
        .eq("id", task_id).execute()
    return {"ok": True, "status": "cancelling"}


def _derive_title(instructions: str) -> str:
    first = instructions.split(".")[0].strip()
    return (first[:80] + "…") if len(first) > 80 else first
