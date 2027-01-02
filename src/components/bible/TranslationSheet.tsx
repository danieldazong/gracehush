import type { SymbolViewProps } from "expo-symbols";
import { Fragment } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { shadows } from "@/constants/theme";
import { useColors } from "@/hooks/useColors";
import type { BibleTranslation } from "@/types";

const words = copy.bible.translations;
const check = { android: "check", ios: "checkmark" } satisfies SymbolViewProps["name"];
// The sheet's order (the owner, 2026-12-22): the King James Version first. The default translation stays the BSB.
const SHEET_ORDER: readonly BibleTranslation[] = ["KJV", "BSB", "WEB", "ASV"];

type TranslationSheetProps = {
  visible: boolean;
  // The translations the server offers, in the app's order.
  offered: readonly BibleTranslation[];
  chosen: BibleTranslation;
  onChoose: (translation: BibleTranslation) => void;
  onClose: () => void;
};

// The Bible translation sheet (prompt 43b), opened by the chip in the chapter screen's header: one card of rows, the offered
// translations in the sheet's order, each its name with its code at the right and a check on the one chosen, and one line under
// them saying that new reflections, verses and Scholar's cards use it too. A tap chooses at once and closes the sheet; the
// chosen one closes it too.
export function TranslationSheet({ visible, offered, chosen, onChoose, onClose }: TranslationSheetProps) {
  const colors = useColors();
  const rows = SHEET_ORDER.filter((code) => offered.includes(code));
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text accessibilityRole="header" className="text-headline text-ink">
        {words.title}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={words.title} className="mt-5">
        <View className="rounded-card border border-petal bg-card" style={shadows.card}>
          <View className="overflow-hidden rounded-card">
            {rows.map((code, index) => {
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
                      <Text className="flex-1 text-label-lg text-ink">{name}</Text>
                      <Text className="text-label-md text-mauve">{code}</Text>
                      {/* The check makes the choice a shape as well as a colour; its place is kept on every row so the
                          codes line up. */}
                      <View className="w-[18px] items-center">
                        {selected ? <Icon name={check} size={18} color={colors.plum} /> : null}
                      </View>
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
