import type { SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { TranslationSheet } from "@/components/bible/TranslationSheet";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { updateProfile } from "@/data/journalRepository";
import { useColors } from "@/hooks/useColors";
import { track } from "@/services/analytics";
import { useBibleStore } from "@/store/bibleStore";
import type { BibleTranslation } from "@/types";

const words = copy.bible.translations;
const down = { android: "keyboard_arrow_down", ios: "chevron.down" } satisfies SymbolViewProps["name"];

type TranslationChipProps = {
  // The translation on the page, or the one it is opening in.
  shown: BibleTranslation;
  // The person's setting.
  chosen: BibleTranslation;
  onChosen: (next: BibleTranslation) => void;
};

// The Bible's translation as a chip (prompt 43b), in the header of a chapter and, since 2026-12-28, of a reading plan's day: there while
// the server offers a choice. It opens the sheet that chooses another. A new choice is kept on the phone at once and sent when it can be
// (offline, later); the page reads its words again in it.
export function TranslationChip({ shown, chosen, onChosen }: TranslationChipProps) {
  const colors = useColors();
  const offered = useBibleStore((state) => state.offered);
  const [choosing, setChoosing] = useState(false);
  if (offered.length <= 1) return null;

  function choose(next: BibleTranslation) {
    setChoosing(false);
    if (next === chosen) return;
    void updateProfile({ bibleTranslation: next });
    track("bible_translation_changed", { translation: next });
    onChosen(next);
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={words.chip.a11y(words.names[shown])}
        accessibilityHint={words.chip.hint}
        onPress={() => setChoosing(true)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="min-h-11 min-w-11 flex-row items-center justify-center gap-1 rounded-full border border-petal bg-card px-3">
          <Text className="text-label-md text-plum">{shown}</Text>
          <Icon name={down} size={14} color={colors.plum} />
        </View>
      </Pressable>
      <TranslationSheet
        visible={choosing}
        offered={offered}
        chosen={chosen}
        onChoose={choose}
        onClose={() => setChoosing(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({ pressed: { opacity: 0.6 } });
