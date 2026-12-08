import {useNutrition} from "@/Features/Nutration/Presentation/models/useNutrition";
import {useHydration} from "@/Features/WaterTracker/Presentation/models/useHydration";
import {useSleep} from "@/Features/Sleep/Presentation/models/useSleep";
import {useWorkouts} from "@/Features/Workouts/Presentation/models/WorkoutProvider";
import {formatShortDate} from "@/utils/dates";

export const useDashboard = () => {
    const nutrition = useNutrition();
    const hydration = useHydration();
    const sleep = useSleep();
    const {plans, weeklyStats} = useWorkouts();

    // Same "this week" rule as the Workouts screen; the goal is the first plan's days per week.
    const goal = plans[0]?.daysPerWeek ?? 3;
    const workouts = {
        done: weeklyStats.workouts,
        goal,
        sets: weeklyStats.sets,
        volume: weeklyStats.volume,
        progress: Math.min(weeklyStats.workouts / goal, 1),
    };

    const today = new Date();

    return {today, workouts, nutrition, hydration, sleep};
};
