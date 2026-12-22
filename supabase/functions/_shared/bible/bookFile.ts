import type { BibleBlock, BibleTranslation } from "../../process-entry/contracts.ts";
import { bookById, type UsfmBookId } from "./books.ts";
import type { VerseText } from "./helloao.ts";

// One book of one translation as GraceHush keeps it (prompt 43b): the file `{code}-{book}.json` in the private bible-text
// bucket, holding { "translation": "KJV", "book": "JHN", "chapters": [{ "chapter": 1, "blocks": [...] }, ...] } with the blocks
// exactly as read-bible answers them. build_text.ts writes the files; store.ts reads them and refuses anything that is not
// exactly this shape; the tests' fake world serves books built here from the fixtures.

export const BIBLE_TEXT_BUCKET = "bible-text";

const MAX_VERSE_NUMBER = 200;

export type BookFile = {
  translation: BibleTranslation;
  book: UsfmBookId;
  chapters: { chapter: number; blocks: BibleBlock[] }[];
};

export function bookFileName(translation: BibleTranslation, book: UsfmBookId): string {
  return `${translation}-${book}.json`;
}

// A book's file from its chapters' blocks, chapter 1 first.
export function buildBookFile(
  translation: BibleTranslation,
  book: UsfmBookId,
  chapters: readonly BibleBlock[][],
): BookFile {
  return {
    translation,
    book,
    chapters: chapters.map((blocks, index) => ({ chapter: index + 1, blocks: [...blocks] })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// True when the object has exactly these keys.
function hasKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

// A block exactly as read-bible answers it, with a verse number the chapter has not had yet.
function isBlock(value: unknown, numbers: Set<number>): value is BibleBlock {
  if (!isRecord(value)) return false;
  if (value.type === "paragraph") return hasKeys(value, ["type"]);
  if (value.type === "heading") {
    return hasKeys(value, ["type", "text"]) && typeof value.text === "string" && value.text !== "";
  }
  if (value.type !== "verse" || !hasKeys(value, ["type", "number", "text", "poetic"])) return false;
  const { number, text, poetic } = value;
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > MAX_VERSE_NUMBER) return false;
  if (typeof text !== "string" || text === "" || typeof poetic !== "boolean" || numbers.has(number)) return false;
  numbers.add(number);
  return true;
}

// The book's chapters, chapter 1 first, or null for a file that is not exactly the book it is named for: its translation and
// book match the name, its chapters run 1 to the number books.ts gives, every block is a read-bible block, and every chapter has
// a verse.
export function parseBookFile(json: unknown, translation: BibleTranslation, book: UsfmBookId): BibleBlock[][] | null {
  if (!isRecord(json) || !hasKeys(json, ["translation", "book", "chapters"])) return null;
  if (json.translation !== translation || json.book !== book || !Array.isArray(json.chapters)) return null;
  if (json.chapters.length !== bookById(book)?.chapters) return null;
  const chapters: BibleBlock[][] = [];
  for (const [index, item] of json.chapters.entries()) {
    if (!isRecord(item) || !hasKeys(item, ["chapter", "blocks"]) || item.chapter !== index + 1) return null;
    if (!Array.isArray(item.blocks)) return null;
    const numbers = new Set<number>();
    if (!item.blocks.every((block) => isBlock(block, numbers)) || numbers.size === 0) return null;
    chapters.push(item.blocks as BibleBlock[]);
  }
  return chapters;
}

// A chapter's verses, taken from its verse blocks: what passages are read from (hydrate.ts). build_text.ts proves on every
// chapter of the four translations that this equals the service parser's own (helloao.ts parseChapter).
export function versesOf(blocks: readonly BibleBlock[]): Map<number, VerseText> {
  const verses = new Map<number, VerseText>();
  for (const block of blocks) {
    if (block.type === "verse") verses.set(block.number, { text: block.text, poetic: block.poetic });
  }
  return verses;
}
