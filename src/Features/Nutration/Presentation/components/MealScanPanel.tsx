import {Dispatch, SetStateAction, useCallback, useEffect, useRef, useState} from "react";
import { ActivityIndicator, Linking, Pressable, Text, View } from "react-native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { AccentButton } from "@/components/AccentButton";
import { SERVING_STEPS, useMealScanner } from "@/Features/Nutration/Presentation/models/UseMealScanner";
import type { MealMacros } from "@/Features/Nutration/domain/entities/NutritionScan";

type props = {
    onUse: (macros: MealMacros) => void,
    isOpen: boolean,
    setIsOpen: Dispatch<SetStateAction<boolean>>,
};

export default function MealScanPanel({onUse, isOpen, setIsOpen}: props) {
    const [permission, requestPermission] = useCameraPermissions();
    const camera = useRef<CameraView>(null);
    const [isFocused, setIsFocused] = useState(true);
    const [capturing, setCapturing] = useState(false);
    const [captureError, setCaptureError] = useState<string | null>(null);
    const [isPaused, setIsPaused] = useState(false);

    const {
        status, result, error, servings, macros,
        setServings, scanBarcode, scanPhoto, reset,
    } = useMealScanner();

    // Turn the camera off when the user leaves the screen (saves battery, frees the camera)
    useFocusEffect(
        useCallback(() => {
            setIsFocused(true);
            return () => setIsFocused(false);
        }, [])
    );

    const isBusy = status === "scanning" || capturing;

    const togglePreview = async () => {
        if (!camera.current) return;

        if (capturing) {
            await camera.current.resumePreview();
        } else {
            await camera.current.pausePreview();
        }
    };
    const onBarcode = ({ data }: BarcodeScanningResult) => {
        if (status === "idle" && !capturing) scanBarcode(data);
    };

    const takePhoto = async () => {
        if (!camera.current || isBusy) return;
        setCapturing(true);
        await togglePreview();
        setCaptureError(null);
        try {
            const photo = await camera.current.takePictureAsync({ quality: 0.8 });
            if (!photo) throw new Error("no photo");
            await scanPhoto({ uri: photo.uri, width: photo.width, height: photo.height });
        } catch {
            setCaptureError("Couldn't take the photo. Try again.");
        } finally {
            setCapturing(false);
            await togglePreview();
        }
    };

    const tryAgain = () => {
        setCaptureError(null);
        reset();
    };

    const toggleMealScanner = () => {
        setIsOpen(true);
        console.log("Scan Meal");
    };

    // ---- Permission still loading ----
    if (!permission) return null;

    // ---- No camera permission ----
    if (!permission.granted) {
        return (
            <View className="rounded-2xl border-2 border-border p-4 items-center gap-3">
                <Ionicons name="camera-outline" size={32} color="gray" />
                <Text className="text-muted text-center">
                    Scan a barcode, a nutrition label or your meal to fill in the values.
                </Text>
                <AccentButton
                    className="w-full"
                    label={permission.canAskAgain ? "Allow camera" : "Open settings"}
                    onPress={permission.canAskAgain ? requestPermission : () => Linking.openSettings()}
                />
            </View>
        );
    }

    // ---- Result ----
    if (status === "result" && result && macros) {
        const fromLabel = result.source === "label";
        return (
            <View className="rounded-2xl border-2 border-border p-4 gap-3">
            <View className="flex-row items-start justify-between gap-2">
            <Text className="text-lg font-bold text-text-primary flex-1" numberOfLines={2}>
            {result.name}
            </Text>
            <View className={`px-2 py-1 rounded-full ${fromLabel ? "bg-[#B8E0C2]" : "bg-[#F6D8A8]"}`}>
        <Text className={`text-xs font-semibold ${fromLabel ? "text-[#2E5E3B]" : "text-[#7A4B0A]"}`}>
        {fromLabel ? "From label" : "AI estimate"}
        </Text>
        </View>
        </View>

        <Text className="text-muted">
            {result.servingDescription}
        {result.servingGrams ? ` · ${result.servingGrams} g` : ""}
        </Text>

        {result.items.length > 0 && (
            <View className="gap-1">
                {result.items.map((item, i) => (
                        <Text key={`${item.name}-${i}`} className="text-muted text-sm">
                                • {item.name} ({item.grams} g, {item.calories} kcal)
            </Text>
        ))}
            </View>
        )}

        <Text className="text-text-primary font-semibold">Servings</Text>
            <View className="flex-row flex-wrap gap-2">
            {SERVING_STEPS.map(step => (
                    <Pressable
                        key={step}
                onPress={() => setServings(step)}
        aria-label={`${step} servings`}
        className={`px-3 py-2 rounded-xl border-2
                            ${servings === step ? "border-primary bg-surface-background" : "border-border"}`}
    >
        <Text className="text-text-primary font-semibold">{step}×</Text>
        </Pressable>
    ))}
        </View>

        <Text className="text-text-primary font-semibold">
            {macros.calories} kcal · P {macros.proteins} g · C {macros.carbs} g · F {macros.fats} g
        </Text>

        {result.notes ? <Text className="text-muted text-sm">{result.notes}</Text> : null}

            <View className="flex-row gap-2">
        <AccentButton className="flex-1" label="Scan again" onPress={tryAgain} />
        <AccentButton className="flex-1" label="Use values" onPress={() => onUse(macros)} />
        </View>
        </View>
        );
        }

        // ---- Error ----
        const message = captureError ?? (status === "error" ? error : null);
        if (message) {
            return (
                <View className="rounded-2xl border-2 border-border p-4 items-center gap-3">
                    <Ionicons name="alert-circle-outline" size={32} color="#e5484d" />
                    <Text className="text-text-primary text-center">{message}</Text>
                    <AccentButton className="w-full" label="Try again" onPress={tryAgain} />
                </View>
            );
        }

        // ---- Live camera (idle or scanning) ----
        return ( isOpen ? <View className="rounded-2xl overflow-hidden h-72 bg-black">
                {isFocused && (
                    <CameraView ref={camera}
                                style={{ flex: 1 }}
                                facing="back"
                                barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
                                onBarcodeScanned={isBusy ? undefined : onBarcode}
                    />
                )}

                {isBusy ? (
                    <View className="absolute inset-0 items-center justify-center bg-black/50 gap-2">
                        <ActivityIndicator color="white" size="large" />
                        <Text className="text-white font-semibold">
                            {capturing ? "Analyzing your photo…" : "Looking it up…"}
                        </Text>
                    </View>
                ) : (
                    <>
                        <View className="absolute top-0 left-0 right-0 p-3 bg-black/40">
                            <Text className="text-white text-center text-sm">
                                Point at a barcode, or take a photo of your meal or its nutrition label
                            </Text>
                        </View>
                        <View className="absolute bottom-3 left-0 right-0 items-center flex-row justify-center">
                            <Pressable
                                onPress={() => {setIsOpen(false)}}
                                className="w-20 h-16 rounded-r-full right-1/3 absolute pr-2 bg-gray-400 border-4 border-white/50 items-end justify-center">
                                <Ionicons name="exit-outline" size={28} color="black" />
                            </Pressable>
                            <Pressable
                                onPress={takePhoto}
                                aria-label="Take photo"
                                className="w-16 h-16 rounded-full bg-white border-4 border-white/50 items-center justify-center">
                                <Ionicons name="camera" size={28} color="black" />
                            </Pressable>
                        </View>
                    </>
                )}
            </View>
            :
                <AccentButton label={"Scan Meal"} onPress={()=> setIsOpen(true)} />
        );


};