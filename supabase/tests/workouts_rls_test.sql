-- Plain-SQL tests for the workouts migration (no pgTAP).
-- Run after the migrations against a local Supabase database:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/workouts_rls_test.sql "$DB_URL"
-- Everything runs in one transaction and is rolled back.
--
-- NOT covered here (needs its own database): the migration's guard, which
-- aborts when any of the five user tables already has rows. Check it by
-- inserting a row into e.g. public.workout_plans and re-running the migration
-- on a database that has the pre-migration schema.

\set ON_ERROR_STOP on
\set a '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set b '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''

begin;
\o /dev/null

-- Test helpers (rolled back with everything else).
create function public.t_expect(p_sql text, p_state text, p_label text) returns void
language plpgsql as $$
declare s text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics s = returned_sqlstate;
  end;
  if coalesce(s, 'ok') <> p_state then
    raise exception 'FAIL %: expected sqlstate % but got %', p_label, p_state, coalesce(s, 'ok');
  end if;
end $$;
create function public.t_assert(p_cond boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL %', p_label; end if;
end $$;
grant execute on function public.t_expect(text, text, text), public.t_assert(boolean, text)
  to anon, authenticated;

-- Fixtures (as the connecting superuser; bypasses RLS).
insert into auth.users (id, email) values (:a, 'a@test.local'), (:b, 'b@test.local');

insert into public.workout_plans (id, user_id, name, goal, level, days_per_week)
  values ('b0000000-0000-0000-0000-000000000001', :b, 'B plan', 'Stay active', 'Beginner', 3);
insert into public.plan_exercises (id, user_id, plan_id, exercise_id, position, sets, reps)
  values ('b0000000-0000-0000-0000-000000000005', :b, 'b0000000-0000-0000-0000-000000000001', 'squat', 0, 3, 10);
insert into public.workout_sessions (id, user_id, plan_name, completed_at)
  values ('b0000000-0000-0000-0000-000000000002', :b, 'B session', now());
insert into public.session_sets (id, user_id, session_id, exercise_id, exercise_index, set_index, reps, weight)
  values ('b0000000-0000-0000-0000-000000000003', :b, 'b0000000-0000-0000-0000-000000000002', 'squat', 0, 0, 5, 50);
insert into public.scheduled_days (id, user_id, date, type)
  values ('b0000000-0000-0000-0000-000000000004', :b, '2030-01-01', 'Rest day');

-- ===========================================================================
-- Structure (as superuser)
-- ===========================================================================
select public.t_assert((select count(*) = 8 from public.exercises), 'catalog seeded with 8 exercises');
select public.t_assert((select equipment = 'Mat · Reps per side' from public.exercises where id = 'deadbug'), 'catalog equipment text');
select public.t_assert(not exists (select 1 from pg_policies
   where schemaname = 'public' and policyname in ('plans', 'own sets')), 'old permissive policies dropped');
select public.t_assert((select count(*) = 1 from pg_policies where schemaname = 'public'
   and tablename = 'exercises' and policyname = 'read exercises'), 'exercises read policy kept');
select public.t_assert((select count(*) = 4 from pg_policies where schemaname = 'public'
   and tablename = 'session_sets' and roles = '{authenticated}'), 'session_sets has 4 authenticated policies');
select public.t_assert((select count(*) = 6 from pg_publication_tables where pubname = 'powersync' and schemaname = 'public'
   and tablename in ('exercises','workout_plans','plan_exercises','workout_sessions','session_sets','scheduled_days')),
   'six tables in powersync publication');
select public.t_assert((select relreplident = 'i' from pg_class where oid = 'public.plan_exercises'::regclass),
   'plan_exercises replica identity uses the id index');
select public.t_assert(not has_table_privilege('authenticated', 'public.workout_plans', 'truncate'), 'authenticated cannot truncate');

-- ===========================================================================
-- anon: no access to the 5 tables or the RPC; exercises still readable
-- ===========================================================================
set local role anon;
select set_config('request.jwt.claims', '', true);
select public.t_expect('select count(*) from public.workout_plans',    '42501', 'anon select workout_plans');
select public.t_expect('select count(*) from public.plan_exercises',   '42501', 'anon select plan_exercises');
select public.t_expect('select count(*) from public.workout_sessions', '42501', 'anon select workout_sessions');
select public.t_expect('select count(*) from public.session_sets',     '42501', 'anon select session_sets');
select public.t_expect('select count(*) from public.scheduled_days',   '42501', 'anon select scheduled_days');
select public.t_expect($q$insert into public.workout_sessions (plan_name, completed_at) values ('x', now())$q$, '42501', 'anon insert session');
select public.t_expect($q$select public.apply_workout_ops('[]'::jsonb)$q$, '42501', 'anon rpc');
select public.t_assert((select count(*) = 8 from public.exercises), 'anon can read exercises');
select public.t_expect($q$insert into public.exercises (id, name, muscle) values ('x', 'X', 'Core')$q$, '42501', 'anon cannot write exercises');
reset role;

-- ===========================================================================
-- As user A
-- ===========================================================================
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :a, 'role', 'authenticated')::text, true);

