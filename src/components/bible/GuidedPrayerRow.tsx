import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import { useHasPrayer } from "@/hooks/useGuidedPrayer";
import type { VerseOfDay } from "@/hooks/useVerseOfDay";

const words = copy.bible.prayer;
const play = { android: "play_arrow", ios: "play.fill" } satisfies SymbolViewProps["name"];

// "Pray with today’s verse" (prompt 58), right under the verse of the day's card, on the days that have a guided prayer and only while it is
// known: a day without one shows nothing. The whole row is one button.
export function GuidedPrayerRow({ verse, onOpen }: { verse: VerseOfDay | null; onOpen: (date: string) => void }) {
  const colors = useColors();
  const hasPrayer = useHasPrayer(verse);
  if (verse === null || !hasPrayer) return null;
  return (
    // Half of the list's gap: the row belongs to the card above it.
    <View className="-mt-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${words.row}. ${words.minutes}`}
        accessibilityHint={words.rowHint}
        onPress={() => onOpen(verse.date)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="card flex-row items-center gap-3 px-6 py-4">
          <View className="flex-1">
            <Text className="text-label-lg text-ink">{words.row}</Text>
            <Text className="text-body-sm text-mauve">{words.minutes}</Text>
          </View>
          <View className="size-11 items-center justify-center rounded-full bg-plum">
            <Icon name={play} size={20} color={colors.white} />
          </View>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
