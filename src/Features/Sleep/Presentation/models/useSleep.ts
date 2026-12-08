import {usePowerSync, useQuery} from "@powersync/react";
import {toCompilableQuery} from "@powersync/drizzle-driver";
import {useEffect, useMemo, useState} from "react";
import {useAuth} from "@/Features/Auth/Presentation/modals/AuthProvider";

import {addEntry, deleteEntry, getEntriesQuery} from "@/Features/Sleep/data/repo/LocalSleepRepo";
import {
    buildChart,
    canDelete,
    parseTime,
    recentNights,
    toEntry,
    validateCycle
} from "@/Features/Sleep/domain/usecases/SleepUtils";

const CHART_NIGHTS = 7;
const CLOCK_TICK_MS = 15000;

export const useSleep = () => {
    const [error, setError] = useState<string | null>(null);
    const [now, setNow] = useState(() => Date.now());
    const db = usePowerSync();
    const {session} = useAuth();

    const userId = session!.user.id;

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
        return () => clearInterval(timer);
    }, []);

    const entriesQuery = useQuery(
        toCompilableQuery(getEntriesQuery(db, userId))
    );

    const entries = useMemo(() => entriesQuery.data.map(toEntry), [entriesQuery.data]);

    const {bars, timeLabels, avgHours, avgMinutes, dateRange} = useMemo(
        () => buildChart(recentNights(entries, CHART_NIGHTS)),
        [entries]
    );

    const deletableEntries = useMemo(
        () => entries
            .filter(entry => canDelete(entry, now))
            .sort((a, b) => parseTime(b.createdAt).getTime() - parseTime(a.createdAt).getTime()),
        [entries, now]
    );

    const addSleep = async (start: Date, end: Date): Promise<boolean> => {
        const problem = validateCycle(start, end, entries);
        if (problem) {
            setError(problem);
            return false;
        }
        try {
            await addEntry(db, userId, start, end);
            setError(null);
            return true;
        } catch (e: any) {
            setError(e.message ?? "Couldn't save that sleep cycle");
            return false;
        }
    };

    const removeSleep = async (id: string): Promise<void> => {
        try {
            await deleteEntry(db, userId, id);
            setError(null);
        } catch (e: any) {
            setError(e.message ?? "Couldn't delete that sleep cycle");
        }
    };

    return {
        bars,
        timeLabels,
        avgHours,
        avgMinutes,
        dateRange,
        entries,
        deletableEntries,
        now,
        loading: entriesQuery.isLoading,
        error,
        addSleep,
        removeSleep,
    };
};
