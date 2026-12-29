import type { SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { READER_TEXT_SIZES } from "@/constants/app";
import { copy } from "@/constants/copy";
import { colors, shadows } from "@/constants/theme";
import { useReaderLook } from "@/hooks/useReaderLook";
import { haptics } from "@/services/haptics";
import { previewReadingMusic, stopReadingMusicPreview } from "@/services/readingPlayer";
import { type ReaderSpacing, type ReaderTheme, useReaderStore } from "@/store/readerStore";
import type { AmbientSound, BibleTranslation } from "@/types";
import { marksWordsOfJesus } from "@/utils/wordsOfJesus";

const words = copy.bible.settings;
const icons = {
  gear: { android: "settings", ios: "gearshape" },
  check: { android: "check", ios: "checkmark" },
  music: { android: "music_note", ios: "music.note" },
} satisfies Record<string, SymbolViewProps["name"]>;
const THEMES: readonly ReaderTheme[] = ["light", "dark"];
// Each spacing with the room its picture leaves between three lines.
const SPACINGS: readonly { value: ReaderSpacing; gap: number }[] = [
  { value: "compact", gap: 2 },
  { value: "normal", gap: 4 },
  { value: "relaxed", gap: 6 },
];
// The music under the voice, as it is offered: the one every reader starts with, the other two sounds, then none. Each with its picture.
const MUSIC: readonly { sound: AmbientSound; icon: SymbolViewProps["name"] }[] = [
  { sound: "gentle-piano", icon: { android: "piano", ios: "pianokeys" } },
  { sound: "soft-rain", icon: { android: "rainy", ios: "cloud.rain" } },
  { sound: "morning-birds", icon: { android: "raven", ios: "bird" } },
  { sound: "off", icon: { android: "volume_off", ios: "speaker.slash" } },
];

// The gear in the header of a chapter and of a reading plan's day (2026-12-28, the lead): it opens the reader's settings. It is the
// last control of the header since 2026-12-29 (the lead: the first from the right), after the translation's chip, the search and the
// highlights, with its picture at the page's own edge. `translation` is the one the page is in, or null while none is known.
export function ReaderSettingsButton({ translation }: { translation: BibleTranslation | null }) {
  const [open, setOpen] = useState(false);
  const look = useReaderLook();
  return (
    <>
      {/* Drawn 8 into the page's margin, so the gear itself stands at the edge the words below end at; the button keeps its size. */}
      <View className="-mr-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.title}
          // 40 wide beside its neighbours, so a narrow header keeps room for its title; the touch area is 44.
          hitSlop={{ left: 2, right: 2 }}
          onPress={() => setOpen(true)}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="h-11 w-10 items-center justify-center">
            <Icon name={icons.gear} size={22} color={look.accent} />
          </View>
        </Pressable>
      </View>
      <ReaderSettingsSheet visible={open} translation={translation} onClose={() => setOpen(false)} />
    </>
  );
}

type ReaderSettingsSheetProps = { visible: boolean; translation: BibleTranslation | null; onClose: () => void };

// The reader's settings (redrawn 2026-12-28, the owner: the first sheet was a form). The page stays in view behind the sheet
// with no veil over it, and follows each choice at once, so the page itself is the preview. Four groups, each a thing to look at
// more than to read: the theme as two small pages to choose between; the text in one card, its size as two letters with the
// steps between them and its spacing as three pictures of lines; Jesus' words as a switch beside red letters; and, since
// 2026-12-29 (the lead), the music under the voice when the Bible is read aloud, as four pictures: a reflection's three sounds, or
// none. Each choice is kept on the phone the moment it is made (store/readerStore.ts). Where the page's translation marks no words
// of Jesus (the ASV), a line under the switch says so; the switch stays, because it is for the other translations too.
function ReaderSettingsSheet({ visible, translation, onClose }: ReaderSettingsSheetProps) {
  const { theme, textSize, spacing, wordsOfJesus, music, setTheme, stepTextSize, setSpacing, setWordsOfJesus, setMusic } = useReaderStore();
  const sizeAt = READER_TEXT_SIZES.findIndex((size) => size === textSize);
  const unmarked = translation !== null && !marksWordsOfJesus(translation);
  // A sound is kept the moment it is chosen and handed to the player: under the voice it changes at once, and while nothing is read
  // aloud it is heard for a few seconds, so nobody chooses among sounds they cannot hear. Closing the settings ends that.
  const chooseMusic = (sound: AmbientSound) => {
    if (sound !== music) haptics.selection();
    setMusic(sound);
    previewReadingMusic(sound);
  };
  const close = () => {
    stopReadingMusicPreview();
    onClose();
  };

  return (
    <BottomSheet visible={visible} scrim={false} onClose={close}>
      <Text accessibilityRole="header" className="text-headline text-ink">
        {words.title}
      </Text>

      <View accessibilityRole="radiogroup" accessibilityLabel={words.theme} className="mt-5 flex-row gap-3">
        {THEMES.map((value) => (
          <ThemeCard key={value} theme={value} chosen={theme === value} onPress={() => setTheme(value)} />
        ))}
      </View>

      <View className="mt-3 rounded-card border border-petal bg-card" style={shadows.card}>
        <View className="flex-row items-center px-1.5 py-1.5">
          <SizeStep label={words.smaller} letter="small" value={textSize} disabled={sizeAt <= 0} onPress={() => stepTextSize(-1)} />
          {/* The sizes there are, with the one chosen: a picture of what the two letters say aloud. */}
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="flex-1 flex-row items-center justify-between px-3"
          >
            {READER_TEXT_SIZES.map((size, at) => (
              <View key={size} className="size-2.5 items-center justify-center">
                <View className={at === sizeAt ? "size-2.5 rounded-full bg-plum" : `size-1.5 rounded-full ${at < sizeAt ? "bg-plum" : "bg-petal"}`} />
              </View>
            ))}
          </View>
          <SizeStep
            label={words.larger}
            letter="large"
            value={textSize}
            disabled={sizeAt === READER_TEXT_SIZES.length - 1}
            onPress={() => stepTextSize(1)}
          />
        </View>
        <View className="mx-4 h-px bg-petal" />
        <View accessibilityRole="radiogroup" accessibilityLabel={words.spacing} className="flex-row gap-1 p-1.5">
          {SPACINGS.map(({ value, gap }) => (
            <SpacingChoice key={value} spacing={value} gap={gap} chosen={spacing === value} onPress={() => setSpacing(value)} />
          ))}
        </View>
      </View>

      <View className="mt-3 rounded-card border border-petal bg-card px-3" style={shadows.card}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: wordsOfJesus }}
          accessibilityLabel={words.wordsOfJesus}
          onPress={() => {
            haptics.selection();
            setWordsOfJesus(!wordsOfJesus);
          }}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="min-h-16 flex-row items-center gap-3 py-2">
            <View className="size-10 items-center justify-center rounded-input bg-blush">
              <Text className="font-fraunces-medium text-[17px] leading-[22px] text-words-of-jesus">{words.sample}</Text>
            </View>
            <Text className="flex-1 text-label-lg text-ink">{words.wordsOfJesus}</Text>
            <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Switch
                value={wordsOfJesus}
                trackColor={{ false: colors.petal, true: colors.plum }}
                thumbColor={colors.card}
                ios_backgroundColor={colors.petal}
              />
            </View>
          </View>
        </Pressable>
      </View>
      {unmarked ? (
        <Text className="mt-2 px-1 text-body-sm text-mauve">{words.noMarks(copy.bible.translations.names[translation])}</Text>
      ) : null}

      <View className="mt-3 rounded-card border border-petal bg-card" style={shadows.card}>
        <View className="min-h-16 flex-row items-center gap-3 px-3 py-2">
          <View className="size-10 items-center justify-center rounded-input bg-blush">
            <Icon name={icons.music} size={20} color={colors.plum} />
          </View>
          <View className="flex-1">
            <Text className="text-label-lg text-ink">{words.music}</Text>
            <Text className="text-body-sm text-mauve">{words.musicNote}</Text>
          </View>
        </View>
        <View className="mx-4 h-px bg-petal" />
        <View accessibilityRole="radiogroup" accessibilityLabel={words.music} className="flex-row gap-1 p-1.5">
          {MUSIC.map(({ sound, icon }) => (
            <MusicChoice key={sound} sound={sound} icon={icon} chosen={music === sound} onPress={() => chooseMusic(sound)} />
          ))}
        </View>
      </View>
    </BottomSheet>
  );
}

