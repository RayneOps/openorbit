"""Supabase access for the backend (service role). Never expose this client to users."""

from supabase import AsyncClient, acreate_client

from app.config import get_settings


class NotConfiguredError(RuntimeError):
    """Raised when a required external service has no credentials configured."""

    def __init__(self, service: str, env_vars: list[str]):
        self.service = service
        self.env_vars = env_vars
        super().__init__(f"{service} is not configured. Set: {', '.join(env_vars)}")


_client: AsyncClient | None = None


async def get_db() -> AsyncClient:
    global _client
    settings = get_settings()
    if not settings.supabase_configured:
        raise NotConfiguredError("Supabase", ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])
    if _client is None:
        _client = await acreate_client(settings.supabase_url, settings.supabase_service_role_key)
    return _client


def data_of(res):
    """`.maybe_single().execute()` returns None (not an empty response) when no row matches."""
    return res.data if res is not None else None
