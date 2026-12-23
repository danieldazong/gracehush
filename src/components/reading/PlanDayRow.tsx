import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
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
  // Opens the day. Without it (a plan not started yet) the row only says what the day holds.
  onOpen?: () => void;
};

// One day of a short plan (prompt 54): "Day 3", its title and its passages by their places in the Bible. On the plan's own page it
// opens the day, with a check once the day is read; on the page before the plan starts it is there to be read.
export function PlanDayRow({ day, read = false, onOpen }: PlanDayRowProps) {
  const label = words.day(day.day);
  const title = dayTitle(day);
  const passages = dayPassages(day);
  const spoken = words.a11y.day(label, title, passages, read);
  const row = (
    <View className="card min-h-[60px] flex-row items-center gap-3 px-3 py-2.5">
      <View className="flex-1 gap-0.5">
        <Text className="text-label-md text-mauve">{label}</Text>
        <Text className="text-label-lg text-ink">{title}</Text>
        <Text className="text-body-sm text-mauve">{passages}</Text>
      </View>
      {read ? <Icon name={icons.read} size={20} color={colors.plum} /> : null}
      {onOpen !== undefined ? <Icon name={icons.chevron} size={18} color={colors.mauve} /> : null}
    </View>
  );
  if (onOpen === undefined) {
    return (
      <View accessible accessibilityLabel={spoken}>
        {row}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={copy.reading.a11y.dayHint}
      onPress={onOpen}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {row}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
