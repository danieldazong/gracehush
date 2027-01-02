import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { haptics } from "@/services/haptics";
import { APPEARANCES, type Appearance, useAppearanceStore } from "@/store/appearanceStore";

const words = copy.appearance;
const check = { android: "check", ios: "checkmark" } satisfies SymbolViewProps["name"];

// The app's theme as three small pages to choose between (2027-01-01, the lead): light, dark, and the phone's own setting, drawn
// as half of each. A thing to look at, not a form (the owner, 2026-12-28, of the reader's first sheet). Each page is drawn in its
// own theme whatever the app is in. The choice is kept the moment it is made and the whole app follows at once, so a sheet with no
// veil behind it has the app itself as its preview. In Profile's Appearance sheet, its one place (2027-01-02, the lead).
export function AppearanceCards() {
  const appearance = useAppearanceStore((state) => state.appearance);
  const setAppearance = useAppearanceStore((state) => state.setAppearance);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={words.title} className="flex-row gap-3">
      {APPEARANCES.map((value) => (
        <Card key={value} value={value} chosen={appearance === value} onPress={() => setAppearance(value)} />
      ))}
    </View>
  );
}

type CardProps = { value: Appearance; chosen: boolean; onPress: () => void };

// One theme as the page it gives: its letters and two lines of words on its own colour, its name under them, and a plum rim and a
// check on the one chosen.
function Card({ value, chosen, onPress }: CardProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={words.choices[value]}
      accessibilityHint={value === "system" ? words.systemHint : undefined}
      onPress={() => {
        if (!chosen) haptics.selection();
        onPress();
      }}
      style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
    >
      <View className={`overflow-hidden rounded-card border-2 bg-card ${chosen ? "border-plum" : "border-petal"}`}>
        <View className="h-20 flex-row">
          {value !== "dark" ? <Page dark={false} /> : null}
          {value !== "light" ? <Page dark /> : null}
          {chosen ? (
            <View className="absolute right-1.5 top-1.5 size-5 items-center justify-center rounded-full bg-plum">
              <Icon name={check} size={12} color={colors.white} />
            </View>
          ) : null}
        </View>
        <View className="min-h-11 items-center justify-center px-1">
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} className="text-label-md text-ink">
            {words.choices[value]}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

// A page of one theme, in that theme's own colours: the light one keeps them inside a dark app, and the dark one is black in a
// light app.
function Page({ dark }: { dark: boolean }) {
  const line = dark ? "bg-white/25" : "bg-black/15";
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={`flex-1 justify-center gap-1.5 px-3 ${dark ? "bg-black" : "keep-light bg-linen"}`}
    >
      <Text
        maxFontSizeMultiplier={1.2}
        className={`font-fraunces-medium text-[20px] leading-[24px] ${dark ? "text-white" : "text-plum-deep"}`}
      >
        {words.sample}
      </Text>
      <View className={`h-[3px] w-4/5 rounded-full ${line}`} />
      <View className={`h-[3px] w-3/5 rounded-full ${line}`} />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  pressed: { opacity: 0.6 },
});
