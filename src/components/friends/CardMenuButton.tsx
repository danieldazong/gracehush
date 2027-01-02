import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, View } from "react-native";

import { Icon } from "@/components/Icon";
import { useColors } from "@/hooks/useColors";

const more = { android: "more_horiz", ios: "ellipsis" } satisfies SymbolViewProps["name"];

// The "⋯" at the top corner of a card of the Friends view: a prayer request's, or something shared.
export function CardMenuButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="-mr-2 -mt-2 size-11 items-center justify-center">
        <Icon name={more} size={20} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
