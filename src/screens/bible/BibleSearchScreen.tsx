import { useFocusEffect } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { BibleRow } from "@/components/bible/BibleRow";
import { HelpLine } from "@/components/HelpLine";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { BIBLE_SEARCH_LIMIT } from "@/constants/app";
import type { BibleBookInfo } from "@/constants/bibleBooks";
import { copy } from "@/constants/copy";
import type { ReadingPlanInfo } from "@/constants/readingPlans";
import { colors } from "@/constants/theme";
import { bibleTranslationToRead } from "@/data/bibleRepository";
import { getKnownBibleTranslation } from "@/data/journalRepository";
import type { FoundVerse } from "@/db/bibleText";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useBibleSearch } from "@/hooks/useBibleSearch";
import { useOpenPlan, useReadingPlans } from "@/hooks/useReadingPlans";
import { useWholeBible, wholeBibleProgress } from "@/hooks/useWholeBible";
import type { RootStackScreenProps } from "@/navigation/types";
import { getWholeBible } from "@/services/wholeBible";
import { useBibleStore } from "@/store/bibleStore";
import type { WholeBible } from "@/store/wholeBibleStore";
import { bibleBook, passageReference, verseReference } from "@/utils/bible";
import { markedPieces, type SearchWord } from "@/utils/bibleSearch";
import { flowVerse } from "@/utils/format";
import { planLength, planName } from "@/utils/planName";

const words = copy.bible.search;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  search: { android: "search", ios: "magnifyingglass" },
  clear: { android: "cancel", ios: "xmark.circle.fill" },
  book: { android: "menu_book", ios: "book" },
  plan: { android: "calendar_today", ios: "calendar" },
} satisfies Record<string, SymbolViewProps["name"]>;
const BOTTOM_AIR = 36;

type Item =
  | { kind: "help" }
  | { kind: "heading"; title: string; translation?: string }
  | { kind: "note"; text: string }
  | { kind: "retry" }
  | { kind: "place"; reference: string; open: () => void }
  | { kind: "book"; book: BibleBookInfo }
  | { kind: "plan"; plan: ReadingPlanInfo }
  | { kind: "verse"; verse: FoundVerse; found: readonly SearchWord[] };

function keyOf(item: Item): string {
  switch (item.kind) {
    case "heading":
      return `heading ${item.title}`;
    case "note":
      return `note ${item.text}`;
    case "place":
      return `place ${item.reference}`;
    case "book":
      return item.book.id;
    case "plan":
      return item.plan.id;
    case "verse":
      return verseReference(item.verse.bookId, item.verse.chapter, item.verse.verse);
    default:
      return item.kind;
  }
}

// What the search says of a Bible that is not all on the phone yet; null once it is, and while the phone has not looked.
function bibleNote(state: WholeBible | null, online: boolean): string | null {
  if (state === null || state.phase === "kept") return null;
  if (!online) return words.offline;
  if (state.phase === "failed") return words.failed;
  return wholeBibleProgress(state.phase === "getting" ? state.stored : 0);
}

