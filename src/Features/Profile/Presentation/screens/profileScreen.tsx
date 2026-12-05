import {Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, useColorScheme, View} from "react-native";
import { styled } from "nativewind";
import { SafeAreaView as RNSafeAreaView } from "react-native-safe-area-context";
import { useEffect, useState } from "react";
import GlobalGradientBackground from "@/components/GlobalGradientBackground";
import { AccentButton } from "@/components/AccentButton";
import { Card } from "@/components/Card";
import { useProfile } from "@/Features/Profile/Presentation/models/useProfile";
import type { ProfileGoals } from "@/Features/Profile/Domain/entities/Profile";
import MealEntryItem from "@/Features/Nutration/Presentation/components/MealEntryItem";
import {Colors} from "@/styles/Colors";
import {IoniconsIconName} from "@react-native-vector-icons/ionicons";

const SafeAreaView = styled(RNSafeAreaView);

type GoalKey = keyof ProfileGoals;

const goalFields: { key: GoalKey, label: string, unit: string, color: string, icon: IoniconsIconName }[] = [
    { key: "waterMl", label: "Water", unit: "ml", color: "#007AFF", icon: "water" },
    { key: "calories", label: "Calories", unit: "kcal", color: "#5039b7", icon: "flame" },
    { key: "proteins", label: "Protein", unit: "g", color: "#b56e26", icon: "fish" },
    { key: "carbs", label: "Carbs", unit: "g", color: "#50b1a2", icon: "leaf" },
    { key: "fats", label: "Fats", unit: "g", color: "#9b3b4f", icon: "fast-food" },
];

const emptyGoals: Record<GoalKey, string> = { waterMl: "", calories: "", proteins: "", carbs: "", fats: "" };

export default function ProfileScreen() {
    const { profile, email, loading, saving, error, saveProfile, signOut } = useProfile();
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    const [name, setName] = useState("");
    const [goals, setGoals] = useState(emptyGoals);
    const [saved, setSaved] = useState(false);
    const [isEditingName, setIsEditingName] = useState(false);

    // Fill the form once the profile arrives (and after it syncs)
    useEffect(() => {
        if (!profile) return;
        setName(profile.displayName);
        setGoals({
            waterMl: String(profile.goals.waterMl),
            calories: String(profile.goals.calories),
            proteins: String(profile.goals.proteins),
            carbs: String(profile.goals.carbs),
            fats: String(profile.goals.fats),
        });
    }, [profile]);

    const onSave = async () => {
        const ok = await saveProfile({
            displayName: name,
            goals: {
                waterMl: Number(goals.waterMl),
                calories: Number(goals.calories),
                proteins: Number(goals.proteins),
                carbs: Number(goals.carbs),
                fats: Number(goals.fats),
            },
        });
        setSaved(ok);
    };

    const memberSince = profile?.createdAt
        ? new Date(profile.createdAt).toLocaleDateString("en-US", { month: "long", year: "numeric" })
        : null;

    const logout = () => {
        if (Platform.OS === "ios" || Platform.OS === "android") {
            Alert.alert("Logout", "Are you sure you want to logout?", [
                { text: "Cancel", style: "cancel" },
                { text: "Logout", onPress: () => console.log("logout") },
            ]);
        }else {
            if (window.confirm("Are you sure you want to logout?")) {
                console.log("logout")
            }
        }
    }

    const SetNameState = () => {
        if (isEditingName)
            onSave();

        setIsEditingName(!isEditingName);
    }

    return <View className="flex-1 pl-4 pr-4 bg-[#18152b]">
        <GlobalGradientBackground/>
        <SafeAreaView className="flex-1">
            <KeyboardAvoidingView behavior="padding">
            <ScrollView contentContainerClassName="gap-2 pb-4" showsVerticalScrollIndicator={false}>
                <View className="flex-row sticky flex-1 justify-between items-center">
                    <Text className="text-4xl font-extrabold text-text-primary mt-4">Profile</Text>
                    <AccentButton label={"logout "} icon={"exit"} onPress={logout}/>
                </View>
                <Card>
                    <View className="flex-row flex-1 items-center gap-2 justify-between">
                        {isEditingName ?
                            <TextInput className="flex-1 rounded-2xl border-2 border-border p-4 text-text-primary"
                            value={name}
                            onChangeText={text => { setName(text); setSaved(false); }}
                            onSubmitEditing={SetNameState}
                            autoFocus={true}/>
                            :
                            <Text className="text-2xl font-bold text-text-primary">
                                {profile?.displayName || "No name set"}
                            </Text>
                        }
                        <AccentButton icon={"pencil"} onPress={SetNameState}/>
                    </View>
                    <Text className="text-muted mt-1">{email}</Text>
                    {memberSince && <Text className="text-muted mt-1">Member since {memberSince}</Text>}
                </Card>

                <Card>
                    <View className="flex-row items-center justify-between">
                        <Text className="text-3xl font-bold text-text-primary mb-2">Daily goals</Text>
                        <AccentButton
                            label={saving ? "Saving…" : "Save"}
                            disabled={loading || saving || !profile}
                            onPress={onSave}
                        />
                    </View>
                    {goalFields.map(field => (
                        <View key={field.key} className="flex-row flex-1 items-center justify-between mb-2 gap-4">
                            <MealEntryItem isProfile={true} icon={field.icon} Title={field.label} color={field.color} value={goals[field.key]} onChangeText={text => {
                                setGoals(g => ({ ...g, [field.key]: text }));
                                setSaved(false);
                            }}/>
                            <Text className="text-muted text-xl font-semibold w-12">{field.unit}</Text>
                        </View>
                    ))}

                    {error && <Text className="text-red-500 mt-2">{error}</Text>}
                    {saved && !error && <Text className="text-green-500 mt-2">Saved</Text>}
                </Card>
            </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    </View>
}