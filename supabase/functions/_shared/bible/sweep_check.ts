// A manual check of a whole translation against the code that builds GraceHush's own Bible from it (prompt 43b; the BSB alone
// since 2026-10-23). It is not a test and never runs on a deploy. Download the translation once (build_text.ts names the
// command) and point this at it, with the translation's code:
//
//   npx --yes deno@2.9.6 run --no-lock --node-modules-dir=none --config supabase/functions/process-entry/deno.json \
//     --allow-read supabase/functions/_shared/bible/sweep_check.ts KJV KJV.json --published=published/KJV
//
// The folder holds the translation's own text from its publisher (build_text.ts names the files too).
//
// It feeds every chapter of every book through the real parsers (parseChapter, parseChapterBlocks, tidyVerse) and the build's
// own chapter (build.ts) and checks: the download is the translation asked for; the book and chapter counts match books.ts;
// every chapter parses; the verses taken from the blocks equal the verse parser's; the service's count of verses equals the
// verses with text plus the empty ones it numbers; and no verse or heading is left with a glued word, a word run into the
// next (a lowercase letter right before a capital), no space before an opening quote, the KJV's paragraph sign, two single quotes
// at its end, a line that starts with a closing mark, a space before one or stray whitespace. It checks every verse against its
// publisher (published.ts): its letters and marks are the tagged edition's, its words and spaces the plain text's, and each of
// its line breaks one of the tagged edition's; the few verses their publisher has corrected since the service took its copy
// (CORRECTED_SINCE) are named. It counts, by character, every mark outside letters, digits, whitespace and the marks the BSB
// uses. Run it again if the service or a publisher says its data changed.
import { BSB_BOOKS } from "./books.ts";
import { buildChapter, serviceChapter } from "./build.ts";
import { parseChapter, tidyVerse } from "./helloao.ts";
import { CORRECTED_SINCE, type PublishedVerse, readPublished, verseKey } from "./published.ts";
import { isBibleTranslation, SERVICE_IDS } from "./translations.ts";

// The marks the Berean Standard Bible uses (counted on 2026-12-21): anything else in a translation is counted by character.
const BSB_MARKS = ",.“”;’?:!—‘-()–[]…";

const PUBLISHED = "--published=";
const publishedDir = Deno.args.find((arg) => arg.startsWith(PUBLISHED))?.slice(PUBLISHED.length);
const [code, path] = Deno.args.filter((arg) => !arg.startsWith(PUBLISHED));
if (!isBibleTranslation(code) || !path || !publishedDir) {
  console.error("usage: sweep_check.ts <BSB|KJV|WEB|ASV> <complete.simple.json> --published=<folder>");
  Deno.exit(2);
}
const serviceId = SERVICE_IDS[code];
const published = await readPublished(code, publishedDir);

type Json = Record<string, unknown>;
const whole = JSON.parse(await Deno.readTextFile(path)) as { translation: Json; books: Json[] };

const strip = (text: string) => text.replace(/\s+/g, "");
let problems = 0;
const fail = (message: string) => {
  problems += 1;
  if (problems <= 20) console.log(`PROBLEM  ${message}`);
};

let chapters = 0;
let verses = 0;
let empty = 0;
let changed = 0;
let glued = 0;
let signs = 0;
let repaired = 0;
let names = 0;
let longest = 0;
// Verses that are the publisher's plain text as they are, and those that are it once the tagged edition's marks are set aside.
let asPlain = 0;
let asTagged = 0;
const gaps: string[] = [];
const otherMarks = new Map<string, number>();

// The checks every shown line meets, a verse's or a heading's.
function checkLine(where: string, text: string): void {
  if (/¶/.test(text)) fail(`${where}: a paragraph sign is left`);
  if (/\p{Ll}\p{Lu}/u.test(text)) fail(`${where}: a word runs into the next`);
  if (/[.!?;:,)”]\p{L}/u.test(text)) fail(`${where}: a word is still glued to the sentence before it`);
  if (/[.!?;:,\p{L}]“/u.test(text)) fail(`${where}: no space before an opening quote`);
  if (/’’$/.test(text)) fail(`${where}: two single quotes are left at its end`);
  if (/\n[”’)?!.,;:]/.test(text)) fail(`${where}: a line still starts with a closing mark`);
  if (/\s[”’)?!.,;:]/.test(text)) fail(`${where}: a space is still before a closing mark`);
  if (/ {2}|\n\n|^\s|\s$/.test(text)) fail(`${where}: stray whitespace`);
  for (const char of text) {
    if (!/[\p{L}\p{N}\s]/u.test(char) && !BSB_MARKS.includes(char)) {
      otherMarks.set(char, (otherMarks.get(char) ?? 0) + 1);
    }
  }
}

