-- =====================================================================
-- RayneOps Hub 2.0 — Phase 2 schema additions
-- Search spec versioning, monitor runner columns, notifications,
-- agent task metadata, memory source_task_id.
-- Run after 0003_workspaces_agents_monitors.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- monitors: additional columns for the Phase 2 runner
-- ---------------------------------------------------------------------

alter table public.monitors
  add column if not exists consecutive_failures int not null default 0,
  add column if not exists pause_reason         text,
  add column if not exists last_results_count   int not null default 0;

-- ---------------------------------------------------------------------
-- monitor_runs: results_found column (runner uses this field)
-- ---------------------------------------------------------------------

alter table public.monitor_runs
  add column if not exists results_found int not null default 0;

-- ---------------------------------------------------------------------
-- saved_searches: store serialized SearchSpec for saved and monitor use
-- ---------------------------------------------------------------------

create table if not exists public.saved_searches (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete set null,
  name         text not null,
  spec         jsonb not null default '{}',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists saved_searches_user_idx on public.saved_searches(user_id);

create trigger saved_searches_updated_at before update on public.saved_searches
  for each row execute function public.set_updated_at();

alter table public.saved_searches enable row level security;
create policy "saved_searches_own" on public.saved_searches using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- notifications: in-app notification delivery
-- ---------------------------------------------------------------------

create table if not exists public.notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  kind         text not null,               -- monitor_new_matches | deadline_reminder | system
  title        text not null,
  body         text,
  link         text,
  metadata     jsonb not null default '{}',
  is_read      boolean not null default false,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists notifications_user_unread_idx on public.notifications(user_id, is_read, created_at desc);

alter table public.notifications enable row level security;
create policy "notifications_own" on public.notifications using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- agent_tasks: metadata column for spec payloads from live_search
-- ---------------------------------------------------------------------

alter table public.agent_tasks
  add column if not exists metadata jsonb not null default '{}';

-- ---------------------------------------------------------------------
-- memory_records: source_task_id for eligibility result linking
-- ---------------------------------------------------------------------

alter table public.memory_records
  add column if not exists source_task_id uuid references public.agent_tasks(id) on delete set null;

-- ---------------------------------------------------------------------
-- memory_kind: add eligibility_result value if not present
-- (idempotent: ALTER TYPE ADD VALUE is safe to run multiple times in PG 14+)
-- ---------------------------------------------------------------------

do $$ begin
  alter type public.memory_kind add value if not exists 'eligibility_result';
exception when duplicate_object then null;
end $$;
