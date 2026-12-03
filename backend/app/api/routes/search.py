"""Search endpoints — NL→SearchSpec planning, DB search, live discovery, saved searches.

`POST /api/search/parse` belongs to member.py (legacy SearchIntent filters used by the Browse tab).
The SearchSpec planner that used to be registered at the same path (and was unreachable) now lives at
`POST /api/search/plan`.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.agents.monitor_runner import SUPPORTED_FREQUENCIES, next_run_at
from app.auth import CurrentUser, get_current_user
from app.db import get_db
from app.logging_utils import log_event
from app.search.executor import LiveSearchLimitError, SpecFilterError, db_search, live_search
from app.search.spec import SearchSpec
from app.security.rate_limit import ai_rate_limit

router = APIRouter(tags=["search"])


class SearchRequest(BaseModel):
    query: str | None = Field(default=None, max_length=1000)
    spec: dict | None = None
    workspace_id: str | None = None
    save_as: str | None = Field(default=None, max_length=200)


class PlanRequest(BaseModel):
    query: str = Field(min_length=3, max_length=1000)
    context: str | None = Field(default=None, max_length=500)
    workspace_id: str | None = None


class MonitorFromSearch(BaseModel):
    frequency: str = Field(default="daily", pattern="^(hourly|daily|weekly)$")


async def _assert_workspace(workspace_id: str | None, user_id: str) -> None:
    if not workspace_id:
        return
    db = await get_db()
    ws = await db.table("workspaces").select("id").eq("id", workspace_id).eq("owner_id", user_id) \
        .maybe_single().execute()
    if not ws or not ws.data:
        raise HTTPException(404, "Workspace not found")


def _saved_out(row: dict) -> dict:
    # `spec` kept as an alias for backward compatibility with existing clients.
    return {**row, "spec": row.get("search_spec")}


@router.post("/search/plan", dependencies=[Depends(ai_rate_limit)])
async def plan_search(body: PlanRequest, user: CurrentUser = Depends(get_current_user)):
    """Convert a natural-language query into a structured SearchSpec. Does not run the search."""
    from app.search.planner import plan_with_ai

    await _assert_workspace(body.workspace_id, user.id)
    spec, method = await plan_with_ai(query=body.query, user_id=user.id, context=body.context,
                                      workspace_id=body.workspace_id)
    return {"spec": spec.model_dump(mode="json"), "description": spec.describe(), "parse_method": method,
            "validation_errors": spec.validate_hard_filters()}


@router.post("/search", dependencies=[Depends(ai_rate_limit)])
async def run_search(body: SearchRequest, user: CurrentUser = Depends(get_current_user)):
    """Execute a search. mode=db returns results; mode=live/both creates a discovery task."""
    from app.search.planner import plan_with_ai

    if not body.query and body.spec is None:
        raise HTTPException(400, "Provide either 'query' or 'spec'.")
    await _assert_workspace(body.workspace_id, user.id)

    if body.spec is not None:
        try:
            spec = SearchSpec.model_validate({**body.spec, "workspace_id": body.workspace_id})
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(422, f"Invalid spec: {str(exc)[:300]}") from None
        method = "explicit"
    else:
        spec, method = await plan_with_ai(query=body.query, user_id=user.id, workspace_id=body.workspace_id)
        spec = spec.model_copy(update={"workspace_id": body.workspace_id})

    errors = spec.validate_hard_filters()
    if errors:
        raise HTTPException(422, f"Spec errors: {'; '.join(errors)}")

    saved_id: str | None = None
    if body.save_as:
        db = await get_db()
        saved = (await db.table("saved_searches").insert({
            "user_id": user.id, "workspace_id": spec.workspace_id, "name": body.save_as,
            "instructions": body.query, "search_spec": spec.model_dump(mode="json", exclude={"workspace_id"}),
        }).execute()).data[0]
        saved_id = saved["id"]

    if spec.mode in ("live", "both"):
        try:
            result = await live_search(spec, user.id, spec.workspace_id)
        except LiveSearchLimitError as exc:
            raise HTTPException(429, str(exc)) from None
        return {"mode": "live", "task_id": result["task_id"], "status": result["status"],
                "description": spec.describe(), "parse_method": method, "saved_id": saved_id}

    try:
        results = await db_search(spec, user.id)
    except SpecFilterError as exc:
        raise HTTPException(422, str(exc)) from None
    if saved_id:
        db = await get_db()
        await db.table("saved_searches").update({
            "last_run_at": datetime.now(timezone.utc).isoformat(), "result_count": len(results),
        }).eq("id", saved_id).execute()
    await log_event("search", "info", "search_executed", f"user={user.id} mode=db results={len(results)} method={method}")
    return {"mode": "db", "results": results, "count": len(results), "description": spec.describe(),
            "parse_method": method, "spec": spec.model_dump(mode="json", exclude_none=True), "saved_id": saved_id}


@router.get("/search/saved")
async def list_saved_searches(workspace_id: str | None = None, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    q = (db.table("saved_searches")
         .select("id,name,instructions,search_spec,workspace_id,monitor_id,last_run_at,result_count,created_at,updated_at")
         .eq("user_id", user.id).order("created_at", desc=True).limit(50))
    if workspace_id:
        q = q.eq("workspace_id", workspace_id)
    return {"saved_searches": [_saved_out(r) for r in (await q.execute()).data or []]}


@router.delete("/search/saved/{search_id}", status_code=204)
async def delete_saved_search(search_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    res = await db.table("saved_searches").delete().eq("id", search_id).eq("user_id", user.id).execute()
    if not res.data:
        raise HTTPException(404, "Saved search not found")


@router.post("/search/saved/{search_id}/monitor", status_code=201)
async def create_monitor_from_search(
    search_id: str,
    body: MonitorFromSearch | None = Body(default=None),
    frequency: str | None = Query(default=None, pattern="^(hourly|daily|weekly)$"),
    user: CurrentUser = Depends(get_current_user),
):
    """Create a monitor from a saved search. Frequency may be sent in the JSON body or as a query param."""
    freq = frequency or (body.frequency if body else "daily")
    if freq not in SUPPORTED_FREQUENCIES:
        raise HTTPException(422, f"Unsupported frequency {freq!r}")
    db = await get_db()
    saved = await db.table("saved_searches").select("*").eq("id", search_id).eq("user_id", user.id) \
        .maybe_single().execute()
    if not saved or not saved.data:
        raise HTTPException(404, "Saved search not found")
    saved = saved.data
    if saved.get("monitor_id"):
        existing = await db.table("monitors").select("*").eq("id", saved["monitor_id"]).neq("status", "deleted") \
            .maybe_single().execute()
        if existing and existing.data:
            return {"monitor": existing.data, "existing": True}

    monitor = (await db.table("monitors").insert({
        "user_id": user.id, "workspace_id": saved.get("workspace_id"), "name": f"Monitor: {saved['name']}",
        "instructions": saved.get("instructions"), "search_spec": saved.get("search_spec") or {},
        "frequency": freq, "status": "active", "next_run_at": next_run_at(freq),
    }).execute()).data[0]
    await db.table("saved_searches").update({"monitor_id": monitor["id"]}).eq("id", search_id).execute()
    return {"monitor": monitor}