// A verse against its publisher. The marks set aside are the ones only the tagged edition prints: an ellipsis, and the brackets
// around words some manuscripts lack or before the ASV's Selah. The plain text is tidied too: three times the WEB's has a space
// between two closing quotes. A line that ends in a dash goes on with no space in the BSB's plain text and with one in the WEB's.
function checkPublished(where: string, text: string, verse: PublishedVerse | undefined): void {
  if (verse === undefined) return fail(`${where}: the publisher has no such verse`);
  if (strip(text) !== verse.marks.replace(/’’$/, "")) return fail(`${where}: not the publisher's letters and marks`);
  const oneLine = (words: string) => words.replace(/\s+/g, " ").trim();
  const plainMarks = (words: string) => words.replace(/\.{3}(?=[ )])/, "").replace(/[[\]]/g, "");
  const plain = oneLine(tidyVerse(verse.plain));
  const isPlain = (words: string) => [words, words.replace(/—\n/g, "—")].some((lines) => oneLine(lines) === plain);
  if (isPlain(text)) asPlain += 1;
  else if (isPlain(plainMarks(text))) asTagged += 1;
  else fail(`${where}: not the publisher's words and spaces`);
  for (const { index } of text.matchAll(/\n/g)) {
    if (!verse.lines.has(strip(text.slice(0, index)).length)) {
      fail(`${where}: a line break where the publisher has none`);
    }
  }
}

if (whole.translation?.id !== serviceId) fail(`the download is not ${serviceId}`);
if (whole.books.length !== BSB_BOOKS.length) fail(`${whole.books.length} books, the table has ${BSB_BOOKS.length}`);

for (const book of whole.books) {
  const id = String(book.id);
  const known = BSB_BOOKS.find((item) => item.id === id);
  const list = book.chapters as Json[];
  if (!known) {
    fail(`book ${id} is not in the table`);
    continue;
  }
  if (list.length !== known.chapters) fail(`${id}: ${list.length} chapters, the table has ${known.chapters}`);

  for (const entry of list) {
    const chapter = entry.chapter as Json & { number: number; content: Json[] };
    chapters += 1;
    const json = serviceChapter(code, known.id, chapter);
    const parsed = parseChapter(json, serviceId, known.id, chapter.number);
    const built = buildChapter(code, known.id, chapter.number, json, published);
    if (!parsed || !built.ok) {
      fail(`${id} ${chapter.number}: the chapter did not build (${built.ok ? "unparsed" : built.why})`);
      continue;
    }
    glued += built.glued;
    signs += built.signs;
    repaired += built.repaired;
    names += built.names;
    const numbered = chapter.content.filter((item) => item.type === "verse").length;
    if (numbered !== entry.numberOfVerses) {
      fail(`${id} ${chapter.number}: ${numbered} verses numbered, numberOfVerses says ${entry.numberOfVerses}`);
    }
    empty += numbered - parsed.size;
    const highest = Math.max(...parsed.keys());
    if (highest !== parsed.size) gaps.push(`${id} ${chapter.number}`);

    const shown = new Map<unknown, string>();
    for (const block of built.blocks) {
      if (block.type === "heading") checkLine(`${id} ${chapter.number} heading`, block.text);
      if (block.type !== "verse") continue;
      const where = `${id} ${chapter.number}:${block.number}`;
      verses += 1;
      shown.set(block.number, block.text);
      longest = Math.max(longest, block.text.length);
      checkLine(where, block.text);
      checkPublished(where, block.text, published.get(verseKey(known.id, chapter.number, block.number)));
      if (tidyVerse(block.text) !== block.text) fail(`${where}: the repair is not stable`);
    }
    for (const item of chapter.content) {
      if (item.type !== "verse" || typeof item.text !== "string") continue;
      if ((shown.get(item.number) ?? "") !== item.text.replace(/^\s*¶\s*/, "")) changed += 1;
    }
  }
}

if (verses + empty !== Number(whole.translation.totalNumberOfVerses)) {
  fail(`${verses + empty} verses numbered, the translation says ${whole.translation.totalNumberOfVerses}`);
}
if (chapters !== Number(whole.translation.totalNumberOfChapters)) fail(`${chapters} chapters read`);
if (published.size !== verses) fail(`${verses} verses, the publisher has ${published.size}`);

const marks = [...otherMarks.entries()].map(([char, count]) => `${JSON.stringify(char)} ${count}`).join(", ");
console.log(
  `${code}: ${whole.books.length} books, ${chapters} chapters, ${verses} verses with text, ${empty} numbered and empty`,
);
console.log(
  `${changed} verses are not as the service has them (${glued} words run into the next), ${signs} paragraph signs dropped`,
);
console.log(
  `${repaired} verses made their publisher's own, ${names} names taken out of them; ${asPlain} are its plain text word for word ` +
    `and space for space, ${asTagged} with a mark that only its tagged edition prints; ` +
    `${CORRECTED_SINCE[code].length} in the publisher's newer words: ${CORRECTED_SINCE[code].join(", ") || "none"}`,
);
console.log(`the longest verse is ${longest} characters; marks beyond the BSB's: ${marks === "" ? "none" : marks}`);
console.log(`${gaps.length} chapters leave verse numbers out: ${gaps.join(", ")}`);
console.log(problems === 0 ? "every check passed" : `${problems} problem(s)`);
Deno.exit(problems === 0 ? 0 : 1);
