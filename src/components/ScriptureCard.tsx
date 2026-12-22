import { Pressable, StyleSheet, Text, View } from "react-native";

import { copy } from "@/constants/copy";
import type { Scripture } from "@/types";
import { flowVerse, quoteVerse } from "@/utils/format";

const { scripture: scriptureCopy } = copy.reflection;

type ScriptureCardProps = {
  scripture: Scripture;
  // White inside a tinted bubble (Scholar's answer); blush everywhere else.
  tone?: "blush" | "white";
  // "Read the whole chapter" (prompt 43): only the Reflection screen passes it, and the link shows only under a verified
  // passage. It opens the Bible tab at the passage's chapter.
  onReadChapter?: () => void;
};

// The verse renders only for verified scripture. An unverified passage shows its reference and a calm
// note: its text is null in the data, and never shown. The verse is set as one flowing paragraph
// (flowVerse): the Bible's own lines of poetry would wrap at the wrong places in a card this narrow,
// and the breaks are balanced so that no word is left alone on a line. The passage is one element for a
// screen reader, and the link under it is its own. The pill is the passage's own translation (prompt 43b: the one it was made in),
// and the spoken label says its name.
export function ScriptureCard({ scripture, tone = "blush", onReadChapter }: ScriptureCardProps) {
  const { reference, text, translation, verified } = scripture;
  const flowed = verified && text ? flowVerse(text) : null;

  return (
    <View className={tone === "white" ? "card" : "card card--blush"}>
      <View
        accessible
        accessibilityLabel={scriptureCopy.a11y(
          reference,
          copy.bible.translations.names[translation],
          flowed ?? scriptureCopy.confirming,
        )}
      >
        {/* No flex-1 on the reference, so the pill drops under it when they do not fit side by side. */}
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <Text className="text-scripture-ref">{reference}</Text>
          <View className="shrink-0 rounded-full border border-petal bg-card/70 px-2 py-0.5">
            <Text className="eyebrow">{translation}</Text>
          </View>
        </View>
        {flowed ? (
          <Text
            className="mt-2.5 text-scripture text-ink/90"
            textBreakStrategy="balanced"
            lineBreakStrategyIOS="push-out"
          >
            {quoteVerse(flowed)}
          </Text>
        ) : (
          <Text className="mt-2.5 text-body-sm text-mauve">{scriptureCopy.confirming}</Text>
        )}
      </View>
      {flowed && onReadChapter ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={scriptureCopy.readChapter}
          accessibilityHint={scriptureCopy.readChapterHint}
          onPress={onReadChapter}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <View className="min-h-11 justify-center">
            <Text className="text-label-lg text-plum">{scriptureCopy.readChapter}</Text>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The link sits under the verse, at its left edge, and is no wider than its words.
  link: { alignSelf: "flex-start", marginTop: 4 },
  pressed: { opacity: 0.6 },
});
