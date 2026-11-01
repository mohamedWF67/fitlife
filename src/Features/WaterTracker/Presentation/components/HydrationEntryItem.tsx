import {useColorScheme, View} from "react-native";
import {Host, Button, Text, Spacer, Row, Column} from '@expo/ui';
import {Colors} from "@/styles/Colors";

type props = {amount: number, id: string, time: string, removeWater: (id: string) => void}

export default function HydrationEntryItem({amount, id, time,removeWater}: props) {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    const [hours, min] = time.split(":").map(Number);
    const hours12 = (hours % 12 || 12).toString().padStart(2,'0');
    const formattedMin = min.toString().padStart(2,'0');
    const ampm = hours < 12 ? "AM" : "PM";

    return(
        <View className="flex-col p-4 rounded-3xl bg-surface">
            <Host   matchContents={{ horizontal: false, vertical: true }}
                    style={{ width: '100%'}}>
                <Row alignment={"center"}>
                    <Column spacing={0} alignment="start">
                        <Text textStyle={{fontSize: 29,fontWeight: "800"}}>{amount.toString() + "ml"}</Text>
                        <Text textStyle={{color: theme.muted}}>{hours12 + ":" + formattedMin + " " + ampm}</Text>
                    </Column>
                    <Spacer flexible/>
                    <Button variant="outlined" onPress={() => removeWater(id)} label={"Remove"}/>
                </Row>
            </Host>
        </View>
    )
}
