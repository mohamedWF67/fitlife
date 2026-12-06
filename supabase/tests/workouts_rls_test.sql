-- Plain-SQL tests for the workouts migration (no pgTAP).
-- Run after migrations against a local Supabase database:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/workouts_rls_test.sql "$DB_URL"
-- Everything runs in one transaction and is rolled back.

\set ON_ERROR_STOP on
\set a '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set b '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''

begin;

-- Fixtures (as the connecting superuser; bypasses RLS).
insert into auth.users (id, email) values
  (:a, 'a@test.local'), (:b, 'b@test.local');

insert into public.workout_plans (id, user_id, name, goal, level, days_per_week, exercises)
  values ('b0000000-0000-0000-0000-000000000001', :b, 'B plan', 'Stay active', 'Beginner', 3,
          '[{"exerciseId":"squat","sets":3,"reps":10}]');
insert into public.workout_sessions (id, user_id, plan_name, completed_at)
  values ('b0000000-0000-0000-0000-000000000002', :b, 'B session', now());
insert into public.workout_session_sets (id, user_id, session_id, exercise_id, exercise_index, set_index, reps, weight_kg)
  values ('b0000000-0000-0000-0000-000000000003', :b, 'b0000000-0000-0000-0000-000000000002', 'squat', 0, 0, 5, 50);
insert into public.workout_schedule (id, user_id, scheduled_on, day_type)
  values ('b0000000-0000-0000-0000-000000000004', :b, '2030-01-01', 'Rest day');

-- ===========================================================================
-- As user A
-- ===========================================================================
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :a, 'role', 'authenticated')::text, true);

-- (a) A cannot see/update/delete B's rows in any table.
do $$
declare t text; n bigint; ids uuid[] := array[
  'b0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000002',
  'b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000004']; i int := 0;
begin
  foreach t in array array['workout_plans','workout_sessions','workout_session_sets','workout_schedule'] loop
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

-- (b) A cannot insert rows owned by B.
do $$
declare v_state text; v_ok boolean := false;
begin
  begin
    insert into public.workout_sessions (id, user_id, plan_name, completed_at)
    values (gen_random_uuid(), 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'x', now());
  exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
  end;
  if not v_ok or v_state <> '42501' then raise exception 'FAIL (b): insert as B accepted or wrong state %', v_state; end if;
end $$;

-- (c) A's set cannot reference B's session (composite FK).
do $$
declare v_state text; v_ok boolean := false;
begin
  begin
    insert into public.workout_session_sets (id, session_id, exercise_id, exercise_index, set_index, reps, weight_kg)
    values (gen_random_uuid(), 'b0000000-0000-0000-0000-000000000002', 'squat', 1, 1, 5, 20);
  exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
  end;
  if not v_ok or v_state <> '23503' then raise exception 'FAIL (c): cross-user session ref accepted or wrong state %', v_state; end if;
end $$;

