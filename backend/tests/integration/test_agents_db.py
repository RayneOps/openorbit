"""Agent task execution: steps, tool calls, cancellation, approval/resume, restart recovery, live search."""

import asyncio

import pytest

from app.agents import runtime
from app.crawlers.base import CrawlResult, RawDocument

from .conftest import USER_A, USER_B, hdr, insert_opportunity, sql

pytestmark = pytest.mark.db

PUBLIC_URLS = ["http://93.184.216.34/grant-a", "http://93.184.216.35/grant-b"]
PRIVATE_URLS = ["http://10.0.0.5/admin", "http://169.254.169.254/latest/meta-data", "http://127.0.0.1/"]


class FakeAI:
    def __init__(self, urls=None, error=None, hook=None):
        self.urls, self.error, self.hook, self.calls = urls or [], error, hook, 0

    async def web_search(self, query, *, user_id=None):
        self.calls += 1
        if self.hook:
            await self.hook()
        if self.error:
            raise self.error
        return list(self.urls)


@pytest.fixture
def fakes(monkeypatch):
    import app.ai.provider as provider
    import app.crawlers.bs4_crawler as bs4
    import app.processing.pipeline as pipeline

    crawled: list[str] = []

    async def fake_crawl(self, job):
        crawled.append(job.start_url)
        text = ("Applications are open for the Example Innovation Grant. Eligibility: students. Deadline 2030. "
                "Prize funding award scholarship apply now. ") * 5
        return CrawlResult([RawDocument(source_url=job.start_url, source_domain="example.invalid",
                                        page_title="Example grant", content=text, crawler="beautifulsoup")],
                           [], "beautifulsoup")

    async def fake_process(limit=None):
        return {"processed": limit or 0}

    monkeypatch.setattr(bs4.BeautifulSoupCrawler, "crawl", fake_crawl)
    monkeypatch.setattr(pipeline, "process_pending_pages", fake_process)

    def use(ai):
        monkeypatch.setattr(provider, "_provider", ai)
        return ai
    return {"crawled": crawled, "use": use}


async def run_all():
    await runtime.run_worker_tick(5)
    await runtime.drain(30)


def task_row(task_id: str) -> dict:
    import json
    return json.loads(sql(f"select row_to_json(t) from public.agent_tasks t where id='{task_id}'"))


def steps(task_id: str) -> list[tuple[str, str]]:
    out = sql(f"select action||'|'||status from public.agent_task_steps where task_id='{task_id}' order by step_index")
    return [tuple(line.split("|")) for line in out.splitlines() if line]


async def test_eligibility_task_records_steps_and_memory(api):
    insert_opportunity(title="Open to all")
    r = await api.post("/api/agents/tasks", headers=hdr(USER_A), json={"instructions": "Am I eligible for these grants?"})
    assert r.status_code == 201, r.text
    tid = r.json()["task"]["id"]
    await run_all()
    t = task_row(tid)
    assert t["status"] == "completed", t
    assert [s[0] for s in steps(tid)][:3] == ["Load profile", "Fetch opportunities", "Run eligibility matching"]
    assert all(s[1] == "completed" for s in steps(tid))
    detail = (await api.get(f"/api/agents/tasks/{tid}", headers=hdr(USER_A))).json()
    assert detail["steps"][0]["output"]["summary"]
    assert (await api.get(f"/api/agents/tasks/{tid}", headers=hdr(USER_B))).status_code == 404


async def test_live_discovery_success_records_tool_calls(api, fakes):
    fakes["use"](FakeAI(PUBLIC_URLS + PRIVATE_URLS))
    r = await api.post("/api/search", headers=hdr(USER_A), json={"spec": {"mode": "live", "keywords": ["grant"]}})
    assert r.status_code == 200 and r.json()["mode"] == "live"
    tid = r.json()["task_id"]
    await run_all()
    t = task_row(tid)
    assert t["status"] == "completed", t
    assert sorted(fakes["crawled"]) == sorted(PUBLIC_URLS)  # private / metadata URLs never fetched
    tools = sql(f"select tool_name from public.agent_tool_calls where task_id='{tid}' order by called_at").split()
    assert tools[0] == "web_search" and tools.count("fetch_page") == 2


async def test_live_discovery_target_domains_are_strict(api, fakes):
    fakes["use"](FakeAI(PUBLIC_URLS))
    r = await api.post("/api/search", headers=hdr(USER_A),
                       json={"spec": {"mode": "live", "target_domains": ["devpost.com"]}})
    tid = r.json()["task_id"]
    await run_all()
    assert task_row(tid)["status"] == "completed"
    assert fakes["crawled"] == []
    assert "No safe candidate URLs" in task_row(tid)["progress_summary"]


async def test_live_discovery_failure_is_recorded_without_raw_error(api, fakes):
    fakes["use"](FakeAI(error=RuntimeError("upstream exploded key=SECRETVALUE123")))
    tid = (await api.post("/api/search", headers=hdr(USER_A), json={"spec": {"mode": "live"}})).json()["task_id"]
    await run_all()
    t = task_row(tid)
    assert t["status"] == "failed"
    assert "SECRETVALUE123" not in (t["error"] or "") and "exploded" not in (t["error"] or "")
    assert ("Discover URLs", "failed") in steps(tid)