select public.t_assert((select count(*) = 8 from public.exercises), 'authenticated can read exercises');
select public.t_expect($q$insert into public.exercises (id, name, muscle) values ('x', 'X', 'Core')$q$, '42501', 'authenticated cannot write exercises');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"exercises","id":"a0000000-0000-0000-0000-000000000099","data":{}}]'::jsonb)$q$,
  '22023', 'rpc cannot write exercises');

-- (a) A cannot see/update/delete B's rows in any table.
do $$
declare t text; n bigint; ids uuid[] := array[
  'b0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000005',
  'b0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000003',
  'b0000000-0000-0000-0000-000000000004']; i int := 0;
begin
  foreach t in array array['workout_plans','plan_exercises','workout_sessions','session_sets','scheduled_days'] loop
    i := i + 1;
    execute format('select count(*) from public.%I', t) into n;
    if n <> 0 then raise exception 'FAIL (a): A can select % rows of B in %', n, t; end if;
    execute format('update public.%I set user_id = user_id where id = %L', t, ids[i]);
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAIL (a): A updated B row in %', t; end if;
    execute format('delete from public.%I where id = %L', t, ids[i]);
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAIL (a): A deleted B row in %', t; end if;
  end loop;
end $$;

-- (b) A cannot insert rows owned by B (RLS WITH CHECK).
select public.t_expect($q$insert into public.workout_plans (user_id, name, goal, level, days_per_week)
  values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'x', 'Stay active', 'Beginner', 3)$q$, '42501', 'insert plan as B');
select public.t_expect($q$insert into public.workout_sessions (user_id, plan_name, completed_at)
  values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'x', now())$q$, '42501', 'insert session as B');
select public.t_expect($q$insert into public.scheduled_days (user_id, date, type)
  values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '2030-05-05', 'Rest day')$q$, '42501', 'insert schedule as B');
