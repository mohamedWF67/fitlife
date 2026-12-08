import type { CommonPowerSyncDatabase, Transaction } from "@powersync/common";
import { asc, eq } from "drizzle-orm";
import { randomUUID } from "expo-crypto";

import { getDrizzle } from "@/database/drizzle";
import {
    planExercises,
    scheduledDays,
    workoutDrafts,
    workoutPlans,
} from "@/database/AppSchema";

import type { PlanExercise, ScheduledDay, WorkoutDraft, WorkoutPlan } from "../../domain/entities/Workout";
import {
    diffPlanExercises,
    isValidPlanInput,
    parseDraft,
    resolvePlanTarget,
    type PlanExerciseRowLike,
    type PlanRowLike,
} from "../../domain/planUtils";
import { validSet } from "../../domain/workoutUtils";
import { starterPlans } from "../catalog/starterPlans";

const DRAFT_ID = "current";

// Timestamps synced from Postgres may be formatted differently from client ISO
// strings, so every comparison/sort goes through julianday(). Postgres can also
// deliver a short offset ('2026-12-06 10:00:00+00') for which julianday()
// returns NULL, so ':00' is appended to such values first.
export const RECENT_SESSIONS_SQL = `
SELECT s.id, s.plan_id, s.plan_name, s.completed_at,
       st.exercise_id, st.exercise_index, st.set_index, st.reps, st.weight
FROM (
  SELECT id, plan_id, plan_name, completed_at
  FROM workout_sessions
  ORDER BY julianday(completed_at || CASE WHEN completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) DESC, id
  LIMIT 5
) s
LEFT JOIN session_sets st ON st.session_id = s.id
ORDER BY julianday(s.completed_at || CASE WHEN s.completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) DESC,
         s.id, st.exercise_index, st.set_index`;

// Parameters: [weekStart, weekEnd, weekStart, weekEnd] (ISO strings).
export const WEEKLY_STATS_SQL = `
SELECT
  (SELECT COUNT(*) FROM workout_sessions
    WHERE julianday(completed_at || CASE WHEN completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) >= julianday(?)
      AND julianday(completed_at || CASE WHEN completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) < julianday(?)) AS workouts,
  COUNT(st.id) AS sets,
  COALESCE(SUM(st.reps * st.weight), 0) AS volume
FROM session_sets st
JOIN workout_sessions s ON s.id = st.session_id
WHERE julianday(s.completed_at || CASE WHEN s.completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) >= julianday(?)
  AND julianday(s.completed_at || CASE WHEN s.completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) < julianday(?)`;

export function getPlansQuery(db: CommonPowerSyncDatabase) {
    return getDrizzle(db).select().from(workoutPlans);
}

export function getPlanExercisesQuery(db: CommonPowerSyncDatabase) {
    return getDrizzle(db).select().from(planExercises).orderBy(asc(planExercises.position));
}

export function getScheduleQuery(db: CommonPowerSyncDatabase) {
    return getDrizzle(db)
        .select()
        .from(scheduledDays)
        .orderBy(asc(scheduledDays.date));
}

type PlanColumns = Omit<PlanRowLike, "created_at">;

const PLAN_COLUMNS_SQL = "SELECT id, template_key, name, goal, level, days_per_week FROM workout_plans";

async function insertPlanExercise(
    tx: Transaction,
    planId: string,
    position: number,
    exercise: PlanExercise
): Promise<void> {
    await tx.execute(
        'INSERT INTO plan_exercises (id, plan_id, exercise_id, "position", sets, reps) VALUES (?, ?, ?, ?, ?, ?)',
        [randomUUID(), planId, exercise.exerciseId, position, exercise.sets, exercise.reps]
    );
}