// The Bible's search (prompt 53), behind the pill at the top of the Bible home. A word, a reference or a name finds the passage, the
// books, the reading plans and the verses, in this order, in the translation the person reads. It all happens on the phone. The
// whole Bible has usually come there while the Bible tab was open (services/wholeBible.ts); while it is still coming, its progress
// stands over the verses of the books that are there. What is typed lives in this screen's state alone: never a param, an event, a
// log line or a request; a result's param is the place it opens. When it holds a plain statement about ending one's life or
// hurting oneself, the app's own quiet help line stands first and the results do not change (Decision 9); for that reason the
// screen is not among the ones analytics counts.
export function BibleSearchScreen({ navigation }: RootStackScreenProps<"BibleSearch">) {
  const insets = useSafeAreaInsets();
  const [typed, setTyped] = useState("");
  const text = typed.trim();
  // The translation being read: another may have been chosen in a chapter opened from here, and the server says which it offers.
  const [chosen, setChosen] = useState(getKnownBibleTranslation);
  useFocusEffect(useCallback(() => setChosen(getKnownBibleTranslation()), []));
  const translation = bibleTranslationToRead(chosen, useBibleStore((store) => store.offered));
  const translationName = copy.bible.translations.names[translation];

  const { state, online } = useWholeBible(translation, true);
  const { help, place, books, plans, verses, settled } = useBibleSearch(typed, translation, state);
  const openPlan = useOpenPlan(useReadingPlans().journeys);

  const items: Item[] = [];
  if (help) items.push({ kind: "help" });
  if (place !== null && "noChapter" in place) {
    const book = bibleBook(place.bookId);
    if (book !== null) items.push({ kind: "note", text: words.chapters(book.name, book.chapters) });
  } else if (place !== null) {
    const { bookId, chapter, first, last } = place;
    const whole = `${bookId === "PSA" ? "Psalm" : (bibleBook(bookId)?.name ?? "")} ${chapter}`;
    const reference = first === null ? whole : passageReference(bookId, chapter, first, last ?? first);
    items.push({
      kind: "place",
      reference,
      open: () => navigation.navigate("BibleChapter", first === null ? { bookId, chapter } : { reference }),
    });
  }
  if (books.length > 0) items.push({ kind: "heading", title: words.books }, ...books.map((book): Item => ({ kind: "book", book })));
  if (plans.length > 0) items.push({ kind: "heading", title: words.plans }, ...plans.map((plan): Item => ({ kind: "plan", plan })));

  const note = bibleNote(state, online);
  // Verses with only some of the words say nothing to someone who typed a reference.
  const count = verses === null || (place !== null && verses.how === "some") ? 0 : verses.verses.length;
  // Said of the words of the Bible, so a plan that was found does not hide it; a passage or a book is what was meant. Never under the
  // help line: it would say the person's own words back to them.
  const nothing =
    settled && note === null && !help && count === 0 && place === null && books.length === 0 ? words.none(text, translationName) : null;
  if (text === "") items.push({ kind: "note", text: words.hint });
  if (text !== "" && (note !== null || count > 0)) {
    const title = count > 0 && verses?.how === "some" ? words.some : words.verses;
    items.push({ kind: "heading", title, translation: translationName });
  }
  if (note !== null) items.push({ kind: "note", text: note });
  if (note === words.failed) items.push({ kind: "retry" });
  if (verses !== null && count > 0) {
    items.push(...verses.verses.map((verse): Item => ({ kind: "verse", verse, found: verses.words })));
    if (verses.more) items.push({ kind: "note", text: words.first(BIBLE_SEARCH_LIMIT) });
  }
  if (nothing !== null) items.push({ kind: "note", text: nothing });

  // Said once the list has settled, and nothing while the help line shows.
  useAnnounce(help || !settled ? null : count > 0 ? words.a11y.count(count) : nothing);

  function renderItem({ item }: { item: Item }) {
    switch (item.kind) {
      case "help":
        return (
          <View className="screen__content pb-4">
            <HelpLine kind="crisis" />
          </View>
        );
      case "heading":
        return <Heading title={item.title} translation={item.translation} />;
      case "note":
        return <Text className="screen__content pb-3 text-center text-body text-mauve">{item.text}</Text>;
      case "retry":
        return (
          <View className="screen__content items-center pb-3">
            <PrimaryButton label={words.retry} tone="ghost" onPress={() => void getWholeBible(translation)} />
          </View>
        );
      case "place":
        return (
          <View className="screen__content pb-3">
            <BibleRow icon={icons.book} label={words.goTo(item.reference)} onPress={item.open} />
          </View>
        );
      case "book":
        return (
          <View className="screen__content pb-3">
            <BibleRow
              icon={icons.book}
              label={item.book.name}
              onPress={() => navigation.navigate("BibleChapter", { bookId: item.book.id })}
            />
          </View>
        );
      case "plan":
        return (
          <View className="screen__content pb-3">
            <BibleRow
              icon={icons.plan}
              label={planName(item.plan)}
              line={item.plan.kind === "short" ? planLength(item.plan) : undefined}
              onPress={() => openPlan(item.plan.id)}
            />
          </View>
        );
      case "verse": {
        const { bookId, chapter, verse } = item.verse;
        const reference = verseReference(bookId, chapter, verse);
        return (
          <VerseRow
            reference={reference}
            text={item.verse.text}
            found={item.found}
            onOpen={() => navigation.navigate("BibleChapter", { reference })}
          />
        );
      }
    }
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
      <View className="screen__content pb-3 pt-1">
        <View className="min-h-[46px] flex-row items-center gap-2 rounded-full border border-petal bg-card pl-4 pr-1">
          <Icon name={icons.search} size={18} color={colors.mauve} />
          <TextInput
            accessibilityLabel={words.title}
            className="flex-1 text-body text-ink"
            style={styles.input}
            value={typed}
            onChangeText={setTyped}
            placeholder={words.placeholder}
            placeholderTextColor={colors.mauve}
            autoFocus
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="never"
            keyboardAppearance="light"
            underlineColorAndroid="transparent"
          />
          {typed.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.bible.a11y.clearSearch}
              onPress={() => setTyped("")}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="size-11 items-center justify-center">
                <Icon name={icons.clear} size={18} color={colors.mauve} />
              </View>
            </Pressable>
          ) : null}
        </View>
      </View>
      <FlatList
        data={items}
        keyExtractor={keyOf}
        renderItem={renderItem}
        // A result is chosen with one tap while the keyboard is up, and a drag puts the keyboard away.
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        scrollIndicatorInsets={{ bottom: insets.bottom }}
        contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR, paddingTop: 8 }}
      />
    </SafeAreaView>
  );
}

// A section's heading; the verses' also names the translation they are in.
function Heading({ title, translation }: { title: string; translation?: string }) {
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={translation === undefined ? title : `${title}, ${translation}`}
      className="screen__content pb-3 pt-3"
    >
      <Text className="eyebrow">{title}</Text>
      {translation !== undefined ? <Text className="mt-0.5 text-body-sm text-mauve">{translation}</Text> : null}
    </View>
  );
}

type VerseRowProps = { reference: string; text: string; found: readonly SearchWord[]; onOpen: () => void };

// A verse found: its reference and its words, the ones looked for in semibold. One button, said as the reference and the verse.
function VerseRow({ reference, text, found, onOpen }: VerseRowProps) {
  const verse = flowVerse(text);
  return (
    <View className="screen__content pb-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${reference}. ${verse}`}
        accessibilityHint={copy.bible.marks.a11y.openHint}
        onPress={onOpen}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="card gap-1 px-4 py-3.5">
          <Text className="text-scripture-ref">{reference}</Text>
          <Text className="text-body text-ink">
            {markedPieces(verse, found).map((piece, index) =>
              piece.found ? (
                <Text key={index} className="font-dm-semibold">
                  {piece.text}
                </Text>
              ) : (
                piece.text
              ),
            )}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  input: { minHeight: 44, paddingVertical: 10 },
  pressed: { opacity: 0.6 },
});
