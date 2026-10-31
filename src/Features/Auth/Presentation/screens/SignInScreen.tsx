import {useAuth} from "@/Features/Auth/Presentation/modals/useAuth";
import {SignInCard} from "@/Features/Auth/Presentation/components/SignInCard";
import KeyboardSafeView from "@/components/KeyboardSafeView";

export default function SignIn() {

    const { signIn, loading } = useAuth();

    return (
        <KeyboardSafeView>
            <SignInCard signIn={signIn} loading={loading} />
        </KeyboardSafeView>
    );
}