# Architecture

## Why this shape

The product spec calls for a platform where frontend and backend scale and
deploy independently, and where "opportunity intelligence" — evidence,
verification, confidence — is a first-class part of the data model, not an
afterthought bolted onto a title/description/link table. Two decisions
follow from that:

1. **Frontend and backend are separate apps that only share a contract, not
   code.** `apps/web` (Next.js) never imports Prisma or reaches the database.
   It calls `apps/api` (Express) over HTTP through a single typed client
   (`apps/web/lib/api.ts`). `apps/api` never renders UI. `packages/types` is
   the contract between them — change a response shape there first, then
   update both sides.
2. **Every opportunity fact can carry provenance.** The schema doesn't just
   store `fundingStatus: "FULLY_FUNDED"` — it can attach an
   `OpportunityEvidence` row citing the source URL, an excerpt, and a
   confidence level. The UI's "Source & evidence" panel and the
   `VERIFIED` / `NEEDS_REVIEW` badges exist because the schema supports
   this, not as UI decoration on top of a flatter model.

## Monorepo layout

```text
Opportunities/
  apps/
    web/      Next.js 14 App Router frontend
    api/      Express REST API
    worker/   Reserved for Phase 5 ingestion — see apps/worker/README.md
  packages/
    db/       Prisma schema + client + seed (single source of truth for storage)
    types/    Hand-written shared TS types — the web/api contract
    config/   Centralized branding + theme tokens
  docs/
```

pnpm workspaces link `packages/*` into both apps via `workspace:*`.

## Type contract

`packages/types/index.ts` enums (e.g. `OPPORTUNITY_TYPES`, `FeeStatus`) are
hand-copied from `packages/db/prisma/schema.prisma`'s string fields. Prisma
enums aren't used in the schema itself — SQLite's Prisma connector has
historically had rougher edges with native enums, so opportunity fields
like `type`, `feeStatus`, `verificationStatus` are stored as validated
strings and typed at the boundary (Zod in `apps/api/src/validation`, TS
unions in `packages/types`). If a value is added to one, add it to the other
— there's no build-time check linking them, so mismatches must be caught at
review time.

## Database

**Local dev uses SQLite** — zero external services, `pnpm db:migrate` just
works. This was a pragmatic call, not a rejection of the spec's Postgres
preference: this environment has no Postgres/Docker available, and SQLite
via Prisma is schema-compatible enough that switching later is a config
change, not a rewrite.

To move to Postgres for production:

1. In `packages/db/prisma/schema.prisma`, change `provider = "sqlite"` to
   `provider = "postgresql"`.
2. Set `DATABASE_URL` to a Postgres connection string in every `.env` that
   defines it (`packages/db/.env`, `apps/api/.env`).
3. Re-run `pnpm db:generate && pnpm db:migrate`.
4. Full-text search and trigram matching (spec §27) are Postgres-only —
   `apps/api/src/services/opportunityService.ts`'s `q` filter currently uses
   Prisma's basic `contains`, which works on both providers but isn't
   ranked. Swap it for `to_tsvector`/`pg_trgm` raw queries (or an
   `ILIKE`-based `mode: "insensitive"`, unavailable on SQLite) once on
   Postgres. The `SearchService`-style abstraction the spec asks for is
   currently just `opportunityService.ts`; if a dedicated search engine
   (Meilisearch/Typesense) is added later, that's the file to wrap.

### Evidence model

```text
Opportunity 1---* OpportunityEvidence
  fieldName    e.g. "fundingStatus", "applicationDeadline"
  sourceUrl, sourceLabel
  excerpt      short only — never full copyrighted source text
  confidence   HIGH | MEDIUM | LOW | UNKNOWN
  verifiedAt
```

This is deliberately per-field, not per-opportunity, so a record can be
"funding confirmed, high confidence" while "eligibility unconfirmed, needs
review" at the same time. The detail page's Evidence panel and the
`completenessScore` are both downstream of this table.

### Never-infer rule

