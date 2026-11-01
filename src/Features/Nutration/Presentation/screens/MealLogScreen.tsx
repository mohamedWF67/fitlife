import {FlatList, Text, View} from 'react-native';
import {useNutrition} from "@/Features/Nutration/Presentation/models/useNutrition";
import MealItem from "@/Features/Nutration/Presentation/components/MealItem";

export default function MealLogScreen() {
    const {entries, getEntryProgress} = useNutrition();
    const isEntriesEmpty = entries.length === 0;

    return(
        <View className={"flex-1"}>
            {!isEntriesEmpty ?
                <FlatList
                className={"flex-1 pl-4 pr-4"}
                data={entries}
                keyExtractor={(item) => item.id}
                renderItem={(item) =>
                    <MealItem item={item.item} progress={getEntryProgress(item.item)} />
                }/>
                :
                <View className={"flex-1 pl-4 pr-4"}>
                    <Text className={"text-white font-bold text-center"}>No meals logged yet</Text>
                </View>}
        </View>
    )
}
