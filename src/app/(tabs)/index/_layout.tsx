import { Stack } from "expo-router";
import {Colors} from "@/styles/Colors";
import {useColorScheme} from "react-native";

export default function indexLayout() {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    return (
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
                    title: "Dashboard",
                    headerShown: false,
                }}
            />

            <Stack.Screen
                name="profile"
                options={{
                    title: "profile",
                    headerShown: true,
                }}
            />
        </Stack>
    );
}