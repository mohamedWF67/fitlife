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

export const workoutPlans = sqliteTable("workout_plans", {
    id: text("id").primaryKey().notNull(),
    template_key: text("template_key"),
    name: text("name").notNull(),
    goal: text("goal").notNull(),
    level: text("level").notNull(),
    days_per_week: integer("days_per_week").notNull(),
    // JSON string: [{ exerciseId, sets, reps }]
    exercises: text("exercises").notNull(),
    created_at: text("created_at").notNull(),
});

export const workoutSessions = sqliteTable("workout_sessions", {
    id: text("id").primaryKey().notNull(),
    plan_ref: text("plan_ref"),
    plan_name: text("plan_name").notNull(),
    completed_at: text("completed_at").notNull(),
});

export const workoutSessionSets = sqliteTable(
    "workout_session_sets",
    {
        id: text("id").primaryKey().notNull(),
        session_id: text("session_id").notNull(),
        exercise_id: text("exercise_id").notNull(),
        exercise_index: integer("exercise_index").notNull(),
        set_index: integer("set_index").notNull(),
        reps: integer("reps").notNull(),
        weight_kg: real("weight_kg").notNull(),
    },
    (table) => [
        index("workout_sets_session").on(table.session_id)
    ]
);

export const workoutSchedule = sqliteTable(
    "workout_schedule",
    {
        id: text("id").primaryKey().notNull(),
        scheduled_on: text("scheduled_on").notNull(),
        day_type: text("day_type").notNull(),
        plan_ref: text("plan_ref"),
        start_time: text("start_time"),
    },
    (table) => [
        index("workout_schedule_date").on(table.scheduled_on)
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
    profiles,
    workout_plans: workoutPlans,
    workout_sessions: workoutSessions,
    workout_session_sets: workoutSessionSets,
    workout_schedule: workoutSchedule,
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
    workout_schedule: {
        tableDefinition: workoutSchedule,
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
export type WorkoutPlanRow = typeof workoutPlans.$inferSelect;
export type WorkoutSessionRow = typeof workoutSessions.$inferSelect;
export type WorkoutSessionSetRow = typeof workoutSessionSets.$inferSelect;
export type WorkoutScheduleRow = typeof workoutSchedule.$inferSelect;
export type WorkoutDraftRow = typeof workoutDrafts.$inferSelect;