-- (d) PUT session + 3 sets; replay leaves exactly 1 session / 3 sets.
select set_config('test.ops_d', $j$[
 {"op":"PUT","table":"workout_sessions","id":"a0000000-0000-0000-0000-000000000001",
  "data":{"plan_ref":"full-body","plan_name":"Full Body","completed_at":"2030-02-03T10:00:00.000Z"}},
 {"op":"PUT","table":"workout_session_sets","id":"a0000000-0000-0000-0000-000000000011",
  "data":{"session_id":"a0000000-0000-0000-0000-000000000001","exercise_id":"squat","exercise_index":0,"set_index":0,"reps":10,"weight_kg":12.5}},
 {"op":"PUT","table":"workout_session_sets","id":"a0000000-0000-0000-0000-000000000012",
  "data":{"session_id":"a0000000-0000-0000-0000-000000000001","exercise_id":"squat","exercise_index":0,"set_index":1,"reps":"8","weight_kg":"15"}},
 {"op":"PUT","table":"workout_session_sets","id":"a0000000-0000-0000-0000-000000000013",
  "data":{"session_id":"a0000000-0000-0000-0000-000000000001","exercise_id":"bench","exercise_index":1,"set_index":0,"reps":6,"weight_kg":40.25,"user_id":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}}
]$j$, false);
select public.apply_workout_ops(current_setting('test.ops_d')::jsonb);
select public.apply_workout_ops(current_setting('test.ops_d')::jsonb);
do $$
declare s bigint; n bigint; w numeric; u bigint;
begin
  select count(*) into s from public.workout_sessions where id = 'a0000000-0000-0000-0000-000000000001';
  select count(*) into n from public.workout_session_sets where session_id = 'a0000000-0000-0000-0000-000000000001';
  if s <> 1 or n <> 3 then raise exception 'FAIL (d): sessions=% sets=%', s, n; end if;
  select weight_kg into w from public.workout_session_sets where id = 'a0000000-0000-0000-0000-000000000011';
  if w <> 12.5 then raise exception 'FAIL (d): weight %', w; end if;
  -- (j) user_id in data ignored: everything owned by A
  select count(*) into u from public.workout_session_sets
   where session_id = 'a0000000-0000-0000-0000-000000000001' and user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if u <> 3 then raise exception 'FAIL (j): user_id from op data was honoured (% owned by A)', u; end if;
end $$;

-- (e) atomicity: valid session then invalid set (reps = 0) -> raises, no session row.
do $$
declare v_ok boolean := false; v_state text; n bigint;
begin
  begin
    perform public.apply_workout_ops($j$[
     {"op":"PUT","table":"workout_sessions","id":"a0000000-0000-0000-0000-0000000000e1",
      "data":{"plan_ref":null,"plan_name":"Atomic","completed_at":"2030-02-04T10:00:00Z"}},
     {"op":"PUT","table":"workout_session_sets","id":"a0000000-0000-0000-0000-0000000000e2",
      "data":{"session_id":"a0000000-0000-0000-0000-0000000000e1","exercise_id":"squat","exercise_index":0,"set_index":0,"reps":0,"weight_kg":10}}
    ]$j$::jsonb);
  exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
  end;
  if not v_ok or v_state <> '23514' then raise exception 'FAIL (e): batch did not fail with check violation (state %)', v_state; end if;
  select count(*) into n from public.workout_sessions where id = 'a0000000-0000-0000-0000-0000000000e1';
  if n <> 0 then raise exception 'FAIL (e): session left behind'; end if;
end $$;

-- (f) schedule: two ids for the same date -> one row remains, the later one.
select public.apply_workout_ops($j$[
 {"op":"PUT","table":"workout_schedule","id":"a0000000-0000-0000-0000-0000000000f1",
  "data":{"scheduled_on":"2030-03-01","day_type":"Workout","plan_ref":"full-body","start_time":"07:30"}},
 {"op":"PUT","table":"workout_schedule","id":"a0000000-0000-0000-0000-0000000000f2",
  "data":{"scheduled_on":"2030-03-01","day_type":"Rest day","plan_ref":null,"start_time":null}}
]$j$::jsonb);
do $$
declare n bigint; v_id uuid;
begin
  select count(*), min(id::text)::uuid into n, v_id from public.workout_schedule where scheduled_on = '2030-03-01';
  if n <> 1 or v_id <> 'a0000000-0000-0000-0000-0000000000f2' then raise exception 'FAIL (f): n=% id=%', n, v_id; end if;
end $$;

-- (g) template_key convergence for plans, including string-encoded exercises.
select public.apply_workout_ops($j$[
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000a1",
  "data":{"template_key":"full-body","name":"Mine 1","goal":"Build muscle","level":"Beginner","days_per_week":3,
          "exercises":"[{\"exerciseId\":\"squat\",\"sets\":3,\"reps\":10}]","created_at":"2030-01-01T00:00:00.000Z"}},
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000a2",
  "data":{"template_key":"full-body","name":"Mine 2","goal":"Get stronger","level":"Advanced","days_per_week":"4",
          "exercises":[{"exerciseId":"bench","sets":4,"reps":8}]}}
]$j$::jsonb);
do $$
declare n bigint; v_id uuid; v_t text;
begin
  select count(*), min(id::text)::uuid into n, v_id from public.workout_plans where template_key = 'full-body';
  if n <> 1 or v_id <> 'a0000000-0000-0000-0000-0000000000a2' then raise exception 'FAIL (g): n=% id=%', n, v_id; end if;
  select jsonb_typeof(exercises) into v_t from public.workout_plans where id = 'a0000000-0000-0000-0000-0000000000a2';
  if v_t <> 'array' then raise exception 'FAIL (g): exercises type %', v_t; end if;
