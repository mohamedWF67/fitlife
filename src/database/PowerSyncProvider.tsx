import { ReactNode } from "react";
import { useAuth } from "@/Features/Auth/Presentation/modals/AuthProvider";
import DatabaseProvider from "./DatabaseProvider";

type Props = {
    children: ReactNode;
};

export default function PowerSyncProvider({ children }: Props) {
    const { session, isLoading } = useAuth();

    if (isLoading) return null;

    if (!session) return <>{children}</>;

    return (
        <DatabaseProvider
            key={session.user.id}
            userId={session.user.id}
        >
            {children}
        </DatabaseProvider>
    );
}