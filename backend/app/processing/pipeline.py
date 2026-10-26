"""The AI processing pipeline:

    raw_pages(pending) → cache check → classification (light model) → extraction → Pydantic
    → business validation → deduplication → competitiveness → verification → opportunities

Every step records its outcome on the raw page (and submission, if any) so nothing fails silently.
"""

from datetime import datetime, timezone

from app.ai.prompts import (
    duplicate_analysis, opportunity_classification, opportunity_extraction, winner_extraction,
)
from app.ai.provider import AIError, get_ai
from app.ai.schemas import ClassificationResult, DuplicateDecision, ExtractionResult, WinnerExtraction
from app.config import get_settings
from app.crawlers.base import relevant_section
from app.db import get_db
from app.logging_utils import log_event
from app.processing.competitiveness import assess
from app.processing.dedup import DuplicateCheck, best_match
from app.processing.normalize import ValidationFailure, safe_url, to_opportunity_record
from app.processing.verification import verify_record

MAX_ATTEMPTS = 3
_DEDUP_FIELDS = "id,title,organizer,deadline,canonical_url,application_url,fingerprint,status"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _finish_page(page_id: str, status: str, *, error: str | None = None, opportunity_id: str | None = None):
    db = await get_db()
    await db.table("raw_pages").update({
        "status": status, "error": (error or "")[:2000] or None, "opportunity_id": opportunity_id,
        "processed_at": _now(),
    }).eq("id", page_id).execute()


async def _update_submission(submission_id: str | None, **fields):
    if not submission_id:
        return
    db = await get_db()
    await db.table("submissions").update(fields).eq("id", submission_id).execute()


async def find_duplicate(record: dict) -> DuplicateCheck:
    settings = get_settings()
    db = await get_db()
    candidates: dict[str, dict] = {}
    for column in ("canonical_url", "application_url", "fingerprint"):
        if record.get(column):
            res = await db.table("opportunities").select(_DEDUP_FIELDS).eq(column, record[column]) \
                .is_("merged_into", "null").limit(5).execute()
            for row in res.data or []:
                candidates[row["id"]] = row
    try:
        res = await db.rpc("match_opportunity_candidates", {"q": record["title"], "lim": 15}).execute()
        for row in res.data or []:
            candidates.setdefault(row["id"], row)
    except Exception as exc:  # noqa: BLE001 — trigram lookup is an optimisation, not a requirement
        await log_event("dedup", "warning", "candidate_lookup_failed", str(exc))
    check = best_match(record, list(candidates.values()), settings.dedup_fuzzy_threshold,
                       settings.dedup_ambiguous_threshold)

    if check.kind == "ambiguous" and settings.gemini_configured:
        existing = candidates[check.match_id]
        try:
            decision = await get_ai().generate_json(
                "duplicate_analysis", duplicate_analysis.SYSTEM,
                duplicate_analysis.build(
                    {k: record.get(k) for k in ("title", "organizer", "deadline", "official_url", "application_url",
                                                "competition_edition", "scope", "country")},
                    existing,
                ),
                DuplicateDecision, light=True,
            )
            if decision.confidence >= 0.75:
                kind = "fuzzy" if decision.is_duplicate else "none"
                return DuplicateCheck(kind, check.match_id, check.score, f"AI: {decision.reason}")
        except AIError as exc:
            await log_event("dedup", "warning", "ai_duplicate_analysis_failed", str(exc))
    return check


async def _merge_into_existing(existing_id: str, record: dict):
    """Fill only fields the existing record lacks; refresh verification timestamp. Never overwrite."""
    db = await get_db()
    existing = (await db.table("opportunities").select("*").eq("id", existing_id).single().execute()).data
    patch: dict = {"last_verified_at": _now()}
    for key, value in record.items():
        if key in ("slug", "fingerprint", "content_hash", "source_url", "source_id", "canonical_url"):
            continue
        if value in (None, [], "") or existing.get(key) not in (None, [], ""):
            continue
        patch[key] = value
    if len(patch) > 1:
        patch["last_updated_at"] = _now()
    await db.table("opportunities").update(patch).eq("id", existing_id).execute()


