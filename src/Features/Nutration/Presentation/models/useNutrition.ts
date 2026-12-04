import {createContext, useContext, useMemo, useState} from "react";
import {DayStatus, MealInput, NutritionEntry} from "@/Features/Nutration/domain/entities/NutritionLog";
import {useAuth} from "@/Features/Auth/Presentation/modals/AuthProvider";
import {usePowerSync, useQuery} from "@powersync/react";
import {toCompilableQuery} from "@powersync/drizzle-driver";
import {
    addEntry,
    deleteEntry,
    getDailyCaloriesQuery,
    getDateEntriesQuery,
    getGoalsQuery,
    getTodayEntriesQuery
} from "@/Features/Nutration/data/repo/LocalNutritionRepo";
import {metCalorieGoal, parseDayKey, toEntry} from "@/Features/Nutration/domain/usecases/NutritionUtils";

export type Macros = { calories: number, proteins: number, carbs: number, fats: number };

const defaultGoals: Macros = { calories: 2000, proteins: 120, carbs: 250, fats: 70 };

export const useNutritionState = () => {

    const db = usePowerSync();
    const { session } = useAuth();
    const userId = session!.user.id;
    const [error, setError] = useState<string | null>(null);
    const [selectedDate, setSelectedDate] = useState<string | null>(null);   // "YYYY-MM-DD"

    const entriesQuery = useQuery(toCompilableQuery(getTodayEntriesQuery(db, userId)));
    const goalsQuery = useQuery(toCompilableQuery(getGoalsQuery(db, userId)));

    const entries: NutritionEntry[] = useMemo(
        () => entriesQuery.data.map(toEntry),
        [entriesQuery.data]
    );
    const goals: Macros = goalsQuery.data[0] ?? defaultGoals;
    const loading = entriesQuery.isLoading || goalsQuery.isLoading;
    const meals = entries.length;

    const totals = useMemo(
        () => entries.reduce(
            (sum, entry) => ({
                calories: sum.calories + entry.calories,
                proteins: sum.proteins + entry.proteins,
                carbs: sum.carbs + entry.carbs,
                fats: sum.fats + entry.fats,
            }),
            { calories: 0, proteins: 0, carbs: 0, fats: 0 }
        ),
        [entries]
    );

    const progress: Macros = {
        calories: Math.min(totals.calories / goals.calories, 1),
        proteins: Math.min(totals.proteins / goals.proteins, 1),
        carbs: Math.min(totals.carbs / goals.carbs, 1),
        fats: Math.min(totals.fats / goals.fats, 1),
    };

    // Every day that has entries, with its calorie total (live: updates when a meal is added/removed)
    const dailyQuery = useMemo(
        () => toCompilableQuery(getDailyCaloriesQuery(db, userId)),
        [db, userId]
    );
    const { data: dailyRows } = useQuery(dailyQuery);

    const dates = useMemo(() => dailyRows.map(r => r.date), [dailyRows]);

    const dayStatuses: DayStatus[] = useMemo(
        () => dailyRows.map(r => ({
            date: r.date,
            metGoal: metCalorieGoal(Number(r.calories), goals.calories),
        })),
        [dailyRows, goals.calories]
    );

    // Entries for the day picked in the calendar (falls back to today until one is picked)
    const selectedQuery = useMemo(
        () => toCompilableQuery(getDateEntriesQuery(
            db, userId, selectedDate ? parseDayKey(selectedDate) : new Date()
        )),
        [db, userId, selectedDate]
    );
    const { data: selectedRows } = useQuery(selectedQuery);

    const selectedEntries: NutritionEntry[] = useMemo(
        () => selectedRows.map(toEntry),
        [selectedRows]
    );

    const getEntryProgress = (entry: NutritionEntry): Macros => ({
        calories: Math.min(entry.calories / (goals.calories / 3), 1),
        proteins: Math.min(entry.proteins / (goals.proteins / 3), 1),
        carbs: Math.min(entry.carbs / (goals.carbs / 3), 1),
        fats: Math.min(entry.fats / (goals.fats / 3), 1),
    });

    const addMeal = async (meal: MealInput): Promise<boolean> => {
        try {
            await addEntry(db, userId, meal);   // validates, then writes locally; PowerSync uploads it
            setError(null);
            return true;
        } catch (e: any) {
            setError(e.message ?? "Couldn't save that meal");
            return false;
        }
    };

    const removeMeal = async (id: string) => {
        try {
            await deleteEntry(db, userId, id);
            setError(null);
        } catch (e: any) {
            setError(e.message ?? "Couldn't remove that meal");
        }
    };

    const removeLastMeal = async () => {
        if (entries.length === 0) {
            setError("No meal to remove");
            return;
        }
        await removeMeal(entries[entries.length - 1].id);
    };

    return {
        entries, meals, goals, totals, progress, loading, error,
        dates, dayStatuses, selectedDate, setSelectedDate, selectedEntries,
        getEntryProgress, addMeal, removeMeal, removeLastMeal,
    };
}

export const NutritionContext = createContext<ReturnType<typeof useNutritionState> | null>(null);

export const useNutrition = () => {
    const nutrition = useContext(NutritionContext);
    if (!nutrition) throw new Error("useNutrition must be used inside NutritionProvider");
    return nutrition;
}