end $$;
-- string-encoded exercises ends up as array too
select public.apply_workout_ops($j$[
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000a3",
  "data":{"template_key":null,"name":"Str","goal":"Stay active","level":"Beginner","days_per_week":2,
          "exercises":"[{\"exerciseId\":\"squat\",\"sets\":3,\"reps\":10}]"}}
]$j$::jsonb);
do $$
begin
  if (select jsonb_typeof(exercises) from public.workout_plans where id = 'a0000000-0000-0000-0000-0000000000a3') <> 'array' then
    raise exception 'FAIL (g): string exercises not parsed';
  end if;
end $$;

-- (h) PATCH changes only provided columns; DELETE of a missing id is a no-op.
select public.apply_workout_ops($j$[
 {"op":"PATCH","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000a3","data":{"name":"Renamed"}},
 {"op":"DELETE","table":"workout_plans","id":"a0000000-0000-0000-0000-00000000dead","data":null}
]$j$::jsonb);
do $$
declare r public.workout_plans;
begin
  select * into r from public.workout_plans where id = 'a0000000-0000-0000-0000-0000000000a3';
  if r.name <> 'Renamed' or r.goal <> 'Stay active' or r.level <> 'Beginner' or r.days_per_week <> 2
     or jsonb_array_length(r.exercises) <> 1 then
    raise exception 'FAIL (h): PATCH altered other columns: %', r;
  end if;
end $$;
-- PATCH of a missing id is also a no-op; DELETE removes own row.
select public.apply_workout_ops($j$[
 {"op":"PATCH","table":"workout_sessions","id":"a0000000-0000-0000-0000-00000000dead","data":{"plan_name":"x"}},
 {"op":"DELETE","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000a3"}
]$j$::jsonb);
do $$
begin
  if exists (select 1 from public.workout_plans where id = 'a0000000-0000-0000-0000-0000000000a3') then
    raise exception 'FAIL (h): DELETE did not remove row';
  end if;
end $$;

-- RPC cannot touch B's rows (DELETE/PATCH are scoped to auth.uid()).
select public.apply_workout_ops($j$[
 {"op":"DELETE","table":"workout_sessions","id":"b0000000-0000-0000-0000-000000000002"},
 {"op":"PATCH","table":"workout_sessions","id":"b0000000-0000-0000-0000-000000000002","data":{"plan_name":"hacked"}}
]$j$::jsonb);

-- Bad input to the RPC.
do $$
declare v_state text; v_ok boolean; x text;
begin
  foreach x in array array['{"a":1}', '[{"op":"NOPE","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000a9"}]',
                           '[{"op":"PUT","table":"profiles","id":"a0000000-0000-0000-0000-0000000000a9","data":{}}]'] loop
    v_ok := false;
    begin perform public.apply_workout_ops(x::jsonb);
    exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
    end;
    if not v_ok or v_state <> '22023' then raise exception 'FAIL: bad ops % accepted/wrong state %', x, v_state; end if;
  end loop;
end $$;

-- (k) check constraints.
do $$
declare v_ok boolean; v_state text; x text;
begin
  foreach x in array array[
    $q$insert into public.workout_plans (id,name,goal,level,days_per_week,exercises) values (gen_random_uuid(),'n','Bulk','Beginner',3,'[{"a":1}]')$q$,
    $q$insert into public.workout_plans (id,name,goal,level,days_per_week,exercises) values (gen_random_uuid(),'n','Stay active','Beginner',8,'[{"a":1}]')$q$,
    $q$insert into public.workout_schedule (id,scheduled_on,day_type,plan_ref) values (gen_random_uuid(),'2030-05-05','Workout','full-body')$q$
  ] loop
    v_ok := false;
    begin execute x;
    exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
    end;
    if not v_ok or v_state <> '23514' then raise exception 'FAIL (k): % accepted/wrong state %', x, v_state; end if;
  end loop;
