import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { FadeIn } from "@/components/FadeIn";
import { Icon } from "@/components/Icon";
import { RoundButton, StepButton } from "@/components/reading/PlayerButtons";
import { copy } from "@/constants/copy";
import { colors, shadows } from "@/constants/theme";
import { useReaderLook } from "@/hooks/useReaderLook";
import { nextReading, previousReading, retryReadings, setReadingRate, toggleReadings } from "@/services/readingPlayer";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";
import { formatDuration, formatDurationSpoken } from "@/utils/format";
import { nextRate } from "@/utils/readingAudio";

const words = copy.reading;
const icons = {
  play: { android: "play_arrow", ios: "play.fill" },
  pause: { android: "pause", ios: "pause.fill" },
  previous: { android: "skip_previous", ios: "backward.end.fill" },
  next: { android: "skip_next", ios: "forward.end.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;
// The air between the control and what it floats above.
const GAP = 12;
// How small a line of the capsule may be drawn before it is cut.
const NAME_SHRINKS_TO = 0.75;
// What a page leaves at its end, so its last control is never under this one: its height and the air.
export const FLOATING_PLAYER_ROOM = 64 + GAP;

type FloatingPlayerProps = {
  // The voice reads what this page shows.
  mine: boolean;
  // Starts this page's listen, while nothing of it plays.
  onStart: () => void;
  // What the play button says, then and while the voice is paused ("Listen to this chapter").
  startLabel: string;
  // What it floats above, from the screen's bottom edge: the home indicator, or the tab bar.
  bottom: number;
  // The page is a chapter of the Bible itself, so its two arrows go chapter by chapter: what takes the voice and the page to the
  // chapter before the first one loaded, and to the one after the last. Null where the Bible begins or ends. A plan's day has none
  // of this: its arrows stop at the day's own ends.
  chapters?: { before: (() => void) | null; after: (() => void) | null };
};

// The voice's controls afloat at the foot of a page that scrolls (2026-12-28, the owner, after Bible.com's): a chapter of the Bible, and
// a plan's day once its own player has scrolled away. While nothing of the page plays it is one round play button at the right edge,
// where the thumb is. While the page is heard it is a capsule as wide as the cards: the reading before at its left end (2026-12-30, the
// lead) and the next at its right, play or pause (a spinner while a part is on its way), what is heard with its time or the state's line,
// and the speed, over a thin line that fills as the reading goes. It reads the reading player's store, as the player's card does, so the
// two and the lock screen always agree. No haptic.
export function FloatingPlayer({ mine, onStart, startLabel, bottom, chapters }: FloatingPlayerProps) {
  const state = useReadingPlayerStore();
  const status = mine ? state.status : "idle";
  // It floats over the reader's page, and is of it: on the black one the button is rose, as the plan card's play button on plum,
  // and the capsule is a dark pane with white words, where a white one was a lamp in a dark room.
  const { dark } = useReaderLook();

  if (status === "idle" || status === "done") {
    return (
      <View pointerEvents="box-none" className="screen__content items-end" style={[styles.layer, { bottom: bottom + GAP }]}>
        <FadeIn key="start">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={startLabel}
            onPress={onStart}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className={`size-14 items-center justify-center rounded-full ${dark ? "bg-rose" : "bg-plum"}`} style={shadows.orb}>
              <Icon name={icons.play} size={28} color={dark ? colors.plumDeep : colors.card} />
            </View>
          </Pressable>
        </FadeIn>
      </View>
    );
  }

  const isPlaying = status === "playing";
  const stopped = status === "offline" || status === "failed" || status === "unavailable";
  const quiet = dark ? "text-white/70" : "text-mauve";
  const durationMs = state.durationMs ?? 0;
  const heardMs = Math.min(state.positionMs, durationMs > 0 ? durationMs : state.positionMs);
  const line =
    status === "offline"
      ? words.listen.offline
      : status === "failed"
        ? words.listen.failed
        : status === "unavailable"
          ? words.listen.off
          : status === "loading"
            ? words.listen.preparing
            : null;
  // Among the readings loaded the player steps by itself, with no stop between them; past them a chapter's own steps go on.
  const back = state.readingIndex > 0 ? previousReading : (chapters?.before ?? null);
  const on = state.readingIndex < state.readingCount - 1 ? nextReading : (chapters?.after ?? null);

  return (
    <View pointerEvents="box-none" className="screen__content" style={[styles.layer, { bottom: bottom + GAP }]}>
      <FadeIn key="player" rise={8}>
        <View className={`overflow-hidden rounded-full border ${dark ? "border-white/15 bg-night-raised" : "border-petal bg-card"}`} style={shadows.glass}>
          <View className="h-16 flex-row items-center gap-2 px-1">
            <View className="flex-row items-center">
              <StepButton
                label={chapters === undefined ? words.a11y.previous : copy.bible.previous}
                icon={icons.previous}
                disabled={back === null}
                dark={dark}
                onPress={() => back?.()}
              />
              <RoundButton
                label={isPlaying ? words.a11y.pause : startLabel}
                icon={isPlaying ? icons.pause : icons.play}
                busy={status === "loading" || (isPlaying && state.isBuffering)}
                dark={dark}
                onPress={stopped ? retryReadings : toggleReadings}
              />
            </View>
            <View className="flex-1">
              {/* A long name on a narrow phone is drawn smaller before it is cut, and then in its middle: the chapter stays. */}
              <Text
                adjustsFontSizeToFit
                minimumFontScale={NAME_SHRINKS_TO}
                numberOfLines={1}
                ellipsizeMode="middle"
                className={`text-label-lg ${dark ? "text-white" : "text-plum-deep"}`}
              >
                {state.label}
              </Text>
              {line !== null ? (
                <Text accessibilityLiveRegion="polite" numberOfLines={1} className={`text-body-sm ${quiet}`}>
                  {line}
                </Text>
              ) : (
                <Text
                  accessible
                  accessibilityLabel={words.a11y.heard(formatDurationSpoken(heardMs), formatDurationSpoken(durationMs))}
                  adjustsFontSizeToFit
                  minimumFontScale={NAME_SHRINKS_TO}
                  numberOfLines={1}
                  className={`text-label-md ${quiet}`}
                  style={styles.tabular}
                >
                  {formatDuration(heardMs)} / {formatDuration(durationMs)}
                </Text>
              )}
            </View>
            <View className="flex-row items-center">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={words.a11y.speed(state.rate)}
                onPress={() => setReadingRate(nextRate(state.rate))}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <View className={`min-h-11 min-w-12 items-center justify-center rounded-full px-3 ${dark ? "bg-white/10" : "bg-blush"}`}>
                  <Text className={`text-label-md ${dark ? "text-white" : "text-plum"}`}>{words.listen.speed(state.rate)}</Text>
                </View>
              </Pressable>
              <StepButton
                label={chapters === undefined ? words.a11y.next : copy.bible.next}
                icon={icons.next}
                disabled={on === null}
                dark={dark}
                onPress={() => on?.()}
              />
            </View>
          </View>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className={dark ? "bg-rose" : "bg-plum"}
            style={[styles.heard, { width: `${durationMs > 0 ? Math.min(100, (heardMs / durationMs) * 100) : 0}%` }]}
          />
        </View>
      </FadeIn>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { left: 0, position: "absolute", right: 0 },
  heard: { bottom: 0, height: 3, left: 0, position: "absolute" },
  pressed: { opacity: 0.7 },
  tabular: { fontVariant: ["tabular-nums"] },
});
