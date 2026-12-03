"""Phase 0 unit tests: rate-limit identity, secret redaction, config validation, filter building."""

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.agents.orchestrator import _host_matches
from app.config import Settings
from app.logging_utils import redact
from app.search.executor import SpecFilterError, build_filters
from app.search.spec import SearchSpec
from app.security import rate_limit


def _request(ip: str, auth: str | None = None) -> Request:
    headers = [(b"authorization", auth.encode())] if auth else []
    return Request({"type": "http", "headers": headers, "client": (ip, 1234), "method": "GET", "path": "/"})


async def test_rate_limit_ignores_arbitrary_authorization_headers(monkeypatch):
    rate_limit.reset()
    monkeypatch.setattr(rate_limit, "get_settings", lambda: Settings(_env_file=None, rate_limit_per_minute=3))
    for i in range(3):
        await rate_limit.rate_limit(_request("203.0.113.9", f"Bearer random-{i}"))
    with pytest.raises(HTTPException) as exc:
        await rate_limit.rate_limit(_request("203.0.113.9", "Bearer yet-another"))
    assert exc.value.status_code == 429
    await rate_limit.rate_limit(_request("203.0.113.10"))  # different client unaffected


async def test_ai_rate_limit_keys_on_verified_user(monkeypatch):
    from app.auth import CurrentUser

    rate_limit.reset()
    monkeypatch.setattr(rate_limit, "get_settings", lambda: Settings(_env_file=None, ai_rate_limit_per_minute=2))
    u = CurrentUser(id="u1", email=None, role="member")
    await rate_limit.ai_rate_limit(u)
    await rate_limit.ai_rate_limit(u)
    with pytest.raises(HTTPException):
        await rate_limit.ai_rate_limit(u)


@pytest.mark.parametrize("secret", [
    "https://api.telegram.org/bot123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsawabcdefgh/sendMessage",
    "token 123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsawabcdefgh",
    "nvapi-abcdefghijklmnopqrstuvwxyz0123456789",
    "sb_secret_abcdefghijklmnop",
    "Authorization: Bearer abcdefghijklmnopqrstuvwxyz",
])
def test_redact_removes_tokens(secret):
    out = redact(f"request failed: {secret}")
    assert "AAHdqTcv" not in out and "abcdefghijklmnop" not in out


def test_httpx_request_logging_is_suppressed():
    import logging

    import app.logging_utils  # noqa: F401
    assert logging.getLogger("httpx").getEffectiveLevel() >= logging.WARNING


def test_config_problems_by_service():
    dev = Settings(_env_file=None, environment="development")
    assert dev.problems("api") == []
    assert any("SUPABASE_URL" in p for p in dev.problems("jobs"))
    prod = Settings(_env_file=None, environment="production", cors_origins="*", api_run_scheduler=True)
    probs = prod.problems("api")
    assert any("SUPABASE" in p for p in probs) and any("CORS" in p for p in probs)
    assert any("API_RUN_SCHEDULER" in p for p in probs)
    assert Settings(_env_file=None, environment="prod").problems("api")  # typo caught
    pub = Settings(_env_file=None, supabase_url="https://x.supabase.co", supabase_service_role_key="sb_publishable_abc")
    assert any("publishable" in p for p in pub.problems("api"))


def test_build_filters_uses_array_overlap_and_empty_array_for_unrestricted():
    parts = build_filters(SearchSpec(academic_levels=["PhD"], startup_stage=["MVP"]))
    groups = " ".join(parts["or_groups"])
    assert 'academic_levels.ov.{"PhD"}' in groups and "academic_levels.eq.{}" in groups
    assert 'project_stage.ov.{"MVP"}' in groups and "project_stage.eq.{}" in groups
    assert "is.null" not in groups.replace("deadline.is.null", "").replace("max_age.is.null", "").replace("min_age.is.null", "")


def test_build_filters_nationality_keeps_unrestricted_and_international():
    groups = build_filters(SearchSpec(nationality=["Ghana"]))["or_groups"]
    geo = [g for g in groups if "Ghana" in g][0]
    assert "scope.eq.International" in geo and "eligible_countries.eq.{}" in geo


@pytest.mark.parametrize("bad", ["Ghana),status.eq.rejected", 'a"b', "x{y}", "a,b"])
def test_build_filters_rejects_filter_injection(bad):
    with pytest.raises(SpecFilterError):
        build_filters(SearchSpec(countries=[bad]))


def test_closed_status_does_not_also_require_open():
    parts = build_filters(SearchSpec(application_status="closed", open_only=True))
    assert not any("deadline.is.null" in g for g in parts["or_groups"])


@pytest.mark.parametrize("url,domains,ok", [
    ("https://devpost.com/x", ["devpost.com"], True),
    ("https://sub.devpost.com/x", ["devpost.com"], True),
    ("https://evil-devpost.com/x", ["devpost.com"], False),
    ("https://devpost.com.evil.io/x", ["devpost.com"], False),
    ("https://example.org/devpost.com", ["devpost.com"], False),
    ("https://a.gov/x", ["https://a.gov/path"], True),
])
def test_target_domain_matching_is_host_based(url, domains, ok):
    assert _host_matches(url, domains) is ok
