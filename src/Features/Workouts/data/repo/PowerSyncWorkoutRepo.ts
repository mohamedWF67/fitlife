import type { CommonPowerSyncDatabase } from "@powersync/common";
import { asc, eq } from "drizzle-orm";
import { randomUUID } from "expo-crypto";

import { getDrizzle } from "@/database/drizzle";
import {
    workoutDrafts,
    workoutPlans,
    workoutSchedule,
    workoutSessions,
    workoutSessionSets,
} from "@/database/AppSchema";

import type { ScheduledDay, WorkoutDraft, WorkoutPlan } from "../../domain/entities/Workout";
import {
    isValidPlanInput,
    parseDraft,
    resolvePlanTarget,
    serializeExercises,
} from "../../domain/planUtils";
import { validSet } from "../../domain/workoutUtils";
import { starterPlans } from "../catalog/starterPlans";

const DRAFT_ID = "current";

// Timestamps synced from Postgres may be formatted differently from client ISO
// strings, so every comparison/sort goes through julianday(). Postgres can also
// deliver a short offset ('2026-12-06 10:00:00+00') for which julianday()
// returns NULL, so ':00' is appended to such values first.
export const RECENT_SESSIONS_SQL = `
SELECT s.id, s.plan_ref, s.plan_name, s.completed_at,
       st.exercise_id, st.exercise_index, st.set_index, st.reps, st.weight_kg
FROM (
  SELECT id, plan_ref, plan_name, completed_at
  FROM workout_sessions
  ORDER BY julianday(completed_at || CASE WHEN completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) DESC, id
  LIMIT 5
) s
LEFT JOIN workout_session_sets st ON st.session_id = s.id
ORDER BY julianday(s.completed_at || CASE WHEN s.completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) DESC,
         s.id, st.exercise_index, st.set_index`;

// Parameters: [weekStart, weekEnd, weekStart, weekEnd] (ISO strings).
export const WEEKLY_STATS_SQL = `
SELECT
  (SELECT COUNT(*) FROM workout_sessions
    WHERE julianday(completed_at || CASE WHEN completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) >= julianday(?)
      AND julianday(completed_at || CASE WHEN completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) < julianday(?)) AS workouts,
  COUNT(st.id) AS sets,
  COALESCE(SUM(st.reps * st.weight_kg), 0) AS volume
FROM workout_session_sets st
JOIN workout_sessions s ON s.id = st.session_id
WHERE julianday(s.completed_at || CASE WHEN s.completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) >= julianday(?)
  AND julianday(s.completed_at || CASE WHEN s.completed_at GLOB '*[+-][0-9][0-9]' THEN ':00' ELSE '' END) < julianday(?)`;

export function getPlansQuery(db: CommonPowerSyncDatabase) {
    return getDrizzle(db).select().from(workoutPlans);
}

export function getScheduleQuery(db: CommonPowerSyncDatabase) {
    return getDrizzle(db)
        .select()
        .from(workoutSchedule)
        .orderBy(asc(workoutSchedule.scheduled_on));
}

export async function savePlan(
    db: CommonPowerSyncDatabase,
    plan: Omit<WorkoutPlan, "id"> & { id?: string }
): Promise<void> {
    if (!isValidPlanInput(plan)) throw new Error("Invalid workout plan");

    const local = getDrizzle(db);

    await local.transaction(async (tx) => {
        const rows = await tx
            .select()
            .from(workoutPlans);

        const target = resolvePlanTarget(plan.id, rows, starterPlans);

        const values = {
            name: plan.name.trim(),
            goal: plan.goal,
            level: plan.level,
            days_per_week: plan.daysPerWeek,
            exercises: serializeExercises(plan.exercises),
        };

        if (target.rowId) {
            const existing = rows.find(row => row.id === target.rowId);
            // Nothing changed: skip the write so no no-op upload is queued.
            if (
                existing &&
                existing.name === values.name &&
                existing.goal === values.goal &&
                existing.level === values.level &&
                existing.days_per_week === values.days_per_week &&
                existing.exercises === values.exercises
            ) {
                return;
            }
            await tx
                .update(workoutPlans)
                .set(values)
                .where(eq(workoutPlans.id, target.rowId));
        } else {
            await tx.insert(workoutPlans).values({
                ...values,
                id: randomUUID(),
                template_key: target.templateKey,
                created_at: new Date().toISOString(),
            });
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
    // place (PATCH keeps the server check constraint satisfied because every
    // field is set, with explicit nulls for a rest day), drop duplicates left by
    // cross-device convergence, or insert a new row when the date is free.
    await db.writeTransaction(async (tx) => {
        const existing = await tx.getAll<{ id: string }>(
            "SELECT id FROM workout_schedule WHERE scheduled_on = ? ORDER BY id",
            [day.date]
        );
        const planRef = isWorkout ? day.planId! : null;
        const startTime = isWorkout ? day.time! : null;

        if (existing.length) {
            const [keep, ...extra] = existing;
            await tx.execute(
                "UPDATE workout_schedule SET day_type = ?, plan_ref = ?, start_time = ? WHERE id = ?",
                [day.type, planRef, startTime, keep.id]
            );
            for (const row of extra) {
                await tx.execute("DELETE FROM workout_schedule WHERE id = ?", [row.id]);
            }
        } else {
            await tx.execute(
                "INSERT INTO workout_schedule (id, scheduled_on, day_type, plan_ref, start_time) VALUES (?, ?, ?, ?, ?)",
                [randomUUID(), day.date, day.type, planRef, startTime]
            );
        }
    });
}

export async function removeScheduledDay(
    db: CommonPowerSyncDatabase,
    id: string
): Promise<void> {
    await getDrizzle(db).delete(workoutSchedule).where(eq(workoutSchedule.id, id));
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

    await getDrizzle(db).transaction(async (tx) => {
        await tx.insert(workoutSessions).values({
            id: sessionId,
            plan_ref: draft.planId,
            plan_name: draft.planName.trim().slice(0, 60) || "Workout",
            completed_at: new Date().toISOString(),
        });

        for (const [exerciseIndex, exercise] of draft.exercises.entries()) {
            for (const [setIndex, set] of exercise.sets.entries()) {
                if (!set.completed) continue;

                await tx.insert(workoutSessionSets).values({
                    id: randomUUID(),
                    session_id: sessionId,
                    exercise_id: exercise.exerciseId,
                    exercise_index: exerciseIndex,
                    set_index: setIndex,
                    reps: Number(set.reps),
                    weight_kg: Number(set.weight),
                });
            }
        }

        await tx.delete(workoutDrafts).where(eq(workoutDrafts.id, DRAFT_ID));
    });

    return true;
}
