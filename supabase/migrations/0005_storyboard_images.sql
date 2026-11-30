-- Keep generated stills with their exact project, storyboard draft and shot.
create table if not exists storyboard_images (
  project_id text not null,
  storyboard_id text not null,
  shot integer not null,
  lease text not null,
  expires_at timestamptz not null,
  mime_type text,
  bytes bytea,
  primary key (project_id, storyboard_id, shot)
);
alter table storyboard_images enable row level security;
