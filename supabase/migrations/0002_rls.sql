-- VS Code Tracker — row level security and explicit privileges.
-- Clients (anon/authenticated) can only READ their own data. All activity
-- data is written by the `ingest` Edge Function using the service role.

alter table public.profiles   enable row level security;
alter table public.api_tokens enable row level security;
alter table public.devices    enable row level security;
alter table public.heartbeats enable row level security;
alter table public.events     enable row level security;
alter table public.commits    enable row level security;

-- Start from zero for API roles, then grant exactly what the dashboard needs.
revoke all on public.profiles, public.api_tokens, public.devices,
              public.heartbeats, public.events, public.commits
  from anon, authenticated;

grant all on public.profiles, public.api_tokens, public.devices,
             public.heartbeats, public.events, public.commits
  to service_role;

grant select on public.profiles to authenticated;
grant update (display_name, timezone, daily_goal_minutes, streak_min_minutes, idle_timeout_seconds)
  on public.profiles to authenticated;

-- token_hash and the rate-limit columns are deliberately not readable.
grant select (id, user_id, name, token_prefix, created_at, last_used_at, revoked_at)
  on public.api_tokens to authenticated;

grant select, delete on public.devices to authenticated;
grant select on public.heartbeats, public.events, public.commits to authenticated;

-- Policies -------------------------------------------------------------------
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy api_tokens_select_own on public.api_tokens
  for select to authenticated using (user_id = (select auth.uid()));

create policy devices_select_own on public.devices
  for select to authenticated using (user_id = (select auth.uid()));
create policy devices_delete_own on public.devices
  for delete to authenticated using (user_id = (select auth.uid()));

create policy heartbeats_select_own on public.heartbeats
  for select to authenticated using (user_id = (select auth.uid()));
create policy events_select_own on public.events
  for select to authenticated using (user_id = (select auth.uid()));
create policy commits_select_own on public.commits
  for select to authenticated using (user_id = (select auth.uid()));
