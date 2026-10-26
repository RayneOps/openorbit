# RayneOps Hub

An opportunity intelligence platform. It continuously discovers scholarships, fellowships, grants, hackathons, competitions, accelerators and other opportunities across the web. Gemini structures them, the backend validates them, and a deterministic matching engine connects them to each user's profile and projects.

> **Crawlers discover. Gemini understands. The backend validates. Supabase stores. The matching engine personalizes. The dashboard presents.**

```
SCHEDULER (APScheduler) ─► DISCOVERY ENGINE
                             ├─ known sources: Scrapy · Crawlee · Playwright  (fallback: BeautifulSoup · Firecrawl)
                             └─ search discovery: Firecrawl search or Gemini + Google Search grounding
                                     │
                              raw_pages (cleaned, hashed, relevance-scored)
                                     │
                     Gemini classification (light model) → extraction (JSON)
                                     │
                     Pydantic validation → business validation (dates, URLs, taxonomy, geo)
                                     │
                     deduplication (URL · application URL · fingerprint · fuzzy · AI for ambiguous)
                                     │
                     competitiveness (evidence-based) → verification → Supabase
                                     │
                     matching engine (profile + project) → Next.js dashboard
```

## Repository layout

| Path | What |
|---|---|
| `supabase/migrations/` | Schema, enums, indexes, triggers, RLS policies, SQL functions |
| `supabase/seed.sql` | Production-safe seed: crawl sources + discovery queries (no opportunities) |
| `supabase/seed_demo.sql` | **Dev only.** Three fictional opportunities flagged `is_demo = true` |
| `backend/app/crawlers/` | Scrapy (subprocess), Crawlee, Playwright, Firecrawl, BeautifulSoup, manager, search discovery |
| `backend/app/ai/` | Provider abstraction (`provider.py`), Gemini implementation, Pydantic schemas, prompt templates (`prompts/`) |
| `backend/app/processing/` | Pipeline, normalization/validation, dedup, verification, competitiveness, geo data |
| `backend/app/matching/` | Deterministic matching engine |
| `backend/app/search/` | Natural-language query parser + server-side search |
| `backend/app/advisor/` | RayneOps Advisor (6 modes) |
| `backend/app/notifications/` | Email / Telegram / WhatsApp Business providers + event generation |
| `backend/app/jobs.py`, `scheduler.py` | Scheduled jobs and APScheduler wiring |
| `frontend/` | Next.js App Router + TypeScript + Tailwind v4 |

## Setup

### 1. Supabase

1. Create a Supabase project.
2. In the SQL editor, run in order: `supabase/migrations/0001_init.sql`, `supabase/migrations/0002_functions.sql`, `supabase/seed.sql`.
   Optional for local development only: `supabase/seed_demo.sql`.
3. Auth → URL configuration: set the Site URL to your frontend URL, and add `<frontend>/auth/callback` to the redirect URLs.
4. Sign up through the app, then make yourself admin in the SQL editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
   After that, promote other admins from **Admin → Users**.

### 2. Backend (FastAPI, Python 3.11+)

```bash
cd backend
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
playwright install chromium                         # for JS-rendered sources
cp .env.example .env                                # fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY
uvicorn app.main:app --reload --port 8000
pytest                                              # deterministic test suite
```

If `playwright install chromium` can't download (slow or unstable network), skip it. The Playwright crawler automatically falls back to an installed Chrome or Edge. You can also force one with `PLAYWRIGHT_CHANNEL=chrome` or `msedge`.

Without `GEMINI_API_KEY` the API still runs. AI endpoints return `503 not_configured` and the UI shows a configuration notice; no feature pretends to work.

### 3. Frontend (Next.js)

```bash
cd frontend
npm install
cp .env.example .env.local     # NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_API_URL
npm run dev
npm test
```

On a low-memory machine (npm "JavaScript heap out of memory") or a flaky connection (`ECONNRESET`), close other apps and use:
`npm install --prefer-offline --maxsockets=1 --fetch-retries=8`

## Deployment

- **Frontend → Vercel.** Set the root directory to `frontend/` and add the `NEXT_PUBLIC_*` variables.
- **Backend → any long-running Python host** (Railway, Render, Fly.io, a VM). Use `backend/Dockerfile`. Crawlers and the scheduler need a persistent process; don't run them on serverless functions. Run **one** instance while the in-process scheduler and rate limiter are in use (see Scaling).
- **Supabase → hosted.** Enable point-in-time recovery or scheduled backups.

## Environment variables

| Variable | Where | Secret |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | frontend | no (RLS protects data) |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SITE_URL` | frontend | no |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | backend | **yes** |
| `GEMINI_API_KEY` | backend | **yes** |
| `DATABASE_URL` | backend (optional, unused in V1) | **yes** |
| `FIRECRAWL_API_KEY` | backend (optional) | **yes** |
| `SMTP_*`, `TELEGRAM_BOT_TOKEN`, `WHATSAPP_*` | backend (optional) | **yes** |
| `JOB_*_MINUTES` | backend | no. Scheduler intervals, all configurable |

Secrets are never sent to the browser, logged (`logging_utils.redact`), or returned by the API. `.env` files are git-ignored.

## Key design decisions

- **Gemini never does deterministic work.** Dates, eligibility, filtering, dedup, permissions and scoring are plain Python. Gemini handles classification, extraction, interpretation and conversation.
- **Never trust raw AI output.** Every response is parsed into a Pydantic model (one automatic repair attempt), then business-validated (`processing/normalize.py`) before insertion.
- **Accurate + incomplete over complete + fabricated.** Unknown prize → `null`; no published evidence → competitiveness `Unknown` with no score; applicant counts are never estimated.
- **Match score = alignment, not odds.** Hard eligibility blockers (age, nationality, academic level, CGPA, passed deadline) cap the score at 25.
- **Cost control.** Pages are cleaned (nav/footer stripped, duplicate lines removed) and relevance-scored before AI. Unchanged pages (same URL + content hash) are never reprocessed. Identical content is reused. A cheap light-model classification gate runs before full extraction, and only the densest section is sent. Every call is logged in `ai_usage_log`.
- **Crawler choice per source.** `auto` → Playwright for JS sites, Scrapy for large static sites, Crawlee for medium sites, BeautifulSoup for small ones. BeautifulSoup and Firecrawl are fallbacks. User-submitted URLs only ever go through the SSRF-hardened BeautifulSoup fetcher.
- **Respectful crawling.** robots.txt is honoured, requests are rate-limited per domain, the user agent is identifiable, and anti-bot challenges are skipped, never bypassed.
- **SSRF protection.** http(s) only, no credentials, standard ports only, DNS-resolved IPs must be public, and redirects are re-validated on every hop. Playwright subrequests are validated too.
- **Provider abstraction.** `app/ai/provider.py` defines the interface. A second provider, or extra *authorized* Gemini keys, can be added in `get_ai()`.

## Scaling path

- Replace APScheduler with a queue (e.g. Redis + RQ/Celery, or Cloud Tasks). Job bodies in `app/jobs.py` are already independent functions.
- Move rate limiting to Redis before running more than one backend instance.
- Add pgvector embeddings for semantic matching and duplicate detection once the dataset grows.

## Testing

- `backend/tests`: schema validation, normalization, dedup, matching/eligibility, deadlines, verification, competitiveness, NL search, URL canonicalization, content cleaning, SSRF.
- `frontend/src/__tests__`: opportunity card, filters → query mapping, NL-filter mapping, formatting.
