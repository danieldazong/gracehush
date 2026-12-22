import type { BibleBlock, BibleTranslation } from "../../process-entry/contracts.ts";
import { versesOf } from "./bookFile.ts";
import type { UsfmBookId } from "./books.ts";
import { parseChapter, parseChapterBlocks, type VerseText } from "./helloao.ts";
import { SERVICE_IDS } from "./translations.ts";

// How one chapter of the Bible service's download becomes a chapter of GraceHush's own book files (prompt 43b), for
// build_text.ts and for the tests' fake world, which builds its books from the fixtures with these same functions. Nothing
// deployed imports this file.
//
// A chapter's blocks come from the service's parser (helloao.ts parseChapterBlocks, with the translation's service id checked)
// with the two repairs of the build: the BSB's glued words get their space (tidyVerse) and the KJV's paragraph sign is dropped
// with a paragraph before its verse. Then the build proves that the verses store.ts will take from the blocks (versesOf) equal
// what the service's verse parser gives (parseChapter), so a passage reads exactly as it did from the service.

export type BuiltChapter =
  | { ok: true; blocks: BibleBlock[]; glued: number; signs: number }
  | { ok: false; why: "unparsed" | "verses_differ" };

// One chapter as the service serves it: the shape helloao.ts reads.
export function serviceChapter(translation: BibleTranslation, bookId: UsfmBookId, chapter: unknown): unknown {
  return { translation: { id: SERVICE_IDS[translation] }, book: { id: bookId }, chapter };
}

export function sameVerses(a: ReadonlyMap<number, VerseText>, b: ReadonlyMap<number, VerseText>): boolean {
  if (a.size !== b.size) return false;
  for (const [number, verse] of a) {
    const other = b.get(number);
    if (other === undefined || other.text !== verse.text || other.poetic !== verse.poetic) return false;
  }
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The repairs a chapter's verses needed, counted on the service's own text: places where a lowercase letter runs into a capital,
// and verses that open with the paragraph sign.
function countRepairs(json: unknown): { glued: number; signs: number } {
  let glued = 0;
  let signs = 0;
  const content = isRecord(json) && isRecord(json.chapter) && Array.isArray(json.chapter.content)
    ? json.chapter.content
    : [];
  for (const item of content) {
    if (!isRecord(item) || item.type !== "verse" || typeof item.text !== "string") continue;
    if (/^\s*¶/.test(item.text)) signs += 1;
    glued += [...item.text.matchAll(/\p{Ll}(?=\p{Lu})/gu)].length;
  }
  return { glued, signs };
}

export function buildChapter(
  translation: BibleTranslation,
  bookId: UsfmBookId,
  chapter: number,
  json: unknown,
): BuiltChapter {
  const serviceId = SERVICE_IDS[translation];
  const blocks = parseChapterBlocks(json, serviceId, bookId, chapter);
  const verses = parseChapter(json, serviceId, bookId, chapter);
  if (blocks === null || verses === null) return { ok: false, why: "unparsed" };
  if (!sameVerses(versesOf(blocks), verses)) return { ok: false, why: "verses_differ" };
  return { ok: true, blocks, ...countRepairs(json) };
}