async def test_live_search_concurrency_limit_enforced(api, fakes):
    fakes["use"](FakeAI(PUBLIC_URLS))
    for _ in range(3):
        assert (await api.post("/api/search", headers=hdr(USER_A), json={"spec": {"mode": "live"}})).status_code == 200
    r = await api.post("/api/search", headers=hdr(USER_A), json={"spec": {"mode": "live"}})
    assert r.status_code == 429
    # another user is unaffected
    assert (await api.post("/api/search", headers=hdr(USER_B), json={"spec": {"mode": "live"}})).status_code == 200


async def test_cancel_before_execution(api):
    tid = (await api.post("/api/agents/tasks", headers=hdr(USER_A),
                          json={"instructions": "Find grants for robotics students"})).json()["task"]["id"]
    r = await api.post(f"/api/agents/tasks/{tid}/cancel", headers=hdr(USER_A))
    assert r.json()["status"] == "cancelled"
    await run_all()
    assert task_row(tid)["status"] == "cancelled"
    assert steps(tid) == []
    assert (await api.post(f"/api/agents/tasks/{tid}/cancel", headers=hdr(USER_A))).status_code == 409


async def test_cancel_during_execution_stops_before_crawl(api, fakes):
    holder = {}

    async def cancel_mid_flight():
        await api.post(f"/api/agents/tasks/{holder['id']}/cancel", headers=hdr(USER_A))

    fakes["use"](FakeAI(PUBLIC_URLS, hook=cancel_mid_flight))
    tid = (await api.post("/api/search", headers=hdr(USER_A), json={"spec": {"mode": "live"}})).json()["task_id"]
    holder["id"] = tid
    await run_all()
    assert task_row(tid)["status"] == "cancelled"
    assert fakes["crawled"] == []


async def test_approval_gate_and_resume_uses_exactly_approved_urls(api, fakes):
    ai = fakes["use"](FakeAI(PUBLIC_URLS))
    r = await api.post("/api/agents/tasks", headers=hdr(USER_A),
                       json={"instructions": "Find new climate grants", "require_approval": True})
    tid = r.json()["task"]["id"]
    sql(f"update public.agent_tasks set metadata = metadata || '{{\"spec\": {{\"keywords\": [\"climate\"]}}}}' where id='{tid}'")
    await run_all()
    t = task_row(tid)
    assert t["status"] == "waiting_approval" and t["approval_payload"]["urls"] == PUBLIC_URLS
    assert fakes["crawled"] == []

    bad = await api.post(f"/api/agents/tasks/{tid}/approve", headers=hdr(USER_A),
                         json={"approved": True, "payload_hash": "wrong"})
    assert bad.status_code == 409
    assert (await api.post(f"/api/agents/tasks/{tid}/approve", headers=hdr(USER_B), json={"approved": True})).status_code == 404

    ai.urls = ["http://93.184.216.99/not-approved"]  # anything discovered later must not be crawled
    ok = await api.post(f"/api/agents/tasks/{tid}/approve", headers=hdr(USER_A),
                        json={"approved": True, "payload_hash": t["approval_payload"]["hash"]})
    assert ok.status_code == 200 and ok.json()["status"] == "queued"
    await run_all()
    assert task_row(tid)["status"] == "completed"
    assert sorted(fakes["crawled"]) == sorted(PUBLIC_URLS)
    assert ai.calls == 1
    again = await api.post(f"/api/agents/tasks/{tid}/approve", headers=hdr(USER_A), json={"approved": True})
    assert again.status_code == 409


async def test_decline_pauses_task(api, fakes):
    fakes["use"](FakeAI(PUBLIC_URLS))
    tid = (await api.post("/api/agents/tasks", headers=hdr(USER_A),
                          json={"instructions": "Find new climate grants", "require_approval": True})).json()["task"]["id"]
    await run_all()
    r = await api.post(f"/api/agents/tasks/{tid}/approve", headers=hdr(USER_A), json={"approved": False})
    assert r.json()["status"] == "paused" and task_row(tid)["status"] == "paused"


async def test_restart_recovery_requeues_expired_lease_then_fails_after_max_attempts():
    tid = sql(f"""insert into public.agent_tasks (user_id, title, instructions, status, claimed_by, lease_expires_at, attempts)
                 values ('{USER_A}', 't', 'hello world task', 'running', 'dead-worker', now() - interval '1 minute', 1)
                 returning id""").splitlines()[0]
    claimed = await runtime.claim_batch(5)
    assert [c["id"] for c in claimed] == [tid] and claimed[0]["attempts"] == 2
    await runtime.drain(1)
    sql(f"update public.agent_tasks set status='running', claimed_by='dead', lease_expires_at=now()-interval '1 minute', attempts=3 where id='{tid}'")
    assert await runtime.claim_batch(5) == []
    assert task_row(tid)["status"] == "failed"


async def test_double_claim_is_impossible():
    tid = sql(f"insert into public.agent_tasks (user_id, title, instructions) values ('{USER_A}','t','hello world task') returning id").splitlines()[0]
    first, second = await asyncio.gather(runtime.claim_task(tid), runtime.claim_task(tid))
    assert sum(1 for x in (first, second) if x) == 1


async def test_workspace_authorization(api):
    ws_b = sql(f"select id from public.workspaces where owner_id='{USER_B}' and is_default")
    r = await api.post("/api/agents/tasks", headers=hdr(USER_A),
                       json={"instructions": "Find grants please", "workspace_id": ws_b})
    assert r.status_code == 404


async def test_invalid_transition(api):
    tid = (await api.post("/api/agents/tasks", headers=hdr(USER_A), json={"instructions": "Say hello to me"})).json()["task"]["id"]
    assert (await api.post(f"/api/agents/tasks/{tid}/approve", headers=hdr(USER_A), json={"approved": True})).status_code == 409
