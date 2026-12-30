import { useIsFocused, useScrollToTop } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Pressable, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ReaderSettingsButton } from "@/components/bible/ReaderSettings";
import { SelectionBar } from "@/components/bible/SelectionBar";
import { TranslationChip } from "@/components/bible/TranslationChip";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { FLOATING_PLAYER_ROOM, FloatingPlayer } from "@/components/reading/FloatingPlayer";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { bibleTranslationToRead } from "@/data/bibleRepository";
import { useBibleChapter } from "@/hooks/useBibleChapter";
import { useBibleMinute } from "@/hooks/useBibleMinute";
import { useChapterListen } from "@/hooks/useChapterListen";
import { useChapterMarks } from "@/hooks/useChapterMarks";
import { useKeptPlace } from "@/hooks/useKeptPlace";
import { useKnownTranslation } from "@/hooks/useKnownTranslation";
import { type ReadingOnPage, useListenCarry } from "@/hooks/useListenCarry";
import { useReaderLook } from "@/hooks/useReaderLook";
import { useVerseSelection } from "@/hooks/useVerseSelection";
import { useVoiceFollow } from "@/hooks/useVoiceFollow";
import type { RootStackParamList } from "@/navigation/types";
import { useBibleStore } from "@/store/bibleStore";
import { bibleBook, isChapterPlace, type ChapterPlace } from "@/utils/bible";

import { BiblePicker, type PickerStep } from "./BiblePicker";
import { BibleReader } from "./BibleReader";

const { bible: words } = copy;
const icons = {
  down: { android: "keyboard_arrow_down", ios: "chevron.down" },
  back: { android: "chevron_left", ios: "chevron.left" },
} as const;
// The air under the last control.
const BOTTOM_AIR = 36;

export type ChapterParams = RootStackParamList["BibleChapter"];

// A chapter the params name: the picker's and the reader's choices are kept there, so the params say what is open.
function placeIn({ bookId, chapter }: ChapterParams): ChapterPlace | null {
  return bookId !== undefined && chapter !== undefined && isChapterPlace(bookId, chapter) ? { bookId, chapter } : null;
}

// The step the screen opens at when its params name a book and no chapter (the search's books, prompt 53): the book's chapters. A book
// of one chapter opens at once, so it has no step.
function bookAlone({ bookId: book, chapter, reference }: ChapterParams): string | null {
  const bookId = reference === undefined && chapter === undefined ? book : undefined;
  return bookId === undefined ? null : (bibleBook(bookId)?.id ?? null);
}

type ChapterViewProps = {
  // What is open.
  params: ChapterParams;
  // Another chapter: the next, the one before, or one of the picker's.
  onOpen: (place: ChapterPlace) => void;
  // The way out of the chapter, or null on the tab, which has none.
  onClose: (() => void) | null;
  // What the page ends above: the home indicator, or the tab bar.
  bottom: number;
  // Buttons at the header's right end, beside the translation (the tab's search and highlights).
  actions?: ReactNode;
  // Whether verses are selected, whose actions then stand at the foot of the screen.
  onSelecting?: (selecting: boolean) => void;
  // Whether the page is black now (the reader's dark theme, while a chapter is open), for what floats over the screen.
  onDark?: (dark: boolean) => void;
};