select public.t_expect($q$insert into public.plan_exercises (user_id, plan_id, exercise_id, position, sets, reps)
  values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000000-0000-0000-0000-000000000001', 'squat', 5, 3, 10)$q$, '42501', 'insert plan_exercise as B');
select public.t_expect($q$insert into public.session_sets (user_id, session_id, exercise_id, exercise_index, set_index, reps, weight)
  values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000000-0000-0000-0000-000000000002', 'squat', 5, 5, 5, 10)$q$, '42501', 'insert set as B');

-- A's own rows (direct inserts; user_id defaults to auth.uid()).
insert into public.workout_plans (id, name, goal, level, days_per_week)
  values ('a0000000-0000-0000-0000-000000000101', 'A plan', 'Build muscle', 'Intermediate', 4);
insert into public.plan_exercises (id, plan_id, exercise_id, position, sets, reps)
  values ('a0000000-0000-0000-0000-000000000105', 'a0000000-0000-0000-0000-000000000101', 'press', 0, 3, 8);
insert into public.workout_sessions (id, plan_id, plan_name, completed_at)
  values ('a0000000-0000-0000-0000-000000000102', 'a0000000-0000-0000-0000-000000000101', 'A session', '2030-03-01T10:00:00Z');
insert into public.session_sets (id, session_id, exercise_id, exercise_index, set_index, reps, weight)
  values ('a0000000-0000-0000-0000-000000000103', 'a0000000-0000-0000-0000-000000000102', 'press', 0, 0, 8, 30);
insert into public.scheduled_days (id, date, type, plan_id, time)
  values ('a0000000-0000-0000-0000-000000000104', '2030-03-02', 'Workout', 'a0000000-0000-0000-0000-000000000101', '07:30');
select public.t_assert((select count(*) = 1 from public.workout_plans), 'A sees only own plan');

-- (b2) UPDATE cannot move A's rows to B.
select public.t_expect($q$update public.workout_plans set user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' where id = 'a0000000-0000-0000-0000-000000000101'$q$, '42501', 'move plan to B');
select public.t_expect($q$update public.plan_exercises set user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' where id = 'a0000000-0000-0000-0000-000000000105'$q$, '42501', 'move plan_exercise to B');
select public.t_expect($q$update public.workout_sessions set user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' where id = 'a0000000-0000-0000-0000-000000000102'$q$, '42501', 'move session to B');
select public.t_expect($q$update public.session_sets set user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' where id = 'a0000000-0000-0000-0000-000000000103'$q$, '42501', 'move set to B');
select public.t_expect($q$update public.scheduled_days set user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' where id = 'a0000000-0000-0000-0000-000000000104'$q$, '42501', 'move schedule to B');

-- (c) Composite FKs: no references to another user's rows (23503).
select public.t_expect($q$insert into public.session_sets (session_id, exercise_id, exercise_index, set_index, reps, weight)
  values ('b0000000-0000-0000-0000-000000000002', 'squat', 1, 1, 5, 20)$q$, '23503', 'set -> B session');
select public.t_expect($q$insert into public.plan_exercises (plan_id, exercise_id, position, sets, reps)
  values ('b0000000-0000-0000-0000-000000000001', 'squat', 9, 3, 10)$q$, '23503', 'plan_exercise -> B plan');
select public.t_expect($q$insert into public.scheduled_days (date, type, plan_id)
  values ('2030-06-01', 'Workout', 'b0000000-0000-0000-0000-000000000001')$q$, '23503', 'schedule -> B plan');
select public.t_expect($q$insert into public.workout_sessions (plan_id, plan_name, completed_at)
  values ('b0000000-0000-0000-0000-000000000001', 'x', now())$q$, '23503', 'session -> B plan');

-- (c2) Deleting A's plan nulls plan_id on A's session/schedule and cascades its exercises.
do $$
begin
  insert into public.workout_plans (id, name, goal, level, days_per_week)
    values ('a0000000-0000-0000-0000-000000000111', 'Tmp', 'Stay active', 'Beginner', 2);
  insert into public.plan_exercises (plan_id, exercise_id, position, sets, reps)
    values ('a0000000-0000-0000-0000-000000000111', 'row', 0, 3, 10);
  insert into public.workout_sessions (id, plan_id, plan_name, completed_at)
    values ('a0000000-0000-0000-0000-000000000112', 'a0000000-0000-0000-0000-000000000111', 'Tmp s', now());
  insert into public.scheduled_days (id, date, type, plan_id)
    values ('a0000000-0000-0000-0000-000000000113', '2030-03-03', 'Workout', 'a0000000-0000-0000-0000-000000000111');
  delete from public.workout_plans where id = 'a0000000-0000-0000-0000-000000000111';
  if not exists (select 1 from public.workout_sessions where id = 'a0000000-0000-0000-0000-000000000112' and plan_id is null) then
    raise exception 'FAIL (c2): session plan_id not nulled'; end if;
  if not exists (select 1 from public.scheduled_days where id = 'a0000000-0000-0000-0000-000000000113' and plan_id is null and type = 'Workout') then
    raise exception 'FAIL (c2): schedule plan_id not nulled'; end if;
  if exists (select 1 from public.plan_exercises where plan_id = 'a0000000-0000-0000-0000-000000000111') then
    raise exception 'FAIL (c2): plan_exercises not cascaded'; end if;
  delete from public.workout_sessions where id = 'a0000000-0000-0000-0000-000000000112';
  delete from public.scheduled_days where id = 'a0000000-0000-0000-0000-000000000113';
end $$;

-- (c3) updated_at is maintained by the trigger (client value is overwritten).
update public.workout_plans set name = 'A plan', updated_at = '2001-01-01' where id = 'a0000000-0000-0000-0000-000000000101';
select public.t_assert((select updated_at > '2001-01-02' from public.workout_plans where id = 'a0000000-0000-0000-0000-000000000101'), 'updated_at trigger');

-- (d) RPC: realistic PowerSync payload, session + 3 sets; replay is idempotent.
select set_config('test.ops_d', $j$[
 {"op":"PUT","table":"workout_sessions","id":"a0000000-0000-0000-0000-000000000201",
  "data":{"plan_id":"a0000000-0000-0000-0000-000000000101","plan_name":"Full Body","completed_at":"2030-02-03T10:00:00.000Z"}},
 {"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000211",
  "data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":0,"set_index":0,"reps":10,"weight":62.5}},
 {"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000212",
  "data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":0,"set_index":1,"reps":"8","weight":"15"}},
 {"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000213",
  "data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"press","exercise_index":1,"set_index":0,"reps":6,"weight":40.25,"user_id":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}}
]$j$, false);
select public.apply_workout_ops(current_setting('test.ops_d')::jsonb);
select public.apply_workout_ops(current_setting('test.ops_d')::jsonb);
select public.t_assert((select count(*) = 1 from public.workout_sessions where id = 'a0000000-0000-0000-0000-000000000201'), 'replay: 1 session');
select public.t_assert((select count(*) = 3 from public.session_sets where session_id = 'a0000000-0000-0000-0000-000000000201'), 'replay: 3 sets');
select public.t_assert((select weight = 62.5 from public.session_sets where id = 'a0000000-0000-0000-0000-000000000211'), 'weight 62.5');
select public.t_assert((select reps = 8 and weight = 15 from public.session_sets where id = 'a0000000-0000-0000-0000-000000000212'), 'string numbers accepted');
select public.t_assert((select completed_at = timestamptz '2030-02-03 10:00:00+00' from public.workout_sessions where id = 'a0000000-0000-0000-0000-000000000201'), 'completed_at parsed');
-- user_id in data ignored: all owned by A
select public.t_assert((select count(*) = 3 from public.session_sets
   where session_id = 'a0000000-0000-0000-0000-000000000201' and user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 'user_id from op data ignored');

-- (e) atomicity: valid session then invalid set (reps = 0) -> raises, no session row.
select public.t_expect($q$select public.apply_workout_ops('[
 {"op":"PUT","table":"workout_sessions","id":"a0000000-0000-0000-0000-0000000002e1",
  "data":{"plan_id":null,"plan_name":"Atomic","completed_at":"2030-02-04T10:00:00Z"}},
 {"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-0000000002e2",
  "data":{"session_id":"a0000000-0000-0000-0000-0000000002e1","exercise_id":"squat","exercise_index":0,"set_index":0,"reps":0,"weight":10}}
]'::jsonb)$q$, '23514', 'bad set rolls back batch');
select public.t_assert((select count(*) = 0 from public.workout_sessions where id = 'a0000000-0000-0000-0000-0000000002e1'), 'atomic: no session left behind');

-- (f) foreign-id PUT -> 42501 for every table.
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"workout_plans","id":"b0000000-0000-0000-0000-000000000001",
  "data":{"template_key":null,"name":"steal","goal":"Stay active","level":"Beginner","days_per_week":3}}]'::jsonb)$q$, '42501', 'foreign PUT plan');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"plan_exercises","id":"b0000000-0000-0000-0000-000000000005",
  "data":{"plan_id":"a0000000-0000-0000-0000-000000000101","exercise_id":"squat","position":7,"sets":3,"reps":10}}]'::jsonb)$q$, '42501', 'foreign PUT plan_exercise');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"workout_sessions","id":"b0000000-0000-0000-0000-000000000002",
  "data":{"plan_id":null,"plan_name":"steal","completed_at":"2030-02-05T10:00:00Z"}}]'::jsonb)$q$, '42501', 'foreign PUT session');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"b0000000-0000-0000-0000-000000000003",
  "data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":7,"set_index":7,"reps":5,"weight":10}}]'::jsonb)$q$, '42501', 'foreign PUT set');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"scheduled_days","id":"b0000000-0000-0000-0000-000000000004",
  "data":{"date":"2030-09-09","type":"Rest day","plan_id":null,"time":null}}]'::jsonb)$q$, '42501', 'foreign PUT schedule');

