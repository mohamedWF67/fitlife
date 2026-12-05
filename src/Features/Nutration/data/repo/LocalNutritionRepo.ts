import type {CommonPowerSyncDatabase} from "@powersync/common";
import {getDrizzle} from "@/database/drizzle";
import { and, asc, eq, sql } from "drizzle-orm";
import * as Crypto from "expo-crypto";
import { nutritionEntries, profiles} from "@/database/AppSchema";
import {todayRange} from "@/Features/WaterTracker/domain/usecases/HydrationUtils";
import {MealInput, NutritionEntry} from "@/Features/Nutration/domain/entities/NutritionLog";
import {toEntry, validateMeal, dateRange} from "@/Features/Nutration/domain/usecases/NutritionUtils";

export function getTodayEntriesQuery(db: CommonPowerSyncDatabase, userId: string) {
    const { start, end } = todayRange();
    return getDrizzle(db)
        .select()
        .from(nutritionEntries)
        .where(and(
            eq(nutritionEntries.user_id, userId),
            sql`datetime(${nutritionEntries.logged_at}) >= datetime(${start})`,
            sql`datetime(${nutritionEntries.logged_at}) < datetime(${end})`,
        ))
        .orderBy(asc(nutritionEntries.logged_at));
}

export function getDateEntriesQuery(db: CommonPowerSyncDatabase, userId: string, date: Date) {
    const { start, end } = dateRange(date);
    return getDrizzle(db)
        .select()
        .from(nutritionEntries)
        .where(and(
            eq(nutritionEntries.user_id, userId),
            sql`datetime(${nutritionEntries.logged_at}) >= datetime(${start})`,
            sql`datetime(${nutritionEntries.logged_at}) < datetime(${end})`,
        ))
        .orderBy(asc(nutritionEntries.logged_at));
}

// One row per local day that has entries: { date: "2026-12-04", calories: 1840 }
export function getDailyCaloriesQuery(db: CommonPowerSyncDatabase, userId: string) {
    const day = sql<string>`date(${nutritionEntries.logged_at}, 'localtime')`;
    return getDrizzle(db)
        .select({
            date: day,
            calories: sql<number>`sum(${nutritionEntries.calories})`,
        })
        .from(nutritionEntries)
        .where(eq(nutritionEntries.user_id, userId))
        .groupBy(day)
        .orderBy(asc(day));
}

export function getGoalsQuery(db: CommonPowerSyncDatabase, userId: string) {
    return getDrizzle(db)
        .select({
            calories: profiles.goal_calories,
            proteins: profiles.goal_protein_g,
            carbs: profiles.goal_carbs_g,
            fats: profiles.goal_fats_g,
        })
        .from(profiles)
        .where(eq(profiles.id, userId));
}


export async function addEntry(
    db: CommonPowerSyncDatabase,
    userId: string,
    meal: MealInput
): Promise<NutritionEntry> {
    const problem = validateMeal(meal);
    if (problem) throw new Error(problem);

    const row = {
        id: Crypto.randomUUID(),
        user_id: userId,
        name: meal.name.trim(),
        calories: meal.calories,
        protein_g: meal.proteins,
        carbs_g: meal.carbs,
        fats_g: meal.fats,
        logged_at: new Date().toISOString(),
    };

    await getDrizzle(db).insert(nutritionEntries).values(row);
    return toEntry(row);
}

export async function deleteEntry(
    db: CommonPowerSyncDatabase,
    userId: string,
    id: string
): Promise<void> {
    await getDrizzle(db)
        .delete(nutritionEntries)
        .where(and(eq(nutritionEntries.id, id), eq(nutritionEntries.user_id, userId)));
}