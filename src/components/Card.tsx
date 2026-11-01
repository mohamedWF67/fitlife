import { View } from 'react-native';
import {cva, VariantProps} from "class-variance-authority";
import React from "react";

type props = {
    children: React.ReactNode;
} & VariantProps<typeof buttonVariants>;

const buttonVariants = cva(
    "flex p-4 w-full max-w-120 gap-4 rounded-3xl bg-surface",
    {
        variants: {
            variant: {
                primary: "",
                secondary: "flex-1",
                listItem: "mb-3",
            }
        },
        defaultVariants: {
            variant: "primary",
        },
    }
);

export function Card({ children, variant = "primary" }: props) {

    return (
        <View className={buttonVariants({ variant })}>
            {children}
        </View>
    );
}
