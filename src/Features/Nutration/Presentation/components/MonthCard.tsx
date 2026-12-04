import { memo } from "react";
import {Pressable, Text, View} from "react-native";
import {Ionicons} from "@react-native-vector-icons/ionicons";

type monthProps = {
    month: Month;
    selectedDate: string | null;
    onSelectDay: (date: string) => void;
};

type Cell = { day: number, date: string, metGoal: boolean } | null;
type Month = { key: string, title: string, cells: Cell[], logged: number, met: number };

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const CELL_WIDTH = { width: "14.2857%" } as const;
export  const MonthCard = memo(function MonthCard({ month, selectedDate, onSelectDay }: monthProps) {
    return (
        <View className="rounded-3xl pb-3">
            <View className="border-b border-border">
                <Text className="text-3xl font-bold text-text-secondary">
            {month.met}/{month.logged}
                </Text>
                <Text className="text-base text-muted mt-1">
                    Goals met in {month.title}
                </Text>
            </View>
            <View className="flex-row flex-wrap px-2 pt-3">
                {WEEKDAYS.map(w => (
                    <Text
                        key={w}
                        style={CELL_WIDTH}
                        className="text-center font-semibold text-text-secondary py-2"
                    >
                        {w}
                    </Text>
                ))}
                {month.cells.map((cell, i) => {
                    if (!cell) return <View key={`${month.key}-${i}`} style={CELL_WIDTH} />;

                    const selected = cell.date === selectedDate;
                    return (<Pressable
                            key={cell.date}
                            style={CELL_WIDTH}
                            onPress={() => onSelectDay(cell.date)}
                            aria-label={`${cell.date}, goal ${cell.metGoal ? "met" : "missed"}`}
                            className={`items-center py-2 gap-1.5 rounded-2xl
                            ${selected ? "bg-surface-background border border-primary" : ""}`}>
                            <Text className="text-sm text-text-secondary">{cell.day}</Text>
                            <View className={`w-8 h-8 rounded-full items-center justify-center
                                ${cell.metGoal ? "bg-[#B8E0C2]" : "bg-[#D6D6D6]"}`}>
                                <Ionicons name={cell.metGoal ? "checkmark" : "close"}
                                          size={16}
                                          color={cell.metGoal ? "#3E7A4E" : "#7A7A7A"}/>
                            </View>
                    </Pressable>);
                })}
            </View>
        </View>
    );
});