"""Deterministic matching engine: User Profile (+ optional Project) × Opportunity → MatchResult.

The score expresses *alignment*, not the probability of winning or being selected. Hard eligibility
rules (age, nationality, academic level, CGPA, deadline) are evaluated in code, never by the AI.
"""

import re
from dataclasses import asdict, dataclass, field
from datetime import date, datetime, timezone

from app.processing.geo import continent_of, normalize_country

# ---------------------------------------------------------------------------
# Vocabulary
# ---------------------------------------------------------------------------
_SYNONYMS: dict[str, set[str]] = {
    "ai": {"artificial intelligence", "machine learning", "ml", "deep learning", "llm", "generative ai", "nlp",
           "computer vision", "data science"},
    "cybersecurity": {"cyber", "infosec", "cyber security", "information security", "soc", "threat detection",
                      "fraud detection", "network security"},
    "fintech": {"financial technology", "payments", "banking", "finance", "fraud detection", "insurtech", "defi"},
    "healthtech": {"health", "healthcare", "medtech", "digital health", "biotech"},
    "climate": {"climate tech", "cleantech", "sustainability", "renewable energy", "energy", "environment"},
    "agritech": {"agriculture", "agtech", "food security", "farming"},
    "edtech": {"education", "e-learning"},
    "robotics": {"robot", "automation", "mechatronics", "drones"},
    "iot": {"internet of things", "embedded systems", "hardware", "sensors"},
    "web": {"web development", "frontend", "backend", "full stack", "javascript", "typescript", "react", "next.js"},
    "software": {"software engineering", "programming", "software development", "computer science"},
    "blockchain": {"web3", "crypto", "cryptocurrency", "defi"},
    "engineering": {"electrical engineering", "mechanical engineering", "civil engineering", "stem"},
    "entrepreneurship": {"startup", "startups", "business", "venture", "founder"},
    "social impact": {"impact", "sdgs", "development", "nonprofit"},
}
_CANON: dict[str, str] = {}
for key, words in _SYNONYMS.items():
    _CANON[key] = key
    for w in words:
        _CANON.setdefault(w, key)

STAGES = ["Idea", "Prototype", "MVP", "Early traction", "Growth", "Scale"]

_ACADEMIC = {
    "high school": "High school", "secondary": "High school",
    "undergraduate": "Undergraduate", "bachelor": "Undergraduate", "student": "Undergraduate",
    "graduate": "Graduate", "postgraduate": "Postgraduate", "masters": "Postgraduate", "master": "Postgraduate",
    "msc": "Postgraduate", "mba": "Postgraduate", "phd": "PhD", "doctoral": "PhD",
    "early career": "Early career", "professional": "Professional",
}
# Levels that satisfy a requirement (e.g. a Postgraduate student also counts as a Graduate).
_LEVEL_SATISFIES = {
    "High school": {"High school"},
    "Undergraduate": {"Undergraduate"},
    "Graduate": {"Graduate", "Early career"},
    "Postgraduate": {"Postgraduate", "Graduate"},
    "PhD": {"PhD", "Postgraduate", "Graduate"},
    "Early career": {"Early career", "Graduate", "Professional"},
    "Professional": {"Professional", "Early career"},
}

STUDENT_TYPES = {"Scholarships", "Fellowships", "Internships", "Exchange Programs", "Research Opportunities",
                 "Training Programs", "Bootcamps", "Conferences", "Summits", "Volunteering"}
PROJECT_TYPES = {"Hackathons", "Pitch Competitions", "Innovation Competitions", "Startup Competitions",
                 "Business Challenges", "Incubators", "Accelerators", "Grants", "Awards", "Entrepreneurship Programs"}


def canonical_terms(values) -> set[str]:
    terms: set[str] = set()
    for v in values or []:
        if not v:
            continue
        low = str(v).lower().strip()
        terms.add(_CANON.get(low, low))
        for phrase, canon in _CANON.items():
            if len(phrase) > 2 and re.search(rf"\b{re.escape(phrase)}\b", low):
                terms.add(canon)
    return terms


def normalize_level(value: str | None) -> str | None:
    if not value:
        return None
    low = value.lower()
    for key, level in _ACADEMIC.items():
        if key in low:
            return level
    return None


def age_on(dob: str | date | None, on: date) -> int | None:
    if not dob:
        return None
    if isinstance(dob, str):
        try:
            dob = date.fromisoformat(dob[:10])
        except ValueError:
            return None
    return on.year - dob.year - ((on.month, on.day) < (dob.month, dob.day))


