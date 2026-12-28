import { BIBLE_BOOKS, type BibleBookInfo } from "@/constants/bibleBooks";
import type { BibleBlock } from "@/types";

// The Bible tab's small helpers (prompt 43): the books list on the phone, the chapter before and after across books, a verse's
// reference for Scholar, the reference a person types or a reflection holds, read back (prompt 53), and the guard for a chapter's
// blocks. Names and numbers only: every word of scripture comes from the server.

export type ChapterPlace = { bookId: string; chapter: number };

const BY_ID = new Map(BIBLE_BOOKS.map((book, index) => [book.id, { book, index }]));

export function bibleBook(bookId: string): BibleBookInfo | null {
  return BY_ID.get(bookId)?.book ?? null;
}

// The book's place among the 66, from 0. A book that is not one of them comes after the last.
export function bookIndex(bookId: string): number {
  return BY_ID.get(bookId)?.index ?? BIBLE_BOOKS.length;
}

// A book's name as the server reads one (_shared/bible/books.ts, normalizeBookName): "1john", "First John", "I John" and
// "1 John." are the same. The bible-search suite holds the two to one list of cases.
function bookKey(input: string): string {
  const spaced = input.toLowerCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  const numbered = spaced
    .replace(/^(?:first|1st|i)\s+/, "1 ")
    .replace(/^(?:second|2nd|ii)\s+/, "2 ")
    .replace(/^(?:third|3rd|iii)\s+/, "3 ");
  return numbered.replace(/^([123])(?=[a-z])/, "$1 ");
}

const BY_ALIAS = new Map(BIBLE_BOOKS.flatMap((book) => book.aliases.map((alias) => [bookKey(alias), book] as const)));

// The books whose name starts with what was typed, or has a word that does (2026-12-18, the books' search): case, spaces and
// dots aside, so "john" finds John and 1 to 3 John, and "1jo" finds 1 John. A short form finds its book too ("jn", prompt 53).
// In the Bible's order; every book for an empty search. On the phone alone: nothing typed here is sent anywhere.
export function findBooks(query: string): readonly BibleBookInfo[] {
  const wanted = query.trim().toLowerCase();
  if (wanted === "") return BIBLE_BOOKS;
  const squashed = squash(wanted);
  const short = BY_ALIAS.get(bookKey(wanted));
  return BIBLE_BOOKS.filter((book) => {
    const name = book.name.toLowerCase();
    return book === short || squash(name).startsWith(squashed) || name.split(" ").some((word) => word.startsWith(wanted));
  });
}

const squash = (text: string): string => text.split(" ").join("").split(".").join("");

// A place the Bible has: a known book and a whole chapter within its count.
export function isChapterPlace(bookId: unknown, chapter: unknown): bookId is string {
  if (typeof bookId !== "string" || typeof chapter !== "number" || !Number.isInteger(chapter)) return false;
  const book = bibleBook(bookId);
  return book !== null && chapter >= 1 && chapter <= book.chapters;
}

// A place someone typed: a chapter, with its verses or whole (`first` and `last` null), or a book with no such chapter.
export type TypedPlace =
  | { bookId: string; chapter: number; first: number | null; last: number | null }
  | { bookId: string; noChapter: true };

