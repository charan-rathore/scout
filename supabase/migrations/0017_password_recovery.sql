-- A password reset in progress: written when the emailed link opens, deleted when the new password is saved.
-- `sealed` is Supabase's access token, encrypted with a key that only the browser's cookie holds.
create table if not exists scout_recoveries (
  token_hash text primary key,
  user_id uuid not null,
  sealed text not null,
  return_to text not null,
  expires_at timestamptz not null
);

-- Only the server uses this table.
alter table scout_recoveries enable row level security;
