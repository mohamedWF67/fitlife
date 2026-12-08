import {SleepChartData, SleepEntry, SleepRow} from "@/Features/Sleep/domain/entities/SleepLog";
import {toDayKey} from "@/utils/dates";

const MAX_CYCLE_HOURS = 24;
const DELETE_WINDOW_MINUTES = 10;

const parseTime = (value: string) => new Date(value.includes("T") ? value : value.replace(" ", "T"));

const toEntry = (row: SleepRow): SleepEntry => ({
    id: row.id,
    start: row.start_at,
    end: row.end_at,
    createdAt: row.created_at,
});

const overlapsExisting = (start: Date, end: Date, entries: SleepEntry[]): boolean =>
    entries.some(entry =>
        start.getTime() < parseTime(entry.end).getTime() && end.getTime() > parseTime(entry.start).getTime()
    );

const canDelete = (entry: SleepEntry, now: number = Date.now()): boolean => {
    const age = now - parseTime(entry.createdAt).getTime();
    return age >= 0 && age <= DELETE_WINDOW_MINUTES * 60000;
};

const hoursOf = (date: Date) => date.getHours() + date.getMinutes() / 60;

const formatHour = (hour: number) => {
    const hours24 = ((hour % 24) + 24) % 24;
    return `${hours24 % 12 || 12} ${hours24 < 12 ? "AM" : "PM"}`;
};

const dayMonth = (date: Date) => date.toLocaleDateString("en-GB", {day: "numeric", month: "short"});

const recentNights = (entries: SleepEntry[], count: number): SleepEntry[] =>
    [...entries]
        .sort((a, b) => parseTime(a.end).getTime() - parseTime(b.end).getTime())
        .slice(-count);

const validateCycle = (start: Date, end: Date, existing: SleepEntry[] = []): string | null => {
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "Enter a valid bedtime and wake time";
    if (end.getTime() <= start.getTime()) return "Wake time must be after bedtime";
    if (end.getTime() - start.getTime() > MAX_CYCLE_HOURS * 3600000) return "A sleep cycle can't be longer than 24 hours";
    if (end.getTime() > Date.now()) return "Wake time can't be in the future";
    if (overlapsExisting(start, end, existing)) return "This overlaps a sleep cycle you already logged";
    return null;
};

const emptyChart = (): SleepChartData => ({
    bars: [],
    timeLabels: ["10 PM", "12 AM", "2 AM", "4 AM", "6 AM", "8 AM"],
    avgHours: 0,
    avgMinutes: 0,
    dateRange: "No sleep logged yet",
});

const buildChart = (entries: SleepEntry[]): SleepChartData => {
    if (entries.length === 0) return emptyChart();

    const nights = entries.map(entry => {
        const start = parseTime(entry.start);
        const end = parseTime(entry.end);
        const bedtime = hoursOf(start) - (toDayKey(start) === toDayKey(end) ? 0 : 24);
        return {id: entry.id, date: end, bedtime, wake: hoursOf(end)};
    });

    const axisStart = Math.floor(Math.min(...nights.map(night => night.bedtime)));
    let axisEnd = Math.ceil(Math.max(...nights.map(night => night.wake)));
    if (axisEnd === axisStart) axisEnd += 2;
    if ((axisEnd - axisStart) % 2 !== 0) axisEnd++;
    const span = axisEnd - axisStart;

    const timeLabels: string[] = [];
    for (let hour = axisStart; hour <= axisEnd; hour += 2) timeLabels.push(formatHour(hour));

    const bars = nights.map(night => ({
        id: night.id,
        day: night.date.toLocaleDateString("en", {weekday: "short"}),
        top: (night.bedtime - axisStart) / span * 100,
        height: (night.wake - night.bedtime) / span * 100,
    }));

    const avg = Math.round(nights.reduce((sum, night) => sum + (night.wake - night.bedtime) * 60, 0) / nights.length);

    const first = nights[0].date;
    const last = nights[nights.length - 1].date;
    const dateRange = first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()
        ? `${first.getDate()}–${dayMonth(last)} ${last.getFullYear()}`
        : `${dayMonth(first)} – ${dayMonth(last)} ${last.getFullYear()}`;

    return {bars, timeLabels, avgHours: Math.floor(avg / 60), avgMinutes: avg % 60, dateRange};
};

export {toEntry, recentNights, validateCycle, buildChart, canDelete, parseTime, DELETE_WINDOW_MINUTES};
