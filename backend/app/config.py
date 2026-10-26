"""Central configuration. Every tunable lives here, loaded from environment variables."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "development"
    cors_origins: str = "http://localhost:3000"

    # Supabase (service role bypasses RLS — server-side only)
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    database_url: str = ""

    # Gemini
    gemini_api_key: str = ""
    gemini_model: str = "gemini-flash-latest"
    gemini_model_light: str = "gemini-flash-lite-latest"
    gemini_timeout_seconds: int = 60
    gemini_max_retries: int = 3

    # Optional providers
    firecrawl_api_key: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    telegram_bot_token: str = ""
    whatsapp_access_token: str = ""
    whatsapp_phone_number_id: str = ""

    # Crawling
    crawler_user_agent: str = "RayneOpsHubBot/1.0"
    playwright_channel: str = ""                # "", "chrome" or "msedge"; blank = auto-detect
    crawler_timeout_seconds: int = 25
    crawler_delay_seconds: float = 1.5          # politeness delay between requests to one domain
    crawler_max_retries: int = 2
    crawler_max_content_chars: int = 60_000     # stored raw content cap
    ai_max_input_chars: int = 18_000            # content sent to Gemini cap (cost control)
    min_relevance_score: float = 2.0            # below this, pages never reach Gemini
    source_failure_threshold: int = 5           # consecutive failures before a source is marked error

    # Pipeline
    process_batch_size: int = 15
    auto_publish_confidence: float = 0.85       # trusted sources only
    min_extraction_confidence: float = 0.5
    dedup_fuzzy_threshold: int = 92             # above → duplicate
    dedup_ambiguous_threshold: int = 80         # between → Gemini/admin decides

    # Scheduler
    scheduler_enabled: bool = True
    job_crawl_high_priority_minutes: int = 360
    job_crawl_normal_minutes: int = 720
    job_crawl_low_minutes: int = 1440
    job_search_discovery_minutes: int = 1440
    job_process_pending_minutes: int = 60
    job_verify_opportunities_minutes: int = 1440
    job_check_deadlines_minutes: int = 1440
    job_detect_changed_pages_minutes: int = 1440
    job_refresh_winners_minutes: int = 10080
    job_cleanup_expired_minutes: int = 1440
    job_dispatch_notifications_minutes: int = 30
    job_run_monitors_minutes: int = 60

    # API
    rate_limit_per_minute: int = 60
    ai_rate_limit_per_minute: int = 12
    search_discovery_queries_per_run: int = 8

    deadline_warning_days: list[int] = Field(default_factory=lambda: [7, 3, 1])

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def supabase_key_kind(self) -> str:
        """'secret' (service role — required), 'publishable' (anon — wrong for the backend) or 'unknown'.
        Inspects only the key's type marker, never logs the key."""
        key = self.supabase_service_role_key
        if key.startswith("sb_secret_"):
            return "secret"
        if key.startswith("sb_publishable_"):
            return "publishable"
        if key.startswith("eyJ") and key.count(".") == 2:  # legacy JWT keys carry their role
            import base64
            import json

            try:
                payload = key.split(".")[1]
                role = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))).get("role")
            except (ValueError, json.JSONDecodeError):
                return "unknown"
            return "secret" if role == "service_role" else "publishable" if role == "anon" else "unknown"
        return "unknown"

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key)

    @property
    def firecrawl_configured(self) -> bool:
        return bool(self.firecrawl_api_key)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
