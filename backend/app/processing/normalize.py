"""Business validation: turns a schema-valid ExtractionResult into a database-ready opportunity
record, or rejects it. Deterministic — dates, URLs, taxonomy and geography are handled in code."""

import hashlib
import re
from datetime import date, datetime, time, timezone

from dateutil import parser as dateparser

from app.ai.schemas import FORMATS, OPPORTUNITY_TYPES, ExtractionResult
from app.crawlers.base import canonicalize_url
from app.processing.dedup import fingerprint
from app.processing.geo import continent_of, normalize_continent, normalize_country
from app.security.url_safety import UnsafeURLError, validate_url_syntax


class ValidationFailure(ValueError):
    pass


_TYPE_SYNONYMS = {
    "scholarship": "Scholarships", "fellowship": "Fellowships", "grant": "Grants", "hackathon": "Hackathons",
    "pitch competition": "Pitch Competitions", "pitch": "Pitch Competitions",
    "innovation competition": "Innovation Competitions", "innovation challenge": "Innovation Competitions",
    "startup competition": "Startup Competitions", "business challenge": "Business Challenges",
    "business competition": "Business Challenges", "incubator": "Incubators", "incubation program": "Incubators",
    "accelerator": "Accelerators", "accelerator program": "Accelerators", "bootcamp": "Bootcamps",
    "training program": "Training Programs", "training": "Training Programs", "training programme": "Training Programs",
    "conference": "Conferences", "summit": "Summits", "award": "Awards", "prize": "Awards",
    "internship": "Internships", "volunteering": "Volunteering", "volunteer": "Volunteering",
    "research opportunity": "Research Opportunities", "research": "Research Opportunities",
    "entrepreneurship program": "Entrepreneurship Programs", "exchange program": "Exchange Programs",
    "exchange programme": "Exchange Programs",
}


def normalize_type(value: str | None) -> str | None:
    if not value:
        return None
    v = value.strip().lower()
    for t in OPPORTUNITY_TYPES:
        if v == t.lower():
            return t
    v = v.rstrip("s") if v not in _TYPE_SYNONYMS else v
    return _TYPE_SYNONYMS.get(v) or _TYPE_SYNONYMS.get(v + "s")


def normalize_scope(value: str | None, countries: list[str], continents: list[str]) -> str | None:
    if value:
        v = value.strip().lower()
        if v in ("country", "national", "local"):
            return "Country"
        if v in ("continental", "regional", "continent"):
            return "Continental"
        if v in ("international", "global", "worldwide"):
            return "International"
    if len(countries) == 1:
        return "Country"
    if len(continents) == 1 and continents[0] != "Global":
        return "Continental"
    return None


def normalize_format(value: str | None) -> str | None:
    if not value:
        return None
    v = value.strip().lower()
    if v in ("online", "virtual", "remote"):
        return "Online"
    if v in ("in-person", "in person", "onsite", "on-site", "physical", "offline"):
        return "In-person"
    if v == "hybrid":
        return "Hybrid"
    return value if value in FORMATS else None


def parse_deadline(value: str | None) -> datetime | None:
    """Parse to an aware UTC datetime. Date-only deadlines are treated as end of day UTC."""
    if not value:
        return None
    try:
        dt = dateparser.parse(value, default=datetime(2000, 1, 1, 0, 0))
    except (ValueError, OverflowError):
        return None
    if dt is None or dt.year < 2000 or dt.year > 2100:
        return None
    if re.fullmatch(r"\s*\d{4}-\d{2}-\d{2}\s*", value) or (dt.hour == 0 and dt.minute == 0 and "T" not in value):
        dt = datetime.combine(dt.date(), time(23, 59, 59))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def parse_date(value: str | None) -> date | None:
    dt = parse_deadline(value)
    return dt.date() if dt else None


def safe_url(value: str | None) -> str | None:
    if not value:
        return None
    value = value.strip()
    if value.startswith("www."):
        value = "https://" + value
    try:
        validate_url_syntax(value)
    except UnsafeURLError:
        return None
    return value


def slugify(title: str, salt: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:80] or "opportunity"
    return f"{base}-{hashlib.sha1(salt.encode()).hexdigest()[:6]}"


def _clean_list(values: list[str], limit: int = 25) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for v in values:
        v = (v or "").strip()
        if v and v.lower() not in seen:
            seen.add(v.lower())
            out.append(v[:300])
    return out[:limit]


