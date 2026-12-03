import { usePowerSync, useQuery } from "@powersync/react";
import { toCompilableQuery } from "@powersync/drizzle-driver";
import {createContext, useContext, useMemo, useState} from "react";
import { useAuth } from "@/Features/Auth/Presentation/modals/AuthProvider";

import {
    getEntriesQuery,
    getGoalQuery,
    addEntry,
    deleteEntry
} from "@/Features/WaterTracker/data/repo/LocalHydrationRepo";

import {
    toEntry,
    todayRange
} from "@/Features/WaterTracker/domain/usecases/HydrationUtils";

// Owns the hydration state. Only HydrationProvider calls this; screens use useHydration() to share one copy.
export const useHydrationState = () => {
    const [error, setError] = useState<string | null>(null);
    const db = usePowerSync();
    const { session } = useAuth();

    const userId = session!.user.id;

    const entriesQuery = useQuery(
        toCompilableQuery(getEntriesQuery(db, userId))
    );

    const goalQuery = useQuery(
        toCompilableQuery(getGoalQuery(db, userId))
    );

    const { start, end } = todayRange();

    const entries = entriesQuery.data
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

    const goal = goalQuery.data[0]?.goal_water_ml ?? 2500;

    const loading = entriesQuery.isLoading || goalQuery.isLoading;

    const total = useMemo(() => entries.reduce((sum, entry) => sum + entry.amountMl, 0), [entries])

    const progress = Math.min(total / goal, 1);
    const addWater = async (amountMl: number) => {
        if (!Number.isFinite(amountMl) || amountMl <= 0 || amountMl > 5000) {
            setError("Enter an amount between 1 and 5000 ml");
            return;
        }
        try {
            await addEntry(db,userId,amountMl);
            setError(null);
        } catch (e: any) {
            setError(e.message ?? "Couldn't save that entry");
        }
    };

    const removeWater = async (id: string) => {
        try {
            await deleteEntry(db, userId, id);
        } catch (e: any) {
            setError(e.message ?? "Couldn't remove that entry");
        }
    };

    const removeLastWater = () => {
        console.log(Date.now() + " Removing ");

        if (entries.length >= 1)
            removeWater(entries[entries.length - 1].id);
        else{
            alert("No water to remove");
        }
    }
    /*
    const resetHydration = () => {
        setEntries([]);
        console.log(Date.now() + " Resetting hydration");
    }
     */
    return {
        entries,
        cups:entries.length,
        goal,
        total,
        progress,
        loading,
        error,
        addWater,
        removeWater,
        removeLastWater};
}

export const HydrationContext = createContext<ReturnType<typeof useHydrationState> | null>(null);

export const useHydration = () => {
    const hydration = useContext(HydrationContext);
    if (!hydration) throw new Error("useHydration must be used inside HydrationProvider");
    return hydration;
}
