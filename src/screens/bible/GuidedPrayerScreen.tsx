import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { QuietRing } from "@/components/bible/QuietRing";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { copy } from "@/constants/copy";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useColors } from "@/hooks/useColors";
import { type PrayerStatus, type PrayerVerse, useGuidedPrayer } from "@/hooks/useGuidedPrayer";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import type { RootStackScreenProps } from "@/navigation/types";
import { nextInPrayer, previousInPrayer, toggleReadings } from "@/services/readingPlayer";
import { flowVerse, quoteVerse } from "@/utils/format";
import { isShown, nextMoment, previousMoment } from "@/utils/guidedPrayer";

const words = copy.bible.prayer;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  play: { android: "play_arrow", ios: "play.fill" },
  pause: { android: "pause", ios: "pause.fill" },
  previous: { android: "skip_previous", ios: "backward.end.fill" },
  next: { android: "skip_next", ios: "forward.end.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;

// What is heard stands this far under the header, so the words before it can still be read.
const ABOVE_NOW = 72;
// The two buttons at the end stand beside each other only where both fit on one line at this text size.
const SIDE_BY_SIDE_FROM = 340;
const LINES: Partial<Record<PrayerStatus, string>> = {
  preparing: words.preparing,
  offline: words.offline,
  failed: words.failed,
  unavailable: words.unavailable,
};

// The guided prayer of the day (prompt 58): about three minutes around the verse of the day, read by the devotional's voice over the person's
// own ambient sound, with real silence to pray in. The words are on the screen in the order they are heard, what is heard now in ink, and the
// column follows the voice until the person scrolls it by hand. It goes on when the phone locks and ends when the screen is left. At the end
// "Speak your prayer" opens an entry of the person's own, with the microphone waiting for a tap. Nothing here records, and a screen reader is
// told nothing while the voice speaks.
export function GuidedPrayerScreen({ navigation, route }: RootStackScreenProps<"GuidedPrayer">) {
  const colors = useColors();
  const { verse, moments, status, waiting, at, retry } = useGuidedPrayer(route.params.date);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  useAnnounce(status === "over" ? words.ended : null);

  const scrollRef = useRef<ScrollViewInstance>(null);
  // Where each moment begins in the column, and whether the column still follows the voice.
  const places = useRef(new Map<number, number>());
  const follows = useRef(true);
  const show = useCallback(
    (index: number) => {
      const y = places.current.get(index);
      if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - ABOVE_NOW), animated: !reduceMotion });
    },
    [reduceMotion],
  );
  useEffect(() => {
    if (follows.current) show(at);
  }, [at, show]);
  // A control pressed: the column goes back to the voice.
  const press = (action: () => void) => {
    follows.current = true;
    show(at);
    action();
  };

  const isQuiet = moments[at]?.kind === "quiet";
  const isPlaying = status === "playing";
  const isOver = status === "over";
  // The opening is on its way, or a later part is late.
  const isWaiting = status === "preparing" || (isPlaying && waiting);
  const speak = () =>
    navigation.navigate("NewEntry", { mode: "speak", origin: "today", title: verse.reference, returnTo: "back" });

  let foot;
  if (isOver) {
    foot = <EndButtons onSpeak={speak} onDone={() => navigation.goBack()} />;
  } else if (status === "offline" || status === "failed" || status === "unavailable") {
    foot = (
      <View className="items-center gap-3">
        <Text accessibilityLiveRegion="polite" className="text-center text-body-sm text-mauve">
          {LINES[status]}
        </Text>
        <PrimaryButton label={words.retry} tone="ghost" onPress={retry} />
      </View>
    );
  } else {
    foot = (
      <View className="items-center gap-2">
        <View className="flex-row items-center gap-8">
          <StepButton
            label={words.previous}
            icon={icons.previous}
            disabled={previousMoment(moments, at) === null}
            onPress={() => press(previousInPrayer)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? words.pause : words.play}
            accessibilityState={{ busy: isWaiting, disabled: status === "preparing" }}
            disabled={status === "preparing"}
            onPress={() => press(toggleReadings)}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="size-16 items-center justify-center rounded-full bg-plum">
              {isWaiting ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Icon name={isPlaying ? icons.pause : icons.play} size={30} color={colors.white} />
              )}
            </View>
          </Pressable>
          <StepButton
            label={isQuiet ? words.goOn : words.next}
            icon={icons.next}
            disabled={nextMoment(moments, at) === null}
            onPress={() => press(nextInPrayer)}
          />
        </View>
        <Text className="text-center text-body-sm text-mauve">{LINES[status] ?? words.private}</Text>
      </View>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <View className="border-b border-petal bg-linen">
        <View className="screen__content h-14 flex-row items-center">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.reading.a11y.back}
            onPress={() => navigation.goBack()}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="-ml-3 size-11 items-center justify-center">
              <Icon name={icons.back} size={22} color={colors.ink} />
            </View>
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
            {words.title}
          </Text>
        </View>
      </View>
      <ScrollView
        ref={scrollRef}
        onScrollBeginDrag={() => {
          follows.current = false;
        }}
        contentContainerStyle={styles.column}
      >
        <View className="screen__content gap-6">
          {moments.length === 0 ? <VerseCard verse={verse} /> : null}
          {moments.map((moment, index) => {
            if (!isShown(moment)) return null;
            const isNow = !isOver && index === at;
            return (
              <View key={index} onLayout={(event) => void places.current.set(index, event.nativeEvent.layout.y)}>
                {moment.kind === "verse" ? (
                  <VerseCard verse={verse} />
                ) : moment.kind === "words" ? (
                  <Text className={isNow ? "text-body-lg text-ink" : "text-body-lg text-mauve"}>{moment.text}</Text>
                ) : (
                  <View className="items-center gap-3 py-2">
                    <QuietRing ms={moment.ms} isNow={isNow} />
                    <Text className={isNow ? "text-label-lg text-ink" : "text-label-lg text-mauve"}>{words.moment}</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>
      <View className="border-t border-petal bg-linen">
        <View className="screen__content pt-4" style={{ paddingBottom: insets.bottom + 12 }}>
          {foot}
        </View>
      </View>
    </SafeAreaView>
  );
}

// The verse, as Today's card shows it; its reference alone while its words cannot be read.
function VerseCard({ verse }: { verse: PrayerVerse }) {
  const { reference, text, translation } = verse;
  if (text === null || translation === null) {
    return (
      <View className="card p-6">
        <Text className="text-scripture-ref">{reference}</Text>
      </View>
    );
  }
  const quoted = quoteVerse(flowVerse(text));
  const spoken = copy.affirmationVerse.spoken(quoted, reference, copy.bible.translations.names[translation]);
  return (
    <View accessible accessibilityLabel={spoken} className="card p-6">
      <Text
        className="self-stretch text-scripture text-plum-deep"
        textBreakStrategy="balanced"
        lineBreakStrategyIOS="push-out"
      >
        {quoted}
      </Text>
      <Text className="mt-3 text-scripture-ref">{copy.affirmationVerse.reference(reference, translation)}</Text>
    </View>
  );
}

function EndButtons({ onSpeak, onDone }: { onSpeak: () => void; onDone: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const beside = width / fontScale >= SIDE_BY_SIDE_FROM;
  return (
    <View className={beside ? "flex-row-reverse gap-3" : "gap-3"}>
      <View className={beside ? "flex-1" : ""}>
        <PrimaryButton label={words.speak} onPress={onSpeak} />
      </View>
      <PrimaryButton label={words.done} tone="ghost" onPress={onDone} />
    </View>
  );
}

type StepButtonProps = { label: string; icon: SymbolViewProps["name"]; disabled: boolean; onPress: () => void };

// Back to the words before, or on to the next moment: a 44-point target, dimmed where there is none.
function StepButton({ label, icon, disabled, onPress }: StepButtonProps) {
  const colors = useColors();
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
        <Icon name={icon} size={24} color={colors.plum} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  column: { paddingTop: 20, paddingBottom: 36 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.35 },
});
