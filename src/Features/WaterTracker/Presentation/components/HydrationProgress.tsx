import { Pressable, Text, View} from "react-native";
import {Host, Button, Picker, Row, Spacer, BottomSheet, RNHostView} from '@expo/ui';
import {useState} from "react";
import Animated, { FadeIn,} from "react-native-reanimated";
import {TextInput} from "react-native"
import {Card} from "@/components/Card";
import {parseDayKey} from "@/Features/Nutration/domain/usecases/NutritionUtils";
import {DayStatus} from "@/Features/Nutration/domain/entities/NutritionLog";
import {formatDayLabel, isTodayKey} from "@/utils/dates";
import {AccentButton} from "@/components/AccentButton";
import NutritionCalendar from "@/Features/Nutration/Presentation/components/NutritionCalender";

type props = {
    total: number,
    cups: number,
    goal: number,
    progress: number,
    addWater: (amount: number) => void,
    loading?: boolean,
    removeLastWater: () => void,
    entries: any[],
    selectedDate: string | null,
    setSelectedDate: (date: string | null) => void,
    selectedEntries: any[],
    dayStatuses: DayStatus[],
}
const QuickAmounts = [250,500,750];
export default function HydrationProgress({total,cups, goal, progress, addWater,removeLastWater,entries,dayStatuses, selectedDate, setSelectedDate}: props) {
    const [quickAmount, setQuickAmount] = useState<number | "Custom">(QuickAmounts[0]);
    const [customAmount, setCustomAmount] = useState("");
    const isCustomAmount = quickAmount === "Custom";
    const remainingAmount = Math.max(goal - total,0);
    const isGoalReached = progress < 1;

    const [isPresented, setIsPresented] = useState(false);
    const isSelectedToday = selectedDate === null || isTodayKey(selectedDate);
    const isFiltered = selectedDate !== null && !isSelectedToday;

    const handleSelectDay = (date: string) => {
        setSelectedDate(date);
        setIsPresented(false);
    };

    const clearFilter = () => setSelectedDate(null);
    const filterLabel = formatDayLabel(selectedDate ? parseDayKey(selectedDate) : new Date());

    return(
        <Card>
            <View className={"flex-row justify-between gap-2"}>
                <AccentButton  className={"flex-1"} label={filterLabel} onPress={() => setIsPresented(true)}/>
                {isFiltered && <AccentButton variant="outline" icon={"calendar-number-outline"} onPress={() => clearFilter()}/> }
            </View>
            { !isFiltered && <>
            <View className={"flex-row justify-between"}>
                <View>
                    <Animated.Text
                        key={total}
                        entering={FadeIn.duration(100)}
                        className="text-text-primary text-4xl font-extrabold">{total}
                    </Animated.Text>
                    <Pressable onLongPress={() => console.log("Long press")}>
                    <Animated.Text
                        className="text-muted text-left"
                        entering={FadeIn.duration(100)}>{goal}
                    </Animated.Text>
                    </Pressable>
                </View>
                <View>
                    <Pressable onLongPress={() => console.log("Long press")}>
                        {isGoalReached ?
                            <Animated.Text
                                entering={FadeIn.duration(100)}
                                className="text-text-primary text-4xl font-extrabold">
                                {remainingAmount}
                                <Text className={"text-muted text-xs text-left"}>
                                    Left
                                </Text>
                            </Animated.Text>
                            :
                            <Text className="text-text-primary text-4xl font-extrabold">
                                Completed
                            </Text>
                        }
                    </Pressable>
                    <Animated.Text
                        className="text-muted text-right"
                        entering={FadeIn.duration(100)}>
                        {cups} Intake
                    </Animated.Text>
                </View>
            </View>
            <Host matchContents={{ vertical: true}}>
                <Row>
                    <Button variant="outlined" disabled={entries.length == 0} onPress={() => removeLastWater()} label={"-"}/>
                    <Spacer flexible />
                    <Picker selectedValue={quickAmount} onValueChange={setQuickAmount}>
                        {QuickAmounts.map(f => (
                            <Picker.Item key={f} label={f.toString()} value={f} />
                        ))}
                        <Picker.Item key={"Custom"} label={"Custom"} value={"Custom"} />
                    </Picker>
                    <Spacer flexible />
                    <Button variant="outlined" disabled={customAmount == "" && isCustomAmount} onPress={() => {
                    if (!isCustomAmount)addWater(quickAmount)
                        else
                    {
                        addWater(Number(customAmount))
                        setCustomAmount("")
                    }
                    }} label={"+"}/>
                </Row>
            </Host>
            {isCustomAmount && (
                    <TextInput
                        className={"w-full rounded-2xl border-2 border-border p-4 mt-2 mb-2 text-muted"}
                        autoFocus={true}
                        placeholder="Enter custom number"
                        keyboardType="numeric"
                        value={customAmount}
                        onChangeText={setCustomAmount}
                    />
            )}
            <View className={"flex flex-row items-center h-7 rounded-2xl overflow-hidden"}>
                <Animated.View className={"bg-border absolute w-full h-full rounded-2xl"} />
                <Animated.View
                    className={"bg-blue-400 h-full rounded-2xl absolute"}
                    style={{width: `${progress * 100}%`,transitionProperty: 'width', transitionDuration: 400, transitionTimingFunction: 'ease-in-out'}} />
                <Text className={"text-text-secondary font-semibold pl-2"}>
                    {isGoalReached ? Math.round(progress * 100) + "% of daily goal" : "Goal reached"}
                </Text>
            </View>
            </>
            }
            <BottomSheet
                isPresented={isPresented}
                onDismiss={() => setIsPresented(false)}
                snapPoints={["half", "full"]}>
                <RNHostView>
                    <View className="flex-1">
                        <NutritionCalendar
                            days={dayStatuses}
                            selectedDate={selectedDate}
                            onSelectDay={handleSelectDay}
                        />
                    </View>
                </RNHostView>
            </BottomSheet>
        </Card>
    )
}
