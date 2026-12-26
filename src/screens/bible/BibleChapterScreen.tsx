import { useRef, useState } from "react";
import { Pressable, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { SelectionBar } from "@/components/bible/SelectionBar";
import { TranslationSheet } from "@/components/bible/TranslationSheet";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { bibleTranslationToRead } from "@/data/bibleRepository";
import { getKnownBibleTranslation, updateProfile } from "@/data/journalRepository";
import { useBibleChapter } from "@/hooks/useBibleChapter";
import { useBibleMinute } from "@/hooks/useBibleMinute";
import { useChapterMarks } from "@/hooks/useChapterMarks";
import { useVerseSelection } from "@/hooks/useVerseSelection";
import type { RootStackParamList, RootStackScreenProps } from "@/navigation/types";
import { track } from "@/services/analytics";
import { useBibleStore } from "@/store/bibleStore";
import type { BibleTranslation } from "@/types";
import { bibleBook, isChapterPlace, type ChapterPlace } from "@/utils/bible";

import { BiblePicker, type PickerStep } from "./BiblePicker";
import { BibleReader } from "./BibleReader";

const { bible: words } = copy;
const icons = {
  down: { android: "keyboard_arrow_down", ios: "chevron.down" },
  back: { android: "chevron_left", ios: "chevron.left" },
} as const;
// The air under the last control: this screen has no tab bar, so the content clears the bottom inset alone.
const BOTTOM_AIR = 36;

// A chapter the params name: the picker's and the reader's choices are kept there, so the params say what is open.
function placeIn(params: RootStackParamList["BibleChapter"]): ChapterPlace | null {
  if (params === undefined) return null;
  const { bookId, chapter } = params;
  return bookId !== undefined && chapter !== undefined && isChapterPlace(bookId, chapter) ? { bookId, chapter } : null;
}

// The step the screen opens at when its params name a book and no chapter (the search's books, prompt 53): the book's chapters. A book
// of one chapter opens at once, so it has no step.
function bookAlone(params: RootStackParamList["BibleChapter"]): string | null {
  const bookId = params?.reference === undefined && params?.chapter === undefined ? params?.bookId : undefined;
  return bookId === undefined ? null : (bibleBook(bookId)?.id ?? null);
}

// The Bible, chapter by chapter (prompt 43; a screen pushed on the root stack since prompt 45, with a back chevron and no tab
// bar). It opens the chapter a reflection sent ("Read the whole chapter", by its reference, with the passage marked), otherwise
// the chapter in its params, otherwise the last chapter read, otherwise the books. The header's book and chapter open the picker;
// a tap on a verse selects it, and the bar at the foot acts on the selection (prompt 52: highlight, save, ask Scholar, write,
// share, copy). Every word of scripture comes from the server (read-bible) or from the chapters kept on the phone, which the
// server sent. No event says what anyone reads. One chevron: in the picker's chapters it goes back to the books, in the books
// with a chapter open it goes back to the chapter, and otherwise it closes the screen, as it does at the chapters of a book the
// search opened (prompt 53). Since prompt 43b a chip at the header's right end, shown while the server offers a choice, names the
// translation and opens the sheet that chooses another: the open chapter is read again in it. A minute with the words on the screen makes
// a day with the Bible (prompt 59): the date alone, never which chapter.
export function BibleChapterScreen({ navigation, route }: RootStackScreenProps<"BibleChapter">) {
  const params = route.params;
  const last = useBibleStore((state) => state.last);
  const offered = useBibleStore((state) => state.offered);
  const reference = params?.reference ?? null;
  const onlyBook = bookAlone(params);
  const place =
    reference !== null
      ? null
      : onlyBook === null
        ? (placeIn(params) ?? last)
        : bibleBook(onlyBook)?.chapters === 1
          ? { bookId: onlyBook, chapter: 1 }
          : null;
  // The translation asked for: the person's setting when the screen opens, then the one chosen in the sheet.
  const [chosen, setChosen] = useState<BibleTranslation>(getKnownBibleTranslation);
  const [choosing, setChoosing] = useState(false);
  const { state, retry } = useBibleChapter(place?.bookId ?? null, place?.chapter ?? null, reference, chosen);
  const [picker, setPicker] = useState<PickerStep | null>(
    onlyBook !== null && place === null ? { step: "chapters", bookId: onlyBook, alone: true } : null,
  );
  const scrollRef = useRef<ScrollViewInstance>(null);
  const insets = useSafeAreaInsets();

  const ready = state.phase === "ready" ? state.chapter : null;
  // The chapter that is open: the one shown, or the one asked for while it loads.
  const current: ChapterPlace | null = ready !== null ? { bookId: ready.bookId, chapter: ready.chapter } : place;
  // The books show the first time (nothing read yet), for a chapter the Bible does not have, and while the picker is open.
  const nothingOpen = state.phase === "idle" || state.phase === "notFound";
  const step: PickerStep | null = picker ?? (nothingOpen ? { step: "books" } : null);
  // The next chapter on its way is still reading: the minute goes on.
  useBibleMinute(step === null && (state.phase === "ready" || state.phase === "loading"));
  const marks = useChapterMarks(ready?.bookId ?? null, ready?.chapter ?? null);
  // Another chapter, another translation or the books end the selection.
  const selection = useVerseSelection(
    ready === null || step !== null ? "" : `${ready.translation}/${ready.bookId}/${ready.chapter}`,
    scrollRef,
  );
  const paddingBottom = insets.bottom + BOTTOM_AIR + selection.footRoom;
  const bookName = ready?.bookName ?? (current !== null ? bibleBook(current.bookId)?.name : undefined);
  const placeName = current !== null && bookName !== undefined ? words.place(bookName, current.chapter) : null;

  function open(target: ChapterPlace) {
    setPicker(null);
    navigation.setParams({ bookId: target.bookId, chapter: target.chapter, reference: undefined });
  }

  // A book of one chapter (Obadiah, Philemon, 2 and 3 John, Jude) opens at once.
  function chooseBook(bookId: string) {
    if (bibleBook(bookId)?.chapters === 1) open({ bookId, chapter: 1 });
    else setPicker({ step: "chapters", bookId });
  }

  // Back to the chapter that is open, when the person opened the picker from it.
  const backToChapter = step?.step === "books" && picker !== null && !nothingOpen && placeName !== null;
  const inBooks = step?.step === "chapters" && step.alone !== true;
  const backLabel = inBooks
    ? words.a11y.backToBooks
    : backToChapter
      ? words.a11y.backToReading(placeName ?? "")
      : copy.reading.a11y.back;

  function back() {
    if (inBooks) setPicker({ step: "books" });
    else if (backToChapter) setPicker(null);
    else navigation.goBack();
  }

  const title = step?.step === "chapters" ? (bibleBook(step.bookId)?.name ?? "") : step?.step === "books" ? words.pickerTitle : null;

  // The chip names the translation shown, or the one a chapter is opening in. Beside the place button only.
  const shownIn = ready?.translation ?? bibleTranslationToRead(chosen);
  const showChip = offered.length > 1 && title === null;

  // A new choice is kept on the phone at once and sent when it can be (offline, later), and the chapter is read again in it.
  function choose(next: BibleTranslation) {
    setChoosing(false);
    if (next === chosen) return;
    setChosen(next);
    void updateProfile({ bibleTranslation: next });
    track("bible_translation_changed", { translation: next });
  }

  let body;
  if (step !== null) {
    body = (
      <BiblePicker
        step={step}
        current={nothingOpen ? null : current}
        translation={bibleTranslationToRead(chosen, offered)}
        scrollRef={scrollRef}
        paddingBottom={paddingBottom}
        indicatorBottom={insets.bottom}
        onBook={chooseBook}
        onChapter={open}
      />
    );
  } else if (state.phase === "ready") {
    body = (
      <BibleReader
        // A new chapter, or the same one sent again with a passage to mark, starts at its top.
        key={`${state.chapter.bookId}/${state.chapter.chapter}/${reference ?? ""}`}
        chapter={state.chapter}
        marks={marks}
        selection={selection}
        scrollRef={scrollRef}
        paddingBottom={paddingBottom}
        indicatorBottom={Math.max(insets.bottom, selection.footRoom)}
        onMove={open}
      />
    );
  } else if (state.phase === "offline" || state.phase === "unavailable") {
    body = (
      <View className="screen__content flex-1 items-center justify-center gap-4 pb-24">
        <Text className="text-center text-body text-mauve">
          {state.phase === "offline" ? words.offline : words.unavailable}
        </Text>
        <PrimaryButton label={words.tryAgain} onPress={retry} />
      </View>
    );
  } else {
    body = <ChapterLoading />;
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View className="border-b border-petal bg-linen">
        <View className="screen__content h-16 flex-row items-center gap-1">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            onPress={back}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="-ml-3 size-11 items-center justify-center">
              <Icon name={icons.back} size={22} color={colors.ink} />
            </View>
          </Pressable>
          {title !== null ? (
            <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
              {title}
            </Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={placeName ?? copy.tabs.bible}
              accessibilityHint={words.a11y.pickerHint}
              onPress={() => setPicker({ step: "books" })}
              style={({ pressed }) => [styles.leading, pressed && styles.pressed]}
            >
              <View className="min-h-11 flex-row items-center gap-1">
                <Text numberOfLines={1} className="shrink text-section text-plum-deep">
                  {placeName ?? copy.tabs.bible}
                </Text>
                <Icon name={icons.down} size={18} color={colors.plum} />
              </View>
            </Pressable>
          )}
          {showChip ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={words.translations.chip.a11y(words.translations.names[shownIn])}
              accessibilityHint={words.translations.chip.hint}
              onPress={() => setChoosing(true)}
              style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
            >
              <View className="min-h-11 min-w-11 flex-row items-center justify-center gap-1 rounded-full border border-petal bg-card px-3">
                <Text className="text-label-md text-plum">{shownIn}</Text>
                <Icon name={icons.down} size={14} color={colors.plum} />
              </View>
            </Pressable>
          ) : null}
        </View>
      </View>
      {body}
      <SelectionBar selection={selection} />
      <TranslationSheet
        visible={choosing}
        offered={offered}
        chosen={chosen}
        onChoose={choose}
        onClose={() => setChoosing(false)}
      />
    </SafeAreaView>
  );
}

// A skeleton of lines while a chapter opens: its title, then the lines of a paragraph.
function ChapterLoading() {
  return (
    <View accessible accessibilityLabel={words.a11y.loading} className="screen__content gap-3 pt-6">
      <Skeleton height={30} width="45%" radius={8} />
      <Skeleton height={12} width="35%" radius={6} />
      {[100, 94, 98, 90, 96, 72, 100, 88, 93].map((width, index) => (
        <Skeleton key={index} height={18} width={`${width}%`} radius={6} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  leading: { flexShrink: 1 },
  // At the header's right end, whatever the place button's width.
  chip: { marginLeft: "auto" },
  pressed: { opacity: 0.6 },
});
