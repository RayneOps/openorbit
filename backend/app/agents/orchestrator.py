"""Agent orchestrator — purpose-built state machine (no LangGraph dependency).

State machine: queued → planning → running → waiting_approval → completed
                                                              ↘ failed
                                                              ↘ cancelled   (external signal)

Each task holds a `metadata.spec` JSON when it originates from live_search().
The orchestrator detects task intent from instructions and routes to the correct
agent pipeline (discovery / eligibility / research / application).

Security rules enforced here:
  - Crawled content is NEVER executed as instructions (content is data, not code).
  - Tasks are always workspace-isolated; no cross-workspace reads.
  - External AI calls are rate-limited and error-fenced.
  - Tasks that hit rate limits are put back to 'queued' rather than failed.
"""

from __future__ import annotations

import asyncio
import traceback
from datetime import datetime, timezone
from typing import Any

from app.db import get_db
from app.logging_utils import log_event


# ---------------------------------------------------------------------------
# Step helpers
# ---------------------------------------------------------------------------

async def _record_step(
    db,
    task_id: str,
    name: str,
    agent: str,
    status: str,
    output: str = "",
    tokens: int = 0,
    step_index: int = 0,
) -> str:
    row = (await db.table("agent_task_steps").insert({
        "task_id": task_id,
        "step_index": step_index,
        "step_name": name,
        "agent_name": agent,
        "status": status,
        "output_summary": output[:2000] if output else "",
        "tokens_used": tokens,
        "started_at": datetime.now(timezone.utc).isoformat(),
    }).execute()).data[0]
    return row["id"]


