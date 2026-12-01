-- VS Code Tracker — aggregation, token and ingest functions.
--
-- Duration rule (WakaTime-style): each heartbeat is credited with the gap to
-- the user's NEXT heartbeat (across all devices/windows) when that gap is
-- <= the user's idle timeout; otherwise it is credited with nothing. Because
-- the gaps of one ordered stream are summed, overlapping windows/devices are
-- never double-counted, and crashes lose nothing (no "session end" needed).
--
-- `private` holds user-parameterised helpers. It is not exposed through the
-- Data API; the public wrappers below always pass auth.uid().

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Private helpers
-- ---------------------------------------------------------------------------
create or replace function private.user_tz(p_user uuid)
returns text
language sql stable
set search_path = ''
as $$
  select coalesce((select p.timezone from public.profiles p where p.id = p_user), 'UTC');
$$;

create or replace function private.durations(p_user uuid, p_from timestamptz, p_to timestamptz)
returns table (
  start_time  timestamptz,
  seconds     double precision,
  project     text,
  project_key text,
  entity      text,
  language    text,
  category    text,
  branch      text,
  device_id   uuid,
  is_write    boolean
)
language sql stable
set search_path = ''
as $$
  with prof as (
    select coalesce(
      (select p.idle_timeout_seconds from public.profiles p where p.id = p_user), 300
    ) as timeout_s
  ),
  hb as (
    -- 30 min margin on both sides = the maximum idle timeout, so segments that
    -- cross the window edges are found and then clipped.
    select h.time, h.project, h.project_key, h.entity, h.language, h.category,
           h.branch, h.device_id, h.is_write,
           lead(h.time) over (order by h.time, h.id) as next_time
    from public.heartbeats h
    where h.user_id = p_user
      and h.time >= p_from - interval '30 minutes'
      and h.time <  p_to   + interval '30 minutes'
  ),
  seg as (
    select hb.*,
           case when hb.next_time - hb.time <= make_interval(secs => prof.timeout_s)
                then hb.next_time else hb.time end as end_time
    from hb cross join prof
  )
  select greatest(seg.time, p_from),
         extract(epoch from least(seg.end_time, p_to) - greatest(seg.time, p_from))::double precision,
         seg.project, seg.project_key, seg.entity, seg.language, seg.category,
         seg.branch, seg.device_id, seg.is_write
  from seg
  where seg.end_time > seg.time
    and seg.end_time > p_from
    and seg.time < p_to;
$$;

