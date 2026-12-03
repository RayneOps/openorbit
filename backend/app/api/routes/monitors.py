"""Monitor endpoints — persistent search specifications that run on a schedule."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.agents.monitor_runner import SUPPORTED_FREQUENCIES, next_run_at
from app.auth import CurrentUser, get_current_user
from app.db import data_of, get_db
from app.logging_utils import log_event
from app.search.spec import SearchSpec

router = APIRouter(tags=["monitors"])

FREQ_PATTERN = "^(hourly|daily|weekly|custom)$"


def _check_frequency(frequency: str | None, custom_cron: str | None) -> None:
    if frequency == "custom" or custom_cron:
        raise HTTPException(422, "Custom (cron) monitor schedules are not supported yet. "
                                 f"Use one of: {', '.join(SUPPORTED_FREQUENCIES)}.")


def _check_spec(spec: dict) -> dict:
    try:
        parsed = SearchSpec.model_validate({**spec, "mode": "db"})
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(422, f"Invalid search_spec: {str(exc)[:300]}") from None
    errors = parsed.validate_hard_filters()
    if errors:
        raise HTTPException(422, "; ".join(errors))
    return parsed.model_dump(mode="json", exclude={"workspace_id"})


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class MonitorCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    instructions: str | None = Field(default=None, max_length=4000)
    search_spec: dict = Field(default_factory=dict)
    frequency: str = Field(default="daily", pattern=FREQ_PATTERN)
    custom_cron: str | None = None
    workspace_id: str | None = None
    notify_email: bool = True
    notify_in_app: bool = True


class MonitorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    search_spec: dict | None = None
    frequency: str | None = Field(default=None, pattern=FREQ_PATTERN)
    custom_cron: str | None = None
    notify_email: bool | None = None
    notify_in_app: bool | None = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _next_run(frequency: str) -> str:
    return next_run_at(frequency)


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/monitors")
async def list_monitors(
    status: str | None = None,
    user: CurrentUser = Depends(get_current_user),
):
    db = await get_db()
    q = (db.table("monitors")
         .select("id,name,description,status,frequency,last_run_at,next_run_at,last_run_status,total_runs,total_matches,new_since_last,notify_email,notify_in_app,created_at")
         .eq("user_id", user.id)
         .neq("status", "deleted")
         .order("created_at", desc=True))
    if status:
        q = q.eq("status", status)
    rows = (await q.execute()).data or []
    return {"monitors": rows}


@router.post("/monitors", status_code=201)
async def create_monitor(body: MonitorCreate, user: CurrentUser = Depends(get_current_user)):
    _check_frequency(body.frequency, body.custom_cron)
    spec = _check_spec(body.search_spec)
    db = await get_db()

    # Limit: 50 active monitors per user
    active = (await db.table("monitors")
              .select("id", count="exact", head=True)
              .eq("user_id", user.id)
              .eq("status", "active")
              .execute()).count or 0
    if active >= 50:
        raise HTTPException(429, "Monitor limit reached (50 active monitors)")

    if body.workspace_id:
        ws = data_of(await db.table("workspaces").select("id")
                     .eq("id", body.workspace_id).eq("owner_id", user.id)
                     .maybe_single().execute())
        if not ws:
            raise HTTPException(404, "Workspace not found")

    row = (await db.table("monitors").insert({
        "user_id": user.id,
        "workspace_id": body.workspace_id,
        "name": body.name,
        "description": body.description,
        "instructions": body.instructions,
        "search_spec": spec,
        "frequency": body.frequency,
        "status": "active",
        "next_run_at": _next_run(body.frequency),
        "notify_email": body.notify_email,
        "notify_in_app": body.notify_in_app,
    }).execute()).data[0]

    await log_event("monitors", "info", "monitor_created", f"id={row['id']} freq={body.frequency}")
    return {"monitor": row}


@router.get("/monitors/{monitor_id}")
async def get_monitor(monitor_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    row = data_of(await db.table("monitors").select("*")
                  .eq("id", monitor_id).eq("user_id", user.id)
                  .neq("status", "deleted")
                  .maybe_single().execute())
    if not row:
        raise HTTPException(404, "Monitor not found")
    runs = (await db.table("monitor_runs")
            .select("id,started_at,completed_at,status,new_matches,changed_matches,error")
            .eq("monitor_id", monitor_id)
            .order("started_at", desc=True)
            .limit(10)
            .execute()).data or []
    return {"monitor": row, "recent_runs": runs}


@router.patch("/monitors/{monitor_id}")
async def update_monitor(monitor_id: str, body: MonitorUpdate,
                         user: CurrentUser = Depends(get_current_user)):
    _check_frequency(body.frequency, body.custom_cron)
    db = await get_db()
    existing = data_of(await db.table("monitors").select("id,status")
                       .eq("id", monitor_id).eq("user_id", user.id)
                       .maybe_single().execute())
    if not existing or existing["status"] == "deleted":
        raise HTTPException(404, "Monitor not found")

    updates: dict = {}
    if body.search_spec is not None:
        body.search_spec = _check_spec(body.search_spec)
    for field in ("name", "description", "search_spec", "frequency",
                  "notify_email", "notify_in_app"):
        val = getattr(body, field)
        if val is not None:
            updates[field] = val

    if "frequency" in updates:
        updates["next_run_at"] = _next_run(updates["frequency"])

    if not updates:
        return {"monitor": existing}

    row = (await db.table("monitors").update(updates)
           .eq("id", monitor_id).eq("user_id", user.id).execute()).data[0]
    return {"monitor": row}


@router.post("/monitors/{monitor_id}/pause")
async def pause_monitor(monitor_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    await _assert_owner(monitor_id, user.id)
    await db.table("monitors").update({"status": "paused", "pause_reason": "Paused by user"}).eq("id", monitor_id).eq("user_id", user.id).execute()
    return {"ok": True}


@router.post("/monitors/{monitor_id}/resume")
async def resume_monitor(monitor_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    mon = await _assert_owner(monitor_id, user.id)
    freq = mon.get("frequency", "daily")
    if freq not in SUPPORTED_FREQUENCIES:
        raise HTTPException(422, f"Change the frequency to one of {', '.join(SUPPORTED_FREQUENCIES)} before resuming.")
    # Resume runs promptly instead of waiting a full interval.
    await db.table("monitors").update({
        "status": "active", "pause_reason": None, "consecutive_failures": 0,
        "next_run_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", monitor_id).eq("user_id", user.id).execute()
    return {"ok": True}


@router.delete("/monitors/{monitor_id}", status_code=204)
async def delete_monitor(monitor_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    await _assert_owner(monitor_id, user.id)
    # Soft delete
    await db.table("monitors").update({"status": "deleted"}).eq("id", monitor_id).eq("user_id", user.id).execute()


async def _assert_owner(monitor_id: str, user_id: str) -> dict:
    db = await get_db()
    row = data_of(await db.table("monitors").select("id,status,frequency")
                  .eq("id", monitor_id).eq("user_id", user_id)
                  .maybe_single().execute())
    if not row or row.get("status") == "deleted":
        raise HTTPException(404, "Monitor not found")
    return row
