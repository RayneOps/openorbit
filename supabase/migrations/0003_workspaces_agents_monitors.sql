-- =====================================================================
-- RayneOps Hub 2.0 — Phase 1 schema additions
-- Multi-workspace architecture, agent tasks, monitors, memory records.
-- Run after 0001_init.sql and 0002_functions.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------

create type public.workspace_kind as enum (
  'personal', 'startup', 'project', 'research', 'organization', 'nonprofit'
);

create type public.workspace_role as enum ('owner', 'admin', 'editor', 'viewer');

create type public.agent_task_status as enum (
  'queued', 'planning', 'running', 'waiting_approval', 'paused',
  'completed', 'failed', 'cancelled'
);

create type public.agent_task_step_status as enum (
  'pending', 'running', 'completed', 'failed', 'skipped'
);

create type public.monitor_status as enum ('active', 'paused', 'error', 'deleted');

create type public.monitor_frequency as enum ('hourly', 'daily', 'weekly', 'custom');

create type public.memory_kind as enum (
  'user_fact', 'document', 'previous_answer', 'preference',
  'project_fact', 'workspace_fact', 'agent_context', 'opportunity_evidence'
);

-- ---------------------------------------------------------------------
-- Workspaces
-- Workspaces provide isolated contexts for personal, startup, or
-- project work. A user always has a personal workspace auto-created.
-- ---------------------------------------------------------------------

create table public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  kind        public.workspace_kind not null default 'personal',
  name        text not null,
  slug        text,
  description text,
  -- Personal workspace fields
  profile_id  uuid references public.profiles(id) on delete set null,
  -- Project workspace fields
  project_id  uuid references public.projects(id) on delete set null,
  -- Additional structured data (startup fields, org fields, etc.)
  metadata    jsonb not null default '{}',
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index workspaces_owner_default_idx on public.workspaces(owner_id)
  where is_default = true;
create index workspaces_owner_idx on public.workspaces(owner_id);
create index workspaces_project_idx on public.workspaces(project_id) where project_id is not null;

create trigger workspaces_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();

-- Members (future multi-member workspaces)
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         public.workspace_role not null default 'viewer',
  invited_at   timestamptz not null default now(),
  joined_at    timestamptz,
  primary key (workspace_id, user_id)
);

-- Auto-create a personal workspace when a profile is created.
create or replace function public.create_default_workspace()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.workspaces (owner_id, kind, name, profile_id, is_default)
  values (new.id, 'personal', coalesce(new.full_name, 'Personal'), new.id, true);
  return new;
end $$;

-- Note: the trigger on profiles needs to fire after handle_new_user.
-- Attach it to profiles insert, not auth.users.
create trigger profiles_create_workspace after insert on public.profiles
  for each row execute function public.create_default_workspace();

-- RLS
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

create policy "workspace_select" on public.workspaces for select using (
  owner_id = auth.uid()
  or exists (select 1 from public.workspace_members m
             where m.workspace_id = workspaces.id and m.user_id = auth.uid())
);
create policy "workspace_insert" on public.workspaces for insert with check (owner_id = auth.uid());
create policy "workspace_update" on public.workspaces for update using (owner_id = auth.uid());
create policy "workspace_delete" on public.workspaces for delete using (owner_id = auth.uid());

create policy "workspace_members_select" on public.workspace_members for select using (
  user_id = auth.uid()
  or exists (select 1 from public.workspaces w
             where w.id = workspace_members.workspace_id and w.owner_id = auth.uid())
);

-- ---------------------------------------------------------------------
-- Agent Tasks
-- Durable records of multi-agent workflows. Each task has a sequence
-- of steps, tool call logs, approval states, and a final output.
-- ---------------------------------------------------------------------

