"""Agent orchestrator — deterministic state machine over durable task rows (no LLM planning).

Runs only tasks that were atomically claimed through app.agents.runtime. See runtime.py for the
lifecycle. Pipelines:

  discovery    Search Planner → Discovery Agent (web search) → [optional approval gate]
               → Crawling Agent (SSRF-checked fetch) → Extraction Agent (existing AI pipeline)
  eligibility  Eligibility Agent (deterministic matching) → Memory Agent (store result)
  other        Chief Orchestrator records that no automated pipeline exists for the request.

Security rules:
  - Crawled content is data, never instructions.
  - Every URL is checked with app.security.url_safety.assert_safe_url before fetching
    (the fetcher re-checks each redirect hop).
  - target_domains is a strict filter: if nothing matches, nothing is crawled.
  - Raw exception text is logged, not returned to the user (task.error holds a short, generic message).
"""

from __future__ import annotations

import hashlib
import json
import time
import traceback
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlsplit

from app.agents.runtime import TaskCancelled, renew_lease
from app.db import get_db
from app.logging_utils import log_event, redact

MAX_LIVE_URLS = 5
MAX_CRAWL_URLS = 3


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# Intent detection (unchanged behaviour; covered by tests)
# ---------------------------------------------------------------------------

def _detect_intent(instructions: str, metadata: dict) -> str:
    """Returns one of: discovery, eligibility, research, application, general."""
    if metadata.get("origin") == "live_search":
        return "discovery"
    low = instructions.lower()
    if any(w in low for w in ["eligible", "eligibility", "qualify", "do i fit", "am i eligible"]):
        return "eligibility"
    if any(w in low for w in ["past winners", "previous winners", "history of", "organizer of", "about the program"]):
        return "research"
    if any(w in low for w in ["write my application", "draft my application", "answer the question",
                              "application essay", "draft answers"]):
        return "application"
    if any(w in low for w in ["find", "discover", "search", "look for", "opportunity", "opportunities"]):
        return "discovery"
    if any(w in low for w in ["research", "organizer"]):
        return "research"
    if any(w in low for w in ["apply", "application", "essay", "answer", "draft", "write"]):
        return "application"
    return "general"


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


def _payload_hash(payload: dict) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode()).hexdigest()[:32]


def _host_matches(url: str, domains: list[str]) -> bool:
    host = (urlsplit(url).hostname or "").lower().rstrip(".")
    for d in domains:
        d = d.lower().strip().lstrip(".")
        d = (urlsplit(d).hostname or d) if "://" in d else d.split("/")[0]
        if d and (host == d or host.endswith("." + d)):
            return True
    return False


# ---------------------------------------------------------------------------
# Task context: steps, tool calls, cancellation, guarded status writes
# ---------------------------------------------------------------------------

class _ApprovalRequired(Exception):
    def __init__(self, prompt: str, payload: dict):
        self.prompt, self.payload = prompt, payload


