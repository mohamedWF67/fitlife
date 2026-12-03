import {ReactNode} from "react";
import {usePowerSyncOrNull} from "@powersync/react";
import {useAuth} from "@/Features/Auth/Presentation/modals/AuthProvider";
import {HydrationContext, useHydrationState} from "@/Features/WaterTracker/Presentation/models/useHydration";

type props = {
    children: ReactNode,
}

export default function HydrationProvider({children}:props){
    const {session} = useAuth();
    const db = usePowerSyncOrNull();

    if (!session || !db) return <>{children}</>;

    return <SignedInHydrationProvider>{children}</SignedInHydrationProvider>;
}

function SignedInHydrationProvider({children}:props){
    const hydration = useHydrationState();
    return(
        <HydrationContext value={hydration}>
            {children}
        </HydrationContext>
    );
}
