import {useState} from "react";
import {Platform, Pressable, Text, TextInput, useColorScheme, View} from "react-native";
import DateTimePicker from "@expo/ui/community/datetime-picker";
import {Ionicons, type IoniconsIconName} from "@react-native-vector-icons/ionicons";
import {Card} from "@/components/Card";
import {AccentButton} from "@/components/AccentButton";
import {Colors} from "@/styles/Colors";
import {toDayKey} from "@/utils/dates";

type props = {
    addSleep: (start: Date, end: Date) => Promise<boolean>,
    error: string | null,
}

type fieldProps = {
    label: string,
    icon: IoniconsIconName,
    color: string,
    value: Date,
    onChange: (date: Date) => void,
}

const pad = (n: number) => String(n).padStart(2, "0");

const defaultWake = () => {
    const wake = new Date();
    wake.setHours(7, 0, 0, 0);
    if (wake.getTime() > Date.now()) wake.setDate(wake.getDate() - 1);
    return wake;
};

const hoursBefore = (date: Date, hours: number) => new Date(date.getTime() - hours * 3600000);

const withDay = (base: Date, picked: Date) => {
    const next = new Date(base);
    next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
    return next;
};

const withTime = (base: Date, picked: Date) => {
    const next = new Date(base);
    next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    return next;
};

const dayLabel = (date: Date) => date.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"});

const timeLabel = (date: Date) => date.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"});

const toText = (date: Date) => `${toDayKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;

const fromText = (text: string): Date | null => {
    const match = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const [, y, m, d, h, min] = match.map(Number);
    const date = new Date(y, m - 1, d, h, min);
    return date.getMonth() === m - 1 && h < 24 && min < 60 ? date : null;
};

const durationLabel = (start: Date, end: Date) => {
    const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
    if (minutes <= 0) return "--";
    return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
};

function SleepTimeField({label, icon, color, value, onChange}: fieldProps) {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];
    const [open, setOpen] = useState<"date" | "time" | null>(null);
    const [text, setText] = useState(toText(value));
    const [invalid, setInvalid] = useState(false);

    const changeText = (next: string) => {
        setText(next);
        const parsed = fromText(next);
        setInvalid(parsed === null);
        if (parsed) onChange(parsed);
    };

    return (
        <View className="flex-row items-center">
            <View className="w-14 h-14 rounded-2xl items-center justify-center mr-2" style={{backgroundColor: color}}>
                <Ionicons name={icon} size={24} color="white"/>
            </View>
            <Text className="flex-1 text-text-primary font-bold text-lg">{label}</Text>

            {Platform.OS === "ios" && (
                <DateTimePicker
                    value={value}
                    mode="datetime"
                    display="compact"
                    maximumDate={new Date()}
                    accentColor={theme.primary}
                    themeVariant={mode}
                    onValueChange={(_, date) => onChange(date)}
                />
            )}

            {Platform.OS === "android" && (
                <View className="flex-row gap-2">
                    <Pressable onPress={() => setOpen("date")} className="rounded-2xl border-2 border-border px-3 py-3">
                        <Text className="text-muted font-semibold">{dayLabel(value)}</Text>
                    </Pressable>
                    <Pressable onPress={() => setOpen("time")} className="rounded-2xl border-2 border-border px-3 py-3">
                        <Text className="text-muted font-semibold">{timeLabel(value)}</Text>
                    </Pressable>
                    {open && (
                        <DateTimePicker
                            value={value}
                            mode={open}
                            presentation="dialog"
                            maximumDate={open === "date" ? new Date() : undefined}
                            accentColor={theme.primary}
                            themeVariant={mode}
                            onValueChange={(_, date) => {
                                onChange(open === "date" ? withDay(value, date) : withTime(value, date));
                                setOpen(null);
                            }}
                            onDismiss={() => setOpen(null)}
                        />
                    )}
                </View>
            )}

            {Platform.OS === "web" && (
                <TextInput
                    className={`rounded-2xl border-2 p-4 text-muted font-semibold ${invalid ? "border-red-500" : "border-border"}`}
                    aria-label={label}
                    placeholder="YYYY-MM-DD HH:MM"
                    value={text}
                    onChangeText={changeText}
                />
            )}
        </View>
    );
}

export default function SleepEntryCard({addSleep, error}: props) {
    const [end, setEnd] = useState(defaultWake);
    const [start, setStart] = useState(() => hoursBefore(defaultWake(), 8));
    const [saving, setSaving] = useState(false);
    const [formKey, setFormKey] = useState(0);

    const save = async () => {
        setSaving(true);
        const saved = await addSleep(start, end);
        setSaving(false);
        if (saved) {
            const wake = defaultWake();
            setEnd(wake);
            setStart(hoursBefore(wake, 8));
            setFormKey(key => key + 1);
        }
    };

    return (
        <Card>
            <View className="flex-row justify-between items-center">
                <Text className="text-gray-500 font-bold">ADD SLEEP CYCLE</Text>
                <Text className="text-text-primary font-bold">{durationLabel(start, end)}</Text>
            </View>
            <View key={formKey} className="gap-3">
                <SleepTimeField label="Bedtime" icon="moon" color="#5438be" value={start} onChange={setStart}/>
                <SleepTimeField label="Wake up" icon="sunny" color="#b56e26" value={end} onChange={setEnd}/>
            </View>
            {error && <Text className="text-red-500 font-semibold">{error}</Text>}
            <AccentButton
                label="Add Sleep"
                onPress={save}
                disabled={saving}
                loading={saving}
            />
        </Card>
    );
}
