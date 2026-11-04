import {useColorScheme,Text, View} from "react-native";
import {Colors} from "@/styles/Colors";
import {Card} from "@/components/Card";
import {AccentButton} from "@/components/AccentButton";

type props = {amount: number, id: string, time: string, removeWater: (id: string) => void}

export default function HydrationEntryItem({amount, id, time,removeWater}: props) {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    const [hours, min] = time.split(":").map(Number);
    const hours12 = (hours % 12 || 12).toString().padStart(2,'0');
    const formattedMin = min.toString().padStart(2,'0');
    const ampm = hours < 12 ? "AM" : "PM";

    return(
        <Card itemsPosition={"row"} className={"justify-between"}>
            <View className={""}>
                <Text className={"text-4xl font-bold text-text-primary"}>
                    {amount.toString() + "ml"}
                </Text>
                <Text className={"text-muted font-semibold"}>
                    {hours12 + ":" + formattedMin + " " + ampm}
                </Text>
            </View>
            <AccentButton onPress={() => removeWater(id)} icon={"trash-bin"}/>
        </Card>
    )
}