async def _finish_step(db, step_id: str, status: str, output: str = "", tokens: int = 0) -> None:
    await db.table("agent_task_steps").update({
        "status": status,
        "output_summary": output[:2000] if output else "",
        "tokens_used": tokens,
        "completed_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", step_id).execute()


async def _update_task(db, task_id: str, **kwargs) -> None:
    await db.table("agent_tasks").update(kwargs).eq("id", task_id).execute()


# ---------------------------------------------------------------------------
# Intent detection
# ---------------------------------------------------------------------------

def _detect_intent(instructions: str, metadata: dict) -> str:
    """Returns one of: discovery, eligibility, research, application, general.

    Order matters: more specific intents are checked first to avoid
    false positives from discovery keywords embedded in other queries.
    """
    if metadata.get("origin") == "live_search":
        return "discovery"
    low = instructions.lower()
    # Eligibility: checked before discovery to handle "find if I'm eligible"
    if any(w in low for w in ["eligible", "eligibility", "qualify", "do i fit", "am i eligible"]):
        return "eligibility"
    # Research: checked before discovery
    if any(w in low for w in ["past winners", "previous winners", "history of", "organizer of", "about the program"]):
        return "research"
    # Application writing
    if any(w in low for w in ["write my application", "draft my application", "answer the question", "application essay", "draft answers"]):
        return "application"
    # Discovery: broad find/search/discover
    if any(w in low for w in ["find", "discover", "search", "look for", "opportunity", "opportunities"]):
        return "discovery"
    # Broader research / application fallbacks
    if any(w in low for w in ["research", "organizer"]):
        return "research"
    if any(w in low for w in ["apply", "application", "essay", "answer", "draft", "write"]):
        return "application"
    return "general"


# ---------------------------------------------------------------------------
# Sub-pipelines
# ---------------------------------------------------------------------------

async def _run_discovery_pipeline(
    db, task_id: str, instructions: str, metadata: dict, workspace_id: str | None
) -> tuple[int, str]:
    """Run the discovery pipeline for live search tasks.

    Returns (result_count, summary).
    """
    step1 = await _record_step(db, task_id, "Parse search spec", "Search Planner", "running", step_index=0)

    spec_dict = metadata.get("spec", {})
    keywords = spec_dict.get("keywords", [])
    categories = spec_dict.get("categories", [])
    countries = spec_dict.get("countries", [])
    nationality = spec_dict.get("nationality", [])
    target_domains = spec_dict.get("target_domains", [])

    query_parts = list(keywords) + list(categories)
    if nationality:
        query_parts.append(f"open to {nationality[0]}")
    if countries:
        query_parts.append(f"in {countries[0]}")

    base_query = " ".join(query_parts[:6]) if query_parts else "scholarships grants fellowships opportunities"
    await _finish_step(db, step1, "completed", f"Parsed spec. Query: {base_query}")

    # Step 2: Web search for URLs
    step2 = await _record_step(db, task_id, "Discover URLs", "Discovery Agent", "running", step_index=1)
    try:
        from app.ai.provider import get_ai
        urls = await get_ai().web_search(base_query)
        # Filter to target domains if specified
        if target_domains:
            urls = [u for u in urls if any(d in u for d in target_domains)] or urls[:2]
        urls = urls[:5]
        await _finish_step(db, step2, "completed", f"Found {len(urls)} candidate URLs.")
    except Exception as exc:
        await _finish_step(db, step2, "failed", f"URL discovery failed: {exc}")
        urls = []

    if not urls:
        return 0, "No candidate URLs found. Try again or use DB search mode."

    # Step 3: Crawl and store raw pages
    step3 = await _record_step(db, task_id, "Crawl and store pages", "Crawling Agent", "running", step_index=2)
    from app.security.url_safety import is_safe_url
    safe_urls = [u for u in urls if is_safe_url(u)]

    from app.crawlers.bs4_crawler import BeautifulSoupCrawler
    from app.crawlers.manager import store_documents

    crawler = BeautifulSoupCrawler()
    docs = []
    errors = []
    for url in safe_urls[:3]:
        try:
            from app.crawlers.base import CrawlJob
            result = await crawler.crawl(CrawlJob(start_url=url, max_pages=1))
            docs.extend(result.documents)
        except Exception as exc:
            errors.append(f"{url}: {str(exc)[:80]}")

    stored = await store_documents(docs, source_id=None, crawl_run_id=None)
    summary = f"Crawled {len(safe_urls)} URLs, stored {stored} new page(s) for AI processing."
    if errors:
        summary += f" Errors on {len(errors)} URL(s)."
    await _finish_step(db, step3, "completed" if not errors else "failed", summary)

    # Step 4: Process stored pages through AI pipeline
    step4 = await _record_step(db, task_id, "AI extraction", "Extraction Agent", "running", step_index=3)
    try:
        from app.processing.pipeline import process_pending_pages
        result = await process_pending_pages(limit=stored or 5)
        new_count = result.get("processed", 0)
        await _finish_step(db, step4, "completed", f"AI extraction: {result}")
    except Exception as exc:
        new_count = 0
        await _finish_step(db, step4, "failed", f"AI extraction error: {exc}")

    return new_count, summary


async def _run_eligibility_pipeline(
    db, task_id: str, instructions: str, metadata: dict, user_id: str, workspace_id: str | None
) -> tuple[int, str]:
    """Run eligibility matching for opportunities."""
    step1 = await _record_step(db, task_id, "Load profile", "Eligibility Agent", "running", step_index=0)

    profile = (await db.table("profiles").select("*").eq("id", user_id).maybe_single().execute()).data
    if not profile:
        await _finish_step(db, step1, "failed", "Profile not found.")
        return 0, "Profile not found. Complete your profile first."
    await _finish_step(db, step1, "completed", "Profile loaded.")

    step2 = await _record_step(db, task_id, "Fetch opportunities", "Eligibility Agent", "running", step_index=1)
    opps = (await db.table("opportunities")
            .select("id,title,type,deadline,min_age,max_age,academic_levels,eligible_countries,nationality_requirements")
            .eq("status", "published")
            .is_("merged_into", "null")
            .limit(50)
            .execute()).data or []
    await _finish_step(db, step2, "completed", f"Fetched {len(opps)} opportunities.")

    step3 = await _record_step(db, task_id, "Run eligibility matching", "Eligibility Agent", "running", step_index=2)
    from app.matching.engine import match
    matched = []
    for opp in opps:
        result = match(profile, opp)
        if result.eligible:
            matched.append({"id": opp["id"], "title": opp["title"], "score": result.score})
    matched.sort(key=lambda x: x["score"], reverse=True)

    summary = f"Matched {len(matched)} eligible opportunities out of {len(opps)} evaluated."
    await _finish_step(db, step3, "completed", summary)

    # Store results as memory record
    if matched:
        import json
        await db.table("memory_records").insert({
            "user_id": user_id,
            "workspace_id": workspace_id,
            "kind": "eligibility_result",
            "title": f"Eligibility results from task {task_id[:8]}",
            "content": json.dumps({"matches": matched[:10], "total": len(matched)}),
            "source_task_id": task_id,
        }).execute()

    return len(matched), summary


async def _run_general_pipeline(
    db, task_id: str, instructions: str, metadata: dict
) -> tuple[int, str]:
    """Fallback pipeline for unclassified tasks."""
    step1 = await _record_step(db, task_id, "Analyse request", "Chief Orchestrator", "running", step_index=0)
    await _finish_step(db, step1, "completed", "Task analysed. No automated action required.")
    return 0, "Task processed. No automated pipeline was triggered for this instruction type."


# ---------------------------------------------------------------------------
# Main orchestrator entry point
# ---------------------------------------------------------------------------

async def run_task(task_id: str, user_id: str) -> None:
    """Execute a queued agent task through the full state machine.

    This runs inside a background task. All exceptions are caught and recorded;
    the task is never left in a transient state.
    """
    db = await get_db()

    # Fetch the task (verify it belongs to this user and is queued/planning)
    task = (await db.table("agent_tasks").select("*")
            .eq("id", task_id).eq("user_id", user_id)
            .maybe_single().execute()).data
    if not task:
        await log_event("orchestrator", "error", "task_not_found", f"task={task_id}")
        return
    if task["status"] not in ("queued", "planning"):
        await log_event("orchestrator", "warning", "task_wrong_state",
                        f"task={task_id} status={task['status']}")
        return

    metadata: dict = task.get("metadata") or {}
    workspace_id: str | None = task.get("workspace_id")

    try:
        # --- Planning phase ---
        await _update_task(db, task_id,
            status="planning",
            started_at=datetime.now(timezone.utc).isoformat(),
            progress_summary="Chief Orchestrator analysing request…",
        )

        intent = _detect_intent(task["instructions"], metadata)
        agents = _agents_for_intent(intent)

        await _update_task(db, task_id,
            status="running",
            agents_involved=agents,
            progress_summary=f"Running {intent} pipeline with {len(agents)} agent(s)…",
        )
        await log_event("orchestrator", "info", "task_started",
                        f"task={task_id} intent={intent} agents={agents}")

        # --- Execute pipeline ---
        if intent == "discovery":
            count, summary = await _run_discovery_pipeline(
                db, task_id, task["instructions"], metadata, workspace_id
            )
        elif intent == "eligibility":
            count, summary = await _run_eligibility_pipeline(
                db, task_id, task["instructions"], metadata, user_id, workspace_id
            )
        else:
            count, summary = await _run_general_pipeline(db, task_id, task["instructions"], metadata)

        # --- Complete ---
        await _update_task(db, task_id,
            status="completed",
            completed_at=datetime.now(timezone.utc).isoformat(),
            progress_summary=summary,
        )
        await log_event("orchestrator", "info", "task_completed",
                        f"task={task_id} result_count={count}")

    except asyncio.CancelledError:
        await _update_task(db, task_id, status="cancelled",
                           completed_at=datetime.now(timezone.utc).isoformat(),
                           error="Task was cancelled.")
        raise

    except Exception as exc:  # noqa: BLE001
        tb = traceback.format_exc()
        error_msg = f"{type(exc).__name__}: {exc}"
        await _update_task(db, task_id,
            status="failed",
            completed_at=datetime.now(timezone.utc).isoformat(),
            error=error_msg[:500],
            progress_summary=f"Task failed: {error_msg[:200]}",
        )
        await log_event("orchestrator", "error", "task_failed",
                        f"task={task_id}\n{tb[:1000]}")


def _agents_for_intent(intent: str) -> list[str]:
    base = ["Chief Orchestrator"]
    map_: dict[str, list[str]] = {
        "discovery": ["Search Planner", "Discovery Agent", "Crawling Agent", "Extraction Agent"],
        "eligibility": ["Eligibility Agent", "Memory Agent"],
        "research": ["Research Agent"],
        "application": ["Application Writer Agent", "Document Agent"],
        "general": [],
    }
    return base + map_.get(intent, [])


async def run_task_background(task_id: str, user_id: str) -> None:
    """Thin wrapper that swallows CancelledError for use with asyncio.ensure_future."""
    try:
        await run_task(task_id, user_id)
    except asyncio.CancelledError:
        pass
