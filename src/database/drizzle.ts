import { wrapPowerSyncWithDrizzle } from "@powersync/drizzle-driver";
import type { CommonPowerSyncDatabase } from "@powersync/common";
import { drizzleSchema } from "./AppSchema";

export function getDrizzle(
    db: CommonPowerSyncDatabase
) {
    return wrapPowerSyncWithDrizzle(db, {
        schema: drizzleSchema
    });
}