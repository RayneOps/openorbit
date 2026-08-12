# apps/worker (Phase 5+ — not yet implemented)

This is the reserved location for the ingestion/extraction worker service
described in the product spec (§22–§26, §65 Phase 5–6): source crawling, AI
extraction, verification, deduplication and search indexing, running as a
BullMQ consumer against Redis — separate from both `apps/web` (frontend) and
`apps/api` (product API), so ingestion load never affects user-facing
requests.

**Status:** architecture reserved, not built. Building a responsible crawler
(robots.txt compliance, rate limiting, source registry, AI extraction with
confidence scoring) is a substantial project on its own — see
`docs/ARCHITECTURE.md` → "Phases not yet built" for the intended design
before starting implementation here.

Planned structure:

```text
apps/worker/
  src/
    jobs/           # BullMQ job definitions (crawl, extract, verify, dedupe, index)
    ingestion/       # Fetcher + Source registry integration
    extraction/       # Cheerio/Playwright/Readability content extraction
    verification/     # Verification-state computation
```

Until this exists, opportunities are added via direct database writes (see
`packages/db/prisma/seed.ts` for the pattern) or a future admin UI (Phase 4).
