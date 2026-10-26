"""Deterministic duplicate detection. Obvious cases are decided here; only the ambiguous band is
escalated (to Gemini, then to admin review)."""

import hashlib
import re
from dataclasses import dataclass
from datetime import datetime

from rapidfuzz import fuzz

from app.crawlers.base import canonicalize_url

_NOISE_PHRASES = re.compile(
    r"\b(call for (applications|proposals|entries)|applications? (are )?(now )?open|apply now|"
    r"deadline[^|]*|fully[- ]funded|announcing|opportunity desk|opportunities for africans)\b",
    re.I,
)
_STOP = {"the", "a", "an", "for", "of", "and", "to", "in", "on", "at", "by", "with", "program", "programme"}


def normalize_title(title: str | None) -> str:
    if not title:
        return ""
    t = title.lower()
    t = re.split(r"\s[|–—]\s|\s-\s", t)[0] if len(t) > 40 else t  # drop "| Site Name" suffixes
    t = _NOISE_PHRASES.sub(" ", t)
    t = re.sub(r"[^a-z0-9 ]+", " ", t)
    return " ".join(w for w in t.split() if w not in _STOP)


def normalize_org(org: str | None) -> str:
    if not org:
        return ""
    o = re.sub(r"[^a-z0-9 ]+", " ", org.lower())
    o = re.sub(r"\b(the|inc|ltd|llc|foundation|org|organization|organisation)\b", " ", o)
    return " ".join(o.split())


def fingerprint(title: str | None, organizer: str | None, deadline_iso: str | None) -> str:
    deadline_day = (deadline_iso or "")[:10]
    raw = f"{normalize_title(title)}|{normalize_org(organizer)}|{deadline_day}"
    return hashlib.sha1(raw.encode()).hexdigest()


@dataclass
class DuplicateCheck:
    kind: str                 # 'exact' | 'fuzzy' | 'ambiguous' | 'none'
    match_id: str | None = None
    score: float = 0.0
    reason: str = ""


def _deadline_gap_days(a: str | None, b: str | None) -> float | None:
    if not a or not b:
        return None
    try:
        da = datetime.fromisoformat(a.replace("Z", "+00:00"))
        db = datetime.fromisoformat(b.replace("Z", "+00:00"))
    except ValueError:
        return None
    return abs((da - db).total_seconds()) / 86400


def compare(candidate: dict, existing: dict, fuzzy_threshold: int = 92, ambiguous_threshold: int = 80) -> DuplicateCheck:
    ex_id = existing.get("id")

    # 1. Strong URL identity
    c_canon = candidate.get("canonical_url")
    if c_canon and c_canon == existing.get("canonical_url"):
        return DuplicateCheck("exact", ex_id, 100, "same canonical URL")
    c_app = candidate.get("application_url")
    e_app = existing.get("application_url")
    if c_app and e_app and canonicalize_url(c_app) == canonicalize_url(e_app):
        gap = _deadline_gap_days(candidate.get("deadline"), existing.get("deadline"))
        if gap is None or gap <= 3:
            return DuplicateCheck("exact", ex_id, 100, "same application URL")

    # 2. Fingerprint identity
    if candidate.get("fingerprint") and candidate["fingerprint"] == existing.get("fingerprint"):
        return DuplicateCheck("exact", ex_id, 100, "same title + organizer + deadline fingerprint")

    # 3. Fuzzy
    t1, t2 = normalize_title(candidate.get("title")), normalize_title(existing.get("title"))
    if not t1 or not t2:
        return DuplicateCheck("none")
    title_score = fuzz.token_set_ratio(t1, t2)
    o1, o2 = normalize_org(candidate.get("organizer")), normalize_org(existing.get("organizer"))
    if o1 and o2:
        org_score = fuzz.token_set_ratio(o1, o2)
        if org_score < 60:
            title_score -= 15
        elif org_score >= 90:
            title_score += 3
    gap = _deadline_gap_days(candidate.get("deadline"), existing.get("deadline"))
    if gap is not None:
        if gap > 45:
            # Same name, very different deadline → most likely a different edition.
            return DuplicateCheck("none", ex_id, title_score, f"deadlines differ by {gap:.0f} days (different edition)")
        if gap <= 1:
            title_score += 4
    elif candidate.get("deadline") or existing.get("deadline"):
        title_score -= 3

    score = max(0.0, min(100.0, float(title_score)))
    if score >= fuzzy_threshold:
        return DuplicateCheck("fuzzy", ex_id, score, "near-identical title/organizer/deadline")
    if score >= ambiguous_threshold:
        return DuplicateCheck("ambiguous", ex_id, score, "similar title; needs judgement")
    return DuplicateCheck("none", ex_id, score)


def best_match(candidate: dict, existing: list[dict], fuzzy_threshold: int = 92, ambiguous_threshold: int = 80) -> DuplicateCheck:
    best = DuplicateCheck("none")
    rank = {"exact": 3, "fuzzy": 2, "ambiguous": 1, "none": 0}
    for ex in existing:
        if ex.get("id") and ex.get("id") == candidate.get("id"):
            continue
        result = compare(candidate, ex, fuzzy_threshold, ambiguous_threshold)
        if (rank[result.kind], result.score) > (rank[best.kind], best.score):
            best = result
            if result.kind == "exact":
                break
    return best