-- Foreign PATCH / DELETE are silent no-ops (checked as superuser below).
select public.apply_workout_ops('[
 {"op":"PATCH","table":"workout_plans","id":"b0000000-0000-0000-0000-000000000001","data":{"name":"hacked"}},
 {"op":"DELETE","table":"workout_plans","id":"b0000000-0000-0000-0000-000000000001"},
 {"op":"DELETE","table":"plan_exercises","id":"b0000000-0000-0000-0000-000000000005"},
 {"op":"DELETE","table":"workout_sessions","id":"b0000000-0000-0000-0000-000000000002"},
 {"op":"DELETE","table":"session_sets","id":"b0000000-0000-0000-0000-000000000003"},
 {"op":"DELETE","table":"scheduled_days","id":"b0000000-0000-0000-0000-000000000004"}
]'::jsonb);
reset role;
select public.t_assert((select name = 'B plan' from public.workout_plans where id = 'b0000000-0000-0000-0000-000000000001'), 'foreign PATCH ignored');
select public.t_assert((select count(*) = 5 from (
   select id from public.workout_plans where id = 'b0000000-0000-0000-0000-000000000001'
   union all select id from public.plan_exercises where id = 'b0000000-0000-0000-0000-000000000005'
   union all select id from public.workout_sessions where id = 'b0000000-0000-0000-0000-000000000002'
   union all select id from public.session_sets where id = 'b0000000-0000-0000-0000-000000000003'
   union all select id from public.scheduled_days where id = 'b0000000-0000-0000-0000-000000000004') x), 'foreign DELETE ignored');
select public.t_assert((select count(*) = 1 from public.session_sets where id = 'b0000000-0000-0000-0000-000000000003'
   and session_id = 'b0000000-0000-0000-0000-000000000002' and weight = 50), 'B set untouched');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :a, 'role', 'authenticated')::text, true);

-- (g) PATCH is partial; DELETE of a missing row is a no-op; delete of own row works.
select public.apply_workout_ops('[
 {"op":"PATCH","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000101","data":{"name":"Renamed"}},
 {"op":"PATCH","table":"session_sets","id":"a0000000-0000-0000-0000-000000000211","data":{"weight":65}},
 {"op":"PATCH","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000105","data":{"reps":12}},
 {"op":"PATCH","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000104","data":{"time":"19:15"}},
 {"op":"PATCH","table":"workout_sessions","id":"a0000000-0000-0000-0000-000000000201","data":{"plan_name":"Full Body 2"}},
 {"op":"PATCH","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000009aa","data":{"name":"ghost"}},
 {"op":"DELETE","table":"session_sets","id":"a0000000-0000-0000-0000-0000000009ab"}
]'::jsonb);
select public.t_assert((select name = 'Renamed' and goal = 'Build muscle' and level = 'Intermediate' and days_per_week = 4
   from public.workout_plans where id = 'a0000000-0000-0000-0000-000000000101'), 'PATCH plan partial');
