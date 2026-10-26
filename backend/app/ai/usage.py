"""Records every AI call (tokens, latency, success) to ai_usage_log for cost tracking."""

from app.logging_utils import logger


async def record_usage(
    *, provider: str, model: str, task: str, input_tokens: int | None, output_tokens: int | None,
    latency_ms: int, success: bool, error: str | None = None, user_id: str | None = None,
) -> None:
    try:
        from app.db import get_db

        db = await get_db()
        await db.table("ai_usage_log").insert({
            "provider": provider, "model": model, "task": task,
            "input_tokens": input_tokens, "output_tokens": output_tokens,
            "latency_ms": latency_ms, "success": success,
            "error": (error or "")[:1000] or None, "user_id": user_id,
        }).execute()
    except Exception as exc:  # noqa: BLE001
        logger.warning(f"could not record AI usage: {exc}")
