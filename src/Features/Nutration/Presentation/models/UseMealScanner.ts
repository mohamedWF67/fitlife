import { useRef, useState } from "react";

import type { MealMacros, ScanResult } from "@/Features/Nutration/domain/entities/NutritionScan";
import { getScanProblem, scanToMacros } from "@/Features/Nutration/domain/usecases/ScanUtils";
import {
    analyzePhoto,
    lookupBarcode,
    prepareImage,
    ScanError,
    type ScanErrorCode,
} from "@/Features/Nutration/data/repo/NutritionScanRepo";

export type ScanStatus = "idle" | "scanning" | "result" | "error";

export type CapturedPhoto = { uri: string, width: number, height: number };

export const SERVING_STEPS = [0.5, 1, 1.5, 2, 3];

export const useMealScanner = () => {
    const [status, setStatus] = useState<ScanStatus>("idle");
    const [result, setResult] = useState<ScanResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [errorCode, setErrorCode] = useState<ScanErrorCode | null>(null);
    const [servings, setServings] = useState(1);

    // The barcode scanner fires many times a second; only let one scan run at a time
    const busy = useRef(false);

    const run = async (task: () => Promise<ScanResult>) => {
        if (busy.current) return;
        busy.current = true;
        setStatus("scanning");
        setError(null);
        setErrorCode(null);

        try {
            const scan = await task();

            // A successful call can still be unusable (not food, blurry label)
            const problem = getScanProblem(scan);
            if (problem) {
                setResult(null);
                setError(problem);
                setErrorCode("bad_image");
                setStatus("error");
                return;
            }

            setResult(scan);
            setServings(1);
            setStatus("result");
        } catch (e) {
            const err = e instanceof ScanError
                ? e
                : new ScanError("unknown", "Something went wrong. Try again.");
            setResult(null);
            setError(err.message);
            setErrorCode(err.code);
            setStatus("error");
        } finally {
            busy.current = false;
        }
    };

    const scanBarcode = (code: string) => run(() => lookupBarcode(code));

    const scanPhoto = (photo: CapturedPhoto) =>
        run(async () => analyzePhoto(await prepareImage(photo.uri, photo.width, photo.height)));

    // Back to the live camera
    const reset = () => {
        if (busy.current) return;
        setStatus("idle");
        setResult(null);
        setError(null);
        setErrorCode(null);
        setServings(1);
    };

    // The four numbers for MealEntryCard, already scaled by servings
    const macros: MealMacros | null = result ? scanToMacros(result, servings) : null;

    return {
        status, result, error, errorCode, servings, macros,
        setServings, scanBarcode, scanPhoto, reset,
    };
};