import { getScanProblem, offProductToScan, scanToMacros } from "@/Features/Nutration/domain/usecases/ScanUtils";
import type { ScanResult } from "@/Features/Nutration/domain/entities/NutritionScan";

// A test scan that checks that values are working correctly
const makeScan = (overrides: Partial<ScanResult> = {}): ScanResult => ({
    kind: "meal",
    source: "estimated",
    name: "Chicken rice bowl",
    servingDescription: "1 bowl",
    servingGrams: 350,
    calories: 250,
    protein_g: 20,
    carbs_g: 30.5,
    fat_g: 8.2,
    per100g: null,
    items: [],
    confidence: 0.8,
    notes: "",
    ...overrides,
});

//Test Group 1
describe("scanToMacros", () => {
    it("scales one serving by 1.5", () => {
        const macros = scanToMacros(makeScan(), 1.5);

        expect(macros.calories).toBe(375);
        expect(macros.proteins).toBe(30);
        expect(macros.carbs).toBeCloseTo(45.8, 5);
        expect(macros.fats).toBeCloseTo(12.3, 5);
    });

    it("Ensures returned number is whole", () => {
        const macros = scanToMacros(makeScan({ calories: 133.3 }), 1.5);   // 199.95

        expect(Number.isInteger(macros.calories)).toBe(true);
        expect(macros.calories).toBe(200);
    });

    it("If serving fails to be read, it defaults to 1", () => {
        expect(scanToMacros(makeScan(), 0).calories).toBe(250);
        expect(scanToMacros(makeScan(), NaN).calories).toBe(250);
        expect(scanToMacros(makeScan(), -2).calories).toBe(250);
    });
});

//Test Group 2
describe("offProductToScan", () => {
    it("Keeps both 100g and per serving but prefers the per serving", () => {
        const scan = offProductToScan({
            product_name: "Chocolate wafer",
            serving_size: "30 g",
            serving_quantity: 30,
            nutriments: {
                "energy-kcal_serving": 150,
                proteins_serving: 2,
                carbohydrates_serving: 18,
                fat_serving: 7.5,
                "energy-kcal_100g": 500,
                proteins_100g: 6.7,
                carbohydrates_100g: 60,
                fat_100g: 25,
            },
        });

        expect(scan).not.toBeNull();
        expect(scan!.kind).toBe("packaged_label");
        expect(scan!.source).toBe("label");
        expect(scan!.confidence).toBe(1);
        expect(scan!.calories).toBe(150);
        expect(scan!.servingGrams).toBe(30);
        expect(scan!.servingDescription).toBe("30 g");
        expect(scan!.per100g?.calories).toBe(500);
    });

    it("Defaults to 100g serving if there is no per-serving data", () => {
        const scan = offProductToScan({
            product_name: "Plain yoghurt",
            nutriments: { "energy-kcal_100g": 60, proteins_100g: 3.5, carbohydrates_100g: 4.7, fat_100g: 3 },
        });

        expect(scan!.calories).toBe(60);
        expect(scan!.servingGrams).toBe(100);
        expect(scan!.servingDescription).toBe("100 g");
        expect(scan!.notes).not.toBe("");
    });

    it("converts kJ to kcal if kcal is missing", () => {
        const scan = offProductToScan({ nutriments: { "energy-kj_100g": 418.4 } });

        expect(scan!.calories).toBe(100);
    });

    it("Returns null when the product is estimated to not be food", () => {
        expect(offProductToScan({ product_name: "Mystery box", nutriments: {} })).toBeNull();
        expect(offProductToScan(undefined)).toBeNull();
    });
});


//Test Group 3
describe("getScanProblem", () => {
    it("rejects photos that are not food", () => {
        expect(getScanProblem(makeScan({ kind: "not_food", confidence: 0 })))
            .toMatch(/doesn't look like food/);
    });

    it("asks for a clearer photo when confidence is low", () => {
        expect(getScanProblem(makeScan({ confidence: 0.2 }))).toMatch(/clearer photo/);
        expect(getScanProblem(makeScan({ kind: "packaged_label", source: "label", confidence: 0.2 })))
            .toMatch(/label/);
    });

    it("accepts a confident meal or label scan", () => {
        expect(getScanProblem(makeScan({ confidence: 0.9 }))).toBeNull();
        expect(getScanProblem(makeScan({ kind: "packaged_label", source: "label", confidence: 1 }))).toBeNull();
    });

    it("accepts a scan exactly at the confidence threshold", () => {
        expect(getScanProblem(makeScan({ confidence: 0.4 }))).toBeNull();
    });
});