"""Tests for monitor runner helpers."""

from datetime import datetime, timedelta, timezone

from app.agents.monitor_runner import _calc_next_run, _format_match_summary


def test_calc_next_run_daily():
    before = datetime.now(timezone.utc)
    result = _calc_next_run("daily")
    after = datetime.now(timezone.utc)
    dt = datetime.fromisoformat(result)
    assert timedelta(hours=23, minutes=59) < (dt - before) < timedelta(hours=24, minutes=1)


def test_calc_next_run_weekly():
    before = datetime.now(timezone.utc)
    result = _calc_next_run("weekly")
    dt = datetime.fromisoformat(result)
    assert timedelta(hours=167, minutes=59) < (dt - before) < timedelta(hours=168, minutes=1)


def test_calc_next_run_unknown_defaults_daily():
    result = _calc_next_run("custom")
    dt = datetime.fromisoformat(result)
    # custom with no cron uses daily fallback
    assert (dt - datetime.now(timezone.utc)) > timedelta(hours=20)


def test_format_match_summary_empty():
    assert _format_match_summary([]) == ""


def test_format_match_summary_with_items():
    matches = [
        {"title": "Gates Scholarship", "deadline": "2027-01-31T00:00:00"},
        {"title": "YALI Fellowship"},
    ]
    summary = _format_match_summary(matches)
    assert "Gates Scholarship" in summary
    assert "2027-01-31" in summary
    assert "YALI Fellowship" in summary


def test_format_match_summary_caller_truncates():
    # _format_match_summary shows whatever it receives; caller is responsible for limiting
    matches = [{"title": f"Opportunity {i}"} for i in range(10)][:5]
    summary = _format_match_summary(matches)
    assert "Opportunity 4" in summary
    assert "Opportunity 5" not in summary
