"""Extended structured search specification for Phase 2.

SearchSpec supersedes SearchIntent for new code. SearchIntent is preserved for
backward compatibility with the existing NL parser and query engine.

A SearchSpec carries:
- All SearchIntent fields (extended)
- Explicit age / academic requirements
- Nationality vs residency distinction
- Startup stage, prize ranges, fee ceiling
- Funding / travel / accommodation coverage
- Domain targeting and exclusions
- Execution context (workspace, mode, budget)
"""

from datetime import date
from typing import Literal

from pydantic import Field, field_validator, model_validator

from app.ai.schemas import Lenient, OPPORTUNITY_TYPES

SPEC_VERSION = 1

OpportunityCategory = Literal[
    "Scholarships", "Fellowships", "Grants", "Hackathons",
    "Pitch Competitions", "Innovation Competitions", "Startup Competitions",
    "Business Challenges", "Incubators", "Accelerators", "Bootcamps",
    "Training Programs", "Conferences", "Summits", "Awards", "Internships",
    "Volunteering", "Research Opportunities", "Entrepreneurship Programs",
    "Exchange Programs",
]

ACADEMIC_LEVELS = [
    "High school", "Undergraduate", "Graduate", "Postgraduate", "PhD",
    "Early career", "Professional",
]
STARTUP_STAGES = ["Idea", "Prototype", "MVP", "Early traction", "Growth", "Scale"]


