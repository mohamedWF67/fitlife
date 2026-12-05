import {
    HydrationEntry,
    Row
} from "@/Features/WaterTracker/domain/entities/HydrationLog";


const toEntry = (row: Row): HydrationEntry => {
    const d = new Date(row.logged_at);
    return {
        id: row.id,
        amountMl: row.amount_ml,
        time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
    };
};

const todayRange = () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { start: start.toISOString(), end: end.toISOString() };
};

const metWaterGoal = (totalMl: number, goalMl: number): boolean =>
    goalMl > 0 && totalMl >= goalMl;

export { toEntry, todayRange, metWaterGoal };