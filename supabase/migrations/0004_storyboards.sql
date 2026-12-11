-- Storyboards written from a business profile and an investigation's evidence. Portable; row level security on with no policies
-- (the API's role bypasses it; Supabase's public API cannot touch it until real per-user policies exist, docs/plan.md AUTH-01).
create table if not exists storyboards (
  id               text primary key,
  project_id       text not null references projects (id) on delete cascade,
  investigation_id text not null,
  payload          jsonb not null,
  created_at       timestamptz not null default now()
);
create index if not exists storyboards_investigation_idx on storyboards (project_id, investigation_id, created_at desc);
alter table storyboards enable row level security;
