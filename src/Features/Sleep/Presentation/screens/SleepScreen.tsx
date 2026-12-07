import {KeyboardAvoidingView, Platform, ScrollView, View} from "react-native";
import { styled } from "nativewind";
import { SafeAreaView as RNSafeAreaView } from "react-native-safe-area-context";
import GlobalGradientBackground from "@/components/GlobalGradientBackground";
import SleepChart from "@/Features/Sleep/Presentation/components/SleepChart";
import SleepEntryCard from "@/Features/Sleep/Presentation/components/SleepEntryCard";
import {useSleep} from "@/Features/Sleep/Presentation/models/useSleep";

const SafeAreaView = styled(RNSafeAreaView);

export default function SleepScreen() {
    const {bars, timeLabels, avgHours, avgMinutes, dateRange, addSleep, error} = useSleep();

    return <View className="flex-1 pl-4 pr-4 bg-background items-center">
        <GlobalGradientBackground/>
        <SafeAreaView className="flex-1 w-full max-w-160">
            <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : "height"}>
                <ScrollView contentContainerClassName="gap-4 pb-6" showsVerticalScrollIndicator={false}>
                    <SleepChart bars={bars} timeLabels={timeLabels} avgHours={avgHours} avgMinutes={avgMinutes} dateRange={dateRange}/>
                    <SleepEntryCard addSleep={addSleep} error={error}/>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    </View>
}
