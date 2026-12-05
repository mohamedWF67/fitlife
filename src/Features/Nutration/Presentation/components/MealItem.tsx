import {View,Text} from "react-native";
import {NutritionEntry} from "@/Features/Nutration/domain/entities/NutritionLog";
import AttribuiteItem from "@/Features/Nutration/Presentation/components/AttribuiteItem";
import {Card} from "@/components/Card";

type props = {
    item: NutritionEntry
    progress: {calories: number, proteins: number, carbs: number, fats: number},
    onDelete?: () => void,
    isFiltered?: boolean
}

export default function MealItem({item,progress,onDelete,isFiltered}:props) {
    const [hours, min] = item.time.split(":").map(Number);
    const hours12 = (hours % 12 || 12).toString().padStart(2,'0');
    const formattedMin = min.toString().padStart(2,'0');
    const ampm = hours < 12 ? "AM" : "PM";

    const content = (
        <>
            <View className={"flex items-center pl-2 pr-2 flex-row w-full justify-between"}>
                <Text className={"text-text-primary text-xl font-bold"}>{item.name}</Text>
                <Text className={"text-muted text-xl"}>{`${hours12}:${formattedMin} ${ampm}`}</Text>
            </View>
            <View className={"flex flex-row w-full justify-between flex-wrap"}>
                <AttribuiteItem color={"#b56e26"} name={"Calories"} progress={progress.calories} item={item.calories}/>
                <AttribuiteItem color={"#b56e26"} name={"Proteins"} progress={progress.proteins} item={item.proteins}/>
                <AttribuiteItem color={"#50b1a2"} name={"Carbs"} progress={progress.carbs} item={item.carbs}/>
                <AttribuiteItem color={"#9b3b4f"} name={"Fats"} progress={progress.fats} item={item.fats}/>
            </View>
        </>
    )

    return(
        <>
        {isFiltered ?
            <Card variant={"listItem"}>
                {content}
            </Card>
            :
            <Card variant={"listItem"} onSwipeLeft={onDelete}>
                {content}
            </Card>
        }
        </>
    )
}