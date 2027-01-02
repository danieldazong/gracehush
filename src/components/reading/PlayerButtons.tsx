import type { SymbolViewProps } from "expo-symbols";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { Icon } from "@/components/Icon";
import { useColors } from "@/hooks/useColors";

// The two buttons of the readings' players (the card on a day's screen, prompt 46, and the floating player, 2026-12-28).

type RoundButtonProps = { label: string; icon: SymbolViewProps["name"]; busy: boolean; onPress: () => void };

// The play or pause button: a plum disc, a spinner while a part is on its way.
export function RoundButton({ label, icon, busy, onPress }: RoundButtonProps) {
  const colors = useColors();
  const mark = colors.white;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={busy ? { busy: true } : undefined}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="size-12 items-center justify-center rounded-full bg-plum">
        {busy ? <ActivityIndicator size="small" color={mark} /> : <Icon name={icon} size={26} color={mark} />}
      </View>
    </Pressable>
  );
}

type StepButtonProps = { label: string; icon: SymbolViewProps["name"]; disabled: boolean; onPress: () => void };

// Previous or next reading: a 44-point target, dimmed at the day's ends.
export function StepButton({ label, icon, disabled, onPress }: StepButtonProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed, disabled && styles.disabled]}
    >
      <View className="size-11 items-center justify-center">
        <Icon name={icon} size={22} color={colors.plum} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.35 },
});
