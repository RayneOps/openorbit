"""Integration fixtures: real backend code ↔ disposable Postgres + PostgREST (scripts/test_migrations.sh).

Enabled only when OPENORBIT_DB_TESTS=1. Refuses to run unless the database URL is local.
Every external integration (Gemini, Firecrawl, SMTP, Telegram, WhatsApp) is blanked, and the real
backend/.env is never read (tests run from a temporary working directory).
"""

from __future__ import annotations

import os
import subprocess
import uuid

import jwt
import pytest
from fastapi import HTTPException, Request

pytestmark = pytest.mark.db

REST_URL = os.getenv("OPENORBIT_TEST_REST_URL", "http://localhost:54330")
JWT_SECRET = os.getenv("OPENORBIT_TEST_JWT_SECRET", "openorbit-local-test-secret-not-for-production-0123456789")
DB_CONTAINER = os.getenv("OPENORBIT_TEST_DB_CONTAINER", "openorbit-testdb")
DB_NAME = "openorbit_it"

USER_A = "00000000-0000-0000-0000-0000000000a1"
USER_B = "00000000-0000-0000-0000-0000000000b1"
ADMIN = "00000000-0000-0000-0000-0000000000ad"

SERVICE_KEY = jwt.encode({"role": "service_role", "iss": "openorbit-test"}, JWT_SECRET, algorithm="HS256")

_BLANK_ENV = {
    "ENVIRONMENT": "test", "SUPABASE_URL": REST_URL, "SUPABASE_SERVICE_ROLE_KEY": SERVICE_KEY,
    "GEMINI_API_KEY": "", "FIRECRAWL_API_KEY": "", "SMTP_HOST": "", "SMTP_FROM": "", "TELEGRAM_BOT_TOKEN": "",
    "WHATSAPP_ACCESS_TOKEN": "", "WHATSAPP_PHONE_NUMBER_ID": "", "NVIDIA_API_KEY": "",
    "AGENT_INLINE_EXECUTION": "false", "API_RUN_SCHEDULER": "false", "SCHEDULER_ENABLED": "false",
    "TELEGRAM_NOTIFY_UNVERIFIED_CHAT_IDS": "false",
}


def pytest_collection_modifyitems(config, items):
    if os.getenv("OPENORBIT_DB_TESTS") == "1":
        return
    skip = pytest.mark.skip(reason="set OPENORBIT_DB_TESTS=1 and run scripts/test_migrations.sh")
    for item in items:
        if "integration" in str(item.fspath):
            item.add_marker(skip)


def sql(statement: str) -> str:
    """Run SQL as the superuser inside the disposable container (test setup only)."""
    out = subprocess.run(
        ["docker", "exec", "-i", "-e", "PGOPTIONS=-c client_min_messages=warning", DB_CONTAINER,
         "psql", "-X", "-q", "-At", "-U", "postgres", "-d", DB_NAME, "-v", "ON_ERROR_STOP=1"],
        input=statement, capture_output=True, text=True, timeout=60,
    )
    if out.returncode != 0:
        raise RuntimeError(out.stderr)
    return out.stdout.strip()


class LocalDB:
    """Mimics the subset of supabase.AsyncClient the backend uses (table/rpc) against plain PostgREST."""

    def __init__(self):
        from postgrest import AsyncPostgrestClient

        self._pg = AsyncPostgrestClient(REST_URL, headers={
            "Authorization": f"Bearer {SERVICE_KEY}", "apikey": SERVICE_KEY,
            "Accept": "application/json", "Content-Type": "application/json"})

    def table(self, name):
        return self._pg.from_(name)

    def rpc(self, fn, params=None):
        return self._pg.rpc(fn, params or {})


@pytest.fixture(autouse=True)
def local_backend(monkeypatch, tmp_path):
    assert REST_URL.startswith(("http://localhost", "http://127.0.0.1")), "integration tests run on local DBs only"
    monkeypatch.chdir(tmp_path)  # backend/.env (real credentials) must not be loaded
    for k, v in _BLANK_ENV.items():
        monkeypatch.setenv(k, v)

    import app.ai.provider as provider
    import app.db as dbmod
    from app.config import get_settings
    from app.security import rate_limit

    get_settings.cache_clear()
    settings = get_settings()
    assert settings.supabase_url == REST_URL and not settings.gemini_configured
    monkeypatch.setattr(dbmod, "_client", LocalDB())
    monkeypatch.setattr(provider, "_provider", None)
    rate_limit.reset()

    sql("""
      truncate auth.users, public.opportunities, public.raw_pages, public.system_logs, public.ai_usage_log,
               public.worker_leases, public.sources cascade;
      insert into auth.users (id, email) values
        ('%s','a@example.invalid'), ('%s','b@example.invalid'), ('%s','admin@example.invalid');
      update public.profiles set role='admin' where id='%s';
    """ % (USER_A, USER_B, ADMIN, ADMIN))
    yield settings
    get_settings.cache_clear()


def as_user(user_id: str, role: str = "member"):
    from app.auth import CurrentUser

    return CurrentUser(id=user_id, email=None, role=role)


@pytest.fixture
def api(local_backend):
    """httpx client against the FastAPI app with the auth dependency overridden per request header."""
    import httpx

    from app.auth import get_current_user
    from app.main import app

    async def fake_user(request: Request):
        uid = request.headers.get("x-test-user")
        if not uid:
            raise HTTPException(401, "no test user")
        return as_user(uid, "admin" if uid == ADMIN else "member")

    app.dependency_overrides[get_current_user] = fake_user
    transport = httpx.ASGITransport(app=app)
    client = httpx.AsyncClient(transport=transport, base_url="http://test")
    yield client
    app.dependency_overrides.clear()


def hdr(user_id: str) -> dict:
    return {"x-test-user": user_id}


def insert_opportunity(**kw) -> str:
    """Insert a published opportunity with sane defaults; returns id."""
    oid = kw.pop("id", str(uuid.uuid4()))
    row = {"title": "Test opportunity", "type": "Grants", "status": "published", **kw}
    cols, vals = [], []
    for k, v in row.items():
        cols.append(k)
        if v is None:
            vals.append("null")
        elif isinstance(v, bool):
            vals.append("true" if v else "false")
        elif isinstance(v, (int, float)):
            vals.append(str(v))
        elif isinstance(v, list):
            vals.append("array[" + ",".join("'" + x.replace("'", "''") + "'" for x in v) + "]::text[]" if v else "'{}'")
        else:
            vals.append("'" + str(v).replace("'", "''") + "'")
    sql(f"insert into public.opportunities (id, slug, {', '.join(cols)}) "
        f"values ('{oid}', '{oid}', {', '.join(vals)});")
    return oid
