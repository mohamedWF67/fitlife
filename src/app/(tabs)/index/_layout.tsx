import {DarkTheme, DefaultTheme, Stack, ThemeProvider} from "expo-router";
import {Colors} from "@/styles/Colors";
import {useColorScheme} from "react-native";
import {Button, Host, RNHostView,Icon, Text, Row} from "@expo/ui";
import {useState} from "react";

export default function indexLayout() {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];
    const [isEditing, setIsEditing] = useState(false);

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
                name="home"
                options={{
                    title: "Dashboard",
                    headerShown: false,
                }}
            />

            <Stack.Screen
                name="profile"

                options={{
                    title: "Profile",
                    headerShown: true,
                }}
            />
        </Stack>
        </ThemeProvider>
    );
}