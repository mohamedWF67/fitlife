import {
    ActivityIndicator,
    Pressable,
    SectionList, Text,
    useWindowDimensions, View, useColorScheme,
} from "react-native";
import { Image } from "expo-image";
import {useProgressPhotos} from "@/Features/Workouts/Presentation/models/useProgressPhotos";
import GlobalGradientBackground from "@/components/GlobalGradientBackground";
import {SafeAreaView} from "react-native-safe-area-context";
import {BottomSheet, RNHostView} from "@expo/ui";
import {useMemo, useState} from "react";
import {ProgressPhoto} from "@/Features/Workouts/domain/entities/ProgressPhoto";
import {AccentButton} from "@/components/AccentButton";
import {Ionicons} from "@react-native-vector-icons/ionicons";
import {Colors} from "@/styles/Colors";

const COLUMNS = 3;
const GAP = 8;
const PADDING = 16;

export default function ProgressPhotosScreen() {
    const { days, error, removePhoto, takePhoto } = useProgressPhotos();
    const mode = useColorScheme() ?? "light";
    const theme = Colors[mode];

    const sections = useMemo(() => {
        return days.map((day) => ({
            title: day.date,
            count: day.photos.length,
            data: Array.from(
                { length: Math.ceil(day.photos.length / COLUMNS) },
                (_, index) =>
                    day.photos.slice(
                        index * COLUMNS,
                        (index + 1) * COLUMNS
                    )
            ),
        }));
    }, [days]);

    const { width } = useWindowDimensions();
    const [isPresented, setIsPresented] = useState(false);
    const [selectedImage, setSelectedImage] = useState<ProgressPhoto>();

    const deleteImage = (img: string) => {
        removePhoto(img).then(() => setIsPresented(false));
        console.log("Deleted image:", isPresented);
    };

    const itemSize =
        (width - PADDING * 2 - GAP * (COLUMNS - 1)) / COLUMNS;

    const changeImage = (p: ProgressPhoto) => {
        setIsPresented(true);
        setSelectedImage(p);
        console.log("Selected image:", selectedImage);
    };

    return (<View className="flex-1 justify-center flex-row bg-background">
            <GlobalGradientBackground/>
            <SafeAreaView className="flex-1 w-full justify-center">
                <SectionList
                    className="flex-1 w-full "
                    sections={sections.reverse()}
                    stickySectionHeadersEnabled={true}
                    contentContainerStyle={{ padding: PADDING,flexGrow: 1  }}
                    keyExtractor={(row) => row.map(photo => photo.id).join("-")}
                    renderSectionHeader={({ section }) => (
                        <View className="flex-row p-4 rounded-xl justify-between items-center mb-3 bg-surface-background">
                            <Text className="text-lg font-bold text-text-primary">
                                {section.title}
                            </Text>

                            <Text className="text-muted">
                                {section.count} photos
                            </Text>
                        </View>
                    )}
                    renderItem={({ item: row }) => (
                        <View className="flex-row w-full flex-wrap justify-between mb-2">
                            {row.map((photo) => (
                                <Pressable
                                    key={photo.id}
                                    style={{
                                        width: itemSize,
                                        height: itemSize,
                                    }}
                                    className="rounded-xl overflow-hidden"
                                    onPress={() => changeImage(photo)}
                                >
                                    <Image
                                        source={photo.source}
                                        style={{
                                            width: itemSize,
                                            height: itemSize,
                                            borderRadius: 12,
                                        }}
                                        contentFit="cover"
                                        cachePolicy="memory-disk"
                                        transition={200}
                                    />
                                    {photo.source && <ActivityIndicator />}
                                    <View className="absolute bottom-0 w-full bg-black/40 p-1">
                                        <Text className="text-white text-center text-xs">
                                            {photo.time}
                                        </Text>
                                    </View>
                                </Pressable>
                            ))}
                        </View>
                    )}
                    ListEmptyComponent={
                        <View className="flex-1 items-center justify-center">
                            <Ionicons
                                name="camera"
                                size={36}
                                color={theme.muted}
                            />
                            <Text className="text-3xl font-bold text-center text-muted mt-4">
                                { error != "" ? error : "Take photos to see how much you have improved!"  }
                            </Text>
                        </View>
                    }
                />
                <BottomSheet
                    isPresented={isPresented}
                    shouldDismissOnBackPress={true}
                    onDismiss={() => setIsPresented(false)}
                    snapPoints={["half", "full"]}>
                    <RNHostView>
                        <View className="flex-1 items-center gap-2">
                            <Image
                                source={selectedImage?.source}
                                style={{
                                    width: "100%",
                                    flex: 1,
                                    borderRadius: 24,
                                }}
                                contentFit="contain"
                                cachePolicy="memory-disk"
                                key={selectedImage?.id}
                                transition={0}
                                allowDownscaling={false}
                                enforceEarlyResizing={false}
                            />
                            <AccentButton
                                className="w-full"
                                label="Delete"
                                icon="trash-bin"
                                onPress={() => deleteImage(selectedImage?.id ?? "")}
                            />
                        </View>
                    </RNHostView>
                </BottomSheet>
                <View className={"p-4 flex-row"}>
                    <AccentButton className={"w-full "} label="Take " onPress={takePhoto} icon={"camera"} />
                </View>
            </SafeAreaView>
        </View>
    );
}