select public.t_assert((select weight = 65 and reps = 10 and exercise_id = 'squat' from public.session_sets where id = 'a0000000-0000-0000-0000-000000000211'), 'PATCH set partial');
select public.t_assert((select reps = 12 and sets = 3 and exercise_id = 'press' from public.plan_exercises where id = 'a0000000-0000-0000-0000-000000000105'), 'PATCH plan_exercise partial');
select public.t_assert((select "time" = '19:15' and type = 'Workout' and plan_id is not null from public.scheduled_days where id = 'a0000000-0000-0000-0000-000000000104'), 'PATCH schedule partial');
select public.t_assert((select plan_name = 'Full Body 2' and plan_id is not null from public.workout_sessions where id = 'a0000000-0000-0000-0000-000000000201'), 'PATCH session partial');
select public.t_assert((select count(*) = 0 from public.workout_plans where id = 'a0000000-0000-0000-0000-0000000009aa'), 'PATCH missing row does not create');
select public.apply_workout_ops('[{"op":"DELETE","table":"session_sets","id":"a0000000-0000-0000-0000-000000000213"}]'::jsonb);
select public.t_assert((select count(*) = 2 from public.session_sets where session_id = 'a0000000-0000-0000-0000-000000000201'), 'DELETE own set');

-- (h) schedule: same date converges (PUT and PATCH-to-date); 'HH:MM' and 'HH:MM:SS' accepted.
select public.apply_workout_ops('[
 {"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000301","data":{"date":"2030-04-01","type":"Workout","plan_id":"a0000000-0000-0000-0000-000000000101","time":"18:00"}}
]'::jsonb);
-- second batch (another "device"): the row of the first batch is not in it, so it is replaced.
select public.apply_workout_ops('[
 {"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000302","data":{"date":"2030-04-01","type":"Rest day","plan_id":null,"time":null}}
]'::jsonb);
select public.t_assert((select count(*) = 1 and min(id::text) = 'a0000000-0000-0000-0000-000000000302' from public.scheduled_days where date = '2030-04-01'), 'schedule PUT same date converges');
select public.apply_workout_ops('[
 {"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000303","data":{"date":"2030-04-02","type":"Workout","plan_id":"a0000000-0000-0000-0000-000000000101","time":"18:00"}}
]'::jsonb);
select public.apply_workout_ops('[
 {"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000304","data":{"date":"2030-04-03","type":"Workout","plan_id":"a0000000-0000-0000-0000-000000000101","time":"06:45:00"}},
 {"op":"PATCH","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000304","data":{"date":"2030-04-02"}}
]'::jsonb);
select public.t_assert((select count(*) = 1 and min(id::text) = 'a0000000-0000-0000-0000-000000000304' and min("time"::text) = '06:45:00'
   from public.scheduled_days where date = '2030-04-02'), 'schedule PATCH-to-date converges');
select public.t_assert((select count(*) = 0 from public.scheduled_days where date = '2030-04-03'), 'schedule moved off old date');
select public.apply_workout_ops('[{"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000305","data":{"date":"2030-04-04","type":"Workout","plan_id":null,"time":"18:00"}}]'::jsonb);
select public.t_assert((select "time" = '18:00:00' from public.scheduled_days where id = 'a0000000-0000-0000-0000-000000000305'), 'HH:MM time accepted');
-- Rest day with plan or time rejected
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000306","data":{"date":"2030-04-05","type":"Rest day","plan_id":"a0000000-0000-0000-0000-000000000101","time":null}}]'::jsonb)$q$, '23514', 'Rest day with plan');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000306","data":{"date":"2030-04-05","type":"Rest day","plan_id":null,"time":"18:00"}}]'::jsonb)$q$, '23514', 'Rest day with time');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000306","data":{"date":"2030-04-05","type":"Nap","plan_id":null,"time":null}}]'::jsonb)$q$, '23514', 'bad schedule type');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000306","data":{"date":"1999-12-31","type":"Rest day","plan_id":null,"time":null}}]'::jsonb)$q$, '23514', 'schedule date out of range');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000306","data":{"date":"2030-04-05","type":"Workout","plan_id":"b0000000-0000-0000-0000-000000000001","time":null}}]'::jsonb)$q$, '23503', 'schedule RPC -> B plan');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"workout_sessions","id":"a0000000-0000-0000-0000-000000000306","data":{"plan_id":"b0000000-0000-0000-0000-000000000001","plan_name":"x","completed_at":"2030-04-05T10:00:00Z"}}]'::jsonb)$q$, '23503', 'session RPC -> B plan');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000306","data":{"plan_id":"b0000000-0000-0000-0000-000000000001","exercise_id":"squat","position":3,"sets":3,"reps":10}}]'::jsonb)$q$, '23503', 'plan_exercise RPC -> B plan');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000306","data":{"session_id":"b0000000-0000-0000-0000-000000000002","exercise_id":"squat","exercise_index":3,"set_index":3,"reps":5,"weight":10}}]'::jsonb)$q$, '23503', 'set RPC -> B session');

