-- =====================================================================
-- RayneOps Hub — initial schema
-- Crawlers discover. Gemini understands. The backend validates.
-- Supabase stores. The matching engine personalizes. The dashboard presents.
-- =====================================================================

create extension if not exists pg_trgm;
create extension if not exists "uuid-ossp";

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.user_role as enum ('admin', 'member');

create type public.opportunity_scope as enum ('Country', 'Continental', 'International');

create type public.opportunity_format as enum ('Online', 'In-person', 'Hybrid');

create type public.opportunity_status as enum (
  'discovered', 'processing', 'verified', 'published', 'expired', 'rejected', 'needs_review'
);

create type public.competitiveness_level as enum ('Low', 'Moderate', 'High', 'Very High', 'Unknown');

create type public.application_status as enum (
  'Interested', 'Planning', 'Preparing', 'Applied', 'Shortlisted', 'Rejected', 'Won', 'Withdrawn'
);

create type public.raw_page_status as enum (
  'pending', 'processing', 'processed', 'rejected', 'duplicate', 'failed'
);

create type public.submission_status as enum (
  'pending', 'processing', 'needs_review', 'approved', 'rejected', 'duplicate', 'failed'
);

create type public.crawler_type as enum (
  'auto', 'scrapy', 'crawlee', 'playwright', 'firecrawl', 'beautifulsoup'
);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'member',
  email text,
  full_name text,
  date_of_birth date,
  nationality text,
  country text,
  region text,
  city text,
  -- education
  institution text,
  field_of_study text,
  academic_level text,          -- e.g. 'Undergraduate', 'Postgraduate', 'Graduate', 'PhD', 'High school'
  cgpa numeric(4,2),
  cgpa_scale numeric(4,2) default 5.0,
  graduation_year int,
  -- professional
  skills text[] not null default '{}',
  programming_languages text[] not null default '{}',
  certifications jsonb not null default '[]',
  work_experience jsonb not null default '[]',
  volunteer_experience jsonb not null default '[]',
  awards jsonb not null default '[]',
  leadership_experience jsonb not null default '[]',
  -- online presence
  github_url text,
  linkedin_url text,
  portfolio_url text,
  twitter_url text,
  other_links jsonb not null default '[]',
  -- interests, described naturally
  interests text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Members cannot promote themselves.
create or replace function public.protect_profile_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'Only admins can change roles';
  end if;
  return new;
end $$;

create trigger profiles_protect_role before update on public.profiles
  for each row execute function public.protect_profile_role();

-- Create a profile row for every new auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', null));
  insert into public.notification_preferences (user_id) values (new.id);
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Projects
-- ---------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  problem text,
  solution text,
  target_users text,
  industry text[] not null default '{}',
  stage text,                  -- 'Idea', 'Prototype', 'MVP', 'Early traction', 'Growth', 'Scale'
  technologies text[] not null default '{}',
  stack text,
  team_size int,
  location text,
  country text,
  users int,
  revenue text,
  funding text,
  project_url text,
  github_url text,
  demo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_idx on public.projects(user_id);
create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Categories (admin-manageable)
-- ---------------------------------------------------------------------
create table public.opportunity_categories (
  name text primary key,
  slug text unique not null,
  description text,
  sort_order int not null default 0,
  active boolean not null default true
);

insert into public.opportunity_categories (name, slug, sort_order) values
  ('Scholarships', 'scholarships', 1),
  ('Fellowships', 'fellowships', 2),
  ('Grants', 'grants', 3),
  ('Hackathons', 'hackathons', 4),
  ('Pitch Competitions', 'pitch-competitions', 5),
  ('Innovation Competitions', 'innovation-competitions', 6),
  ('Startup Competitions', 'startup-competitions', 7),
  ('Business Challenges', 'business-challenges', 8),
  ('Incubators', 'incubators', 9),
  ('Accelerators', 'accelerators', 10),
  ('Bootcamps', 'bootcamps', 11),
  ('Training Programs', 'training-programs', 12),
  ('Conferences', 'conferences', 13),
  ('Summits', 'summits', 14),
  ('Awards', 'awards', 15),
  ('Internships', 'internships', 16),
  ('Volunteering', 'volunteering', 17),
  ('Research Opportunities', 'research-opportunities', 18),
  ('Entrepreneurship Programs', 'entrepreneurship-programs', 19),
  ('Exchange Programs', 'exchange-programs', 20);

