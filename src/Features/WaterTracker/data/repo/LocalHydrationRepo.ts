import type { CommonPowerSyncDatabase } from "@powersync/common";
import { eq, and } from "drizzle-orm";
import * as Crypto from "expo-crypto";

import { getDrizzle } from "@/database/drizzle";
import { hydrationEntries, profiles } from "@/database/AppSchema";

import {
    HydrationEntry,
    Row
} from "@/Features/WaterTracker/domain/entities/HydrationLog";

import {
    toEntry,
    todayRange
} from "@/Features/WaterTracker/domain/usecases/HydrationUtils";

export async function getTodayEntries(
    db: CommonPowerSyncDatabase,
    userId: string
): Promise<HydrationEntry[]> {

    const local = getDrizzle(db);
    const { start, end } = todayRange();

    const rows = await local
        .select()
        .from(hydrationEntries)
        .where(eq(hydrationEntries.user_id, userId));

    return rows
        .filter(row => {
            const time = new Date(row.logged_at).getTime();

            return time >= new Date(start).getTime()
                && time < new Date(end).getTime();
        })
        .sort((a, b) =>
            new Date(a.logged_at).getTime()
            - new Date(b.logged_at).getTime()
        )
        .map(toEntry);
}

export async function getWaterGoal(
    db: CommonPowerSyncDatabase,
    userId: string
): Promise<number> {

    const local = getDrizzle(db);

    const profile = await local
        .select()
        .from(profiles)
        .where(eq(profiles.id, userId))
        .get();

    return profile?.goal_water_ml ?? 2500;
}

export async function addEntry(
    db: CommonPowerSyncDatabase,
    userId: string,
    amount: number
): Promise<HydrationEntry> {

    const local = getDrizzle(db);

    if (!Number.isInteger(amount) || amount < 1 || amount > 5000) {
        throw new Error("Enter an amount between 1 and 5000 ml");
    }

    const row: Row = {
        id: Crypto.randomUUID(),
        amount_ml: amount,
        logged_at: new Date().toISOString()
    };

    await local.insert(hydrationEntries).values({
        ...row,
        user_id: userId
    });

    return toEntry(row);
}

export async function deleteEntry(
    db: CommonPowerSyncDatabase,
    userId: string,
    id: string
): Promise<void> {

    const local = getDrizzle(db);

    await local
        .delete(hydrationEntries)
        .where(
            and(
                eq(hydrationEntries.id, id),
                eq(hydrationEntries.user_id, userId)
            )
        );
}

export function getEntriesQuery(
    db: CommonPowerSyncDatabase,
    userId: string
) {
    return getDrizzle(db)
        .select()
        .from(hydrationEntries)
        .where(eq(hydrationEntries.user_id, userId));
}

export function getGoalQuery(
    db: CommonPowerSyncDatabase,
    userId: string
) {
    return getDrizzle(db)
        .select()
        .from(profiles)
        .where(eq(profiles.id, userId));
}