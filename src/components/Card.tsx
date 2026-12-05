import {ActivityIndicator, Text, View} from 'react-native';
import {cva, VariantProps} from "class-variance-authority";
import React, {useRef} from "react";
import Swipeable, {SwipeableMethods} from "react-native-gesture-handler/src/components/ReanimatedSwipeable";

type props = {
    children: React.ReactNode;
    className?: string;
    loading?: boolean;
    onSwipeLeft?: () => void;
    onSwipeRight?: () => void;
} & VariantProps<typeof cardVariants>;

const cardVariants = cva(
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
                long: "w-full max-w-160",
                full: "w-full h-full",
            },
            itemsPosition: {
                column: "flex-col",
                row: "flex-row",
            },
        },
        defaultVariants: {
            variant: "primary",
            Width: "default",
            itemsPosition: "column",
        },
    }
);

export function Card({
                         children,
                         variant,
                         Width,
                         itemsPosition,
                         className,
                         loading,
                         onSwipeLeft,
                         onSwipeRight,
                     }: props) {
    const swipeableRef = useRef<SwipeableMethods>(null);

    const isSwipeable = !!(onSwipeLeft || onSwipeRight);
    const isListItem = variant === "listItem";

    const content = (
        <View
            className={cardVariants({
                variant,
                Width,
                itemsPosition,
                className,
            })}
            style={
                isSwipeable
                    ? {
                        borderRadius: 0,
                        ...(isListItem && { marginBottom: 0 }),
                    }
                    : undefined
            }
        >
            {loading ? <ActivityIndicator /> : children}
        </View>
    );

    // Regular cards remain completely unchanged.
    if (!isSwipeable) {
        return content;
    }

    return (
        <Swipeable
            ref={swipeableRef}
            containerStyle={{
                borderRadius: 21,
                overflow: "hidden",
                marginBottom: isListItem ? 12 : 0,
            }}
            enabled={!loading}
            friction={2}
            leftThreshold={30}
            rightThreshold={30}
            overshootLeft={false}
            overshootRight={false}
            renderLeftActions={onSwipeRight ? () => (
                <View
                    style={{ width: "25%" }}
                    className="bg-blue-500 items-center rounded-l-3xl justify-center">
                    <Text className="text-white font-bold">
                        Edit
                    </Text>
                </View>
            ) : undefined}
            renderRightActions={onSwipeLeft ? () => (
                <View
                    style={{ width: "25%" }}
                    className="bg-red-500 items-center rounded-r-3xl justify-center">
                    <Text className="text-white font-bold">
                        Delete
                    </Text>
                </View>
            ) : undefined}
            onSwipeableOpen={(direction) => {
                swipeableRef.current?.close();

                if (direction === "left") {
                    onSwipeLeft?.();
                } else {
                    onSwipeRight?.();
                }
            }}
        >
            {content}
        </Swipeable>
    );
}
