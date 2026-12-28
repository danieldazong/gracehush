import type { SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";

const check = { android: "check", ios: "checkmark" } satisfies SymbolViewProps["name"];

// A choice's symbol in a blush circle, in place of a painting (the wizard's "how" step, draft 05; since prompt 50 also the
// choices of who can find a group and who can join it, draft 06).
export function SymbolCircle({ icon }: { icon: SymbolViewProps["name"] }) {
  return (
    <View className="size-16 items-center justify-center rounded-full bg-blush">
      <Icon name={icon} size={28} color={colors.plum} />
    </View>
  );
}

type ChoiceCardProps = {
  picture: ReactNode;
  title: string;
  body: string | null;
  chosen: boolean;
  // A line that says why the card cannot be chosen; the card is then not a choice.
  disabledLine: string | null;
  // What a screen reader says after the title, for a card whose choice has a value of its own (a chosen date).
  value?: string;
  onPress: () => void;
};

// One choice of a step: a picture where the step has one, a title, a line, and a mark when it is chosen. Moved here unchanged
// from ReadingPlanStartScreen (prompt 50): the wizard, Create a reading group and the group's listing sheet use it.
export function ChoiceCard({ picture, title, body, chosen, disabledLine, value, onPress }: ChoiceCardProps) {
  const disabled = disabledLine !== null;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen, disabled }}
      accessibilityLabel={copy.reading.a11y.pace(title, chosen)}
      accessibilityValue={value === undefined ? undefined : { text: value }}
      accessibilityHint={disabledLine ?? undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed, disabled && styles.disabled]}
    >
      <View className={`card flex-row items-center gap-3 p-3 ${chosen ? "border-plum" : ""}`}>
        {picture !== null ? <View style={styles.picture}>{picture}</View> : null}
        <View className="flex-1 gap-1">
          <Text className="text-label-lg text-ink">{title}</Text>
          {body !== null ? <Text className="text-body-sm text-mauve">{body}</Text> : null}
          {disabledLine !== null ? <Text className="text-body-sm text-rosewood">{disabledLine}</Text> : null}
        </View>
        <View className={`size-6 items-center justify-center rounded-full ${chosen ? "bg-plum" : "border border-petal"}`}>
          {chosen ? <Icon name={check} size={14} color={colors.card} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picture: { width: 64 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.6 },
});
