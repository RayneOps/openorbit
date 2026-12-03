"""Long-running worker processes (separate from the HTTP API).

  python -m app.workers.jobs_worker      scheduled jobs + agent task runner
  python -m app.workers.browser_worker   Playwright crawls of JS-rendered sources

Every worker accepts --check: validate configuration and database access, then exit 0/1
(use it as a container health/readiness probe).
"""
