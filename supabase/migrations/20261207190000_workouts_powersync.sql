-- FitLife Workouts backend (Supabase Postgres, schema public).
--
-- ADAPTS the six tables that already exist in the hosted project
-- (exercises, workout_plans, plan_exercises, workout_sessions, session_sets,
-- scheduled_days) so they can be synced by PowerSync and written safely from
-- the app. All of them are in the `powersync` publication already and have the
-- standard Supabase grants; this migration only ALTERs them, replaces their
-- policies, adds the apply_workout_ops RPC and the updated_at trigger.
--
-- Hosted Supabase notes:
--   * The migration role must own the tables. Publication membership is
--     checked at the end (no-op when the tables are already published).
--   * The migration refuses to run if any of the five user tables has rows
--     (it adds NOT NULL columns without a backfill).

-- ---------------------------------------------------------------------------
-- 0. Guard: the five user tables must be empty.
--    The tables are locked first (held until the migration transaction ends),
--    so no write can slip in between this check and the ALTERs below.
-- ---------------------------------------------------------------------------

lock table public.workout_plans, public.plan_exercises, public.workout_sessions,
           public.session_sets, public.scheduled_days
  in access exclusive mode;

do $$
declare
  v_tbl text;
  v_n   bigint;
begin
  foreach v_tbl in array array['workout_plans', 'plan_exercises', 'workout_sessions',
                               'session_sets', 'scheduled_days'] loop
    execute format('select count(*) from (select 1 from public.%I limit 1) s', v_tbl) into v_n;
    if v_n > 0 then
      raise exception
        'workouts migration aborted: public.% already contains rows; this migration adds NOT NULL columns and is only safe on empty tables. Back up / migrate the data first.',
        v_tbl;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. exercises: static catalog (mirrors src/Features/Workouts/data/catalog).
--    Its "read exercises" policy and publication membership are left as is.
-- ---------------------------------------------------------------------------

insert into public.exercises (id, name, muscle, equipment) values
  ('squat',    'Goblet squat',         'Lower body', 'Dumbbell'),
  ('press',    'Dumbbell bench press', 'Upper body', 'Dumbbells · Bench'),
  ('row',      'Dumbbell row',         'Upper body', 'Dumbbell · Bench'),
  ('lunge',    'Reverse lunge',        'Lower body', 'Bodyweight or dumbbells'),
  ('shoulder', 'Shoulder press',       'Upper body', 'Dumbbells'),
  ('deadlift', 'Romanian deadlift',    'Lower body', 'Dumbbells'),
  ('pushup',   'Push-up',              'Upper body', 'Bodyweight'),
  ('deadbug',  'Dead bug',             'Core',       'Mat · Reps per side')
on conflict (id) do update set
  name      = excluded.name,
  muscle    = excluded.muscle,
  equipment = excluded.equipment;

-- ---------------------------------------------------------------------------
-- 2. workout_plans
--    template_key is set when the user edits a built-in starter
--    ('full-body', 'upper-body'); at most one row per user per starter.
-- ---------------------------------------------------------------------------

drop policy if exists "plans" on public.workout_plans;

alter table public.workout_plans
  alter column user_id set default auth.uid(),
  alter column user_id set not null,
  add column if not exists template_key text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.workout_plans
  drop constraint if exists workout_plans_template_key_len,
  drop constraint if exists workout_plans_name_len,
  drop constraint if exists workout_plans_created_at_range,
  drop constraint if exists workout_plans_user_template_key_key,
  add constraint workout_plans_template_key_len
    check (template_key is null or char_length(template_key) between 1 and 40),
  add constraint workout_plans_name_len
    check (char_length(btrim(name)) between 1 and 60),
  add constraint workout_plans_created_at_range
    check (created_at > timestamptz '2000-01-01 00:00:00+00'
           and created_at < timestamptz '2100-12-31 00:00:00+00'),
  add constraint workout_plans_user_template_key_key unique (user_id, template_key);

-- Target for the composite FKs below (unique index, so re-running is harmless).
create unique index if not exists workout_plans_id_user_id_key
  on public.workout_plans (id, user_id);

create index if not exists workout_plans_user_idx on public.workout_plans (user_id);

-- ---------------------------------------------------------------------------
-- 3. plan_exercises
-- ---------------------------------------------------------------------------

alter table public.plan_exercises
  add column if not exists id uuid not null default gen_random_uuid(),
  add column if not exists user_id uuid not null default auth.uid(),
  alter column exercise_id set not null;

