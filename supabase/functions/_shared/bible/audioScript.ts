import type { BibleBlock } from "../../process-entry/contracts.ts";
import { cleanScripture } from "../tts/script.ts";
import type { UsfmBookId } from "./books.ts";
import { spokenChapter, spokenReference } from "./reference.ts";

// What "Listen" reads aloud of one reading of a plan's day (prompt 46), written for the devotional's Chirp 3 HD voice (the
// `markup` field and its pause tags, as _shared/tts/script.ts writes them). It is exactly what the checklist shows: the reading's
// name first, as the devotional names a passage ("Genesis chapter 24.", "Psalm 23.", "Jude.", "Matthew chapter 5, verses 1
// through 26."), a short pause, then the reading's verses in order, each through the Scripture cleaner (a bracket dropped and
// its words kept, the LORD read as a word), with no verse number. A section heading is not Scripture and is not read; a psalm's
// title is, because the translation keeps it inside verse 1; a verse the translation leaves out is not there to read. The text
// comes only from the Bible API (parseChapterBlocks, tidyVerse): nothing here is typed or written by a model.
//
// The script is cut into parts, so that listening starts soon and the next part is ready before the one playing ends. Every
// cut falls at a verse end, never inside a verse (the longest verse is 400 characters). Part 1 is the name, the pause and the
// first verse, then more whole verses while it stays within FIRST_PART_CHARS (about 27 seconds of speech; only a long first
// verse can take it past that). Every later part holds whole verses, at most PART_GROWTH times the characters of the part before
// it and at most MAX_PART_CHARS (about two minutes of speech); a verse longer than that stays whole, on its own. The same text
// always gives the same parts, so a part's file (named by its text) is made once for everyone.

export const FIRST_PART_CHARS = 400;
export const PART_GROWTH = 2.5;
export const MAX_PART_CHARS = 1_800;
const NAME_PAUSE = "[pause short]";

// A reading's place in the Bible, as the plan file gives it: a whole chapter (verses null) or a range of verses.
export type ReadingPlace = { book: UsfmBookId; chapter: number; verses: [number, number] | null };

// The reading's name, as it is spoken first: a sentence of its own.
export function spokenReadingName(place: ReadingPlace): string {
  if (place.verses === null) return `${spokenChapter(place.book, place.chapter)}.`;
  const [verseStart, verseEnd] = place.verses;
  return `${spokenReference({ bookId: place.book, chapter: place.chapter, verseStart, verseEnd })}.`;
}

// Where a range of verses ends. The World English Bible prints Romans 16:25–27 at the end of Romans 14, as verses 24 to 26, and
// three Balanced plans read that chapter in parts that end at 23: such a part goes on to the chapter's end, as the checklist shows
// it (src/utils/planPassage.ts; supabase/tests/reading-plans/short.cjs holds the two equal). In the other three translations the
// chapter ends at 23.
export function readingEnd(book: string, chapter: number, last: number): number {
  return book === "ROM" && chapter === 14 && last === 23 ? Infinity : last;
}

// The reading's verses, in order and cleaned: the chapter's for a whole chapter, those of the range for a range. A verse with
// nothing left to read is skipped.
export function readingVerses(blocks: readonly BibleBlock[], place: ReadingPlace): string[] {
  const verses: string[] = [];
  const [first, last] = place.verses ?? [0, Infinity];
  const end = readingEnd(place.book, place.chapter, last);
  for (const block of blocks) {
    if (block.type !== "verse" || block.number < first || block.number > end) continue;
    const text = cleanScripture(block.text);
    if (text !== "") verses.push(text);
  }
  return verses;
}

// The parts of the reading's script, in order; null when the reading has no verse to read.
export function buildReadingScript(blocks: readonly BibleBlock[], place: ReadingPlace): string[] | null {
  const verses = readingVerses(blocks, place);
  if (verses.length === 0) return null;
  const parts: string[] = [];
  let current = `${spokenReadingName(place)} ${NAME_PAUSE} ${verses[0]}`;
  let limit = FIRST_PART_CHARS;
  for (const verse of verses.slice(1)) {
    const joined = `${current} ${verse}`;
    if (joined.length <= limit) {
      current = joined;
      continue;
    }
    parts.push(current);
    limit = Math.min(MAX_PART_CHARS, Math.floor(current.length * PART_GROWTH));
    current = verse;
  }
  parts.push(current);
  return parts;
}
