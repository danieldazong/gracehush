import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import type { PlanDay } from "@/types";
import { dayPassages, dayTitle } from "@/utils/planCalendar";

const words = copy.reading.find;
const icons = {
  read: { android: "check_circle", ios: "checkmark.circle.fill" },
  chevron: { android: "chevron_right", ios: "chevron.right" },
} satisfies Record<string, SymbolViewProps["name"]>;

type PlanDayRowProps = {
  day: PlanDay;
  // Every reading of the day is marked as read.
  read?: boolean;
  onOpen: () => void;
};

// One day of a short plan (prompt 54): "Day 3", its title and its passages by their places in the Bible, which opens the day, before the
// plan starts too (2026-12-26: a card that did nothing was taken for a button that failed). On the plan's own page a day read has a check.
export function PlanDayRow({ day, read = false, onOpen }: PlanDayRowProps) {
  const colors = useColors();
  const label = words.day(day.day);
  const title = dayTitle(day);
  const passages = dayPassages(day);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={words.a11y.day(label, title, passages, read)}
      accessibilityHint={copy.reading.a11y.dayHint}
      onPress={onOpen}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="card min-h-[60px] flex-row items-center gap-3 px-3 py-2.5">
        <View className="flex-1 gap-0.5">
          <Text className="text-label-md text-mauve">{label}</Text>
          <Text className="text-label-lg text-ink">{title}</Text>
          <Text className="text-body-sm text-mauve">{passages}</Text>
        </View>
        {read ? <Icon name={icons.read} size={20} color={colors.plum} /> : null}
        <Icon name={icons.chevron} size={18} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
