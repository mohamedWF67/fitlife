import { View } from 'react-native';
import {cva, VariantProps} from "class-variance-authority";
import React from "react";

type props = {
    children: React.ReactNode;
} & VariantProps<typeof buttonVariants>;

const buttonVariants = cva(
    "flex p-4 gap-4 rounded-3xl bg-surface items",
    {
        variants: {
            variant: {
                primary: "",
                secondary: "flex-1",
                listItem: "mb-3",
            },
            Width: {
                default: "w-full",
                short: "w-full max-w-120",
            }
        },
        defaultVariants: {
            variant: "primary",
        },
    }
);

export function Card({ children, variant = "primary", Width = "default" }: props) {

    return (
        <View className={buttonVariants({ variant, Width })}>
            {children}
        </View>
    );
}
