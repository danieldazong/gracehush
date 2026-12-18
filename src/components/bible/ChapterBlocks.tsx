import { useRef, type RefObject } from "react";
import { type LayoutChangeEvent, Pressable, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";

import { copy } from "@/constants/copy";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import type { BibleBlock } from "@/types";

const { bible: words } = copy;

// The space kept above a marked passage when it is scrolled into view, so its heading or the verse before shows a little.
const PASSAGE_TOP_SPACE = 24;

type Verse = Extract<BibleBlock, { type: "verse" }>;

type ChapterBlocksProps = {
  blocks: readonly BibleBlock[];
  // The verses to mark (a reflection's passage), or null for none.
  highlight: { start: number; end: number } | null;
  onVerse: (verse: number) => void;
  // With a ScrollView to scroll, the first marked verse is brought into view once. The blocks must then sit in the content's
  // first view, which starts at the top of the scroll content, so a verse's y is the scroll offset.
  scrollRef?: RefObject<ScrollViewInstance | null>;
};

// The blocks of a chapter of the Berean Standard Bible as the server read it (prompt 43; shared since prompt 45 by the chapter
// screen and a reading plan's day): a heading is in the eyebrow style and is a heading for a screen reader; a paragraph break is
// space; a verse is one text with its number, and a poetic verse keeps its lines as the API gives them. A verse is a button: it
// opens the verse sheet. A marked passage has a soft background. Nothing is drawn around the blocks: the caller's view holds
// them, with its own title above.
export function ChapterBlocks({ blocks, highlight, onVerse, scrollRef }: ChapterBlocksProps) {
  const reduceMotion = useReduceMotion();
  const scrolled = useRef(false);

  const isMarked = (verse: Verse) => highlight !== null && verse.number >= highlight.start && verse.number <= highlight.end;
  const firstMarked = scrollRef === undefined
    ? undefined
    : blocks.find((block): block is Verse => block.type === "verse" && isMarked(block))?.number;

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
        const marked = isMarked(block);
        return (
          <Pressable
            key={`v${block.number}`}
            accessibilityRole="button"
            accessibilityLabel={(marked ? words.a11y.markedVerse : words.a11y.verse)(block.number, block.text)}
            accessibilityHint={words.a11y.verseHint}
            onPress={() => onVerse(block.number)}
            onLayout={block.number === firstMarked ? bringIntoView : undefined}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className={`${marked ? "-mx-2 rounded bg-blush px-2" : ""} ${block.poetic ? "pl-3" : ""} py-0.5`}>
              <Text className="text-body-lg text-ink">
                <Text className="font-dm-semibold text-[12px] text-rosewood">{`${block.number} `}</Text>
                {block.text}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
