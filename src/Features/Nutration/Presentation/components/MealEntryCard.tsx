import {Ref, useImperativeHandle, useState} from "react";
import MealEntryItem from "@/Features/Nutration/Presentation/components/MealEntryItem";
import { Card } from "@/components/Card";
import {AccentButton} from "@/components/AccentButton";
import {Colors} from "@/styles/Colors";
import {Alert, Platform, useColorScheme, View} from "react-native";
import {MealInput} from "@/Features/Nutration/domain/entities/NutritionLog";
import {Host, Picker} from "@expo/ui";
import {MealMacros} from "@/Features/Nutration/domain/entities/NutritionScan";
import MealScanPanel from "@/Features/Nutration/Presentation/components/MealScanPanel";

export type MealEntryCardRef = {
    clear: () => void;
};

type props = {
    addMeal: (meal: MealInput) => Promise<boolean>,
    ref: Ref<MealEntryCardRef>;
}
export default function MealEntryCard({addMeal, ref}:props){
    const [calories, setCalories] = useState("");
    const [proteins, setProteins] = useState("");
    const [carbs, setCarbs] = useState("");
    const [fats, setFats] = useState("");
    const [name, setName] = useState("Breakfast");
    const [isOpen, setIsOpen] = useState(false);
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    const isEmpty =true; //calories === "" && proteins === "" && carbs === "" && fats === "";

    const clear = () => {
        console.log("Clear");
        setCalories("");
        setProteins("");
        setCarbs("");
        setFats("");
        setName("Breakfast");
        setIsOpen(false);
    };

    useImperativeHandle(ref, () => ({
        clear,
    }));

    // Fill the four number fields from a scan; the meal type picker is left as chosen
    const fillFromScan = (macros: MealMacros) => {
        setCalories(String(macros.calories));
        setProteins(String(macros.proteins));
        setCarbs(String(macros.carbs));
        setFats(String(macros.fats));
        setIsOpen(false);
    };
    const saveMeal = async () => {
        const saved = await addMeal({
            calories: Number(calories),
            name: name,
            proteins: Number(proteins),
            carbs: Number(carbs),
            fats: Number(fats)
        });

        if (!saved) {
            Alert.alert("Meal Not Saved");
            return;
        }

        if (Platform.OS === "ios" || Platform.OS === "android") {
            Alert.alert("Meal Saved", "Data has been updated");
        }else {
            window.alert("Meal saved");
        }

        setCalories("");
        setProteins("");
        setCarbs("");
        setFats("");
        setName("Breakfast");

    }

    const isDisabled = calories === "" || proteins === "" || carbs === "" || fats === "" || name.trim() === "";
    const SelectorOptions = ["Breakfast", "Lunch", "Dinner", "Snack","Dessert"];

    return(
        <Card Width="short">
            {isEmpty && <MealScanPanel onUse={fillFromScan} setIsOpen={setIsOpen} isOpen={isOpen}/>}

            {!isOpen &&
                <>
                <MealEntryItem
                    Title={"Calories"}
                    value={calories}
                    onChangeText={setCalories}
                    color={theme.primary}
                    icon={"flame"}
                />
                <MealEntryItem
                Title={"Proteins"}
                value={proteins}
                onChangeText={setProteins}
                color={"#b56e26"}
                icon={"fish"}
                />
                <MealEntryItem
                    Title={"Carbs"}
                    value={carbs}
                    onChangeText={setCarbs}
                    color={"#50b1a2"}
                    icon={"leaf"}
                />
                <MealEntryItem
                    Title={"Fats"}
                    value={fats}
                    onChangeText={setFats}
                    color={"#9b3b4f"}
                    icon={"fast-food"}
                />
            </>}

            <View className={"flex-row h-auto gap-2 w-full"}>
                <View className={"rounded-2xl border-2 items-center justify-center border-border text-muted font-semibold"}>
                    <Host matchContents={{ vertical: true, horizontal: true }} style={{ width: '100%', }}>
                        <Picker
                            selectedValue={name}
                            onValueChange={setName}>
                            {SelectorOptions.map((option, index) => (
                                <Picker.Item
                                    key={index}
                                    label={option}
                                    value={option}
                                />
                            ))}
                        </Picker>
                    </Host>
                </View>
                <AccentButton
                    className={"flex-1"}
                    onPress={saveMeal}
                    disabled={isDisabled}
                    aria-label={"Add Meal"}
                    label={"Add Meal"}
                />
            </View>
        </Card>
    );
}