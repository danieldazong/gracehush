import type { SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";

const icons = {
  check: { android: "check", ios: "checkmark" },
  chevron: { android: "chevron_right", ios: "chevron.right" },
} satisfies Record<string, SymbolViewProps["name"]>;
const words = copy.reading;

// A choice's symbol in a blush circle, in place of a painting (the wizard's "how" step, draft 05; since prompt 50 also the
// choices of who can find a group and who can join it, draft 06).
export function SymbolCircle({ icon }: { icon: SymbolViewProps["name"] }) {
  const colors = useColors();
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
  // Opens the plan this choice stands for, when the person already follows it (the wizard's order step). The card is then no
  // choice: it says so, and it is the way to that plan. Never a gray card with no way on (2026-12-28).
  onOpenPlan?: () => void;
  // What a screen reader says after the title, for a card whose choice has a value of its own (a chosen date).
  value?: string;
  onPress: () => void;
};

// One choice of a step: a picture where the step has one, a title, a line, and a mark when it is chosen. Moved here unchanged
// from ReadingPlanStartScreen (prompt 50): the wizard, Create a reading group and the group's listing sheet use it.
export function ChoiceCard({ picture, title, body, chosen, onOpenPlan, value, onPress }: ChoiceCardProps) {
  const colors = useColors();
  const text = (
    <>
      {picture !== null ? <View style={styles.picture}>{picture}</View> : null}
      <View className="flex-1 gap-1">
        <Text className="text-label-lg text-ink">{title}</Text>
        {body !== null ? <Text className="text-body-sm text-mauve">{body}</Text> : null}
        {onOpenPlan !== undefined ? (
          <Text className="text-body-sm text-plum">{`${words.wizard.following} ${words.wizard.followingOpen}`}</Text>
        ) : null}
      </View>
    </>
  );
  if (onOpenPlan !== undefined) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${words.wizard.following}`}
        accessibilityHint={words.a11y.planHint}
        onPress={onOpenPlan}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="card flex-row items-center gap-3 p-3">
          {text}
          <View className="size-6 items-center justify-center">
            <Icon name={icons.chevron} size={18} color={colors.mauve} />
          </View>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={words.a11y.pace(title, chosen)}
      accessibilityValue={value === undefined ? undefined : { text: value }}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className={`card flex-row items-center gap-3 p-3 ${chosen ? "border-plum" : ""}`}>
        {text}
        <View className={`size-6 items-center justify-center rounded-full ${chosen ? "bg-plum" : "border border-petal"}`}>
          {chosen ? <Icon name={icons.check} size={14} color={colors.white} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picture: { width: 64 },
  pressed: { opacity: 0.7 },
});
