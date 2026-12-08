import {DarkTheme, DefaultTheme, Stack, ThemeProvider} from "expo-router";
import {Colors} from "@/styles/Colors";
import {useColorScheme} from "react-native";

export default function NutritionLayout() {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    return (
        <ThemeProvider value={mode === "dark" ? DarkTheme : DefaultTheme}>
        <Stack
            screenOptions={{
                headerTransparent: false,
                contentStyle: {
                    backgroundColor: theme.background,
                },
                headerStyle: {
                    backgroundColor: theme.background
                },
                headerTintColor: theme.text
            }}
        >
            <Stack.Screen
                name="index"
                options={{
                    title: "Nutrition",
                    headerShown: false,
                }}
            />

            <Stack.Screen
                name="MealLog"
                options={{
                    title: "Meal Log",
                    headerBackTitle: "Nutrition"
                }}
            />

            <Stack.Screen
                name="MealEntry"
                options={{
                    title: "Add Meal",
                    headerTintColor: theme.text,
                    headerTransparent: true
                }}
            />
        </Stack>
        </ThemeProvider>
    );
}