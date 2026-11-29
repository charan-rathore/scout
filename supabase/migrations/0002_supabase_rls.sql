-- Supabase-only: row level security keyed on project membership.
-- The API server uses the service role (bypasses RLS) and enforces project scope in code;
-- these policies protect any direct client access (e.g. Realtime subscriptions from the web app).

alter table projects          enable row level security;
alter table project_members   enable row level security;
alter table captures          enable row level security;
alter table investigations    enable row level security;
alter table revisions         enable row level security;
alter table runs              enable row level security;
alter table evidence          enable row level security;
alter table task_results      enable row level security;
alter table media_assets      enable row level security;
alter table exports           enable row level security;
alter table idempotency_keys  enable row level security;
alter table research_cache    enable row level security;

create or replace function is_member(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from project_members m where m.project_id = p and m.user_id = auth.uid());
$$;

create policy "members read projects" on projects for select using (is_member(id));
create policy "members read own membership" on project_members for select using (user_id = auth.uid());
create policy "members read captures" on captures for select using (is_member(project_id));
create policy "members read investigations" on investigations for select using (is_member(project_id));
create policy "members read evidence" on evidence for select using (is_member(project_id));
create policy "members read media" on media_assets for select using (is_member(project_id));
create policy "members read revisions" on revisions for select
  using (exists (select 1 from investigations i where i.id = investigation_id and is_member(i.project_id)));
create policy "members read runs" on runs for select
  using (exists (select 1 from investigations i where i.id = investigation_id and is_member(i.project_id)));
create policy "members read exports" on exports for select
  using (exists (select 1 from investigations i where i.id = investigation_id and is_member(i.project_id)));
-- No insert/update/delete policies: writes go through the API (service role) only.
