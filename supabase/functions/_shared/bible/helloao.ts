import type { BibleBlock } from "../../process-entry/contracts.ts";
import type { UsfmBookId } from "./books.ts";

// The Free Use Bible API's chapter format, and nothing else (prompt 43b). Since 2026-12-21 nothing deployed reads the service:
// GraceHush keeps the four public-domain translations in its own private bucket (store.ts), built once on a developer's
// machine from the service's public downloads by build_text.ts, which parses every chapter here. The sweeps read the same downloads
// through the same parsers. The format is the SIMPLIFIED one, where each verse is one string with the lines of poetry separated
// by "\n": the standard format splits a verse into parts with no spaces between them, and rebuilding the spacing by hand is how
// a quotation ends up with a lone closing quote on its own line. Checked on every verse of the four translations by
// sweep_check.ts.

export type VerseText = { text: string; poetic: boolean };

const MAX_VERSE_NUMBER = 200;

// The simplified text is the standard text with the spaces worked out, and for about 1 verse in 90 it worked them out
// wrongly: a word is glued onto the sentence before it ("mountain.Selah", "poor?”declares the LORD", "good.His loving
// devotion"), or a closing mark sits on its own line ("heel.\n”") or after a space ("offspring. ”"), or a word runs into a
// capital ("gaveHis", John 3:16; prompt 43b). Two small words run together ("vineand", John 15:5) no rule can see: the build
// makes every verse its publisher's own first (published.ts).
// This repairs only whitespace: not one letter or mark is added, removed or changed. Proven on every verse of the four
// translations by sweep_check.ts.
export function tidyVerse(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    // No space or line break before a closing mark.
    .replace(/\s+(?=[”’)?!.,;:])/g, "")
    // A word that touches the sentence or the quote before it gets its space.
    .replace(/([.!?;:,)”])(?=\p{L})/gu, "$1 ")
    // A word that touches the word before it gets its space.
    .replace(/(\p{Ll})(?=\p{Lu})/gu, "$1 ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

// The King James Version opens 2,970 verses with a paragraph sign ("¶ For God so loved the world", John 3:16), never mid-verse.
// The sign is dropped (prompt 43b): left in, the voice would meet it, because the speech's cleaning keeps it. The reader starts
// a new paragraph before such a verse instead (parseChapterBlocks).
const PARAGRAPH_SIGN = /^\s*¶\s*/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The chapter's content, or null when the reply is not the chapter asked for: another translation (`serviceId`, the service's
// own id for it: translations.ts SERVICE_IDS), another book or chapter, or a different shape.
function chapterContent(json: unknown, serviceId: string, bookId: UsfmBookId, chapter: number): unknown[] | null {
  if (!isRecord(json) || !isRecord(json.translation) || json.translation.id !== serviceId) return null;
  if (!isRecord(json.book) || json.book.id !== bookId) return null;
  const data = json.chapter;
  if (!isRecord(data) || data.number !== chapter || !Array.isArray(data.content)) return null;
  return data.content;
}

// One verse item: its number, its cleaned text ("" for a verse with no text, which counts as absent), whether it is poetry and
// whether it opened with the paragraph sign; or null for an item that is not a verse the chapter can hold.
function readVerse(
  item: Record<string, unknown>,
): { number: number; text: string; poetic: boolean; paragraph: boolean } | null {
  const { number, text, poem } = item;
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > MAX_VERSE_NUMBER) return null;
  if (typeof text !== "string") return null;
  const paragraph = PARAGRAPH_SIGN.test(text);
  return {
    number,
    text: tidyVerse(paragraph ? text.replace(PARAGRAPH_SIGN, "") : text),
    poetic: Array.isArray(poem) && poem.length > 0,
    paragraph,
  };
}

// The verses of a chapter reply, or null when the reply is not the chapter asked for. A verse with no text counts as absent.
// build_text.ts proves on every chapter of the four translations that the verses store.ts takes from a chapter's blocks equal
// these.
export function parseChapter(
  json: unknown,
  serviceId: string,
  bookId: UsfmBookId,
  chapter: number,
): Map<number, VerseText> | null {
  const content = chapterContent(json, serviceId, bookId, chapter);
  if (content === null) return null;

  const verses = new Map<number, VerseText>();
  for (const item of content) {
    if (!isRecord(item) || item.type !== "verse") continue;
    const verse = readVerse(item);
    if (verse === null || verses.has(verse.number)) return null;
    if (verse.text !== "") verses.set(verse.number, { text: verse.text, poetic: verse.poetic });
  }
  return verses.size > 0 ? verses : null;
}

// The Bible tab's chapter (prompt 43): what the reader shows, in the service's order. A heading (a section's title, and the
// line the service calls a hebrew_subtitle: a book of the Psalms, or a psalm's own title) keeps its text; a line_break is a
// paragraph break; a verse is cleaned and flagged exactly as parseChapter does it, and a verse that opened with the KJV's
// paragraph sign starts a new paragraph unless one is already there or it is the chapter's first verse. Anything else (a
// footnote, for one) is left out. It refuses what parseChapter refuses, with the same checks in the same order.
export function parseChapterBlocks(
  json: unknown,
  serviceId: string,
  bookId: UsfmBookId,
  chapter: number,
): BibleBlock[] | null {
  const content = chapterContent(json, serviceId, bookId, chapter);
  if (content === null) return null;

  const blocks: BibleBlock[] = [];
  const numbers = new Set<number>();
  for (const item of content) {
    if (!isRecord(item)) continue;
    if (item.type === "heading" || item.type === "hebrew_subtitle") {
      const text = typeof item.text === "string" ? tidyVerse(item.text) : "";
      if (text !== "") blocks.push({ type: "heading", text });
      continue;
    }
    if (item.type === "line_break") {
      blocks.push({ type: "paragraph" });
      continue;
    }
    if (item.type !== "verse") continue;
    const verse = readVerse(item);
    if (verse === null || numbers.has(verse.number)) return null;
    if (verse.text === "") continue;
    numbers.add(verse.number);
    if (verse.paragraph && blocks.at(-1)?.type === "verse") blocks.push({ type: "paragraph" });
    blocks.push({ type: "verse", number: verse.number, text: verse.text, poetic: verse.poetic });
  }
  return numbers.size > 0 ? blocks : null;
}
