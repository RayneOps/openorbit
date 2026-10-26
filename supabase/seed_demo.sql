-- =====================================================================
-- DEVELOPMENT ONLY — DEMO DATA. DO NOT RUN IN PRODUCTION.
-- Every record is fictional and flagged is_demo = true. The UI shows a
-- "Demo" badge on these, and public_stats() excludes them.
-- Remove with:  delete from public.opportunities where is_demo;
-- =====================================================================

insert into public.opportunities (
  title, slug, short_description, description, type, scope, continent, country, location, format,
  organizer, official_url, application_url, deadline, application_fee, currency, prize,
  eligibility, academic_levels, eligible_continents, eligible_countries, min_age, max_age,
  technologies, industry, themes, requirements, project_stage,
  competitiveness_level, competitiveness_reasons, status, verification_status, ai_confidence, is_demo,
  source_name, source_type, source_url
) values
(
  '[DEMO] Global Student AI Hackathon', 'demo-global-student-ai-hackathon',
  'A fictional 48-hour online hackathon for student AI builders.',
  'Demo record used for local development. Teams of 2–4 students build AI tools.',
  'Hackathons', 'International', 'Global', null, 'Online', 'Online',
  'Demo Organizer', 'https://example.com/demo-hackathon', 'https://example.com/demo-hackathon/apply',
  now() + interval '21 days', 0, 'USD', 'Demo prize (fictional)',
  array['Students enrolled in any university'], array['Undergraduate', 'Postgraduate'], '{}', '{}', 16, null,
  array['Python', 'Machine Learning'], array['Artificial Intelligence'], array['AI for good'],
  array['Team of 2–4', 'Working prototype'], array['Idea', 'Prototype'],
  'Unknown', '{}', 'published', 'passed', 0.99, true,
  'Demo seed', 'demo', 'https://example.com/demo-hackathon'
),
(
  '[DEMO] Africa Fintech Startup Challenge', 'demo-africa-fintech-startup-challenge',
  'A fictional continental startup competition for African fintech ventures.',
  'Demo record used for local development.',
  'Startup Competitions', 'Continental', 'Africa', null, 'Lagos, Nigeria', 'Hybrid',
  'Demo Organizer', 'https://example.com/demo-fintech', 'https://example.com/demo-fintech/apply',
  now() + interval '6 days', 0, 'USD', 'Demo prize (fictional)',
  array['Startups registered in an African country'], '{}', array['Africa'], '{}', 18, 35,
  array['Payments'], array['Fintech', 'Cybersecurity'], array['Financial inclusion'],
  array['Registered company', 'MVP with users'], array['MVP', 'Early traction'],
  'Unknown', '{}', 'published', 'passed', 0.99, true,
  'Demo seed', 'demo', 'https://example.com/demo-fintech'
),
(
  '[DEMO] Nigeria Engineering Scholarship', 'demo-nigeria-engineering-scholarship',
  'A fictional scholarship for Nigerian engineering undergraduates.',
  'Demo record used for local development.',
  'Scholarships', 'Country', 'Africa', 'Nigeria', 'Nigeria', 'Online',
  'Demo Foundation', 'https://example.com/demo-scholarship', 'https://example.com/demo-scholarship/apply',
  now() + interval '45 days', 0, 'NGN', null,
  array['Nigerian citizens', 'Minimum CGPA 3.5/5.0'], array['Undergraduate'], '{}', array['Nigeria'], null, 25,
  '{}', array['Engineering'], '{}',
  array['Transcript', 'Recommendation letter'], '{}',
  'Unknown', '{}', 'published', 'passed', 0.99, true,
  'Demo seed', 'demo', 'https://example.com/demo-scholarship'
)
on conflict (slug) do nothing;
