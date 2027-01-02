import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { PlanCover } from "@/components/reading/PlanCover";
import { PlanProgress } from "@/components/reading/PlanProgress";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import type { JourneyView } from "@/hooks/useReadingPlans";
import { journeyDates, planReadLine, planReadSpoken } from "@/utils/planName";

const chevron = { android: "chevron_right", ios: "chevron.right" } satisfies SymbolViewProps["name"];
const words = copy.reading;

type JourneyRowProps = {
  view: JourneyView;
  onOpen: () => void;
  // The group the plan is read with (prompt 47): "With {group name}" under the plan's name. Null or absent: read alone.
  groupName?: string | null;
};

// One plan the person follows, in My plans (prompt 45; 2026-12-18): the plan's cover, 80 square, its name, today's day ("Day 73
// of 365") and, once a day is read, what the plan has read of all its days, with its share and the bar ("12 of 365 days read" and
// "3%": the lead, 2026-12-30). One button to the plan's screen, which says all of it to a screen reader. A finished journey's row (prompt 49, under Completed) says when it ran, then its days
// read ("181 days read"), with no bar. A plan read with a group says so under its name.
export function JourneyRow({ view, onOpen, groupName = null }: JourneyRowProps) {
  const colors = useColors();
  const withGroup = groupName === null ? null : words.plan.withGroup(groupName);
  const day = !view.finished && view.today.kind === "day" ? words.numbers.dayOf(view.today.day, view.plan.totalDays) : null;
  const read = view.finished ? null : planReadLine(view);
  const standing = (
    view.finished
      ? [journeyDates(view), words.finish.daysRead(view.plan.totalDays.toLocaleString("en-US"))]
      : [day]
  ).filter((part): part is string => part !== null);
  const spoken = [view.name, withGroup, ...standing, view.finished ? null : planReadSpoken(view)];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken.filter((part) => part !== null).join(", ")}
      accessibilityHint={words.a11y.planHint}
      onPress={onOpen}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="card flex-row items-center gap-3 p-3">
        <PlanCover plan={view.plan} size={80} />
        <View className="flex-1 gap-1.5">
          <Text numberOfLines={2} className="text-label-lg text-ink">
            {view.name}
          </Text>
          {withGroup !== null ? (
            <Text numberOfLines={1} className="text-body-sm text-plum">
              {withGroup}
            </Text>
          ) : null}
          {standing.length > 0 ? <Text className="text-body-sm text-mauve">{standing.join("\n")}</Text> : null}
          {read !== null ? <PlanProgress line={read} percent={view.percent} /> : null}
        </View>
        <Icon name={chevron} size={18} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
