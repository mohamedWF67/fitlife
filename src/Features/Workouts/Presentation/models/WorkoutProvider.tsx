import {
  createContext, useContext, useEffect, useMemo, useRef, useState,
  type Dispatch, type ReactNode, type SetStateAction,
} from 'react';
import { AppState } from 'react-native';
import { usePowerSync, usePowerSyncOrNull, useQuery } from '@powersync/react';
import { toCompilableQuery } from '@powersync/drizzle-driver';
import { randomUUID } from 'expo-crypto';
import { useAuth } from '@/Features/Auth/Presentation/modals/AuthProvider';
import { starterPlans } from '../../data/catalog/starterPlans';
import {
  RECENT_SESSIONS_SQL, WEEKLY_STATS_SQL, clearDraft, finishWorkout as finishWorkoutInDb,
  getPlanExercisesQuery, getPlansQuery, getScheduleQuery, loadDraft, removeScheduledDay as removeScheduledDayInDb,
  saveDraft, savePlan as savePlanInDb, saveScheduledDay as saveScheduledDayInDb,
} from '../../data/repo/PowerSyncWorkoutRepo';
import type { ScheduledDay, WorkoutDraft, WorkoutPlan } from '../../domain/entities/Workout';
import {
  groupSessions, mergePlans, rowToScheduledDay, toWeeklyStats, uiPlanIdMap, type SessionJoinRow,
} from '../../domain/planUtils';
import { dateKey, parseDate, validSet, weekBounds } from '../../domain/workoutUtils';

const DRAFT_SAVE_DELAY_MS = 400;

const newId = () => randomUUID();

