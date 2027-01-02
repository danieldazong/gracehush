import type { SymbolViewProps } from "expo-symbols";
import { type RefObject, useState } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View } from "react-native";

import { Icon } from "@/components/Icon";
import { SettingsGroup } from "@/components/profile/SettingsGroup";
import type { BibleTestament } from "@/constants/bibleBooks";
import { copy } from "@/constants/copy";
import { useColors, useDark } from "@/hooks/useColors";
import { useWholeBible, wholeBibleProgress } from "@/hooks/useWholeBible";
import { getWholeBible } from "@/services/wholeBible";
import type { BibleTranslation } from "@/types";
import { bibleBook, type ChapterPlace, findBooks } from "@/utils/bible";

const { bible: words } = copy;
const icons = {
  chevron: { android: "chevron_right", ios: "chevron.right" },
  book: { android: "menu_book", ios: "book" },
  search: { android: "search", ios: "magnifyingglass" },
  clear: { android: "cancel", ios: "xmark.circle.fill" },
  get: { android: "download", ios: "arrow.down.circle" },
  kept: { android: "check_circle", ios: "checkmark.circle.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;
const GROUPS: readonly { testament: BibleTestament; title: string }[] = [
  { testament: "old", title: words.oldTestament },
  { testament: "new", title: words.newTestament },
];

// `alone`: the screen was opened at this book's chapters (the search's, prompt 53), so its chevron closes the screen.
export type PickerStep = { step: "books" } | { step: "chapters"; bookId: string; alone?: boolean };

type BiblePickerProps = {
  step: PickerStep;
  // The chapter that is open, marked in the lists.
  current: ChapterPlace | null;
  // The translation being read: the one "Keep the whole Bible on this phone" keeps.
  translation: BibleTranslation;
  scrollRef: RefObject<ScrollViewInstance | null>;
  paddingBottom: number;
  indicatorBottom: number;
  onBook: (bookId: string) => void;
  onChapter: (place: ChapterPlace) => void;
};

// The Bible's picker (prompt 43; the search and the continue row since 2026-12-18), drawn in the chapter screen: "Find a book",
// which filters the 66 names on the phone as the person types (nothing is sent and no event is made), "Continue at John 3" back
// to the chapter that is open, the books in their two groups, then the chosen book's chapter numbers. It works offline: the
// books list is on the phone (constants/bibleBooks.ts). Under the search one row keeps the whole Bible on the phone (prompt 53).
// Every target is at least 44 and the lists wrap, so it holds at 320 wide and at a large text size.
export function BiblePicker(props: BiblePickerProps) {
  const { step, scrollRef, paddingBottom, indicatorBottom } = props;
  return (
    <ScrollView
      ref={scrollRef}
      // The content runs under the floating tab bar; the indicator stops above it.
      scrollIndicatorInsets={{ bottom: indicatorBottom }}
      contentContainerStyle={{ paddingBottom }}
      // A book is chosen with one tap while the keyboard is up, and a drag puts the keyboard away.
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <View className="screen__content gap-6 pt-4">
        {step.step === "books" ? <Books {...props} /> : <Chapters {...props} bookId={step.bookId} />}
      </View>
    </ScrollView>
  );
}

function Books({ current, translation, onBook, onChapter }: BiblePickerProps) {
  const dark = useDark();
  const colors = useColors();
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  const found = findBooks(query);
  const open = current === null ? null : bibleBook(current.bookId);
  const continueLabel =
    current === null || open === null ? null : words.continueAt(words.place(open.name, current.chapter));
  return (
    <>
      <View className="min-h-[46px] flex-row items-center gap-2 rounded-full border border-petal bg-card pl-4 pr-1">
        <Icon name={icons.search} size={18} color={colors.mauve} />
        <TextInput
          accessibilityLabel={words.a11y.findBook}
          className="flex-1 text-body text-ink"
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          placeholder={words.findBook}
          placeholderTextColor={colors.mauve}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="never"
          keyboardAppearance={dark ? "dark" : "light"}
          underlineColorAndroid="transparent"
        />
        {query.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.a11y.clearSearch}
            onPress={() => setQuery("")}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="size-11 items-center justify-center">
              <Icon name={icons.clear} size={18} color={colors.mauve} />
            </View>
          </Pressable>
        ) : null}
      </View>
      {!searching ? <WholeBibleRow translation={translation} /> : null}
      {!searching && current !== null && continueLabel !== null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={continueLabel}
          onPress={() => onChapter(current)}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="card min-h-[60px] flex-row items-center gap-3 px-3 py-2.5">
            <View className="size-10 items-center justify-center rounded-full bg-blush">
              <Icon name={icons.book} size={20} color={colors.plum} />
            </View>
            <Text className="flex-1 text-label-lg text-ink">{continueLabel}</Text>
            <Icon name={icons.chevron} size={18} color={colors.mauve} />
          </View>
        </Pressable>
      ) : null}
      {GROUPS.map(({ testament, title }) => {
        const books = found.filter((book) => book.testament === testament);
        if (books.length === 0) return null;
        return (
          <SettingsGroup key={testament} title={title}>
            {books.map((book) => {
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
                    <Text className={selected ? "flex-1 text-label-lg text-plum" : "flex-1 text-body text-ink"}>
                      {book.name}
                    </Text>
                    <Icon name={icons.chevron} size={16} color={colors.mauve} />
                  </View>
                </Pressable>
              );
            })}
          </SettingsGroup>
        );
      })}
      {searching && found.length === 0 ? (
        <Text className="text-center text-body text-mauve">{words.noBooks(query.trim())}</Text>
      ) : null}
    </>
  );
}

// "Keep the whole Bible on this phone" (prompt 53): the row that asks for it, then how far it is, then that it is there. A Bible that
// stopped halfway goes on when the books open; one never begun waits for this tap or for the search.
function WholeBibleRow({ translation }: { translation: BibleTranslation }) {
  const colors = useColors();
  const { state } = useWholeBible(translation, false);
  if (state === null) return null;
  const { search } = copy.bible;
  if (state.phase === "kept" || state.phase === "getting") {
    const line = state.phase === "kept" ? search.kept : wholeBibleProgress(state.stored);
    return (
      <View accessible accessibilityLabel={line} className="min-h-11 flex-row items-center gap-2 px-2">
        <Icon name={state.phase === "kept" ? icons.kept : icons.get} size={18} color={colors.mauve} />
        <Text className="flex-1 text-body text-mauve">{line}</Text>
      </View>
    );
  }
  const failed = state.phase === "failed";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={failed ? `${search.failed} ${search.retry}` : search.keep}
      onPress={() => void getWholeBible(translation)}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="min-h-11 flex-row items-center gap-2 px-2">
        <Icon name={icons.get} size={18} color={colors.plum} />
        <View className="flex-1">
          {failed ? <Text className="text-body text-mauve">{search.failed}</Text> : null}
          <Text className="text-label-lg text-plum">{failed ? search.retry : search.keep}</Text>
        </View>
      </View>
    </Pressable>
  );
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
  input: { minHeight: 44, paddingVertical: 10 },
  pressed: { opacity: 0.6 },
});
