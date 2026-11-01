import { Stack } from "expo-router";
import {useColorScheme} from "react-native";
import {Colors} from "@/styles/Colors";

export default function NutritionLayout() {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    return (
        <Stack
            screenOptions={{
                contentStyle: {
                    backgroundColor: theme.background,
                },
            }}>
            <Stack.Screen
                name="index"
                options={{
                    title: "Nutrition",
                    headerShown: false
                }}
            />
            <Stack.Screen
                name="MealLog"
                options={{
                    title: "Meal Log",
                    headerTintColor: theme.text
                }}
            />
            <Stack.Screen
                name="MealEntry"
                options={{
                    title: "Add Meal",
                    headerTintColor: theme.text
                }}
            />
        </Stack>
    );
}