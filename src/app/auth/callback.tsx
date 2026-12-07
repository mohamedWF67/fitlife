import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { View, Text, ActivityIndicator } from "react-native";
import { supabase } from "@/services/supabase";

export default function AuthCallback() {
    const { code, error_description } = useLocalSearchParams<{
        code?: string;
        error_description?: string;
    }>();

    const processed = useRef(false);
    const [errorMessage, setErrorMessage] = useState("");

    useEffect(() => {
        if (processed.current) return;

        if (error_description) {
            setErrorMessage(error_description);
            return;
        }

        if (!code) return;

        processed.current = true;

        const confirmEmail = async () => {
            const { data, error } =
                await supabase.auth.exchangeCodeForSession(code);

            if (error) {
                setErrorMessage(error.message);
                return;
            }

            if (data.session) {
                router.replace("/(tabs)/index/home");
            }
        };

        void confirmEmail();
    }, [code, error_description]);

    return (
        <View style={{
            flex: 1,
            justifyContent: "center",
            alignItems: "center",
        }}>
            {errorMessage ? (
                <Text>{errorMessage}</Text>
            ) : (
                <>
                    <ActivityIndicator size="large" />
                    <Text>Confirming your email...</Text>
                </>
            )}
        </View>
    );
}