-- ---------------------------------------------------------------------
-- Sources (crawler registry)
-- ---------------------------------------------------------------------
create table public.sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  base_url text not null unique,
  source_type text not null default 'other',  -- university, government, foundation, ngo, hackathon_platform, ...
  crawler_type public.crawler_type not null default 'auto',
  requires_js boolean not null default false,
  priority text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  enabled boolean not null default true,
  trusted boolean not null default false,       -- trusted sources may auto-publish high-confidence results
  crawl_frequency_hours int,                    -- null => use priority default from backend config
  max_pages int not null default 25,
  link_patterns text[] not null default '{}',   -- optional regexes for links to follow
  last_crawled timestamptz,
  next_crawl timestamptz,
  robots_status text not null default 'unknown', -- unknown | allowed | disallowed | error
  status text not null default 'idle',           -- idle | running | ok | error | disabled
  last_error text,
  consecutive_failures int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger sources_updated_at before update on public.sources
  for each row execute function public.set_updated_at();

create table public.crawl_runs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.sources(id) on delete cascade,
  discovery_query text,
  crawler text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running',  -- running | success | partial | failed
  pages_discovered int not null default 0,
  pages_queued int not null default 0,
  opportunities_found int not null default 0,
  error text
);
create index crawl_runs_source_idx on public.crawl_runs(source_id, started_at desc);

-- Search-based discovery queries
create table public.discovery_queries (
  id uuid primary key default gen_random_uuid(),
  query text not null unique,
  enabled boolean not null default true,
  last_run timestamptz,
  results_last_run int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Opportunities
-- ---------------------------------------------------------------------
create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  description text,
  short_description text,
  type text not null references public.opportunity_categories(name) on update cascade,
  subtype text,
  scope public.opportunity_scope,
  country text,
  continent text,
  location text,
  format public.opportunity_format,
  organizer text,
  organizer_url text,
  official_url text,
  application_url text,
  deadline timestamptz,
  deadline_text text,            -- the deadline as written on the source (traceability)
  start_date date,
  end_date date,
  application_fee numeric,       -- null = unknown, 0 = free
  currency text,
  prize text,
  prize_amount_usd numeric,      -- only when explicitly stated; never estimated
  funding text,
  eligibility text[] not null default '{}',
  age_requirement text,
  min_age int,
  max_age int,
  education_requirement text,
  academic_levels text[] not null default '{}',
  nationality_requirement text,
  eligible_countries text[] not null default '{}',   -- empty = not restricted / unknown
  eligible_continents text[] not null default '{}',
  experience_requirement text,
  team_requirement text,
  min_team_size int,
  max_team_size int,
  project_stage text[] not null default '{}',
  skills text[] not null default '{}',
  technologies text[] not null default '{}',
  industry text[] not null default '{}',
  themes text[] not null default '{}',
  benefits text[] not null default '{}',
  requirements text[] not null default '{}',
  application_process text,
  selection_stages text[] not null default '{}',
  judging_criteria text[] not null default '{}',
  previous_winner_information text,
  previous_winners_url text,
  competition_edition text,
  edition_number int,
  first_edition_year int,
  published_applicant_count int,
  published_finalist_count int,
  published_winner_count int,
  competitiveness_score int check (competitiveness_score between 0 and 100),
  competitiveness_level public.competitiveness_level not null default 'Unknown',
  competitiveness_reasons text[] not null default '{}',
  competitiveness_confidence numeric(3,2),
  source_url text,
  source_name text,
  source_type text,
  source_id uuid references public.sources(id) on delete set null,
  canonical_url text,
  fingerprint text,
  content_hash text,
  merged_into uuid references public.opportunities(id) on delete set null,
  first_discovered_at timestamptz not null default now(),
  last_verified_at timestamptz,
  last_updated_at timestamptz not null default now(),
  status public.opportunity_status not null default 'discovered',
  verification_status text not null default 'unverified',  -- unverified | passed | failed | partial
  verification_notes text[] not null default '{}',
  ai_confidence numeric(3,2),
  is_demo boolean not null default false,
  search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(organizer, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(short_description, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'C')
  ) stored
);

create index opportunities_status_deadline_idx on public.opportunities(status, deadline);
create index opportunities_type_idx on public.opportunities(type);
create index opportunities_scope_idx on public.opportunities(scope);
create index opportunities_country_idx on public.opportunities(country);
create index opportunities_fingerprint_idx on public.opportunities(fingerprint);
create index opportunities_canonical_idx on public.opportunities(canonical_url);
create index opportunities_application_url_idx on public.opportunities(application_url);
create index opportunities_search_idx on public.opportunities using gin(search);
create index opportunities_title_trgm_idx on public.opportunities using gin(title gin_trgm_ops);
create index opportunities_tech_idx on public.opportunities using gin(technologies);
create index opportunities_industry_idx on public.opportunities using gin(industry);
create index opportunities_discovered_idx on public.opportunities(first_discovered_at desc);

