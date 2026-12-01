import {createContext, useContext, useEffect, useMemo, useState} from "react";
import { HydrationEntry} from "@/Features/WaterTracker/domain/entities/HydrationLog";
import {
    addEntry,
    deleteEntry,
    getTodayEntries,
    getWaterGoal
} from "@/Features/WaterTracker/data/repo/SupabaseHydrationRepository";

// Owns the hydration state. Only HydrationProvider calls this; screens use useHydration() to share one copy.
export const useHydrationState = () => {
    const [entries, setEntries] = useState<HydrationEntry[]>([]);
    const [goal, setGoal] = useState(2000);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        Promise.all([getTodayEntries(), getWaterGoal()])
            .then(([todayEntries, waterGoal]) => {
                setEntries(todayEntries);
                setGoal(waterGoal);
            })
            .catch(e => setError(e.message ?? "Couldn't load your water log"))
            .finally(() => setLoading(false));
    }, []);

    const total = useMemo(() => entries.reduce((sum, entry) => sum + entry.amountMl, 0), [entries])

    const progress = Math.min(total / goal, 1);
    const addWater = async (amountMl: number) => {
        if (!Number.isFinite(amountMl) || amountMl <= 0 || amountMl > 5000) {
            setError("Enter an amount between 1 and 5000 ml");
            return;
        }
        try {
            const entry = await addEntry(amountMl);
            setEntries(prev => [...prev, entry]);
            setError(null);
        } catch (e: any) {
            setError(e.message ?? "Couldn't save that entry");
        }
    };

    const removeWater = async (id: string) => {
        try {
            await deleteEntry(id);
            setEntries(prev => prev.filter(e => e.id !== id));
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