`feeStatus`, `fundingStatus`, and every `OpportunityCoverageItem.status` default
to `"UNKNOWN"` at the schema level, not `"FREE"`/`"NOT_COVERED"`. The seed
data intentionally includes an `UNKNOWN`-heavy record
(`civic-ventures-accelerator-demo`) and a record where `travel` is explicitly
`NOT_COVERED` (not just unknown) to exercise all three states — see
`packages/db/prisma/seed.ts`.

## What's built vs. architected

| Phase (per spec §65) | Status |
|---|---|
| 1 — Foundation | **Built.** Monorepo, Next.js, Express, Prisma/SQLite, Tailwind theme, env config. |
| 2 — Opportunity core | **Built.** Full schema, search/filter/sort/pagination, detail page with every section from spec §8 (eligibility, coverage, benefits, timeline, application steps, materials, evidence, winners, score). |
| 3 — User system | **Schema only.** `User`, `Profile`, `SavedOpportunity` models exist; no auth, no session, no working save/track UI wiring (`SaveButton` is a local-only toggle with a comment marking the integration point). |
| 4 — Admin | **Not started.** No `/admin` routes or role enforcement. |
| 5 — Data ingestion | **Not started.** `apps/worker` is a placeholder folder with its intended structure documented, no code. |
| 6 — AI extraction | **Not started.** No `AIProvider` abstraction yet — don't build one speculatively before an ingestion pipeline exists to call it. |
| 7 — Intelligence (matching, comparison) | **Partially schema-ready.** `opportunityScore` + `OpportunityScoreFactor` (explainable score) and `completenessScore` are implemented server-side and shown in the UI. Profile-based matching and comparison views are not built (no `Profile` UI, no compare page). |
| 8 — Notifications | **Not started.** |
| 9 — Production hardening | **Partial.** Helmet, CORS allowlist, rate limiting, Zod validation everywhere external data enters `apps/api`, structured error handling, sitemap/robots. No Docker image, no CI, no monitoring integration. |

Building 3–9 fully in one pass would mean shipping auth, an admin panel,
and a scraper against nothing but demo data — none of it verifiable end to
end without real accounts or real sources. Phases 1–2 are complete and
tested by actually running the app; the rest is deliberately sequenced
next, following the schema and folder seams already in place (`User`/
`Profile`/`SavedOpportunity` models, `Source`/`IngestionJob`-shaped worker
folder, `OpportunityScoreFactor` weighting) so nothing here needs to be
undone to build them.

## Design system

The spec asks for shadcn/ui. Rather than pulling the shadcn CLI and its
Radix dependency tree into a from-scratch project, `apps/web/components/ui`
hand-implements the same pattern shadcn uses — `class-variance-authority`
for variants, `tailwind-merge`/`clsx` via a `cn()` helper, unstyled-by-default
primitives (`Button`, `Badge`, `Card`) composed by feature components. This
is easy to migrate to real shadcn components later since the API shape
(`variant`, `size` props, `cn()`) matches.

Theme tokens live in `packages/config/index.ts` (`theme.colors`) and are
mirrored in `apps/web/tailwind.config.ts` (Tailwind's config loader runs
outside the Next.js module graph, so it can't import the package directly —
keep the two in sync on change) and `apps/web/app/globals.css`. The palette
is dark blue/black, matched to `Rayne/index.html` (the portfolio site):
`background #0a0f18`, `surface #111c2e`, `primary #135bec`, `accent
(neon-cyan) #00f2ff`.

## Security notes

- All external input to `apps/api` is validated with Zod
  (`apps/api/src/validation`) before touching Prisma.
- Prisma parameterizes queries — no raw SQL string interpolation anywhere in
  the current codebase.
- `helmet()`, a CORS allowlist (`CORS_ORIGIN`), and a 120 req/min rate
  limiter are applied to all `/api` routes in `apps/api/src/app.ts`.
- The error handler never returns stack traces or internals to the client.
- No secrets are committed; `.env` files are gitignored, `.env.example`
  files hold placeholders only.
- Auth, RBAC (`USER`/`EDITOR`/`ADMIN`/`SUPER_ADMIN` — see `packages/types`),
  and admin-route protection are not implemented yet — don't expose
  `apps/api` to the public internet as-is; there is currently no write
  endpoint that isn't either public-by-design (`POST /api/reports`) or
  unimplemented.