class TaskContext:
    def __init__(self, db, task: dict, worker_id: str):
        self.db, self.task, self.worker_id = db, task, worker_id
        self.id: str = task["id"]
        self.step_index = 0
        self.tokens = 0

    async def init_step_index(self) -> None:
        res = await self.db.table("agent_task_steps").select("id", count="exact", head=True) \
            .eq("task_id", self.id).execute()
        self.step_index = res.count or 0

    async def update(self, **fields) -> bool:
        """Write to the task only while this worker still holds it."""
        res = await self.db.table("agent_tasks").update(fields).eq("id", self.id) \
            .eq("claimed_by", self.worker_id).execute()
        return bool(res.data)

    async def checkpoint(self) -> None:
        """Honour cancellation and keep the lease alive. Called before every step / external call."""
        row = (await self.db.table("agent_tasks").select("status,cancel_requested,claimed_by")
               .eq("id", self.id).maybe_single().execute())
        data = (row.data if row else None) or {}
        if data.get("cancel_requested") or data.get("status") == "cancelled":
            raise TaskCancelled()
        if data.get("claimed_by") != self.worker_id:
            raise TaskCancelled()  # lease lost to another worker: stop doing work
        await renew_lease(self.id)

    async def start_step(self, action: str, agent: str, input_: dict | None = None) -> str:
        await self.checkpoint()
        row = (await self.db.table("agent_task_steps").insert({
            "task_id": self.id, "step_index": self.step_index, "agent_name": agent, "action": action,
            "status": "running", "input": input_ or {}, "started_at": _now(),
        }).execute()).data[0]
        self.step_index += 1
        await self.update(progress_summary=f"{agent}: {action}…")
        return row["id"]

    async def finish_step(self, step_id: str, status: str, summary: str = "", data: dict | None = None,
                          error: str | None = None, tokens: int = 0) -> None:
        self.tokens += tokens
        await self.db.table("agent_task_steps").update({
            "status": status, "output": {"summary": summary[:2000], **(data or {})},
            "error": (error or "")[:1000] or None, "tokens_used": tokens or None, "completed_at": _now(),
        }).eq("id", step_id).execute()

    async def tool_call(self, step_id: str, agent: str, tool: str, args: dict, result: Any = None,
                        error: str | None = None, duration_ms: int = 0) -> None:
        await self.db.table("agent_tool_calls").insert({
            "task_id": self.id, "step_id": step_id, "agent_name": agent, "tool_name": tool,
            "args": args, "result": result if isinstance(result, (dict, list)) else {"value": result},
            "error": (error or "")[:1000] or None, "duration_ms": duration_ms,
        }).execute()
        await self.db.table("agent_tasks").update({"tool_calls_count": (self.task.get("tool_calls_count") or 0) + 1}) \
            .eq("id", self.id).execute()
        self.task["tool_calls_count"] = (self.task.get("tool_calls_count") or 0) + 1


# ---------------------------------------------------------------------------
# Pipelines
# ---------------------------------------------------------------------------

async def _discover_urls(ctx: TaskContext, spec: dict) -> list[str]:
    from app.ai.provider import get_ai
    from app.security.url_safety import UnsafeURLError, assert_safe_url

    query_parts = list(spec.get("keywords", [])) + list(spec.get("categories", []))
    if spec.get("nationality"):
        query_parts.append(f"open to {spec['nationality'][0]}")
    if spec.get("countries"):
        query_parts.append(f"in {spec['countries'][0]}")
    query = " ".join(query_parts[:6]) or "scholarships grants fellowships opportunities"

    s1 = await ctx.start_step("Parse search spec", "Search Planner", {"query": query})
    await ctx.finish_step(s1, "completed", f"Query: {query}")

    s2 = await ctx.start_step("Discover URLs", "Discovery Agent", {"query": query})
    started = time.monotonic()
    try:
        urls = await get_ai().web_search(query, user_id=ctx.task["user_id"])
    except Exception as exc:  # noqa: BLE001 — recorded, then re-raised as a failed step
        await ctx.tool_call(s2, "Discovery Agent", "web_search", {"query": query}, error=redact(str(exc)),
                            duration_ms=int((time.monotonic() - started) * 1000))
        await ctx.finish_step(s2, "failed", "URL discovery failed.", error=redact(str(exc)))
        raise
    await ctx.tool_call(s2, "Discovery Agent", "web_search", {"query": query}, {"urls": urls[:20]},
                        duration_ms=int((time.monotonic() - started) * 1000))

    domains = spec.get("target_domains") or []
    if domains:
        urls = [u for u in urls if _host_matches(u, domains)]
    safe: list[str] = []
    for u in urls:
        try:
            safe.append(await assert_safe_url(u))
        except UnsafeURLError:
            continue
        if len(safe) >= MAX_LIVE_URLS:
            break
    note = f" (restricted to {', '.join(domains[:3])})" if domains else ""
    await ctx.finish_step(s2, "completed", f"Found {len(safe)} safe candidate URL(s){note}.", {"urls": safe})
    return safe


