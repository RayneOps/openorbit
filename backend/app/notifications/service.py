"""Notification generation (what to tell whom) and dispatch (delivery through providers).
Every event creates an in-app notification; external channels follow the user's preferences."""

from datetime import datetime, timedelta, timezone

from app.config import get_settings
from app.db import get_db
from app.logging_utils import log_event
from app.matching.engine import match
from app.notifications.providers import PROVIDERS

EVENTS = ("new_match", "deadline_approaching", "deadline_changed", "opportunity_reopened",
          "application_reminder", "saved_update")


async def _enqueue(user_id: str, prefs: dict | None, event: str, title: str, body: str,
                   opportunity_id: str | None, dedupe_key: str) -> None:
    db = await get_db()
    prefs = prefs or {}
    if prefs and event not in (prefs.get("events") or EVENTS):
        return
    channels = ["in_app"]
    if prefs.get("email_enabled", True):
        channels.append("email")
    # Chat IDs are typed into the profile and never verified, so a user could direct messages to any
    # chat that has started the bot. Disabled until Telegram account linking ships (Phase 3).
    if (prefs.get("telegram_enabled") and prefs.get("telegram_chat_id")
            and get_settings().telegram_notify_unverified_chat_ids):
        channels.append("telegram")
    if prefs.get("whatsapp_enabled") and prefs.get("whatsapp_number"):
        channels.append("whatsapp")
    rows = [{
        "user_id": user_id, "event": event, "channel": ch, "title": title, "body": body,
        "opportunity_id": opportunity_id, "dedupe_key": dedupe_key,
        "status": "sent" if ch == "in_app" else "pending",
        "sent_at": datetime.now(timezone.utc).isoformat() if ch == "in_app" else None,
    } for ch in channels]
    # unique (user_id, channel, dedupe_key) makes this idempotent
    await db.table("notifications").upsert(rows, on_conflict="user_id,channel,dedupe_key", ignore_duplicates=True).execute()


async def notify_new_opportunity(opportunity_id: str) -> int:
    db = await get_db()
    opp = (await db.table("opportunities").select("*").eq("id", opportunity_id).single().execute()).data
    if not opp or opp.get("is_demo"):
        return 0
    profiles = (await db.table("profiles").select("*").execute()).data or []
    prefs = {p["user_id"]: p for p in (await db.table("notification_preferences").select("*").execute()).data or []}
    sent = 0
    for profile in profiles:
        pref = prefs.get(profile["id"], {})
        result = match(profile, opp)
        if result.eligibility == "not_eligible" or result.match_score < pref.get("min_match_score", 70):
            continue
        why = "; ".join(result.reasons[:3])
        await _enqueue(profile["id"], pref, "new_match", f"New match ({result.match_score}%): {opp['title']}",
                       f"{why}\nDeadline: {(opp.get('deadline') or 'not stated')[:10]}",
                       opportunity_id, f"new_match:{opportunity_id}")
        sent += 1
    return sent


async def deadline_reminders() -> int:
    """Remind users about saved/tracked opportunities whose deadline is approaching."""
    db = await get_db()
    now = datetime.now(timezone.utc)
    horizon = now + timedelta(days=max(get_settings().deadline_warning_days) + 1)
    saved = (await db.table("saved_opportunities").select("user_id,opportunity_id").execute()).data or []
    apps = (await db.table("applications").select("user_id,opportunity_id,status")
            .in_("status", ["Interested", "Planning", "Preparing"]).execute()).data or []
    pairs = {(s["user_id"], s["opportunity_id"], "deadline_approaching") for s in saved}
    pairs |= {(a["user_id"], a["opportunity_id"], "application_reminder") for a in apps}
    if not pairs:
        return 0
    opp_ids = list({p[1] for p in pairs})
    opps = {o["id"]: o for o in (await db.table("opportunities").select("id,title,deadline")
                                  .in_("id", opp_ids).gte("deadline", now.isoformat())
                                  .lte("deadline", horizon.isoformat()).execute()).data or []}
    prefs = {p["user_id"]: p for p in (await db.table("notification_preferences").select("*").execute()).data or []}
    count = 0
    for user_id, opp_id, event in pairs:
        opp = opps.get(opp_id)
        if not opp:
            continue
        days = (datetime.fromisoformat(opp["deadline"].replace("Z", "+00:00")) - now).days
        bucket = next((d for d in sorted(get_settings().deadline_warning_days) if days <= d), None)
        if bucket is None:
            continue
        verb = "Application reminder" if event == "application_reminder" else "Deadline approaching"
        await _enqueue(user_id, prefs.get(user_id), event, f"{verb}: {opp['title']}",
                       f"Closes in {days} day(s) — {opp['deadline'][:10]}.", opp_id, f"{event}:{opp_id}:{bucket}")
        count += 1
    return count


