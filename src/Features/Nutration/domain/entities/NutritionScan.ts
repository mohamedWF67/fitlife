export type ScanKind = "meal" | "packaged_label" | "not_food";
export type ScanSource = "estimated" | "label";

export interface ScanMacros {
    calories: number,
    protein_g: number,
    carbs_g: number,
    fat_g: number,
}

export interface ScanItem {
    name: string,
    grams: number,
    calories: number,
}

// One result, whether it came from Gemini (photo) or Open Food Facts (barcode)
export interface ScanResult extends ScanMacros {
    kind: ScanKind,
    source: ScanSource,
    name: string,
    servingDescription: string,
    servingGrams: number,
    per100g: ScanMacros | null,
    items: ScanItem[],
    confidence: number,     // 0–1; label and barcode results are 1s
    notes: string,
}

// The four numbers MealEntryCard needs
export interface MealMacros {
    calories: number,
    proteins: number,
    carbs: number,
    fats: number,
}