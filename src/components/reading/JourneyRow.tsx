import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { ProgressBar } from "@/components/reading/ProgressBar";
import { orderPicture, ReadingPicture } from "@/components/reading/ReadingPicture";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import type { JourneyView } from "@/hooks/useReadingPlans";
import { journeyDates, planReadLine } from "@/utils/planName";

const chevron = { android: "chevron_right", ios: "chevron.right" } satisfies SymbolViewProps["name"];
const words = copy.reading;

type JourneyRowProps = {
  view: JourneyView;
  onOpen: () => void;
  // The group the plan is read with (prompt 47): "With {group name}" under the plan's name. Null or absent: read alone.
  groupName?: string | null;
};

// One plan the person follows, in "Your reading plans" (prompt 45; 2026-12-18): the order's picture, the plan's name, today's
// day and, once a day is read, the days read of those that have come round with the bar ("Day 73 of 365 · 2 of 3 days read").
// One button to the plan's screen. A finished journey's row (prompt 49, on Earlier journeys) says when it ran, then its days
// read ("181 days read"), with no bar. A plan read with a group says so under its name.
export function JourneyRow({ view, onOpen, groupName = null }: JourneyRowProps) {
  const withGroup = groupName === null ? null : words.plan.withGroup(groupName);
  const day = !view.finished && view.today.kind === "day" ? words.numbers.dayOf(view.today.day, view.plan.totalDays) : null;
  const read = view.finished ? null : planReadLine(view);
  const standing = (
    view.finished
      ? [journeyDates(view), words.finish.daysRead(view.plan.totalDays.toLocaleString("en-US"))]
      : [day, read]
  ).filter((part): part is string => part !== null);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[view.name, withGroup, ...standing].filter((part) => part !== null).join(", ")}
      accessibilityHint={words.a11y.planHint}
      onPress={onOpen}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="card flex-row items-center gap-3 p-3">
        <View style={styles.picture}>
          <ReadingPicture picture={orderPicture(view.plan.arrangement)} height={64} shape="square" />
        </View>
        <View className="flex-1 gap-1.5">
          <Text numberOfLines={2} className="text-label-lg text-ink">
            {view.name}
          </Text>
          {withGroup !== null ? (
            <Text numberOfLines={1} className="text-body-sm text-plum">
              {withGroup}
            </Text>
          ) : null}
          {standing.length > 0 ? (
            <Text className="text-body-sm text-mauve">{standing.join(view.finished ? "\n" : " · ")}</Text>
          ) : null}
          {read !== null ? <ProgressBar percent={view.percent} label={read} /> : null}
        </View>
        <Icon name={chevron} size={18} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picture: { width: 64 },
  pressed: { opacity: 0.7 },
});
