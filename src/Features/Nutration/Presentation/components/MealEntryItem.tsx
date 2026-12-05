import {View, TextInput} from "react-native";
import {Ionicons, IoniconsIconName} from "@react-native-vector-icons/ionicons";

type props = {
    Title: string,
    value: string,
    onChangeText: (text: string) => void,
    color?: string
    icon?: IoniconsIconName,
    isProfile?: boolean
}

export default function MealEntryItem({Title, value, onChangeText,color = "#ff0000", icon = "fast-food",isProfile}:props){
    const placeholder = `Enter ${Title} Intake `;
    return(
        <View className={`flex-row ${isProfile ? "flex-1" : ""} items-center`}>
            <View className={`w-14 rounded-2xl h-14 flex items-center justify-center mr-2`} style={{backgroundColor: color}}>
                <Ionicons name={icon} size={24} color={"white"}/>
            </View>
                <TextInput
                    className={"flex-1 rounded-2xl border-2 border-border p-4 text-muted font-semibold items-center"}
                    placeholder={placeholder}
                    aria-label={Title}
                    keyboardType="number-pad"
                    inputMode={"numeric"}
                    value={value}
                    onChangeText={onChangeText}
                />
        </View>
    );
}