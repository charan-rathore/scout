-- Storyboard approval and video render jobs. A draft can be approved once; approving it is what unlocks "Generate video".
create table if not exists storyboard_approvals (
  project_id text not null references projects(id) on delete cascade,
  storyboard_id text not null,
  approved_at timestamptz not null default now(),
  primary key (project_id, storyboard_id)
);

-- One row per render. The finished reel lives in object storage (reel_key, poster_key); this row is its progress and pointer.
create table if not exists render_jobs (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  storyboard_id text not null,
  status text not null check (status in ('queued', 'running', 'done', 'failed')),
  step text,
  progress integer not null default 0,
  reel_key text,
  poster_key text,
  duration_seconds real,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists render_jobs_board_idx on render_jobs(project_id, storyboard_id, created_at desc);
-- At most one render in flight per storyboard.
create unique index if not exists render_jobs_active_idx on render_jobs(project_id, storyboard_id) where status in ('queued', 'running');
alter table storyboard_approvals enable row level security;
alter table render_jobs enable row level security;
