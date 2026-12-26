import { Fragment } from "react";
import { Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { copy } from "@/constants/copy";
import { shadows } from "@/constants/theme";
import type { BibleMilestone } from "@/utils/bibleYear";
import { formatCalendarDate, formatCalendarDayShort } from "@/utils/format";
import { parseIsoDate } from "@/utils/planCalendar";

const words = copy.bible.year.sheet;

type YearSheetProps = {
  visible: boolean;
  // Null in January, while a testament's milestone stands alone.
  count: number | null;
  milestones: readonly BibleMilestone[];
  onClose: () => void;
};

const nameOf = (milestone: BibleMilestone): string =>
  milestone.kind === "days" ? words.milestone(milestone.days) : milestone.kind === "old" ? words.old : words.new;

// "January 12", or "December 31, 2026" for another year.
const dateOf = (on: string): string =>
  on.startsWith(String(new Date().getFullYear())) ? formatCalendarDayShort(parseIsoDate(on)) : formatCalendarDate(on);

// What the row's number means (prompt 59): which days count, that it only goes up and that nobody else sees it, then the milestones reached
// with their dates, the newest first. Never one that is still to come.
export function YearSheet({ visible, count, milestones, onClose }: YearSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text accessibilityRole="header" className="text-headline text-ink">
        {words.title}
      </Text>
      {count === null ? null : <Text className="mt-1 text-section text-plum">{words.count(count)}</Text>}
      <View className="mt-4 gap-3">
        <Text className="text-body text-mauve">{words.what}</Text>
        <Text className="text-body text-mauve">{words.up}</Text>
        <Text className="text-body text-mauve">{words.private}</Text>
      </View>
      {milestones.length === 0 ? null : (
        <View className="mt-5 rounded-card border border-petal bg-card" style={shadows.card}>
          {milestones.map((milestone, index) => {
            const name = nameOf(milestone);
            const date = dateOf(milestone.on);
            return (
              <Fragment key={name}>
                {index > 0 ? <View className="ml-4 h-px bg-petal" /> : null}
                <View
                  accessible
                  accessibilityLabel={`${name}, ${date}`}
                  className="min-h-14 flex-row flex-wrap content-center items-center justify-between gap-x-3 px-4 py-2.5"
                >
                  <Text className="text-label-lg text-ink">{name}</Text>
                  <Text className="text-body-sm text-mauve">{date}</Text>
                </View>
              </Fragment>
            );
          })}
        </View>
      )}
    </BottomSheet>
  );
}
