import {Text, View} from "react-native";
import {Card} from "@/components/Card";
import {AccentButton} from "@/components/AccentButton";
import {SleepEntry} from "@/Features/Sleep/domain/entities/SleepLog";
import {DELETE_WINDOW_MINUTES, parseTime} from "@/Features/Sleep/domain/usecases/SleepUtils";

type props = {
    entry: SleepEntry,
    now: number,
    removeSleep: (id: string) => void,
}

const moment = (date: Date) =>
    `${date.toLocaleDateString("en-US", {weekday: "short"})} ${date.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"})}`;

export default function SleepEntryItem({entry, now, removeSleep}: props) {
    const start = parseTime(entry.start);
    const end = parseTime(entry.end);
    const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
    const minutesLeft = Math.max(1, Math.ceil(DELETE_WINDOW_MINUTES - (now - parseTime(entry.createdAt).getTime()) / 60000));

    return (
        <Card itemsPosition="row" className="justify-between items-center">
            <View className="flex-1">
                <Text className="text-3xl font-bold text-text-primary">
                    {Math.floor(minutes / 60)}<Text className="text-muted text-lg"> hr </Text>
                    {minutes % 60}<Text className="text-muted text-lg"> min</Text>
                </Text>
                <Text className="text-muted font-semibold">{moment(start)} → {moment(end)}</Text>
                <Text className="text-muted text-xs">Can be deleted for {minutesLeft} more min</Text>
            </View>
            <AccentButton onPress={() => removeSleep(entry.id)} icon="trash-bin"/>
        </Card>
    );
}
