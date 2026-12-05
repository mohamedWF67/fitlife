import type { ProfileRow } from "@/database/AppSchema";
import type { Profile, ProfileInput } from "@/Features/Profile/Domain/entities/Profile";

export const toProfile = (row: ProfileRow): Profile => ({
    id: row.id,
    displayName: row.display_name ?? "",
    goals: {
        waterMl: row.goal_water_ml,
        calories: row.goal_calories,
        proteins: row.goal_protein_g,
        carbs: row.goal_carbs_g,
        fats: row.goal_fats_g,
    },
    createdAt: row.created_at,
});

const inRange = (value: number, min: number, max: number) =>
    Number.isInteger(value) && value >= min && value <= max;

export function validateProfile(input: ProfileInput): string | null {
    if (input.displayName.trim().length > 40) return "Name must be 40 characters or fewer";

    const { waterMl, calories, proteins, carbs, fats } = input.goals;
    if (!inRange(waterMl, 500, 10000)) return "Water goal must be a whole number from 500 to 10000 ml";
    if (!inRange(calories, 800, 6000)) return "Calorie goal must be a whole number from 800 to 6000";

    const macros: [string, number][] = [["Protein", proteins], ["Carbs", carbs], ["Fats", fats]];
    for (const [label, value] of macros) {
        if (!inRange(value, 1, 1000)) return `${label} goal must be a whole number from 1 to 1000 g`;
    }
    return null;
}