end $$;

-- (l) UPDATE cannot move a row to another user (WITH CHECK).
do $$
declare v_ok boolean := false; v_state text;
begin
  begin
    update public.workout_sessions set user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
     where id = 'a0000000-0000-0000-0000-000000000001';
  exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
  end;
  if not v_ok or v_state <> '42501' then raise exception 'FAIL (l): moving row to B accepted / wrong state %', v_state; end if;
end $$;

-- (m) exercises contents validation -> 23514.
do $$
declare v_ok boolean; v_state text; x text;
begin
  foreach x in array array[
    '[{"exerciseId":"squat","sets":0,"reps":10}]',
    '[{"exerciseId":"squat","sets":9,"reps":10}]',
    '[{"exerciseId":"squat","sets":3,"reps":0}]',
    '[{"exerciseId":"squat","sets":3,"reps":31}]',
    '[{"exerciseId":"squat","sets":2.5,"reps":10}]',
    '[{"exerciseId":"squat","sets":"3","reps":10}]',
    '[{"exerciseId":"squat","sets":3,"reps":"10"}]',
    '[{"exerciseId":"squat","sets":3}]',
    '[{"exerciseId":"","sets":3,"reps":10}]',
    '[{"exerciseId":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sets":3,"reps":10}]',
    '[{"exerciseId":5,"sets":3,"reps":10}]',
    '[{"sets":3,"reps":10}]',
    '[1]', '[null]', '["squat"]', '[[]]', '{}', '"x"', 'null'
  ] loop
    v_ok := false;
    begin
      insert into public.workout_plans (id, name, goal, level, days_per_week, exercises)
      values (gen_random_uuid(), 'n', 'Stay active', 'Beginner', 3, x::jsonb);
    exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
    end;
    if not v_ok or v_state not in ('23514', '23502') then
      raise exception 'FAIL (m): exercises % accepted/wrong state %', x, v_state;
    end if;
  end loop;
  -- 31 elements rejected, 30 accepted.
  v_ok := false;
  begin
    insert into public.workout_plans (id, name, goal, level, days_per_week, exercises)
    select gen_random_uuid(), 'n', 'Stay active', 'Beginner', 3,
           jsonb_agg(jsonb_build_object('exerciseId', 'e' || g, 'sets', 3, 'reps', 10)) from generate_series(1, 31) g;
  exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
  end;
  if not v_ok or v_state <> '23514' then raise exception 'FAIL (m): 31 exercises accepted/wrong state %', v_state; end if;
  insert into public.workout_plans (id, name, goal, level, days_per_week, exercises)
  select gen_random_uuid(), 'ok30', 'Stay active', 'Beginner', 3,
         jsonb_agg(jsonb_build_object('exerciseId', 'e' || g, 'sets', 8, 'reps', 30)) from generate_series(1, 30) g;
  delete from public.workout_plans where name = 'ok30';
end $$;
-- Same through the RPC, string-encoded exercises with bad contents.
do $$
declare v_ok boolean := false; v_state text;
begin
  begin
    perform public.apply_workout_ops($j$[{"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000b1",
      "data":{"name":"n","goal":"Stay active","level":"Beginner","days_per_week":3,
              "exercises":"[{\"exerciseId\":\"squat\",\"sets\":99,\"reps\":10}]"}}]$j$::jsonb);
  exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
  end;
  if not v_ok or v_state <> '23514' then raise exception 'FAIL (m): RPC bad exercises accepted/wrong state %', v_state; end if;
end $$;

