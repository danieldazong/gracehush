import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { ProgressBar } from "@/components/reading/ProgressBar";
import { orderPicture, ReadingPicture } from "@/components/reading/ReadingPicture";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import type { JourneyView } from "@/hooks/useReadingPlans";

const chevron = { android: "chevron_right", ios: "chevron.right" } satisfies SymbolViewProps["name"];
const words = copy.reading;

type JourneyRowProps = {
  view: JourneyView;
  onOpen: () => void;
};

// One plan the person follows, in "Your reading plans" (prompt 45): the order's picture, the plan's name, today's day or
// "Complete", and the bar with the percent read. One button to the plan's screen.
export function JourneyRow({ view, onOpen }: JourneyRowProps) {
  const standing = view.finished
    ? words.numbers.complete
    : view.today.kind === "day"
      ? words.numbers.dayOf(view.today.day, view.plan.totalDays)
      : null;
  const percent = words.numbers.percent(view.percent);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[view.name, standing, percent].filter((part) => part !== null).join(", ")}
      accessibilityHint={words.a11y.planHint}
      onPress={onOpen}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="card flex-row items-center gap-3 p-3">
        <View style={styles.picture}>
          <ReadingPicture picture={orderPicture(view.plan.arrangement)} height={56} shape="square" />
        </View>
        <View className="flex-1 gap-1.5">
          <Text numberOfLines={2} className="text-label-lg text-ink">
            {view.name}
          </Text>
          {standing !== null ? <Text className="text-body-sm text-mauve">{standing}</Text> : null}
          <View className="flex-row items-center gap-2">
            <View className="flex-1">
              <ProgressBar percent={view.percent} />
            </View>
            <Text className="text-label-md text-mauve">{percent}</Text>
          </View>
        </View>
        <Icon name={chevron} size={18} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picture: { width: 56 },
  pressed: { opacity: 0.7 },
});
