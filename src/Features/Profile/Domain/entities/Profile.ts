export interface ProfileGoals {
    waterMl: number,
    calories: number,
    proteins: number,
    carbs: number,
    fats: number,
}

export interface Profile {
    id: string,
    displayName: string,
    goals: ProfileGoals,
    createdAt: string | null,
}

export interface ProfileInput {
    displayName: string,
    goals: ProfileGoals,
}