async def notify_opportunity_change(opportunity_id: str, event: str, message: str) -> int:
    """deadline_changed / opportunity_reopened / saved_update → users who saved or track it."""
    db = await get_db()
    opp = (await db.table("opportunities").select("id,title").eq("id", opportunity_id).single().execute()).data
    users = {r["user_id"] for r in (await db.table("saved_opportunities").select("user_id")
                                    .eq("opportunity_id", opportunity_id).execute()).data or []}
    users |= {r["user_id"] for r in (await db.table("applications").select("user_id")
                                     .eq("opportunity_id", opportunity_id).execute()).data or []}
    prefs = {p["user_id"]: p for p in (await db.table("notification_preferences").select("*")
                                        .in_("user_id", list(users) or ["00000000-0000-0000-0000-000000000000"])
                                        .execute()).data or []}
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    for uid in users:
        await _enqueue(uid, prefs.get(uid), event, f"Update: {opp['title']}", message, opportunity_id,
                       f"{event}:{opportunity_id}:{stamp}")
    return len(users)


async def dispatch_pending(limit: int = 200) -> dict:
    db = await get_db()
    pending = (await db.table("notifications").select("*").eq("status", "pending").limit(limit).execute()).data or []
    if not pending:
        return {"sent": 0, "failed": 0, "skipped": 0}
    user_ids = list({n["user_id"] for n in pending})
    emails = {p["id"]: p.get("email") for p in (await db.table("profiles").select("id,email").in_("id", user_ids).execute()).data or []}
    prefs = {p["user_id"]: p for p in (await db.table("notification_preferences").select("*").in_("user_id", user_ids).execute()).data or []}
    stats = {"sent": 0, "failed": 0, "skipped": 0}
    for n in pending:
        provider = PROVIDERS.get(n["channel"])
        pref = prefs.get(n["user_id"], {})
        address = {"email": emails.get(n["user_id"]), "telegram": pref.get("telegram_chat_id"),
                   "whatsapp": pref.get("whatsapp_number")}.get(n["channel"])
        if n["channel"] == "telegram" and not get_settings().telegram_notify_unverified_chat_ids:
            await db.table("notifications").update({"status": "skipped", "error": "telegram chat not verified"})                 .eq("id", n["id"]).execute()
            stats["skipped"] += 1
            continue
        if not provider or not provider.configured() or not address:
            reason = "provider not configured" if provider and not provider.configured() else "no address"
            await db.table("notifications").update({"status": "skipped", "error": reason}).eq("id", n["id"]).execute()
            stats["skipped"] += 1
            continue
        try:
            await provider.send(address, n["title"], n["body"])
            await db.table("notifications").update({"status": "sent", "sent_at": datetime.now(timezone.utc).isoformat()}) \
                .eq("id", n["id"]).execute()
            stats["sent"] += 1
        except Exception as exc:  # noqa: BLE001
            await db.table("notifications").update({"status": "failed", "error": str(exc)[:500]}).eq("id", n["id"]).execute()
            await log_event("notifications", "error", "send_failed", f"{n['channel']}: {exc}")
            stats["failed"] += 1
    return stats
