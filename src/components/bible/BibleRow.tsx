import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { colors } from "@/constants/theme";

const chevron = { android: "chevron_right", ios: "chevron.right" } satisfies SymbolViewProps["name"];

type BibleRowProps = {
  icon: SymbolViewProps["name"];
  label: string;
  // A second line under the first: a plan's length in the search.
  line?: string;
  hint?: string;
  // A blush card with a white disc: the count of the year in a milestone's week (prompt 59).
  tone?: "white" | "blush";
  onPress: () => void;
};

// One row of the Bible tab that opens something: the Bible itself, what the person marked in it and the count of their year on the
// home, and a passage, a book or a plan the search found (prompt 53). One button, at least 60 high, and its words wrap.
export function BibleRow({ icon, label, line, hint, tone = "white", onPress }: BibleRowProps) {
  const blush = tone === "blush";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={line === undefined ? label : `${label}. ${line}`}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className={`card min-h-[60px] flex-row items-center gap-3 px-3 py-2.5 ${blush ? "card--blush" : ""}`}>
        <View className={`size-10 items-center justify-center rounded-full ${blush ? "bg-card" : "bg-blush"}`}>
          <Icon name={icon} size={20} color={colors.plum} />
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-label-lg text-ink">{label}</Text>
          {line !== undefined ? <Text className="text-body-sm text-mauve">{line}</Text> : null}
        </View>
        <Icon name={chevron} size={18} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
