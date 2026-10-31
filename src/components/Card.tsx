import { View } from 'react-native';

type props = {
    children: React.ReactNode;
};

export function Card({ children }: props) {

    return (
        <View className={"flex p-4 w-full max-w-120 gap-4 rounded-3xl bg-surface"}>
            {children}
        </View>
    );
}
