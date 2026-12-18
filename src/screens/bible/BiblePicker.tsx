import type { RefObject } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { SettingsGroup } from "@/components/profile/SettingsGroup";
import { BIBLE_BOOKS, type BibleTestament } from "@/constants/bibleBooks";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { bibleBook, type ChapterPlace } from "@/utils/bible";

const { bible: words } = copy;
const chevron = { android: "chevron_right", ios: "chevron.right" } as const;
const GROUPS: readonly { testament: BibleTestament; title: string }[] = [
  { testament: "old", title: words.oldTestament },
  { testament: "new", title: words.newTestament },
];

export type PickerStep = { step: "books" } | { step: "chapters"; bookId: string };

type BiblePickerProps = {
  step: PickerStep;
  // The chapter that is open, marked in the lists.
  current: ChapterPlace | null;
  scrollRef: RefObject<ScrollViewInstance | null>;
  paddingBottom: number;
  indicatorBottom: number;
  onBook: (bookId: string) => void;
  onChapter: (place: ChapterPlace) => void;
};

// The Bible tab's picker (prompt 43), drawn in the tab itself: the 66 books in their two groups, then the chosen book's chapter
// numbers. It works offline: the books list is on the phone (constants/bibleBooks.ts). Every target is at least 44 and the
// lists wrap, so it holds at 320 wide and at a large text size.
export function BiblePicker(props: BiblePickerProps) {
  const { step, scrollRef, paddingBottom, indicatorBottom } = props;
  return (
    <ScrollView
      ref={scrollRef}
      // The content runs under the floating tab bar; the indicator stops above it.
      scrollIndicatorInsets={{ bottom: indicatorBottom }}
      contentContainerStyle={{ paddingBottom }}
    >
      <View className="screen__content gap-6 pt-4">
        {step.step === "books" ? <Books {...props} /> : <Chapters {...props} bookId={step.bookId} />}
      </View>
    </ScrollView>
  );
}

function Books({ current, onBook }: BiblePickerProps) {
  return GROUPS.map(({ testament, title }) => (
    <SettingsGroup key={testament} title={title}>
      {BIBLE_BOOKS.filter((book) => book.testament === testament).map((book) => {
        const selected = current?.bookId === book.id;
        return (
          <Pressable
            key={book.id}
            accessibilityRole="button"
            accessibilityLabel={words.a11y.book(book.name, book.chapters)}
            accessibilityState={{ selected }}
            onPress={() => onBook(book.id)}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="min-h-12 flex-row items-center gap-3 px-4 py-2.5">
              <Text className={selected ? "flex-1 text-label-lg text-plum" : "flex-1 text-body text-ink"}>{book.name}</Text>
              <Icon name={chevron} size={16} color={colors.mauve} />
            </View>
          </Pressable>
        );
      })}
    </SettingsGroup>
  ));
}

function Chapters({ current, onChapter, bookId }: BiblePickerProps & { bookId: string }) {
  const book = bibleBook(bookId);
  if (book === null) return null;
  const numbers = Array.from({ length: book.chapters }, (_, index) => index + 1);
  return (
    <View className="flex-row flex-wrap gap-2">
      {numbers.map((chapter) => {
        const selected = current?.bookId === bookId && current.chapter === chapter;
        return (
          <Pressable
            key={chapter}
            accessibilityRole="button"
            accessibilityLabel={words.a11y.chapter(chapter)}
            accessibilityState={{ selected }}
            onPress={() => onChapter({ bookId, chapter })}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View
              className={
                selected
                  ? "size-12 items-center justify-center rounded-input bg-plum"
                  : "size-12 items-center justify-center rounded-input border border-petal bg-card"
              }
            >
              <Text className={selected ? "text-label-lg text-white" : "text-label-lg text-ink"}>{chapter}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
