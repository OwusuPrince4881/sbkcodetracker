-- VS Code Tracker — core schema
-- Time model: the extension sends heartbeats; durations are derived in SQL (see 0003).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user, holds per-user preferences used by the SQL
-- aggregation functions (timezone for day bucketing, idle timeout, goals).
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  display_name         text check (char_length(display_name) <= 80),
  timezone             text not null default 'UTC',
  daily_goal_minutes   integer not null default 120 check (daily_goal_minutes between 0 and 1440),
  streak_min_minutes   integer not null default 15 check (streak_min_minutes between 1 and 1440),
  idle_timeout_seconds integer not null default 300 check (idle_timeout_seconds between 120 and 1800),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- Reject unknown IANA zones (AT TIME ZONE raises on an invalid name).
create or replace function public.profiles_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform now() at time zone new.timezone;
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_before_write
before insert or update on public.profiles
for each row execute function public.profiles_before_write();

-- Auto-create a profile when a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(
      new.raw_user_meta_data ->> 'user_name',
      new.raw_user_meta_data ->> 'full_name',
      split_part(new.email, '@', 1)
    ), 80)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- api_tokens: per-device extension tokens. Only the sha256 hash is stored.
-- ---------------------------------------------------------------------------
create table public.api_tokens (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 64),
  token_hash        text not null unique,
  token_prefix      text not null,
  created_at        timestamptz not null default now(),
  last_used_at      timestamptz,
  revoked_at        timestamptz,
  rate_window_start timestamptz not null default now(),
  rate_count        integer not null default 0
);
create index api_tokens_user_id_idx on public.api_tokens (user_id);

-- ---------------------------------------------------------------------------
-- devices: one row per (machine, editor) pair. Forks such as Cursor can share
-- VS Code's machine id, so the editor name is part of the key.
-- ---------------------------------------------------------------------------
create table public.devices (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  machine_id        text not null check (char_length(machine_id) between 1 and 128),
  editor            text not null check (char_length(editor) between 1 and 64),
  name              text check (char_length(name) <= 128),
  editor_version    text,
  extension_version text,
  os                text,
  timezone          text,
  first_seen_at     timestamptz not null default now(),
  last_seen_at      timestamptz not null default now(),
  unique (user_id, machine_id, editor)
);

-- ---------------------------------------------------------------------------
-- heartbeats: the core activity signal. `id` is a client-generated UUIDv7, so
-- retried uploads are idempotent (insert ... on conflict do nothing).
-- Edit counters are deltas accumulated since the previous heartbeat for the
-- same file.
-- ---------------------------------------------------------------------------
create table public.heartbeats (
  id            uuid primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  device_id     uuid references public.devices (id) on delete set null,
  time          timestamptz not null,
  client_time   timestamptz,
  project       text,
  project_key   text,
  entity        text,
  language      text,
  category      text not null check (category in
                  ('coding', 'reading', 'debugging', 'building', 'reviewing', 'terminal', 'notebook')),
  is_write      boolean not null default false,
  branch        text,
  lines_added   integer not null default 0 check (lines_added >= 0),
  lines_removed integer not null default 0 check (lines_removed >= 0),
  chars_typed   integer not null default 0 check (chars_typed >= 0),
  chars_pasted  integer not null default 0 check (chars_pasted >= 0),
  chars_bulk    integer not null default 0 check (chars_bulk >= 0),
  chars_deleted integer not null default 0 check (chars_deleted >= 0),
  undo_redo     integer not null default 0 check (undo_redo >= 0),
  saves         integer not null default 0 check (saves >= 0),
  created_at    timestamptz not null default now()
);
create index heartbeats_user_time_idx on public.heartbeats (user_id, time);
create index heartbeats_device_id_idx on public.heartbeats (device_id);

-- ---------------------------------------------------------------------------
-- events: discrete activities with optional duration.
-- ---------------------------------------------------------------------------
create table public.events (
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  device_id   uuid references public.devices (id) on delete set null,
  kind        text not null check (kind in
                ('debug_session', 'task_run', 'terminal_command', 'diagnostics',
                 'file_create', 'file_delete', 'file_rename', 'queue_dropped')),
  started_at  timestamptz not null,
  ended_at    timestamptz,
  project     text,
  project_key text,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);
create index events_user_kind_started_idx on public.events (user_id, kind, started_at);
create index events_device_id_idx on public.events (device_id);

-- ---------------------------------------------------------------------------
-- commits: the user's own commits, de-duplicated per repository by sha.
-- ---------------------------------------------------------------------------
create table public.commits (
  id            uuid primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  device_id     uuid references public.devices (id) on delete set null,
  project       text,
  project_key   text not null,
  sha           text not null check (sha ~ '^[0-9a-f]{7,64}$'),
  branch        text,
  authored_at   timestamptz not null,
  files_changed integer not null default 0 check (files_changed >= 0),
  insertions    integer not null default 0 check (insertions >= 0),
  deletions     integer not null default 0 check (deletions >= 0),
  message       text check (char_length(message) <= 500),
  created_at    timestamptz not null default now(),
  unique (user_id, project_key, sha)
);
create index commits_user_authored_idx on public.commits (user_id, authored_at);
create index commits_device_id_idx on public.commits (device_id);