-- (n) foreign-id PUT raises 42501 and leaves both users' rows unchanged.
-- Includes a plan PUT with the caller's own template_key: the convergence
-- delete must not survive (the raise rolls the whole call back).
select public.apply_workout_ops($j$[
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000c1",
  "data":{"template_key":"upper-body","name":"A upper","goal":"Stay active","level":"Beginner","days_per_week":3,
          "exercises":[{"exerciseId":"squat","sets":3,"reps":10}]}},
 {"op":"PUT","table":"workout_schedule","id":"a0000000-0000-0000-0000-0000000000c2",
  "data":{"scheduled_on":"2030-06-01","day_type":"Rest day"}}
]$j$::jsonb);
reset role;
create temp table pre_n as
  select 'plans' k, md5(string_agg((to_jsonb(x) - 'updated_at')::text, '|' order by id)) h from public.workout_plans x
  union all select 'sessions', md5(string_agg(to_jsonb(x)::text, '|' order by id)) from public.workout_sessions x
  union all select 'sets', md5(string_agg(to_jsonb(x)::text, '|' order by id)) from public.workout_session_sets x
  union all select 'schedule', md5(string_agg(to_jsonb(x)::text, '|' order by id)) from public.workout_schedule x;
grant select on pre_n to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :a, 'role', 'authenticated')::text, true);
do $$
declare v_ok boolean; v_state text; x jsonb;
begin
  foreach x in array array[
    '[{"op":"PUT","table":"workout_plans","id":"b0000000-0000-0000-0000-000000000001","data":{"template_key":"upper-body","name":"steal","goal":"Stay active","level":"Beginner","days_per_week":3,"exercises":[{"exerciseId":"squat","sets":3,"reps":10}]}}]'::jsonb,
    '[{"op":"PUT","table":"workout_sessions","id":"b0000000-0000-0000-0000-000000000002","data":{"plan_name":"steal","completed_at":"2030-01-01T00:00:00Z"}}]'::jsonb,
    '[{"op":"PUT","table":"workout_session_sets","id":"b0000000-0000-0000-0000-000000000003","data":{"session_id":"a0000000-0000-0000-0000-000000000001","exercise_id":"x","exercise_index":9,"set_index":9,"reps":1,"weight_kg":1}}]'::jsonb,
    '[{"op":"PUT","table":"workout_schedule","id":"b0000000-0000-0000-0000-000000000004","data":{"scheduled_on":"2030-06-01","day_type":"Rest day"}}]'::jsonb
  ] loop
    v_ok := false;
    begin perform public.apply_workout_ops(x);
    exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
    end;
    if not v_ok or v_state <> '42501' then raise exception 'FAIL (n): foreign-id PUT % accepted/wrong state %', x -> 0 ->> 'table', v_state; end if;
  end loop;
  -- A's own same-template / same-date rows survived the failed calls.
  if not exists (select 1 from public.workout_plans where id = 'a0000000-0000-0000-0000-0000000000c1' and template_key = 'upper-body') then
    raise exception 'FAIL (n): foreign plan PUT deleted the caller''s own same-template row';
  end if;
  if not exists (select 1 from public.workout_schedule where id = 'a0000000-0000-0000-0000-0000000000c2') then
    raise exception 'FAIL (n): foreign schedule PUT deleted the caller''s own same-date row';
  end if;
end $$;
reset role;
do $$
begin
  -- B's rows are byte-identical.
  if (select md5(string_agg((to_jsonb(x) - 'updated_at')::text, '|' order by id)) from public.workout_plans x) is distinct from (select h from pre_n where k = 'plans')
     or (select md5(string_agg(to_jsonb(x)::text, '|' order by id)) from public.workout_sessions x) is distinct from (select h from pre_n where k = 'sessions')
     or (select md5(string_agg(to_jsonb(x)::text, '|' order by id)) from public.workout_session_sets x) is distinct from (select h from pre_n where k = 'sets')
     or (select md5(string_agg(to_jsonb(x)::text, '|' order by id)) from public.workout_schedule x) is distinct from (select h from pre_n where k = 'schedule') then
    raise exception 'FAIL (n): a failed foreign-id PUT changed table contents';
  end if;
  if (select name from public.workout_plans where id = 'b0000000-0000-0000-0000-000000000001') <> 'B plan'
     or (select day_type from public.workout_schedule where id = 'b0000000-0000-0000-0000-000000000004') <> 'Rest day' then
    raise exception 'FAIL (n): B rows changed';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :a, 'role', 'authenticated')::text, true);

