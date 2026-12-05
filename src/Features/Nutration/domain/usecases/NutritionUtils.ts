import type { NutritionRow } from "@/database/AppSchema";
import type { MealInput, NutritionEntry } from "@/Features/Nutration/domain/entities/NutritionLog";

// DB row (snake_case columns) -> entity the screens use
export const toEntry = (row: NutritionRow):
    NutritionEntry =>
{
    const d = new Date(row.logged_at);
    return {
        id: row.id,
        name: row.name,
        time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
        calories: row.calories,
        proteins: row.protein_g,
        carbs: row.carbs_g,
        fats: row.fats_g,
    };
};

// Returns an error message, or null if the meal is valid
export function validateMeal(meal: MealInput): string | null {
    const name = meal.name.trim();
    if (name.length < 1 || name.length > 40)
        return "Give the meal a name (1–40 characters)";

    if (!Number.isInteger(meal.calories) || meal.calories < 0 || meal.calories > 5000)
        return "Calories must be a whole number from 0 to 5000";

    const macros: [string, number][] = [["Protein", meal.proteins], ["Carbs", meal.carbs], ["Fats", meal.fats]];
    for (const [label, value] of macros) {
        if (!Number.isFinite(value) || value < 0 || value > 1000) return `${label} must be from 0 to 1000 g`;
    }
    return null;
}

export function metCalorieGoal(totalCalories: number, goal: number, tolerance = 0.1): boolean {
    if (goal <= 0) return false;
    return Math.abs(totalCalories - goal) <= goal * tolerance;
}

export const parseDayKey = (key: string): Date => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
};

export const dateRange = (date: Date) => {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { start: start.toISOString(), end: end.toISOString() };
};