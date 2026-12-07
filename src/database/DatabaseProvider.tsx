import { ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, View, Text } from "react-native";

import { PowerSyncContext } from "@powersync/react";
import { SyncStreamConnectionMethod, type CommonPowerSyncDatabase } from "@powersync/common";

import { createDatabase } from "./database";
import { SupabaseConnector } from "./SupabaseConnector";
import {getDrizzle} from "@/database/drizzle";
import {hydrationEntries, profiles} from "@/database/AppSchema";

type Props = {
    children: ReactNode;
    userId: string;
};

export default function DatabaseProvider({children, userId}: Props) {

    const [database, setDatabase] = useState<CommonPowerSyncDatabase | null>(null);

    const [error, setError] = useState("");

    useEffect(() => {
        const db = createDatabase(userId);
        let active = true;

        async function initialize() {
            try {
                await db.init();

                if (!active) return;

                setDatabase(db);

                db.connect(new SupabaseConnector(userId), {
                    connectionMethod: SyncStreamConnectionMethod.WEB_SOCKET,
                })
                    .then(async () => {
                        console.log("PowerSync connection started");

                        await db.waitForFirstSync();

                        console.log("First synchronization completed");
                        const entries = await getDrizzle(db).$count(hydrationEntries);
                        const profilesCount = await getDrizzle(db).$count(profiles);

                        console.log("Local hydration count:", entries);
                        console.log("Local profile count:", profilesCount);

                        const pending = await db.getAll("SELECT id, data FROM ps_crud ORDER BY id");
                        console.log("Pending uploads:", pending.length, pending);
                    })
                    .catch(console.error);

            } catch (e) {
                if (active) setError(String(e));
            }
        }

        const initialization = initialize();

        return () => {
            active = false;

            initialization
                .then(() => db.close())
                .catch(console.error);
        };
    }, [userId]);

    if (error) {
        return <Text>{error}</Text>;
    }

    if (!database) {
        return (
            <View className="flex-1 items-center justify-center">
                <ActivityIndicator size="large" />
            </View>
        );
    }

    return (
        <PowerSyncContext.Provider value={database}>
            {children}
        </PowerSyncContext.Provider>
    );
}