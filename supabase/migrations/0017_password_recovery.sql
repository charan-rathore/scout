-- A password reset in progress, one row per browser. It starts when a code is asked for (for any email, with or
-- without an account) and is replaced by a second row once the code is accepted.
-- `sealed` is the email, later Supabase's access token, encrypted with a key that only the browser's cookie holds.
create table if not exists scout_recoveries (
  token_hash text primary key,
  user_id uuid,
  sealed text not null,
  return_to text not null,
  guesses integer not null default 0,
  attempted text,
  expires_at timestamptz not null
);

-- Only the server uses this table.
alter table scout_recoveries enable row level security;