// A book, a chapter and, after a space, a colon, a dot or a comma, a verse or a range of verses with a hyphen or a dash.
const PLACE = /^(.*?[a-z.])\s*(\d{1,3})(?:[\s:.,]+(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?$/i;

// The words for chapter and verse go: "john chapter 3 verse 16", "psalm 23 v 4", "john 3v16". "ch" goes only after a word of
// letters: "1 ch" and "2 ch" are Chronicles.
function withoutPlaceWords(text: string): string {
  return text
    .replace(/(\d)\s*v\.?\s*(\d)/gi, "$1 $2")
    .replace(/([a-z]{2}\.?\s)ch\b\.?/gi, "$1 ")
    .replace(/\b(?:chapter|chap|verses|verse|vv|v)\b\.?/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// The place a text names, or null when it is not a reference (prompt 53): "jn 3 16", "1cor13", "Philippians 4:6–7", "Psalm 23".
// It reads everything the server writes as the server reads it (_shared/bible/reference.ts, parseChapterRange; one list of cases
// holds the two to it). In a book of one chapter a number alone is a verse ("jude 5"). Whether the verses exist is the chapter's
// to say.
export function typedPlace(text: string): TypedPlace | null {
  const match = PLACE.exec(withoutPlaceWords(text));
  if (match === null) return null;
  const book = BY_ALIAS.get(bookKey(match[1]));
  if (book === undefined) return null;
  const chapter = Number(match[2]);
  const first = match[3] === undefined ? null : Number(match[3]);
  const last = match[4] === undefined ? first : Number(match[4]);
  if (book.chapters === 1 && first === null && chapter > 1) return { bookId: book.id, chapter: 1, first: chapter, last: chapter };
  if (chapter < 1 || chapter > book.chapters) return { bookId: book.id, noChapter: true };
  if (first !== null && last !== null && (first < 1 || last < first)) return null;
  return { bookId: book.id, chapter, first, last };
}

// The chapter after this one, into the next book after a book's last (Malachi 4 leads to Matthew 1); null after Revelation 22.
export function nextChapter(place: ChapterPlace): ChapterPlace | null {
  const found = BY_ID.get(place.bookId);
  if (found === undefined) return null;
  if (place.chapter < found.book.chapters) return { bookId: place.bookId, chapter: place.chapter + 1 };
  const next = BIBLE_BOOKS[found.index + 1];
  return next === undefined ? null : { bookId: next.id, chapter: 1 };
}

// The chapter before this one, into the last chapter of the book before (Matthew 1 leads back to Malachi 4); null before
// Genesis 1.
export function previousChapter(place: ChapterPlace): ChapterPlace | null {
  const found = BY_ID.get(place.bookId);
  if (found === undefined) return null;
  if (place.chapter > 1) return { bookId: place.bookId, chapter: place.chapter - 1 };
  const previous = BIBLE_BOOKS[found.index - 1];
  return previous === undefined ? null : { bookId: previous.id, chapter: previous.chapters };
}

// A verse's reference as reflections write one ("John 3:16"; the book of Psalms is "Psalm 23:1"), for the question a verse
// gives Scholar. Scholar's server reads the passage a message names.
export function verseReference(bookId: string, chapter: number, verse: number): string {
  const name = bookId === "PSA" ? "Psalm" : (bibleBook(bookId)?.name ?? bookId);
  return `${name} ${chapter}:${verse}`;
}

// A passage's reference as reflections write one: "Psalm 46:10", and a range with a short hyphen, "Philippians 4:6-7" (the verse of
// the day, prompt 51; utils/plainWords.ts). read-bible reads it back and marks its verses.
export function passageReference(bookId: string, chapter: number, first: number, last: number): string {
  const start = verseReference(bookId, chapter, first);
  return last > first ? `${start}-${last}` : start;
}

export type VerseBlock = Extract<BibleBlock, { type: "verse" }>;

// The verses of a chapter from `first` to `last` that are there, in order. A number a translation leaves out, or prints with no
// words, is not.
export function versesIn(blocks: readonly BibleBlock[], first: number, last: number): VerseBlock[] {
  return blocks.filter(
    (block): block is VerseBlock =>
      block.type === "verse" && block.number >= first && block.number <= last && block.text.trim() !== "",
  );
}

// Verses in a row as one text, joined as the server joins a passage's: a line of poetry keeps its own line and prose runs on.
export function joinVerses(verses: readonly VerseBlock[]): string {
  return verses.reduce((text, verse, index) => {
    if (index === 0) return verse.text;
    return `${text}${verses[index - 1].poetic || verse.poetic ? "\n" : " "}${verse.text}`;
  }, "");
}

// The words of a passage from its chapter's blocks. Null when a verse of it is not there: a passage is shown whole or not at all.
export function passageText(blocks: readonly BibleBlock[], first: number, last: number): string | null {
  const verses = versesIn(blocks, first, last);
  return verses.length === last - first + 1 ? joinVerses(verses) : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBibleBlock(value: unknown): value is BibleBlock {
  if (!isRecord(value)) return false;
  if (value.type === "paragraph") return true;
  if (value.type === "heading") return typeof value.text === "string";
  return (
    value.type === "verse" &&
    typeof value.number === "number" &&
    Number.isInteger(value.number) &&
    value.number >= 1 &&
    typeof value.text === "string" &&
    typeof value.poetic === "boolean"
  );
}

// A chapter's blocks as the server sends them and the phone keeps them, or null for anything else: a chapter with no verse
// is not a chapter.
export function readBlocks(value: unknown): BibleBlock[] | null {
  if (!Array.isArray(value) || !value.every(isBibleBlock)) return null;
  return value.some((block: BibleBlock) => block.type === "verse") ? value : null;
}
