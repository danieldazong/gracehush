import type { SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import type { VerseListening } from "@/hooks/useVerseListen";
import type { VerseOfDayState } from "@/hooks/useVerseOfDay";
import { flowVerse, quoteVerse } from "@/utils/format";

const { verseOfDay: words } = copy.bible;
const icons = {
  play: { android: "play_arrow", ios: "play.fill" },
  pause: { android: "pause", ios: "pause.fill" },
  save: { android: "bookmark_border", ios: "bookmark" },
  saved: { android: "bookmark_added", ios: "bookmark.fill" },
  share: { android: "share", ios: "square.and.arrow.up" },
  more: { android: "more_horiz", ios: "ellipsis" },
} satisfies Record<string, SymbolViewProps["name"]>;

type VerseOfDayCardProps = {
  state: VerseOfDayState;
  onRetry: () => void;
  listening: VerseListening;
  onListen: () => void;
  // Whether every verse of it is among the person's saved verses (prompt 52).
  saved: boolean;
  onSave: () => void;
  onShare: () => void;
  // The picture is being made for the share menu: the Share button waits and shows a spinner.
  sharing: boolean;
  onMore: () => void;
};

// The verse of the day (prompt 51), a white card on Today: the verse as the server read it, in curly quotes as
// one flowing paragraph, its reference with the translation it is in, and Listen, Save (prompt 52), Share and More. The words are
// one element for a screen reader and the controls are buttons of their own. With no connection and nothing kept it shows the
// reference alone: Scripture that was not read from the server is never shown.
export function VerseOfDayCard(props: VerseOfDayCardProps) {
  const colors = useColors();
  const { state, onRetry, listening, onListen, saved, onSave, onShare, sharing, onMore } = props;
  if (state.status === "loading") {
    return (
      <View accessible accessibilityLabel={copy.bible.a11y.loading} className="card gap-3 p-6">
        <Text className="eyebrow">{words.eyebrow}</Text>
        <Skeleton height={18} radius={6} />
        <Skeleton height={18} width="70%" radius={6} />
      </View>
    );
  }
  if (state.status !== "ready") {
    return (
      <View className="card gap-3 p-6">
        <Text className="eyebrow">{words.eyebrow}</Text>
        <Text className="text-scripture-ref">{state.reference}</Text>
        <Text className="text-body text-mauve">{state.status === "offline" ? words.offline : words.unavailable}</Text>
        {state.status === "error" ? (
          <View className="self-start">
            <PrimaryButton label={words.retry} tone="ghost" onPress={onRetry} />
          </View>
        ) : null}
      </View>
    );
  }

  const { verse } = state;
  const quoted = quoteVerse(flowVerse(verse.text));
  const spoken = copy.affirmationVerse.spoken(quoted, verse.reference, copy.bible.translations.names[verse.translation]);
  const playing = listening === "playing";
  const loading = listening === "loading";
  return (
    <View className="card p-6">
      <View accessible accessibilityLabel={`${words.eyebrow}. ${spoken}`}>
        <Text className="eyebrow">{words.eyebrow}</Text>
        <Text
          className="mt-3 self-stretch text-scripture text-plum-deep"
          textBreakStrategy="balanced"
          lineBreakStrategyIOS="push-out"
        >
          {quoted}
        </Text>
        <Text className="mt-3 text-scripture-ref">
          {copy.affirmationVerse.reference(verse.reference, verse.translation)}
        </Text>
      </View>
      <View className="mt-4 flex-row items-center">
        <Control label={playing ? words.pause : words.listen} busy={loading} onPress={onListen}>
          <View className="size-11 items-center justify-center rounded-full bg-plum">
            {loading ? (
              <ActivityIndicator size="small" color="white" />
            ) : (
              <Icon name={playing ? icons.pause : icons.play} size={20} color={colors.white} />
            )}
          </View>
        </Control>
        {/* The icons' own air lines them up with the card's right edge. */}
        <View className="-mr-2.5 ml-auto flex-row">
          <Control label={copy.bible.marks.a11y.saveDay(saved)} busy={false} onPress={onSave}>
            <View className="size-11 items-center justify-center">
              <Icon name={saved ? icons.saved : icons.save} size={20} color={colors.plum} />
            </View>
          </Control>
          <Control label={words.share} busy={sharing} onPress={onShare}>
            <View className="size-11 items-center justify-center">
              {sharing ? (
                <ActivityIndicator size="small" color={colors.plum} />
              ) : (
                <Icon name={icons.share} size={20} color={colors.plum} />
              )}
            </View>
          </Control>
          <Control label={words.more} busy={false} onPress={onMore}>
            <View className="size-11 items-center justify-center">
              <Icon name={icons.more} size={22} color={colors.plum} />
            </View>
          </Control>
        </View>
      </View>
    </View>
  );
}

type ControlProps = { label: string; busy: boolean; onPress: () => void; children: ReactNode };

// One of the card's three buttons, a 44-point target. While it is busy it waits.
function Control({ label, busy, onPress, children }: ControlProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
