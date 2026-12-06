import { exerciseById } from '../data/catalog/exercises';
import type {
  ExperienceLevel, PlanExercise, ScheduledDay, WorkoutDraft, WorkoutGoal, WorkoutPlan, WorkoutSession,
} from './entities/Workout';

// Pure helpers: row <-> entity mapping, plan merging and id resolution. No React, no database access.

const goals: readonly string[] = ['Build muscle', 'Get stronger', 'Stay active'];
const levels: readonly string[] = ['Beginner', 'Intermediate', 'Advanced'];

export interface PlanRowLike {
  id: string;
  template_key: string | null;
  name: string;
  goal: string;
  level: string;
  days_per_week: number;
  exercises: string;
  created_at: string;
}

export interface ScheduleRowLike {
  id: string;
  scheduled_on: string;
  day_type: string;
  plan_ref: string | null;
  start_time: string | null;
}

export interface SessionJoinRow {
  id: string;
  plan_ref: string | null;
  plan_name: string;
  completed_at: string;
  exercise_id: string | null;
  exercise_index: number | null;
  set_index: number | null;
  reps: number | null;
  weight_kg: number | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function safeJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** Parses the plan `exercises` JSON. Never throws; invalid entries and unknown exercises are dropped. */
export function parseExercises(value: unknown): PlanExercise[] {
  const parsed = safeJson(value);
  if (!Array.isArray(parsed)) return [];
  const result: PlanExercise[] = [];
  for (const item of parsed) {
    if (!isRecord(item)) continue;
    const { exerciseId, sets, reps } = item;
    if (typeof exerciseId !== 'string' || !(exerciseId in exerciseById)) continue;
    if (!isIntInRange(sets, 1, 8) || !isIntInRange(reps, 1, 30)) continue;
    result.push({ exerciseId, sets, reps });
  }
  return result;
}

export function serializeExercises(exercises: PlanExercise[]): string {
  return JSON.stringify(exercises.map(({ exerciseId, sets, reps }) => ({ exerciseId, sets, reps })));
}

/** UI plan id = template key when the row overrides a starter, otherwise the row uuid. */
export function rowToPlan(row: PlanRowLike): WorkoutPlan {
  return {
    id: row.template_key ?? row.id,
    name: row.name,
    goal: (goals.includes(row.goal) ? row.goal : 'Stay active') as WorkoutGoal,
    level: (levels.includes(row.level) ? row.level : 'Beginner') as ExperienceLevel,
    daysPerWeek: isIntInRange(row.days_per_week, 1, 7) ? row.days_per_week : 3,
    exercises: parseExercises(row.exercises),
  };
}

function time(value: string): number {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * User plans (no template key) newest first, then each starter in order,
 * replaced by the user's row with that template key when one exists.
 */
export function mergePlans(rows: PlanRowLike[], starters: WorkoutPlan[]): WorkoutPlan[] {
  const custom = rows
    .filter(row => row.template_key === null)
    .sort((a, b) => time(b.created_at) - time(a.created_at))
    .map(rowToPlan);
  const starterPlans = starters.map(starter => {
    const override = rows.find(row => row.template_key === starter.id);
    return override ? rowToPlan(override) : starter;
  });
  return [...custom, ...starterPlans];
}

export interface PlanTarget {
  /** Existing row to update, or null to insert a new row with a fresh uuid. */
  rowId: string | null;
  templateKey: string | null;
}

/** Maps a UI plan id (template key, row uuid or undefined) to the row that should be written. */
export function resolvePlanTarget(
  uiId: string | undefined,
  rows: Pick<PlanRowLike, 'id' | 'template_key'>[],
  starters: Pick<WorkoutPlan, 'id'>[],
): PlanTarget {
  if (!uiId) return { rowId: null, templateKey: null };
  if (starters.some(starter => starter.id === uiId)) {
    const row = rows.find(item => item.template_key === uiId);
    return { rowId: row?.id ?? null, templateKey: uiId };
  }
  const byId = rows.find(item => item.id === uiId);
  if (byId) return { rowId: byId.id, templateKey: byId.template_key };
  const byKey = rows.find(item => item.template_key === uiId);
  if (byKey) return { rowId: byKey.id, templateKey: byKey.template_key };
  return { rowId: null, templateKey: null };
}

export function isValidPlanInput(plan: Omit<WorkoutPlan, 'id'>): boolean {
  const name = plan.name.trim();
  return name.length >= 1 && name.length <= 60
    && goals.includes(plan.goal) && levels.includes(plan.level)
    && isIntInRange(plan.daysPerWeek, 1, 7)
    && plan.exercises.length >= 1 && plan.exercises.length <= 30
    && plan.exercises.every(item => isIntInRange(item.sets, 1, 8) && isIntInRange(item.reps, 1, 30));
}

export function rowToScheduledDay(row: ScheduleRowLike): ScheduledDay | null {
  if (row.day_type === 'Rest day') return { id: row.id, date: row.scheduled_on, type: 'Rest day' };
  if (row.day_type !== 'Workout') return null;
  return {
    id: row.id, date: row.scheduled_on, type: 'Workout',
    ...(row.plan_ref ? { planId: row.plan_ref } : {}),
    ...(row.start_time ? { time: row.start_time } : {}),
  };
}

/** Groups the flat "latest sessions LEFT JOIN sets" rows (already ordered) into sessions. Unknown exercises are skipped. */
export function groupSessions(rows: SessionJoinRow[]): WorkoutSession[] {
  const sessions: WorkoutSession[] = [];
  const bySession = new Map<string, WorkoutSession>();
  const byExercise = new Map<string, WorkoutSession['exercises'][number]>();
  for (const row of rows) {
    let session = bySession.get(row.id);
    if (!session) {
      session = { id: row.id, planName: row.plan_name, completedAt: row.completed_at, exercises: [] };
      bySession.set(row.id, session);
      sessions.push(session);
    }
    if (row.exercise_id === null || row.reps === null || row.weight_kg === null) continue;
    if (!(row.exercise_id in exerciseById)) continue;
    const key = `${row.id}:${row.exercise_index}`;
    let exercise = byExercise.get(key);
    if (!exercise) {
      exercise = { exerciseId: row.exercise_id, sets: [] };
      byExercise.set(key, exercise);
      session.exercises.push(exercise);
    }
    exercise.sets.push({ reps: row.reps, weight: row.weight_kg });
  }
  return sessions;
}

export interface WeeklyStats {
  workouts: number;
  sets: number;
  volume: number;
}

export function toWeeklyStats(row: Partial<Record<keyof WeeklyStats, unknown>> | undefined): WeeklyStats {
  const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
  return {
    workouts: num(row?.workouts),
    sets: num(row?.sets),
    volume: Math.round(num(row?.volume) * 100) / 100,
  };
}

/** Parses a stored draft payload; returns null for anything that is not a well-formed draft. */
export function parseDraft(payload: unknown): WorkoutDraft | null {
  const parsed = safeJson(payload);
  if (!isRecord(parsed) || typeof parsed.planId !== 'string' || typeof parsed.planName !== 'string') return null;
  if (!Array.isArray(parsed.exercises) || parsed.exercises.length === 0) return null;
  const exercises: WorkoutDraft['exercises'] = [];
  for (const item of parsed.exercises) {
    if (!isRecord(item) || typeof item.exerciseId !== 'string' || !(item.exerciseId in exerciseById)) return null;
    if (!Array.isArray(item.sets)) return null;
    const sets: WorkoutDraft['exercises'][number]['sets'] = [];
    for (const set of item.sets) {
      if (!isRecord(set) || typeof set.id !== 'string' || typeof set.reps !== 'string'
        || typeof set.weight !== 'string' || typeof set.completed !== 'boolean') return null;
      sets.push({ id: set.id, reps: set.reps, weight: set.weight, completed: set.completed });
    }
    exercises.push({ exerciseId: item.exerciseId, sets });
  }
  return { planId: parsed.planId, planName: parsed.planName, exercises };
}