function useWorkoutState() {
  const db = usePowerSync();
  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  // Last draft value known to be in sync with the database (restored, saved or cleared).
  const persisted = useRef<WorkoutDraft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ draft: WorkoutDraft | null } | null>(null);
  const finishing = useRef(false);

  const plansQuery = useQuery(toCompilableQuery(getPlansQuery(db)));
  const planExercisesQuery = useQuery(toCompilableQuery(getPlanExercisesQuery(db)));
  const scheduleQuery = useQuery(toCompilableQuery(getScheduleQuery(db)));
  const sessionsQuery = useQuery<SessionJoinRow>(RECENT_SESSIONS_SQL);
  // The week key lives in state so the query params stay stable within a week and
  // refresh when the app returns to the foreground after the week has rolled over.
  const [weekKey, setWeekKey] = useState(() => dateKey(new Date()));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setWeekKey(dateKey(new Date()));
    });
    return () => subscription.remove();
  }, []);
  // Also roll over when the day changes while the app stays open.
  useEffect(() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const handle = setTimeout(() => setWeekKey(dateKey(new Date())), midnight.getTime() - now.getTime());
    return () => clearTimeout(handle);
  }, [weekKey]);
  const { start, end } = useMemo(() => weekBounds(parseDate(weekKey)), [weekKey]);
  const statsQuery = useQuery<Record<'workouts' | 'sets' | 'volume', number>>(
    WEEKLY_STATS_SQL, [start, end, start, end]);

  const plans = useMemo(
    () => mergePlans(plansQuery.data, planExercisesQuery.data, starterPlans),
    [plansQuery.data, planExercisesQuery.data]);
  const schedule = useMemo(() => {
    const uiIds = uiPlanIdMap(plansQuery.data);
    return scheduleQuery.data.flatMap(row => rowToScheduledDay(row, uiIds) ?? []);
  }, [scheduleQuery.data, plansQuery.data]);
  const sessions = useMemo(() => groupSessions(sessionsQuery.data), [sessionsQuery.data]);
  const weeklyStats = toWeeklyStats(statsQuery.data[0]);

  // Restore a stored draft on mount, before startWorkout is allowed to create one.
  useEffect(() => {
    let active = true;
    loadDraft(db)
      .then(stored => {
        if (!active) return;
        persisted.current = stored;
        setDraft(current => current ?? stored);
      })
      .catch(error => console.warn('Could not restore workout draft', error))
      .finally(() => { if (active) setDraftLoaded(true); });
    return () => { active = false; };
  }, [db]);

  // Debounced persistence; clearing (draft === null) is written immediately.
  useEffect(() => {
    if (!draftLoaded || draft === persisted.current) return;
    const toSave = draft;
    pending.current = { draft: toSave };
    const handle = setTimeout(() => {
      timer.current = null;
      pending.current = null;
      persisted.current = toSave;
      (toSave ? saveDraft(db, toSave) : clearDraft(db))
        .catch(error => console.warn('Could not save workout draft', error));
    }, toSave ? DRAFT_SAVE_DELAY_MS : 0);
    timer.current = handle;
    return () => clearTimeout(handle);
  }, [db, draft, draftLoaded]);

  // Unmount / user switch: flush a still-pending write instead of losing it.
  useEffect(() => () => {
    const waiting = pending.current;
    if (!waiting) return;
    pending.current = null;
    (waiting.draft ? saveDraft(db, waiting.draft) : clearDraft(db)).catch(() => undefined);
  }, [db]);

  const savePlan = async (plan: Omit<WorkoutPlan, 'id'> & { id?: string }): Promise<boolean> => {
    try {
      await savePlanInDb(db, plan);
      return true;
    } catch (error) {
      console.warn('Could not save workout plan', error);
      return false;
    }
  };

  const startWorkout = (plan: WorkoutPlan) => {
    if (!draftLoaded || draft) return;
    setDraft({
      planId: plan.id, planName: plan.name,
      exercises: plan.exercises.map(exercise => ({
        exerciseId: exercise.exerciseId,
        sets: Array.from({ length: exercise.sets }, () => ({
          id: newId(), reps: String(exercise.reps), weight: '0', completed: false,
        })),
      })),
    });
  };

  const finishWorkout = async (): Promise<boolean> => {
    if (!draft || finishing.current) return false;
    const completed = draft.exercises.flatMap(exercise => exercise.sets.filter(set => set.completed));
    if (!completed.length || completed.some(set => !validSet(set))) return false;
    finishing.current = true;
    // Cancel any pending debounced write; the finish transaction deletes the stored draft itself.
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    pending.current = null;
    try {
      const saved = await finishWorkoutInDb(db, draft);
      if (saved) {
        persisted.current = null;
        setDraft(null);
      }
      return saved;
    } catch (error) {
      console.warn('Could not save workout', error);
      return false;
    } finally {
      finishing.current = false;
    }
  };

  const saveScheduledDay = async (day: Omit<ScheduledDay, 'id'>): Promise<boolean> => {
    try {
      await saveScheduledDayInDb(db, day);
      return true;
    } catch (error) {
      console.warn('Could not save scheduled day', error);
      return false;
    }
  };

  const removeScheduledDay = async (id: string): Promise<boolean> => {
    try {
      await removeScheduledDayInDb(db, id);
      return true;
    } catch (error) {
      console.warn('Could not remove scheduled day', error);
      return false;
    }
  };

  return {
    plans, sessions, schedule, draft, setDraft: setDraft as Dispatch<SetStateAction<WorkoutDraft | null>>,
    savePlan, startWorkout, finishWorkout, saveScheduledDay, removeScheduledDay, newId, weeklyStats,
  };
}

const WorkoutContext = createContext<ReturnType<typeof useWorkoutState> | null>(null);

export function WorkoutProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const db = usePowerSyncOrNull();

  if (!session || !db) return <>{children}</>;

  return <SignedInWorkoutProvider>{children}</SignedInWorkoutProvider>;
}

function SignedInWorkoutProvider({ children }: { children: ReactNode }) {
  const value = useWorkoutState();
  return <WorkoutContext.Provider value={value}>{children}</WorkoutContext.Provider>;
}

export function useWorkouts() {
  const value = useContext(WorkoutContext);
  if (!value) throw new Error('Workout screens must be inside WorkoutProvider.');
  return value;
}
