# Rayne Opportunities

> Discover opportunities. Build your future.

A global opportunity intelligence platform — fellowships, hackathons,
scholarships, grants, accelerators and more, turned into structured,
decision-ready profiles instead of bare listings. See
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full design and what's
built vs. planned.

The product name, tagline and color theme are all centralized in
[`packages/config`](packages/config/index.ts) — nothing else hard-codes
branding.

## Stack

| Layer | Tech |
|---|---|
| Frontend (`apps/web`) | Next.js (App Router) · TypeScript · Tailwind CSS |
| Backend API (`apps/api`) | Express · TypeScript · Zod validation |
| Database (`packages/db`) | Prisma ORM · SQLite in dev, Postgres-ready |
| Shared contracts (`packages/types`) | Hand-written TS types shared by both apps |
| Branding (`packages/config`) | Centralized name/tagline/theme tokens |

Frontend and backend are **two separate processes** that only talk over
HTTP — `apps/web` never imports Prisma or touches the database directly, it
only calls `apps/api` through [`lib/api.ts`](apps/web/lib/api.ts).

## Prerequisites

- Node.js ≥ 18.18
- pnpm (`npm i -g pnpm`)

No Postgres, Redis or Docker required for local development — the database
is a local SQLite file created automatically.

## Setup

```bash
pnpm install

# copy env files (defaults already work for local dev)
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
cp packages/db/.env.example packages/db/.env   # if present, else create with:
#   DATABASE_URL="file:./dev.db"

pnpm db:generate     # generate the Prisma client
pnpm db:migrate       # create the SQLite schema
pnpm db:seed          # load demo data (all clearly marked isDemo: true)
```

## Development

Run both apps (from the repo root):

```bash
pnpm dev:api     # http://localhost:4000
pnpm dev:web     # http://localhost:3000
```

(`pnpm dev` runs both in parallel if you prefer a single command.)

Visit `http://localhost:3000`. Confirm the API directly with:

```bash
curl http://localhost:4000/api/health
curl http://localhost:4000/api/opportunities
```

## Scripts

| Command | Description |
|---|---|
| `pnpm dev:web` / `pnpm dev:api` | Start each app in dev mode |
| `pnpm build` | Production build of both apps |
| `pnpm db:generate` | Regenerate the Prisma client after a schema change |
| `pnpm db:migrate` | Apply a new migration (SQLite locally) |
| `pnpm db:seed` | Reload demo data |
| `pnpm db:studio` | Open Prisma Studio to inspect the database |

## Project structure

```text
Opportunities/
  apps/
    web/        Next.js frontend — UI only, talks to apps/api over HTTP
    api/        Express backend — REST API, Prisma, validation
    worker/     Reserved for Phase 5 ingestion (not yet implemented)
  packages/
    db/         Prisma schema, client, seed script
    types/      Shared TS types/DTOs (the frontend/backend contract)
    config/     Centralized branding + theme tokens
  docs/
    ARCHITECTURE.md
```

## Status

This build implements **Phase 1 (Foundation) and Phase 2 (Opportunity
Core)** end-to-end and real: search, filters, opportunity detail pages,
evidence/verification display, organizations, reporting. Accounts,
personalized matching, admin, and automated ingestion are **architected in
the schema and folder layout but not yet built** — see
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for what's next and why each
phase was sequenced this way.
