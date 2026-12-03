"""Workspace management endpoints."""

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.db import data_of, get_db

router = APIRouter(tags=["workspaces"])

WORKSPACE_KINDS = Literal["personal", "startup", "project", "research", "organization", "nonprofit"]


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class WorkspaceCreate(BaseModel):
    kind: WORKSPACE_KINDS = "personal"
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    project_id: str | None = None
    metadata: dict = Field(default_factory=dict)


class WorkspaceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    metadata: dict | None = None


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/workspaces")
async def list_workspaces(user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    rows = (await db.table("workspaces")
            .select("id,kind,name,description,is_default,profile_id,project_id,metadata,created_at,updated_at")
            .eq("owner_id", user.id)
            .order("is_default", desc=True)
            .order("created_at")
            .execute()).data or []
    return {"workspaces": rows}


@router.post("/workspaces", status_code=201)
async def create_workspace(body: WorkspaceCreate, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()

    # Enforce limit: users may have up to 20 workspaces (excluding personal)
    count = (await db.table("workspaces")
             .select("id", count="exact", head=True)
             .eq("owner_id", user.id)
             .neq("kind", "personal")
             .execute()).count or 0
    if count >= 20:
        raise HTTPException(409, "Workspace limit reached (20 non-personal workspaces)")

    payload: dict = {
        "owner_id": user.id,
        "kind": body.kind,
        "name": body.name,
        "description": body.description,
        "metadata": body.metadata,
    }
    if body.project_id:
        # Verify the project belongs to the user
        proj = data_of(await db.table("projects").select("id")
                .eq("id", body.project_id).eq("user_id", user.id)
                .maybe_single().execute())
        if not proj:
            raise HTTPException(404, "Project not found")
        payload["project_id"] = body.project_id

    row = (await db.table("workspaces").insert(payload).execute()).data[0]
    return {"workspace": row}


@router.get("/workspaces/{workspace_id}")
async def get_workspace(workspace_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    row = data_of(await db.table("workspaces")
           .select("*")
           .eq("id", workspace_id)
           .eq("owner_id", user.id)
           .maybe_single().execute())
    if not row:
        raise HTTPException(404, "Workspace not found")
    return {"workspace": row}


@router.patch("/workspaces/{workspace_id}")
async def update_workspace(workspace_id: str, body: WorkspaceUpdate,
                           user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    # Verify ownership
    existing = data_of(await db.table("workspaces").select("id,is_default")
                .eq("id", workspace_id).eq("owner_id", user.id)
                .maybe_single().execute())
    if not existing:
        raise HTTPException(404, "Workspace not found")

    updates: dict = {}
    if body.name is not None:
        updates["name"] = body.name
    if body.description is not None:
        updates["description"] = body.description
    if body.metadata is not None:
        updates["metadata"] = body.metadata

    if not updates:
        return {"workspace": existing}

    row = (await db.table("workspaces").update(updates)
           .eq("id", workspace_id).eq("owner_id", user.id).execute()).data[0]
    return {"workspace": row}


@router.delete("/workspaces/{workspace_id}", status_code=204)
async def delete_workspace(workspace_id: str, user: CurrentUser = Depends(get_current_user)):
    db = await get_db()
    row = data_of(await db.table("workspaces").select("id,is_default,kind")
           .eq("id", workspace_id).eq("owner_id", user.id)
           .maybe_single().execute())
    if not row:
        raise HTTPException(404, "Workspace not found")
    if row.get("is_default"):
        raise HTTPException(400, "Cannot delete the default personal workspace")
    await db.table("workspaces").delete().eq("id", workspace_id).eq("owner_id", user.id).execute()
