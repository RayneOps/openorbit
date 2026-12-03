"""OpenOrbit API (a RayneOps product; formerly "RayneOps Hub").

Crawlers discover. AI understands. The backend validates. Supabase stores.
The matching engine personalizes. The web app and Telegram present.

This process serves HTTP only. Scheduled jobs and agent tasks run in the jobs worker
(`python -m app.workers.jobs_worker`). Set API_RUN_SCHEDULER=true only for single-process development.
"""

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.ai.provider import AIError
from app.api.routes import admin, agents, health, member, monitors, search, workspaces
from app.config import get_settings
from app.db import NotConfiguredError
from app.logging_utils import log_event, logger, redact
from app.scheduler import shutdown_scheduler, start_scheduler
from app.security.rate_limit import rate_limit


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    problems = settings.problems("api")
    if problems:
        message = "Configuration problems: " + "; ".join(problems)
        if settings.environment == "production":
            raise RuntimeError(message)  # refuse to start a misconfigured production API
        logger.error(message)
    if settings.supabase_configured and settings.supabase_key_kind != "secret":
        logger.error("SUPABASE_SERVICE_ROLE_KEY is not a secret/service_role key; backend writes will be "
                     "blocked by RLS. Use the secret key from Supabase → Project Settings → API Keys.")
    if settings.supabase_configured and settings.api_run_scheduler:
        logger.warning("API_RUN_SCHEDULER=true: running scheduled jobs inside the API (development mode)")
        start_scheduler()
    yield
    shutdown_scheduler()


settings = get_settings()
app = FastAPI(
    title="OpenOrbit API",
    description="OpenOrbit by RayneOps — opportunity intelligence and application platform.",
    version="1.1.0",
    lifespan=lifespan,
    docs_url="/docs" if settings.environment != "production" else None,
    redoc_url=None,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,  # bearer tokens, not cookies → no CSRF surface
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(NotConfiguredError)
async def not_configured(_: Request, exc: NotConfiguredError):
    return JSONResponse(status_code=503, content={
        "error": "not_configured", "service": exc.service, "env_vars": exc.env_vars,
        "detail": f"{exc.service} is not configured on the server.",
    })


@app.exception_handler(AIError)
async def ai_error(_: Request, exc: AIError):
    await log_event("ai", "error", "ai_request_failed", str(exc))
    return JSONResponse(status_code=502, content={"error": "ai_unavailable",
                                                  "detail": "The AI service could not complete this request. Please try again."})


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    await log_event("api", "error", "unhandled_exception", redact(f"{type(exc).__name__}: {exc}"))
    return JSONResponse(status_code=500, content={"error": "internal_error", "detail": "Something went wrong."})


deps = [Depends(rate_limit)]
app.include_router(health.router, prefix="/api")
app.include_router(member.router, prefix="/api", dependencies=deps)
app.include_router(admin.router, prefix="/api", dependencies=deps)
app.include_router(workspaces.router, prefix="/api", dependencies=deps)
app.include_router(agents.router, prefix="/api", dependencies=deps)
app.include_router(monitors.router, prefix="/api", dependencies=deps)
app.include_router(search.router, prefix="/api", dependencies=deps)
