import {useMemo} from "react";
import {FlatList , Text, View} from "react-native";
import {DayStatus} from "@/Features/Nutration/domain/entities/NutritionLog";
import {MonthCard} from "@/Features/Nutration/Presentation/components/MonthCard";

type props = {
    days: DayStatus[];
    selectedDate: string | null;
    onSelectDay: (date: string) => void;
};

type Cell = { day: number, date: string, metGoal: boolean } | null;
type Month = { key: string, title: string, cells: Cell[], logged: number, met: number };

const MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];

const pad = (n: number) => String(n).padStart(2, "0");

export default function NutritionCalendar({ days, selectedDate, onSelectDay }: props) {
    const months: Month[] = useMemo(() => {
        const status = new Map(days.map(d => [d.date, d.metGoal]));
        const monthKeys = [...new Set(days.map(d => d.date.slice(0, 7)))].sort().reverse();

        return monthKeys.map(key => {
            const [year, m] = key.split("-").map(Number);
            const month = m - 1;
            const firstWeekday = new Date(year, month, 1).getDay();
            const daysInMonth = new Date(year, month + 1, 0).getDate();

            const cells: Cell[] = Array(firstWeekday).fill(null);
            for (let d = 1; d <= daysInMonth; d++) {
                const date = `${key}-${pad(d)}`;
                const metGoal = status.get(date);
                cells.push(metGoal === undefined ? null : { day: d, date, metGoal });
            }
            while (cells.length % 7 !== 0) cells.push(null);

            const logged = cells.filter(Boolean).length;
            const met = cells.filter(c => c?.metGoal).length;
            return { key, title: `${MONTHS[month]} ${year}`, cells, logged, met };
        });
    }, [days]);

    if (months.length === 0) {
        return (
            <View className="flex-1 items-center justify-center p-6">
                <Text className="text-lg text-muted">No meals logged yet</Text>
            </View>
        );
    }

    return (
        <FlatList
            className="flex-1"
            contentContainerClassName="p-4 gap-4"
            data={months}
            keyExtractor={month => month.key}
            extraData={selectedDate}
            renderItem={({ item }) => (
                <MonthCard
                    month={item}
                    selectedDate={selectedDate}
                    onSelectDay={onSelectDay}
                />
            )}
            initialNumToRender={2}
            windowSize={5}
        />
    );
}