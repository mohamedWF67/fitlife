import {DarkTheme, DefaultTheme, Stack, ThemeProvider} from 'expo-router';
import {useColorScheme} from 'react-native';
import {Colors} from '@/styles/Colors';

export default function WorkoutLayout() {
    const mode = useColorScheme() ?? 'light';
    const theme = Colors[mode];

    return (
        <ThemeProvider value={mode === 'dark' ? DarkTheme : DefaultTheme}>
            <Stack
                screenOptions={{
                    headerShown: false,
                    contentStyle: {backgroundColor: theme.background},
                }}
            />
        </ThemeProvider>
    );
}
