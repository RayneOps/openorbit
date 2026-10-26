"""Search endpoints — NL→spec conversion, DB search, live discovery, saved searches."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.db import get_db
from app.logging_utils import log_event

router = APIRouter(tags=["search"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class SearchRequest(BaseModel):
    query: str | None = Field(default=None, max_length=1000,
                               description="Natural-language search query. Parsed into a SearchSpec.")
    spec: dict | None = Field(default=None,
                               description="Pre-built SearchSpec JSON (skips NL parsing).")
    workspace_id: str | None = None
    save_as: str | None = Field(default=None, max_length=200,
                                 description="If set, save this search with this name.")


class ParseSpecRequest(BaseModel):
    query: str = Field(min_length=3, max_length=1000)
    context: str | None = Field(default=None, max_length=500)
    workspace_id: str | None = None


class SaveSearchRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    spec: dict
    workspace_id: str | None = None


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.post("/search/parse")
async def parse_search(
    body: ParseSpecRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Convert a natural-language query to a structured SearchSpec. Does not run the search."""
    from app.search.planner import plan_with_ai

    spec, method = await plan_with_ai(
        query=body.query,
        user_id=user.id,
        context=body.context,
        workspace_id=body.workspace_id,
    )

    errors = spec.validate_hard_filters()
    return {
        "spec": spec.model_dump(exclude_none=False),
        "description": spec.describe(),
        "parse_method": method,
        "validation_errors": errors,
    }


@router.post("/search")
async def run_search(
    body: SearchRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """
    Execute a search in DB or live mode.

    - If `query` is provided, it is parsed into a SearchSpec first.
    - If `spec` is provided directly, it is used as-is (validated).
    - mode=db → return results immediately from the database.
    - mode=live → launch a discovery agent task, return task_id for polling.
    """
    from app.search.planner import plan_with_ai
    from app.search.spec import SearchSpec

    if not body.query and not body.spec:
        raise HTTPException(400, "Provide either 'query' or 'spec'.")

    # Build spec
    if body.spec:
        try:
            spec = SearchSpec.model_validate({**(body.spec), "workspace_id": body.workspace_id})
        except Exception as exc:
            raise HTTPException(400, f"Invalid spec: {exc}") from exc
        method = "explicit"
    else:
        spec, method = await plan_with_ai(
            query=body.query,
            user_id=user.id,
            workspace_id=body.workspace_id,
        )

    # Validate workspace ownership
    if spec.workspace_id:
        db = await get_db()
        ws = (await db.table("workspaces").select("id")
              .eq("id", spec.workspace_id).eq("owner_id", user.id)
              .maybe_single().execute()).data
        if not ws:
            raise HTTPException(404, "Workspace not found")

    errors = spec.validate_hard_filters()
    if errors:
        raise HTTPException(400, f"Spec errors: {'; '.join(errors)}")

    # Save search if requested
    saved_id: str | None = None
    if body.save_as:
        db = await get_db()
        saved = (await db.table("saved_searches").insert({
            "user_id": user.id,
            "workspace_id": spec.workspace_id,
            "name": body.save_as,
            "spec": spec.model_dump(mode="json"),
        }).execute()).data[0]
        saved_id = saved["id"]

    # Execute
    if spec.mode in ("live", "both"):
        from app.search.executor import live_search
        try:
            result = await live_search(spec, user.id, spec.workspace_id)
        except ValueError as exc:
            raise HTTPException(429, str(exc)) from exc
        return {
            "mode": "live",
            "task_id": result["task_id"],
            "status": result["status"],
            "description": spec.describe(),
            "parse_method": method,
            "saved_id": saved_id,
        }

    # DB mode
    from app.search.executor import db_search
    results = await db_search(spec, user.id)

    await log_event("search", "info", "search_executed",
                    f"user={user.id} mode=db results={len(results)} method={method}")

    return {
        "mode": "db",
        "results": results,
        "count": len(results),
        "description": spec.describe(),
        "parse_method": method,
        "spec": spec.model_dump(exclude_none=True),
        "saved_id": saved_id,
    }


@router.get("/search/saved")
async def list_saved_searches(
    workspace_id: str | None = None,
    user: CurrentUser = Depends(get_current_user),
):
    db = await get_db()
    q = (db.table("saved_searches")
         .select("id,name,spec,workspace_id,created_at,updated_at")
         .eq("user_id", user.id)
         .order("created_at", desc=True)
         .limit(50))
    if workspace_id:
        q = q.eq("workspace_id", workspace_id)
    rows = (await q.execute()).data or []
    return {"saved_searches": rows}


@router.delete("/search/saved/{search_id}", status_code=204)
async def delete_saved_search(
    search_id: str,
    user: CurrentUser = Depends(get_current_user),
):
    db = await get_db()
    existing = (await db.table("saved_searches").select("id")
                .eq("id", search_id).eq("user_id", user.id)
                .maybe_single().execute()).data
    if not existing:
        raise HTTPException(404, "Saved search not found")
    await db.table("saved_searches").delete().eq("id", search_id).execute()


@router.post("/search/saved/{search_id}/monitor", status_code=201)
async def create_monitor_from_search(
    search_id: str,
    frequency: str = "daily",
    user: CurrentUser = Depends(get_current_user),
):
    """Create a monitor from an existing saved search."""
    db = await get_db()
    saved = (await db.table("saved_searches").select("*")
             .eq("id", search_id).eq("user_id", user.id)
             .maybe_single().execute()).data
    if not saved:
        raise HTTPException(404, "Saved search not found")

    from datetime import timedelta
    now = datetime.now(timezone.utc)
    next_run = (now + timedelta(hours=24 if frequency == "daily" else 168)).isoformat()

    monitor = (await db.table("monitors").insert({
        "user_id": user.id,
        "workspace_id": saved.get("workspace_id"),
        "name": f"Monitor: {saved['name']}",
        "search_spec": saved["spec"],
        "frequency": frequency,
        "status": "active",
        "next_run_at": next_run,
    }).execute()).data[0]

    return {"monitor": monitor}