class SearchSpec(Lenient):
    """
    Versioned, strongly typed search specification.
    Hard constraints (free_only, fully_funded, etc.) must NOT be silently dropped.
    """

    spec_version: int = SPEC_VERSION

    # --- What to find --------------------------------------------------------
    categories: list[str] = Field(default_factory=list,
        description="Opportunity types from the platform taxonomy. Empty = all.")
    keywords: list[str] = Field(default_factory=list, max_length=20)
    excluded_keywords: list[str] = Field(default_factory=list, max_length=20)

    # --- Geographic scope ----------------------------------------------------
    scope: Literal["Country", "Continental", "International"] | None = None
    countries: list[str] = Field(default_factory=list,
        description="Countries where the opportunity is held or targeting.")
    continents: list[str] = Field(default_factory=list)
    nationality: list[str] = Field(default_factory=list,
        description="Required citizenship or passport. Distinct from residency.")
    residency: list[str] = Field(default_factory=list,
        description="Required country of residence.")

    # --- Eligibility requirements --------------------------------------------
    min_age: int | None = Field(default=None, ge=0, le=120)
    max_age: int | None = Field(default=None, ge=0, le=120)
    academic_levels: list[str] = Field(default_factory=list,
        description="e.g. Undergraduate, Postgraduate, PhD")
    startup_stage: list[str] = Field(default_factory=list,
        description="e.g. Idea, Prototype, MVP")
    individual_eligible: bool | None = None
    team_eligible: bool | None = None

    # --- Financial requirements ----------------------------------------------
    free_only: bool = False
    max_fee_usd: float | None = Field(default=None, ge=0,
        description="Maximum acceptable application fee in USD. 0 = free only.")
    has_prize: bool = False
    min_prize_usd: float | None = Field(default=None, ge=0)
    has_funding: bool = False
    fully_funded: bool = False
    travel_covered: bool = False
    accommodation_covered: bool = False

    # --- Format --------------------------------------------------------------
    format: Literal["Online", "In-person", "Hybrid"] | None = None

    # --- Industries and topics -----------------------------------------------
    industries: list[str] = Field(default_factory=list)
    technologies: list[str] = Field(default_factory=list)

    # --- Deadline filters ----------------------------------------------------
    open_only: bool = True
    deadline_within_days: int | None = Field(default=None, ge=1)
    deadline_after: str | None = Field(default=None,
        description="ISO date string. Only include opportunities with deadline after this date.")
    application_status: Literal["open", "closed", "any"] = "open"

    # --- Domain targeting ----------------------------------------------------
    target_domains: list[str] = Field(default_factory=list,
        description="Crawl / search only these domains for live discovery.")
    excluded_domains: list[str] = Field(default_factory=list)

    # --- Custom instructions -------------------------------------------------
    custom_instructions: str | None = Field(default=None, max_length=2000,
        description="Free-text constraints not covered by structured fields.")

    # --- Execution context ---------------------------------------------------
    workspace_id: str | None = None
    mode: Literal["db", "live", "both"] = "db"
    max_results: int = Field(default=60, ge=1, le=200)

    @field_validator("categories", mode="before")
    @classmethod
    def _validate_categories(cls, v):
        if not isinstance(v, list):
            return []
        valid = set(OPPORTUNITY_TYPES)
        return [c for c in v if c in valid]

    @field_validator("academic_levels", mode="before")
    @classmethod
    def _validate_academic(cls, v):
        if not isinstance(v, list):
            return []
        valid = set(ACADEMIC_LEVELS)
        return [a for a in v if a in valid]

    @field_validator("startup_stage", mode="before")
    @classmethod
    def _validate_stage(cls, v):
        if not isinstance(v, list):
            return []
        valid = set(STARTUP_STAGES)
        return [s for s in v if s in valid]

    @model_validator(mode="after")
    def _consistency(self) -> "SearchSpec":
        # fully_funded implies has_funding
        if self.fully_funded:
            self.has_funding = True
        # free_only and max_fee_usd=0 are equivalent; normalise
        if self.max_fee_usd == 0:
            self.free_only = True
        if self.free_only:
            self.max_fee_usd = 0.0
        return self

    def to_search_intent(self):
        """Downgrade to SearchIntent for backward compatibility with the existing query engine."""
        from app.ai.schemas import SearchIntent
        return SearchIntent(
            keywords=self.keywords,
            types=self.categories,
            scope=self.scope,
            countries=self.countries + self.nationality + self.residency,
            continents=self.continents,
            format=self.format,
            free_only=self.free_only,
            has_prize=self.has_prize,
            has_funding=self.has_funding,
            deadline_within_days=self.deadline_within_days,
            open_only=self.open_only,
            industries=self.industries,
            technologies=self.technologies,
        )

    def describe(self) -> str:
        """Human-readable summary of the search constraints for UI display."""
        parts: list[str] = []
        if self.categories:
            parts.append(", ".join(self.categories[:3]) + ("…" if len(self.categories) > 3 else ""))
        if self.keywords:
            parts.append(f'keywords: {", ".join(self.keywords[:4])}')
        if self.nationality:
            parts.append(f'open to {", ".join(self.nationality)}')
        elif self.countries:
            parts.append(f'in/for {", ".join(self.countries[:2])}')
        if self.academic_levels:
            parts.append(f'{", ".join(self.academic_levels)}')
        if self.fully_funded:
            parts.append("fully funded")
        elif self.has_funding:
            parts.append("with funding")
        if self.free_only:
            parts.append("no application fee")
        elif self.max_fee_usd is not None:
            parts.append(f"fee ≤ ${self.max_fee_usd:.0f}")
        if self.travel_covered:
            parts.append("travel covered")
        if self.accommodation_covered:
            parts.append("accommodation covered")
        if self.deadline_within_days:
            parts.append(f"deadline within {self.deadline_within_days} days")
        if self.deadline_after:
            parts.append(f"deadline after {self.deadline_after}")
        if self.format:
            parts.append(self.format.lower())
        if self.target_domains:
            parts.append(f"on {', '.join(self.target_domains[:2])}")
        if self.custom_instructions:
            parts.append(f'"{self.custom_instructions[:60]}"')
        return " · ".join(parts) if parts else "all opportunities"

    def validate_hard_filters(self) -> list[str]:
        """Return validation errors for logically impossible filter combinations."""
        errors: list[str] = []
        if self.min_age is not None and self.max_age is not None and self.min_age > self.max_age:
            errors.append(f"min_age ({self.min_age}) cannot exceed max_age ({self.max_age})")
        if self.deadline_within_days and self.deadline_after:
            try:
                after = date.fromisoformat(self.deadline_after)
                cutoff = date.today()
                if after > cutoff:
                    errors.append("deadline_within_days and deadline_after may conflict")
            except ValueError:
                errors.append(f"deadline_after is not a valid ISO date: {self.deadline_after}")
        if self.min_prize_usd and not self.has_prize:
            self.has_prize = True  # implicit
        return errors
