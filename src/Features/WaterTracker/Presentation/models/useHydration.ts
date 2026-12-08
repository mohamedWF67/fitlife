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
    todayRange,
    metWaterGoal,
} from "@/Features/WaterTracker/domain/usecases/HydrationUtils";
import { toDayKey } from "@/utils/dates";
import {DayStatus} from "@/Features/Nutration/domain/entities/NutritionLog";
import {scheduleReminder, scheduleTestReminder} from "@/utils/notifications";
// Owns the hydration state. Only HydrationProvider calls this; screens use useHydration() to share one copy.
export const useHydrationState = () => {
    const [error, setError] = useState<string | null>(null);
    const [selectedDate, setSelectedDate] = useState<string | null>(null);   // "YYYY-MM-DD"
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

    // One status per day that has entries
    const dayStatuses: DayStatus[] = useMemo(() => {
        const totals = new Map<string, number>();
        for (const row of entriesQuery.data) {
            const day = toDayKey(new Date(row.logged_at));
            totals.set(day, (totals.get(day) ?? 0) + row.amount_ml);
        }
        return [...totals].map(([date, totalMl]) => ({ date, metGoal: metWaterGoal(totalMl, goal) }));
    }, [entriesQuery.data, goal]);

// Entries for the day picked in the calendar
    const selectedEntries = useMemo(() => {
        if (!selectedDate) return [];
        return entriesQuery.data
            .filter(row => toDayKey(new Date(row.logged_at)) === selectedDate)
            .sort((a, b) => new Date(a.logged_at).getTime() - new Date(b.logged_at).getTime())
            .map(toEntry);
    }, [entriesQuery.data, selectedDate]);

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
            if (total + amountMl < goal) {
                await scheduleReminder(
                    "Hydration",
                    1,
                    "Drink some water! \nYou still need to drink " + (goal - total - amountMl) + " ml");
            }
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


    return {
        entries,
        cups:entries.length,
        goal,
        total,
        progress,
        loading,
        error,
        dayStatuses,
        selectedDate,
        setSelectedDate,
        selectedEntries,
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
