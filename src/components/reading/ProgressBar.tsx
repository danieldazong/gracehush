import { StyleSheet, View } from "react-native";

import { colors as fixed, radii } from "@/constants/theme";
import { useColors } from "@/hooks/useColors";

type ProgressBarProps = {
  // Whole percent, 0 to 100.
  percent: number;
  // What it says to a screen reader: "12 of 365 days read", or "1 of 2 read" for a day's readings.
  label: string;
  // On a dark card the track is a translucent white and the fill rose.
  tone?: "light" | "dark";
  // A day in a plan's readings: 4 high instead of 6.
  thin?: boolean;
};

// The bar of a reading plan (prompt 45): since 2026-12-30 the share of the whole plan that is read (PlanProgress writes the
// number beside it), and in a plan's readings how much of a partly read day is read. It says its words to a screen reader, who
// hears the share from its value. A bar that has begun shows it: its fill is never narrower than the bar is high, so 1 of 365
// is a round dot and not a sliver nobody sees.
export function ProgressBar({ percent, label, tone = "light", thin = false }: ProgressBarProps) {
  const colors = useColors();
  const shown = Math.min(100, Math.max(0, Math.round(percent)));
  const least = shown > 0 ? (thin ? styles.thin.height : styles.track.height) : 0;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: shown }}
      style={[styles.track, { backgroundColor: colors.petal }, thin && styles.thin, tone === "dark" && styles.trackDark]}
    >
      <View
        style={[styles.fill, { backgroundColor: colors.plumFill }, tone === "dark" && styles.fillDark, { width: `${shown}%`, minWidth: least }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: radii.full, overflow: "hidden" },
  thin: { height: 4 },
  // On a plum card, in both themes: white at 24%, the plan tag's way of writing a see-through white, and a rose fill.
  trackDark: { backgroundColor: `${fixed.white}3D` },
  fill: { height: "100%", borderRadius: radii.full },
  fillDark: { backgroundColor: fixed.rose },
});
