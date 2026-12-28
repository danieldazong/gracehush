import { BIBLE_LISTEN_CHAPTERS } from "@/constants/app";
import { BIBLE_BOOKS } from "@/constants/bibleBooks";
import { bibleBook, bookIndex, type ChapterPlace } from "@/utils/bible";
import type { DayToPlay } from "@/utils/readingAudio";

// Listening to the Bible itself (2026-12-28): the open chapter read aloud, then the chapters after it in its book, BIBLE_LISTEN_CHAPTERS
// at most, so the phone never holds more sound than a long day of a plan has. The reading player hears it as a day
// (utils/readingAudio.ts): its "plan" is this word, which no plan's id is, its "day" the book and the chapter it began at, and each
// reading's position its chapter's number. Pure: names and numbers only.
export const BIBLE_LISTEN = "bible";
const BOOK_STEP = 1000;

// The listen that begins at a chapter. `label` says a chapter as the page does ("John 3"); `line` is the lock screen's second line.
export function chapterListen(place: ChapterPlace, label: (chapter: number) => string, line: string): DayToPlay | null {
  const book = bibleBook(place.bookId);
  if (book === null || !Number.isInteger(place.chapter) || place.chapter < 1 || place.chapter > book.chapters) return null;
  const last = Math.min(book.chapters, place.chapter + BIBLE_LISTEN_CHAPTERS - 1);
  const readings = [];
  for (let chapter = place.chapter; chapter <= last; chapter += 1) {
    readings.push({ position: chapter, label: label(chapter), read: false });
  }
  return {
    journeyId: null,
    planId: BIBLE_LISTEN,
    planName: line,
    day: (bookIndex(book.id) + 1) * BOOK_STEP + place.chapter,
    finished: false,
    readings,
  };
}

// The book a listen of the Bible is in, from its "day".
export function listenBook(day: number): string | null {
  return BIBLE_BOOKS[Math.floor(day / BOOK_STEP) - 1]?.id ?? null;
}

// The chapter heard, from what the reading player says of itself, or null when it is not the Bible itself that plays.
export function chapterHeard(state: {
  planId: string | null;
  day: number | null;
  position: number | null;
}): ChapterPlace | null {
  if (state.planId !== BIBLE_LISTEN || state.day === null || state.position === null) return null;
  const bookId = listenBook(state.day);
  return bookId === null ? null : { bookId, chapter: state.position };
}