async function insertPlan(
    tx: Transaction,
    templateKey: string | null,
    plan: Omit<WorkoutPlan, "id">
): Promise<string> {
    const id = randomUUID();
    await tx.execute(
        "INSERT INTO workout_plans (id, template_key, name, goal, level, days_per_week, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [id, templateKey, plan.name.trim(), plan.goal, plan.level, plan.daysPerWeek, new Date().toISOString()]
    );
    for (const [position, exercise] of plan.exercises.entries()) {
        await insertPlanExercise(tx, id, position, exercise);
    }
    return id;
}

/**
 * Returns the uuid of the plan row for a UI plan id. A starter template that
 * has no row yet is materialized (row + plan_exercises) so foreign keys on
 * scheduled_days.plan_id are valid. Must run inside a write transaction.
 */
export async function ensurePlanRow(tx: Transaction, uiPlanId: string): Promise<string> {
    const rows = await tx.getAll<PlanColumns>(PLAN_COLUMNS_SQL);
    const target = resolvePlanTarget(uiPlanId, rows, starterPlans);
    if (target.rowId) return target.rowId;

    const starter = target.templateKey
        ? starterPlans.find(item => item.id === target.templateKey)
        : undefined;
    if (!starter) throw new Error("Unknown workout plan");

    return insertPlan(tx, starter.id, starter);
}

export async function savePlan(
    db: CommonPowerSyncDatabase,
    plan: Omit<WorkoutPlan, "id"> & { id?: string }
): Promise<void> {
    if (!isValidPlanInput(plan)) throw new Error("Invalid workout plan");

    await db.writeTransaction(async (tx) => {
        const rows = await tx.getAll<PlanColumns>(PLAN_COLUMNS_SQL);
        const target = resolvePlanTarget(plan.id, rows, starterPlans);

        if (!target.rowId) {
            await insertPlan(tx, target.templateKey, plan);
            return;
        }

        const existing = rows.find(row => row.id === target.rowId);
        const name = plan.name.trim();
        // Only touch the plan row when a column changed, so no no-op upload is queued.
        if (
            existing &&
            (existing.name !== name ||
                existing.goal !== plan.goal ||
                existing.level !== plan.level ||
                existing.days_per_week !== plan.daysPerWeek)
        ) {
            await tx.execute(
                "UPDATE workout_plans SET name = ?, goal = ?, level = ?, days_per_week = ? WHERE id = ?",
                [name, plan.goal, plan.level, plan.daysPerWeek, target.rowId]
            );
        }

        // Diff exercises by position: update changed rows in place, insert new
        // positions, delete surplus ones (never delete + reinsert a position).
        const stored = await tx.getAll<PlanExerciseRowLike>(
            'SELECT id, plan_id, exercise_id, "position", sets, reps FROM plan_exercises WHERE plan_id = ?',
            [target.rowId]
        );
        const diff = diffPlanExercises(stored, plan.exercises);

        for (const { id, exercise } of diff.updates) {
            await tx.execute(
                "UPDATE plan_exercises SET exercise_id = ?, sets = ?, reps = ? WHERE id = ?",
                [exercise.exerciseId, exercise.sets, exercise.reps, id]
            );
        }
        for (const { position, exercise } of diff.inserts) {
            await insertPlanExercise(tx, target.rowId, position, exercise);
        }
        for (const id of diff.deletes) {
            await tx.execute("DELETE FROM plan_exercises WHERE id = ?", [id]);
        }
    });
}

