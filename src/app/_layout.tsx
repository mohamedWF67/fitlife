import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import "../../global.css";
import { AuthProvider, useAuth } from '@/Features/Auth/Presentation/modals/AuthProvider';
import { WorkoutProvider } from '@/Features/Workouts/Presentation/models/WorkoutProvider';
import NutritionProvider from '@/Features/Nutration/Presentation/models/NutritionProvider';
import HydrationProvider from '@/Features/WaterTracker/Presentation/models/HydrationProvider';
import {useEffect} from "react";
import {Colors} from "@/styles/Colors";
import {useColorScheme} from "react-native";
import PowerSyncProvider from "@/database/PowerSyncProvider";
import {GestureHandlerRootView} from "react-native-gesture-handler";

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
    const { session, isLoading } = useAuth();
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    useEffect(() => {
        if (!isLoading)
            SplashScreen.hideAsync().catch(() => {});
    }, [isLoading]);

    if (isLoading) return null;

    return (
        <PowerSyncProvider>
            <WorkoutProvider key={session?.user.id ?? "signed-out"}>
                <NutritionProvider>
                    <HydrationProvider>
                        <StatusBar style="dark" />
                        <GestureHandlerRootView style={{ flex: 1 }}>
                        <Stack screenOptions={{
                            headerShown: false,
                            contentStyle: {
                                backgroundColor: theme.background,
                            },
                        }}>
                            <Stack.Protected guard={!!session}>
                                <Stack.Screen name="(tabs)" />
                            </Stack.Protected>

                            <Stack.Protected guard={!session}>
                                <Stack.Screen name="(auth)" />
                            </Stack.Protected>
                        </Stack>
                        </GestureHandlerRootView>
                    </HydrationProvider>
                </NutritionProvider>
            </WorkoutProvider>
        </PowerSyncProvider>
    );
}

// Auth wraps everything, so every feature provider (and every tab) can call useAuth().
export default function RootLayout() {
    return (
        <AuthProvider>
            <RootNavigator />
        </AuthProvider>
    );
}