-- ---------------------------------------------------------------------
-- Previous winners
-- ---------------------------------------------------------------------
create table public.previous_winners (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  year int,
  edition text,
  winner_name text,
  winner_country text,
  organization text,
  project_name text,
  project_description text,
  industry text[] not null default '{}',
  technologies text[] not null default '{}',
  project_stage text,
  prize text,
  winner_url text,
  source_url text,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);
create index previous_winners_opp_idx on public.previous_winners(opportunity_id, year desc);

-- ---------------------------------------------------------------------
-- Raw crawl content → AI pipeline
-- ---------------------------------------------------------------------
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  url text not null,
  title text,
  short_description text,
  reason text,
  status public.submission_status not null default 'pending',
  opportunity_id uuid references public.opportunities(id) on delete set null,
  review_notes text,
  error text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index submissions_user_idx on public.submissions(user_id, created_at desc);
create index submissions_status_idx on public.submissions(status);
create trigger submissions_updated_at before update on public.submissions
  for each row execute function public.set_updated_at();

create table public.raw_pages (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.sources(id) on delete set null,
  submission_id uuid references public.submissions(id) on delete set null,
  crawl_run_id uuid references public.crawl_runs(id) on delete set null,
  source_url text not null,
  canonical_url text not null,
  source_domain text not null,
  page_title text,
  content text not null,
  content_hash text not null,
  crawler text not null,
  relevance_score numeric not null default 0,
  discovered_at timestamptz not null default now(),
  status public.raw_page_status not null default 'pending',
  attempts int not null default 0,
  error text,
  opportunity_id uuid references public.opportunities(id) on delete set null,
  processed_at timestamptz
);
create index raw_pages_status_idx on public.raw_pages(status, discovered_at);
create index raw_pages_hash_idx on public.raw_pages(content_hash);
create index raw_pages_canonical_idx on public.raw_pages(canonical_url, discovered_at desc);

-- ---------------------------------------------------------------------
-- User activity
-- ---------------------------------------------------------------------
create table public.saved_opportunities (
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  status public.application_status not null default 'Interested',
  notes text,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, opportunity_id)
);
create trigger applications_updated_at before update on public.applications
  for each row execute function public.set_updated_at();

create table public.opportunity_reports (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------
create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_enabled boolean not null default true,
  telegram_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  telegram_chat_id text,
  whatsapp_number text,
  events text[] not null default array[
    'new_match', 'deadline_approaching', 'deadline_changed',
    'opportunity_reopened', 'application_reminder', 'saved_update'
  ],
  min_match_score int not null default 70,
  updated_at timestamptz not null default now()
);
create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event text not null,
  channel text not null,          -- in_app | email | telegram | whatsapp
  title text not null,
  body text not null,
  opportunity_id uuid references public.opportunities(id) on delete cascade,
  dedupe_key text,
  status text not null default 'pending',   -- pending | sent | failed | skipped
  error text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (user_id, channel, dedupe_key)
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);
create index notifications_pending_idx on public.notifications(status) where status = 'pending';

-- ---------------------------------------------------------------------
-- AI advisor
-- ---------------------------------------------------------------------
create table public.advisor_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null default 'find',
  title text,
  project_id uuid references public.projects(id) on delete set null,
  opportunity_id uuid references public.opportunities(id) on delete set null,
  context jsonb not null default '{}',     -- facts the advisor has learned in this conversation
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index advisor_conversations_user_idx on public.advisor_conversations(user_id, updated_at desc);
create trigger advisor_conversations_updated_at before update on public.advisor_conversations
  for each row execute function public.set_updated_at();

create table public.advisor_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.advisor_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  opportunity_ids uuid[] not null default '{}',
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index advisor_messages_conv_idx on public.advisor_messages(conversation_id, created_at);

