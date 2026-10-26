"""Pre-publication verification checks. Deterministic; records every check result for traceability."""

from dataclasses import dataclass, field
from datetime import datetime, timezone

import httpx

from app.security.url_safety import UnsafeURLError, assert_safe_url, validate_url_syntax


@dataclass
class VerificationResult:
    status: str                    # verified | expired | needs_review | rejected
    verification_status: str       # passed | partial | failed
    notes: list[str] = field(default_factory=list)
    verified_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


REQUIRED_FIELDS = ("title", "type", "official_url")
RECOMMENDED_FIELDS = ("organizer", "deadline", "short_description")


def verify_record(record: dict, *, duplicate_kind: str = "none", now: datetime | None = None) -> VerificationResult:
    """Static checks (no network). Use verify_links() for reachability."""
    now = now or datetime.now(timezone.utc)
    notes: list[str] = []
    hard_fail = False
    soft_fail = False

    # 1–3. URLs
    for key in ("official_url", "application_url", "source_url"):
        url = record.get(key)
        if not url:
            if key == "application_url":
                notes.append("application URL not stated")
                soft_fail = True
            continue
        try:
            validate_url_syntax(url)
        except UnsafeURLError as exc:
            notes.append(f"{key} invalid: {exc}")
            hard_fail = key == "official_url"
    if not record.get("source_url"):
        notes.append("missing source URL (traceability)")
        soft_fail = True

    # 4–5. Deadline
    deadline = record.get("deadline")
    expired = False
    if deadline:
        try:
            dl = datetime.fromisoformat(str(deadline).replace("Z", "+00:00"))
            if dl.tzinfo is None:
                dl = dl.replace(tzinfo=timezone.utc)
            if dl < now:
                expired = True
                notes.append("deadline has passed")
        except ValueError:
            notes.append("deadline format invalid")
            soft_fail = True
    else:
        notes.append("deadline not stated")

    # 6. Duplicates
    if duplicate_kind == "ambiguous":
        notes.append("possible duplicate of an existing record")
        soft_fail = True

    # 7. Required fields
    for f in REQUIRED_FIELDS:
        if not record.get(f):
            notes.append(f"missing required field: {f}")
            hard_fail = True
    missing_recommended = [f for f in RECOMMENDED_FIELDS if not record.get(f)]
    if missing_recommended:
        notes.append("missing: " + ", ".join(missing_recommended))
        if len(missing_recommended) >= 2:
            soft_fail = True

    if hard_fail:
        return VerificationResult("rejected", "failed", notes)
    if expired:
        return VerificationResult("expired", "partial" if soft_fail else "passed", notes)
    if soft_fail:
        return VerificationResult("needs_review", "partial", notes)
    return VerificationResult("verified", "passed", notes)


async def verify_links(record: dict) -> list[str]:
    """Reachability of official/application URLs. Returns problems found (empty = OK)."""
    problems: list[str] = []
    async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
        for key in ("official_url", "application_url"):
            url = record.get(key)
            if not url:
                continue
            try:
                await assert_safe_url(url)
                resp = await client.head(url)
                if resp.status_code in (405, 403):
                    resp = await client.get(url)
                if resp.status_code == 404 or resp.status_code == 410:
                    problems.append(f"{key} returns HTTP {resp.status_code}")
            except UnsafeURLError as exc:
                problems.append(f"{key} blocked: {exc}")
            except httpx.HTTPError as exc:
                problems.append(f"{key} unreachable: {type(exc).__name__}")
    return problems
