-- pgTAP tests for the duration model and data isolation.
-- Run with a local stack:  npx supabase test db
-- (The same fixtures were verified against the hosted project via execute_sql.)
begin;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
 ('00000000-0000-4000-8000-0000000000aa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local', '{}', now(), now()),
 ('00000000-0000-4000-8000-0000000000bb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local', '{}', now(), now());

-- Idle timeout 300 s. Gaps: 120, 120, 16 min (not counted), 60, 30 (other device), 120, last (0).
insert into public.heartbeats (id, user_id, time, project, project_key, category) values
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000aa', '2026-11-20 10:00:00+00', 'X', 'kx', 'coding'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000aa', '2026-11-20 10:02:00+00', 'X', 'kx', 'coding'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000aa', '2026-11-20 10:04:00+00', 'X', 'kx', 'reading'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000aa', '2026-11-20 10:20:00+00', 'X', 'kx', 'coding'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000aa', '2026-11-20 10:21:00+00', 'Y', 'ky', 'coding'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000aa', '2026-11-20 10:21:30+00', 'X', 'kx', 'debugging'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000aa', '2026-11-20 10:23:30+00', 'X', 'kx', 'coding');

select is((select count(*)::int from public.profiles where id in ('00000000-0000-4000-8000-0000000000aa', '00000000-0000-4000-8000-0000000000bb')),
          2, 'a profile is created for every new user');
select is((select sum(seconds) from private.durations('00000000-0000-4000-8000-0000000000aa', '2026-11-20', '2026-11-21')),
          450::double precision, 'gaps within the idle timeout count, longer gaps do not');
select is((select sum(seconds) from private.durations('00000000-0000-4000-8000-0000000000aa', '2026-11-20', '2026-11-21') where project = 'Y'),
          30::double precision, 'time is credited to the earlier heartbeat');
select is((select sum(seconds) from private.durations('00000000-0000-4000-8000-0000000000aa', '2026-11-20 10:01+00', '2026-11-20 10:03+00')),
          120::double precision, 'segments are clipped to the requested window');

update public.profiles set timezone = 'America/New_York' where id = '00000000-0000-4000-8000-0000000000aa';
select is((private.summary('00000000-0000-4000-8000-0000000000aa', '2026-11-20', '2026-11-20') ->> 'total_seconds')::int,
          450, 'days are bucketed in the profile timezone');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000bb","role":"authenticated"}', true);
select is((select count(*)::int from public.heartbeats), 0, 'RLS: another user sees no heartbeats');
select throws_ok($$ insert into public.heartbeats (id, user_id, time, category) values (gen_random_uuid(), auth.uid(), now(), 'coding') $$,
                 '42501', null, 'clients cannot write activity directly');
reset role;

select * from finish();
rollback;
