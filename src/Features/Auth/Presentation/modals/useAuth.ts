import {useState} from "react";
import {Alert, Platform} from "react-native";
import {supabase} from "@/services/supabase";
import * as Linking from "expo-linking";

type props = {
    email: string;
    password: string;
}
export const useAuth = () => {
    const [loading, setLoading] = useState(false);
    const signIn = async ({email, password}: props) => {
        setLoading(true);

        if (!isValidEmail(email)) return

        const {error} = await supabase.auth.signInWithPassword({email, password});
        if (error)
            handleError(error);
        setLoading(false);
    };

    const signUp = async ({email, password}: props) => {
        setLoading(true);

        if (!isValidEmail(email)) return

        const {error} = await supabase.auth.signUp({
            email,
            password,
            options: {
                emailRedirectTo: Linking.createURL("auth/callback"),
            },
        });
        if (error)
            handleError(error);
        else
            Alert.alert('Check your inbox to confirm your email');
        setLoading(false);
    };

    const isValidEmail = (email: string): boolean => {
        const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
        if (!isValid) {
            handleError(new Error('Invalid email address'));
            setLoading(false);
        }
        return isValid;
    };

    const handleError = (error: Error) => {
        Alert.alert(error.message);
        if (Platform.OS === "web")
            alert(error.message);
    }

    return {signIn, signUp, loading};
};