import type { SymbolViewProps } from "expo-symbols";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { JourneyRow } from "@/components/reading/JourneyRow";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { finishedViews, useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";

const back = { android: "chevron_left", ios: "chevron.left" } satisfies SymbolViewProps["name"];
const words = copy.reading;
const BOTTOM_AIR = 36;

// Earlier journeys (prompt 49), behind "View earlier journeys" and the row that ends "Your reading plans": every finished
// journey, the latest finish first, each a row with its order's picture, its name, when it ran and its days read, opening its
// plan's screen. Everything comes from this phone, so it works offline; removing the last one leaves the empty line.
export function ReadingHistoryScreen({ navigation }: RootStackScreenProps<"ReadingHistory">) {
  const { loading, journeys } = useReadingPlans();
  const insets = useSafeAreaInsets();
  const finished = finishedViews(journeys);

  let body;
  if (loading) {
    body = (
      <View accessible accessibilityLabel={copy.bible.a11y.loading} className="gap-3">
        <Skeleton height={88} />
        <Skeleton height={88} />
      </View>
    );
  } else if (finished.length === 0) {
    body = <Text className="pt-6 text-center text-body text-mauve">{words.finish.earlierEmpty}</Text>;
  } else {
    body = (
      <View className="gap-3">
        {finished.map((view) => (
          <JourneyRow
            key={view.journey.id}
            view={view}
            onOpen={() => navigation.navigate("ReadingPlan", { journeyId: view.journey.id })}
          />
        ))}
      </View>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View className="min-h-14 flex-row items-center gap-1 px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.a11y.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" className="flex-1 text-section text-plum-deep">
          {words.finish.earlier}
        </Text>
      </View>
      <ScrollView
        scrollIndicatorInsets={{ bottom: insets.bottom }}
        contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
      >
        <View className="screen__content pt-3">{body}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  pressed: { opacity: 0.7 },
});
