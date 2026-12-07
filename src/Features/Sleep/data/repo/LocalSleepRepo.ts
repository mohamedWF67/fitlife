import type { CommonPowerSyncDatabase } from "@powersync/common";
import { and, asc, eq } from "drizzle-orm";
import * as Crypto from "expo-crypto";

import { getDrizzle } from "@/database/drizzle";
import { sleepEntries } from "@/database/AppSchema";

import { SleepEntry, SleepRow } from "@/Features/Sleep/domain/entities/SleepLog";
import { toEntry, validateCycle } from "@/Features/Sleep/domain/usecases/SleepUtils";

export async function addEntry(
    db: CommonPowerSyncDatabase,
    userId: string,
    start: Date,
    end: Date
): Promise<SleepEntry> {

    const problem = validateCycle(start, end);
    if (problem) throw new Error(problem);

    const row: SleepRow = {
        id: Crypto.randomUUID(),
        start_at: start.toISOString(),
        end_at: end.toISOString()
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

    await getDrizzle(db)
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