// A theme as the page it gives: its letters and two lines of words on its own colour, its name under them, and a plum rim and a
// check on the one chosen.
function ThemeCard({ theme, chosen, onPress }: { theme: ReaderTheme; chosen: boolean; onPress: () => void }) {
  const dark = theme === "dark";
  const line = dark ? "bg-white/25" : "bg-ink/15";
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={words.themes[theme]}
      onPress={() => {
        if (!chosen) haptics.selection();
        onPress();
      }}
      style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
    >
      <View className={`overflow-hidden rounded-card border-2 bg-card ${chosen ? "border-plum" : "border-petal"}`}>
        <View className={`h-20 justify-center gap-1.5 px-4 ${dark ? "bg-night" : "bg-linen"}`}>
          <Text className={`font-fraunces-medium text-[22px] leading-[26px] ${dark ? "text-white" : "text-plum-deep"}`}>{words.sample}</Text>
          <View className={`h-[3px] w-4/5 rounded-full ${line}`} />
          <View className={`h-[3px] w-3/5 rounded-full ${line}`} />
        </View>
        <View className="min-h-11 flex-row items-center justify-between gap-2 px-3">
          <Text className="shrink text-label-lg text-ink">{words.themes[theme]}</Text>
          <View className={`size-5 items-center justify-center rounded-full ${chosen ? "bg-plum" : "border border-petal"}`}>
            {chosen ? <Icon name={icons.check} size={12} color={colors.card} /> : null}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

type SizeStepProps = { label: string; letter: "small" | "large"; value: number; disabled: boolean; onPress: () => void };

// One end of the text's size: a small letter for smaller, a large one for larger, pale where the sizes end. It says the size it
// leaves the text at.
function SizeStep({ label, letter, value, disabled, onPress }: SizeStepProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: words.sizeValue(value) }}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed, disabled && styles.disabled]}
    >
      <View className="size-12 items-center justify-center rounded-full bg-blush">
        <Text
          className={letter === "small" ? "font-dm-semibold text-[14px] leading-[18px] text-plum" : "font-dm-semibold text-[22px] leading-[26px] text-plum"}
          maxFontSizeMultiplier={1.2}
        >
          {words.letter}
        </Text>
      </View>
    </Pressable>
  );
}

