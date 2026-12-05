import {Text, View} from "react-native";
import {Card} from "@/components/Card";
import {AccentButton} from "@/components/AccentButton";

type props = {
    amount: number,
    id: string,
    time: string,
    removeWater: (id: string) => void
    isRemoveAllowed: boolean
}

export default function HydrationEntryItem({amount, id, time,removeWater, isRemoveAllowed}: props) {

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
            {isRemoveAllowed && <AccentButton onPress={() => removeWater(id)} icon={"trash-bin"}/>}
        </Card>
    )
}
