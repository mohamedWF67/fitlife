import {useNutrition} from "@/Features/Nutration/Presentation/models/useNutrition";
import MealEntryCard from "@/Features/Nutration/Presentation/components/MealEntryCard";
import KeyboardSafeView from "@/components/KeyboardSafeView";

export default function MealLogScreen() {
    const {addMeal} = useNutrition();
    return(
        <KeyboardSafeView>
                <MealEntryCard addMeal={addMeal}/>
        </KeyboardSafeView>
    )
}
