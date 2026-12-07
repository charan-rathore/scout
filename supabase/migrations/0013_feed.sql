-- The Scout feed (FEED-02, contracts 0.16.0): a public page per business and the reels its owner chose to post.
-- One page per workspace. The handle is the business's ID on the feed (`/b/<handle>`) and never changes.
-- The logo is a small PNG, JPEG or WebP (the API caps it at 150 KB) kept here, not in object storage.
create table if not exists feed_pages (
  project_id text primary key references projects(id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'),
  name text not null,
  city text,
  bio text,
  logo bytea,
  logo_type text check (logo_type in ('image/png', 'image/jpeg', 'image/webp')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A post points at a finished render job; the video itself stays in private object storage and is served through the API.
create table if not exists feed_posts (
  id text primary key,
  project_id text not null references feed_pages(project_id) on delete cascade,
  job_id text not null,
  caption text not null,
  language text not null check (language in ('hi-IN', 'en-IN')),
  duration_seconds real,
  -- made on recorded sample data: the feed says so on the post
  replay boolean not null,
  published_at timestamptz not null,
  unique (project_id, job_id)
);
create index if not exists feed_posts_recent_idx on feed_posts(published_at desc, id desc);
alter table feed_pages enable row level security;
alter table feed_posts enable row level security;
