from datetime import date, datetime, timezone

from app.processing.competitiveness import assess
from app.processing.verification import verify_record

NOW = datetime(2027, 1, 10, tzinfo=timezone.utc)


def rec(**kw):
    base = {"title": "X Fellowship", "type": "Fellowships", "official_url": "https://x.org/f",
            "application_url": "https://x.org/f/apply", "source_url": "https://x.org/f", "organizer": "X",
            "deadline": "2027-03-01T23:59:59+00:00", "short_description": "A fellowship."}
    base.update(kw)
    return base


def test_complete_record_verifies():
    r = verify_record(rec(), now=NOW)
    assert r.status == "verified" and r.verification_status == "passed"


def test_expired_deadline_marks_expired():
    assert verify_record(rec(deadline="2026-12-01T00:00:00+00:00"), now=NOW).status == "expired"


def test_missing_required_field_rejects():
    assert verify_record(rec(official_url=None), now=NOW).status == "rejected"


def test_ambiguous_duplicate_needs_review():
    assert verify_record(rec(), duplicate_kind="ambiguous", now=NOW).status == "needs_review"


def test_sparse_record_needs_review():
    r = verify_record(rec(organizer=None, deadline=None, application_url=None), now=NOW)
    assert r.status == "needs_review"


def test_invalid_deadline_format_flagged():
    r = verify_record(rec(deadline="next spring"), now=NOW)
    assert any("deadline format" in n for n in r.notes)


def test_competitiveness_unknown_without_evidence():
    c = assess({"scope": "International"}, today=date(2027, 1, 1))
    assert c.level == "Unknown" and c.score is None and c.confidence is None


def test_competitiveness_from_published_selectivity():
    c = assess({"scope": "International", "published_applicant_count": 10000, "published_winner_count": 20},
               today=date(2027, 1, 1))
    assert c.level == "Very High" and c.score >= 80
    assert any("10,000" in r for r in c.reasons)


def test_competitiveness_moderate_case():
    c = assess({"scope": "Country", "published_applicant_count": 300, "published_finalist_count": 60,
                "edition_number": 6}, today=date(2027, 1, 1))
    assert c.level in ("Low", "Moderate") and 0 < c.confidence <= 0.9
