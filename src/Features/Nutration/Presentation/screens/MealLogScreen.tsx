import {FlatList, Text, View} from 'react-native';
import {useNutrition} from "@/Features/Nutration/Presentation/models/useNutrition";
import MealItem from "@/Features/Nutration/Presentation/components/MealItem";
import {Ionicons} from "@react-native-vector-icons/ionicons";

export default function MealLogScreen() {
    const {entries, getEntryProgress} = useNutrition();
    const isEntriesEmpty = entries.length === 0;

    return(
        <>
            <FlatList
                className={"flex-1 pl-4 pr-4"}
                data={entries}
                keyExtractor={(item) => item.id}
                renderItem={(item) =>
                    <MealItem item={item.item} progress={getEntryProgress(item.item)} />
                }/>
            {isEntriesEmpty &&
                <View className={"flex-1 items-center justify-center"}>
                    <Ionicons name={"fast-food"} size={36} color={"gray"}/>
                    <Text className="flex-1 text-3xl font-bold text-muted mt-4">
                        No meals logged yet!
                    </Text>
                </View>
            }
        </>
    )
}
