import {usePowerSync, useQuery} from "@powersync/react";
import {toCompilableQuery} from "@powersync/drizzle-driver";
import {useMemo, useState} from "react";
import {useAuth} from "@/Features/Auth/Presentation/modals/AuthProvider";

import {addEntry, getEntriesQuery} from "@/Features/Sleep/data/repo/LocalSleepRepo";
import {buildChart, recentNights, toEntry, validateCycle} from "@/Features/Sleep/domain/usecases/SleepUtils";

const CHART_NIGHTS = 7;

export const useSleep = () => {
    const [error, setError] = useState<string | null>(null);
    const db = usePowerSync();
    const {session} = useAuth();

    const userId = session!.user.id;

    const entriesQuery = useQuery(
        toCompilableQuery(getEntriesQuery(db, userId))
    );

    const entries = useMemo(() => entriesQuery.data.map(toEntry), [entriesQuery.data]);

    const {bars, timeLabels, avgHours, avgMinutes, dateRange} = useMemo(
        () => buildChart(recentNights(entries, CHART_NIGHTS)),
        [entries]
    );

    const addSleep = async (start: Date, end: Date): Promise<boolean> => {
        const problem = validateCycle(start, end);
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

    return {
        bars,
        timeLabels,
        avgHours,
        avgMinutes,
        dateRange,
        entries,
        loading: entriesQuery.isLoading,
        error,
        addSleep,
    };
};
