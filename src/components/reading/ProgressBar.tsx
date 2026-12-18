import { StyleSheet, View } from "react-native";

import { copy } from "@/constants/copy";
import { colors, radii } from "@/constants/theme";

type ProgressBarProps = {
  // Whole percent, 0 to 100.
  percent: number;
  // On a dark card the track is a translucent white.
  tone?: "light" | "dark";
};

// The bar of a reading plan (prompt 45): the complete days over the plan's days, rounded down, so it only ever grows. It reads as
// "12 percent of the plan read".
export function ProgressBar({ percent, tone = "light" }: ProgressBarProps) {
  const shown = Math.min(100, Math.max(0, Math.round(percent)));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={copy.reading.a11y.progress(shown)}
      accessibilityValue={{ min: 0, max: 100, now: shown }}
      style={[styles.track, tone === "dark" && styles.trackDark]}
    >
      <View style={[styles.fill, tone === "dark" && styles.fillDark, { width: `${shown}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: radii.full, backgroundColor: colors.petal, overflow: "hidden" },
  trackDark: { backgroundColor: "rgba(255, 255, 255, 0.24)" },
  fill: { height: "100%", borderRadius: radii.full, backgroundColor: colors.plum },
  fillDark: { backgroundColor: colors.rose },
});