create or replace function private.today(p_user uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  with b as (
    select z.tz, (now() at time zone z.tz)::date as today
    from (select private.user_tz(p_user) as tz) z
  )
  select jsonb_build_object(
    'date', (select today from b),
    'timezone', (select tz from b),
    'seconds', coalesce((
      select round(sum(g.seconds))::bigint
      from b cross join lateral private.durations(
        p_user,
        (b.today::timestamp at time zone b.tz),
        ((b.today + 1)::timestamp at time zone b.tz)
      ) g
    ), 0),
    'goal_seconds', coalesce(
      (select p.daily_goal_minutes * 60 from public.profiles p where p.id = p_user), 7200
    )
  );
$$;

create or replace function private.summary(
  p_user uuid, p_from date, p_to date, p_project_key text default null
)
returns jsonb
language sql stable
set search_path = ''
as $$
  with b as (
    select z.tz,
           (p_from::timestamp at time zone z.tz)       as t0,
           ((p_to + 1)::timestamp at time zone z.tz)   as t1
    from (select private.user_tz(p_user) as tz) z
  ),
  d as (
    select g.*,
           (g.start_time at time zone b.tz)::date                  as day,
           extract(isodow from g.start_time at time zone b.tz)::int as dow,
           extract(hour   from g.start_time at time zone b.tz)::int as hour
    from b cross join lateral private.durations(p_user, b.t0, b.t1) g
    where p_project_key is null or g.project_key = p_project_key
  ),
  dd as (
    select d.*, dv.editor, dv.name as device_name, dv.os
    from d left join public.devices dv on dv.id = d.device_id
  ),
  hb as (
    select h.*
    from public.heartbeats h, b
    where h.user_id = p_user and h.time >= b.t0 and h.time < b.t1
      and (p_project_key is null or h.project_key = p_project_key)
  ),
  c as (
    select cm.*
    from public.commits cm, b
    where cm.user_id = p_user and cm.authored_at >= b.t0 and cm.authored_at < b.t1
      and (p_project_key is null or cm.project_key = p_project_key)
  )
  select jsonb_build_object(
    'timezone', (select tz from b),
    'from', p_from,
    'to', p_to,
    'total_seconds', coalesce((select round(sum(seconds))::bigint from d), 0),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', x.day, 'seconds', x.s) order by x.day)
      from (select day, round(sum(seconds))::bigint as s from d group by day) x
    ), '[]'::jsonb),
    'by_day_project', coalesce((
      select jsonb_agg(jsonb_build_object('day', x.day, 'project_key', x.k, 'project', x.p, 'seconds', x.s)
                       order by x.day, x.s desc)
      from (select day, project_key as k, max(project) as p, round(sum(seconds))::bigint as s
            from d group by day, project_key) x
    ), '[]'::jsonb),
    'by_day_category', coalesce((
      select jsonb_agg(jsonb_build_object('day', x.day, 'category', x.category, 'seconds', x.s)
                       order by x.day)
      from (select day, category, round(sum(seconds))::bigint as s from d group by day, category) x
    ), '[]'::jsonb),
    'by_project', coalesce((
      select jsonb_agg(jsonb_build_object('project_key', x.k, 'project', x.p, 'seconds', x.s,
                                          'languages', x.langs) order by x.s desc)
      from (select project_key as k, max(project) as p, round(sum(seconds))::bigint as s,
                   count(distinct language) as langs
            from d group by project_key) x
    ), '[]'::jsonb),
    'by_language', coalesce((
      select jsonb_agg(jsonb_build_object('language', x.l, 'seconds', x.s) order by x.s desc)
      from (select coalesce(language, 'other') as l, round(sum(seconds))::bigint as s
            from d group by 1) x
    ), '[]'::jsonb),
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object('category', x.category, 'seconds', x.s) order by x.s desc)
      from (select category, round(sum(seconds))::bigint as s from d group by category) x
    ), '[]'::jsonb),
    'by_editor', coalesce((
      select jsonb_agg(jsonb_build_object('editor', x.e, 'seconds', x.s) order by x.s desc)
      from (select coalesce(editor, 'unknown') as e, round(sum(seconds))::bigint as s
            from dd group by 1) x
    ), '[]'::jsonb),
    'by_device', coalesce((
      select jsonb_agg(jsonb_build_object('device_id', x.id, 'name', x.n, 'editor', x.e, 'os', x.o,
                                          'seconds', x.s) order by x.s desc)
      from (select device_id as id, max(device_name) as n, max(editor) as e, max(os) as o,
                   round(sum(seconds))::bigint as s
            from dd group by device_id) x
    ), '[]'::jsonb),
    'by_hour', coalesce((
      select jsonb_agg(jsonb_build_object('dow', x.dow, 'hour', x.hour, 'seconds', x.s))
      from (select dow, hour, round(sum(seconds))::bigint as s from d group by dow, hour) x
    ), '[]'::jsonb),
    'by_entity', coalesce((
      select jsonb_agg(jsonb_build_object('entity', x.e, 'project', x.p, 'language', x.l, 'seconds', x.s)
                       order by x.s desc)
      from (select entity as e, max(project) as p, max(language) as l, round(sum(seconds))::bigint as s
            from d where entity is not null group by entity order by s desc limit 25) x
    ), '[]'::jsonb),
    'by_branch', coalesce((
      select jsonb_agg(jsonb_build_object('branch', x.br, 'project', x.p, 'seconds', x.s)
                       order by x.s desc)
      from (select branch as br, max(project) as p, round(sum(seconds))::bigint as s
            from d where branch is not null group by branch order by s desc limit 25) x
    ), '[]'::jsonb),
    'edits', (
      select jsonb_build_object(
        'lines_added',   coalesce(sum(lines_added), 0),
        'lines_removed', coalesce(sum(lines_removed), 0),
        'chars_typed',   coalesce(sum(chars_typed), 0),
        'chars_pasted',  coalesce(sum(chars_pasted), 0),
        'chars_bulk',    coalesce(sum(chars_bulk), 0),
        'chars_deleted', coalesce(sum(chars_deleted), 0),
        'undo_redo',     coalesce(sum(undo_redo), 0),
        'saves',         coalesce(sum(saves), 0),
        'files',         count(distinct entity)
      ) from hb
    ),
    'commits', (
      select jsonb_build_object(
        'count', count(*),
        'insertions', coalesce(sum(insertions), 0),
        'deletions', coalesce(sum(deletions), 0)
      ) from c
    )
  );
