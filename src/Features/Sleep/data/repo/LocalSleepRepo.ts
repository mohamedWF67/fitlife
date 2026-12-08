import type { CommonPowerSyncDatabase } from "@powersync/common";
import { and, asc, eq } from "drizzle-orm";
import * as Crypto from "expo-crypto";

import { getDrizzle } from "@/database/drizzle";
import { sleepEntries } from "@/database/AppSchema";

import { SleepEntry, SleepRow } from "@/Features/Sleep/domain/entities/SleepLog";
import { canDelete, DELETE_WINDOW_MINUTES, toEntry, validateCycle } from "@/Features/Sleep/domain/usecases/SleepUtils";

async function getUserEntries(
    db: CommonPowerSyncDatabase,
    userId: string
): Promise<SleepEntry[]> {

    const rows = await getDrizzle(db)
        .select()
        .from(sleepEntries)
        .where(eq(sleepEntries.user_id, userId));

    return rows.map(toEntry);
}

export async function addEntry(
    db: CommonPowerSyncDatabase,
    userId: string,
    start: Date,
    end: Date
): Promise<SleepEntry> {

    const existing = await getUserEntries(db, userId);

    const problem = validateCycle(start, end, existing);
    if (problem) throw new Error(problem);

    const row: SleepRow = {
        id: Crypto.randomUUID(),
        start_at: start.toISOString(),
        end_at: end.toISOString(),
        created_at: new Date().toISOString()
    };

    await getDrizzle(db).insert(sleepEntries).values({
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

    const rows = await local
        .select()
        .from(sleepEntries)
        .where(
            and(
                eq(sleepEntries.id, id),
                eq(sleepEntries.user_id, userId)
            )
        );

    if (rows.length === 0) throw new Error("That sleep cycle no longer exists");

    if (!canDelete(toEntry(rows[0]))) {
        throw new Error(`You can only delete a sleep cycle within ${DELETE_WINDOW_MINUTES} minutes of adding it`);
    }

    await local
        .delete(sleepEntries)
        .where(
            and(
                eq(sleepEntries.id, id),
                eq(sleepEntries.user_id, userId)
            )
        );
}

export function getEntriesQuery(
    db: CommonPowerSyncDatabase,
    userId: string
) {
    return getDrizzle(db)
        .select()
        .from(sleepEntries)
        .where(eq(sleepEntries.user_id, userId))
        .orderBy(asc(sleepEntries.end_at));
}
