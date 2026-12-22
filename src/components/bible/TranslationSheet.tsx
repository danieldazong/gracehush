import type { SymbolViewProps } from "expo-symbols";
import { Fragment } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { colors, shadows } from "@/constants/theme";
import type { BibleTranslation } from "@/types";

const words = copy.bible.translations;
const check = { android: "check", ios: "checkmark" } satisfies SymbolViewProps["name"];

type TranslationSheetProps = {
  visible: boolean;
  // The translations the server offers, in the app's order.
  offered: readonly BibleTranslation[];
  chosen: BibleTranslation;
  onChoose: (translation: BibleTranslation) => void;
  onClose: () => void;
};

// The Bible translation sheet (prompt 43b), opened by the chip in the chapter screen's header: one card of rows, each the
// translation's name and its short line, with a check on the one chosen, and one line under them saying that new reflections,
// verses and Scholar's cards use it too. A tap chooses at once and closes the sheet; the chosen one closes it too.
export function TranslationSheet({ visible, offered, chosen, onChoose, onClose }: TranslationSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text accessibilityRole="header" className="text-headline text-ink">
        {words.title}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={words.title} className="mt-5">
        <View className="rounded-card border border-petal bg-card" style={shadows.card}>
          <View className="overflow-hidden rounded-card">
            {offered.map((code, index) => {
              const name = words.names[code];
              const selected = code === chosen;
              return (
                <Fragment key={code}>
                  {index > 0 ? <View className="ml-4 h-px bg-petal" /> : null}
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityLabel={words.row.a11y(name, selected)}
                    accessibilityState={{ checked: selected }}
                    onPress={() => onChoose(code)}
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <View className="min-h-14 flex-row items-center gap-3 px-4 py-2.5">
                      <View className="flex-1 gap-0.5">
                        <Text className="text-label-lg text-ink">{name}</Text>
                        <Text className="text-body-sm text-mauve">{words.lines[code]}</Text>
                      </View>
                      {/* The check makes the choice a shape as well as a colour. */}
                      {selected ? <Icon name={check} size={18} color={colors.plum} /> : null}
                    </View>
                  </Pressable>
                </Fragment>
              );
            })}
          </View>
        </View>
      </View>
      <Text className="mt-4 text-body-sm text-mauve">{words.note}</Text>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