alter table public.plan_exercises
  drop constraint if exists plan_exercises_pkey,
  drop constraint if exists plan_exercises_user_id_fkey,
  drop constraint if exists plan_exercises_plan_id_fkey,
  drop constraint if exists plan_exercises_plan_user_fkey,
  drop constraint if exists plan_exercises_sets_range,
  drop constraint if exists plan_exercises_reps_range,
  drop constraint if exists plan_exercises_position_nonneg,
  -- DEFERRABLE INITIALLY DEFERRED: apply_workout_ops may move rows of one
  -- batch through each other's (plan_id, position) (e.g. swap two positions);
  -- uniqueness is then checked at commit. The RPC upserts on (id), which is a
  -- separate, non-deferrable unique index, so ON CONFLICT is unaffected.
  add constraint plan_exercises_pkey primary key (plan_id, "position")
    deferrable initially deferred,
  add constraint plan_exercises_user_id_fkey
    foreign key (user_id) references auth.users (id) on delete cascade,
  -- A plan row can never reference another user's plan, even though FK checks
  -- bypass RLS.
  add constraint plan_exercises_plan_user_fkey
    foreign key (plan_id, user_id) references public.workout_plans (id, user_id)
    on delete cascade,
  add constraint plan_exercises_sets_range check (sets between 1 and 8),
  add constraint plan_exercises_reps_range check (reps between 1 and 30),
  add constraint plan_exercises_position_nonneg check ("position" >= 0);

create unique index if not exists plan_exercises_id_key on public.plan_exercises (id);
create index if not exists plan_exercises_user_idx on public.plan_exercises (user_id);

-- PowerSync needs the row id on DELETE events; the primary key is
-- (plan_id, position), so publish the unique id index as replica identity.
alter table public.plan_exercises replica identity using index plan_exercises_id_key;

-- ---------------------------------------------------------------------------
-- 4. workout_sessions
-- ---------------------------------------------------------------------------

alter table public.workout_sessions
  drop constraint if exists workout_sessions_plan_name_len,
  drop constraint if exists workout_sessions_completed_at_range,
  drop constraint if exists workout_sessions_plan_id_fkey,
  drop constraint if exists workout_sessions_plan_user_fkey,
  add constraint workout_sessions_plan_name_len
    check (char_length(btrim(plan_name)) between 1 and 60),
  add constraint workout_sessions_completed_at_range
    check (completed_at > timestamptz '2000-01-01 00:00:00+00'
           and completed_at < timestamptz 'infinity'),
  -- Deleting a plan nulls only plan_id (user_id is NOT NULL).
  add constraint workout_sessions_plan_user_fkey
    foreign key (plan_id, user_id) references public.workout_plans (id, user_id)
    on delete set null (plan_id);

-- Target for the session_sets composite FK.
create unique index if not exists workout_sessions_id_user_id_key
  on public.workout_sessions (id, user_id);
create index if not exists workout_sessions_user_completed_idx
  on public.workout_sessions (user_id, completed_at desc);

-- ---------------------------------------------------------------------------
-- 5. session_sets (completed sets only)
-- ---------------------------------------------------------------------------

drop policy if exists "own sets" on public.session_sets;

alter table public.session_sets
  add column if not exists user_id uuid not null default auth.uid(),
  add column if not exists exercise_index int not null;

