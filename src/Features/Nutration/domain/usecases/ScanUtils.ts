import type { MealMacros, ScanMacros, ScanResult } from "@/Features/Nutration/domain/entities/NutritionScan";

export const MIN_CONFIDENCE = 0.4;

// Returns a message to show the user, or null if the scan can be used
export function getScanProblem(scan: ScanResult): string | null {
    if (scan.kind === "not_food") return "That doesn't look like food. Try another photo.";
    if (scan.confidence < MIN_CONFIDENCE) {
        return scan.kind === "packaged_label"
            ? "Couldn't read the label clearly. Try a sharper, straight-on photo."
            : "Not sure about this one. Try a clearer photo from above.";
    }
    return null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// Scales one serving by the number of servings eaten, rounded for the form.
// Calories are whole numbers because validateMeal requires an integer.
export function scanToMacros(scan: ScanResult, servings: number): MealMacros {
    const s = Number.isFinite(servings) && servings > 0 ? servings : 1;
    return {
        calories: Math.round(scan.calories * s),
        proteins: round1(scan.protein_g * s),
        carbs: round1(scan.carbs_g * s),
        fats: round1(scan.fat_g * s),
    };
}

// ---- Open Food Facts (barcode lookup) -> ScanResult ----

// deno-lint-ignore no-explicit-any
type OffNutriments = Record<string, any>;

const pick = (n: OffNutriments, key: string): number | null => {
    const v = Number(n[key]);
    return Number.isFinite(v) && v >= 0 ? v : null;
};

// kcal, falling back to kJ / 4.184 when only kJ is given
const kcal = (n: OffNutriments, suffix: "_serving" | "_100g"): number | null => {
    const k = pick(n, `energy-kcal${suffix}`);
    if (k !== null) return k;
    const kj = pick(n, `energy-kj${suffix}`) ?? pick(n, `energy${suffix}`);
    return kj !== null ? kj / 4.184 : null;
};

const macrosFor = (n: OffNutriments, suffix: "_serving" | "_100g"): ScanMacros | null => {
    const calories = kcal(n, suffix);
    if (calories === null) return null;
    return {
        calories: round1(calories),
        protein_g: round1(pick(n, `proteins${suffix}`) ?? 0),
        carbs_g: round1(pick(n, `carbohydrates${suffix}`) ?? 0),
        fat_g: round1(pick(n, `fat${suffix}`) ?? 0),
    };
};

// Maps an Open Food Facts "product" object. Returns null if it has no usable nutrition data.
// deno-lint-ignore no-explicit-any
export function offProductToScan(product: any): ScanResult | null {
    const n: OffNutriments = product?.nutriments ?? {};
    const per100g = macrosFor(n, "_100g");
    const perServing = macrosFor(n, "_serving");
    const servingGrams = Number(product?.serving_quantity);

    // Prefer the printed per-serving values; otherwise use 100 g as the serving
    const serving = perServing ?? per100g;
    if (!serving) return null;

    return {
        kind: "packaged_label",
        source: "label",
        name: (product?.product_name || product?.generic_name || "Packaged product").slice(0, 200),
        servingDescription: perServing ? (product?.serving_size ?? "1 serving") : "100 g",
        servingGrams: perServing && Number.isFinite(servingGrams) ? servingGrams : 100,
        ...serving,
        per100g,
        items: [],
        confidence: 1,
        notes: perServing ? "" : "No serving size on file, showing values per 100 g.",
    };
}