create table public.agent_tasks (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  workspace_id     uuid references public.workspaces(id) on delete set null,
  title            text not null,
  instructions     text not null,   -- the user's natural-language request
  status           public.agent_task_status not null default 'queued',
  agents_involved  text[] not null default '{}',  -- logical agent names
  progress_summary text,            -- current step description for the UI
  output           jsonb,           -- structured final result
  error            text,
  -- Resource tracking
  tokens_used      int,
  tool_calls_count int not null default 0,
  -- Approval workflow
  requires_approval        boolean not null default false,
  approval_prompt          text,    -- what the user needs to approve
  approval_payload         jsonb,   -- data for the approval action
  approved_at              timestamptz,
  approved_by              uuid references auth.users(id),
  -- Lifecycle
  queued_at    timestamptz not null default now(),
  started_at   timestamptz,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index agent_tasks_user_idx on public.agent_tasks(user_id, created_at desc);
create index agent_tasks_workspace_idx on public.agent_tasks(workspace_id) where workspace_id is not null;
create index agent_tasks_status_idx on public.agent_tasks(status) where status not in ('completed', 'cancelled');

create trigger agent_tasks_updated_at before update on public.agent_tasks
  for each row execute function public.set_updated_at();

-- Individual steps within a task (for detailed progress and audit)
create table public.agent_task_steps (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.agent_tasks(id) on delete cascade,
  step_index  int not null,
  agent_name  text not null,
  action      text not null,   -- what this step did
  status      public.agent_task_step_status not null default 'pending',
  input       jsonb,
  output      jsonb,
  error       text,
  tokens_used int,
  started_at  timestamptz,
  completed_at timestamptz,
  created_at  timestamptz not null default now()
);

create index agent_task_steps_task_idx on public.agent_task_steps(task_id, step_index);

-- Tool call log (every external call made by an agent)
create table public.agent_tool_calls (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.agent_tasks(id) on delete cascade,
  step_id     uuid references public.agent_task_steps(id) on delete cascade,
  agent_name  text not null,
  tool_name   text not null,
  args        jsonb,
  result      jsonb,
  error       text,
  duration_ms int,
  called_at   timestamptz not null default now()
);

create index agent_tool_calls_task_idx on public.agent_tool_calls(task_id, called_at desc);

-- RLS
alter table public.agent_tasks enable row level security;
alter table public.agent_task_steps enable row level security;
alter table public.agent_tool_calls enable row level security;

create policy "agent_tasks_own" on public.agent_tasks using (user_id = auth.uid());
create policy "agent_task_steps_own" on public.agent_task_steps using (
  exists (select 1 from public.agent_tasks t where t.id = agent_task_steps.task_id and t.user_id = auth.uid())
);
create policy "agent_tool_calls_own" on public.agent_tool_calls using (
  exists (select 1 from public.agent_tasks t where t.id = agent_tool_calls.task_id and t.user_id = auth.uid())
);

-- ---------------------------------------------------------------------
-- Monitors
-- Persistent search specifications that run on a schedule and notify
-- users when new matching opportunities are found.
-- ---------------------------------------------------------------------

create table public.monitors (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  workspace_id    uuid references public.workspaces(id) on delete set null,
  name            text not null,
  description     text,
  -- The search specification (structured, from the structured search builder)
  search_spec     jsonb not null default '{}',
  -- Natural-language instructions that produced search_spec
  instructions    text,
  status          public.monitor_status not null default 'active',
  frequency       public.monitor_frequency not null default 'daily',
  custom_cron     text,      -- only used when frequency = 'custom'
  -- Run tracking
  last_run_at     timestamptz,
  next_run_at     timestamptz,
  last_run_status text,      -- 'success' | 'error' | null
  last_error      text,
  total_runs      int not null default 0,
  total_matches   int not null default 0,
  new_since_last  int not null default 0,
  -- Notification preferences
  notify_email    boolean not null default true,
  notify_in_app   boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index monitors_user_idx on public.monitors(user_id);
create index monitors_next_run_idx on public.monitors(next_run_at) where status = 'active';

create trigger monitors_updated_at before update on public.monitors
  for each row execute function public.set_updated_at();

-- Monitor run history
create table public.monitor_runs (
  id              uuid primary key default gen_random_uuid(),
  monitor_id      uuid not null references public.monitors(id) on delete cascade,
  started_at      timestamptz not null default now(),
  completed_at    timestamptz,
  status          text not null default 'running',  -- running | success | error
  opportunities_checked int not null default 0,
  new_matches     int not null default 0,
  changed_matches int not null default 0,
  error           text,
  agent_task_id   uuid references public.agent_tasks(id)
);

create index monitor_runs_monitor_idx on public.monitor_runs(monitor_id, started_at desc);

-- Monitor matches (opportunities found by this monitor)
create table public.monitor_matches (
  id               uuid primary key default gen_random_uuid(),
  monitor_id       uuid not null references public.monitors(id) on delete cascade,
  opportunity_id   uuid not null references public.opportunities(id) on delete cascade,
  run_id           uuid references public.monitor_runs(id) on delete set null,
  first_seen_at    timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  is_new           boolean not null default true,
  change_summary   text,   -- e.g. "Deadline extended to Jan 2026"
  unique (monitor_id, opportunity_id)
);

create index monitor_matches_monitor_idx on public.monitor_matches(monitor_id, first_seen_at desc);

-- RLS
alter table public.monitors enable row level security;
alter table public.monitor_runs enable row level security;
alter table public.monitor_matches enable row level security;

create policy "monitors_own" on public.monitors using (user_id = auth.uid());
create policy "monitor_runs_own" on public.monitor_runs using (
  exists (select 1 from public.monitors m where m.id = monitor_runs.monitor_id and m.user_id = auth.uid())
);
create policy "monitor_matches_own" on public.monitor_matches using (
  exists (select 1 from public.monitors m where m.id = monitor_matches.monitor_id and m.user_id = auth.uid())
);

-- ---------------------------------------------------------------------
-- Memory records
-- Persistent, workspace-scoped memory used by agents. Every important
-- fact about a user, project, or workspace that agents may retrieve.
-- ---------------------------------------------------------------------

create table public.memory_records (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  workspace_id  uuid references public.workspaces(id) on delete cascade,
  kind          public.memory_kind not null,
  title         text not null,
  content       text not null,
  -- Evidence and provenance
  source        text,          -- where this fact came from
  source_url    text,
  confidence    numeric(3,2),  -- 0.0–1.0
  verified      boolean not null default false,
  verified_at   timestamptz,
  -- Metadata
  tags          text[] not null default '{}',
  metadata      jsonb not null default '{}',
  -- Lifecycle
  active        boolean not null default true,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index memory_records_user_idx on public.memory_records(user_id, kind);
create index memory_records_workspace_idx on public.memory_records(workspace_id) where workspace_id is not null;
create index memory_records_kind_idx on public.memory_records(user_id, kind, active);

create trigger memory_records_updated_at before update on public.memory_records
  for each row execute function public.set_updated_at();

-- RLS
alter table public.memory_records enable row level security;

create policy "memory_records_own" on public.memory_records using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Saved searches (structured search specifications)
-- Users can save, duplicate, and rerun structured search queries, or
-- convert them into monitors.
-- ---------------------------------------------------------------------

create table public.saved_searches (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete set null,
  name         text not null,
  instructions text,         -- original natural language
  search_spec  jsonb not null default '{}',
  last_run_at  timestamptz,
  result_count int,
  monitor_id   uuid references public.monitors(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index saved_searches_user_idx on public.saved_searches(user_id);

alter table public.saved_searches enable row level security;
create policy "saved_searches_own" on public.saved_searches using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Application questions & answers (Phase 3 foundation)
-- ---------------------------------------------------------------------

create table public.application_questions (
  id               uuid primary key default gen_random_uuid(),
  application_id   uuid not null references public.applications(id) on delete cascade,
  question_text    text not null,
  field_type       text not null default 'text',  -- text | textarea | file | select | checkbox | date
  word_limit       int,
  char_limit       int,
  required         boolean not null default true,
  order_index      int not null default 0,
  extracted_at     timestamptz not null default now(),
  source_url       text,
  created_at       timestamptz not null default now()
);

create index application_questions_app_idx on public.application_questions(application_id, order_index);

create table public.application_answers (
  id              uuid primary key default gen_random_uuid(),
  question_id     uuid not null references public.application_questions(id) on delete cascade,
  application_id  uuid not null references public.applications(id) on delete cascade,
  content         text not null,
  version         int not null default 1,
  -- Approval workflow
  approved        boolean not null default false,
  approved_at     timestamptz,
  -- Provenance
  generated_by    text,   -- 'ai' | 'user' | 'edited'
  generation_notes text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index application_answers_question_idx on public.application_answers(question_id);
create index application_answers_app_idx on public.application_answers(application_id);

-- Version history for answers
create table public.application_answer_versions (
  id          uuid primary key default gen_random_uuid(),
  answer_id   uuid not null references public.application_answers(id) on delete cascade,
  version     int not null,
  content     text not null,
  saved_at    timestamptz not null default now(),
  saved_by    text  -- 'ai' | 'user'
);

alter table public.application_questions enable row level security;
alter table public.application_answers enable row level security;
alter table public.application_answer_versions enable row level security;

create policy "app_questions_own" on public.application_questions using (
  exists (select 1 from public.applications a where a.id = application_questions.application_id and a.user_id = auth.uid())
);
create policy "app_answers_own" on public.application_answers using (
  exists (select 1 from public.applications a where a.id = application_answers.application_id and a.user_id = auth.uid())
);
create policy "app_answer_versions_own" on public.application_answer_versions using (
  exists (
    select 1 from public.application_answers ans
    join public.applications a on a.id = ans.application_id
    where ans.id = application_answer_versions.answer_id and a.user_id = auth.uid()
  )
);
