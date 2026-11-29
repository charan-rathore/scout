-- Scout core schema. Portable Postgres: runs on Supabase and on PGlite in tests.
-- Supabase-only security (RLS, auth.uid()) lives in 0002_supabase_rls.sql.
-- Rule: revisions are append-only. Nothing in the app issues UPDATE or DELETE on them.

create table if not exists projects (
  id          text primary key,
  name        text not null,
  created_at  timestamptz not null default now()
);

create table if not exists project_members (
  project_id  text not null references projects(id) on delete cascade,
  user_id     uuid not null,
  role        text not null check (role in ('owner', 'editor', 'viewer')),
  created_at  timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table if not exists captures (
  id            text primary key,
  project_id    text not null references projects(id) on delete cascade,
  content_hash  text not null,
  payload       jsonb not null,
  created_at    timestamptz not null default now()
);
create index if not exists captures_project_idx on captures (project_id, created_at desc);

create table if not exists investigations (
  id               text primary key,
  project_id       text not null references projects(id) on delete cascade,
  title            text not null,
  active_revision  integer not null check (active_revision > 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists investigations_project_idx on investigations (project_id, updated_at desc);

create table if not exists revisions (
  investigation_id  text not null references investigations(id) on delete cascade,
  number            integer not null check (number > 0),
  parent_number     integer,
  scope             jsonb not null,
  operation         jsonb not null,
  plan              jsonb not null,
  summary           jsonb not null,
  idempotency_key   text,
  created_at        timestamptz not null default now(),
  primary key (investigation_id, number)
);

create table if not exists idempotency_keys (
  project_id        text not null references projects(id) on delete cascade,
  key               text not null,
  investigation_id  text not null references investigations(id) on delete cascade,
  revision_number   integer not null,
  created_at        timestamptz not null default now(),
  primary key (project_id, key)
);

create table if not exists runs (
  id                text primary key,
  investigation_id  text not null references investigations(id) on delete cascade,
  revision_number   integer not null,
  status            text not null check (status in ('queued','running','partial','completed','failed','cancelled')),
  mode              text not null check (mode in ('live','replay')),
  stats             jsonb not null default '{}'::jsonb,
  errors            jsonb not null default '[]'::jsonb,
  started_at        timestamptz not null default now(),
  finished_at       timestamptz
);
create index if not exists runs_investigation_idx on runs (investigation_id, started_at);

create table if not exists evidence (
  id            text primary key,
  project_id    text not null references projects(id) on delete cascade,
  task_kind     text not null,
  claim_type    text not null,
  content_hash  text not null,
  payload       jsonb not null,
  created_at    timestamptz not null default now(),
  unique (project_id, content_hash)
);

-- Which run produced which evidence for which task cache key. Append-only.
-- A revision's evidence is derived from these rows + its plan, so revisions never need rewriting.
create table if not exists task_results (
  id                bigserial primary key,
  run_id            text not null references runs(id) on delete cascade,
  investigation_id  text not null references investigations(id) on delete cascade,
  revision_number   integer not null,
  kind              text not null,
  cache_key         text not null,
  ok                boolean not null,
  evidence_ids      jsonb not null default '[]'::jsonb,
  message           text,
  created_at        timestamptz not null default now()
);
create index if not exists task_results_key_idx on task_results (investigation_id, cache_key);

-- Provider response cache: provider + operation + normalised params + scope + access scope.
create table if not exists research_cache (
  cache_key    text primary key,
  project_id   text not null references projects(id) on delete cascade,
  provider     text not null,
  endpoint     text not null,
  response     jsonb not null,
  fetched_at   timestamptz not null default now(),
  expires_at   timestamptz not null
);

create table if not exists media_assets (
  id            text primary key,
  project_id    text not null references projects(id) on delete cascade,
  source_url    text,
  storage_path  text,
  content_hash  text not null,
  status        text not null default 'pending' check (status in ('pending','processing','indexed','failed')),
  consent       text not null check (consent in ('owned','licensed','public_sample','synthetic')),
  fingerprint   jsonb,
  created_at    timestamptz not null default now(),
  unique (project_id, content_hash)
);

create table if not exists exports (
  id                text primary key,
  investigation_id  text not null references investigations(id) on delete cascade,
  revision_number   integer not null,
  format            text not null check (format in ('markdown','obsidian','google_docs')),
  status            text not null check (status in ('ready','delivered','failed')),
  location          text,
  created_at        timestamptz not null default now()
);