-- (i) template_key convergence with RE-POINT.
select public.apply_workout_ops('[
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000401",
  "data":{"template_key":"full-body","name":"Full body","goal":"Build muscle","level":"Beginner","days_per_week":3,"created_at":"2030-01-01T00:00:00.000Z"}},
 {"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000411","data":{"plan_id":"a0000000-0000-0000-0000-000000000401","exercise_id":"squat","position":0,"sets":3,"reps":10}},
 {"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000412","data":{"plan_id":"a0000000-0000-0000-0000-000000000401","exercise_id":"press","position":1,"sets":3,"reps":8}},
 {"op":"PUT","table":"workout_sessions","id":"a0000000-0000-0000-0000-000000000421","data":{"plan_id":"a0000000-0000-0000-0000-000000000401","plan_name":"Full body","completed_at":"2030-05-01T10:00:00.000Z"}},
 {"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000431","data":{"date":"2030-05-02","type":"Workout","plan_id":"a0000000-0000-0000-0000-000000000401","time":"18:00"}}
]'::jsonb);
select set_config('test.ops_i', $j$[
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000402",
  "data":{"template_key":"full-body","name":"Full body v2","goal":"Get stronger","level":"Intermediate","days_per_week":4,"created_at":"2030-01-02T00:00:00.000Z"}},
 {"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000413","data":{"plan_id":"a0000000-0000-0000-0000-000000000402","exercise_id":"row","position":0,"sets":4,"reps":6}}
]$j$, false);
select public.apply_workout_ops(current_setting('test.ops_i')::jsonb);
select public.apply_workout_ops(current_setting('test.ops_i')::jsonb);
select public.t_assert((select count(*) = 1 and min(id::text) = 'a0000000-0000-0000-0000-000000000402' from public.workout_plans where template_key = 'full-body'), 'one full-body plan: the new one');
select public.t_assert((select count(*) = 0 from public.workout_plans where id = 'a0000000-0000-0000-0000-000000000401'), 'old plan deleted');
select public.t_assert((select plan_id = 'a0000000-0000-0000-0000-000000000402' from public.workout_sessions where id = 'a0000000-0000-0000-0000-000000000421'), 'session re-pointed to new plan');
select public.t_assert((select plan_id = 'a0000000-0000-0000-0000-000000000402' and type = 'Workout' and "time" = '18:00'
   from public.scheduled_days where id = 'a0000000-0000-0000-0000-000000000431'), 'schedule re-pointed to new plan');
select public.t_assert((select count(*) = 0 from public.plan_exercises where plan_id = 'a0000000-0000-0000-0000-000000000401'), 'old plan_exercises gone');
select public.t_assert((select count(*) = 1 from public.plan_exercises where plan_id = 'a0000000-0000-0000-0000-000000000402'), 'new plan_exercises present');
-- PATCH template_key onto another plan converges as well
select public.apply_workout_ops('[
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000403","data":{"template_key":null,"name":"Custom","goal":"Stay active","level":"Beginner","days_per_week":2}},
 {"op":"PATCH","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000403","data":{"template_key":"full-body"}}
]'::jsonb);
select public.t_assert((select count(*) = 1 and min(id::text) = 'a0000000-0000-0000-0000-000000000403' from public.workout_plans where template_key = 'full-body'), 'PATCH template_key converges');
select public.t_assert((select plan_id = 'a0000000-0000-0000-0000-000000000403' from public.workout_sessions where id = 'a0000000-0000-0000-0000-000000000421'), 'session re-pointed after PATCH');

-- (j) plan_exercises: same (plan, position) converges.
select public.apply_workout_ops('[
 {"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000501","data":{"plan_id":"a0000000-0000-0000-0000-000000000403","exercise_id":"squat","position":0,"sets":3,"reps":10}}
]'::jsonb);
select public.apply_workout_ops('[
 {"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000502","data":{"plan_id":"a0000000-0000-0000-0000-000000000403","exercise_id":"lunge","position":0,"sets":2,"reps":12}}
]'::jsonb);
select public.t_assert((select count(*) = 1 and min(id::text) = 'a0000000-0000-0000-0000-000000000502' and min(exercise_id) = 'lunge'
   from public.plan_exercises where plan_id = 'a0000000-0000-0000-0000-000000000403' and position = 0), 'plan_exercises same position converges');