async def _store_winners(opportunity_id: str, winners: list, source_url: str):
    if not winners:
        return
    db = await get_db()
    rows = []
    for w in winners[:100]:
        if not (w.winner_name or w.project_name or w.organization):
            continue
        rows.append({
            "opportunity_id": opportunity_id, "year": w.year, "edition": w.edition,
            "winner_name": w.winner_name, "winner_country": w.winner_country, "organization": w.organization,
            "project_name": w.project_name, "project_description": w.project_description,
            "industry": w.industry, "technologies": w.technologies, "project_stage": w.project_stage,
            "prize": w.prize, "winner_url": safe_url(w.winner_url), "source_url": source_url, "verified": False,
        })
    if rows:
        await db.table("previous_winners").insert(rows).execute()


async def process_page(page: dict) -> str:
    """Process one raw page. Returns the final raw page status."""
    settings = get_settings()
    db = await get_db()
    ai = get_ai()
    submission_id = page.get("submission_id")
    is_submission = bool(submission_id)

    # Cost control: identical content already processed → reuse the result.
    cached = await db.table("raw_pages").select("id,opportunity_id,status").eq("content_hash", page["content_hash"]) \
        .in_("status", ["processed", "duplicate"]).neq("id", page["id"]).limit(1).execute()
    if cached.data and cached.data[0].get("opportunity_id"):
        opp_id = cached.data[0]["opportunity_id"]
        await _finish_page(page["id"], "duplicate", opportunity_id=opp_id, error="identical content already processed")
        await _update_submission(submission_id, status="duplicate", opportunity_id=opp_id)
        return "duplicate"

    # Stage 1: cheap classification (skipped for user submissions — a human already judged them relevant).
    if not is_submission:
        cls = await ai.generate_json(
            "opportunity_classification", opportunity_classification.SYSTEM,
            opportunity_classification.build(page["source_url"], page.get("page_title") or "", page["content"][:4000]),
            ClassificationResult, light=True,
        )
        if not cls.is_opportunity and cls.confidence >= 0.6:
            reason = "listing page" if cls.is_listing_page else (cls.reason or "not an opportunity")
            await _finish_page(page["id"], "rejected", error=f"classification: {reason}")
            return "rejected"

    # Stage 2: full extraction on the most relevant section only.
    content = relevant_section(page["content"], settings.ai_max_input_chars)
    extraction = await ai.generate_json(
        "opportunity_extraction", opportunity_extraction.SYSTEM,
        opportunity_extraction.build(page["source_url"], page.get("page_title") or "", content),
        ExtractionResult,
    )

    if extraction.is_opportunity and extraction.confidence < settings.min_extraction_confidence and not is_submission:
        await _finish_page(page["id"], "rejected", error=f"low extraction confidence {extraction.confidence:.2f}")
        return "rejected"

    source = None
    if page.get("source_id"):
        source = (await db.table("sources").select("name,source_type,trusted").eq("id", page["source_id"])
                  .maybe_single().execute())
        source = source.data if source else None

    try:
        record = to_opportunity_record(
            extraction, source_url=page["source_url"],
            source_name=(source or {}).get("name") or ("User submission" if is_submission else page["source_domain"]),
            source_type=(source or {}).get("source_type") or ("submission" if is_submission else "search"),
            source_id=page.get("source_id"), content_hash=page["content_hash"],
        )
    except ValidationFailure as exc:
        await _finish_page(page["id"], "rejected", error=f"validation: {exc}")
        await _update_submission(submission_id, status="rejected", error=str(exc))
        return "rejected"

    dup = await find_duplicate(record)
    if dup.kind in ("exact", "fuzzy"):
        await _merge_into_existing(dup.match_id, record)
        await _finish_page(page["id"], "duplicate", opportunity_id=dup.match_id, error=dup.reason)
        await _update_submission(submission_id, status="duplicate", opportunity_id=dup.match_id,
                                 review_notes=f"Already in database ({dup.reason})")
        await log_event("dedup", "info", "duplicate_detected", f"{record['title']} → {dup.match_id} ({dup.reason})")
        return "duplicate"

    comp = assess(record, winners_count=len(extraction.previous_winners))
    record.update(comp.as_record())

    verification = verify_record(record, duplicate_kind=dup.kind)
    record["verification_status"] = verification.verification_status
    record["verification_notes"] = verification.notes + ([f"possible duplicate of {dup.match_id}"] if dup.kind == "ambiguous" else [])
    record["last_verified_at"] = verification.verified_at

    if verification.status == "rejected":
        await _finish_page(page["id"], "rejected", error="verification: " + "; ".join(verification.notes))
        await _update_submission(submission_id, status="rejected", error="; ".join(verification.notes))
        return "rejected"

    status = verification.status
    if status == "verified":
        threshold = settings.auto_publish_confidence - (0.15 if (source or {}).get("trusted") else 0)
        if not is_submission and record["ai_confidence"] >= threshold:
            status = "published"
        else:
            status = "needs_review"
    record["status"] = status

    inserted = await db.table("opportunities").insert(record).execute()
    opp_id = inserted.data[0]["id"]
    await _store_winners(opp_id, extraction.previous_winners, page["source_url"])
    if page.get("crawl_run_id"):
        run = await db.table("crawl_runs").select("opportunities_found").eq("id", page["crawl_run_id"]).maybe_single().execute()
        if run and run.data is not None:
            await db.table("crawl_runs").update({"opportunities_found": (run.data["opportunities_found"] or 0) + 1}) \
                .eq("id", page["crawl_run_id"]).execute()

    await _finish_page(page["id"], "processed", opportunity_id=opp_id)
    await _update_submission(submission_id, status="needs_review", opportunity_id=opp_id)
    await log_event("pipeline", "info", "opportunity_created", f"{record['title']} [{status}]", opportunity_id=opp_id)

    if status == "published":
        from app.notifications.service import notify_new_opportunity

        await notify_new_opportunity(opp_id)
    return "processed"