async def _crawl_and_extract(ctx: TaskContext, urls: list[str]) -> tuple[int, str]:
    from app.crawlers.base import CrawlJob
    from app.crawlers.bs4_crawler import BeautifulSoupCrawler
    from app.crawlers.manager import store_documents
    from app.processing.pipeline import process_pending_pages

    s3 = await ctx.start_step("Crawl and store pages", "Crawling Agent", {"urls": urls[:MAX_CRAWL_URLS]})
    crawler, docs, errors = BeautifulSoupCrawler(), [], []
    for url in urls[:MAX_CRAWL_URLS]:
        await ctx.checkpoint()
        started = time.monotonic()
        try:
            result = await crawler.crawl(CrawlJob(start_url=url, max_pages=1))
            docs.extend(result.documents)
            await ctx.tool_call(s3, "Crawling Agent", "fetch_page", {"url": url},
                                {"documents": len(result.documents), "errors": result.errors[:3]},
                                duration_ms=int((time.monotonic() - started) * 1000))
        except Exception as exc:  # noqa: BLE001
            errors.append(url)
            await ctx.tool_call(s3, "Crawling Agent", "fetch_page", {"url": url}, error=redact(str(exc)[:300]),
                                duration_ms=int((time.monotonic() - started) * 1000))
    stored = await store_documents(docs, source_id=None, crawl_run_id=None)
    summary = f"Crawled {min(len(urls), MAX_CRAWL_URLS)} URL(s), stored {stored} new page(s)."
    if errors:
        summary += f" {len(errors)} URL(s) failed."
    await ctx.finish_step(s3, "completed" if docs or not errors else "failed", summary, {"stored": stored})

    if not stored:
        return 0, summary + " Nothing new to extract."

    s4 = await ctx.start_step("AI extraction", "Extraction Agent", {"pages": stored})
    result = await process_pending_pages(limit=stored)
    await ctx.finish_step(s4, "completed", f"AI extraction: {result}", {"result": result})
    return int(result.get("processed", 0) or 0), summary


async def _run_discovery(ctx: TaskContext) -> tuple[int, str]:
    task, metadata = ctx.task, ctx.task.get("metadata") or {}
    payload = task.get("approval_payload") or {}
    if task.get("approved_at") and payload.get("stage") == "crawl":
        urls = list(payload.get("urls") or [])   # exactly the approved set — nothing else
    else:
        urls = await _discover_urls(ctx, metadata.get("spec") or {})
        if not urls:
            return 0, "No safe candidate URLs found. Try again later or use database search."
        if metadata.get("require_approval"):
            raise _ApprovalRequired(
                f"Crawl {len(urls)} external page(s)? " + ", ".join(urlsplit(u).hostname or u for u in urls),
                {"stage": "crawl", "urls": urls},
            )
    return await _crawl_and_extract(ctx, urls)


async def _run_eligibility(ctx: TaskContext) -> tuple[int, str]:
    from app.matching.engine import match
    from app.search.query import LIST_FIELDS

    task = ctx.task
    s1 = await ctx.start_step("Load profile", "Eligibility Agent")
    prof = await ctx.db.table("profiles").select("*").eq("id", task["user_id"]).maybe_single().execute()
    profile = prof.data if prof else None
    if not profile:
        await ctx.finish_step(s1, "failed", "Profile not found.")
        return 0, "Profile not found. Complete your profile first."
    await ctx.finish_step(s1, "completed", "Profile loaded.")

    s2 = await ctx.start_step("Fetch opportunities", "Eligibility Agent")
    opps = (await ctx.db.table("opportunities").select(LIST_FIELDS).eq("status", "published")
            .is_("merged_into", "null").limit(50).execute()).data or []
    await ctx.finish_step(s2, "completed", f"Fetched {len(opps)} opportunities.")

    s3 = await ctx.start_step("Run eligibility matching", "Eligibility Agent")
    matched = []
    for opp in opps:
        r = match(profile, opp)
        if r.eligibility in ("eligible", "likely_eligible"):
            matched.append({"id": opp["id"], "title": opp["title"], "score": r.match_score,
                            "eligibility": r.eligibility})
    matched.sort(key=lambda x: x["score"], reverse=True)
    summary = f"Matched {len(matched)} eligible opportunities out of {len(opps)} evaluated."
    await ctx.finish_step(s3, "completed", summary, {"top": matched[:10]})

    if matched:
        s4 = await ctx.start_step("Store result", "Memory Agent")
        await ctx.db.table("memory_records").insert({
            "user_id": task["user_id"], "workspace_id": task.get("workspace_id"), "kind": "eligibility_result",
            "title": f"Eligibility results from task {ctx.id[:8]}",
            "content": json.dumps({"matches": matched[:10], "total": len(matched)}),
            "source": "eligibility_agent", "source_task_id": ctx.id,
        }).execute()
        await ctx.finish_step(s4, "completed", "Saved to memory.")
    return len(matched), summary


