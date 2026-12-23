import type { BibleBlock, BibleTranslation } from "../../process-entry/contracts.ts";
import { versesOf } from "./bookFile.ts";
import type { UsfmBookId } from "./books.ts";
import { parseChapter, parseChapterBlocks, tidyVerse, type VerseText } from "./helloao.ts";
import { CORRECTED_SINCE, namesIn, ownWords, type Published, respace, verseKey } from "./published.ts";
import { SERVICE_IDS } from "./translations.ts";

// How one chapter of the Bible service's download becomes a chapter of GraceHush's own book files (prompt 43b), for
// build_text.ts and for the tests' fake world, which builds its books from the fixtures with these same functions. Nothing
// deployed imports this file.
//
// A chapter's blocks come from the service's parser (helloao.ts parseChapterBlocks, with the translation's service id checked)
// with the repairs of the build: every verse is first made its publisher's own (published.ts, 2026-12-23), a glued word gets its
// space (tidyVerse), and the KJV's paragraph sign is dropped with a paragraph before its verse. Then the build proves that the
// verses store.ts will take from the blocks (versesOf) equal what the service's verse parser gives (parseChapter).

// `repaired` counts the verses that this changed, and `names` the names it took out of them.
export type BuiltChapter =
  | { ok: true; blocks: BibleBlock[]; glued: number; signs: number; repaired: number; names: number }
  | { ok: false; why: "unparsed" | "verses_differ" | "not_published" };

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

const heading = (text: string) => ({ type: "heading", text });

// The chapter with each verse as its publisher has it, how many verses that changed and how many names it took out of them; null
// when a verse is not the publisher's. The letters over the parts of Psalm 119 become the headings they are: each one that the
// service ran into the verse before it, and the first, which it leaves out of the ASV. A speaker's name in the middle of a verse
// has no place of its own, and the service leaves the others out. A chapter of another shape is left for the parser to refuse.
function publishedChapter(
  json: unknown,
  translation: BibleTranslation,
  bookId: UsfmBookId,
  chapter: number,
  published: Published,
): { json: unknown; repaired: number; names: number } | null {
  if (!isRecord(json) || !isRecord(json.chapter) || !Array.isArray(json.chapter.content)) {
    return { json, repaired: 0, names: 0 };
  }
  let repaired = 0;
  let names = 0;
  const content: unknown[] = [];
  for (const item of json.chapter.content) {
    if (!isRecord(item) || item.type !== "verse" || typeof item.text !== "string" || item.text.trim() === "") {
      content.push(item);
      continue;
    }
    const key = verseKey(bookId, chapter, Number(item.number));
    // The KJV's paragraph sign stays for the parser, which starts a paragraph by it.
    const [, sign, words] = /^(\s*¶\s*)?(.*)$/s.exec(item.text) ?? ["", "", item.text];
    const verse = published.get(key);
    if (verse === undefined) return null;
    const text = CORRECTED_SINCE[translation].includes(key) ? ownWords(verse) : respace(words, verse);
    if (text === null) return null;
    if (tidyVerse(text) !== tidyVerse(words)) repaired += 1;
    const cut = namesIn(words, verse);
    names += cut.length;
    if (bookId === "PSA" && chapter === 119 && content.length === 0) {
      content.push(...verse.names.filter(({ at }) => at === 0).map((name) => heading(name.text)));
    }
    content.push({ ...item, text: `${sign ?? ""}${text}` });
    content.push(...cut.filter(({ at }) => at === verse.marks.length).map((name) => heading(name.text)));
  }
  return { json: { ...json, chapter: { ...json.chapter, content } }, repaired, names };
}

// `published` is the translation's own (build_text.ts and the sweep always give it); the tests' fixtures are built without.
export function buildChapter(
  translation: BibleTranslation,
  bookId: UsfmBookId,
  chapter: number,
  json: unknown,
  published?: Published,
): BuiltChapter {
  const serviceId = SERVICE_IDS[translation];
  const own = published === undefined
    ? { json, repaired: 0, names: 0 }
    : publishedChapter(json, translation, bookId, chapter, published);
  if (own === null) return { ok: false, why: "not_published" };
  const blocks = parseChapterBlocks(own.json, serviceId, bookId, chapter);
  const verses = parseChapter(own.json, serviceId, bookId, chapter);
  if (blocks === null || verses === null) return { ok: false, why: "unparsed" };
  if (!sameVerses(versesOf(blocks), verses)) return { ok: false, why: "verses_differ" };
  return { ok: true, blocks, ...countRepairs(json), repaired: own.repaired, names: own.names };
}
