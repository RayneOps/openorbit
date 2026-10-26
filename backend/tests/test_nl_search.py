from datetime import date

from app.crawlers.discovery import generate_query_variants
from app.search.nl_query import parse

TODAY = date(2027, 1, 10)


def test_international_cybersecurity_competitions_for_students():
    intent, _ = parse("Find international cybersecurity competitions for students.", TODAY)
    assert intent.scope == "International"
    assert "Hackathons" in intent.types
    assert "cybersecurity" in intent.keywords
    assert intent.audience == "students"


def test_african_startup_competitions_with_cash_prizes():
    intent, confident = parse("Find African startup competitions with cash prizes.", TODAY)
    assert intent.types == ["Startup Competitions"]
    assert intent.continents == ["Africa"]
    assert intent.has_prize and confident


def test_free_innovation_challenges_open_to_nigerians():
    intent, _ = parse("Find free innovation challenges currently open to Nigerians.", TODAY)
    assert "Innovation Competitions" in intent.types
    assert intent.countries == ["Nigeria"] and intent.free_only and intent.open_only


def test_fellowships_closing_this_month():
    intent, _ = parse("Find fellowships with applications closing this month.", TODAY)
    assert intent.types == ["Fellowships"] and intent.deadline_within_days == 21


def test_project_phrasing_is_not_confident():
    intent, confident = parse("Find opportunities for my AI fraud detection project.", TODAY)
    assert not confident
    assert "fraud" in intent.keywords


def test_query_variants_are_diverse_and_deterministic():
    a = generate_query_variants(10, seed=1)
    assert a == generate_query_variants(10, seed=1)
    assert len(set(a)) == 10
