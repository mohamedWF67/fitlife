import { ReactNode } from "react";
import { usePowerSyncOrNull } from "@powersync/react";
import { useAuth } from "@/Features/Auth/Presentation/modals/AuthProvider";
import { NutritionContext, useNutritionState } from "@/Features/Nutration/Presentation/models/useNutrition";

type props = { children: ReactNode };

export default function NutritionProvider({ children }: props) {
    const { session } = useAuth();
    const db = usePowerSyncOrNull();

    if (!session || !db) return <>{children}</>;

    return <SignedInNutritionProvider>{children}</SignedInNutritionProvider>;
}

function SignedInNutritionProvider({ children }: props) {
    const nutrition = useNutritionState();
    return <NutritionContext value={nutrition}>{children}</NutritionContext>;
}