def to_opportunity_record(x: ExtractionResult, *, source_url: str, source_name: str | None,
                          source_type: str | None, source_id: str | None, content_hash: str) -> dict:
    if not x.is_opportunity:
        raise ValidationFailure(x.rejection_reason or "AI judged the page not to be an opportunity")
    title = (x.title or "").strip()
    if len(title) < 4:
        raise ValidationFailure("Missing title")
    opp_type = normalize_type(x.type)
    if not opp_type:
        raise ValidationFailure(f"Unrecognised opportunity type: {x.type!r}")

    countries = _clean_list([normalize_country(c) or "" for c in x.eligible_countries], 60)
    continents = _clean_list([normalize_continent(c) or "" for c in x.eligible_continents], 10)
    country = normalize_country(x.country)
    continent = normalize_continent(x.continent) or continent_of(country)
    scope = normalize_scope(x.scope, countries, continents)
    if scope == "International" and not continent:
        continent = "Global"

    deadline = parse_deadline(x.deadline)
    official_url = safe_url(x.official_url) or source_url
    application_url = safe_url(x.application_url)
    fee = x.application_fee if (x.application_fee is None or x.application_fee >= 0) else None

    record = {
        "title": title[:300],
        "slug": slugify(title, canonicalize_url(official_url) + (x.deadline or "")),
        "description": (x.description or "")[:8000] or None,
        "short_description": (x.short_description or "")[:400] or None,
        "type": opp_type,
        "subtype": x.subtype,
        "scope": scope,
        "country": country,
        "continent": continent,
        "location": x.location,
        "format": normalize_format(x.format),
        "organizer": x.organizer,
        "organizer_url": safe_url(x.organizer_url),
        "official_url": official_url,
        "application_url": application_url,
        "deadline": deadline.isoformat() if deadline else None,
        "deadline_text": x.deadline_text,
        "start_date": (d.isoformat() if (d := parse_date(x.start_date)) else None),
        "end_date": (d.isoformat() if (d := parse_date(x.end_date)) else None),
        "application_fee": fee,
        "currency": (x.currency or "").upper()[:3] or None,
        "prize": x.prize,
        "prize_amount_usd": x.prize_amount_usd if (x.prize_amount_usd or 0) > 0 else None,
        "funding": x.funding,
        "eligibility": _clean_list(x.eligibility),
        "age_requirement": x.age_requirement,
        "min_age": x.min_age if x.min_age and 5 <= x.min_age <= 100 else None,
        "max_age": x.max_age if x.max_age and 5 <= x.max_age <= 100 else None,
        "education_requirement": x.education_requirement,
        "academic_levels": _clean_list(x.academic_levels, 10),
        "nationality_requirement": x.nationality_requirement,
        "eligible_countries": countries,
        "eligible_continents": continents,
        "experience_requirement": x.experience_requirement,
        "team_requirement": x.team_requirement,
        "min_team_size": x.min_team_size if x.min_team_size and x.min_team_size > 0 else None,
        "max_team_size": x.max_team_size if x.max_team_size and x.max_team_size > 0 else None,
        "project_stage": _clean_list(x.project_stage, 6),
        "skills": _clean_list(x.skills),
        "technologies": _clean_list(x.technologies),
        "industry": _clean_list(x.industry),
        "themes": _clean_list(x.themes),
        "benefits": _clean_list(x.benefits),
        "requirements": _clean_list(x.requirements, 40),
        "application_process": x.application_process,
        "selection_stages": _clean_list(x.selection_stages, 10),
        "judging_criteria": _clean_list(x.judging_criteria, 15),
        "previous_winner_information": x.previous_winner_information,
        "previous_winners_url": safe_url(x.previous_winners_url),
        "competition_edition": x.competition_edition,
        "edition_number": x.edition_number if x.edition_number and x.edition_number > 0 else None,
        "first_edition_year": x.first_edition_year if x.first_edition_year and 1900 < x.first_edition_year <= 2100 else None,
        "published_applicant_count": x.published_applicant_count if (x.published_applicant_count or 0) > 0 else None,
        "published_finalist_count": x.published_finalist_count if (x.published_finalist_count or 0) > 0 else None,
        "published_winner_count": x.published_winner_count if (x.published_winner_count or 0) > 0 else None,
        "source_url": source_url,
        "source_name": source_name,
        "source_type": source_type,
        "source_id": source_id,
        "canonical_url": canonicalize_url(official_url),
        "content_hash": content_hash,
        "ai_confidence": round(x.confidence, 2),
    }
    record["fingerprint"] = fingerprint(record["title"], record["organizer"], record["deadline"])
    return record
