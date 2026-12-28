import { Pressable, StyleSheet, Text, View } from "react-native";

import { haptics } from "@/services/haptics";

// A touch area of 44 for a 32-tall chip.
const CHIP_SLOP = { top: 6, bottom: 6 };

type ChoiceChipProps = {
  label: string;
  accessibilityLabel: string;
  selected: boolean;
  // The three speed chips share one width, so choosing one never moves the others.
  wide?: boolean;
  // The chip takes its row's share of the width and its row's height (the ambient grid, 2026-11-01): the chips of a
  // row are equal, and a label that wraps at large text makes its whole row taller.
  fill?: boolean;
  // A taller chip, for a tab's own parts (the Plans tab, 2026-12-28).
  large?: boolean;
  // No haptic (prompt 50): Find a group's order filters, which are not among the haptic moments (UI Quality Bar).
  silent?: boolean;
  onPress: () => void;
};

// A speed or an ambient choice: Now Playing's chips, and Profile's ambient chips. Choosing the selected one
// does nothing, and gives no haptic.
export function ChoiceChip({
  label,
  accessibilityLabel,
  selected,
  wide = false,
  fill = false,
  large = false,
  silent = false,
  onPress,
}: ChoiceChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      hitSlop={CHIP_SLOP}
      onPress={() => {
        if (selected) return;
        if (!silent) haptics.selection();
        onPress();
      }}
      style={({ pressed }) => [fill && styles.fill, pressed && styles.pressed]}
    >
      <View
        className={[
          "items-center justify-center rounded-full border",
          large ? "px-4 py-2.5" : fill ? "flex-1 px-4 py-1.5" : wide ? "px-4 py-1.5" : "px-3.5 py-1.5",
          selected ? "border-plum bg-plum" : "border-petal bg-card",
        ].join(" ")}
      >
        <Text className={selected ? "text-label-md text-white" : "text-label-md text-mauve"}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
});
