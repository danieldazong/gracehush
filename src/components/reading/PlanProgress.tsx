import { Text, View } from "react-native";

import { ProgressBar } from "@/components/reading/ProgressBar";
import { copy } from "@/constants/copy";

type PlanProgressProps = {
  // What the plan has read, in words (utils/planName's planReadLine): "12 of 365 days read", or "Complete".
  line: string;
  // The share of the whole plan that is read, a whole percent (the view's `percent`).
  percent: number;
  // On a dark card and on the reader's black page the words are white and the bar rose.
  tone?: "light" | "dark";
};

// What a plan has read, the same on every card and page (the lead, 2026-12-30: the bar stands for the whole plan and says its
// share): the days read of all the plan's days with the share of the plan at their right, over the bar. The plan's row, its page,
// a day's page, the card of My plans and Home's card all draw this, once a day is read. The two lines are for the eye: a screen
// reader hears the count from the bar and the share from its value, once.
export function PlanProgress({ line, percent, tone = "light" }: PlanProgressProps) {
  const dark = tone === "dark";
  return (
    <View className="gap-1.5">
      <View
        className="flex-row items-start gap-3"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text className={`flex-1 text-label-md ${dark ? "text-white/80" : "text-mauve"}`}>{line}</Text>
        <Text className={`text-label-md ${dark ? "text-white" : "text-plum-deep"}`}>{copy.reading.numbers.percent(percent)}</Text>
      </View>
      <ProgressBar percent={percent} label={line} tone={tone} />
    </View>
  );
}
