import type { CommonPowerSyncDatabase } from "@powersync/common";
import { eq } from "drizzle-orm";

import { getDrizzle } from "@/database/drizzle";
import { profiles } from "@/database/AppSchema";
import type { ProfileInput } from "@/Features/Profile/Domain/entities/Profile";
import { validateProfile } from "@/Features/Profile/Domain/usecases/ProfileUtils";

// The signed-in user's profile row (live query)
export function getProfileQuery(db: CommonPowerSyncDatabase, userId: string) {
    return getDrizzle(db)
        .select()
        .from(profiles)
        .where(eq(profiles.id, userId));
}

// Validates, then updates the local row; PowerSync uploads the change
export async function updateProfile(
    db: CommonPowerSyncDatabase,
    userId: string,
    input: ProfileInput
): Promise<void> {
    const problem = validateProfile(input);
    if (problem) throw new Error(problem);

    await getDrizzle(db)
        .update(profiles)
        .set({
            display_name: input.displayName.trim() || null,
            goal_water_ml: input.goals.waterMl,
            goal_calories: input.goals.calories,
            goal_protein_g: input.goals.proteins,
            goal_carbs_g: input.goals.carbs,
            goal_fats_g: input.goals.fats,
        })
        .where(eq(profiles.id, userId));
}