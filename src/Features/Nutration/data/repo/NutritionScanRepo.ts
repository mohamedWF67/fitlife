import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

import { supabase } from "@/services/supabase";
import type { ScanResult } from "@/Features/Nutration/domain/entities/NutritionScan";
import { offProductToScan } from "@/Features/Nutration/domain/usecases/ScanUtils";

export type ScanErrorCode = "offline" | "timeout" | "not_found" | "limit" | "auth" | "bad_image" | "unknown";

// One error type for the whole scanner, so the screen can react to `code`
export class ScanError extends Error {
    constructor(public code: ScanErrorCode, message: string) {
        super(message);
        this.name = "ScanError";
    }
}

const MAX_SIDE = 1024;
const TIMEOUT_MS = 25_000;

// ---- 1. Shrink the photo before sending (smaller upload, fewer Gemini tokens) ----
export async function prepareImage(uri: string, width: number, height: number): Promise<string> {
    try {
        const context = ImageManipulator.manipulate(uri);
        // Resize the long side to MAX_SIDE; never upscale small images
        if (Math.max(width, height) > MAX_SIDE) {
            context.resize(width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE });
        }
        const image = await context.renderAsync();
        const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
        if (!saved.base64) throw new Error("no base64");
        return saved.base64;
    } catch {
        throw new ScanError("bad_image", "Couldn't process that photo. Try taking it again.");
    }
}

// ---- 2. Photo -> Edge Function -> Gemini ----
export async function analyzePhoto(base64: string): Promise<ScanResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
        const { data, error } = await supabase.functions.invoke("analyze-meal", {
            body: { image: base64, mimeType: "image/jpeg" },
            signal: controller.signal,
        });

        if (error) throw await toScanError(error);
        if (!data || typeof data.kind !== "string") {
            throw new ScanError("unknown", "Got an unexpected answer. Try again.");
        }
        return data as ScanResult;
    } catch (e) {
        if (e instanceof ScanError) throw e;
        if (controller.signal.aborted) throw new ScanError("timeout", "Scanning took too long. Check your connection and try again.");
        throw new ScanError("offline", "No internet connection. Scanning needs to be online.");
    } finally {
        clearTimeout(timer);
    }
}

// Turns Supabase function errors into messages the user understands
async function toScanError(error: unknown): Promise<ScanError> {
    if (error instanceof FunctionsHttpError) {
        const status = error.context.status as number;
        let message = "Couldn't analyze the photo. Try again.";
        try {
            const body = await error.context.json();
            if (typeof body?.error === "string") message = body.error;   // message written by the function
        } catch { /* body wasn't JSON */ }

        if (status === 401) return new ScanError("auth", "Please sign in again to scan food.");
        if (status === 429) return new ScanError("limit", message);
        if (status === 400 || status === 413) return new ScanError("bad_image", message);
        return new ScanError("unknown", message);
    }
    if (error instanceof FunctionsFetchError) {
        return new ScanError("offline", "No internet connection. Scanning needs to be online.");
    }
    return new ScanError("unknown", "Couldn't analyze the photo. Try again.");
}

// ---- 3. Barcode -> Open Food Facts (free, no key) ----
const OFF_FIELDS = "product_name,generic_name,nutriments,serving_size,serving_quantity";

export async function lookupBarcode(code: string): Promise<ScanResult> {
    const barcode = code.trim();
    if (!/^\d{8,14}$/.test(barcode)) {
        throw new ScanError("not_found", "That barcode couldn't be read. Try again or photograph the nutrition label.");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    let response: Response;
    try {
        response = await fetch(
            `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=${OFF_FIELDS}`,
            {
                headers: { "User-Agent": "FitLife/1.0 (BUE student project)" },   // OFF asks apps to identify themselves
                signal: controller.signal,
            }
        );
    } catch {
        if (controller.signal.aborted) throw new ScanError("timeout", "The product lookup took too long. Try again.");
        throw new ScanError("offline", "No internet connection. Barcode lookup needs to be online.");
    } finally {
        clearTimeout(timer);
    }

    // Unknown products come back as 404 / status 0
    if (response.status === 404) throw notFound();
    if (!response.ok) throw new ScanError("unknown", "The product database isn't responding. Try again later.");

    const body = await response.json().catch(() => null);
    if (!body || body.status !== 1) throw notFound();

    const scan = offProductToScan(body.product);
    if (!scan) {
        throw new ScanError("not_found", "This product has no nutrition info on file. Photograph its nutrition label instead.");
    }
    return scan;
}

const notFound = () =>
    new ScanError("not_found", "Product not found. Photograph its nutrition label instead.");