-- (k) catalog + bounds.
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000601","data":{"plan_id":"a0000000-0000-0000-0000-000000000403","exercise_id":"bench-press","position":5,"sets":3,"reps":10}}]'::jsonb)$q$, '23503', 'plan exercise not in catalog');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000601","data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"bench-press","exercise_index":5,"set_index":0,"reps":5,"weight":10}}]'::jsonb)$q$, '23503', 'set exercise not in catalog');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000602","data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":5,"set_index":1,"reps":0,"weight":10}}]'::jsonb)$q$, '23514', 'reps 0');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000603","data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":5,"set_index":2,"reps":1000,"weight":10}}]'::jsonb)$q$, '23514', 'reps 1000');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000604","data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":5,"set_index":3,"reps":5,"weight":2000.01}}]'::jsonb)$q$, '23514', 'weight 2000.01');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000605","data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":5,"set_index":4,"reps":5,"weight":10.125}}]'::jsonb)$q$, 'ok', 'weight rounds to 2 decimals');
select public.t_assert((select weight = 10.13 from public.session_sets where id = 'a0000000-0000-0000-0000-000000000605'), 'weight 10.125 stored as 10.13');
select public.apply_workout_ops('[{"op":"DELETE","table":"session_sets","id":"a0000000-0000-0000-0000-000000000605"}]'::jsonb);
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000606","data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":5,"set_index":5,"reps":5,"weight":-1}}]'::jsonb)$q$, '23514', 'negative weight');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000607","data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":-1,"set_index":0,"reps":5,"weight":10}}]'::jsonb)$q$, '23514', 'negative exercise_index');
select public.apply_workout_ops('[{"op":"PUT","table":"session_sets","id":"a0000000-0000-0000-0000-000000000608","data":{"session_id":"a0000000-0000-0000-0000-000000000201","exercise_id":"squat","exercise_index":5,"set_index":6,"reps":999,"weight":2000}}]'::jsonb);
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000609","data":{"plan_id":"a0000000-0000-0000-0000-000000000403","exercise_id":"squat","position":6,"sets":9,"reps":10}}]'::jsonb)$q$, '23514', 'sets 9');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000609","data":{"plan_id":"a0000000-0000-0000-0000-000000000403","exercise_id":"squat","position":6,"sets":3,"reps":31}}]'::jsonb)$q$, '23514', 'plan reps 31');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000609","data":{"plan_id":"a0000000-0000-0000-0000-000000000403","exercise_id":"squat","position":-1,"sets":3,"reps":10}}]'::jsonb)$q$, '23514', 'negative position');
select public.t_expect(format($q$select public.apply_workout_ops('[{"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000610","data":{"template_key":null,"name":"%s","goal":"Stay active","level":"Beginner","days_per_week":3}}]'::jsonb)$q$, repeat('x', 61)), '23514', 'plan name > 60');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000610","data":{"template_key":null,"name":"   ","goal":"Stay active","level":"Beginner","days_per_week":3}}]'::jsonb)$q$, '23514', 'plan name blank');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000610","data":{"template_key":null,"name":"ok","goal":"Stay active","level":"Beginner","days_per_week":8}}]'::jsonb)$q$, '23514', 'days_per_week 8');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"workout_sessions","id":"a0000000-0000-0000-0000-000000000611","data":{"plan_id":null,"plan_name":"ok","completed_at":"1999-01-01T00:00:00Z"}}]'::jsonb)$q$, '23514', 'completed_at < 2000');
select public.t_expect(format($q$select public.apply_workout_ops('[{"op":"PUT","table":"workout_sessions","id":"a0000000-0000-0000-0000-000000000611","data":{"plan_id":null,"plan_name":"%s","completed_at":"2030-01-01T00:00:00Z"}}]'::jsonb)$q$, repeat('x', 61)), '23514', 'session plan_name > 60');

-- (m) Batch-aware convergence. The unique constraints are DEFERRED, so they are
-- checked at commit; inside this test transaction we force the check with
-- SET CONSTRAINTS ... IMMEDIATE.
select public.t_assert((select bool_and(condeferrable and condeferred) from pg_constraint
   where conname in ('plan_exercises_pkey', 'scheduled_days_user_id_date_key')), 'position/date uniques are deferrable initially deferred');

-- swap two plan_exercises positions in one batch: both rows survive, swapped.
select public.apply_workout_ops('[
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000801","data":{"template_key":null,"name":"Swap","goal":"Stay active","level":"Beginner","days_per_week":2}},
 {"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000811","data":{"plan_id":"a0000000-0000-0000-0000-000000000801","exercise_id":"squat","position":0,"sets":3,"reps":10}},
 {"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000812","data":{"plan_id":"a0000000-0000-0000-0000-000000000801","exercise_id":"press","position":1,"sets":3,"reps":8}}
]'::jsonb);
select public.apply_workout_ops('[
 {"op":"PATCH","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000811","data":{"position":1}},
 {"op":"PATCH","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000812","data":{"position":0}}
]'::jsonb);
set constraints all immediate;
set constraints all deferred;
select public.t_assert((select count(*) = 2 from public.plan_exercises where plan_id = 'a0000000-0000-0000-0000-000000000801'), 'swap positions: both rows survive');
select public.t_assert((select "position" = 1 from public.plan_exercises where id = 'a0000000-0000-0000-0000-000000000811')
   and (select "position" = 0 from public.plan_exercises where id = 'a0000000-0000-0000-0000-000000000812'), 'swap positions: swapped');

