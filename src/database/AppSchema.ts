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

export const drizzleSchema = {
    hydration_entries: hydrationEntries,
    nutrition_entries: nutritionEntries,
    progress_photos: progressPhotos,
    sleep_entries: sleepEntries,
    profiles
};

export const AppSchema = new DrizzleAppSchema(drizzleSchema);

export type Database = (typeof AppSchema)["types"];

export type HydrationRow = typeof hydrationEntries.$inferSelect;
export type ProfileRow = typeof profiles.$inferSelect;
export type NutritionRow = typeof nutritionEntries.$inferSelect;
export type ProgressPhotoRow = typeof progressPhotos.$inferSelect;
export type SleepRow = typeof sleepEntries.$inferSelect;
