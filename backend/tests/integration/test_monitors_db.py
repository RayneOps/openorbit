"""Monitor CRUD, execution, dedupe, notifications and frequency handling."""

import pytest

from app.agents.monitor_runner import run_due_monitors, run_monitor

from .conftest import USER_A, USER_B, hdr, insert_opportunity, sql

pytestmark = pytest.mark.db


def monitor_row(mid: str) -> dict:
    import json
    return json.loads(sql(f"select row_to_json(m) from public.monitors m where id='{mid}'"))


async def test_crud_frequency_validation_and_isolation(api):
    bad = await api.post("/api/monitors", headers=hdr(USER_A), json={"name": "x", "frequency": "custom", "custom_cron": "* * * * *"})
    assert bad.status_code == 422
    bad = await api.post("/api/monitors", headers=hdr(USER_A), json={"name": "x", "search_spec": {"min_age": 50, "max_age": 10}})
    assert bad.status_code == 422
    r = await api.post("/api/monitors", headers=hdr(USER_A), json={"name": "Hourly", "frequency": "hourly",
                                                                    "search_spec": {"categories": ["Grants"]}})
    assert r.status_code == 201
    mid = r.json()["monitor"]["id"]
    assert (await api.get(f"/api/monitors/{mid}", headers=hdr(USER_B))).status_code == 404
    assert (await api.patch(f"/api/monitors/{mid}", headers=hdr(USER_B), json={"name": "hack"})).status_code == 404
    assert (await api.post(f"/api/monitors/{mid}/pause", headers=hdr(USER_A))).status_code == 200
    assert monitor_row(mid)["status"] == "paused"
    assert (await api.post(f"/api/monitors/{mid}/resume", headers=hdr(USER_A))).status_code == 200
    assert monitor_row(mid)["status"] == "active"
    assert (await api.delete(f"/api/monitors/{mid}", headers=hdr(USER_A))).status_code == 204
    assert (await api.get(f"/api/monitors/{mid}", headers=hdr(USER_A))).status_code == 404


async def test_run_detects_new_matches_and_never_duplicates_notifications(api):
    insert_opportunity(title="Grant one")
    r = await api.post("/api/monitors", headers=hdr(USER_A), json={"name": "Grants", "search_spec": {"categories": ["Grants"]},
                                                                    "notify_email": True})
    mid = r.json()["monitor"]["id"]
    sql(f"update public.monitors set next_run_at = now() - interval '1 minute' where id='{mid}'")

    first = await run_due_monitors()
    assert first["ran"] == 1 and first["errors"] == 0, first
    assert sql(f"select count(*) from public.monitor_matches where monitor_id='{mid}'") == "1"
    assert sql(f"select count(*) from public.notifications where user_id='{USER_A}' and channel='in_app'") == "1"
    assert sql(f"select count(*) from public.notifications where user_id='{USER_A}' and channel='email' and status='pending'") == "1"
    assert sql(f"select status from public.monitor_runs where monitor_id='{mid}'") == "completed"
    m = monitor_row(mid)
    assert m["last_run_status"] == "success" and m["total_runs"] == 1 and m["new_since_last"] == 1

    # second run: same results → no new matches, no new notifications
    await run_monitor(monitor_row(mid))
    assert sql(f"select count(*) from public.notifications where user_id='{USER_A}'") == "2"
    assert monitor_row(mid)["new_since_last"] == 0

    # replaying the same new-match set (crash after notify, before matches) is deduplicated
    sql(f"delete from public.monitor_matches where monitor_id='{mid}'")
    await run_monitor(monitor_row(mid))
    assert sql(f"select count(*) from public.notifications where user_id='{USER_A}'") == "2"

    insert_opportunity(title="Grant two")
    await run_monitor(monitor_row(mid))
    assert sql(f"select count(*) from public.notifications where user_id='{USER_A}' and channel='in_app'") == "2"
    assert sql(f"select count(*) from public.notifications where user_id='{USER_B}'") == "0"


async def test_unsupported_frequency_pauses_instead_of_running_daily():
    mid = sql(f"insert into public.monitors (user_id, name, frequency, next_run_at) values ('{USER_A}','c','custom', now()) returning id").splitlines()[0]
    res = await run_due_monitors()
    assert res["errors"] == 1
    m = monitor_row(mid)
    assert m["status"] == "paused" and "not supported" in m["pause_reason"]


async def test_failures_are_recorded_and_auto_pause():
    mid = sql(f"""insert into public.monitors (user_id, name, search_spec, next_run_at, consecutive_failures)
                 values ('{USER_A}','bad','{{"countries":["x(y"]}}', now(), 4) returning id""").splitlines()[0]
    await run_due_monitors()
    m = monitor_row(mid)
    assert m["status"] == "paused" and m["last_run_status"] == "error" and m["consecutive_failures"] == 5
    assert sql(f"select status from public.monitor_runs where monitor_id='{mid}'") == "failed"


async def test_telegram_notifications_to_unverified_chats_are_skipped(monkeypatch):
    from app.notifications.service import _enqueue, dispatch_pending

    import app.notifications.providers as providers
    sent = []

    async def fake_send(self, address, title, body):
        sent.append(address)

    monkeypatch.setattr(providers.TelegramNotifier, "configured", lambda self: True)
    monkeypatch.setattr(providers.TelegramNotifier, "send", fake_send)
    sql(f"update public.notification_preferences set telegram_enabled=true, telegram_chat_id='12345' where user_id='{USER_A}'")
    prefs = {"telegram_enabled": True, "telegram_chat_id": "12345", "email_enabled": False,
             "events": ["new_match"]}
    await _enqueue(USER_A, prefs, "new_match", "t", "b", None, "k1")
    assert sql(f"select count(*) from public.notifications where channel='telegram'") == "0"
    sql(f"insert into public.notifications (user_id, event, channel, title, body, status, dedupe_key) values ('{USER_A}','x','telegram','t','b','pending','k2')")
    stats = await dispatch_pending()
    assert stats["skipped"] == 1 and sent == []
