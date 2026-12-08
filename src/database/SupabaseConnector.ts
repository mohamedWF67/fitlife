import {
    UpdateType,
    type CommonPowerSyncDatabase,
    type PowerSyncBackendConnector, CrudEntry,
} from "@powersync/common";

import { supabase } from "@/services/supabase";

const WORKOUT_TABLES = [
    "workout_plans",
    "plan_exercises",
    "workout_sessions",
    "session_sets",
    "scheduled_days",
];

// Postgres errors that can never succeed on retry: data exception (22xxx),
// integrity violation (23xxx) and insufficient privilege (42501).
function isPermanentPostgresError(code: unknown): boolean {
    return typeof code === "string"
        && (code.startsWith("22") || code.startsWith("23") || code === "42501");
}

export class SupabaseConnector
    implements PowerSyncBackendConnector {

    constructor(private readonly userId: string) {}

    async fetchCredentials() {
        const { data, error } =
            await supabase.auth.getSession();

        if (error) throw error;

        const session = data.session;

        if (!session || session.user.id !== this.userId) {
            return null;
        }

        const endpoint =
            process.env.EXPO_PUBLIC_POWERSYNC_URL;

        if (!endpoint) {
            throw new Error("PowerSync URL is missing");
        }

        return {
            endpoint,
            token: session.access_token,
        };
    }

    async uploadData(
        database: CommonPowerSyncDatabase
    ): Promise<void> {
        try {
            const { data, error } =
                await supabase.auth.getSession();

            if (error) throw error;

            if (data.session?.user.id !== this.userId) {
                throw new Error("Invalid synchronization session");
            }

        const transaction =
            await database.getNextCrudTransaction();

        if (!transaction) return;

        // Workout writes go through one RPC per CRUD transaction so that a
        // session and its sets commit (or fail) together on the server.
        const workoutOps = transaction.crud.filter(
            operation => WORKOUT_TABLES.includes(operation.table)
        );

        if (workoutOps.length > 0) {
            await this.uploadWorkoutOps(workoutOps);
        }

        for (const operation of transaction.crud) {

            if (WORKOUT_TABLES.includes(operation.table)) continue;

            if (operation.table === "workout_drafts") {
                throw new Error("workout_drafts is local-only and must not be uploaded");
            }

            if (operation.table === "profiles") {
                await this.uploadProfile(operation);
                continue;
            }

            const transaction =
                await database.getNextCrudTransaction();

            if (!transaction) return;

            for (const operation of transaction.crud) {

                if (operation.table === "profiles") {
                    await this.uploadProfile(operation);
                    continue;
                }

                const syncedTables = [
                    "hydration_entries",
                    "nutrition_entries",
                    "progress_photos",
                    "sleep_entries"
                ];

                if (!syncedTables.includes(operation.table)) {
                    throw new Error(`Unsupported table: ${operation.table}`);
                }

                const table = supabase.from(operation.table);

                switch (operation.op) {

                    case UpdateType.PUT: {
                        const {error} = await table.upsert({
                            ...operation.opData,
                            id: operation.id,
                            user_id: this.userId,
                        });

                        if (error) throw error;
                        break;
                    }

                    case UpdateType.PATCH: {
                        const {error} = await table
                            .update(operation.opData ?? {})
                            .eq("id", operation.id)
                            .eq("user_id", this.userId);

                        if (error) throw error;
                        break;
                    }

                    case UpdateType.DELETE: {
                        const {data, error} = await table
                            .delete()
                            .eq("id", operation.id)
                            .eq("user_id", this.userId)
                            .select("id");

                        if (error) throw error;
                        if (!data?.length) {
                            console.warn("Delete matched 0 rows (RLS?)", operation.table, operation.id);
                        }
                        break;
                    }

                    default:
                        throw new Error("Unsupported operation");
                       }
            }
        }

            await transaction.complete();

        } catch (e) {
            console.error("uploadData failed:", e);
            throw e;
        }
    }

    private async uploadWorkoutOps(operations: CrudEntry[]): Promise<void> {
        const ops = operations.map(operation => ({
            op: operation.op,
            table: operation.table,
            id: operation.id,
            data: operation.opData ?? null,
        }));

        const { error } = await supabase.rpc("apply_workout_ops", { ops });

        if (!error) return;

        if (isPermanentPostgresError(error.code)) {
            // Can never succeed: discard so the queue isn't blocked forever.
            // The next sync checkpoint restores the server state locally.
            console.warn(
                `Discarding workout upload rejected by the server (${error.code}): ${error.message}`
            );
            return;
        }

        // Network, 5xx or unknown error: throw so PowerSync retries later.
        throw error;
    }

    private async uploadProfile(operation: CrudEntry): Promise<void> {
        if (operation.id !== this.userId) {
            throw new Error("Can't change another user's profile");
        }

        if (operation.op !== UpdateType.PATCH) {
            throw new Error("Profiles can only be updated");
        }

        const { error } = await supabase
            .from("profiles")
            .update(operation.opData ?? {})
            .eq("id", this.userId);

        if (error) throw error;
    }
}