-- ---------------------------------------------------------------------
-- Social content
-- ---------------------------------------------------------------------
create table public.social_posts (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  platform text not null check (platform in ('linkedin', 'x')),
  content text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Observability
-- ---------------------------------------------------------------------
create table public.ai_usage_log (
  id bigint generated always as identity primary key,
  provider text not null,
  model text not null,
  task text not null,
  input_tokens int,
  output_tokens int,
  latency_ms int,
  success boolean not null,
  error text,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index ai_usage_created_idx on public.ai_usage_log(created_at desc);

create table public.system_logs (
  id bigint generated always as identity primary key,
  component text not null,   -- crawler | ai | pipeline | dedup | verification | scheduler | database | api | notifications
  level text not null check (level in ('debug', 'info', 'warning', 'error')),
  event text not null,
  message text not null,
  context jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index system_logs_created_idx on public.system_logs(created_at desc);
create index system_logs_component_idx on public.system_logs(component, level, created_at desc);

create table public.scheduler_jobs (
  job_name text primary key,
  interval_minutes int not null,
  last_run_at timestamptz,
  last_status text,
  last_duration_ms int,
  last_error text,
  next_run_at timestamptz
);

-- ---------------------------------------------------------------------
-- Public statistics (for the marketing home page)
-- ---------------------------------------------------------------------
create or replace function public.public_stats()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'opportunities', (select count(*) from opportunities where status = 'published' and not is_demo),
    'sources', (select count(*) from sources where enabled),
    'countries', (select count(distinct country) from opportunities where status = 'published' and country is not null and not is_demo),
    'upcoming_deadlines', (select count(*) from opportunities where status = 'published' and not is_demo
                            and deadline between now() and now() + interval '30 days')
  );
$$;
grant execute on function public.public_stats() to anon, authenticated;

-- ---------------------------------------------------------------------
-- New user trigger (after notification_preferences exists)
-- ---------------------------------------------------------------------
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.opportunity_categories enable row level security;
alter table public.sources enable row level security;
alter table public.crawl_runs enable row level security;
alter table public.discovery_queries enable row level security;
alter table public.opportunities enable row level security;
alter table public.previous_winners enable row level security;
alter table public.submissions enable row level security;
alter table public.raw_pages enable row level security;
alter table public.saved_opportunities enable row level security;
alter table public.applications enable row level security;
alter table public.opportunity_reports enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notifications enable row level security;
alter table public.advisor_conversations enable row level security;
alter table public.advisor_messages enable row level security;
alter table public.social_posts enable row level security;
alter table public.ai_usage_log enable row level security;
alter table public.system_logs enable row level security;
alter table public.scheduler_jobs enable row level security;

-- profiles
create policy "profiles: own read" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "profiles: own update" on public.profiles for update using (id = auth.uid() or public.is_admin());

-- projects
create policy "projects: own all" on public.projects for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "projects: admin read" on public.projects for select using (public.is_admin());

-- categories: readable by everyone, admin managed
create policy "categories: read" on public.opportunity_categories for select using (true);
create policy "categories: admin write" on public.opportunity_categories for all
  using (public.is_admin()) with check (public.is_admin());

-- opportunities: published/expired readable by signed-in users; admins see everything
create policy "opportunities: read published" on public.opportunities for select
  using ((auth.uid() is not null and status in ('published', 'expired')) or public.is_admin());
create policy "opportunities: admin write" on public.opportunities for all
  using (public.is_admin()) with check (public.is_admin());

create policy "winners: read" on public.previous_winners for select using (
  public.is_admin() or exists (
    select 1 from public.opportunities o
    where o.id = opportunity_id and o.status in ('published', 'expired') and auth.uid() is not null
  )
);
create policy "winners: admin write" on public.previous_winners for all
  using (public.is_admin()) with check (public.is_admin());

-- admin-only operational tables
create policy "sources: admin" on public.sources for all using (public.is_admin()) with check (public.is_admin());
create policy "crawl_runs: admin" on public.crawl_runs for all using (public.is_admin()) with check (public.is_admin());
create policy "discovery_queries: admin" on public.discovery_queries for all using (public.is_admin()) with check (public.is_admin());
create policy "raw_pages: admin" on public.raw_pages for all using (public.is_admin()) with check (public.is_admin());
create policy "social_posts: admin" on public.social_posts for all using (public.is_admin()) with check (public.is_admin());
create policy "ai_usage: admin" on public.ai_usage_log for select using (public.is_admin());
create policy "system_logs: admin" on public.system_logs for select using (public.is_admin());
create policy "scheduler_jobs: admin" on public.scheduler_jobs for select using (public.is_admin());

-- submissions: members create/read their own; admins review
create policy "submissions: own read" on public.submissions for select using (user_id = auth.uid() or public.is_admin());
create policy "submissions: own insert" on public.submissions for insert
  with check (user_id = auth.uid() and status = 'pending');
create policy "submissions: admin update" on public.submissions for update using (public.is_admin());
create policy "submissions: admin delete" on public.submissions for delete using (public.is_admin());

-- saved / applications
create policy "saved: own all" on public.saved_opportunities for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "applications: own all" on public.applications for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- reports
create policy "reports: own insert" on public.opportunity_reports for insert with check (user_id = auth.uid());
create policy "reports: read" on public.opportunity_reports for select using (user_id = auth.uid() or public.is_admin());
create policy "reports: admin update" on public.opportunity_reports for update using (public.is_admin());

-- notifications
create policy "notif prefs: own all" on public.notification_preferences for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications: own read" on public.notifications for select using (user_id = auth.uid());
create policy "notifications: own mark read" on public.notifications for update using (user_id = auth.uid());

-- advisor
create policy "advisor conv: own all" on public.advisor_conversations for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "advisor msg: own read" on public.advisor_messages for select using (
  exists (select 1 from public.advisor_conversations c where c.id = conversation_id and c.user_id = auth.uid())
);
