import type { SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ProgressBar } from "@/components/reading/ProgressBar";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import type { JourneyView } from "@/hooks/useReadingPlans";
import { formatCalendarDayShort } from "@/utils/format";
import { cameRound, dayOneOf, dayTitle, parseIsoDate } from "@/utils/planCalendar";
import { ticksByDay } from "@/utils/planProgress";
import type { CalendarDay } from "@/utils/zonedTime";

const words = copy.reading;
const chevron = { android: "chevron_right", ios: "chevron.right" } satisfies SymbolViewProps["name"];
const EARLIER_SHOWN = 7;

type EarlierReadingsProps = {
  view: JourneyView;
  // The phone's date: the days that have come round are counted up to it.
  today: CalendarDay;
  onOpenDay: (day: number) => void;
};

// The earlier readings of a plan that runs (prompt 45), under its today card on the plan's own page and, for a plan read with a
// group, on the group's Today (2026-12-31): the days that have come round since the start and are not fully read, the newest
// first, seven and then all, each with its date and title and, for a partly read day, how much. They carry no count (Decision 3):
// nobody is told how far behind they are. A short plan has none: its days wait for the person.
export function EarlierReadings({ view, today, onOpenDay }: EarlierReadingsProps) {
  const colors = useColors();
  const [showAll, setShowAll] = useState(false);
  const { file } = view;
  if (file === null || view.plan.kind === "short") return null;
  const byDay = ticksByDay(view.ticks);
  const earlier = cameRound(view.plan, parseIsoDate(view.journey.startsOn), today, dayOneOf(view.journey)).filter((item) => {
    const planDay = file.days[item.day - 1];
    return planDay !== undefined && (byDay.get(item.day)?.size ?? 0) < planDay.readings.length;
  });
  const shown = showAll ? earlier : earlier.slice(0, EARLIER_SHOWN);
  return (
    <>
      {shown.map((item) => {
        const planDay = file.days[item.day - 1];
        if (planDay === undefined) return null;
        const ticked = byDay.get(item.day)?.size ?? 0;
        const total = planDay.readings.length;
        // A partly read day says how much, with a thin bar; a day not started says nothing more.
        const part = ticked > 0 ? words.numbers.partRead(ticked, total) : null;
        const title = dayTitle(planDay);
        const date = formatCalendarDayShort(item.date);
        return (
          <Pressable
            key={item.day}
            accessibilityRole="button"
            accessibilityLabel={[date, title, part].filter(Boolean).join(", ")}
            accessibilityHint={words.a11y.dayHint}
            onPress={() => onOpenDay(item.day)}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="card min-h-[60px] flex-row items-center gap-3 px-3 py-2.5">
              <View className="flex-1 gap-0.5">
                <Text className="text-label-md text-mauve">{date}</Text>
                <Text className="text-label-lg text-ink">{title}</Text>
                {part !== null ? (
                  <View className="mt-1 flex-row items-center gap-2">
                    <View className="w-16">
                      <ProgressBar percent={Math.floor((ticked / total) * 100)} label={part} thin />
                    </View>
                    <Text className="text-label-md text-mauve">{part}</Text>
                  </View>
                ) : null}
              </View>
              <Icon name={chevron} size={18} color={colors.mauve} />
            </View>
          </Pressable>
        );
      })}
      {!showAll && earlier.length > EARLIER_SHOWN ? (
        <PrimaryButton label={words.plan.showAll} tone="ghost" onPress={() => setShowAll(true)} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
