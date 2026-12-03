import {
    UpdateType,
    type CommonPowerSyncDatabase,
    type PowerSyncBackendConnector,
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

            const syncedTables = [
                "hydration_entries",
                "nutrition_entries",
                "progress_photos"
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
                    const { error } = await table
                        .delete()
                        .eq("id", operation.id)
                        .eq("user_id", this.userId);

                    if (error) throw error;
                    break;
                }

                default:
                    throw new Error("Unsupported operation");
            }
        }

        await transaction.complete();
    }
}