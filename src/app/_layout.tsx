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
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import ProfileProvider from "@/Features/Profile/Presentation/models/ProfileProvider";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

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
                        <ProfileProvider>
                            <StatusBar
                                style={mode === "dark" ? "light" : "dark"}
                            />

                            <Stack
                                screenOptions={{
                                    headerShown: false,
                                    contentStyle: {
                                        backgroundColor: theme.background,
                                    },
                                }}
                            >
                                <Stack.Protected guard={!!session}>
                                    <Stack.Screen name="(tabs)" />
                                </Stack.Protected>

                                <Stack.Protected guard={!session}>
                                    <Stack.Screen name="(auth)" />
                                </Stack.Protected>
                            </Stack>
                        </ProfileProvider>
                    </HydrationProvider>
                </NutritionProvider>
            </WorkoutProvider>
        </PowerSyncProvider>
    );
}

export default function RootLayout() {
    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <QueryClientProvider client={queryClient}>
                <AuthProvider>
                    <RootNavigator />
                </AuthProvider>
            </QueryClientProvider>
        </GestureHandlerRootView>
    );
}