alter table public.session_sets
  drop constraint if exists session_sets_user_id_fkey,
  drop constraint if exists session_sets_session_id_fkey,
  drop constraint if exists session_sets_session_user_fkey,
  drop constraint if exists session_sets_exercise_index_nonneg,
  drop constraint if exists session_sets_set_index_nonneg,
  drop constraint if exists session_sets_weight_scale,
  drop constraint if exists session_sets_position_key,
  add constraint session_sets_user_id_fkey
    foreign key (user_id) references auth.users (id) on delete cascade,
  -- A set can never reference another user's session.
  add constraint session_sets_session_user_fkey
    foreign key (session_id, user_id) references public.workout_sessions (id, user_id)
    on delete cascade,
  add constraint session_sets_exercise_index_nonneg check (exercise_index >= 0),
  add constraint session_sets_set_index_nonneg check (set_index >= 0),
  -- max two decimals (the app's kg input); range 0..2000 is session_sets_weight_check.
  add constraint session_sets_weight_scale check (weight = round(weight, 2)),
  add constraint session_sets_position_key unique (session_id, exercise_index, set_index);

create index if not exists session_sets_user_idx on public.session_sets (user_id);

-- ---------------------------------------------------------------------------
-- 6. scheduled_days (unique (user_id, date) is re-created as deferrable so a
--    batch can swap two dates; checked at commit)
-- ---------------------------------------------------------------------------

alter table public.scheduled_days
  drop constraint if exists scheduled_days_user_id_date_key,
  add constraint scheduled_days_user_id_date_key unique (user_id, "date")
    deferrable initially deferred,
  drop constraint if exists scheduled_days_date_range,
  drop constraint if exists scheduled_days_rest_shape,
  drop constraint if exists scheduled_days_plan_id_fkey,
  drop constraint if exists scheduled_days_plan_user_fkey,
  add constraint scheduled_days_date_range
    check ("date" between date '2000-01-01' and date '2100-12-31'),
  add constraint scheduled_days_rest_shape
    check (type <> 'Rest day' or (plan_id is null and "time" is null)),
  add constraint scheduled_days_plan_user_fkey
    foreign key (plan_id, user_id) references public.workout_plans (id, user_id)
    on delete set null (plan_id);

create index if not exists scheduled_days_user_idx on public.scheduled_days (user_id);

-- ---------------------------------------------------------------------------
-- 10. updated_at trigger (plans only)
-- ---------------------------------------------------------------------------

create or replace function public.workouts_set_updated_at()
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

drop trigger if exists workout_plans_set_updated_at on public.workout_plans;
create trigger workout_plans_set_updated_at
  before update on public.workout_plans
  for each row execute function public.workouts_set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. Row level security + grants (RLS is already enabled on all six tables;
--    exercises keeps its public read policy).
-- ---------------------------------------------------------------------------

alter table public.workout_plans    enable row level security;
alter table public.plan_exercises   enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.session_sets     enable row level security;
alter table public.scheduled_days   enable row level security;

do $$
declare
  v_tbl text;
  v_cmd text;
begin
  foreach v_tbl in array array['workout_plans', 'plan_exercises', 'workout_sessions',
                               'session_sets', 'scheduled_days'] loop
    foreach v_cmd in array array['select', 'insert', 'update', 'delete'] loop
      execute format('drop policy if exists %I on public.%I', v_tbl || '_' || v_cmd, v_tbl);
    end loop;
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
                   v_tbl || '_select', v_tbl);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
                   v_tbl || '_insert', v_tbl);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
                   v_tbl || '_update', v_tbl);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))',
                   v_tbl || '_delete', v_tbl);
  end loop;
end;
$$;

-- No anonymous access (Supabase default grants would otherwise allow it);
-- TRUNCATE/REFERENCES/TRIGGER bypass or sidestep RLS, so drop them for clients.
revoke all on public.workout_plans, public.plan_exercises, public.workout_sessions,
              public.session_sets, public.scheduled_days from anon;
revoke truncate, references, trigger on public.workout_plans, public.plan_exercises,
              public.workout_sessions, public.session_sets, public.scheduled_days
  from authenticated;

-- ---------------------------------------------------------------------------
-- 8. RPC: apply_workout_ops
-- Applies one PowerSync CRUD transaction (ordered array of
-- {op, table, id, data}) atomically, so a session and its sets commit together.
-- SECURITY INVOKER: RLS still applies; user_id is always auth.uid() and any
-- user_id in the client data is ignored.
-- PUT is an idempotent upsert (safe to retry). The "convergence" steps (same
-- date in scheduled_days, same template_key in workout_plans, same position
-- in plan_exercises) make the last writer win when two offline devices create
-- conflicting rows, instead of failing on a unique constraint and blocking the
-- client upload queue forever.
-- Convergence is batch-aware: rows written by THIS batch are never deleted by
-- a convergence delete (a later op of the batch may move them away). Collisions
-- between rows of the same batch are left to the deferred unique constraints,
-- checked at commit; a genuine leftover duplicate raises 23505 and the whole
-- batch rolls back (the client discards it). Rows NOT in the batch (other
-- devices) are still converged (deleted).
-- ---------------------------------------------------------------------------

