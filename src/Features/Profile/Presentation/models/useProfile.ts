import { createContext, useContext, useMemo, useState } from "react";
import { usePowerSync, useQuery } from "@powersync/react";
import { toCompilableQuery } from "@powersync/drizzle-driver";

import { useAuth } from "@/Features/Auth/Presentation/modals/AuthProvider";
import { supabase } from "@/services/supabase";
import type { Profile, ProfileInput } from "@/Features/Profile/Domain/entities/Profile";
import { toProfile } from "@/Features/Profile/Domain/usecases/ProfileUtils";
import { getProfileQuery, updateProfile } from "@/Features/Profile/Data/repo/LocalProfileRepo";
export const useProfileState = () => {
    const db = usePowerSync();
    const { session } = useAuth();
    const userId = session!.user.id;   // safe: ProfileProvider only calls this while signed in
    const email = session!.user.email ?? "";

    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const query = useMemo(
        () => toCompilableQuery(getProfileQuery(db, userId)),
        [db, userId]
    );
    const { data, isLoading } = useQuery(query);

    const profile: Profile | null = useMemo(
        () => (data[0] ? toProfile(data[0]) : null),
        [data]
    );

    const saveProfile = async (input: ProfileInput): Promise<boolean> => {
        if (!profile) {
            setError("Your profile hasn't loaded yet. Try again in a moment.");
            return false;
        }
        setSaving(true);
        try {
            await updateProfile(db, userId, input);
            setError(null);
            return true;
        } catch (e: any) {
            setError(e.message ?? "Couldn't save your profile");
            return false;
        } finally {
            setSaving(false);
        }
    };

    const signOut = async () => {
        const { error } = await supabase.auth.signOut();
        if (error) setError(error.message);
    };

    return { profile, email, loading: isLoading, saving, error, saveProfile, signOut };
};

export const ProfileContext = createContext<ReturnType<typeof useProfileState> | null>(null);

export const useProfile = () => {
    const profile = useContext(ProfileContext);
    if (!profile) throw new Error("useProfile must be used inside ProfileProvider");
    return profile;
};