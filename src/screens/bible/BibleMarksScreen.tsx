import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { colors, markClasses } from "@/constants/theme";
import type { VersePlace } from "@/constants/verseOfDay";
import { highlightVerses, saveVerses } from "@/data/marksRepository";
import { useMarks } from "@/hooks/useChapterMarks";
import { type ChapterWords, useMarkedWords } from "@/hooks/useMarkedWords";
import type { RootStackScreenProps } from "@/navigation/types";
import type { MarkColor } from "@/types";
import { passageReference } from "@/utils/bible";
import { flowVerse } from "@/utils/format";
import { highlightedPassages, markedText, savedPassages } from "@/utils/marks";

const words = copy.bible.marks;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  more: { android: "more_horiz", ios: "ellipsis" },
  remove: { android: "bookmark_remove", ios: "bookmark.slash" },
  erase: { android: "format_color_reset", ios: "eraser" },
} satisfies Record<string, SymbolViewProps["name"]>;
const BOTTOM_AIR = 36;
// read-bible reads a reference of up to six verses: a longer passage opens by its first verse (prompt 53 lifts this).
const LONGEST_REFERENCE = 6;

type MarkView = "saved" | "highlights";
type Item = { kind: "color"; color: MarkColor } | { kind: "passage"; place: VersePlace };

const referenceOf = ({ book, chapter, first, last }: VersePlace): string => passageReference(book, chapter, first, last);
const keyOf = (item: Item): string => (item.kind === "color" ? item.color : referenceOf(item.place));

// "Highlights and saved verses" (prompt 52), behind the Bible home's row: everything the person marked, theirs alone. Saved lists the
// passages, the newest save first; Highlights has a heading for each color in use, its name in words, with its passages in the
// Bible's order. A row is the reference, which shows at once, and its words, which come from the chapter in the person's
// translation (useMarkedWords); it opens the chapter at the passage, and the "⋯" beside it takes the mark off. Nothing here is
// counted, and no event says the screen was opened.
export function BibleMarksScreen({ navigation }: RootStackScreenProps<"BibleMarks">) {
  const insets = useSafeAreaInsets();
  const marks = useMarks();
  const { want, wordsOf, offline } = useMarkedWords();
  const saved = savedPassages(marks ?? []);
  const highlighted = highlightedPassages(marks ?? []);
  const [view, setView] = useState<MarkView | null>(null);
  const [removing, setRemoving] = useState<VersePlace | null>(null);
  // The sheet keeps its passage while it slides away.
  const [sheetOpen, setSheetOpen] = useState(false);

  // It opens on Highlights when nothing is saved, and stays where the person is from then on.
  if (view === null && marks !== null) setView(saved.length === 0 && highlighted.length > 0 ? "highlights" : "saved");
  const shown = view ?? "saved";

  const items: Item[] =
    shown === "saved"
      ? saved.map((place) => ({ kind: "passage", place }))
      : highlighted.flatMap(({ color, passages }): Item[] => [
          { kind: "color", color },
          ...passages.map((place): Item => ({ kind: "passage", place })),
        ]);
  const headings = items.flatMap((item, index) => (item.kind === "color" ? [index] : []));
  const nothing = marks !== null && marks.length === 0 ? words.empty : shown === "saved" ? words.emptySaved : words.emptyHighlights;

  function open(place: VersePlace) {
    const last = place.last - place.first < LONGEST_REFERENCE ? place.last : place.first;
    navigation.navigate("BibleChapter", { reference: referenceOf({ ...place, last }) });
  }

  function remove() {
    setSheetOpen(false);
    if (removing === null) return;
    void (shown === "saved" ? saveVerses(removing, false) : highlightVerses(removing, null));
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View className="min-h-14 flex-row items-center gap-1 px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.reading.a11y.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={icons.back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" className="flex-1 text-section text-plum-deep">
          {words.title}
        </Text>
      </View>
      <View className="screen__content gap-3 pb-1 pt-2">
        <SegmentedControl
          items={[
            { value: "saved", label: words.views.saved },
            { value: "highlights", label: words.views.highlights },
          ]}
          value={shown}
          onChange={setView}
          accessibilityLabel={words.a11y.views}
        />
        {offline ? <Text className="text-body-sm text-mauve">{words.offline}</Text> : null}
      </View>
      {marks === null ? (
        <View accessible accessibilityLabel={copy.bible.a11y.loading} className="screen__content gap-3 pt-3">
          <Skeleton height={96} />
          <Skeleton height={96} />
        </View>
      ) : items.length === 0 ? (
        <Text className="screen__content pt-6 text-center text-body text-mauve">{nothing}</Text>
      ) : (
        <FlatList
          // Each view starts at its own top.
          key={shown}
          data={items}
          keyExtractor={keyOf}
          stickyHeaderIndices={headings}
          // The rows on the screen and one screen either side: only they ask for their words.
          windowSize={3}
          initialNumToRender={6}
          scrollIndicatorInsets={{ bottom: insets.bottom }}
          // A color's heading has its own space above it.
          contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR, paddingTop: headings.length === 0 ? 12 : 0 }}
          renderItem={({ item }) =>
            item.kind === "color" ? (
              <ColorHeading color={item.color} />
            ) : (
              <MarkRow
                place={item.place}
                words={wordsOf(item.place.book, item.place.chapter)}
                want={want}
                onOpen={() => open(item.place)}
                onMore={() => {
                  setRemoving(item.place);
                  setSheetOpen(true);
                }}
              />
            )
          }
        />
      )}
      <BottomSheet visible={sheetOpen} onClose={() => setSheetOpen(false)}>
        {removing !== null ? (
          <View className="gap-4">
            <Text accessibilityRole="header" className="text-scripture-ref">
              {referenceOf(removing)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={shown === "saved" ? words.removeSaved : words.removeHighlight}
              onPress={remove}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="min-h-14 flex-row items-center gap-3 rounded-card border border-petal bg-card px-4 py-3">
                <View className="size-9 items-center justify-center rounded-full bg-plum">
                  <Icon name={shown === "saved" ? icons.remove : icons.erase} size={16} color={colors.card} />
                </View>
                <Text className="flex-1 text-label-lg text-plum-deep">
                  {shown === "saved" ? words.removeSaved : words.removeHighlight}
                </Text>
              </View>
            </Pressable>
          </View>
        ) : null}
      </BottomSheet>
    </SafeAreaView>
  );
}