type SpacingChoiceProps = { spacing: ReaderSpacing; gap: number; chosen: boolean; onPress: () => void };

// A spacing as three lines with that much room between them, over its name; the one chosen stands on blush.
function SpacingChoice({ spacing, gap, chosen, onPress }: SpacingChoiceProps) {
  const bar = `h-0.5 w-5 rounded-full ${chosen ? "bg-plum" : "bg-mauve"}`;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={words.spacings[spacing]}
      onPress={() => {
        if (!chosen) haptics.selection();
        onPress();
      }}
      style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
    >
      <View className={`min-h-14 items-center justify-center gap-1.5 rounded-input px-1 py-2 ${chosen ? "bg-blush" : ""}`}>
        <View className="h-5 justify-center" style={{ gap }}>
          <View className={bar} />
          <View className={bar} />
          <View className={bar} />
        </View>
        <Text className={`text-center text-label-md ${chosen ? "text-plum" : "text-mauve"}`}>{words.spacings[spacing]}</Text>
      </View>
    </Pressable>
  );
}

type MusicChoiceProps = { sound: AmbientSound; icon: SymbolViewProps["name"]; chosen: boolean; onPress: () => void };

// A sound as its picture over one word; the one chosen stands on blush, in plum. A screen reader hears the sound's whole name.
function MusicChoice({ sound, icon, chosen, onPress }: MusicChoiceProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={words.musicChoice(copy.ambient.labels[sound])}
      onPress={onPress}
      style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
    >
      <View className={`min-h-14 items-center justify-center gap-1.5 rounded-input px-1 py-2 ${chosen ? "bg-blush" : ""}`}>
        <Icon name={icon} size={20} color={chosen ? colors.plum : colors.mauve} />
        <Text className={`text-center text-label-md ${chosen ? "text-plum" : "text-mauve"}`}>{words.sounds[sound]}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({ grow: { flex: 1 }, pressed: { opacity: 0.6 }, disabled: { opacity: 0.35 } });
