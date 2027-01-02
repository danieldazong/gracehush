import type { SymbolViewProps } from "expo-symbols";
import { useRef, type RefObject } from "react";
import { type LayoutChangeEvent, Pressable, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { layout, lightColors, markClasses } from "@/constants/theme";
import type { ChapterMarks } from "@/hooks/useChapterMarks";
import { useReaderLook } from "@/hooks/useReaderLook";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import type { BibleBlock, BibleTranslation } from "@/types";
import type { VerseBlock } from "@/utils/bible";
import { verseParts, wordsOfJesusIn } from "@/utils/wordsOfJesus";

const { bible: words } = copy;
const bookmark = { android: "bookmark_added", ios: "bookmark.fill" } satisfies SymbolViewProps["name"];

// The space kept above a marked passage when it is scrolled into view, so its heading or the verse before shows a little.
const PASSAGE_TOP_SPACE = 24;

type ChapterBlocksProps = {
  blocks: readonly BibleBlock[];
  // The verses to mark (a reflection's passage), or null for none.
  highlight: { start: number; end: number } | null;
  // The person's own highlights and saved verses of the chapter (prompt 52), by verse.
  marks: ChapterMarks;
  // The verses selected now, or null.
  selected: { first: number; last: number } | null;
  // A tap on a verse, and how far down the screen it was.
  onVerse: (verse: number, pageY: number) => void;
  // With a ScrollView to scroll, the first marked verse is brought into view once. The blocks must then sit in the content's
  // first view, which starts at the top of the scroll content, so a verse's y is the scroll offset.
  scrollRef?: RefObject<ScrollViewInstance | null>;
  // Which chapter the blocks are of, and in which translation: where Jesus' words stand in it (utils/wordsOfJesus.ts).
  place?: { translation: BibleTranslation; bookId: string; chapter: number };
  // Told where each verse stands in the view that holds the blocks, and how tall it is, whenever that changes: for a page that
  // moves with the voice (hooks/useVoiceFollow.ts).
  onVerseLayout?: (verse: number, y: number, height: number) => void;
};

// The blocks of a chapter of the Bible as the server read it (prompt 43; shared since prompt 45 by the chapter screen and a
// reading plan's day): a heading is in the eyebrow style and is a heading for a screen reader; a paragraph break is space; a
// verse is one text with its number, and a poetic verse keeps its lines as the API gives them. A verse is a button: a tap
// selects it (prompt 52). A highlighted verse has its color behind it, and a reflection's passage a soft background: where the
// two meet, the person's own color is drawn. A saved verse has a small bookmark in the margin beside its first line, and a
// selected one a line under its words, which shows on every color. Nothing is drawn around the blocks: the caller's view holds them,
// with its own title above. Since 2026-12-28 the page has the person's own look (hooks/useReaderLook.ts): light or dark, the size of
// the words and the room between their lines, and, where they chose it, Jesus' words in red. A verse on a highlight or in a
// reflection's passage stands on a pale colour in both themes, so there the words are ink and the red is the light page's.
export function ChapterBlocks({ blocks, highlight, marks, selected, onVerse, scrollRef, place, onVerseLayout }: ChapterBlocksProps) {
  const look = useReaderLook();
  const ofJesus = look.wordsOfJesus && place !== undefined ? wordsOfJesusIn(place.translation, place.bookId, place.chapter) : null;
  const reduceMotion = useReduceMotion();
  const { width } = useWindowDimensions();
  const margin = width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding;
  const scrolled = useRef(false);

  const isPassage = (verse: VerseBlock) => highlight !== null && verse.number >= highlight.start && verse.number <= highlight.end;
  const firstOfPassage = scrollRef === undefined
    ? undefined
    : blocks.find((block): block is VerseBlock => block.type === "verse" && isPassage(block))?.number;

  function bringIntoView(event: LayoutChangeEvent) {
    if (scrolled.current) return;
    scrolled.current = true;
    const y = Math.max(0, event.nativeEvent.layout.y - PASSAGE_TOP_SPACE);
    scrollRef?.current?.scrollTo({ y, animated: !reduceMotion });
  }

  return (
    <>
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return (
            <Text key={`h${index}`} accessibilityRole="header" className={`${look.eyebrow} mb-2 mt-6`}>
              {block.text}
            </Text>
          );
        }
        if (block.type === "paragraph") return <View key={`p${index}`} className="h-3" />;
        const inPassage = isPassage(block);
        const mark = marks.get(block.number);
        const color = mark?.color ?? null;
        const saved = (mark?.savedAt ?? null) !== null;
        const chosen = selected !== null && block.number >= selected.first && block.number <= selected.last;
        const background = color !== null ? markClasses[color] : inPassage ? "bg-blush" : null;
        // On a pale colour the verse reads as on the light page, whatever the theme: the pane is an island that keeps the light
        // theme's colours (`keep-light`), and what is coloured by hand here takes them from the light list.
        const onColor = background !== null;
        const parts = ofJesus === null ? null : verseParts(block.text, ofJesus[block.number]);
        const red = onColor ? lightColors.wordsOfJesus : look.ofJesus;
        return (
          <Pressable
            key={`v${block.number}`}
            accessibilityRole="button"
            accessibilityLabel={words.a11y.verse(block.number, block.text, { marked: inPassage, color, saved })}
            accessibilityHint={words.a11y.verseHint}
            accessibilityState={{ selected: chosen }}
            onPress={(event) => onVerse(block.number, event.nativeEvent.pageY)}
            onLayout={
              onVerseLayout === undefined && block.number !== firstOfPassage
                ? undefined
                : (event) => {
                    onVerseLayout?.(block.number, event.nativeEvent.layout.y, event.nativeEvent.layout.height);
                    if (block.number === firstOfPassage) bringIntoView(event);
                  }
            }
            style={({ pressed }) => pressed && styles.pressed}
          >
            {/* A verse that gains or loses its colour is a new view (the key): an island carries colours of its own, and the styling
                library starts such a view again when they come or go. */}
            <View
              key={background === null ? "plain" : "pane"}
              className={`${background === null ? "" : `keep-light -mx-2 rounded px-2 ${background}`} ${block.poetic ? "pl-3" : ""} py-0.5`}
            >
              {/* A plain line under a selected verse, never a dotted one: React Native draws that itself on the iPhone, and through
                  words with a line height. */}
              <Text
                className={`font-dm ${onColor ? "text-ink" : look.verse}`}
                style={[look.text, chosen && { textDecorationColor: onColor ? lightColors.plum : look.selected, textDecorationLine: "underline" }]}
              >
                <Text
                  className={`font-dm-semibold ${color !== null ? "text-plum" : inPassage ? "text-rosewood" : look.number}`}
                  style={[styles.number, { fontSize: look.numberSize }]}
                >
                  {`${block.number} `}
                </Text>
                {parts === null || !parts.some((part) => part.ofJesus)
                  ? block.text
                  : parts.map((part, at) =>
                      part.ofJesus ? (
                        <Text key={at} style={{ color: red }}>
                          {part.text}
                        </Text>
                      ) : (
                        part.text
                      ),
                    )}
              </Text>
            </View>
            {saved ? (
              <View pointerEvents="none" style={[styles.saved, { left: 1 - margin }]}>
                <Icon name={bookmark} size={10} color={look.saved} />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  // The number never has the line of its verse's words.
  number: { textDecorationLine: "none" },
  // At the outer edge of the page's margin, level with the verse's first line, beside a highlight's color.
  saved: { position: "absolute", top: 9 },
});