export async function saveScheduledDay(
    db: CommonPowerSyncDatabase,
    day: Omit<ScheduledDay, "id">
): Promise<void> {
    const isWorkout = day.type === "Workout";

    if (isWorkout && (!day.planId || !day.time)) {
        throw new Error("A workout day needs a plan and a start time");
    }

    // One entry per date, in ONE CRUD transaction: update the existing row in
    // place (every field is set, with explicit nulls for a rest day, so the
    // server check constraint holds), drop duplicates left by cross-device
    // convergence, or insert a new row when the date is free.
    await db.writeTransaction(async (tx) => {
        const planId = isWorkout ? await ensurePlanRow(tx, day.planId!) : null;
        const time = isWorkout ? day.time! : null;
        const existing = await tx.getAll<{ id: string }>(
            'SELECT id FROM scheduled_days WHERE "date" = ? ORDER BY id',
            [day.date]
        );

        if (existing.length) {
            const [keep, ...extra] = existing;
            await tx.execute(
                'UPDATE scheduled_days SET "type" = ?, plan_id = ?, "time" = ? WHERE id = ?',
                [day.type, planId, time, keep.id]
            );
            for (const row of extra) {
                await tx.execute("DELETE FROM scheduled_days WHERE id = ?", [row.id]);
            }
        } else {
            await tx.execute(
                'INSERT INTO scheduled_days (id, "date", "type", plan_id, "time") VALUES (?, ?, ?, ?, ?)',
                [randomUUID(), day.date, day.type, planId, time]
            );
        }
    });
}

export async function removeScheduledDay(
    db: CommonPowerSyncDatabase,
    id: string
): Promise<void> {
    await getDrizzle(db).delete(scheduledDays).where(eq(scheduledDays.id, id));
}

export async function loadDraft(db: CommonPowerSyncDatabase): Promise<WorkoutDraft | null> {
    const rows = await getDrizzle(db)
        .select()
        .from(workoutDrafts)
        .where(eq(workoutDrafts.id, DRAFT_ID));

    return rows.length ? parseDraft(rows[0].payload) : null;
}

export async function saveDraft(
    db: CommonPowerSyncDatabase,
    draft: WorkoutDraft
): Promise<void> {
    // PowerSync tables are views, so upsert as delete + insert in one transaction.
    await getDrizzle(db).transaction(async (tx) => {
        await tx.delete(workoutDrafts).where(eq(workoutDrafts.id, DRAFT_ID));
        await tx.insert(workoutDrafts).values({
            id: DRAFT_ID,
            payload: JSON.stringify(draft),
            updated_at: new Date().toISOString(),
        });
    });
}

export async function clearDraft(db: CommonPowerSyncDatabase): Promise<void> {
    await getDrizzle(db).delete(workoutDrafts).where(eq(workoutDrafts.id, DRAFT_ID));
}

/**
 * Atomically stores the session, its completed sets and clears the draft in ONE
 * transaction (= one CRUD transaction = one upload RPC). Returns false when the
 * draft has no completed sets or a completed set is invalid.
 */
export async function finishWorkout(
    db: CommonPowerSyncDatabase,
    draft: WorkoutDraft
): Promise<boolean> {
    const completed = draft.exercises.flatMap(exercise =>
        exercise.sets.filter(set => set.completed)
    );

    if (!completed.length || completed.some(set => !validSet(set))) return false;

    const sessionId = randomUUID();

    await db.writeTransaction(async (tx) => {
        // No materializing here: a plan without a row (untouched starter) is stored with plan_id null.
        const rows = await tx.getAll<PlanColumns>(PLAN_COLUMNS_SQL);
        const planId = resolvePlanTarget(draft.planId, rows, starterPlans).rowId;

        await tx.execute(
            "INSERT INTO workout_sessions (id, plan_id, plan_name, completed_at) VALUES (?, ?, ?, ?)",
            [sessionId, planId, draft.planName.trim().slice(0, 60) || "Workout", new Date().toISOString()]
        );

        for (const [exerciseIndex, exercise] of draft.exercises.entries()) {
            for (const [setIndex, set] of exercise.sets.entries()) {
                if (!set.completed) continue;

                await tx.execute(
                    "INSERT INTO session_sets (id, session_id, exercise_id, exercise_index, set_index, reps, weight) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    [randomUUID(), sessionId, exercise.exerciseId, exerciseIndex, setIndex, Number(set.reps), Number(set.weight)]
                );
            }
        }

        await tx.execute("DELETE FROM workout_drafts WHERE id = ?", [DRAFT_ID]);
    });

    return true;
}
