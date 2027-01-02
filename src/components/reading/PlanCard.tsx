import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { type CoverPlan, PlanCover } from "@/components/reading/PlanCover";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";

const bookmark = { android: "bookmark_added", ios: "bookmark.fill" } satisfies SymbolViewProps["name"];
// A card on a shelf: two and the start of a third on a 390-wide phone, so the row reads as one to swipe.
export const SHELF_CARD_WIDTH = 140;
// Between two cards, on a shelf and in Find's two columns.
export const CARD_GAP = 12;

type PlanCardProps = {
  plan: CoverPlan;
  title: string;
  // "7 days", "Day 3 of 7" while the plan runs, or the whole Bible's line.
  line: string;
  saved?: boolean;
  width: number;
  onPress: () => void;
};

// A plan to choose (prompt 54; its cover since 2026-12-23), on a shelf or in two columns: the cover, its title in full (it wraps)
// and one line, with a small bookmark before it once the plan is saved, so the cover stays clear. One button.
export function PlanCard({ plan, title, line, saved = false, width, onPress }: PlanCardProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copy.reading.find.a11y.card(title, line, saved)}
      accessibilityHint={copy.reading.a11y.planHint}
      onPress={onPress}
      style={({ pressed }) => [{ width }, pressed && styles.pressed]}
    >
      <PlanCover plan={plan} size={width} />
      <View className="mt-2 gap-0.5">
        <Text className="text-label-lg text-ink">{title}</Text>
        <View className="flex-row items-center gap-1.5">
          {saved ? <Icon name={bookmark} size={12} color={colors.plum} /> : null}
          <Text className="shrink text-body-sm text-mauve">{line}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
