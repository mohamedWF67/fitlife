export interface SleepEntry {
    id: string,
    start: string,
    end: string,
    createdAt: string,
}

export interface SleepChartData {
    bars: {id: string, day: string, top: number, height: number}[],
    timeLabels: string[],
    avgHours: number,
    avgMinutes: number,
    dateRange: string,
}

export type SleepRow = { id: string; start_at: string; end_at: string; created_at: string };
