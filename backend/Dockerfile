# OpenOrbit backend image — one image, several process roles (choose with the container command):
#   API (default):   uvicorn app.main:app ...
#   Jobs worker:     python -m app.workers.jobs_worker
#   Browser worker:  python -m app.workers.browser_worker
# Health/readiness: `python -m app.workers.jobs_worker --check` (workers) or GET /api/health (API).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    # Chromium is installed to a shared path so the non-root runtime user can launch it
    # (previously it went to /root/.cache, unreadable by the runtime user).
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt \
    && playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*

COPY app ./app

RUN useradd --create-home --uid 10001 openorbit \
    && mkdir -p /app/storage \
    && chown -R openorbit /app /ms-playwright \
    && chmod -R a+rX /ms-playwright
USER openorbit

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:'+__import__('os').environ.get('PORT','8000')+'/api/health', timeout=4).status==200 else 1)"

# The API no longer runs the scheduler (API_RUN_SCHEDULER=false), so several workers are safe;
# keep WEB_CONCURRENCY=1 while the in-memory rate limiter is in use.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers ${WEB_CONCURRENCY:-1} --proxy-headers"]
