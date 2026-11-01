import { Stack } from 'expo-router';
import {Colors} from "@/styles/Colors";
import {useColorScheme} from "react-native";
export default function AuthLayout() {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    return <Stack screenOptions={{ headerShown: false,
        contentStyle: {
            backgroundColor: theme.background,
        },
    }} />;
}