-- swap two scheduled days' dates in one batch: both survive.
select public.apply_workout_ops('[
 {"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000821","data":{"date":"2030-08-01","type":"Rest day","plan_id":null,"time":null}},
 {"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000822","data":{"date":"2030-08-02","type":"Workout","plan_id":null,"time":"07:00"}}
]'::jsonb);
select public.apply_workout_ops('[
 {"op":"PATCH","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000821","data":{"date":"2030-08-02"}},
 {"op":"PATCH","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000822","data":{"date":"2030-08-01"}}
]'::jsonb);
set constraints all immediate;
set constraints all deferred;
select public.t_assert((select count(*) = 2 from public.scheduled_days where id in
   ('a0000000-0000-0000-0000-000000000821', 'a0000000-0000-0000-0000-000000000822')), 'swap dates: both rows survive');
select public.t_assert((select "date" = '2030-08-02' from public.scheduled_days where id = 'a0000000-0000-0000-0000-000000000821')
   and (select "date" = '2030-08-01' from public.scheduled_days where id = 'a0000000-0000-0000-0000-000000000822'), 'swap dates: swapped');

-- different-batch collision still converges (another device's row is replaced).
select public.apply_workout_ops('[{"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000831","data":{"date":"2030-08-10","type":"Rest day","plan_id":null,"time":null}}]'::jsonb);
select public.apply_workout_ops('[{"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000832","data":{"date":"2030-08-10","type":"Workout","plan_id":null,"time":"06:00"}}]'::jsonb);
set constraints all immediate;
set constraints all deferred;
select public.t_assert((select count(*) = 1 and min(id::text) = 'a0000000-0000-0000-0000-000000000832' from public.scheduled_days where "date" = '2030-08-10'), 'other-batch date collision converges');
select public.apply_workout_ops('[{"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000813","data":{"plan_id":"a0000000-0000-0000-0000-000000000801","exercise_id":"row","position":0,"sets":3,"reps":10}}]'::jsonb);
set constraints all immediate;
set constraints all deferred;
select public.t_assert((select count(*) = 1 and min(id::text) = 'a0000000-0000-0000-0000-000000000813' from public.plan_exercises
   where plan_id = 'a0000000-0000-0000-0000-000000000801' and "position" = 0), 'other-batch position collision converges');

-- same-batch true duplicates raise 23505 (at the constraint check) and roll back.
select public.t_expect($q$select public.apply_workout_ops('[
 {"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000841","data":{"date":"2030-08-20","type":"Rest day","plan_id":null,"time":null}},
 {"op":"PUT","table":"scheduled_days","id":"a0000000-0000-0000-0000-000000000842","data":{"date":"2030-08-20","type":"Rest day","plan_id":null,"time":null}}
]'::jsonb); set constraints all immediate$q$, '23505', 'same-batch duplicate date');
select public.t_assert((select count(*) = 0 from public.scheduled_days where "date" = '2030-08-20'), 'duplicate date batch rolled back');
select public.t_expect($q$select public.apply_workout_ops('[
 {"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000851","data":{"plan_id":"a0000000-0000-0000-0000-000000000801","exercise_id":"squat","position":5,"sets":3,"reps":10}},
 {"op":"PUT","table":"plan_exercises","id":"a0000000-0000-0000-0000-000000000852","data":{"plan_id":"a0000000-0000-0000-0000-000000000801","exercise_id":"press","position":5,"sets":3,"reps":10}}
]'::jsonb); set constraints all immediate$q$, '23505', 'same-batch duplicate position');
select public.t_assert((select count(*) = 0 from public.plan_exercises where plan_id = 'a0000000-0000-0000-0000-000000000801' and "position" = 5), 'duplicate position batch rolled back');
-- nothing pending violates a deferred constraint at the end of the test run
set constraints all immediate;
set constraints all deferred;

-- (l) RPC input validation.
select public.t_expect($q$select public.apply_workout_ops('{}'::jsonb)$q$, '22023', 'ops not array');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"UPSERT","table":"workout_plans","id":"a0000000-0000-0000-0000-000000000701","data":{}}]'::jsonb)$q$, '22023', 'unknown op');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"profiles","id":"a0000000-0000-0000-0000-000000000701","data":{}}]'::jsonb)$q$, '22023', 'unknown table');
select public.t_expect($q$select public.apply_workout_ops('[{"op":"PUT","table":"workout_plans","data":{}}]'::jsonb)$q$, '22023', 'missing id');
select public.t_expect($q$select public.apply_workout_ops((select jsonb_agg(jsonb_build_object('op','DELETE','table','session_sets','id',gen_random_uuid())) from generate_series(1, 1001)))$q$, '22023', '>1000 ops');
select public.apply_workout_ops('[]'::jsonb);

-- No uid -> 42501.
select set_config('request.jwt.claims', '', true);
select public.t_expect($q$select public.apply_workout_ops('[]'::jsonb)$q$, '42501', 'authenticated without uid');
reset role;

\o
select 'ALL WORKOUT TESTS PASSED' as result;

rollback;
