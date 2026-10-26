from datetime import timezone

import pytest
from pydantic import ValidationError

from app.ai.schemas import AdvisorTurn, ExtractionResult
from app.processing.normalize import (
    ValidationFailure, normalize_format, normalize_scope, normalize_type, parse_deadline, to_opportunity_record,
)


def _x(**kw) -> ExtractionResult:
    base = {"is_opportunity": True, "title": "Global AI Hackathon 2027", "type": "Hackathons",
            "official_url": "https://example.com/hack", "confidence": 0.9}
    base.update(kw)
    return ExtractionResult.model_validate(base)


def _record(x: ExtractionResult) -> dict:
    return to_opportunity_record(x, source_url="https://example.com/hack", source_name="Example",
                                 source_type="test", source_id=None, content_hash="abc")


def test_schema_coerces_nulls_and_placeholder_strings():
    x = ExtractionResult.model_validate({"is_opportunity": True, "eligibility": None, "prize": "N/A",
                                         "organizer": "  Not specified ", "confidence": "0.7"})
    assert x.eligibility == [] and x.prize is None and x.organizer is None and x.confidence == 0.7


def test_schema_clamps_confidence():
    assert ExtractionResult.model_validate({"is_opportunity": True, "confidence": 3}).confidence == 1.0


def test_schema_rejects_missing_required_fields():
    with pytest.raises(ValidationError):
        ExtractionResult.model_validate({"title": "x"})
    with pytest.raises(ValidationError):
        AdvisorTurn.model_validate({"ready_to_search": True})


def test_schema_ignores_unknown_keys():
    x = ExtractionResult.model_validate({"is_opportunity": False, "surprise": 1})
    assert not hasattr(x, "surprise")


@pytest.mark.parametrize("raw,expected", [
    ("hackathon", "Hackathons"), ("Startup Competition", "Startup Competitions"), ("scholarships", "Scholarships"),
    ("Exchange Programme", "Exchange Programs"), ("accelerator program", "Accelerators"), ("space race", None),
])
def test_normalize_type(raw, expected):
    assert normalize_type(raw) == expected


def test_scope_inference():
    assert normalize_scope(None, ["Nigeria"], []) == "Country"
    assert normalize_scope(None, [], ["Africa"]) == "Continental"
    assert normalize_scope("worldwide", [], []) == "International"
    assert normalize_scope(None, [], []) is None


def test_format_normalization():
    assert normalize_format("Virtual") == "Online" and normalize_format("on-site") == "In-person"


def test_deadline_parsing_date_only_is_end_of_day_utc():
    dl = parse_deadline("2027-03-01")
    assert dl.tzinfo == timezone.utc and (dl.hour, dl.minute) == (23, 59)


def test_deadline_parsing_rejects_garbage():
    assert parse_deadline("rolling basis") is None
    assert parse_deadline("1850-01-01") is None


def test_record_never_invents_values():
    rec = _record(_x())
    assert rec["prize"] is None and rec["application_fee"] is None and rec["published_applicant_count"] is None
    assert rec["deadline"] is None and rec["fingerprint"] and rec["slug"].startswith("global-ai-hackathon-2027")


def test_record_rejects_non_opportunities_and_bad_types():
    with pytest.raises(ValidationFailure):
        _record(_x(is_opportunity=False, rejection_reason="listing page"))
    with pytest.raises(ValidationFailure):
        _record(_x(type="Space Race"))
    with pytest.raises(ValidationFailure):
        _record(_x(title=""))


def test_record_sanitizes_urls_counts_and_geography():
    rec = _record(_x(application_url="javascript:alert(1)", published_applicant_count=-5,
                     eligible_countries=["nigerian", "USA"], country="UK", scope=None))
    assert rec["application_url"] is None
    assert rec["published_applicant_count"] is None
    assert rec["eligible_countries"] == ["Nigeria", "United States"]
    assert rec["country"] == "United Kingdom" and rec["continent"] == "Europe"


def test_international_scope_defaults_continent_global():
    rec = _record(_x(scope="International"))
    assert rec["continent"] == "Global"
