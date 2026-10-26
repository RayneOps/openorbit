"""Search-based discovery: generate query variants, find candidate pages via a search provider
(Firecrawl search if configured, otherwise Gemini with Google Search grounding), fetch them
safely, and queue them for the AI pipeline."""

import itertools
import random
from datetime import date, datetime, timezone

from app.config import get_settings
from app.crawlers.bs4_crawler import fetch_single
from app.crawlers.fetcher import FetchError
from app.crawlers.firecrawl_crawler import firecrawl_search
from app.crawlers.manager import store_documents
from app.db import NotConfiguredError, get_db
from app.logging_utils import log_event

TYPES = ["hackathon", "scholarship", "fellowship", "grant", "startup competition", "pitch competition",
         "innovation challenge", "accelerator", "incubator", "bootcamp", "internship", "research fellowship",
         "conference travel grant", "exchange program", "award"]
GEOGRAPHIES = ["Africa", "Nigeria", "international", "global", "West Africa", "online"]
INDUSTRIES = ["AI", "cybersecurity", "fintech", "climate tech", "healthtech", "engineering", "robotics", "IoT",
              "agritech", "edtech", "social impact"]
AUDIENCES = ["student", "undergraduate", "graduate", "young founders", "women in tech", "early-stage startup"]
MODIFIERS = ["fully funded", "cash prize", "free", "applications open", "call for applications"]


def generate_query_variants(n: int, seed: int | None = None) -> list[str]:
    """Deterministic-per-day spread of queries across type × geography × industry × audience."""
    year = date.today().year
    rng = random.Random(seed if seed is not None else date.today().toordinal())
    combos = list(itertools.product(TYPES, GEOGRAPHIES, INDUSTRIES, AUDIENCES))
    rng.shuffle(combos)
    out: list[str] = []
    for t, g, i, a in combos[:n]:
        modifier = rng.choice(MODIFIERS + ["", ""])
        yr = rng.choice([str(year), str(year + 1), ""])
        out.append(" ".join(p for p in (modifier, a, i, t, g, yr) if p))
    return out


async def _search(query: str) -> list[str]:
    settings = get_settings()
    if settings.firecrawl_configured:
        return [r["url"] for r in await firecrawl_search(query, limit=8)]
    if settings.gemini_configured:
        from app.ai.provider import get_ai

        return (await get_ai().web_search(query))[:8]
    raise NotConfiguredError("Search discovery", ["FIRECRAWL_API_KEY or GEMINI_API_KEY"])


async def run_search_discovery(max_queries: int | None = None) -> dict:
    settings = get_settings()
    db = await get_db()
    max_queries = max_queries or settings.search_discovery_queries_per_run
    stored = (await db.table("discovery_queries").select("*").eq("enabled", True)
              .order("last_run", desc=False, nullsfirst=True).limit(max_queries // 2 or 1).execute()).data or []
    queries = [(q["id"], q["query"]) for q in stored]
    queries += [(None, q) for q in generate_query_variants(max_queries - len(queries))]

    total_urls = total_queued = 0
    for query_id, query in queries:
        run = await db.table("crawl_runs").insert({"crawler": "search", "discovery_query": query}).execute()
        run_id = run.data[0]["id"]
        errors: list[str] = []
        docs = []
        try:
            urls = await _search(query)
        except NotConfiguredError:
            raise
        except Exception as exc:  # noqa: BLE001
            urls = []
            errors.append(f"search failed: {exc}")
        for url in urls:
            try:
                docs.append(await fetch_single(url))
            except FetchError as exc:
                errors.append(str(exc))
        queued = await store_documents(docs, source_id=None, crawl_run_id=run_id)
        total_urls += len(urls)
        total_queued += queued
        await db.table("crawl_runs").update({
            "finished_at": datetime.now(timezone.utc).isoformat(),
            "status": "failed" if errors and not docs else ("partial" if errors else "success"),
            "pages_discovered": len(docs), "pages_queued": queued, "error": "\n".join(errors[:10]) or None,
        }).eq("id", run_id).execute()
        if query_id:
            await db.table("discovery_queries").update({
                "last_run": datetime.now(timezone.utc).isoformat(), "results_last_run": len(urls),
            }).eq("id", query_id).execute()
    await log_event("crawler", "info", "search_discovery", f"{len(queries)} queries, {total_urls} URLs, {total_queued} queued")
    return {"queries": len(queries), "urls": total_urls, "queued": total_queued}
