import {Pressable, Text, View} from 'react-native';
import {Ionicons, type IoniconsIconName} from "@react-native-vector-icons/ionicons";

import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withTiming,
} from "react-native-reanimated";
import {cva} from "class-variance-authority";

type props = {
    label?: string;
    onPress?: () => void;
    disabled?: boolean;
    loading?: boolean;
    icon?: IoniconsIconName;
    className?: string;
    variant?: "filled" | "outline";
};

const buttonVariants = cva(
    "rounded-2xl p-4 justify-center",
    {
        variants: {
            variant: {
                filled: "bg-primary",
                outline: "border-primary border-2",
            },
            disabled: {
                true: "bg-muted",
                false: "",
            },
        },
        compoundVariants: [
            {
                variant: "filled",
                disabled: true,
                className: "bg-border",
            },
        ],
        defaultVariants: {
            variant: "filled",
            disabled: false,
        },
    }
);

export function AccentButton({label, onPress, disabled, loading, icon, className,variant = "filled"}: props) {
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
            className={buttonVariants({ variant, disabled,className })}>
            <Animated.View style={animatedStyle} className={"flex-row justify-center items-center"}>
                <Text
                    className={`font-bold text-xl text-center ${
                        variant === "filled"
                            ? (disabled ? "text-muted" : "text-white")
                            : "text-muted"
                    }`}
                >
                    {loading ? "Loading" : label}
                </Text>
                {icon && <Ionicons size={24} color={variant === "filled" ? "white" : "gray"} name={icon}/>}
            </Animated.View>
        </Pressable>
    );
}
