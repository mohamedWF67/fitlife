import {useAuth} from "@/Features/Auth/Presentation/modals/useAuth";
import KeyboardSafeView from "@/components/KeyboardSafeView";
import {SignUpCard} from "@/Features/Auth/Presentation/components/SignUpCard";


export default function signUpScreen() {

    const { signUp, loading } = useAuth();

    return (
        <KeyboardSafeView>
            <SignUpCard signUp={signUp} loading={loading} />
        </KeyboardSafeView>
    );
}