// A color's heading, which sticks to the top while its passages scroll under it: its dot, and its name in words.
function ColorHeading({ color }: { color: MarkColor }) {
  return (
    <View className="screen__content flex-row items-center gap-2 bg-linen pb-3 pt-4">
      <View className={`size-4 rounded-full border border-mauve ${markClasses[color]}`} />
      <Text accessibilityRole="header" className="text-label-lg text-plum-deep">
        {words.colors[color]}
      </Text>
    </View>
  );
}

type MarkRowProps = {
  place: VersePlace;
  words: ChapterWords | null;
  want: (book: string, chapter: number) => () => void;
  onOpen: () => void;
  onMore: () => void;
};

function MarkRow({ place, words: chapter, want, onOpen, onMore }: MarkRowProps) {
  const reference = referenceOf(place);
  // A row is drawn only on or near the screen, so its chapter is wanted while it is drawn.
  useEffect(() => want(place.book, place.chapter), [want, place.book, place.chapter]);
  const text = chapter?.status === "ready" ? markedText(chapter.blocks, place) : null;
  const line =
    text !== null
      ? flowVerse(text)
      : chapter?.status === "ready"
        ? words.notIn(copy.bible.translations.names[chapter.translation])
        : null;
  return (
    <View className="screen__content pb-3">
      <View className="card flex-row items-start gap-1 py-2 pl-4 pr-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={line === null ? reference : `${reference}. ${line}`}
          accessibilityHint={words.a11y.openHint}
          onPress={onOpen}
          style={({ pressed }) => [styles.words, pressed && styles.pressed]}
        >
          <View className="gap-1 py-2">
            <Text className="text-scripture-ref">{reference}</Text>
            {line !== null ? (
              <Text numberOfLines={4} className={text !== null ? "text-body text-ink" : "text-body-sm text-mauve"}>
                {line}
              </Text>
            ) : chapter === null ? (
              <Skeleton height={16} width="80%" radius={6} />
            ) : null}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.a11y.more(reference)}
          onPress={onMore}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={icons.more} size={20} color={colors.plum} />
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  words: { flex: 1 },
  pressed: { opacity: 0.7 },
});
