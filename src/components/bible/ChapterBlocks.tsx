import type { SymbolViewProps } from "expo-symbols";
import { useRef, type RefObject } from "react";
import { type LayoutChangeEvent, Pressable, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { colors, layout, markClasses } from "@/constants/theme";
import type { ChapterMarks } from "@/hooks/useChapterMarks";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import type { BibleBlock } from "@/types";
import type { VerseBlock } from "@/utils/bible";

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
};

// The blocks of a chapter of the Bible as the server read it (prompt 43; shared since prompt 45 by the chapter screen and a
// reading plan's day): a heading is in the eyebrow style and is a heading for a screen reader; a paragraph break is space; a
// verse is one text with its number, and a poetic verse keeps its lines as the API gives them. A verse is a button: a tap
// selects it (prompt 52). A highlighted verse has its color behind it, and a reflection's passage a soft background: where the
// two meet, the person's own color is drawn. A saved verse has a small bookmark in the margin beside its first line, and a
// selected one a line under its words, which shows on every color. Nothing is drawn around the blocks: the caller's view holds them,
// with its own title above.
export function ChapterBlocks({ blocks, highlight, marks, selected, onVerse, scrollRef }: ChapterBlocksProps) {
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
            <Text key={`h${index}`} accessibilityRole="header" className="eyebrow mb-2 mt-6">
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
        return (
          <Pressable
            key={`v${block.number}`}
            accessibilityRole="button"
            accessibilityLabel={words.a11y.verse(block.number, block.text, { marked: inPassage, color, saved })}
            accessibilityHint={words.a11y.verseHint}
            accessibilityState={{ selected: chosen }}
            onPress={(event) => onVerse(block.number, event.nativeEvent.pageY)}
            onLayout={block.number === firstOfPassage ? bringIntoView : undefined}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className={`${background === null ? "" : `-mx-2 rounded px-2 ${background}`} ${block.poetic ? "pl-3" : ""} py-0.5`}>
              <Text className="text-body-lg text-ink" style={chosen && styles.selected}>
                <Text
                  className={`font-dm-semibold text-[12px] ${color === null ? "text-rosewood" : "text-plum"}`}
                  style={styles.number}
                >
                  {`${block.number} `}
                </Text>
                {block.text}
              </Text>
            </View>
            {saved ? (
              <View pointerEvents="none" style={[styles.saved, { left: 1 - margin }]}>
                <Icon name={bookmark} size={10} color={colors.rosewood} />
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
  // A plain line, never a dotted one: React Native draws that itself on the iPhone, and through words with a line height.
  selected: { textDecorationColor: colors.plum, textDecorationLine: "underline" },
  // The number never has the line of its verse's words.
  number: { textDecorationLine: "none" },
  // At the outer edge of the page's margin, level with the verse's first line, beside a highlight's color.
  saved: { position: "absolute", top: 9 },
});
