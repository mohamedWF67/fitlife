import {FlatList, Text, View} from 'react-native';
import {useNutrition} from "@/Features/Nutration/Presentation/models/useNutrition";
import MealItem from "@/Features/Nutration/Presentation/components/MealItem";
import {Ionicons} from "@react-native-vector-icons/ionicons";
import {AccentButton} from "@/components/AccentButton";
import {useCallback, useState} from "react";
import NutritionCalendar from "@/Features/Nutration/Presentation/components/NutritionCalender";
import {BottomSheet, RNHostView} from "@expo/ui";
import {parseDayKey} from "@/Features/Nutration/domain/usecases/NutritionUtils";
import {useFocusEffect} from "expo-router";

export default function MealLogScreen() {
    const {
        entries, getEntryProgress, dayStatuses,
        selectedDate, setSelectedDate, selectedEntries, removeMeal
    } = useNutrition();
    const [isPresented, setIsPresented] = useState(false);
    const isFiltered = selectedDate !== null;
    const filteredEntries = isFiltered ? selectedEntries : entries;

    useFocusEffect(
        useCallback(() => {
            setSelectedDate(null);
        }, [setSelectedDate])
    );

    const handleSelectDay = (date: string) => {
        setSelectedDate(date);
        setIsPresented(false);
    };

    const clearFilter = () => {
        setSelectedDate(null);
    };

    function formatDate(date: Date | string): string {
        return new Date(date).toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric",
        });
    }

    const filterLabel = selectedDate
        ? formatDate(parseDayKey(selectedDate))
        : formatDate(new Date());

    return (
        <>
            <View className={"flex-row justify-between m-4 gap-4"}>
                <AccentButton
                    className={"flex-1"}
                    label={filterLabel}
                    onPress={() => setIsPresented(true)}
                />
                {isFiltered &&
                <AccentButton
                    className={"flex-1"}
                    label={"Reset Filter"}
                    onPress={clearFilter}
                />
                }
            </View>
            <FlatList
                className="flex-1 px-4"
                contentContainerStyle={{ flexGrow: 1 }}
                data={filteredEntries}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => (
                    <MealItem
                        onDelete={() => removeMeal(item.id)}
                        item={item}
                        isFiltered={isFiltered}
                        progress={getEntryProgress(item)}
                    />
                )}
                ListEmptyComponent={
                    <View className="flex-1 items-center justify-center">
                        <Ionicons
                            name="fast-food"
                            size={36}
                            color="gray"
                        />
                        <Text className="text-3xl font-bold text-muted mt-4">
                            No meals logged yet!
                        </Text>
                    </View>
                }
            />
            <View className="h-28" />
            <BottomSheet
                isPresented={isPresented}
                onDismiss={() => setIsPresented(false)}
                snapPoints={["half", "full"]}
            >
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
        </>
    );
}
