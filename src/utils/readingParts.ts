import type { BibleBlock, PlanReading } from "@/types";
import { bibleBook } from "@/utils/bible";
import { readingEnd } from "@/utils/planPassage";

// Where each verse stands in the sound of a reading (2026-12-29, the lead: a new translation goes on from the place the one before
// stopped at). The server cuts a reading's words into parts and has the voice read each (supabase/functions/_shared/bible/audioScript.ts);
// nothing it sends says which verse is where. So the phone works the same parts out again from the words it shows: the reading's name as
// it is spoken, a short pause, then the verses, each as the voice is given it. From that it tells the verse the voice has reached, by how
// far the sound is into its part, and where in another translation's sound that verse begins. No measuring service and no cost: the
// place is an estimate by the words' own lengths, good to a few seconds, and the reading player begins a little before it.
//
// The cut must be the server's own, or a verse would be looked for in the wrong part. supabase/tests/reading-plans/listen.cjs holds the
// two equal, for made-up words and for every chapter of the four translations where the Bible's files are on the machine. Change the
// server's rule and this one together. Pure: numbers and lengths only.

// The server's FIRST_PART_CHARS, PART_GROWTH, MAX_PART_CHARS and NAME_PAUSE.
const FIRST_PART_CHARS = 400;
const PART_GROWTH = 2.5;
const MAX_PART_CHARS = 1_800;
const NAME_PAUSE = "[pause short]";

const ORDINALS: Record<string, string> = { "1": "First", "2": "Second", "3": "Third" };
// The marks the server's cleaner takes out of any text before it is spoken, the Bible's among them.
const UNSEEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200d\u2060\ufe00-\ufe0f\u20e3\ufeff]/g;

// One part of a reading's sound: how long its words are, and where each verse's own words begin in them.
export type ReadingPart = { chars: number; verses: readonly { number: number; start: number }[] };
// A reading's place in the Bible, as a plan's reading says it; a whole chapter has no verses.
export type ReadingPlace = Pick<PlanReading, "book" | "chapter" | "verses">;

// The reading's name as the voice says it first: "Genesis chapter 24.", "Psalm 23.", "Jude.", "First John chapter 2.", "Matthew
// chapter 5, verses 1 through 26." (the server's spokenReadingName). Null for a book the Bible does not have.
function spokenName({ book, chapter, verses }: ReadingPlace): string | null {
  const info = bibleBook(book);
  if (info === null) return null;
  const name = (book === "PSA" ? "Psalm" : info.name).replace(/^([123]) /, (_whole, digit: string) => `${ORDINALS[digit]} `);
  const within = info.chapters === 1 ? name : book === "PSA" ? `${name} ${chapter}` : `${name} chapter ${chapter}`;
  if (verses === null) return `${within}.`;
  const [first, last] = verses;
  return `${within}, ${last > first ? `verses ${first} through ${last}` : `verse ${first}`}.`;
}

// A verse as the voice is given it (the server's cleanScripture): a square bracket dropped and its words kept, one kind of quote and
// of dash, single spaces. The server also says a word in capitals as a word, which changes no length, and takes out pictures, which
// the Bible's text has none of.
function spoken(text: string): string {
  return text
    .replace(/[[\]]/g, " ")
    .normalize("NFC")
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>{}]/g, " ")
    .replace(/[*_#`~^|\\]/g, " ")
    .replace(UNSEEN, "")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[–—―]/g, ", ")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/,(\s*,)+/g, ",")
    .replace(/,\s*([.!?])/g, "$1")
    .trim();
}