$$;

create or replace function private.streaks(p_user uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  with b as (
    select z.tz, (now() at time zone z.tz)::date as today
    from (select private.user_tz(p_user) as tz) z
  ),
  prof as (
    select
      coalesce((select p.daily_goal_minutes from public.profiles p where p.id = p_user), 120) as goal_m,
      coalesce((select p.streak_min_minutes from public.profiles p where p.id = p_user), 15) as streak_m
  ),
  days as (
    select (g.start_time at time zone b.tz)::date as day, sum(g.seconds) as seconds
    from b cross join lateral private.durations(
      p_user,
      ((b.today - 365)::timestamp at time zone b.tz),
      ((b.today + 1)::timestamp at time zone b.tz)
    ) g
    group by 1
  ),
  q as (
    select days.day from days, prof where days.seconds >= prof.streak_m * 60
  ),
  isl as (
    select q.day, q.day - (row_number() over (order by q.day))::int as grp from q
  ),
  runs as (
    select min(isl.day) as s, max(isl.day) as e, count(*)::int as len from isl group by isl.grp
  )
  select jsonb_build_object(
    'today', (select today from b),
    'timezone', (select tz from b),
    'today_seconds', coalesce((select round(days.seconds)::bigint from days, b where days.day = b.today), 0),
    'goal_seconds', (select goal_m * 60 from prof),
    'streak_min_seconds', (select streak_m * 60 from prof),
    'current_streak', coalesce((
      select runs.len from runs, b where runs.e >= b.today - 1 order by runs.e desc limit 1
    ), 0),
    'longest_streak', coalesce((select max(runs.len) from runs), 0),
    'goal_days', (
      select count(*) from days, prof where prof.goal_m > 0 and days.seconds >= prof.goal_m * 60
    ),
    'active_days', (select count(*) from days),
    'calendar', coalesce((
      select jsonb_agg(jsonb_build_object('day', days.day, 'seconds', round(days.seconds)::bigint)
                       order by days.day)
      from days
    ), '[]'::jsonb)
  );
$$;

create or replace function private.jnum(p jsonb, k text)
returns numeric
language sql immutable
set search_path = ''
as $$
  -- Safe numeric read from event data (null unless the value is a JSON number).
  select case when jsonb_typeof(p -> k) = 'number' then (p ->> k)::numeric end;
$$;

create or replace function private.activity(
  p_user uuid, p_from date, p_to date, p_project_key text default null
)
returns jsonb
language sql stable
set search_path = ''
as $$
  with b as (
    select z.tz,
           (p_from::timestamp at time zone z.tz)     as t0,
           ((p_to + 1)::timestamp at time zone z.tz) as t1
    from (select private.user_tz(p_user) as tz) z
  ),
  ev as (
    select e.*
    from public.events e, b
    where e.user_id = p_user and e.started_at >= b.t0 and e.started_at < b.t1
      and (p_project_key is null or e.project_key = p_project_key)
  ),
  c as (
    select cm.*
    from public.commits cm, b
    where cm.user_id = p_user and cm.authored_at >= b.t0 and cm.authored_at < b.t1
      and (p_project_key is null or cm.project_key = p_project_key)
  )
  select jsonb_build_object(
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object('name', x.name, 'group', x.grp, 'runs', x.runs,
                                          'failures', x.failures, 'avg_seconds', x.avg_s)
                       order by x.runs desc)
      from (
        select ev.data ->> 'name' as name, ev.data ->> 'group' as grp, count(*) as runs,
               count(*) filter (where private.jnum(ev.data, 'exit_code') <> 0) as failures,
               round(avg(extract(epoch from ev.ended_at - ev.started_at)))::bigint as avg_s
        from ev where ev.kind = 'task_run'
        group by 1, 2 order by runs desc limit 25
      ) x
    ), '[]'::jsonb),
    'debug', (
      select jsonb_build_object(
        'sessions', count(*),
        'seconds', coalesce(round(sum(extract(epoch from ev.ended_at - ev.started_at)))::bigint, 0),
        'by_type', coalesce((
          select jsonb_agg(jsonb_build_object('type', y.t, 'sessions', y.n) order by y.n desc)
          from (select ev2.data ->> 'type' as t, count(*) as n
                from ev ev2 where ev2.kind = 'debug_session' group by 1) y
        ), '[]'::jsonb)
      ) from ev where ev.kind = 'debug_session'
    ),
    'terminal', coalesce((
      select jsonb_agg(jsonb_build_object('command', x.cmd, 'runs', x.runs, 'failures', x.failures)
                       order by x.runs desc)
      from (
        select ev.data ->> 'command' as cmd, count(*) as runs,
               count(*) filter (where private.jnum(ev.data, 'exit_code') <> 0) as failures
        from ev where ev.kind = 'terminal_command'
        group by 1 order by runs desc limit 20
      ) x
    ), '[]'::jsonb),
    'diagnostics', coalesce((
      select jsonb_agg(jsonb_build_object('time', x.started_at, 'project', x.project,
                                          'errors', x.errors, 'warnings', x.warnings)
                       order by x.started_at)
      from (
        select ev.started_at, ev.project,
               private.jnum(ev.data, 'errors') as errors, private.jnum(ev.data, 'warnings') as warnings
        from ev where ev.kind = 'diagnostics'
        order by ev.started_at desc limit 500
      ) x
    ), '[]'::jsonb),
    'files', (
      select jsonb_build_object(
        'created', coalesce(sum(private.jnum(ev.data, 'count')) filter (where ev.kind = 'file_create'), 0),
        'deleted', coalesce(sum(private.jnum(ev.data, 'count')) filter (where ev.kind = 'file_delete'), 0),
        'renamed', coalesce(sum(private.jnum(ev.data, 'count')) filter (where ev.kind = 'file_rename'), 0)
      ) from ev
    ),
    'dropped_items', (
      select coalesce(sum(private.jnum(ev.data, 'count')), 0) from ev where ev.kind = 'queue_dropped'
    ),
    'commits', coalesce((
      select jsonb_agg(jsonb_build_object('sha', x.sha, 'project', x.project, 'project_key', x.project_key,
                                          'branch', x.branch, 'authored_at', x.authored_at,
                                          'files_changed', x.files_changed, 'insertions', x.insertions,
                                          'deletions', x.deletions, 'message', x.message)
                       order by x.authored_at desc)
      from (select * from c order by c.authored_at desc limit 100) x
    ), '[]'::jsonb)
  );
