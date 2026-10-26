from fastapi import APIRouter

from app.config import get_settings
from app.crawlers.manager import crawler_status
from app.db import get_db
from app.notifications.providers import provider_status
from app.scheduler import scheduler

router = APIRouter(tags=["health"])


@router.get("/health")
async def health():
    """Public health summary: booleans only, never configuration values."""
    settings = get_settings()
    db_ok = False
    if settings.supabase_configured:
        try:
            db = await get_db()
            await db.table("opportunity_categories").select("name").limit(1).execute()
            db_ok = True
        except Exception:  # noqa: BLE001
            db_ok = False
    # A publishable/anon key connects fine but is bound by RLS, so the backend cannot do its job.
    key_ok = settings.supabase_key_kind == "secret"
    return {
        "status": "ok" if db_ok and key_ok else "degraded",
        "services": {
            "database": {
                "configured": settings.supabase_configured, "healthy": db_ok and key_ok,
                "reachable": db_ok, "service_key": key_ok,
                **({} if key_ok else {"problem": "SUPABASE_SERVICE_ROLE_KEY must be the project's secret "
                                                 "(service_role) key, not the publishable/anon key"}),
            },
            "ai": {"configured": settings.gemini_configured, "provider": "gemini"},
            "scheduler": {"enabled": settings.scheduler_enabled, "running": scheduler.running},
            "crawlers": {k: v["available"] for k, v in crawler_status().items()},
            "notifications": provider_status(),
        },
    }
