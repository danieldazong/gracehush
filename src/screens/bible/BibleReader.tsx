import type { RefObject } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";

import { ChapterBlocks } from "@/components/bible/ChapterBlocks";
import { copy } from "@/constants/copy";
import type { BibleChapter } from "@/data/bibleRepository";
import type { ChapterMarks } from "@/hooks/useChapterMarks";
import type { KeptPlace } from "@/hooks/useKeptPlace";
import { useReaderLook } from "@/hooks/useReaderLook";
import type { VerseSelection } from "@/hooks/useVerseSelection";
import type { VoiceFollow } from "@/hooks/useVoiceFollow";
import { bibleBook, nextChapter, previousChapter, type ChapterPlace } from "@/utils/bible";

const { bible: words } = copy;

type BibleReaderProps = {
  chapter: BibleChapter;
  marks: ChapterMarks;
  selection: VerseSelection;
  scrollRef: RefObject<ScrollViewInstance | null>;
  // What keeps the page where it was while its words come in another translation (hooks/useKeptPlace.ts).
  keptPlace: KeptPlace;
  // What moves the page with the voice that reads it (hooks/useVoiceFollow.ts).
  follow: VoiceFollow;
  paddingBottom: number;
  indicatorBottom: number;
  onMove: (place: ChapterPlace) => void;
};

// One chapter of the Bible as the server read it (prompt 43): the title and the translation it is in (prompt 43b: the name of
// the one the server served), then the blocks in order (components/bible/ChapterBlocks.tsx, shared since prompt 45 with a
// reading plan's day), with the person's own marks and selection (prompt 52). The passage a reflection sent is marked and scrolled
// into view once. At the end, the chapter before and after, across books. The screen keys this view by the chapter, so each
// chapter starts at its top, and the same chapter in another translation stays where it was. The blocks sit in the content's
// first view, which begins at the page's top: where a verse stands there is where it stands on the page.
export function BibleReader(props: BibleReaderProps) {
  const { chapter, marks, selection, scrollRef, keptPlace, follow, paddingBottom, indicatorBottom, onMove } = props;
  const here: ChapterPlace = { bookId: chapter.bookId, chapter: chapter.chapter };
  const previous = previousChapter(here);
  const next = nextChapter(here);
  const { bookId: book, chapter: number, blocks, translation } = chapter;
  const look = useReaderLook();

  return (
    <ScrollView
      ref={scrollRef}
      onScroll={(event) => {
        selection.onScroll(event);
        keptPlace.onScroll(event);
        follow.onScroll(event);
      }}
      onScrollBeginDrag={() => {
        keptPlace.onScrollBeginDrag();
        follow.onScrollBeginDrag();
      }}
      onScrollEndDrag={follow.onScrollEndDrag}
      onLayout={follow.onLayout}
      onContentSizeChange={(width, height) => {
        keptPlace.onContentSizeChange(width, height);
        follow.onContentSizeChange(width, height);
      }}
      scrollEventThrottle={16}
      // The content runs under what is below the screen; the indicator stops above it.
      scrollIndicatorInsets={{ bottom: indicatorBottom }}
      contentContainerStyle={{ paddingBottom }}
    >
      <View className="screen__content pt-5">
        <Text accessibilityRole="header" className={`text-headline ${look.title}`}>
          {words.place(chapter.bookName, chapter.chapter)}
        </Text>
        {/* The eyebrow's size and spacing in mauve: the rosewood eyebrow belongs to the headings below. */}
        <Text className={`mb-3 mt-1 font-dm-bold text-[11px] uppercase leading-[16px] tracking-[0.8px] ${look.label}`}>
          {words.translations.names[chapter.translation]}
        </Text>
        <ChapterBlocks
          blocks={blocks}
          highlight={chapter.highlight}
          marks={marks}
          selected={selection.rangeIn(book, number)}
          onVerse={(verse, pageY) => selection.tap({ book, chapter: number, blocks, translation }, verse, pageY)}
          scrollRef={scrollRef}
          place={{ translation, bookId: book, chapter: number }}
          onVerseLayout={follow.verses(number)}
        />
        <View className="mt-10 flex-row flex-wrap gap-3">
          {previous ? <MoveButton label={words.previous} place={previous} onPress={() => onMove(previous)} /> : null}
          {next ? <MoveButton label={words.next} place={next} onPress={() => onMove(next)} /> : null}
        </View>
      </View>
    </ScrollView>
  );
}

function MoveButton({ label, place, onPress }: { label: string; place: ChapterPlace; onPress: () => void }) {
  const name = words.place(bibleBook(place.bookId)?.name ?? place.bookId, place.chapter);
  const look = useReaderLook();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={words.a11y.move(label, name)}
      onPress={onPress}
      style={({ pressed }) => [styles.move, pressed && styles.pressed]}
    >
      <View className={`min-h-14 justify-center px-4 py-3 ${look.card}`}>
        <Text className={`text-label-md ${look.label}`}>{label}</Text>
        <Text className={`text-label-lg ${look.link}`}>{name}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Two side by side, each half the width; on a narrow screen at a large text size they wrap, one under the other.
  move: { flexGrow: 1, flexBasis: 140 },
  pressed: { opacity: 0.6 },
});