create or replace function public.apply_workout_ops(ops jsonb)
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
  v_rows  bigint;
  v_old   uuid[];
  v_key   text;
  v_plan  uuid;
  v_pos   int;
  v_date  date;
  v_batch_pe uuid[] := '{}';  -- plan_exercises ids written by this batch
  v_batch_sd uuid[] := '{}';  -- scheduled_days ids written by this batch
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

  -- Pre-pass: ids of every plan_exercises / scheduled_days row this batch writes.
  for v_item in select value from jsonb_array_elements(ops) loop
    if jsonb_typeof(v_item) = 'object'
       and (v_item ->> 'op') in ('PUT', 'PATCH')
       and (v_item ->> 'id') is not null then
      if (v_item ->> 'table') = 'plan_exercises' then
        v_batch_pe := v_batch_pe || (v_item ->> 'id')::uuid;
      elsif (v_item ->> 'table') = 'scheduled_days' then
        v_batch_sd := v_batch_sd || (v_item ->> 'id')::uuid;
      end if;
    end if;
  end loop;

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
       ('workout_plans', 'plan_exercises', 'workout_sessions', 'session_sets', 'scheduled_days') then
      raise exception 'unknown table: %', v_table using errcode = '22023';
    end if;

    -- DELETE (no error if the row is absent)
    if v_op = 'DELETE' then
      if v_table = 'workout_plans' then
        delete from public.workout_plans where id = v_id and user_id = v_uid;
      elsif v_table = 'plan_exercises' then
        delete from public.plan_exercises where id = v_id and user_id = v_uid;
      elsif v_table = 'workout_sessions' then
        delete from public.workout_sessions where id = v_id and user_id = v_uid;
      elsif v_table = 'session_sets' then
        delete from public.session_sets where id = v_id and user_id = v_uid;
      else
        delete from public.scheduled_days where id = v_id and user_id = v_uid;
      end if;
      continue;
    end if;

    -- ------------------------------------------------------------------ plans
    if v_table = 'workout_plans' then
      if v_op = 'PUT' then
        v_old := null;
        v_key := v_data ->> 'template_key';
        if v_key is not null then
          -- Serialise concurrent writers of the same template. Free the key from
          -- any other plan first; sessions/schedule rows are re-pointed to the
          -- new plan after the upsert (the FK needs the new row to exist).
          perform pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(v_uid::text || ':tpl:' || v_key, 0));
          select array_agg(id) into v_old
            from public.workout_plans
           where user_id = v_uid and template_key = v_key and id <> v_id;
          if v_old is not null then
            update public.workout_plans set template_key = null
             where user_id = v_uid and id = any (v_old);
          end if;
        end if;
        insert into public.workout_plans as t
          (id, user_id, template_key, name, goal, level, days_per_week, created_at)
        values
          (v_id, v_uid, v_key, v_data ->> 'name', v_data ->> 'goal',
           v_data ->> 'level', (v_data ->> 'days_per_week')::int,
           coalesce((v_data ->> 'created_at')::timestamptz, now()))
        on conflict (id) do update set
          template_key  = excluded.template_key,
          name          = excluded.name,
          goal          = excluded.goal,
          level         = excluded.level,
          days_per_week = excluded.days_per_week,
          created_at    = coalesce((v_data ->> 'created_at')::timestamptz, t.created_at)
        where t.user_id = v_uid;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
          raise exception 'workout_plans id % is not owned by the caller', v_id using errcode = '42501';
        end if;
        if v_old is not null then
          update public.workout_sessions set plan_id = v_id
           where user_id = v_uid and plan_id = any (v_old);
          update public.scheduled_days set plan_id = v_id
           where user_id = v_uid and plan_id = any (v_old);
          delete from public.workout_plans where user_id = v_uid and id = any (v_old);
        end if;
      else
        v_old := null;
        v_key := v_data ->> 'template_key';
        -- Only converge when the PATCH target is the caller's own row.
        if v_key is not null
           and exists (select 1 from public.workout_plans where id = v_id and user_id = v_uid) then
          perform pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(v_uid::text || ':tpl:' || v_key, 0));
          select array_agg(id) into v_old
            from public.workout_plans
           where user_id = v_uid and template_key = v_key and id <> v_id;
          if v_old is not null then
            update public.workout_plans set template_key = null
             where user_id = v_uid and id = any (v_old);
          end if;
        end if;
        update public.workout_plans set
          template_key  = case when v_data ? 'template_key' then v_key else template_key end,
          name          = case when v_data ? 'name' then v_data ->> 'name' else name end,
          goal          = case when v_data ? 'goal' then v_data ->> 'goal' else goal end,
          level         = case when v_data ? 'level' then v_data ->> 'level' else level end,
          days_per_week = case when v_data ? 'days_per_week' then (v_data ->> 'days_per_week')::int else days_per_week end,
          created_at    = case when v_data ? 'created_at' then (v_data ->> 'created_at')::timestamptz else created_at end
        where id = v_id and user_id = v_uid;
        if v_old is not null then
          update public.workout_sessions set plan_id = v_id
           where user_id = v_uid and plan_id = any (v_old);
          update public.scheduled_days set plan_id = v_id
           where user_id = v_uid and plan_id = any (v_old);
          delete from public.workout_plans where user_id = v_uid and id = any (v_old);
        end if;
      end if;

    -- -------------------------------------------------------- plan_exercises
    elsif v_table = 'plan_exercises' then
      if v_op = 'PUT' then
        v_plan := (v_data ->> 'plan_id')::uuid;
        v_pos  := (v_data ->> 'position')::int;
        if v_plan is not null and v_pos is not null then
          perform pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(v_uid::text || ':pos:' || v_plan::text || ':' || v_pos::text, 0));
          delete from public.plan_exercises
           where user_id = v_uid and plan_id = v_plan and "position" = v_pos
             and id <> v_id and id <> all (v_batch_pe);
        end if;
        insert into public.plan_exercises as t
          (id, user_id, plan_id, exercise_id, "position", sets, reps)
        values
          (v_id, v_uid, v_plan, v_data ->> 'exercise_id', v_pos,
           (v_data ->> 'sets')::int, (v_data ->> 'reps')::int)
        on conflict (id) do update set
          plan_id     = excluded.plan_id,
          exercise_id = excluded.exercise_id,
          "position"  = excluded."position",
          sets        = excluded.sets,
          reps        = excluded.reps
        where t.user_id = v_uid;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
          raise exception 'plan_exercises id % is not owned by the caller', v_id using errcode = '42501';
        end if;
      else
        if v_data ? 'plan_id' or v_data ? 'position' then
          select coalesce(case when v_data ? 'plan_id' then (v_data ->> 'plan_id')::uuid else plan_id end, plan_id),
                 coalesce(case when v_data ? 'position' then (v_data ->> 'position')::int else "position" end, "position")
            into v_plan, v_pos
            from public.plan_exercises where id = v_id and user_id = v_uid;
          if found then
            perform pg_catalog.pg_advisory_xact_lock(
              pg_catalog.hashtextextended(v_uid::text || ':pos:' || v_plan::text || ':' || v_pos::text, 0));
            delete from public.plan_exercises
             where user_id = v_uid and plan_id = v_plan and "position" = v_pos
               and id <> v_id and id <> all (v_batch_pe);
          end if;
        end if;
        update public.plan_exercises set
          plan_id     = case when v_data ? 'plan_id' then (v_data ->> 'plan_id')::uuid else plan_id end,
          exercise_id = case when v_data ? 'exercise_id' then v_data ->> 'exercise_id' else exercise_id end,
          "position"  = case when v_data ? 'position' then (v_data ->> 'position')::int else "position" end,
          sets        = case when v_data ? 'sets' then (v_data ->> 'sets')::int else sets end,
          reps        = case when v_data ? 'reps' then (v_data ->> 'reps')::int else reps end
        where id = v_id and user_id = v_uid;
      end if;

    -- ------------------------------------------------------ workout_sessions
    elsif v_table = 'workout_sessions' then
      if v_op = 'PUT' then
        insert into public.workout_sessions as t (id, user_id, plan_id, plan_name, completed_at)
        values (v_id, v_uid, (v_data ->> 'plan_id')::uuid, v_data ->> 'plan_name',
                coalesce((v_data ->> 'completed_at')::timestamptz, now()))
        on conflict (id) do update set
          plan_id      = excluded.plan_id,
          plan_name    = excluded.plan_name,
          completed_at = excluded.completed_at
        where t.user_id = v_uid;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
          raise exception 'workout_sessions id % is not owned by the caller', v_id using errcode = '42501';
        end if;
      else
        update public.workout_sessions set
          plan_id      = case when v_data ? 'plan_id' then (v_data ->> 'plan_id')::uuid else plan_id end,
          plan_name    = case when v_data ? 'plan_name' then v_data ->> 'plan_name' else plan_name end,
          completed_at = case when v_data ? 'completed_at' then (v_data ->> 'completed_at')::timestamptz else completed_at end
        where id = v_id and user_id = v_uid;
      end if;

    -- ----------------------------------------------------------- session_sets
    elsif v_table = 'session_sets' then
      if v_op = 'PUT' then
        insert into public.session_sets as t
          (id, user_id, session_id, exercise_id, exercise_index, set_index, reps, weight)
        values
          (v_id, v_uid, (v_data ->> 'session_id')::uuid, v_data ->> 'exercise_id',
           (v_data ->> 'exercise_index')::int, (v_data ->> 'set_index')::int,
           (v_data ->> 'reps')::int, (v_data ->> 'weight')::numeric)
        on conflict (id) do update set
          session_id     = excluded.session_id,
          exercise_id    = excluded.exercise_id,
          exercise_index = excluded.exercise_index,
          set_index      = excluded.set_index,
          reps           = excluded.reps,
          weight         = excluded.weight
        where t.user_id = v_uid;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
          raise exception 'session_sets id % is not owned by the caller', v_id using errcode = '42501';
        end if;
      else
        update public.session_sets set
          session_id     = case when v_data ? 'session_id' then (v_data ->> 'session_id')::uuid else session_id end,
          exercise_id    = case when v_data ? 'exercise_id' then v_data ->> 'exercise_id' else exercise_id end,
          exercise_index = case when v_data ? 'exercise_index' then (v_data ->> 'exercise_index')::int else exercise_index end,
          set_index      = case when v_data ? 'set_index' then (v_data ->> 'set_index')::int else set_index end,
          reps           = case when v_data ? 'reps' then (v_data ->> 'reps')::int else reps end,
          weight         = case when v_data ? 'weight' then (v_data ->> 'weight')::numeric else weight end
        where id = v_id and user_id = v_uid;
      end if;

    -- --------------------------------------------------------- scheduled_days
    else
      if v_op = 'PUT' then
        v_date := (v_data ->> 'date')::date;
        -- Serialise concurrent writers of the same date (last writer wins).
        perform pg_catalog.pg_advisory_xact_lock(
          pg_catalog.hashtextextended(v_uid::text || ':date:' || coalesce(v_date::text, ''), 0));
        delete from public.scheduled_days
         where user_id = v_uid and "date" = v_date
           and id <> v_id and id <> all (v_batch_sd);
        insert into public.scheduled_days as t (id, user_id, "date", type, plan_id, "time")
        values (v_id, v_uid, v_date, v_data ->> 'type',
                (v_data ->> 'plan_id')::uuid, (v_data ->> 'time')::time)
        on conflict (id) do update set
          "date"  = excluded."date",
          type    = excluded.type,
          plan_id = excluded.plan_id,
          "time"  = excluded."time"
        where t.user_id = v_uid;
        get diagnostics v_rows = row_count;
        if v_rows = 0 then
          raise exception 'scheduled_days id % is not owned by the caller', v_id using errcode = '42501';
        end if;
      else
        if v_data ? 'date'
           and exists (select 1 from public.scheduled_days where id = v_id and user_id = v_uid) then
          v_date := (v_data ->> 'date')::date;
          perform pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtextextended(v_uid::text || ':date:' || coalesce(v_date::text, ''), 0));
          delete from public.scheduled_days
           where user_id = v_uid and "date" = v_date
             and id <> v_id and id <> all (v_batch_sd);
        end if;
        update public.scheduled_days set
          "date"  = case when v_data ? 'date' then (v_data ->> 'date')::date else "date" end,
          type    = case when v_data ? 'type' then v_data ->> 'type' else type end,
          plan_id = case when v_data ? 'plan_id' then (v_data ->> 'plan_id')::uuid else plan_id end,
          "time"  = case when v_data ? 'time' then (v_data ->> 'time')::time else "time" end
        where id = v_id and user_id = v_uid;
      end if;
    end if;
  end loop;
end;
$$;

revoke execute on function public.apply_workout_ops(jsonb) from public, anon;
grant execute on function public.apply_workout_ops(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. PowerSync replication publication: all six tables are already members;
--    add any that are missing (no-op on the hosted project).
-- ---------------------------------------------------------------------------

do $$
declare
  v_tbl text;
  v_all boolean;
begin
  select puballtables into v_all from pg_catalog.pg_publication where pubname = 'powersync';
  if not found then
    create publication powersync for table
      public.exercises, public.workout_plans, public.plan_exercises,
      public.workout_sessions, public.session_sets, public.scheduled_days;
  elsif not v_all then
    foreach v_tbl in array array['exercises', 'workout_plans', 'plan_exercises',
                                 'workout_sessions', 'session_sets', 'scheduled_days'] loop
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
