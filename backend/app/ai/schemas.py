"""Typed contracts for every AI response. Raw model output is never trusted: it must parse
into one of these models, then pass business validation, before touching the database."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

OPPORTUNITY_TYPES = [
    "Scholarships", "Fellowships", "Grants", "Hackathons", "Pitch Competitions",
    "Innovation Competitions", "Startup Competitions", "Business Challenges", "Incubators",
    "Accelerators", "Bootcamps", "Training Programs", "Conferences", "Summits", "Awards",
    "Internships", "Volunteering", "Research Opportunities", "Entrepreneurship Programs",
    "Exchange Programs",
]
SCOPES = ["Country", "Continental", "International"]
FORMATS = ["Online", "In-person", "Hybrid"]
CONTINENTS = ["Africa", "Asia", "Europe", "North America", "South America", "Oceania", "Antarctica", "Global"]


class Lenient(BaseModel):
    """Base: ignore unknown keys, coerce null lists to [], strip strings."""

    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    @field_validator("*", mode="before")
    @classmethod
    def _none_lists(cls, v: Any, info):
        field = cls.model_fields.get(info.field_name)
        if v is None and field is not None:
            annotation = str(field.annotation)
            if annotation.startswith("list"):
                return []
            if annotation.startswith("dict"):
                return {}
        if isinstance(v, str) and v.strip().lower() in ("", "null", "none", "n/a", "not specified", "unknown"):
            return None
        return v


class WinnerItem(Lenient):
    year: int | None = None
    edition: str | None = None
    winner_name: str | None = None
    winner_country: str | None = None
    organization: str | None = None
    project_name: str | None = None
    project_description: str | None = None
    industry: list[str] = []
    technologies: list[str] = []
    project_stage: str | None = None
    prize: str | None = None
    winner_url: str | None = None


class ClassificationResult(Lenient):
    is_opportunity: bool
    type: str | None = None
    scope: str | None = None
    is_listing_page: bool = False
    reason: str | None = None
    confidence: float = Field(default=0.0, ge=0, le=1)


class ExtractionResult(Lenient):
    is_opportunity: bool
    rejection_reason: str | None = None
    title: str | None = None
    type: str | None = None
    subtype: str | None = None
    scope: str | None = None
    country: str | None = None
    continent: str | None = None
    location: str | None = None
    format: str | None = None
    organizer: str | None = None
    organizer_url: str | None = None
    official_url: str | None = None
    application_url: str | None = None
    deadline: str | None = None
    deadline_text: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    application_fee: float | None = None
    currency: str | None = None
    prize: str | None = None
    prize_amount_usd: float | None = None
    funding: str | None = None
    short_description: str | None = None
    description: str | None = None
    eligibility: list[str] = []
    age_requirement: str | None = None
    min_age: int | None = None
    max_age: int | None = None
    education_requirement: str | None = None
    academic_levels: list[str] = []
    nationality_requirement: str | None = None
    eligible_countries: list[str] = []
    eligible_continents: list[str] = []
    experience_requirement: str | None = None
    team_requirement: str | None = None
    min_team_size: int | None = None
    max_team_size: int | None = None
    project_stage: list[str] = []
    skills: list[str] = []
    technologies: list[str] = []
    industry: list[str] = []
    themes: list[str] = []
    benefits: list[str] = []
    requirements: list[str] = []
    application_process: str | None = None
    selection_stages: list[str] = []
    judging_criteria: list[str] = []
    has_previous_winners: bool = False
    previous_winners_url: str | None = None
    previous_winner_information: str | None = None
    previous_winners: list[WinnerItem] = []
    competition_edition: str | None = None
    edition_number: int | None = None
    first_edition_year: int | None = None
    published_applicant_count: int | None = None
    published_finalist_count: int | None = None
    published_winner_count: int | None = None
    confidence: float = Field(default=0.0, ge=0, le=1)

    @field_validator("confidence", mode="before")
    @classmethod
    def _clamp(cls, v):
        try:
            return max(0.0, min(1.0, float(v)))
        except (TypeError, ValueError):
            return 0.0


class WinnerExtraction(Lenient):
    winners: list[WinnerItem] = []
    confidence: float = Field(default=0.0, ge=0, le=1)


class DuplicateDecision(Lenient):
    is_duplicate: bool
    reason: str | None = None
    confidence: float = Field(default=0.0, ge=0, le=1)


class SearchIntent(Lenient):
    """Structured filters derived from a natural-language request."""

    keywords: list[str] = []
    types: list[str] = []
    scope: str | None = None
    countries: list[str] = []
    continents: list[str] = []
    format: str | None = None
    free_only: bool = False
    has_prize: bool = False
    has_funding: bool = False
    deadline_within_days: int | None = None
    open_only: bool = True
    industries: list[str] = []
    technologies: list[str] = []
    audience: str | None = None  # e.g. 'students', 'graduates', 'startups'


class AdvisorTurn(Lenient):
    reply: str
    learned_facts: dict[str, str] = {}
    ready_to_search: bool = False
    search: SearchIntent | None = None


class EvidenceItem(Lenient):
    point: str
    evidence: str | None = None


class CompetitionAnalysis(Lenient):
    summary: str
    eligibility_assessment: str | None = None
    key_requirements: list[str] = []
    competition_structure: str | None = None
    judging_criteria: list[str] = []
    documented_similarities: list[EvidenceItem] = []
    ai_interpretation: list[str] = []
    missing_requirements: list[str] = []
    missing_information: list[str] = []
    caveats: list[str] = []


class ApplicationChecklist(Lenient):
    documents: list[str] = []
    steps: list[str] = []
    key_dates: list[str] = []
    project_description_tips: list[str] = []
    open_questions: list[str] = []


class SocialPosts(Lenient):
    linkedin: str
    x: str


TaskName = Literal[
    "opportunity_classification", "opportunity_extraction", "duplicate_analysis", "winner_extraction",
    "competition_analysis", "winner_comparison", "project_matching", "advisor", "search_parse",
    "application_preparation", "social_post_generation", "web_search",
]
