import {useState} from "react";
import {Alert, Pressable, Text, TextInput, useColorScheme, View} from "react-native";
import {Card} from "@/components/Card";
import {AccentButton} from "@/components/AccentButton";
import { Link } from "expo-router";
import {Ionicons} from "@react-native-vector-icons/ionicons";
import {Colors} from "@/styles/Colors";

type props = {
    signUp: (credentials: { email: string, password: string }) => void;
    loading: boolean;
};

export function SignUpCard({signUp, loading}: props) {
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    const [email, setEmail] = useState('');

    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    const [confirmPassword, setConfirmPassword] = useState('');
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const isPasswordsMatching = password === confirmPassword;
    const functionToHandleSignUp = () => {
        if (isPasswordsMatching) {
            signUp({email, password});
        }else{
            Alert.alert("Passwords do not match");
        }
    }

    const isPassword = (): { status: string; color: string,text: string, textColor: string } => {
        if (!isPasswordsMatching && confirmPassword.length >= 1) {
            return { status: "no match", color: "#ff0000", text: "Passwords do not match!", textColor: "#ff0000" };
        } else if (isPasswordsMatching && password.length >= 6) {
            return { status: "match", color: "#31c24d", text: "Passwords match!", textColor: "#31c24d" };
        } else {
            return { status: "no data", color: theme.border, text: "Password needs to be at least 6 characters", textColor: theme.text };
        }
    };

    return (
        <Card Width={"short"}>
            <Text className={"text-3xl p-4 font-bold text-text-primary text-center"}>
                Welcome to Fit Life
            </Text>
            <View className={"flex"}>
                <TextInput
                    aria-label={"Email"}
                    keyboardType="email-address"
                    className={"rounded-2xl p-4 text-muted border-2 border-border"}
                    placeholder="Email"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail} />
            </View>
            <View className={"flex-row"}>
                <TextInput
                    aria-label={"Password"}
                    className={"rounded-2xl p-4 border-2 text-muted border-border w-full"}
                    placeholder="Password"
                    secureTextEntry={!showPassword}
                    value={password}
                    onChangeText={setPassword} />
                <Pressable
                    onPress={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-0 bottom-0 justify-center"
                >
                    <Ionicons
                        name={showPassword ? "eye-outline" : "eye-off-outline"}
                        size={22}
                        color="#6B7280"
                    />
                </Pressable>
            </View>
            <View className={"flex-row"}>
                <TextInput
                    aria-label={"Confirm Password"}
                    className={"rounded-2xl p-4 border-2 text-muted w-full"}
                    style={{borderColor: isPassword().color}}
                    placeholder="Confirm Password"
                    secureTextEntry={!showConfirmPassword}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword} />
                <Pressable
                    onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-4 top-0 bottom-0 justify-center"
                >
                    <Ionicons
                        name={showConfirmPassword ? "eye-outline" : "eye-off-outline"}
                        size={22}
                        color="#6B7280"
                    />
                </Pressable>
            </View>
            <Text className={"text-xs"} style={{color: isPassword().textColor}}>
                {isPassword().text}
            </Text>
            <AccentButton
                label="Sign Up"
                onPress={functionToHandleSignUp}
                disabled={loading}
                icon={"log-in"}
                loading={loading}/>
            <Text className={"text-muted text-xs text-center"}>
                Already registered?
                <Link href={"/(auth)/sign-in"}>
                    <Text className={"text-primary"}>
                        {" "}
                        Sign In
                    </Text>
                </Link>
            </Text>
        </Card>
    );
}