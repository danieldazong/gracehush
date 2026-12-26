import type { SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ProgressScrubber } from "@/components/ProgressScrubber";
import { SKIP_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { useAnnounce } from "@/hooks/useAnnounce";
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

  if (status === "idle" || status === "done") {
    return (
      <View className="card flex-row items-center gap-3.5 p-4">
        <RoundButton
          label={words.a11y.play}
          icon={icons.play}
          busy={false}
          onPress={() => void startReadings(day)}
        />
        <Text className="flex-1 text-section text-plum-deep">{words.listen.title}</Text>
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
    <View className="card gap-3 p-4">
      <View className="flex-row items-center gap-3">
        <View className="flex-row items-center">
          <StepButton
            label={words.a11y.previous}
            icon={icons.previous}
            disabled={state.readingIndex <= 0}
            onPress={previousReading}
          />
          <RoundButton
            label={isPlaying ? words.a11y.pause : words.a11y.play}
            icon={isPlaying ? icons.pause : icons.play}
            busy={isBuffering}
            onPress={toggleReadings}
          />
          <StepButton
            label={words.a11y.next}
            icon={icons.next}
            disabled={state.readingIndex >= state.readingCount - 1}
            onPress={nextReading}
          />
        </View>
        <View className="flex-1">
          <Text accessibilityLiveRegion="polite" className="text-section text-plum-deep" numberOfLines={2}>
            {state.label}
          </Text>
          {line !== null ? (
            <Text accessibilityLiveRegion="polite" className="text-body-sm text-mauve">
              {line}
            </Text>
          ) : (
            <Text
              accessible
              accessibilityLabel={words.a11y.heard(formatDurationSpoken(shownMs), formatDurationSpoken(durationMs))}
              className="text-label-md text-mauve"
              style={styles.tabular}
            >
              {formatDuration(shownMs)} / {formatDuration(durationMs)}
            </Text>
          )}
        </View>
      </View>
      {status === "offline" || status === "failed" ? (
        <View className="self-start">
          <PrimaryButton label={words.state.tryAgain} tone="ghost" onPress={retryReadings} />
        </View>
      ) : null}
      <ProgressScrubber
        value={shownMs}
        max={durationMs}
        step={SKIP_MS}
        color={colors.plum}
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
          <View className="min-h-11 min-w-16 items-center justify-center rounded-full bg-blush px-4">
            <Text className="text-label-lg text-plum">{words.listen.speed(state.rate)}</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

type RoundButtonProps = { label: string; icon: SymbolViewProps["name"]; busy: boolean; onPress: () => void };

// The play or pause button: a plum disc, a spinner while a part is on its way.
function RoundButton({ label, icon, busy, onPress }: RoundButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={busy ? { busy: true } : undefined}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="size-12 items-center justify-center rounded-full bg-plum">
        {busy ? <ActivityIndicator size="small" color="white" /> : <Icon name={icon} size={26} color="white" />}
      </View>
    </Pressable>
  );
}

type StepButtonProps = { label: string; icon: SymbolViewProps["name"]; disabled: boolean; onPress: () => void };

// Previous or next reading: a 44-point target, dimmed at the day's ends.
function StepButton({ label, icon, disabled, onPress }: StepButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed, disabled && styles.disabled]}
    >
      <View className="size-11 items-center justify-center">
        <Icon name={icon} size={22} color={colors.plum} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.35 },
  tabular: { fontVariant: ["tabular-nums"] },
});
