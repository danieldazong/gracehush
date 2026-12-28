import { SHORT_PLANS_OFFERED } from "@/constants/app";
import { READING_PLANS, type ReadingPlanInfo, SHORT_PLANS } from "@/constants/readingPlans";
import { MOVABLE, VERSE_OF_DAY, type VersePlace } from "@/constants/verseOfDay";
import { bookIndex } from "@/utils/bible";
import { planAbout, planName } from "@/utils/planName";

// The Bible's search (prompt 53), its pure half: what a text asks of the index of the Bible kept on the phone (db/bibleText.ts),
// which words of a verse it found, and the reading plans it names. What is typed lives here and in the screen alone: it is never
// sent, kept or logged. A word is letters and numbers, as SQLite's own index reads one (unicode61); capitals, accents and
// apostrophes make no difference, and "æ" is "ae".

const APOSTROPHES = /['’‘`´]/g;
const WORD = /[\p{L}\p{N}]+/gu;
const plainLetters = (text: string): string => text.replace(APOSTROPHES, "").replace(/æ/g, "ae").replace(/Æ/g, "Ae");

// A word shorter than this, before the last one, is looked for whole: "is" would otherwise find every "island".
const WHOLE_UP_TO = 2;
// The second query (some of the words): words of three letters or more, these commonest left out, eight at most.
const SOME_FROM = 3;
const SOME_AT_MOST = 8;
const COMMONEST = new Set(
  (
    "the and for his her you not all are who but was that with have from they this will your them then him has had what when " +
    "into unto shall which their there thy thee thou"
  ).split(" "),
);

// A word looked for, and whether only the whole word counts (any other is found by its beginning).
export type SearchWord = { text: string; whole: boolean };

// What the index is asked. Every word is inside double quotes, so nothing typed is read as the index's own language.
export type VerseQuery = {
  // Every word: which verses, then the ones with the exact phrase and the ones with every word whole, which come first.
  all: { words: SearchWord[]; match: string; phrase: string; whole: string };
  // Asked only when no verse has every word; null when nothing is left to ask.
  some: { words: SearchWord[]; match: string; each: string[] } | null;
};

const quoted = (word: string): string => `"${word}"`;
const term = ({ text, whole }: SearchWord): string => (whole ? quoted(text) : `${quoted(text)}*`);

// Null when the text searches no verses: nothing typed, or one letter alone.
export function verseQuery(text: string): VerseQuery | null {
  const typed: string[] = plainLetters(text).match(WORD) ?? [];
  // The letter a next word begins with waits for its second one.
  if (typed.length > 1 && typed[typed.length - 1].length === 1) typed.pop();
  if (typed.length === 0 || (typed.length === 1 && typed[0].length === 1)) return null;
  const words = typed.map((word, index) => ({ text: word, whole: word.length <= WHOLE_UP_TO && index < typed.length - 1 }));
  const rarer = typed
    .filter((word) => word.length >= SOME_FROM && !COMMONEST.has(word.toLowerCase()))
    .slice(0, SOME_AT_MOST)
    .map((word) => ({ text: word, whole: false }));
  return {
    all: {
      words,
      match: words.map(term).join(" AND "),
      phrase: quoted(typed.join(" ")),
      whole: typed.map(quoted).join(" AND "),
    },
    some: typed.length > 1 && rarer.length > 0 ? { words: rarer, match: rarer.map(term).join(" OR "), each: rarer.map(term) } : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------- the words found

export type TextPiece = { text: string; found: boolean };

// A word as a verse prints it: its apostrophes and hyphens are inside it.
const PRINTED_WORD = /[\p{L}\p{N}]+(?:[’'‘-][\p{L}\p{N}]+)*/gu;
const bare = (word: string): string => plainLetters(word).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Whether a printed word is one of those looked for: whole, by one of its halves around a hyphen ("burnt-offering"), or with the
// hyphen gone ("Beth-lehem" for "bethlehem").
function isFound(printed: string, wanted: readonly SearchWord[]): boolean {
  const word = bare(printed);
  const forms = [word.replace(/-/g, ""), ...word.split("-")];
  return wanted.some(({ text, whole }) => forms.some((form) => (whole ? form === text : form.startsWith(text))));
}

// A verse in pieces, the words looked for apart, so the screen can print them in semibold. Put together they are the verse, letter
// for letter.
export function markedPieces(text: string, words: readonly SearchWord[]): TextPiece[] {
  const wanted = words.map(({ text: word, whole }) => ({ text: bare(word), whole }));
  const pieces: TextPiece[] = [];
  let at = 0;
  for (const match of text.matchAll(PRINTED_WORD)) {
    if (!isFound(match[0], wanted)) continue;
    if (match.index > at) pieces.push({ text: text.slice(at, match.index), found: false });
    pieces.push({ text: match[0], found: true });
    at = match.index + match[0].length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), found: false });
  return pieces;
}

// ---------------------------------------------------------------------------------------------------------------- the places

// A verse's place as one number, in the Bible's order: the book's order, the chapter and the verse.
export const BOOK_PLACES = 1_000_000;
export const CHAPTER_PLACES = 1_000;
export const versePlace = (bookId: string, chapter: number, verse: number): number =>
  (bookIndex(bookId) + 1) * BOOK_PLACES + chapter * CHAPTER_PLACES + verse;

// The verses of the verse of the day's calendar, which the lead approved: among verses that match alike, they come first.
const placesOf = ({ book, chapter, first, last }: VersePlace): number[] =>
  Array.from({ length: last - first + 1 }, (_, index) => versePlace(book, chapter, first + index));
export const KNOWN_PLACES: string = JSON.stringify([...VERSE_OF_DAY, ...MOVABLE].flatMap(placesOf));

// ---------------------------------------------------------------------------------------------------------------- the plans

const PLANS_AT_MOST = 3;
const wordsOf = (text: string): string[] => (bare(text).match(WORD) ?? []);
const holds = (words: readonly string[], wanted: readonly string[]): boolean =>
  wanted.every((word) => words.some((other) => other.startsWith(word)));

// The plans whose name has every word typed, by its beginning, then the short plans whose sentence does: three at most. A short plan is
// found only while they are offered.
export function findPlans(text: string): ReadingPlanInfo[] {
  const wanted = wordsOf(text);
  if (wanted.length === 0 || wanted.every((word) => word.length === 1)) return [];
  const short = SHORT_PLANS_OFFERED ? SHORT_PLANS : [];
  const named = [...short, ...READING_PLANS].filter((plan) => holds(wordsOf(planName(plan)), wanted));
  const told = short.filter((plan) => !named.includes(plan) && holds(wordsOf(planAbout(plan)), wanted));
  return [...named, ...told].slice(0, PLANS_AT_MOST);
}