-- (o) date bounds and length limits.
do $$
declare v_ok boolean; v_state text; x text;
begin
  foreach x in array array[
    $q$insert into public.workout_schedule (id,scheduled_on,day_type) values (gen_random_uuid(),'1999-12-31','Rest day')$q$,
    $q$insert into public.workout_schedule (id,scheduled_on,day_type) values (gen_random_uuid(),'2101-01-01','Rest day')$q$,
    $q$insert into public.workout_schedule (id,scheduled_on,day_type) values (gen_random_uuid(),'infinity','Rest day')$q$,
    $q$insert into public.workout_sessions (id,plan_name,completed_at) values (gen_random_uuid(),'x','1999-12-31T00:00:00Z')$q$,
    $q$insert into public.workout_sessions (id,plan_name,completed_at) values (gen_random_uuid(),'x','infinity')$q$,
    $q$insert into public.workout_sessions (id,plan_name,completed_at) values (gen_random_uuid(),'x','-infinity')$q$,
    $q$insert into public.workout_plans (id,name,goal,level,days_per_week,exercises,created_at) values (gen_random_uuid(),'n','Stay active','Beginner',3,'[{"exerciseId":"a","sets":1,"reps":1}]','1999-01-01')$q$,
    $q$insert into public.workout_plans (id,name,goal,level,days_per_week,exercises,created_at) values (gen_random_uuid(),'n','Stay active','Beginner',3,'[{"exerciseId":"a","sets":1,"reps":1}]','infinity')$q$,
    $q$insert into public.workout_sessions (id,plan_name,plan_ref,completed_at) values (gen_random_uuid(),'x',repeat('p',81),now())$q$,
    $q$insert into public.workout_schedule (id,scheduled_on,day_type,plan_ref,start_time) values (gen_random_uuid(),'2030-07-01','Workout',repeat('p',81),'07:00')$q$,
    $q$insert into public.workout_plans (id,template_key,name,goal,level,days_per_week,exercises) values (gen_random_uuid(),'','n','Stay active','Beginner',3,'[{"exerciseId":"a","sets":1,"reps":1}]')$q$,
    $q$insert into public.workout_plans (id,template_key,name,goal,level,days_per_week,exercises) values (gen_random_uuid(),repeat('t',41),'n','Stay active','Beginner',3,'[{"exerciseId":"a","sets":1,"reps":1}]')$q$
  ] loop
    v_ok := false;
    begin execute x;
    exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
    end;
    if not v_ok or v_state <> '23514' then raise exception 'FAIL (o): % accepted/wrong state %', x, v_state; end if;
  end loop;
  -- boundaries that must be accepted
  insert into public.workout_schedule (id,scheduled_on,day_type,plan_ref,start_time)
    values (gen_random_uuid(),'2100-12-31','Workout',repeat('p',80),'07:00');
  insert into public.workout_plans (id,template_key,name,goal,level,days_per_week,exercises)
    values (gen_random_uuid(),repeat('t',40),'n','Stay active','Beginner',3,'[{"exerciseId":"a","sets":1,"reps":1}]');
end $$;

-- (p) cross-user convergence is isolated: B has the same date and template_key.
reset role;
insert into public.workout_schedule (id, user_id, scheduled_on, day_type)
  values ('b0000000-0000-0000-0000-0000000000d1', :b, '2030-08-01', 'Rest day');
insert into public.workout_plans (id, user_id, template_key, name, goal, level, days_per_week, exercises)
  values ('b0000000-0000-0000-0000-0000000000d2', :b, 'full-body', 'B full body', 'Stay active', 'Beginner', 3,
          '[{"exerciseId":"squat","sets":3,"reps":10}]');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :a, 'role', 'authenticated')::text, true);
