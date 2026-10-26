-- Candidate lookup for fuzzy deduplication (pg_trgm), called by the backend with the service role.
create or replace function public.match_opportunity_candidates(q text, lim int default 15)
returns table (
  id uuid, title text, organizer text, deadline timestamptz, canonical_url text,
  application_url text, fingerprint text, status public.opportunity_status, sim real
)
language sql stable security definer set search_path = public as $$
  select o.id, o.title, o.organizer, o.deadline, o.canonical_url, o.application_url, o.fingerprint, o.status,
         similarity(o.title, q) as sim
  from public.opportunities o
  where o.merged_into is null
    and o.status not in ('rejected')
    and o.title % q
  order by sim desc
  limit lim;
$$;
revoke execute on function public.match_opportunity_candidates(text, int) from public, anon, authenticated;

-- Admin dashboard counters in one round trip.
create or replace function public.admin_stats()
returns json language sql stable security definer set search_path = public as $$
  select case when public.is_admin() or auth.uid() is null then json_build_object(
    'total', (select count(*) from opportunities where merged_into is null),
    'new_today', (select count(*) from opportunities where first_discovered_at > now() - interval '1 day'),
    'new_week', (select count(*) from opportunities where first_discovered_at > now() - interval '7 days'),
    'active', (select count(*) from opportunities where status = 'published' and (deadline is null or deadline > now())),
    'expired', (select count(*) from opportunities where status = 'expired'),
    'pending_verification', (select count(*) from opportunities where status in ('needs_review', 'verified', 'discovered')),
    'pending_submissions', (select count(*) from submissions where status in ('pending', 'needs_review')),
    'crawler_errors_24h', (select count(*) from system_logs where component = 'crawler' and level = 'error' and created_at > now() - interval '1 day'),
    'ai_errors_24h', (select count(*) from ai_usage_log where not success and created_at > now() - interval '1 day'),
    'pages_pending', (select count(*) from raw_pages where status = 'pending'),
    'pages_processed_24h', (select count(*) from raw_pages where status = 'processed' and processed_at > now() - interval '1 day'),
    'pages_rejected_24h', (select count(*) from raw_pages where status = 'rejected' and processed_at > now() - interval '1 day'),
    'pages_failed_24h', (select count(*) from raw_pages where status = 'failed' and processed_at > now() - interval '1 day'),
    'ai_calls_24h', (select count(*) from ai_usage_log where created_at > now() - interval '1 day'),
    'ai_tokens_24h', (select coalesce(sum(coalesce(input_tokens,0) + coalesce(output_tokens,0)), 0) from ai_usage_log where created_at > now() - interval '1 day'),
    'users', (select count(*) from profiles)
  ) else null end;
$$;
grant execute on function public.admin_stats() to authenticated;
