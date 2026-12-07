import {useNutrition} from "@/Features/Nutration/Presentation/models/useNutrition";
import MealEntryCard, {MealEntryCardRef} from "@/Features/Nutration/Presentation/components/MealEntryCard";
import KeyboardSafeView from "@/components/KeyboardSafeView";
import {Stack} from "expo-router";
import {Button, Host, Icon, Row, Text as NativeText} from "@expo/ui";
import {useColorScheme} from "react-native";
import {Colors} from "@/styles/Colors";
import {useRef} from "react";

export default function MealLogScreen() {
    const {addMeal} = useNutrition();
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];
    const Ref = useRef<MealEntryCardRef>(null);
    return(
        <KeyboardSafeView>
            <Stack.Screen
                options={{
                    title: "Add Meal",
                    headerShown: true,
                    headerRight: () => (
                        <Host matchContents colorScheme={mode}>
                            <Button
                                variant="text"
                                onPress={() => Ref.current?.clear()}>
                                <Row
                                    spacing={6}
                                    alignment="center"
                                    style={{
                                        paddingHorizontal: 12,
                                        paddingVertical: 8,
                                    }}>
                                    <Icon
                                        name={Icon.select({
                                                ios: "trash",
                                                android: require("@expo/material-symbols/trash.xml")
                                            }
                                        )}
                                        size={18}
                                        color={theme.text}
                                    />

                                    <NativeText textStyle={{ color: theme.text }}>
                                        {"Clear"}
                                    </NativeText>
                                </Row>
                            </Button>
                        </Host>
                    ),
                }}
            />
            <MealEntryCard ref={Ref} addMeal={addMeal}/>
        </KeyboardSafeView>
    )
}
