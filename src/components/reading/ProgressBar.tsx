import { StyleSheet, View } from "react-native";

import { colors, radii } from "@/constants/theme";

type ProgressBarProps = {
  // Whole percent, 0 to 100.
  percent: number;
  // What it says to a screen reader: "2 of 3 days read", or "1 of 2 read" for a day's readings.
  label: string;
  // On a dark card the track is a translucent white and the fill rose.
  tone?: "light" | "dark";
  // A day in a plan's readings: 4 high instead of 6.
  thin?: boolean;
};

// The bar of a reading plan (prompt 45): since 2026-12-18 the days read of those that have come round since the start, and in a
// plan's readings how much of a partly read day is read. It says its words to a screen reader.
export function ProgressBar({ percent, label, tone = "light", thin = false }: ProgressBarProps) {
  const shown = Math.min(100, Math.max(0, Math.round(percent)));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: shown }}
      style={[styles.track, thin && styles.thin, tone === "dark" && styles.trackDark]}
    >
      <View style={[styles.fill, tone === "dark" && styles.fillDark, { width: `${shown}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: radii.full, backgroundColor: colors.petal, overflow: "hidden" },
  thin: { height: 4 },
  // White at 24%, the plan tag's way of writing a see-through white.
  trackDark: { backgroundColor: `${colors.card}3D` },
  fill: { height: "100%", borderRadius: radii.full, backgroundColor: colors.plum },
  fillDark: { backgroundColor: colors.rose },
});
