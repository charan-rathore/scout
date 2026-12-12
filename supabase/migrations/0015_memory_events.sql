-- The user memory (MEM-01): what the owner said, asked and did, and what Scout made, per workspace. Markdown pages are
-- compiled from these rows when read; phone numbers and email addresses are removed before a row is written.
create table if not exists memory_events (
  id text primary key,
  project_id text not null references projects (id) on delete cascade,
  key text not null,
  at timestamptz not null default now(),
  payload jsonb not null,
  unique (project_id, key)
);
create index if not exists memory_events_project_idx on memory_events (project_id, at desc);
alter table memory_events enable row level security;

-- Stated facts (prices, timings, plans) when MongoDB is not configured.
create table if not exists shop_facts (
  project_id text not null references projects (id) on delete cascade,
  key text not null,
  id text not null,
  at timestamptz not null,
  payload jsonb not null,
  primary key (project_id, key)
);
alter table shop_facts enable row level security;
