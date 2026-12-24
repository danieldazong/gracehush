import { BIBLE_BOOKS, type BibleBookInfo } from "@/constants/bibleBooks";
import type { BibleBlock } from "@/types";

// The Bible tab's small helpers (prompt 43): the books list on the phone, the chapter before and after across books, a verse's
// reference for Scholar, and the guard for a chapter's blocks. Names and numbers only: every word of scripture comes from the
// server, and the app never reads a reference back (the server does).

export type ChapterPlace = { bookId: string; chapter: number };

const BY_ID = new Map(BIBLE_BOOKS.map((book, index) => [book.id, { book, index }]));

export function bibleBook(bookId: string): BibleBookInfo | null {
  return BY_ID.get(bookId)?.book ?? null;
}

// The book's place among the 66, from 0. A book that is not one of them comes after the last.
export function bookIndex(bookId: string): number {
  return BY_ID.get(bookId)?.index ?? BIBLE_BOOKS.length;
}

// The books whose name starts with what was typed, or has a word that does (2026-12-18, the books' search): case, spaces and
// dots aside, so "john" finds John and 1 to 3 John, and "1jo" finds 1 John. In the Bible's order; every book for an empty
// search. On the phone alone: nothing typed here is sent anywhere.
export function findBooks(query: string): readonly BibleBookInfo[] {
  const wanted = query.trim().toLowerCase();
  if (wanted === "") return BIBLE_BOOKS;
  const squashed = squash(wanted);
  return BIBLE_BOOKS.filter((book) => {
    const name = book.name.toLowerCase();
    return squash(name).startsWith(squashed) || name.split(" ").some((word) => word.startsWith(wanted));
  });
}

const squash = (text: string): string => text.split(" ").join("").split(".").join("");

// A place the Bible has: a known book and a whole chapter within its count.
export function isChapterPlace(bookId: unknown, chapter: unknown): bookId is string {
  if (typeof bookId !== "string" || typeof chapter !== "number" || !Number.isInteger(chapter)) return false;
  const book = bibleBook(bookId);
  return book !== null && chapter >= 1 && chapter <= book.chapters;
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

// A passage's reference as reflections write one: "Psalm 46:10", and a range with an en dash, "Philippians 4:6–7" (the verse of
// the day, prompt 51). read-bible reads it back and marks its verses.
export function passageReference(bookId: string, chapter: number, first: number, last: number): string {
  const start = verseReference(bookId, chapter, first);
  return last > first ? `${start}–${last}` : start;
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