async def process_pending_pages(limit: int | None = None) -> dict:
    settings = get_settings()
    db = await get_db()
    limit = limit or settings.process_batch_size
    pages = (await db.table("raw_pages").select("*").eq("status", "pending").lt("attempts", MAX_ATTEMPTS)
             .order("submission_id", nullsfirst=False)  # user submissions jump the queue
             .order("relevance_score", desc=True).limit(limit).execute()).data or []
    counts: dict[str, int] = {}
    for page in pages:
        # Claim the page (optimistic: only if still pending) to avoid double processing.
        claimed = await db.table("raw_pages").update({"status": "processing", "attempts": page["attempts"] + 1}) \
            .eq("id", page["id"]).eq("status", "pending").execute()
        if not claimed.data:
            continue
        await _update_submission(page.get("submission_id"), status="processing")
        try:
            outcome = await process_page(page)
        except Exception as exc:  # noqa: BLE001
            final = page["attempts"] + 1 >= MAX_ATTEMPTS
            outcome = "failed" if final else "retry"
            await db.table("raw_pages").update({
                "status": "failed" if final else "pending", "error": str(exc)[:2000],
                "processed_at": _now() if final else None,
            }).eq("id", page["id"]).execute()
            if final:
                await _update_submission(page.get("submission_id"), status="failed", error=str(exc)[:1000])
            component = "ai" if isinstance(exc, AIError) else "pipeline"
            await log_event(component, "error", "page_processing_failed", f"{page['source_url']}: {exc}",
                            raw_page_id=page["id"], final=final)
        counts[outcome] = counts.get(outcome, 0) + 1
    return {"pages": len(pages), **counts}


async def refresh_winners_for(opportunity: dict, page_url: str) -> int:
    """Crawl a previous-winners page and store newly found winners (unverified)."""
    from app.crawlers.bs4_crawler import fetch_single

    settings = get_settings()
    doc = await fetch_single(page_url)
    result = await get_ai().generate_json(
        "winner_extraction", winner_extraction.SYSTEM,
        winner_extraction.build(opportunity["title"], doc.source_url, doc.page_title,
                                relevant_section(doc.content, settings.ai_max_input_chars)),
        WinnerExtraction,
    )
    db = await get_db()
    existing = (await db.table("previous_winners").select("winner_name,project_name,year")
                .eq("opportunity_id", opportunity["id"]).execute()).data or []
    known = {((w.get("winner_name") or "").lower(), (w.get("project_name") or "").lower(), w.get("year")) for w in existing}
    new = [w for w in result.winners
           if ((w.winner_name or "").lower(), (w.project_name or "").lower(), w.year) not in known]
    await _store_winners(opportunity["id"], new, doc.source_url)
    return len(new)