async def _run_general(ctx: TaskContext, intent: str) -> tuple[int, str]:
    s1 = await ctx.start_step("Analyse request", "Chief Orchestrator", {"intent": intent})
    msg = (f"No automated pipeline exists yet for '{intent}' requests." if intent != "general"
           else "No automated action required.")
    await ctx.finish_step(s1, "completed", msg)
    return 0, msg


# ---------------------------------------------------------------------------
# Entry point (called by app.agents.runtime with an already-claimed row)
# ---------------------------------------------------------------------------

async def run_claimed_task(task: dict, worker_id: str) -> str:
    """Execute one claimed task. Returns the final status. Never raises (except CancelledError)."""
    db = await get_db()
    ctx = TaskContext(db, task, worker_id)
    metadata: dict = task.get("metadata") or {}
    try:
        await ctx.init_step_index()
        await ctx.checkpoint()
        await ctx.update(status="planning", started_at=task.get("started_at") or _now(),
                         progress_summary="Chief Orchestrator analysing request…")
        intent = _detect_intent(task["instructions"], metadata)
        agents = _agents_for_intent(intent)
        await ctx.update(status="running", agents_involved=agents,
                         progress_summary=f"Running {intent} pipeline with {len(agents)} agent(s)…")
        await log_event("orchestrator", "info", "task_started", f"task={ctx.id} intent={intent}")

        if intent == "discovery":
            count, summary = await _run_discovery(ctx)
        elif intent == "eligibility":
            count, summary = await _run_eligibility(ctx)
        else:
            count, summary = await _run_general(ctx, intent)

        await ctx.checkpoint()
        ok = await ctx.update(status="completed", completed_at=_now(), progress_summary=summary,
                              output={"result_count": count, "summary": summary}, tokens_used=ctx.tokens or None,
                              claimed_by=None, lease_expires_at=None)
        await log_event("orchestrator", "info", "task_completed", f"task={ctx.id} result_count={count}")
        return "completed" if ok else "lost"

    except _ApprovalRequired as gate:
        payload = {**gate.payload, "hash": _payload_hash(gate.payload)}
        await ctx.update(status="waiting_approval", requires_approval=True, approval_prompt=gate.prompt[:1000],
                         approval_payload=payload, progress_summary="Waiting for your approval.",
                         claimed_by=None, lease_expires_at=None)
        await log_event("orchestrator", "info", "task_waiting_approval", f"task={ctx.id}")
        return "waiting_approval"

    except TaskCancelled:
        await db.table("agent_tasks").update({
            "status": "cancelled", "completed_at": _now(), "progress_summary": "Cancelled.",
            "claimed_by": None, "lease_expires_at": None,
        }).eq("id", ctx.id).in_("status", ["queued", "planning", "running", "cancelled"]).execute()
        await log_event("orchestrator", "info", "task_cancelled", f"task={ctx.id}")
        return "cancelled"

    except Exception as exc:  # noqa: BLE001
        await log_event("orchestrator", "error", "task_failed",
                        f"task={ctx.id} {type(exc).__name__}: {redact(str(exc))}\n{traceback.format_exc()[:1500]}")
        await ctx.update(status="failed", completed_at=_now(), claimed_by=None, lease_expires_at=None,
                         error=f"{type(exc).__name__}: the task could not be completed.",
                         progress_summary="Task failed. See the steps for details.")
        return "failed"
