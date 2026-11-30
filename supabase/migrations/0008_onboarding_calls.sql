-- Onboarding interview calls (Bolna). One row per call: who asked, which Bolna execution, how it ended and which profile
-- fields it filled. The transcript is read, used once and not stored.
create table if not exists onboarding_calls (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  channel text not null check (channel in ('phone', 'web')),
  execution_id text,
  status text not null check (status in ('calling', 'processing', 'done', 'failed')),
  applied jsonb not null default '[]',
  error text,
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists onboarding_calls_project_idx on onboarding_calls(project_id, created_at desc);
create index if not exists onboarding_calls_execution_idx on onboarding_calls(execution_id);
alter table onboarding_calls enable row level security;
