import {Pressable, Text, View} from 'react-native';
import {Ionicons, type IoniconsIconName} from "@react-native-vector-icons/ionicons";

import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withTiming,
} from "react-native-reanimated";

type props = {
    label?: string;
    onPress?: () => void;
    disabled?: boolean;
    loading?: boolean;
    icon?: IoniconsIconName;
    className?: string;
};

export function AccentButton({label, onPress, disabled, loading, icon, className}: props) {
    const scale = useSharedValue(1);

    const animatedStyle = useAnimatedStyle(() => {
        return {
            transform: [{scale: scale.value}],
        };
    });

    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            onPressIn={() => {
                scale.value = withTiming(0.8, { duration: 120 });
            }}
            onPressOut={() => {
                scale.value = withTiming(1, { duration: 120 });
            }}
            aria-label={label}
            className={`rounded-2xl p-4 justify-center
            ${disabled ? "bg-border" : "bg-primary"} ${className}`}>
            <Animated.View style={animatedStyle} className={"flex-row justify-center items-center"}>
                <Text
                    className={`font-bold text-xl text-center
                    ${disabled ? "text-muted" : "text-white"}`}>
                    {loading ? "Loading" : label}
                </Text>
                {icon && <Ionicons size={24} color={disabled ? "gray" : "white"} name={icon}/>}
            </Animated.View>
        </Pressable>
    );
}
