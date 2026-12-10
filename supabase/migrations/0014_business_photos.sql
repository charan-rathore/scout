-- The owner's own business photos, uploaded or imported from their website. A few are marked as references for
-- generated images and video. Bytes live in object storage; `bytes` is used only where there is none.
create table if not exists business_photos (
  project_id text not null,
  profile_id text not null,
  id text not null,
  source text not null,
  mime_type text not null,
  bytes bytea,
  object_key text,
  is_reference boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (project_id, profile_id, id)
);
alter table business_photos enable row level security;
