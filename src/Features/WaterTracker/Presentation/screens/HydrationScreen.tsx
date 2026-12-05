import {Animated, KeyboardAvoidingView, Platform, View, Text} from 'react-native';
import HydrationProgress from "@/Features/WaterTracker/Presentation/components/HydrationProgress";
import {useHydration} from "@/Features/WaterTracker/Presentation/models/useHydration";
import { styled } from "nativewind";
import { SafeAreaView as RNSafeAreaView } from "react-native-safe-area-context";
import HydrationEntryItem from "@/Features/WaterTracker/Presentation/components/HydrationEntryItem";
import FlatList = Animated.FlatList;
import Reanimated from "react-native-reanimated";
import GlobalGradientBackground from "@/components/GlobalGradientBackground";
import {Ionicons} from "@react-native-vector-icons/ionicons";
import {useCallback} from "react";
import {useFocusEffect} from "expo-router";
import {isTodayKey} from "@/utils/dates";

const SafeAreaView = styled(RNSafeAreaView);

export default function HydrationScreen() {
    const {
        entries,
        cups,
        goal,
        total,
        progress,
        loading,
        addWater,
        removeWater,
        removeLastWater,
        selectedDate,
        setSelectedDate,
        selectedEntries,
        dayStatuses
    } = useHydration();

    const isSelectedToday = selectedDate === null || isTodayKey(selectedDate);
    const isFiltered = selectedDate !== null && !isSelectedToday;
    const filteredEntries = isFiltered ? selectedEntries : entries;

    // Back to today whenever the screen is opened again
    useFocusEffect(
        useCallback(() => {
            setSelectedDate(null);
        }, [setSelectedDate])
    );

    const shownTotal = filteredEntries.reduce((sum, e) => sum + e.amountMl, 0);
    const shownProgress = Math.min(shownTotal / goal, 1);

    return <View className="flex-1 pl-4 pr-4 bg-background">
        <GlobalGradientBackground/>
        <Reanimated.View className={"absolute left-0 right-0 rounded-tl-3xl rounded-tr-3xl bottom-0 bg-blue-400"}
                         style={{height: `${shownProgress * 100}%`,transitionProperty: 'height',
                             transitionDuration: 300,transitionTimingFunction: 'ease-in-out'}}/>
        <SafeAreaView className="flex-1 items-center">
            <KeyboardAvoidingView
                className="flex-1 max-w-160 w-full"
                behavior={Platform.OS === "ios" ? "padding" : "height"}
            >
                    <FlatList
                        className="flex-1"
                        contentContainerStyle={{ flexGrow: 1 }}
                        data={filteredEntries} keyExtractor={(item) => item.id} renderItem={({item}) =>
                        <View className="mb-2">
                            <HydrationEntryItem
                                isRemoveAllowed={!isFiltered}
                                key={item.id} id={item.id} amount={item.amountMl} time={item.time}
                                removeWater={() => removeWater(item.id)} />
                        </View>
                    }
                        ListEmptyComponent={
                            <View className="flex-1 items-center justify-center">
                                <Ionicons
                                    name="water"
                                    size={36}
                                    color="gray"
                                />
                                <Text className="text-3xl font-bold text-muted mt-4">
                                    Start drinking water!
                                </Text>
                            </View>
                        }
                    />
            <View className="pt-3 pb-3">
                <HydrationProgress selectedDate={selectedDate} setSelectedDate={setSelectedDate} selectedEntries={selectedEntries} dayStatuses={dayStatuses} cups={cups} entries={filteredEntries} removeLastWater={() => removeLastWater()} addWater={addWater} loading={loading} total={total} progress={progress} goal={goal} />
            </View>
        </KeyboardAvoidingView>
        </SafeAreaView>
        </View>
}