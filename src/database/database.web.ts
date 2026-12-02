import {
    PowerSyncDatabase,
    WASQLiteVFS,
} from "@powersync/web";

import type { CommonPowerSyncDatabase } from "@powersync/common";
import { AppSchema } from "./AppSchema";

export function createDatabase(
    userId: string
): CommonPowerSyncDatabase {
    return new PowerSyncDatabase({
        schema: AppSchema,
        database: {
            dbFilename: `fitlife-${userId}.db`,
            vfs: WASQLiteVFS.IDBBatchAtomicVFS,
            worker: "/@powersync/worker.js",
        },
        sync: {
            worker: "/@powersync/worker.js",
        },
    });
}