import {useState} from "react";
import {Pressable, Text, TextInput, View} from "react-native";
import {Card} from "@/components/Card";
import {AccentButton} from "@/components/AccentButton";
import { Link } from "expo-router";
import {Ionicons} from "@react-native-vector-icons/ionicons";

type props = {
    signIn: (credentials: { email: string, password: string }) => void;
    loading: boolean;
};

export function SignInCard({signIn, loading}: props) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    return (
        <Card Width={"short"}>
            <Text className={"text-3xl p-4 font-bold text-text-primary text-center"}>
                Welcome back!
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
            <AccentButton
                label="Sign in"
                onPress={()=> signIn({email, password})}
                disabled={loading}
                icon={"log-in"}
                loading={loading}/>

            <Text className={"text-muted text-xs text-center"}>
                Not registered?
                <Link href={"/(auth)/sign-up"}>
                    <Text className={"text-primary"}>
                        {" "}
                        Sign Up
                    </Text>
                </Link>
            </Text>
        </Card>
    );
}