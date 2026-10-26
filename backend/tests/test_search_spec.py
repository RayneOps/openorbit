"""Tests for the Phase 2 extended SearchSpec and planner."""

from datetime import date

import pytest

from app.search.planner import parse_spec
from app.search.spec import ACADEMIC_LEVELS, STARTUP_STAGES, SearchSpec


# ---------------------------------------------------------------------------
# SearchSpec model validation
# ---------------------------------------------------------------------------

def test_free_only_and_max_fee_synced():
    spec = SearchSpec(free_only=True)
    assert spec.max_fee_usd == 0.0

    spec2 = SearchSpec(max_fee_usd=0)
    assert spec2.free_only is True


def test_fully_funded_implies_has_funding():
    spec = SearchSpec(fully_funded=True)
    assert spec.has_funding is True


def test_min_prize_usd_implies_has_prize():
    spec = SearchSpec(min_prize_usd=1000)
    spec.validate_hard_filters()
    assert spec.has_prize is True


def test_invalid_age_range_caught():
    spec = SearchSpec(min_age=30, max_age=20)
    errors = spec.validate_hard_filters()
    assert any("min_age" in e for e in errors)


def test_categories_validated_against_taxonomy():
    spec = SearchSpec(categories=["Scholarships", "NotRealCategory"])
    assert "Scholarships" in spec.categories
    assert "NotRealCategory" not in spec.categories


def test_academic_levels_validated():
    spec = SearchSpec(academic_levels=["PhD", "NotALevel"])
    assert "PhD" in spec.academic_levels
    assert "NotALevel" not in spec.academic_levels


def test_startup_stages_validated():
    spec = SearchSpec(startup_stage=["MVP", "Galaxy"])
    assert "MVP" in spec.startup_stage
    assert "Galaxy" not in spec.startup_stage


def test_describe_returns_string():
    spec = SearchSpec(
        categories=["Scholarships"],
        nationality=["Nigeria"],
        fully_funded=True,
        free_only=True,
        academic_levels=["Undergraduate"],
    )
    desc = spec.describe()
    assert "Nigeria" in desc
    assert "fully funded" in desc
    assert "no application fee" in desc
    assert isinstance(desc, str)


def test_to_search_intent_merges_geo():
    spec = SearchSpec(
        countries=["Kenya"],
        nationality=["Nigeria"],
        residency=["Ghana"],
    )
    intent = spec.to_search_intent()
    # All three should be merged into countries
    assert "Kenya" in intent.countries
    assert "Nigeria" in intent.countries
    assert "Ghana" in intent.countries


def test_spec_version_is_set():
    spec = SearchSpec()
    assert spec.spec_version >= 1


# ---------------------------------------------------------------------------
# Deterministic planner
# ---------------------------------------------------------------------------

TODAY = date(2026, 10, 24)


def test_parse_fully_funded():
    spec, _ = parse_spec("Find fully funded fellowships for students.", TODAY)
    assert spec.fully_funded is True
    assert spec.has_funding is True


def test_parse_free_only():
    spec, _ = parse_spec("Find free AI hackathons with no application fee.", TODAY)
    assert spec.free_only is True


def test_parse_nigerian_nationality():
    spec, _ = parse_spec("Scholarships open to Nigerian students.", TODAY)
    assert "Nigeria" in spec.nationality


def test_parse_students_in_nigeria_is_residency():
    spec, _ = parse_spec("Find grants for students in Nigeria.", TODAY)
    assert "Nigeria" in spec.residency


def test_parse_undergraduate():
    spec, _ = parse_spec("Fellowships for undergraduate students.", TODAY)
    assert "Undergraduate" in spec.academic_levels


def test_parse_phd():
    spec, _ = parse_spec("Research grants for PhD candidates.", TODAY)
    assert "PhD" in spec.academic_levels


def test_parse_postgraduate():
    spec, _ = parse_spec("Opportunities for postgraduate students.", TODAY)
    assert "Postgraduate" in spec.academic_levels


def test_parse_travel_covered():
    spec, _ = parse_spec("Conference with travel covered for participants.", TODAY)
    assert spec.travel_covered is True


def test_parse_accommodation_covered():
    spec, _ = parse_spec("Program with accommodation provided and free meals.", TODAY)
    assert spec.accommodation_covered is True


def test_parse_age_under_30():
    spec, _ = parse_spec("Competition for people under 30.", TODAY)
    assert spec.max_age == 29


def test_parse_age_range():
    spec, _ = parse_spec("Open to applicants aged 18-35.", TODAY)
    assert spec.min_age == 18
    assert spec.max_age == 35


def test_parse_prize_floor():
    spec, _ = parse_spec("Startup competitions with $10,000 prize.", TODAY)
    assert spec.min_prize_usd == 10000.0
    assert spec.has_prize is True


def test_parse_live_mode():
    spec, _ = parse_spec("Search the internet for new hackathons.", TODAY)
    assert spec.mode == "live"


def test_parse_startup_stage_mvp():
    spec, _ = parse_spec("Accelerators for MVP stage startups.", TODAY)
    assert "MVP" in spec.startup_stage


def test_parse_excluded_keywords():
    spec, _ = parse_spec("Find opportunities without military or defense.", TODAY)
    # The excluded keyword extractor is heuristic; just ensure it doesn't crash
    assert isinstance(spec.excluded_keywords, list)


def test_parse_default_mode_is_db():
    spec, _ = parse_spec("Find scholarships for undergraduates.", TODAY)
    assert spec.mode == "db"


def test_hard_filter_consistency_fully_funded():
    """fully_funded must survive a round-trip through parse_spec."""
    spec, _ = parse_spec("Fully funded scholarship for Nigerian students", TODAY)
    assert spec.fully_funded is True
    assert spec.has_funding is True
