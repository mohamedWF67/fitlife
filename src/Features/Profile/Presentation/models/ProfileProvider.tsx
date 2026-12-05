import { ReactNode } from "react";
import { usePowerSyncOrNull } from "@powersync/react";
import { useAuth } from "@/Features/Auth/Presentation/modals/AuthProvider";
import { ProfileContext, useProfileState } from "@/Features/Profile/Presentation/models/useProfile";

type props = { children: ReactNode };
export default function ProfileProvider({ children }: props) {
    const { session } = useAuth();
    const db = usePowerSyncOrNull();

    if (!session || !db) return <>{children}</>;

    return <SignedInProfileProvider>{children}</SignedInProfileProvider>;
}

function SignedInProfileProvider({ children }: props) {
    const profile = useProfileState();
    return <ProfileContext value={profile}>{children}</ProfileContext>;
}