-- =====================================================================
-- RayneOps Hub — production-safe seed: sources + discovery queries.
-- No opportunity records here. Opportunities come only from the pipeline.
-- Review each source's terms of use before enabling it.
-- =====================================================================

insert into public.sources (name, base_url, source_type, crawler_type, requires_js, priority, max_pages, link_patterns) values
  ('Devpost Hackathons', 'https://devpost.com/hackathons', 'hackathon_platform', 'playwright', true, 'high', 20, array['devpost\.com/[^/]+/?$', '\.devpost\.com']),
  ('Major League Hacking', 'https://mlh.io/seasons/2027/events', 'hackathon_platform', 'beautifulsoup', false, 'high', 15, '{}'),
  ('Opportunity Desk', 'https://opportunitydesk.org/', 'startup_organization', 'scrapy', false, 'high', 40, array['opportunitydesk\.org/\d{4}/\d{2}/\d{2}/']),
  ('Opportunities for Africans', 'https://www.opportunitiesforafricans.com/', 'ngo', 'scrapy', false, 'high', 40, array['opportunitiesforafricans\.com/[a-z0-9-]+/?$']),
  ('Scholars4Dev', 'https://www.scholars4dev.com/', 'scholarship_organization', 'crawlee', false, 'normal', 30, array['scholars4dev\.com/\d+/']),
  ('Fulbright Foreign Student Program', 'https://foreign.fulbrightonline.org/', 'government', 'beautifulsoup', false, 'low', 10, '{}'),
  ('Chevening Scholarships', 'https://www.chevening.org/scholarships/', 'government', 'beautifulsoup', false, 'low', 10, '{}'),
  ('Mastercard Foundation Scholars', 'https://mastercardfdn.org/all/scholars/', 'foundation', 'beautifulsoup', false, 'low', 10, '{}'),
  ('Tony Elumelu Foundation', 'https://www.tonyelumelufoundation.org/', 'foundation', 'playwright', true, 'normal', 10, '{}'),
  ('Google for Startups Accelerator', 'https://startup.google.com/programs/', 'technology_company', 'playwright', true, 'normal', 15, '{}')
on conflict (base_url) do nothing;

-- Search-based discovery seed queries. The backend also generates variants
-- across type × geography × industry × audience (see app/crawlers/discovery.py).
insert into public.discovery_queries (query) values
  ('student hackathon 2027'),
  ('technology innovation competition'),
  ('Africa startup competition'),
  ('fully funded fellowship'),
  ('engineering fellowship'),
  ('student scholarship'),
  ('AI hackathon'),
  ('cybersecurity competition'),
  ('student entrepreneurship competition'),
  ('innovation challenge')
on conflict (query) do nothing;