select public.apply_workout_ops($j$[
 {"op":"PUT","table":"workout_schedule","id":"a0000000-0000-0000-0000-0000000000d3",
  "data":{"scheduled_on":"2030-08-01","day_type":"Rest day"}},
 {"op":"PUT","table":"workout_schedule","id":"a0000000-0000-0000-0000-0000000000d4",
  "data":{"scheduled_on":"2030-08-01","day_type":"Rest day"}},
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000d5",
  "data":{"template_key":"full-body","name":"A fb 1","goal":"Stay active","level":"Beginner","days_per_week":3,
          "exercises":[{"exerciseId":"squat","sets":3,"reps":10}]}},
 {"op":"PUT","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000d6",
  "data":{"template_key":"full-body","name":"A fb 2","goal":"Stay active","level":"Beginner","days_per_week":3,
          "exercises":[{"exerciseId":"squat","sets":3,"reps":10}]}},
 {"op":"PATCH","table":"workout_plans","id":"a0000000-0000-0000-0000-0000000000d6","data":{"template_key":"full-body"}},
 {"op":"PATCH","table":"workout_schedule","id":"a0000000-0000-0000-0000-0000000000d4","data":{"scheduled_on":"2030-08-01"}}
]$j$::jsonb);
reset role;
do $$
begin
  if (select count(*) from public.workout_schedule where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' and scheduled_on = '2030-08-01') <> 1
     or (select count(*) from public.workout_plans where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' and template_key = 'full-body') <> 1 then
    raise exception 'FAIL (p): A convergence deleted/changed B rows';
  end if;
  if (select array_agg(id::text) from public.workout_schedule where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and scheduled_on = '2030-08-01') <> array['a0000000-0000-0000-0000-0000000000d4']
     or (select array_agg(id::text) from public.workout_plans where user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and template_key = 'full-body') <> array['a0000000-0000-0000-0000-0000000000d6'] then
    raise exception 'FAIL (p): A convergence did not leave the last writer';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :a, 'role', 'authenticated')::text, true);

-- ===========================================================================
-- (a, again) B's rows survived intact; seen as B only B's data.
-- ===========================================================================
reset role;
do $$
begin
  if (select plan_name from public.workout_sessions where id = 'b0000000-0000-0000-0000-000000000002') <> 'B session' then
    raise exception 'FAIL: RPC as A modified B session';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :b, 'role', 'authenticated')::text, true);
do $$
declare n bigint;
begin
  select count(*) into n from public.workout_sessions;
  if n <> 1 then raise exception 'FAIL: B sees % sessions, expected 1', n; end if;
  select count(*) into n from public.workout_schedule;
  if n <> 2 then raise exception 'FAIL: B sees % schedule rows, expected 2', n; end if;
end $$;

-- Authenticated with no uid: RPC refuses.
select set_config('request.jwt.claims', '', true);
do $$
declare v_ok boolean := false; v_state text;
begin
  begin perform public.apply_workout_ops('[]'::jsonb);
  exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
  end;
  if not v_ok or v_state <> '42501' then raise exception 'FAIL: null uid accepted (state %)', v_state; end if;
end $$;

-- ===========================================================================
-- (i) anon has no access.
-- ===========================================================================
reset role;
set local role anon;
do $$
declare t text; v_ok boolean; v_state text;
begin
  foreach t in array array['workout_plans','workout_sessions','workout_session_sets','workout_schedule'] loop
    v_ok := false;
    begin execute format('select count(*) from public.%I', t);
    exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
    end;
    if not v_ok or v_state <> '42501' then raise exception 'FAIL (i): anon select on % (state %)', t, v_state; end if;
  end loop;
  v_ok := false;
  begin perform public.apply_workout_ops('[]'::jsonb);
  exception when others then v_ok := true; get stacked diagnostics v_state = returned_sqlstate;
  end;
  if not v_ok or v_state <> '42501' then raise exception 'FAIL (i): anon executed RPC (state %)', v_state; end if;
end $$;

reset role;
select 'ALL WORKOUT TESTS PASSED' as result;
rollback;
