import {
    sqliteTable,
    text,
    integer,
    index,
    real
} from "drizzle-orm/sqlite-core";
import { DrizzleAppSchema } from "@powersync/drizzle-driver";

export const hydrationEntries = sqliteTable(
    "hydration_entries",
    {
        id: text("id").primaryKey().notNull(),
        user_id: text("user_id").notNull(),
        amount_ml: integer("amount_ml").notNull(),
        logged_at: text("logged_at").notNull(),
    },
    (table) => [
        index("user_date").on(
            table.user_id,
            table.logged_at
        )
    ]
);

export const nutritionEntries = sqliteTable(
    "nutrition_entries",
    {
    id: text("id").primaryKey().notNull(),
    user_id: text("user_id").notNull(),
    name: text("name").notNull(),
    logged_at: text("logged_at").notNull(),
    calories: integer("calories").notNull(),
    protein_g: real("protein_g").notNull(),
    carbs_g: real("carbs_g").notNull(),
    fats_g: real("fats_g").notNull(),
    },
    (table) => [
        index("user_date").on(
            table.user_id,
            table.logged_at
        )
    ]
);

export const progressPhotos = sqliteTable(
    "progress_photos",
    {
        id: text("id").primaryKey().notNull(),
        user_id: text("user_id").notNull(),
        storage_path: text("storage_path").notNull(),
        taken_at: text("taken_at").notNull(),
    },
    (table) => [
        index("user_taken").on(
            table.user_id,
            table.taken_at
        )
    ]
);

export const sleepEntries = sqliteTable(
    "sleep_entries",
    {
        id: text("id").primaryKey().notNull(),
        user_id: text("user_id").notNull(),
        start_at: text("start_at").notNull(),
        end_at: text("end_at").notNull(),
        created_at: text("created_at").notNull(),
    },
    (table) => [
        index("user_end").on(
            table.user_id,
            table.end_at
        )
    ]
);

export const profiles = sqliteTable("profiles", {
    id: text("id").primaryKey().notNull(),
    display_name: text("display_name"),
    goal_water_ml: integer("goal_water_ml").notNull(),
    goal_calories: integer("goal_calories").notNull(),
    goal_protein_g: integer("goal_protein_g").notNull(),
    goal_carbs_g: integer("goal_carbs_g").notNull(),
    goal_fats_g: integer("goal_fats_g").notNull(),
    created_at: text("created_at"),
});

// Workout tables use the server's names and columns 1:1 (no user_id locally).
export const workoutPlans = sqliteTable("workout_plans", {
    id: text("id").primaryKey().notNull(),
    template_key: text("template_key"),
    name: text("name").notNull(),
    goal: text("goal").notNull(),
    level: text("level").notNull(),
    days_per_week: integer("days_per_week").notNull(),
    created_at: text("created_at").notNull(),
});

export const planExercises = sqliteTable(
    "plan_exercises",
    {
        id: text("id").primaryKey().notNull(),
        plan_id: text("plan_id").notNull(),
        exercise_id: text("exercise_id").notNull(),
        position: integer("position").notNull(),
        sets: integer("sets").notNull(),
        reps: integer("reps").notNull(),
    },
    (table) => [
        index("plan_exercises_plan").on(table.plan_id)
    ]
);

export const workoutSessions = sqliteTable("workout_sessions", {
    id: text("id").primaryKey().notNull(),
    plan_id: text("plan_id"),
    plan_name: text("plan_name").notNull(),
    completed_at: text("completed_at").notNull(),
});

export const sessionSets = sqliteTable(
    "session_sets",
    {
        id: text("id").primaryKey().notNull(),
        session_id: text("session_id").notNull(),
        exercise_id: text("exercise_id").notNull(),
        exercise_index: integer("exercise_index").notNull(),
        set_index: integer("set_index").notNull(),
        reps: integer("reps").notNull(),
        weight: real("weight").notNull(),
    },
    (table) => [
        index("session_sets_session").on(table.session_id)
    ]
);

export const scheduledDays = sqliteTable(
    "scheduled_days",
    {
        id: text("id").primaryKey().notNull(),
        date: text("date").notNull(),
        type: text("type").notNull(),
        plan_id: text("plan_id"),
        time: text("time"),
    },
    (table) => [
        index("scheduled_days_date").on(table.date)
    ]
);

// Local-only (never synced or uploaded): the in-progress workout draft.
export const workoutDrafts = sqliteTable("workout_drafts", {
    id: text("id").primaryKey().notNull(),
    payload: text("payload").notNull(),
    updated_at: text("updated_at").notNull(),
});

export const drizzleSchema = {
    hydration_entries: hydrationEntries,
    nutrition_entries: nutritionEntries,
    progress_photos: progressPhotos,
    sleep_entries: sleepEntries,
    profiles,
    workout_plans: workoutPlans,
    plan_exercises: planExercises,
    workout_sessions: workoutSessions,
    session_sets: sessionSets,
    scheduled_days: scheduledDays,
    workout_drafts: workoutDrafts,
};

// The PowerSync schema needs the localOnly option for workout_drafts, so it is
// built from a variant of drizzleSchema (drizzle itself keeps the plain tables).
export const AppSchema = new DrizzleAppSchema({
    ...drizzleSchema,
    // Skip uploads for UPDATEs that change nothing (e.g. re-saving identical values).
    workout_plans: {
        tableDefinition: workoutPlans,
        options: { ignoreEmptyUpdates: true },
    },
    plan_exercises: {
        tableDefinition: planExercises,
        options: { ignoreEmptyUpdates: true },
    },
    scheduled_days: {
        tableDefinition: scheduledDays,
        options: { ignoreEmptyUpdates: true },
    },
    workout_drafts: {
        tableDefinition: workoutDrafts,
        options: { localOnly: true },
    },
});

export type Database = (typeof AppSchema)["types"];

export type HydrationRow = typeof hydrationEntries.$inferSelect;
export type ProfileRow = typeof profiles.$inferSelect;
export type NutritionRow = typeof nutritionEntries.$inferSelect;
export type ProgressPhotoRow = typeof progressPhotos.$inferSelect;
export type SleepRow = typeof sleepEntries.$inferSelect;
export type WorkoutPlanRow = typeof workoutPlans.$inferSelect;
export type WorkoutSessionRow = typeof workoutSessions.$inferSelect;
export type PlanExerciseRow = typeof planExercises.$inferSelect;
export type SessionSetRow = typeof sessionSets.$inferSelect;
export type ScheduledDayRow = typeof scheduledDays.$inferSelect;
export type WorkoutDraftRow = typeof workoutDrafts.$inferSelect;
