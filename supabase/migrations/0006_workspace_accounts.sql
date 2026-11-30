create table if not exists scout_accounts (
  user_id uuid primary key,
  account_type text not null check (account_type in ('business', 'freelancer', 'agency')),
  agency_name text check ((account_type = 'agency') = (agency_name is not null))
);

create table if not exists scout_workspaces (
  project_id text primary key references projects(id) on delete cascade,
  source_link text,
  language text not null check (language in ('en-IN', 'hi-IN')),
  goal text not null
);

create table if not exists scout_sessions (
  token_hash text primary key,
  user_id uuid not null,
  expires_at timestamptz not null
);

create index if not exists scout_sessions_expiry_idx on scout_sessions(expires_at);
create index if not exists project_members_user_idx on project_members(user_id);

-- Only the server uses these tables. Existing project_members RLS still covers the core tables.
alter table scout_accounts enable row level security;
alter table scout_workspaces enable row level security;
alter table scout_sessions enable row level security;
