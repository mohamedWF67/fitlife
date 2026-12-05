const pad = (n: number) => String(n).padStart(2, "0");

export const toDayKey = (date: Date): string =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const parseDayKey = (key: string): Date => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
};

export const formatDayLabel = (date: Date): string =>
    date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

export const isTodayKey = (key: string): boolean => key === toDayKey(new Date());

export const formatDate = (date: Date | string): string => {
    return new Date(date).toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
    });
};

export const formatShortDate = (date: Date | string): string => {
    return new Date(date).toLocaleDateString("en-US", {
        day: "numeric",
        weekday: "short",
        month: "short",
    });
};

export const formatMonthDate = (date: Date | string): string => {
    return new Date(date).toLocaleDateString("en-US", {
        month: "short",
    });
};