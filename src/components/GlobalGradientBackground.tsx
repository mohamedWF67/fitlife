import {LinearGradient} from "expo-linear-gradient";
import {useColorScheme} from "react-native";
import {Colors} from "@/styles/Colors";

export default function GlobalGradientBackground() {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    return (<LinearGradient
        style={{position: 'absolute',bottom: 0, left: 0, right: 0, height: '100%'}}
        colors={['transparent', theme.gradient]}
        pointerEvents="none"
    />);
}