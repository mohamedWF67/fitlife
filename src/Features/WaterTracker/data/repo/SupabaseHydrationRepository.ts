import {HydrationEntry, Row} from "@/Features/WaterTracker/domain/entities/HydrationLog";
import {supabase} from "@/services/supabase";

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

export async function getTodayEntries(): Promise<HydrationEntry[]> {
    const { start, end } = todayRange();
    console.log(start, end);
    const { data, error } = await supabase
        .from("hydration_entries")
        .select("id, amount_ml, logged_at")
        .gte("logged_at", start)
        .lt("logged_at", end)
    if (error) throw error;
    return data.map(toEntry);
}

export async function getWaterGoal(): Promise<number> {
    const {data, error} = await supabase
        .from("profiles")
        .select("goal_water_ml")
        .maybeSingle();
    if (error) throw error;
    return data?.goal_water_ml ?? 2000;
}

export async function addEntry(amount: number): Promise<HydrationEntry> {
    const {data, error} = await supabase
        .from("hydration_entries")
        .insert({amount_ml: amount})
        .select("id, amount_ml, logged_at")
        .single();
    if (error) throw error;
    return toEntry(data);
}

export async function deleteEntry(id: string): Promise<void> {
    const {error} = await supabase
        .from("hydration_entries")
        .delete()
        .eq("id", id);
    if (error) throw error;
}