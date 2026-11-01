import React, {useEffect, useState} from "react";
import {Keyboard, KeyboardAvoidingView, Platform, TouchableWithoutFeedback, View} from "react-native";
import GlobalGradientBackground from "@/components/GlobalGradientBackground";

type props = {
    children: React.ReactNode;
};
export default function KeyboardSafeView({children}: props) {
    const [keyboardVisible, setKeyboardVisible] = useState(false);

    useEffect(() => {
        const show = Keyboard.addListener("keyboardDidShow", () =>
            setKeyboardVisible(true)
        );

        const hide = Keyboard.addListener("keyboardDidHide", () =>
            setKeyboardVisible(false)
        );

        return () => {
            show.remove();
            hide.remove();
        };
    }, []);


    return (
        <View className={"flex-1"}>
            <GlobalGradientBackground/>
            <KeyboardAvoidingView
                className={"flex-1"}
                behavior={Platform.OS === "ios" ? "padding" : "height"}>
                <TouchableWithoutFeedback
                    onPress={keyboardVisible ? Keyboard.dismiss : undefined}
                    accessible={false}>
                    <View className={`flex-1 flex-col p-4 items-center 
            ${keyboardVisible ? 'justify-end' : 'justify-center'}`}>
                        {children}
                    </View>
                </TouchableWithoutFeedback>
            </KeyboardAvoidingView>
        </View>
    );
}