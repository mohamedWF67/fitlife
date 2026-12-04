import {Pressable, Text, View} from 'react-native';
import {Ionicons, type IoniconsIconName} from "@react-native-vector-icons/ionicons";
type props = {
    label?: string;
    onPress?: () => void;
    disabled?: boolean;
    loading?: boolean;
    icon?: IoniconsIconName;
    className?: string;
};

export function AccentButton({label, onPress, disabled, loading, icon, className}: props) {

    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            aria-label={"Save"}
            className={`rounded-2xl p-4 justify-center
            ${disabled ? "bg-border" : "bg-primary"} ${className}`}>
            <View className={"flex-row justify-center items-center"}>
                <Text
                    className={`font-bold text-xl text-center
                    ${disabled ? "text-muted" : "text-white"}`}>
                    {loading ? "Loading" : label}
                </Text>
                {icon && <Ionicons size={24} color={disabled ? "gray" : "white"} name={icon}/>}
            </View>
        </Pressable>
    );
}
