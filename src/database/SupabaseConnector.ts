import {
    UpdateType,
    type CommonPowerSyncDatabase,
    type PowerSyncBackendConnector, CrudEntry,
} from "@powersync/common";

import { supabase } from "@/services/supabase";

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
                        const { error } = await table.upsert({
                            ...operation.opData,
                            id: operation.id,
                            user_id: this.userId,
                        });

                        if (error) throw error;
                        break;
                    }

                    case UpdateType.PATCH: {
                        const { error } = await table
                            .update(operation.opData ?? {})
                            .eq("id", operation.id)
                            .eq("user_id", this.userId);

                        if (error) throw error;
                        break;
                    }

                    case UpdateType.DELETE: {
                        const { data, error } = await table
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

            await transaction.complete();

        } catch (e) {
            console.error("uploadData failed:", e);
            throw e;
        }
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