_CGPA_RE = re.compile(r"(?:cgpa|gpa)[^0-9]{0,25}(\d(?:\.\d{1,2})?)\s*(?:/|out of|on a)?\s*(\d(?:\.\d)?)?", re.I)


def required_cgpa(opp: dict) -> tuple[float, float | None] | None:
    text = " ".join((opp.get("eligibility") or []) + [opp.get("education_requirement") or ""] + (opp.get("requirements") or []))
    m = _CGPA_RE.search(text)
    if not m:
        return None
    return float(m.group(1)), float(m.group(2)) if m.group(2) else None


# ---------------------------------------------------------------------------
# Result
# ---------------------------------------------------------------------------
@dataclass
class MatchResult:
    match_score: int
    eligibility: str  # eligible | likely_eligible | unknown | not_eligible
    reasons: list[str] = field(default_factory=list)
    missing_information: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


# ---------------------------------------------------------------------------
# Engine
# ---------------------------------------------------------------------------
def match(profile: dict | None, opp: dict, project: dict | None = None, today: date | None = None) -> MatchResult:
    profile = profile or {}
    today = today or datetime.now(timezone.utc).date()
    reasons: list[str] = []
    missing: list[str] = []
    warnings: list[str] = []
    blockers: list[str] = []
    passed = 0
    unknown = 0

    # --- Deadline -----------------------------------------------------------
    deadline_score = 5.0
    deadline = opp.get("deadline")
    if deadline:
        dl = datetime.fromisoformat(str(deadline).replace("Z", "+00:00")).date()
        days = (dl - today).days
        if days < 0:
            blockers.append("Deadline has passed")
            deadline_score = 0
        elif days <= 2:
            warnings.append(f"Closes in {days} day{'s' if days != 1 else ''}")
            deadline_score = 2
        elif days <= 7:
            warnings.append(f"Closes in {days} days")
            deadline_score = 6
        else:
            deadline_score = 10

    # --- Age ------------------------------------------------------------------
    min_age, max_age = opp.get("min_age"), opp.get("max_age")
    if min_age or max_age:
        at = date.fromisoformat(str(deadline)[:10]) if deadline else today
        age = age_on(profile.get("date_of_birth"), at)
        if age is None:
            missing.append("Date of birth (age limits apply)")
            unknown += 1
        elif (min_age and age < min_age) or (max_age and age > max_age):
            blockers.append(f"Age {age} is outside the {min_age or ''}–{max_age or ''} range")
        else:
            reasons.append("Age requirement met")
            passed += 1

    # --- Nationality / geography -------------------------------------------
    user_countries = {c for c in (normalize_country(profile.get("nationality")), normalize_country(profile.get("country"))) if c}
    if project and project.get("country"):
        user_countries.add(normalize_country(project["country"]))
    user_continents = {continent_of(c) for c in user_countries if continent_of(c)}
    elig_countries = {normalize_country(c) for c in opp.get("eligible_countries") or []}
    elig_continents = set(opp.get("eligible_continents") or [])
    if opp.get("scope") == "Country" and opp.get("country") and not elig_countries:
        elig_countries = {normalize_country(opp["country"])}
    if opp.get("scope") == "Continental" and opp.get("continent") and not elig_continents:
        elig_continents = {opp["continent"]}

    if elig_countries or (elig_continents - {"Global"}):
        if not user_countries:
            missing.append("Nationality/country (eligibility is geographically restricted)")
            unknown += 1
        elif user_countries & elig_countries:
            reasons.append(f"{', '.join(sorted(user_countries & elig_countries))} applicants accepted")
            passed += 1
        elif user_continents & elig_continents:
            reasons.append(f"Open to applicants from {', '.join(sorted(user_continents & elig_continents))}")
            passed += 1
        else:
            blockers.append("Your country is not listed as eligible")
    elif opp.get("scope") == "International":
        reasons.append("Open internationally")

    # --- Academic level -------------------------------------------------------
    levels_required = {normalize_level(l) or l for l in opp.get("academic_levels") or []}
    if levels_required:
        user_level = normalize_level(profile.get("academic_level"))
        if not user_level:
            missing.append("Academic level")
            unknown += 1
        elif _LEVEL_SATISFIES.get(user_level, {user_level}) & levels_required:
            reasons.append(f"{user_level} applicants eligible")
            passed += 1
        else:
            blockers.append(f"Requires {', '.join(sorted(levels_required))}")

    # --- CGPA ----------------------------------------------------------------
    cg = required_cgpa(opp)
    if cg:
        req, req_scale = cg
        user_cgpa, user_scale = profile.get("cgpa"), profile.get("cgpa_scale") or 5.0
        if user_cgpa is None:
            missing.append("CGPA (minimum grade stated)")
            unknown += 1
        else:
            req_scale = req_scale or (4.0 if req <= 4.0 else 5.0)
            if float(user_cgpa) / float(user_scale) >= req / req_scale:
                reasons.append("Meets the stated minimum CGPA")
                passed += 1
            else:
                blockers.append(f"Below the stated minimum CGPA ({req}/{req_scale:g})")

    # --- Topical relevance ----------------------------------------------------
    opp_terms = canonical_terms(
        (opp.get("technologies") or []) + (opp.get("industry") or []) + (opp.get("themes") or [])
        + (opp.get("skills") or []) + [opp.get("title") or "", opp.get("short_description") or ""]
    )
    profile_terms = canonical_terms(
        (profile.get("skills") or []) + (profile.get("programming_languages") or [])
        + [profile.get("field_of_study") or "", profile.get("interests") or ""]
    )
    overlap = opp_terms & profile_terms
    relevance_score = min(25.0, 8.0 * len(overlap)) if opp_terms else 10.0
    if overlap:
        reasons.append("Relevant to your " + ", ".join(sorted(overlap)[:3]) + " background")
    if not profile_terms:
        missing.append("Skills or interests (improves relevance)")

    # --- Project fit ------------------------------------------------------------
    opp_type = opp.get("type")
    project_score = 0.0
    if project:
        p_terms = canonical_terms((project.get("industry") or []) + (project.get("technologies") or [])
                                  + [project.get("description") or "", project.get("problem") or ""])
        p_overlap = opp_terms & p_terms
        project_score += min(12.0, 6.0 * len(p_overlap))
        if p_overlap:
            reasons.append(f"{project.get('name', 'Project')} fits the {', '.join(sorted(p_overlap)[:3])} focus")
        stages = opp.get("project_stage") or []
        if stages and project.get("stage"):
            if project["stage"] in stages:
                project_score += 8
                reasons.append(f"Project stage ({project['stage']}) matches")
            else:
                warnings.append(f"Targets {', '.join(stages)} stage; project is at {project['stage']}")
        elif not stages:
            project_score += 4
        min_team = opp.get("min_team_size")
        if min_team and project.get("team_size") and project["team_size"] < min_team:
            warnings.append(f"Requires a team of at least {min_team}")
        max_team = opp.get("max_team_size")
        if max_team and project.get("team_size") and project["team_size"] > max_team:
            warnings.append(f"Team size limit is {max_team}")
        if opp_type in STUDENT_TYPES and opp_type not in PROJECT_TYPES:
            project_score *= 0.6
    else:
        project_score = 12.0 if opp_type in STUDENT_TYPES else 8.0

    # --- Type fit ----------------------------------------------------------------
    is_student = normalize_level(profile.get("academic_level")) in ("Undergraduate", "Postgraduate", "PhD", "High school")
    type_score = 5.0
    if project and opp_type in PROJECT_TYPES:
        type_score = 10
    elif is_student and opp_type in STUDENT_TYPES:
        type_score = 10

    # --- Cost ------------------------------------------------------------------
    fee = opp.get("application_fee")
    cost_score = 5 if fee == 0 else 3 if fee is None else 1
    if fee == 0:
        reasons.append("Free to apply")
    elif fee:
        warnings.append(f"Application fee: {fee} {opp.get('currency') or ''}".strip())

    # --- Eligibility verdict -------------------------------------------------------
    if blockers:
        eligibility = "not_eligible"
        eligibility_score = 0.0
    elif unknown and not passed:
        eligibility = "unknown"
        eligibility_score = 15.0
    elif unknown:
        eligibility = "likely_eligible"
        eligibility_score = 22.0
    elif passed:
        eligibility = "eligible"
        eligibility_score = 30.0
    else:
        eligibility = "likely_eligible"   # no stated restrictions we could check
        eligibility_score = 24.0

    total = eligibility_score + relevance_score + min(20.0, project_score) + type_score + deadline_score + cost_score
    if blockers:
        total = min(total, 25)
        warnings = blockers + warnings
    return MatchResult(int(round(max(0, min(100, total)))), eligibility, reasons, missing, warnings)


def rank(profile: dict | None, opportunities: list[dict], project: dict | None = None, limit: int = 20,
         include_ineligible: bool = False) -> list[tuple[dict, MatchResult]]:
    scored = [(o, match(profile, o, project)) for o in opportunities]
    if not include_ineligible:
        scored = [s for s in scored if s[1].eligibility != "not_eligible"]
    scored.sort(key=lambda s: s[1].match_score, reverse=True)
    return scored[:limit]
