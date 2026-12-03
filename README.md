# OpenOrbit

**OpenOrbit** (formerly *RayneOps Hub*) is an opportunity-intelligence and application platform by
**RayneOps**, live at <https://openorbit.rayneops.dev>. It discovers scholarships, fellowships, grants,
hackathons, competitions, accelerators and other opportunities, structures them with AI, validates and
deduplicates them, and matches them to each user's profile and projects. It serves students, founders,
researchers and organisations.

> Crawlers discover. AI understands. The backend validates. Supabase stores. The matching engine
> personalizes. The web app (and soon Telegram) presents.

**Status:** Phase 0 (stabilisation) complete. See `docs/OPENORBIT_PHASE0_IMPLEMENTATION_REPORT.md` for
what works, what is limited and what comes next. The original audit is `docs/OPENORBIT_REPOSITORY_AUDIT.md`.

## Repository layout

| Path | What | Deploys as |
|---|---|---|
| `frontend/` | Next.js 15 App Router + TypeScript + Tailwind v4 (marketing page + product app) | Web (e.g. Vercel) |
| `backend/app/` | FastAPI API, AI providers, crawlers, pipeline, matching, search, agents, notifications | API container |
| `backend/app/workers/jobs_worker.py` | Scheduled jobs + durable agent task runner | Jobs worker container |
| `backend/app/workers/browser_worker.py` | Only backend process that launches Chromium (JS-source crawling) | Browser worker container |
| `supabase/migrations/` | Schema, RLS, SQL functions (`0001`–`0005`) | Applied to Supabase |
| `supabase/tests/` | **Test-only** Supabase stubs + RLS assertions for disposable databases | Never deployed |
| `scripts/test_migrations.sh` | Disposable Postgres/PostgREST migration + RLS harness | Local / CI |
| `Telegram Bots/opsfill/` | **Owner-only** Apply Agent prototype (Telegram + Playwright form filling) | Separate process |
| `docs/` | Audit, Phase 0 report, environment variables | — |

## Process boundaries

```
 Browser ──► Web (Next.js) ──► API (FastAPI) ──► Supabase/Postgres ◄── Jobs worker (scheduler, agent tasks)
                                                       ▲
                                                       └────────── Browser worker (Playwright crawls)
 Telegram ──► Apply Agent prototype (owner-only, own Chromium; joins the shared backend in a later phase)
```

- The **API never runs the scheduler** by default (`API_RUN_SCHEDULER=false`). Scheduled jobs take a database
  lease per job so a second worker or a dev API cannot run the same job twice.
- **Agent tasks are durable rows.** They are claimed atomically with leases, recovered after a crash,
  cancellable between steps, and resumable after approval. In development the API can run them inline
  (`AGENT_INLINE_EXECUTION=true`). In production, set it to `false` and run the jobs worker.
- Untrusted browser automation never runs inside an API request.

## Setup

### 1. Supabase
1. Create a Supabase project.
2. Run, in order, in the SQL editor: `supabase/migrations/0001_init.sql`, `0002_functions.sql`,
   `0003_workspaces_agents_monitors.sql`, `0004_search_monitors_phase2.sql`, `0005_phase0_reconcile.sql`,
   then `supabase/seed.sql`. `0004` and `0005` are idempotent, so re-running them is safe.
   `supabase/seed_demo.sql` is optional and for development only.
3. Auth → URL configuration: Site URL `https://openorbit.rayneops.dev` (or your frontend URL), and add
   `<frontend>/auth/callback` to the redirect URLs.
4. Sign up, then make yourself admin:
   `update public.profiles set role = 'admin' where email = 'you@example.com';`

**Existing database at 0001–0003:** back up first (Supabase dashboard → Database → Backups), then run
`0004` and `0005`. Existing rows are preserved; this is tested in `scripts/test_migrations.sh`.

### 2. Backend (Python 3.11+)
```bash
cd backend
python -m venv .venv && . .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
playwright install chromium
cp .env.example .env                                  # see docs/ENVIRONMENT_VARIABLES.md
uvicorn app.main:app --reload --port 8000             # API
python -m app.workers.jobs_worker                     # jobs worker (separate terminal)
python -m app.workers.browser_worker                  # optional: browser worker (BROWSER_WORKER_ENABLED=true)
```
Without `GEMINI_API_KEY` the API still runs. AI endpoints return `503 not_configured` and the UI says so.

### 3. Frontend
```bash
cd frontend
npm install
cp .env.example .env.local       # NEXT_PUBLIC_* only — never secrets (the build refuses a secret key)
npm run dev
```

### 4. Telegram Apply Agent prototype (owner-only)
See `Telegram Bots/opsfill/README.md`. Submission is **disabled** unless `OPSFILL_SUBMISSION=enabled`.

## Testing

| Suite | Command | Needs |
|---|---|---|
| Backend unit | `cd backend && python -m pytest` | — |
| Migrations + RLS (disposable DB) | `bash scripts/test_migrations.sh` | Docker |
| Backend integration (real code ↔ Postgres/PostgREST) | `cd backend && OPENORBIT_DB_TESTS=1 python -m pytest -m db` | the harness above running |
| Frontend | `cd frontend && npx tsc --noEmit && npm test && npm run build` | — |
| Telegram prototype | `cd "Telegram Bots/opsfill" && python -m pytest` | Playwright Chromium |

Remove the disposable containers with `bash scripts/test_migrations.sh --down`.

## Deployment

| Component | Image / build | Start | Health |
|---|---|---|---|
| Web | `cd frontend && npm ci && npm run build` | `npm start` | `GET /` |
| API | `docker build backend` | default `CMD` (uvicorn, `--proxy-headers`) | `GET /api/health` (Docker `HEALTHCHECK` included) |
| Jobs worker | same image | `python -m app.workers.jobs_worker` | `python -m app.workers.jobs_worker --check` |
| Browser worker | same image | `python -m app.workers.browser_worker` | `python -m app.workers.browser_worker --check` |
| Telegram prototype | `pip install -r requirements.txt && playwright install chromium` | `python bot.py` (one instance per token) | process liveness |

- Workers and the Telegram bot need always-on hosts. Serverless functions are not suitable.
- Run the browser worker and the Telegram bot on networks without routes to private ranges or cloud
  metadata. The in-process URL checks are a second layer of protection.
- Keep `WEB_CONCURRENCY=1` for the API while rate limiting is in-memory.

## Key design decisions

- **AI never does deterministic work.** Dates, eligibility, filtering, dedup, permissions and scoring are plain
  Python. AI handles classification, extraction, interpretation and conversation.
- **Never trust raw AI output.** Every response is parsed into Pydantic and business-validated before it is stored.
- **Accurate + incomplete over complete + fabricated.** Unknown stays `null`; applicant counts are never estimated.
- **Match score = alignment, not odds.** Hard eligibility blockers cap the score.
- **SSRF protection** on every fetch (backend crawlers and the Apply Agent's browser), with redirects re-validated.
- **Service-role queries always filter by owner.** The backend bypasses RLS, so ownership is enforced in code
  and RLS is tested separately.
- **Submission requires explicit, state-bound approval.** The server-side switch is off by default.

## Environment variables

See `docs/ENVIRONMENT_VARIABLES.md` for the authoritative list. `.env` files are git-ignored; only
`.env.example` templates are committed.