$$;

-- Contiguous spans for one day (gaps-and-islands over the duration segments).
create or replace function private.timeline(p_user uuid, p_day date)
returns jsonb
language sql stable
set search_path = ''
as $$
  with b as (
    select z.tz,
           (p_day::timestamp at time zone z.tz)       as t0,
           ((p_day + 1)::timestamp at time zone z.tz) as t1
    from (select private.user_tz(p_user) as tz) z
  ),
  d as (
    select g.start_time,
           g.start_time + make_interval(secs => g.seconds) as end_time,
           g.seconds, g.project, g.project_key, g.category
    from b cross join lateral private.durations(p_user, b.t0, b.t1) g
  ),
  m as (
    select d.*,
           case when lag(d.end_time) over w >= d.start_time - interval '1 second'
                 and lag(d.project_key) over w is not distinct from d.project_key
                 and lag(d.category) over w = d.category
                then 0 else 1 end as brk
    from d
    window w as (order by d.start_time)
  ),
  g as (
    select m.*, sum(m.brk) over (order by m.start_time) as grp from m
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'start', x.s, 'end', x.e, 'project', x.p, 'project_key', x.k,
           'category', x.c, 'seconds', x.secs) order by x.s), '[]'::jsonb)
  from (
    select min(g.start_time) as s, max(g.end_time) as e, max(g.project) as p,
           max(g.project_key) as k, max(g.category) as c, round(sum(g.seconds))::bigint as secs
    from g group by g.grp
  ) x;
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Public, RLS-respecting wrappers for the dashboard (always the caller's data)
-- ---------------------------------------------------------------------------
create or replace function public.get_durations(p_from timestamptz, p_to timestamptz)
returns table (
  start_time timestamptz, seconds double precision, project text, project_key text, entity text,
  language text, category text, branch text, device_id uuid, is_write boolean
)
language sql stable security invoker
set search_path = ''
as $$
  select * from private.durations(
    (select auth.uid()), greatest(p_from, p_to - interval '31 days'), p_to
  );
$$;

create or replace function public.get_summary(p_from date, p_to date, p_project_key text default null)
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select private.summary((select auth.uid()), greatest(p_from, p_to - 366), p_to, p_project_key);
$$;

create or replace function public.get_activity(p_from date, p_to date, p_project_key text default null)
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select private.activity((select auth.uid()), greatest(p_from, p_to - 366), p_to, p_project_key);
$$;

create or replace function public.get_streaks()
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select private.streaks((select auth.uid()));
$$;

create or replace function public.get_timeline(p_day date)
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select private.timeline((select auth.uid()), p_day);
$$;

-- ---------------------------------------------------------------------------
-- API tokens (dashboard)
-- ---------------------------------------------------------------------------
create or replace function public.create_api_token(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_name  text := left(btrim(coalesce(p_name, '')), 64);
  v_token text;
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if v_name = '' then
    v_name := 'My device';
  end if;
  if (select count(*) from public.api_tokens t where t.user_id = v_uid and t.revoked_at is null) >= 25 then
    raise exception 'Token limit reached (25 active tokens). Revoke an unused token first.';
  end if;

  -- 32 random bytes, base64url without padding (43 chars).
  v_token := 'vst_' || translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');

  insert into public.api_tokens (user_id, name, token_hash, token_prefix)
  values (v_uid, v_name, encode(extensions.digest(v_token, 'sha256'), 'hex'), left(v_token, 12))
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'name', v_name, 'token', v_token, 'token_prefix', left(v_token, 12));
end;
$$;

create or replace function public.revoke_api_token(p_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with u as (
    update public.api_tokens t
       set revoked_at = now()
     where t.id = p_id and t.user_id = (select auth.uid()) and t.revoked_at is null
    returning 1
  )
  select exists (select 1 from u);
$$;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  delete from auth.users where id = v_uid;  -- cascades to every table above
end;
$$;

revoke execute on function public.get_durations(timestamptz, timestamptz) from public, anon;
revoke execute on function public.get_summary(date, date, text) from public, anon;
revoke execute on function public.get_activity(date, date, text) from public, anon;
revoke execute on function public.get_streaks() from public, anon;
revoke execute on function public.get_timeline(date) from public, anon;
revoke execute on function public.create_api_token(text) from public, anon;
revoke execute on function public.revoke_api_token(uuid) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;

grant execute on function public.get_durations(timestamptz, timestamptz) to authenticated;
grant execute on function public.get_summary(date, date, text) to authenticated;
grant execute on function public.get_activity(date, date, text) to authenticated;
grant execute on function public.get_streaks() to authenticated;
grant execute on function public.get_timeline(date) to authenticated;
grant execute on function public.create_api_token(text) to authenticated;
grant execute on function public.revoke_api_token(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Ingest path (service role only — called by the `ingest` Edge Function)
-- ---------------------------------------------------------------------------

-- Validates a token hash, touches last_used_at and applies a 60 req/min window
-- in one atomic statement.
create or replace function public.authenticate_token(p_hash text)
returns table (user_id uuid, token_id uuid, rate_ok boolean)
language sql
security definer
set search_path = ''
as $$
  update public.api_tokens t
     set last_used_at      = now(),
         rate_window_start = case when t.rate_window_start < now() - interval '1 minute'
                                  then now() else t.rate_window_start end,
         rate_count        = case when t.rate_window_start < now() - interval '1 minute'
                                  then 1 else t.rate_count + 1 end
   where t.token_hash = p_hash and t.revoked_at is null
  returning t.user_id, t.id, t.rate_count <= 60;
$$;

create or replace function public.ingest_batch(
  p_user uuid, p_device jsonb, p_heartbeats jsonb, p_events jsonb, p_commits jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_device uuid;
  v_hb     integer := 0;
  v_ev     integer := 0;
  v_cm     integer := 0;
begin
  insert into public.devices as dv
    (user_id, machine_id, editor, name, editor_version, extension_version, os, timezone)
  values (
    p_user, p_device ->> 'machine_id', p_device ->> 'editor', p_device ->> 'name',
    p_device ->> 'editor_version', p_device ->> 'extension_version', p_device ->> 'os',
    p_device ->> 'timezone'
  )
  on conflict (user_id, machine_id, editor) do update set
    name              = excluded.name,
    editor_version    = excluded.editor_version,
    extension_version = excluded.extension_version,
    os                = excluded.os,
    timezone          = excluded.timezone,
    last_seen_at      = now()
  returning dv.id into v_device;

  with ins as (
    insert into public.heartbeats (
      id, user_id, device_id, time, client_time, project, project_key, entity, language,
      category, is_write, branch, lines_added, lines_removed, chars_typed, chars_pasted,
      chars_bulk, chars_deleted, undo_redo, saves
    )
    select r.id, p_user, v_device, r.time, r.client_time, r.project, r.project_key, r.entity,
           r.language, r.category, coalesce(r.is_write, false), r.branch,
           coalesce(r.lines_added, 0), coalesce(r.lines_removed, 0), coalesce(r.chars_typed, 0),
           coalesce(r.chars_pasted, 0), coalesce(r.chars_bulk, 0), coalesce(r.chars_deleted, 0),
           coalesce(r.undo_redo, 0), coalesce(r.saves, 0)
    from jsonb_to_recordset(coalesce(p_heartbeats, '[]'::jsonb)) as r(
      id uuid, time timestamptz, client_time timestamptz, project text, project_key text,
      entity text, language text, category text, is_write boolean, branch text,
      lines_added integer, lines_removed integer, chars_typed integer, chars_pasted integer,
      chars_bulk integer, chars_deleted integer, undo_redo integer, saves integer
    )
    on conflict do nothing
    returning 1
  )
  select count(*) into v_hb from ins;

  with ins as (
    insert into public.events (id, user_id, device_id, kind, started_at, ended_at, project, project_key, data)
    select r.id, p_user, v_device, r.kind, r.started_at, r.ended_at, r.project, r.project_key,
           coalesce(r.data, '{}'::jsonb)
    from jsonb_to_recordset(coalesce(p_events, '[]'::jsonb)) as r(
      id uuid, kind text, started_at timestamptz, ended_at timestamptz, project text,
      project_key text, data jsonb
    )
    on conflict do nothing
    returning 1
  )
  select count(*) into v_ev from ins;

  with ins as (
    insert into public.commits (
      id, user_id, device_id, project, project_key, sha, branch, authored_at,
      files_changed, insertions, deletions, message
    )
    select r.id, p_user, v_device, r.project, r.project_key, r.sha, r.branch, r.authored_at,
           coalesce(r.files_changed, 0), coalesce(r.insertions, 0), coalesce(r.deletions, 0),
           r.message
    from jsonb_to_recordset(coalesce(p_commits, '[]'::jsonb)) as r(
      id uuid, project text, project_key text, sha text, branch text, authored_at timestamptz,
      files_changed integer, insertions integer, deletions integer, message text
    )
    on conflict do nothing
    returning 1
  )
  select count(*) into v_cm from ins;

  return jsonb_build_object(
    'device_id', v_device,
    'heartbeats', v_hb,
    'events', v_ev,
    'commits', v_cm,
    'today', private.today(p_user)
  );
end;
$$;

revoke execute on function public.authenticate_token(text) from public, anon, authenticated;
revoke execute on function public.ingest_batch(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.authenticate_token(text) to service_role;
grant execute on function public.ingest_batch(uuid, jsonb, jsonb, jsonb, jsonb) to service_role;

-- Trigger functions are not meant to be called through the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.profiles_before_write() from public, anon, authenticated;
