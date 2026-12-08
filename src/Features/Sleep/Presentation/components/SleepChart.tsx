import { Card } from "@/components/Card";
import {Text, View} from "react-native";

type props = {
    bars: {id: string, day: string, top: number, height: number}[],
    timeLabels: string[],
    avgHours: number,
    avgMinutes: number,
    dateRange: string,
}

export default function SleepChart({bars, timeLabels, avgHours, avgMinutes, dateRange}: props) {
    return(
        <Card>
            <View>
                <Text className="text-muted font-bold">AVG. TIME ASLEEP</Text>
                <Text className="text-text-primary text-4xl font-extrabold">
                    {avgHours}<Text className="text-muted text-xl"> hr </Text>
                    {avgMinutes}<Text className="text-muted text-xl"> min</Text>
                </Text>
                <Text className="text-muted">{dateRange}</Text>
            </View>
            <View className="h-80 mt-4">
                <View className="absolute top-0 bottom-0 left-0 right-14 flex-row border-r border-border z-20">
                    {bars.map(bar => (
                        <View key={bar.id} className="flex-1 border-l border-border">
                            <View
                                className="absolute left-2 right-2 rounded-3xl bg-primary"
                                style={{top: `${bar.top}%`, height: `${bar.height}%`}}/>
                        </View>
                    ))}
                </View>
                <View className="absolute top-0 bottom-0 left-0 right-0 justify-between z-10">
                    {timeLabels.map(label => (
                        <View key={label} className="flex-row items-center">
                            <View className="flex-1 h-px border-border]"/>
                            <Text className={"w-14 pl-2 text-xs text-muted"}>{label}</Text>
                        </View>
                    ))}
                </View>
            </View>
            <View className="flex-row pr-14">
                {bars.map(bar => (
                    <Text key={bar.id} className="flex-1 text-center text-xs text-muted">{bar.day}</Text>
                ))}
            </View>
        </Card>
    )
}
