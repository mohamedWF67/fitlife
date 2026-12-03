import {useState} from "react";
import MealEntryItem from "@/Features/Nutration/Presentation/components/MealEntryItem";
import { Card } from "@/components/Card";
import {AccentButton} from "@/components/AccentButton";
import {Colors} from "@/styles/Colors";
import {Alert, useColorScheme} from "react-native";
import {MealInput} from "@/Features/Nutration/domain/entities/NutritionLog";

type props = {
    addMeal: (meal: MealInput) => Promise<boolean>,
}

export default function MealEntryCard({addMeal}:props){
    const [calories, setCalories] = useState("");
    const [proteins, setProteins] = useState("");
    const [carbs, setCarbs] = useState("");
    const [fats, setFats] = useState("");
    const [name, setName] = useState("");
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    const  saveMeal = async () => {
        const saved = await addMeal({
            calories: Number(calories),
            name: "test",
            proteins: Number(proteins),
            carbs: Number(carbs),
            fats: Number(fats)
        });

        if (!saved) {
            Alert.alert("Meal Not Saved");
        }

        setCalories("");
        setProteins("");
        setCarbs("");
        setFats("");
        setName("");

    }

    const isDisabled = calories === "" || proteins === "" || carbs === "" || fats === "" || name.trim() !== "";

    return(
        <Card Width="short">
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
            <AccentButton
                onPress={saveMeal}
                disabled={isDisabled}
                aria-label={"Add Meal"}
                label={"Add Meal"}
            />
        </Card>
    );
}