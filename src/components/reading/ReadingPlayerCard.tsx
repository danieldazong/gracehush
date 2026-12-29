import type { SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { PrimaryButton } from "@/components/PrimaryButton";
import { ProgressScrubber } from "@/components/ProgressScrubber";
import { RoundButton, StepButton } from "@/components/reading/PlayerButtons";
import { SKIP_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useReaderLook } from "@/hooks/useReaderLook";
import {
  nextReading,
  previousReading,
  retryReadings,
  seekReadingTo,
  setReadingRate,
  startReadings,
  toggleReadings,
} from "@/services/readingPlayer";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";
import { formatDuration, formatDurationSpoken } from "@/utils/format";
import { type DayToPlay, nextRate } from "@/utils/readingAudio";

const words = copy.reading;
const icons = {
  play: { android: "play_arrow", ios: "play.fill" },
  pause: { android: "pause", ios: "pause.fill" },
  previous: { android: "skip_previous", ios: "backward.end.fill" },
  next: { android: "skip_next", ios: "forward.end.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;

type ReadingPlayerCardProps = {
  // The day this screen shows: what plays when nothing of it is loaded yet.
  day: DayToPlay;
  // The finger is on the scrubber: the screen holds its ScrollView still until it lifts.
  onTouchingChange: (touching: boolean) => void;
};

// The player on a day's screen (prompt 46): before anything plays, "Listen to the day’s readings" with one play button; while
// a day plays, the previous reading, play or pause and the next reading on either side of it, the reading heard, how much of
// it has been heard and its length, and the speed. A part on its way is "Preparing the audio…"; a part that cannot be had says why, with a way to try again when
// trying can help. The card reads the reading player's store, so it and the lock screen always agree.
export function ReadingPlayerCard({ day, onTouchingChange }: ReadingPlayerCardProps) {
  const state = useReadingPlayerStore();
  const [dragMs, setDragMs] = useState<number | null>(null);
  const isThisDay = state.planId === day.planId && state.journeyId === day.journeyId && state.day === day.day;
  const status = isThisDay ? state.status : "idle";
  // The reading heard, said when it changes (Android reads the label's own live region).
  useAnnounce(status === "playing" || status === "paused" ? state.label : null);
  // The card is set in the reader's page: on the black one it is a dark pane with white words, and rose where this is plum.
  const { dark, card: paneOfPage } = useReaderLook();
  const pane = dark ? paneOfPage : "card";
  const title = dark ? "text-white" : "text-plum-deep";
  const quiet = dark ? "text-white/70" : "text-mauve";

  if (status === "idle" || status === "done") {
    return (
      <View className={`${pane} flex-row items-center gap-3.5 p-4`}>
        <RoundButton
          label={words.a11y.play}
          icon={icons.play}
          busy={false}
          dark={dark}
          onPress={() => void startReadings(day)}
        />
        <Text className={`flex-1 text-section ${title}`}>{words.listen.title}</Text>
      </View>
    );
  }

  const isPlaying = status === "playing";
  const isBuffering = status === "loading" || (isPlaying && state.isBuffering);
  const durationMs = state.durationMs ?? 0;
  const shownMs = dragMs ?? Math.min(state.positionMs, durationMs > 0 ? durationMs : state.positionMs);
  const line = status === "offline"
    ? words.listen.offline
    : status === "failed"
      ? words.listen.failed
      : status === "unavailable"
        ? words.listen.off
        : status === "loading"
          ? words.listen.preparing
          : null;

  return (
    <View className={`${pane} gap-3 p-4`}>
      <View className="flex-row items-center gap-3">
        <View className="flex-row items-center">
          <StepButton
            label={words.a11y.previous}
            icon={icons.previous}
            disabled={state.readingIndex <= 0}
            dark={dark}
            onPress={previousReading}
          />
          <RoundButton
            label={isPlaying ? words.a11y.pause : words.a11y.play}
            icon={isPlaying ? icons.pause : icons.play}
            busy={isBuffering}
            dark={dark}
            onPress={toggleReadings}
          />
          <StepButton
            label={words.a11y.next}
            icon={icons.next}
            disabled={state.readingIndex >= state.readingCount - 1}
            dark={dark}
            onPress={nextReading}
          />
        </View>
        <View className="flex-1">
          <Text accessibilityLiveRegion="polite" className={`text-section ${title}`} numberOfLines={2}>
            {state.label}
          </Text>
          {line !== null ? (
            <Text accessibilityLiveRegion="polite" className={`text-body-sm ${quiet}`}>
              {line}
            </Text>
          ) : (
            <Text
              accessible
              accessibilityLabel={words.a11y.heard(formatDurationSpoken(shownMs), formatDurationSpoken(durationMs))}
              className={`text-label-md ${quiet}`}
              style={styles.tabular}
            >
              {formatDuration(shownMs)} / {formatDuration(durationMs)}
            </Text>
          )}
        </View>
      </View>
      {status === "offline" || status === "failed" ? (
        <View className="self-start">
          <PrimaryButton label={words.state.tryAgain} tone="ghost" dark={dark} onPress={retryReadings} />
        </View>
      ) : null}
      <ProgressScrubber
        value={shownMs}
        max={durationMs}
        step={SKIP_MS}
        color={dark ? colors.rose : colors.plum}
        trackColor={dark ? `${colors.card}3D` : undefined}
        trackHeight={6}
        disabled={durationMs <= 0}
        accessibilityLabel={words.a11y.scrubber}
        formatValueText={(ms) => words.a11y.heard(formatDurationSpoken(ms), formatDurationSpoken(durationMs))}
        onSeekStart={() => onTouchingChange(true)}
        onSeekChange={setDragMs}
        onSeekEnd={(ms) => {
          seekReadingTo(ms);
          setDragMs(null);
          onTouchingChange(false);
        }}
      />
      <View className="flex-row items-center justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.a11y.speed(state.rate)}
          onPress={() => setReadingRate(nextRate(state.rate))}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className={`min-h-11 min-w-16 items-center justify-center rounded-full px-4 ${dark ? "bg-white/10" : "bg-blush"}`}>
            <Text className={`text-label-lg ${dark ? "text-white" : "text-plum"}`}>{words.listen.speed(state.rate)}</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  tabular: { fontVariant: ["tabular-nums"] },
});
