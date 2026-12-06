-- FitLife Workouts backend (Supabase Postgres, schema public).
-- Tables, RLS, the apply_workout_ops RPC used by the PowerSync upload path,
-- and the PowerSync replication publication.
--
-- Hosted Supabase notes:
--   * The migration role must own, or be able to ALTER, the `powersync`
--     publication (the final DO block adds the four workout tables to it, or
--     creates it if missing). If the publication was created by another role
--     (e.g. postgres vs. a dedicated powersync role) run that step as its owner.
--   * REPLICA IDENTITY is left at the default (primary key) on all tables.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Validates the plan exercises payload: array of 1..30 objects
-- {exerciseId: text(1..40), sets: integer 1..8, reps: integer 1..30}.
-- Used by a CHECK constraint, so authenticated needs EXECUTE (checked at
-- insert/update time under the caller's role); anon/public do not.
create function public.workouts_valid_exercises(j jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(j) <> 'array' then false
    when jsonb_array_length(j) not between 1 and 30 then false
    else not exists (
      select 1
        from jsonb_array_elements(j) as e
       where case
         when jsonb_typeof(e) <> 'object' then true
         when jsonb_typeof(e -> 'exerciseId') is distinct from 'string' then true
         when char_length(e ->> 'exerciseId') not between 1 and 40 then true
         when jsonb_typeof(e -> 'sets') is distinct from 'number' then true
         when jsonb_typeof(e -> 'reps') is distinct from 'number' then true
         else (e ->> 'sets')::numeric <> trunc((e ->> 'sets')::numeric)
           or (e ->> 'sets')::numeric not between 1 and 8
           or (e ->> 'reps')::numeric <> trunc((e ->> 'reps')::numeric)
           or (e ->> 'reps')::numeric not between 1 and 30
       end)
  end
$$;
revoke execute on function public.workouts_valid_exercises(jsonb) from public, anon;
grant execute on function public.workouts_valid_exercises(jsonb) to authenticated;

-- Saved plans. template_key is set when the user edits a built-in starter
-- ('full-body', 'upper-body'); at most one row per user per starter.
create table public.workout_plans (
  id            uuid primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  template_key  text check (char_length(template_key) between 1 and 40),
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  goal          text not null check (goal in ('Build muscle', 'Get stronger', 'Stay active')),
  level         text not null check (level in ('Beginner', 'Intermediate', 'Advanced')),
  days_per_week smallint not null check (days_per_week between 1 and 7),
  exercises     jsonb not null check (public.workouts_valid_exercises(exercises)),
  created_at    timestamptz not null default now()
                  check (created_at > timestamptz '2000-01-01 00:00:00+00'
                         and created_at < timestamptz '2100-12-31 00:00:00+00'),
  updated_at    timestamptz not null default now(),
  constraint workout_plans_user_template_key_key unique (user_id, template_key)
);

-- One completed workout.
create table public.workout_sessions (
  id           uuid primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_ref     text check (char_length(plan_ref) <= 80),
  plan_name    text not null check (char_length(btrim(plan_name)) between 1 and 60),
  completed_at timestamptz not null
                 check (completed_at > timestamptz '2000-01-01 00:00:00+00'
                        and completed_at < timestamptz 'infinity'),
  created_at   timestamptz not null default now(),
  -- Target for the composite FK below.
  constraint workout_sessions_id_user_id_key unique (id, user_id)
);
create index workout_sessions_user_completed_idx
  on public.workout_sessions (user_id, completed_at desc);

-- Completed sets only. The composite FK (session_id, user_id) guarantees a set
-- can never reference another user's session, even though FK checks bypass RLS.
create table public.workout_session_sets (
  id             uuid primary key,
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id     uuid not null,
  exercise_id    text not null check (char_length(exercise_id) between 1 and 40),
  exercise_index smallint not null check (exercise_index >= 0),
  set_index      smallint not null check (set_index >= 0),
  reps           smallint not null check (reps between 1 and 999),
  weight_kg      numeric(6, 2) not null check (weight_kg between 0 and 2000),
  constraint workout_session_sets_session_fk
    foreign key (session_id, user_id)
    references public.workout_sessions (id, user_id) on delete cascade,
  constraint workout_session_sets_position_key unique (session_id, exercise_index, set_index)
);
create index workout_session_sets_user_idx on public.workout_session_sets (user_id);
-- (session_id lookups are served by workout_session_sets_position_key.)

-- One entry per user per date.
create table public.workout_schedule (
  id           uuid primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scheduled_on date not null
                 check (scheduled_on between date '2000-01-01' and date '2100-12-31'),
  day_type     text not null check (day_type in ('Workout', 'Rest day')),
  plan_ref     text check (char_length(plan_ref) <= 80),
  start_time   text check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  created_at   timestamptz not null default now(),
  constraint workout_schedule_user_date_key unique (user_id, scheduled_on),
  constraint workout_schedule_shape check (
    (day_type = 'Workout' and plan_ref is not null and start_time is not null)
    or (day_type = 'Rest day' and plan_ref is null and start_time is null))
);

-- ---------------------------------------------------------------------------
-- updated_at trigger (plans only)
-- ---------------------------------------------------------------------------

create function public.workouts_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Trigger-only function: nobody needs to call it directly.
revoke execute on function public.workouts_set_updated_at() from public, anon, authenticated;

create trigger workout_plans_set_updated_at
  before update on public.workout_plans
  for each row execute function public.workouts_set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security + grants. Default REPLICA IDENTITY (primary key) is kept.
-- ---------------------------------------------------------------------------

alter table public.workout_plans        enable row level security;
alter table public.workout_sessions     enable row level security;
alter table public.workout_session_sets enable row level security;
alter table public.workout_schedule     enable row level security;

create policy workout_plans_select on public.workout_plans
  for select to authenticated using (user_id = (select auth.uid()));
create policy workout_plans_insert on public.workout_plans
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy workout_plans_update on public.workout_plans
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy workout_plans_delete on public.workout_plans
  for delete to authenticated using (user_id = (select auth.uid()));

create policy workout_sessions_select on public.workout_sessions
  for select to authenticated using (user_id = (select auth.uid()));
create policy workout_sessions_insert on public.workout_sessions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy workout_sessions_update on public.workout_sessions
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy workout_sessions_delete on public.workout_sessions
  for delete to authenticated using (user_id = (select auth.uid()));

create policy workout_session_sets_select on public.workout_session_sets
  for select to authenticated using (user_id = (select auth.uid()));
create policy workout_session_sets_insert on public.workout_session_sets
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy workout_session_sets_update on public.workout_session_sets
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy workout_session_sets_delete on public.workout_session_sets
  for delete to authenticated using (user_id = (select auth.uid()));

create policy workout_schedule_select on public.workout_schedule
  for select to authenticated using (user_id = (select auth.uid()));
create policy workout_schedule_insert on public.workout_schedule
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy workout_schedule_update on public.workout_schedule
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy workout_schedule_delete on public.workout_schedule
  for delete to authenticated using (user_id = (select auth.uid()));

-- No anonymous access (Supabase default privileges would otherwise grant it).
revoke all on public.workout_plans, public.workout_sessions,
              public.workout_session_sets, public.workout_schedule from anon;
grant select, insert, update, delete on public.workout_plans, public.workout_sessions,
              public.workout_session_sets, public.workout_schedule to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: apply_workout_ops
-- Applies one PowerSync CRUD transaction (ordered array of
-- {op, table, id, data}) atomically, so a session and its sets commit together.
-- SECURITY INVOKER: RLS still applies; user_id is always auth.uid() and any
-- user_id in the client data is ignored.
-- PUT is an idempotent upsert (safe to retry). The "convergence deletes"
-- (same date in schedule, same template_key in plans) make the last writer win
-- when two offline devices create conflicting rows, instead of failing on the
-- unique constraint and blocking the client upload queue forever.
-- ---------------------------------------------------------------------------

create function public.apply_workout_ops(ops jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_item  jsonb;
  v_op    text;
  v_table text;
  v_id    uuid;
  v_data  jsonb;
  v_ex    jsonb;
  v_rows  bigint;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if ops is null or jsonb_typeof(ops) <> 'array' then
    raise exception 'ops must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(ops) > 1000 then
    raise exception 'too many ops (max 1000)' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(ops) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'each op must be an object' using errcode = '22023';
    end if;
    v_op    := v_item ->> 'op';
    v_table := v_item ->> 'table';
    v_id    := (v_item ->> 'id')::uuid;
    v_data  := coalesce(nullif(v_item -> 'data', 'null'::jsonb), '{}'::jsonb);
    if jsonb_typeof(v_data) <> 'object' then
      raise exception 'op data must be an object' using errcode = '22023';
    end if;
    if v_id is null then
      raise exception 'op id is required' using errcode = '22023';
    end if;
    if v_op is null or v_op not in ('PUT', 'PATCH', 'DELETE') then
      raise exception 'unknown op: %', v_op using errcode = '22023';
    end if;
    if v_table is null or v_table not in
       ('workout_plans', 'workout_sessions', 'workout_session_sets', 'workout_schedule') then
      raise exception 'unknown table: %', v_table using errcode = '22023';
    end if;

    -- DELETE (no error if the row is absent)
    if v_op = 'DELETE' then
      if v_table = 'workout_plans' then
        delete from public.workout_plans where id = v_id and user_id = v_uid;
      elsif v_table = 'workout_sessions' then
        delete from public.workout_sessions where id = v_id and user_id = v_uid;
      elsif v_table = 'workout_session_sets' then
        delete from public.workout_session_sets where id = v_id and user_id = v_uid;
      else
        delete from public.workout_schedule where id = v_id and user_id = v_uid;
      end if;
      continue;
    end if;

    -- exercises is stored as text on the client: accept a JSON string or array.
    v_ex := v_data -> 'exercises';
    if jsonb_typeof(v_ex) = 'string' then
      v_ex := (v_data ->> 'exercises')::jsonb;
    end if;

    if v_table = 'workout_plans' then
      if v_op = 'PUT' then
        if v_data ->> 'template_key' is not null then
          -- Serialise concurrent writers of the same template so the loser of
          -- the race deletes the winner's row (last writer wins) instead of
          -- hitting 23505. If v_id is foreign, the 42501 below rolls this back.
          perform pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(v_uid::text || ':tpl:' || (v_data ->> 'template_key'), 0));
          delete from public.workout_plans
           where user_id = v_uid and template_key = v_data ->> 'template_key' and id <> v_id;
        end if;
        insert into public.workout_plans as t
          (id, user_id, template_key, name, goal, level, days_per_week, exercises, created_at)
        values
          (v_id, v_uid, v_data ->> 'template_key', v_data ->> 'name', v_data ->> 'goal',
           v_data ->> 'level', (v_data ->> 'days_per_week')::smallint, v_ex,
           coalesce((v_data ->> 'created_at')::timestamptz, now()))
        on conflict (id) do update set
          template_key  = excluded.template_key,
          name          = excluded.name,
          goal          = excluded.goal,
          level         = excluded.level,
          days_per_week = excluded.days_per_week,
          exercises     = excluded.exercises,
          created_at    = coalesce((v_data ->> 'created_at')::timestamptz, t.created_at)
        where t.user_id = v_uid;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
          raise exception 'workout_plans id % is not owned by the caller', v_id using errcode = '42501';
        end if;
      else
        -- Only converge when the PATCH target is the caller's own row.
        if v_data ->> 'template_key' is not null
           and exists (select 1 from public.workout_plans where id = v_id and user_id = v_uid) then
          perform pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(v_uid::text || ':tpl:' || (v_data ->> 'template_key'), 0));
          delete from public.workout_plans
           where user_id = v_uid and template_key = v_data ->> 'template_key' and id <> v_id;
        end if;
        update public.workout_plans set
          template_key  = case when v_data ? 'template_key' then v_data ->> 'template_key' else template_key end,
          name          = case when v_data ? 'name' then v_data ->> 'name' else name end,
          goal          = case when v_data ? 'goal' then v_data ->> 'goal' else goal end,
          level         = case when v_data ? 'level' then v_data ->> 'level' else level end,
          days_per_week = case when v_data ? 'days_per_week' then (v_data ->> 'days_per_week')::smallint else days_per_week end,
          exercises     = case when v_data ? 'exercises' then v_ex else exercises end,
          created_at    = case when v_data ? 'created_at' then (v_data ->> 'created_at')::timestamptz else created_at end
        where id = v_id and user_id = v_uid;
      end if;

    elsif v_table = 'workout_sessions' then
      if v_op = 'PUT' then
        insert into public.workout_sessions as t (id, user_id, plan_ref, plan_name, completed_at)
        values (v_id, v_uid, v_data ->> 'plan_ref', v_data ->> 'plan_name',
                (v_data ->> 'completed_at')::timestamptz)
        on conflict (id) do update set
          plan_ref     = excluded.plan_ref,
          plan_name    = excluded.plan_name,
          completed_at = excluded.completed_at
        where t.user_id = v_uid;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
          raise exception 'workout_sessions id % is not owned by the caller', v_id using errcode = '42501';
        end if;
      else
        update public.workout_sessions set
          plan_ref     = case when v_data ? 'plan_ref' then v_data ->> 'plan_ref' else plan_ref end,
          plan_name    = case when v_data ? 'plan_name' then v_data ->> 'plan_name' else plan_name end,
          completed_at = case when v_data ? 'completed_at' then (v_data ->> 'completed_at')::timestamptz else completed_at end
        where id = v_id and user_id = v_uid;
      end if;

    elsif v_table = 'workout_session_sets' then
      if v_op = 'PUT' then
        insert into public.workout_session_sets as t
          (id, user_id, session_id, exercise_id, exercise_index, set_index, reps, weight_kg)
        values
          (v_id, v_uid, (v_data ->> 'session_id')::uuid, v_data ->> 'exercise_id',
           (v_data ->> 'exercise_index')::smallint, (v_data ->> 'set_index')::smallint,
           (v_data ->> 'reps')::smallint, (v_data ->> 'weight_kg')::numeric)
        on conflict (id) do update set
          session_id     = excluded.session_id,
          exercise_id    = excluded.exercise_id,
          exercise_index = excluded.exercise_index,
          set_index      = excluded.set_index,
          reps           = excluded.reps,
          weight_kg      = excluded.weight_kg
        where t.user_id = v_uid;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
          raise exception 'workout_session_sets id % is not owned by the caller', v_id using errcode = '42501';
        end if;
      else
        update public.workout_session_sets set
          session_id     = case when v_data ? 'session_id' then (v_data ->> 'session_id')::uuid else session_id end,
          exercise_id    = case when v_data ? 'exercise_id' then v_data ->> 'exercise_id' else exercise_id end,
          exercise_index = case when v_data ? 'exercise_index' then (v_data ->> 'exercise_index')::smallint else exercise_index end,
          set_index      = case when v_data ? 'set_index' then (v_data ->> 'set_index')::smallint else set_index end,
          reps           = case when v_data ? 'reps' then (v_data ->> 'reps')::smallint else reps end,
          weight_kg      = case when v_data ? 'weight_kg' then (v_data ->> 'weight_kg')::numeric else weight_kg end
        where id = v_id and user_id = v_uid;
      end if;

    else -- workout_schedule
      if v_op = 'PUT' then
        -- Serialise concurrent writers of the same date (last writer wins).
        perform pg_catalog.pg_advisory_xact_lock(
          pg_catalog.hashtextextended(v_uid::text || ':date:' || ((v_data ->> 'scheduled_on')::date)::text, 0));
        delete from public.workout_schedule
         where user_id = v_uid and scheduled_on = (v_data ->> 'scheduled_on')::date and id <> v_id;
        insert into public.workout_schedule as t (id, user_id, scheduled_on, day_type, plan_ref, start_time)
        values (v_id, v_uid, (v_data ->> 'scheduled_on')::date, v_data ->> 'day_type',
                v_data ->> 'plan_ref', v_data ->> 'start_time')
        on conflict (id) do update set
          scheduled_on = excluded.scheduled_on,
          day_type     = excluded.day_type,
          plan_ref     = excluded.plan_ref,
          start_time   = excluded.start_time
        where t.user_id = v_uid;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
          raise exception 'workout_schedule id % is not owned by the caller', v_id using errcode = '42501';
        end if;
      else
        if v_data ? 'scheduled_on'
           and exists (select 1 from public.workout_schedule where id = v_id and user_id = v_uid) then
          perform pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(v_uid::text || ':date:' || ((v_data ->> 'scheduled_on')::date)::text, 0));
          delete from public.workout_schedule
           where user_id = v_uid and scheduled_on = (v_data ->> 'scheduled_on')::date and id <> v_id;
        end if;
        update public.workout_schedule set
          scheduled_on = case when v_data ? 'scheduled_on' then (v_data ->> 'scheduled_on')::date else scheduled_on end,
          day_type     = case when v_data ? 'day_type' then v_data ->> 'day_type' else day_type end,
          plan_ref     = case when v_data ? 'plan_ref' then v_data ->> 'plan_ref' else plan_ref end,
          start_time   = case when v_data ? 'start_time' then v_data ->> 'start_time' else start_time end
        where id = v_id and user_id = v_uid;
      end if;
    end if;
  end loop;
end;
$$;

revoke execute on function public.apply_workout_ops(jsonb) from public, anon;
grant execute on function public.apply_workout_ops(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- PowerSync replication publication
-- ---------------------------------------------------------------------------

do $$
declare
  v_tbl text;
  v_all boolean;
begin
  select puballtables into v_all from pg_catalog.pg_publication where pubname = 'powersync';
  if not found then
    create publication powersync for table
      public.workout_plans, public.workout_sessions,
      public.workout_session_sets, public.workout_schedule;
  elsif not v_all then
    foreach v_tbl in array array['workout_plans', 'workout_sessions',
                                 'workout_session_sets', 'workout_schedule'] loop
      if not exists (select 1 from pg_catalog.pg_publication_tables
                      where pubname = 'powersync' and schemaname = 'public' and tablename = v_tbl) then
        execute format('alter publication powersync add table public.%I', v_tbl);
      end if;
    end loop;
  else
    raise notice 'publication "powersync" is FOR ALL TABLES and already replicates the workout tables; consider an explicit table list to reduce egress';
  end if;
end;
$$;
