import type { SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";

const icons = {
  history: { android: "history", ios: "clock.arrow.circlepath" },
  mic: { android: "mic", ios: "mic.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;

type ScholarToolsProps = {
  onHistory: () => void;
  // Starts a live talk, in the order of the hero's "Talk it through". Null in a build that cannot hold one (Expo Go): no button then.
  onTalk: (() => void) | null;
  // The plan keeps the talk for Pro, and a tap shows the plans: a screen reader hears that first, as on the hero's button.
  showPro: boolean;
};

// The Scholar tab's two buttons in the header, before the profile picture (2027-01-01, the lead): every conversation, and the live talk.
export function ScholarTools({ onHistory, onTalk, showPro }: ScholarToolsProps) {
  const colors = useColors();
  return (
    <View className="flex-row">
      <Tool label={copy.scholar.history.title} hint={copy.scholar.history.a11y.openHint} onPress={onHistory}>
        <Icon name={icons.history} size={22} color={colors.plum} />
      </Tool>
      {onTalk !== null ? (
        <Tool
          label={showPro ? copy.scholar.a11y.talkPro : copy.scholar.talk.button}
          hint={showPro ? copy.scholar.hero.ctaFreeHint : copy.scholar.talk.hint}
          onPress={onTalk}
        >
          <TalkIcon />
        </Tool>
      ) : null}
    </View>
  );
}

// A microphone with sound on both sides of it, so it is not taken for the ask bar's, which records one message.
function TalkIcon() {
  const colors = useColors();
  // The bars are part of the icon: they take its colour (the words' plum, which is light in the dark theme), not a fill's.
  const bar = { backgroundColor: colors.plum };
  return (
    <View className="flex-row items-center gap-0.5">
      <View className="h-1.5 w-0.5 rounded-full" style={bar} />
      <View className="h-2.5 w-0.5 rounded-full" style={bar} />
      <Icon name={icons.mic} size={20} color={colors.plum} />
      <View className="h-2.5 w-0.5 rounded-full" style={bar} />
      <View className="h-1.5 w-0.5 rounded-full" style={bar} />
    </View>
  );
}

function Tool({ label, hint, onPress, children }: { label: string; hint: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="size-11 items-center justify-center">{children}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({ pressed: { opacity: 0.6 } });
