-- Onboarding: one row per business profile (built from a website or Google Maps listing, refined by a voice interview).
-- Portable (no Supabase-only functions). Row level security is on with no policies: the API connects with a role that
-- bypasses it, and Supabase's public API cannot read or write profiles until real per-user policies exist (docs/plan.md AUTH-01).
create table if not exists business_profiles (
  id          text primary key,
  project_id  text not null references projects (id) on delete cascade,
  payload     jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists business_profiles_project_idx on business_profiles (project_id, updated_at desc);
alter table business_profiles enable row level security;
