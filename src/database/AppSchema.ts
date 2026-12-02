import { column, Schema, Table } from "@powersync/common";

const hydration_entries = new Table(
    {
        user_id: column.text,
        amount_ml: column.integer,
        logged_at: column.text,
    },
    {
        indexes: {
            user_date: ["user_id", "logged_at"],
        },
    }
);

const profiles = new Table({
    display_name: column.text,
    goal_water_ml: column.integer,
    goal_calories: column.integer,
    goal_protein_g: column.integer,
    goal_carbs_g: column.integer,
    goal_fats_g: column.integer,
    created_at: column.text,
});

export const AppSchema = new Schema({
    hydration_entries,
    profiles,
});

export type Database = (typeof AppSchema)["types"];

export type HydrationRow = Database["hydration_entries"];
export type ProfileRow = Database["profiles"];