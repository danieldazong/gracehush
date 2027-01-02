import { useIsFocused } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { lightColors, shadows } from "@/constants/theme";
import { useColors } from "@/hooks/useColors";
import { usePlayback } from "@/hooks/usePlayback";
import type { AmbientDefault, Devotional, PlaybackTrack } from "@/types";
import { formatDuration, formatDurationSpoken } from "@/utils/format";

const { player } = copy.reflection;

const icons = {
  play: { android: "play_arrow", ios: "play.fill" },
  pause: { android: "pause", ios: "pause.fill" },
  expand: { android: "keyboard_arrow_up", ios: "chevron.up" },
  arrow: { android: "arrow_forward", ios: "arrow.right" },
  book: { android: "menu_book", ios: "book" },
} satisfies Record<string, SymbolViewProps["name"]>;

type AudioCardProps = {
  track: PlaybackTrack;
  ambientDefault: AmbientDefault;
  onOpen: () => void;
};

// The playback hook lives here, so only this card re-renders on a tick.
// A Pressable is accessible by default and groups its children into one element, which would hide the
// buttons inside it from VoiceOver. The card takes touches but is not an element: the labels are on the controls.
function AudioCard({ track, ambientDefault, onOpen }: AudioCardProps) {
  const colors = useColors();
  const playback = usePlayback();
  const isFocused = useIsFocused();
  // Blocks a second press of the play button before Now Playing has covered this screen: it is a pause button by then,
  // so a quick double tap would open the player paused. It resets when the reflection is focused again (the dock's guard).
  const opening = useRef(false);
  const { title, durationMs } = track;
  // The store holds one track at a time. Another entry's card shows 0:00 and paused, and loads its track
  // only when the user acts on it (never because the reflection was merely viewed).
  const isCurrent = playback.entryId === track.entryId;
  const positionMs = isCurrent ? playback.positionMs : 0;
  const isPlaying = isCurrent && playback.status === "playing";
  // "Playing" while the sound has not started yet: the audio is being downloaded or opened. The button stays a pause button.
  const isBuffering = isPlaying && playback.isBuffering;
  const errorLine = isCurrent && playback.error !== null ? player.errors[playback.error] : null;
  const percent = Math.min(100, (positionMs / durationMs) * 100);
  const minutes = Math.max(1, Math.round(durationMs / 60000));

  useEffect(() => {
    if (isFocused) {
      opening.current = false;
    }
  }, [isFocused]);

  function load() {
    if (!isCurrent) playback.load(track, ambientDefault);
  }

  // Play starts the devotional and opens Now Playing on it (2026-11-20, the owner's request); pause pauses here, in place.
  // The button does what it shows: a report that lands between the render and the press never turns a pause into a play.
  function playOrPause() {
    if (opening.current) return;
    if (isPlaying) {
      playback.pause();
      return;
    }
    opening.current = true;
    load();
    playback.play();
    onOpen();
  }

  // Now Playing opens with the track already loaded, so it never flashes a skeleton.
  function open() {
    load();
    onOpen();
  }

  return (
    <Pressable
      accessible={false}
      onPress={open}
      style={({ pressed }) => pressed && styles.cardPressed}
    >
      <View className="rounded-card bg-plum p-4 dark:bg-plum-deep" style={shadows.card}>
        <View className="flex-row items-center gap-3.5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? player.pause : player.play(title)}
            accessibilityHint={isPlaying ? undefined : player.playHint}
            accessibilityState={isBuffering ? { busy: true } : undefined}
            onPress={playOrPause}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="size-12 items-center justify-center rounded-full bg-rose">
              {isBuffering ? (
                <ActivityIndicator size="small" color={lightColors.plumDeep} />
              ) : (
                <Icon
                  name={isPlaying ? icons.pause : icons.play}
                  size={28}
                  color={lightColors.plumDeep}
                />
              )}
            </View>
          </Pressable>
          <View className="flex-1 flex-row items-center gap-3">
            <View className="flex-1">
              <Text className="text-section text-white" numberOfLines={2}>
                {title}
              </Text>
              <Text
                accessibilityLiveRegion={errorLine === null ? undefined : "polite"}
                className={errorLine === null ? "text-body-sm text-white/70" : "text-body-sm text-white"}
              >
                {errorLine ?? player.subtitle(minutes)}
              </Text>
            </View>
            <Icon name={icons.expand} size={22} color={colors.rose} />
          </View>
        </View>
        <View className="mt-3.5">
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="h-1.5 overflow-hidden rounded-full bg-plum-deep/60"
          >
            <View className="h-full rounded-full bg-rose" style={{ width: `${percent}%` }} />
          </View>
          <View className="mt-2 flex-row flex-wrap items-center justify-between gap-x-3">
            <Text
              accessible
              accessibilityLabel={player.position(
                formatDurationSpoken(positionMs),
                formatDurationSpoken(durationMs),
              )}
              className="text-label-md text-white/70"
              style={styles.tabular}
            >
              {formatDuration(positionMs)} / {formatDuration(durationMs)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={player.open}
              // The label is 18 tall, so 13 above and below makes a 44 touch area.
              hitSlop={{ top: 13, bottom: 13 }}
              onPress={open}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="flex-row items-center gap-1">
                <Text className="text-label-md text-white/90">{player.openLink}</Text>
                <Icon name={icons.arrow} size={14} color="white" />
              </View>
            </Pressable>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

// A reflection whose spoken devotional is still being made (2026-11-09): the server answers with the text and reads it aloud
// behind the answer, about fifteen seconds. The card says so, with the line as a polite live region, and becomes the player
// when the audio lands (Realtime, or the next read of the entry).
function PreparingAudioCard({ title }: { title: string }) {
  return (
    <View className="flex-row items-center gap-3.5 rounded-card bg-plum p-4 dark:bg-plum-deep" style={shadows.card}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="size-12 items-center justify-center rounded-full bg-rose"
      >
        <ActivityIndicator size="small" color={lightColors.plumDeep} />
      </View>
      <View className="flex-1">
        <Text className="text-section text-white" numberOfLines={2}>
          {title}
        </Text>
        <Text accessibilityLiveRegion="polite" className="text-body-sm text-white/70">
          {player.audioPending}
        </Text>
      </View>
    </View>
  );
}

// An entry whose voice could not be made (or has no measured length) still has its text.
function NoAudioCard({ title }: { title: string }) {
  return (
    <View className="flex-row items-center gap-3.5 rounded-card bg-plum p-4 dark:bg-plum-deep" style={shadows.card}>
      <View className="size-12 items-center justify-center rounded-full bg-rose">
        <Icon name={icons.book} size={24} color={lightColors.plumDeep} />
      </View>
      <View className="flex-1">
        <Text className="text-section text-white" numberOfLines={2}>
          {title}
        </Text>
        <Text className="text-body-sm text-white/70">{player.noAudio}</Text>
      </View>
    </View>
  );
}

type MiniPlayerCardProps = {
  devotional: Devotional;
  // getPlaybackTrack(entry). Null (no audio, or no measured length) gets the no-audio card: an unmeasured
  // length is never invented.
  track: PlaybackTrack | null;
  // What the player's ambient choice starts from, when the app has not played anything yet (the profile).
  ambientDefault: AmbientDefault;
  // With no track: the spoken devotional is still being made (isAudioPending, 2026-11-09), so the card says so instead of
  // "ready to read below".
  audioPending?: boolean;
  onOpen: () => void;
};

// Reads the shared player store (usePlayback), so this card and Now Playing always agree.
export function MiniPlayerCard({ devotional, track, ambientDefault, audioPending = false, onOpen }: MiniPlayerCardProps) {
  if (track === null) {
    return audioPending ? <PreparingAudioCard title={devotional.title} /> : <NoAudioCard title={devotional.title} />;
  }
  return <AudioCard track={track} ambientDefault={ambientDefault} onOpen={onOpen} />;
}

const styles = StyleSheet.create({
  cardPressed: { transform: [{ scale: 0.98 }] },
  pressed: { opacity: 0.7 },
  tabular: { fontVariant: ["tabular-nums"] },
});