// The Bible, chapter by chapter (prompt 43): the Bible tab, and since prompt 45 the screen pushed over the tabs too (BibleChapter, with a
// way back). It opens the chapter it is given, or the one of a stored reference ("Read the whole chapter"), with the passage marked,
// otherwise the books. The header's book and chapter open the picker; a tap on a verse selects it, and the bar at the foot acts on the
// selection (prompt 52: highlight, save, ask Scholar, write, share, copy). Every word of scripture comes from the server (read-bible)
// or from the chapters kept on the phone, which the server sent. No event says what anyone reads. One chevron: in the picker's
// chapters it goes back to the books, in the books with a chapter open it goes back to the chapter, and otherwise it closes the
// screen, as it does at the chapters of a book the search opened (prompt 53); the tab, which cannot be closed, shows it in the picker
// alone. Since prompt 43b a chip in the header, shown while the server offers a choice, names the translation and opens the sheet that
// chooses another: the open chapter is read again in it. A minute with the words on the screen makes a day with the Bible (prompt 59):
// the date alone, never which chapter. Since 2026-12-28 the chapter can be heard: a play button floats at its foot (FloatingPlayer), and
// while the voice reads it the page and the voice stay together (useChapterListen). The same day a gear came before the translation's
// chip: the reader's settings (ReaderSettings), which the page follows (useReaderLook): in the dark theme the page is black and its
// words white, from the header down, while the books to choose from stay light. Since 2026-12-29 another translation takes nothing from
// the person: the old words stay until the new ones come, the page is as far down them as it was (useKeptPlace), and a voice that
// reads the chapter goes on in the new translation from the verse it was at (useListenCarry). The same day the page began to move
// with the voice that reads it (useVoiceFollow).
export function ChapterView({ params, onOpen, onClose, bottom, actions, onSelecting, onDark }: ChapterViewProps) {
  const offered = useBibleStore((state) => state.offered);
  const reference = params.reference ?? null;
  const onlyBook = bookAlone(params);
  const place =
    reference !== null
      ? null
      : onlyBook === null
        ? placeIn(params)
        : bibleBook(onlyBook)?.chapters === 1
          ? { bookId: onlyBook, chapter: 1 }
          : null;
  // The translation asked for: the person's setting, then the one chosen in the sheet.
  const [chosen, setChosen] = useKnownTranslation();
  const { state, retry } = useBibleChapter(place?.bookId ?? null, place?.chapter ?? null, reference, chosen);
  const [picker, setPicker] = useState<PickerStep | null>(
    onlyBook !== null && place === null ? { step: "chapters", bookId: onlyBook, alone: true } : null,
  );
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);

  const ready = state.phase === "ready" ? state.chapter : null;
  // The chapter that is open: the one shown, or the one asked for while it loads.
  const current: ChapterPlace | null = ready !== null ? { bookId: ready.bookId, chapter: ready.chapter } : place;
  // The books show with nothing to open, for a chapter the Bible does not have, and while the picker is open.
  const nothingOpen = state.phase === "idle" || state.phase === "notFound";
  const step: PickerStep | null = picker ?? (nothingOpen ? { step: "books" } : null);
  // The person's look for the page; the books are no page of the Bible, and light.
  const look = useReaderLook(step === null);
  const focused = useIsFocused();
  useEffect(() => onDark?.(look.dark), [onDark, look.dark]);
  // The next chapter on its way is still reading: the minute goes on.
  useBibleMinute(step === null && (state.phase === "ready" || state.phase === "loading"));
  const marks = useChapterMarks(ready?.bookId ?? null, ready?.chapter ?? null);
  // Another chapter, another translation or the books end the selection.
  const selection = useVerseSelection(
    ready === null || step !== null ? "" : `${ready.translation}/${ready.bookId}/${ready.chapter}`,
    scrollRef,
  );
  const paddingBottom = bottom + BOTTOM_AIR + selection.footRoom;
  // A chapter ends above whatever stands at its foot: the selection's bar, or the floating player.
  const chapterPaddingBottom = bottom + BOTTOM_AIR + Math.max(selection.footRoom, FLOATING_PLAYER_ROOM);
  const selecting = selection.passage !== null;
  useEffect(() => onSelecting?.(selecting), [onSelecting, selecting]);
  const bookName = ready?.bookName ?? (current !== null ? bibleBook(current.bookId)?.name : undefined);
  const placeName = current !== null && bookName !== undefined ? words.place(bookName, current.chapter) : null;
  // The chip names the translation shown, or the one a chapter is opening in.
  const shownIn = ready?.translation ?? bibleTranslationToRead(chosen);
  // The chapter read aloud (2026-12-28): the page follows the voice to the next chapter, and the voice a turned page.
  const listening = useChapterListen(current, bookName ?? null, shownIn, onOpen);
  // The chapter as the voice's one reading of this page.
  const pageReadings: ReadingOnPage[] =
    current === null
      ? []
      : [
          {
            position: current.chapter,
            place: { book: current.bookId, chapter: current.chapter, verses: null },
            words: ready === null ? null : { translation: ready.translation, blocks: ready.blocks },
            failed: state.phase === "offline" || state.phase === "unavailable",
          },
        ];
  // Another translation (2026-12-29): the voice goes on in it from the verse it was at, and the page stays as far down its words.
  useListenCarry(listening.mine, pageReadings, chosen, listening.listenIn);
  const shownPage = ready === null ? null : `${ready.bookId}/${ready.chapter}`;
  const keptPlace = useKeptPlace(scrollRef, shownPage, chosen, ready !== null && ready.translation === bibleTranslationToRead(chosen));
  // The page moves with the voice (2026-12-29, the lead), while it is the page in front and nothing is selected on it.
  const follow = useVoiceFollow(scrollRef, shownPage, listening.mine && focused && !selecting, pageReadings);

  function open(target: ChapterPlace) {
    setPicker(null);
    onOpen({ bookId: target.bookId, chapter: target.chapter });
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
    else onClose?.();
  }

  const title = step?.step === "chapters" ? (bibleBook(step.bookId)?.name ?? "") : step?.step === "books" ? words.pickerTitle : null;

  let body;
  if (step !== null) {
    body = (
      <BiblePicker
        step={step}
        current={nothingOpen ? null : current}
        translation={bibleTranslationToRead(chosen, offered)}
        scrollRef={scrollRef}
        paddingBottom={paddingBottom}
        indicatorBottom={bottom}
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
        keptPlace={keptPlace}
        follow={follow}
        paddingBottom={chapterPaddingBottom}
        indicatorBottom={Math.max(bottom, selection.footRoom)}
        onMove={open}
      />
    );
  } else if (state.phase === "offline" || state.phase === "unavailable") {
    body = (
      <View className="screen__content flex-1 items-center justify-center gap-4 pb-24">
        <Text className={`text-center text-body ${look.words}`}>
          {state.phase === "offline" ? words.offline : words.unavailable}
        </Text>
        <PrimaryButton label={words.tryAgain} dark={look.dark} onPress={retry} />
      </View>
    );
  } else {
    body = <ChapterLoading dim={look.loading} />;
  }

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: look.screen }]}>
      {/* On the black page the clock and the battery are white, while this screen is the one in front. */}
      {look.dark && focused ? <StatusBar style="light" /> : null}
      <View className={look.bar}>
        <View className="screen__content h-16 flex-row items-center gap-1">
          {onClose !== null || inBooks || backToChapter ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={backLabel}
              onPress={back}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="-ml-3 size-11 items-center justify-center">
                <Icon name={icons.back} size={22} color={look.icon} />
              </View>
            </Pressable>
          ) : null}
          {title !== null ? (
            <Text accessibilityRole="header" numberOfLines={1} className={`shrink text-section ${look.title}`}>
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
                <Text numberOfLines={1} className={`shrink text-section ${look.title}`}>
                  {bookName ?? copy.tabs.bible}
                </Text>
                {/* By itself: on a narrow screen, or in large text, a long name gives way and the chapter still shows. */}
                {placeName !== null ? <Text className={`text-section ${look.title}`}>{current?.chapter}</Text> : null}
                <Icon name={icons.down} size={18} color={look.accent} />
              </View>
            </Pressable>
          )}
          {title === null ? (
            // At the header's right end, whatever the place button's width.
            <View className="ml-auto flex-row items-center">
              <TranslationChip shown={shownIn} chosen={chosen} onChosen={setChosen} />
              {actions}
              <ReaderSettingsButton translation={shownIn} />
            </View>
          ) : null}
        </View>
      </View>
      {body}
      {/* While the voice is on its way to another chapter the player stays, so its arrow can be pressed again. */}
      {step === null && !selecting && (state.phase === "ready" || (state.phase === "loading" && listening.mine)) ? (
        <FloatingPlayer
          mine={listening.mine}
          onStart={listening.start}
          startLabel={words.listen}
          bottom={bottom}
          chapters={{ before: listening.before, after: listening.after }}
        />
      ) : null}
      <SelectionBar selection={selection} />
    </SafeAreaView>
  );
}

// A skeleton of lines while a chapter opens: its title, then the lines of a paragraph.
function ChapterLoading({ dim }: { dim: string }) {
  return (
    <View accessible accessibilityLabel={words.a11y.loading} className={`screen__content gap-3 pt-6 ${dim}`}>
      <Skeleton height={30} width="45%" radius={8} />
      <Skeleton height={12} width="35%" radius={6} />
      {[100, 94, 98, 90, 96, 72, 100, 88, 93].map((width, index) => (
        <Skeleton key={index} height={18} width={`${width}%`} radius={6} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  leading: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
});
