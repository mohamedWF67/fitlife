import AnimatedProgressBar from "@/Features/Nutration/Presentation/components/AnimatedProgressBar";
import {Card} from "@/components/Card";

type props = {
    totals: {calories: number, proteins: number, carbs: number, fats: number},
    goals: {calories: number, proteins: number, carbs: number, fats: number},
    progress: {calories: number, proteins: number, carbs: number, fats: number},
}

export default function NutritionCard({totals, goals, progress}:props) {
    return(
        <Card>
            <AnimatedProgressBar
                Label={"Proteins"}
                value={progress.proteins}
                current={totals.proteins}
                target={goals.proteins}
                icon={"fish"}
                color={"#b56e26"}/>
            <AnimatedProgressBar
                Label={"Carbs"}
                value={progress.carbs}
                current={totals.carbs}
                target={goals.carbs}
                icon={"leaf"}
                color={"#50b1a2"}/>
            <AnimatedProgressBar
                Label={"Fats"}
                value={progress.fats}
                current={totals.fats}
                target={goals.fats}
                icon={"fast-food"}
                color={"#9b3b4f"}/>
        </Card>
    )
}
