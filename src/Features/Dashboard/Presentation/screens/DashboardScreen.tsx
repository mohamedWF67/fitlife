import {Pressable, ScrollView, Text, View} from "react-native";
import { styled } from "nativewind";
import { SafeAreaView as RNSafeAreaView } from "react-native-safe-area-context";
import GlobalGradientBackground from "@/components/GlobalGradientBackground";
import DashboardCard from "@/Features/Dashboard/Presentation/components/DashboardCard";
import {useDashboard} from "@/Features/Dashboard/Presentation/models/useDashboard";
import {supabase} from "@/services/supabase";
import {formatMonthDate} from "@/utils/dates";
import {AccentButton} from "@/components/AccentButton";
import {useProfile} from "@/Features/Profile/Presentation/models/useProfile";
import {router} from "expo-router";

const SafeAreaView = styled(RNSafeAreaView);

// Same macro colours as NutritionCard.
const macros = [
    {key: "proteins", name: "Proteins", color: "bg-[#b56e26]"},
    {key: "carbs", name: "Carbs", color: "bg-[#50b1a2]"},
    {key: "fats", name: "Fats", color: "bg-[#9b3b4f]"},
] as const;

export default function DashboardScreen() {
    const {today, workouts, nutrition, hydration, sleep} = useDashboard();
    const {profile} = useProfile();

    return <View className="flex-1 pl-4 pr-4 bg-background]">
        <GlobalGradientBackground/>
        <SafeAreaView className="flex-1">
            <ScrollView contentContainerClassName="gap-2 pb-4" showsVerticalScrollIndicator={false}>
                <View className="pt-2">
                    <View className="flex-row items-center justify-between">
                        <View className="flex-1 ">
                            <Text className="text-text-primary text-4xl font-extrabold">
                                {today.toLocaleDateString("en-US", {day: "numeric"})}
                                <Text className="text-muted text-xl pl-1">
                                    {formatMonthDate(today)}
                                </Text>
                            </Text>
                            <Text className="text-text-primary text-2xl font-extrabold">
                                {"Hi "}
                                <Text className="text-muted text-xl font-extrabold">
                                    {profile?.displayName}
                                </Text>
                            </Text>
                        </View>
                        <AccentButton onPress={() => router.push("/(tabs)/home/profile")} label={"Profile "} icon={"person"}>
                        </AccentButton>
                    </View>
                </View>

                <DashboardCard
                    title="Workouts" value={workouts.done} unit={`of ${workouts.goal} this week`}
                    caption={`${workouts.sets} sets · ${workouts.volume.toLocaleString()} kg volume`}
                    progress={workouts.progress} barColor="bg-blue-400"/>

                <DashboardCard
                    title="Nutrition" value={nutrition.totals.calories} unit={`/ ${nutrition.goals.calories} kcal`}
                    caption={`${nutrition.meals} meals today`}
                    progress={nutrition.progress.calories} barColor="bg-[#5438be]">
                    <View className="flex-row gap-3">
                        {macros.map(macro => (
                            <View key={macro.key} className="flex-1 gap-1">
                                <Text className="text-muted">{macro.name}</Text>
                                <Text className="text-text-primary font-bold">{nutrition.totals[macro.key]} / {nutrition.goals[macro.key]} g</Text>
                                <View className="h-2 rounded-2xl overflow-hidden bg-surface-background">
                                    <View className={`h-full rounded-2xl ${macro.color}`}
                                          style={{width: `${nutrition.progress[macro.key] * 100}%`}}/>
                                </View>
                            </View>
                        ))}
                    </View>
                </DashboardCard>

                <DashboardCard
                    title="Hydration" value={hydration.total} unit={`/ ${hydration.goal} ml`}
                    caption={`${hydration.cups} Intake`}
                    progress={hydration.progress} barColor="bg-blue-400"/>

                <DashboardCard
                    title="Sleep" value={`${sleep.avgHours}h ${sleep.avgMinutes}m`} unit="avg"
                    caption={sleep.dateRange}>
                    <View className="h-32 flex-row">
                        {sleep.bars.map(bar => (
                            <View key={bar.id} className="flex-1">
                                <View/>
                                <View className="absolute left-2 right-2 rounded-3xl bg-primary"
                                      style={{top: `${bar.top}%`, height: `${bar.height}%`}}/>
                            </View>
                        ))}
                    </View>
                    <View className="flex-row">
                        {sleep.bars.map(bar => (
                            <Text key={bar.id} className="flex-1 text-center text-xs text-muted">{bar.day}</Text>
                        ))}
                    </View>
                </DashboardCard>
            </ScrollView>
        </SafeAreaView>
    </View>
}