// The parts of a reading's sound, in order; null when it has no verse to read. `blocks` are the chapter's, or the passage's own.
export function readingParts(blocks: readonly BibleBlock[], place: ReadingPlace): ReadingPart[] | null {
  const name = spokenName(place);
  if (name === null) return null;
  const [first, last] = place.verses ?? [0, Infinity];
  const end = readingEnd(place.book, place.chapter, last);
  const verses: { number: number; chars: number }[] = [];
  for (const block of blocks) {
    if (block.type !== "verse" || block.number < first || block.number > end) continue;
    const chars = spoken(block.text).length;
    if (chars > 0) verses.push({ number: block.number, chars });
  }
  if (verses.length === 0) return null;
  // The first part is the name, the pause and the first verse, then whole verses while it stays within its limit; every later part
  // holds whole verses, at most PART_GROWTH times the one before and at most MAX_PART_CHARS.
  const lead = name.length + 1 + NAME_PAUSE.length + 1;
  const parts: ReadingPart[] = [];
  let current = { chars: lead + verses[0].chars, verses: [{ number: verses[0].number, start: lead }] };
  let limit = FIRST_PART_CHARS;
  for (const verse of verses.slice(1)) {
    if (current.chars + 1 + verse.chars <= limit) {
      current.verses.push({ number: verse.number, start: current.chars + 1 });
      current.chars += 1 + verse.chars;
      continue;
    }
    parts.push(current);
    limit = Math.min(MAX_PART_CHARS, Math.floor(current.chars * PART_GROWTH));
    current = { chars: verse.chars, verses: [{ number: verse.number, start: 0 }] };
  }
  parts.push(current);
  return parts;
}

// The verse the voice has reached, and how far through that verse's own words it is, from 0 to 1 (for a page that moves with the
// voice, hooks/useVoiceFollow.ts): `at` is how far the sound is into its part, from 0 to 1. Before the first verse's words (the
// reading's name) it is the first verse, at its start. A part ends with its last verse. Null when the reading has no such part.
export function spotAt(parts: readonly ReadingPart[], part: number, at: number): { verse: number; into: number } | null {
  const heard = parts[part - 1];
  if (heard === undefined) return null;
  const reached = Math.min(1, Math.max(0, at)) * heard.chars;
  let index = 0;
  for (const [each, next] of heard.verses.entries()) {
    if (next.start > reached) break;
    index = each;
  }
  const { number, start } = heard.verses[index];
  const end = heard.verses[index + 1]?.start ?? heard.chars;
  return { verse: number, into: end > start ? Math.min(1, Math.max(0, (reached - start) / (end - start))) : 0 };
}

// The verse alone.
export function verseAt(parts: readonly ReadingPart[], part: number, at: number): number | null {
  return spotAt(parts, part, at)?.verse ?? null;
}

// The same by how far the sound is into the whole reading, for when the part that plays cannot be said (nothing of the listen is in
// the player yet): less exact, and at a reading's very start its first verse.
export function verseAtShare(parts: readonly ReadingPart[], share: number): number | null {
  const whole = parts.reduce((sum, part) => sum + part.chars, 0);
  if (whole === 0) return null;
  let reached = Math.min(1, Math.max(0, share)) * whole;
  for (const [index, part] of parts.entries()) {
    if (reached <= part.chars || index === parts.length - 1) return verseAt(parts, index + 1, reached / part.chars);
    reached -= part.chars;
  }
  return null;
}

// Where a verse's words begin in the reading's sound: its part, how far into the part (0 to 1), and how long the parts before it are
// against that part, for the clock. A verse the reading does not have (a translation leaves one out) is the one before it; a verse
// before the first one read is the reading's start. Null for a reading with no part.
export function placeOf(parts: readonly ReadingPart[], verse: number): { part: number; at: number; before: number } | null {
  if (parts.length === 0) return null;
  let found = { part: 1, start: 0 };
  for (const [index, part] of parts.entries()) {
    for (const each of part.verses) {
      if (each.number <= verse) found = { part: index + 1, start: each.start };
    }
  }
  const { chars } = parts[found.part - 1];
  const before = parts.slice(0, found.part - 1).reduce((sum, part) => sum + part.chars, 0);
  return { part: found.part, at: found.start / chars, before: before / chars };
}
