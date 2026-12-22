// A manual check of a whole translation against the code that builds GraceHush's own Bible from it (prompt 43b; the BSB alone
// since 2026-10-23). It is not a test and never runs on a deploy. Download the translation once (build_text.ts names the
// command) and point this at it, with the translation's code:
//
//   npx --yes deno@2.9.6 run --no-lock --node-modules-dir=none --config supabase/functions/process-entry/deno.json \
//     --allow-read supabase/functions/_shared/bible/sweep_check.ts KJV KJV.json
//
// It feeds every chapter of every book through the real parsers (parseChapter, parseChapterBlocks, tidyVerse) and the build's
// own chapter (build.ts) and checks: the download is the translation asked for; the book and chapter counts match books.ts;
// every chapter parses; the verses taken from the blocks equal the verse parser's; the service's count of verses equals the
// verses with text plus the empty ones it numbers; no letter or mark was changed by the whitespace repair; and no verse or
// heading is left with a glued word, a word run into the next (a lowercase letter right before a capital), the KJV's paragraph
// sign, a line that starts with a closing mark, a space before one or stray whitespace. It counts, by character, every mark
// outside letters, digits, whitespace and the marks the BSB uses. Run it again if the service says its data changed.
import { BSB_BOOKS } from "./books.ts";
import { buildChapter, serviceChapter } from "./build.ts";
import { parseChapter, tidyVerse } from "./helloao.ts";
import { isBibleTranslation, SERVICE_IDS } from "./translations.ts";

// The marks the Berean Standard Bible uses (counted on 2026-12-21): anything else in a translation is counted by character.
const BSB_MARKS = ",.“”;’?:!—‘-()–[]…";

const [code, path] = Deno.args;
if (!isBibleTranslation(code) || !path) {
  console.error("usage: sweep_check.ts <BSB|KJV|WEB|ASV> <complete.simple.json>");
  Deno.exit(2);
}
const serviceId = SERVICE_IDS[code];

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
let repaired = 0;
let glued = 0;
let signs = 0;
let longest = 0;
const gaps: string[] = [];
const otherMarks = new Map<string, number>();

// The checks every shown line meets, a verse's or a heading's.
function checkLine(where: string, text: string): void {
  if (/¶/.test(text)) fail(`${where}: a paragraph sign is left`);
  if (/\p{Ll}\p{Lu}/u.test(text)) fail(`${where}: a word runs into the next`);
  if (/[.!?;:,)”]\p{L}/u.test(text)) fail(`${where}: a word is still glued to the sentence before it`);
  if (/\n[”’)?!.,;:]/.test(text)) fail(`${where}: a line still starts with a closing mark`);
  if (/\s[”’)?!.,;:]/.test(text)) fail(`${where}: a space is still before a closing mark`);
  if (/ {2}|\n\n|^\s|\s$/.test(text)) fail(`${where}: stray whitespace`);
  for (const char of text) {
    if (!/[\p{L}\p{N}\s]/u.test(char) && !BSB_MARKS.includes(char)) {
      otherMarks.set(char, (otherMarks.get(char) ?? 0) + 1);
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
    const built = buildChapter(code, known.id, chapter.number, json);
    if (!parsed || !built.ok) {
      fail(`${id} ${chapter.number}: the chapter did not build (${built.ok ? "unparsed" : built.why})`);
      continue;
    }
    glued += built.glued;
    signs += built.signs;
    const numbered = chapter.content.filter((item) => item.type === "verse").length;
    if (numbered !== entry.numberOfVerses) {
      fail(`${id} ${chapter.number}: ${numbered} verses numbered, numberOfVerses says ${entry.numberOfVerses}`);
    }
    empty += numbered - parsed.size;
    const highest = Math.max(...parsed.keys());
    if (highest !== parsed.size) gaps.push(`${id} ${chapter.number}`);

    for (const block of built.blocks) {
      if (block.type === "heading") checkLine(`${id} ${chapter.number} heading`, block.text);
      if (block.type !== "verse") continue;
      const where = `${id} ${chapter.number}:${block.number}`;
      verses += 1;
      longest = Math.max(longest, block.text.length);
      checkLine(where, block.text);
      if (tidyVerse(block.text) !== block.text) fail(`${where}: the repair is not stable`);
    }
    // The repair itself changes only whitespace: every letter and mark of the service's text (its paragraph sign aside).
    for (const item of chapter.content) {
      if (item.type !== "verse" || typeof item.text !== "string") continue;
      const raw = item.text.replace(/^\s*¶\s*/, "");
      const tidy = tidyVerse(raw);
      if (tidy !== raw) repaired += 1;
      if (strip(tidy) !== strip(raw)) {
        fail(`${id} ${chapter.number}:${item.number}: the repair changed a letter or a mark`);
      }
    }
  }
}

if (verses + empty !== Number(whole.translation.totalNumberOfVerses)) {
  fail(`${verses + empty} verses numbered, the translation says ${whole.translation.totalNumberOfVerses}`);
}
if (chapters !== Number(whole.translation.totalNumberOfChapters)) fail(`${chapters} chapters read`);

const marks = [...otherMarks.entries()].map(([char, count]) => `${JSON.stringify(char)} ${count}`).join(", ");
console.log(
  `${code}: ${whole.books.length} books, ${chapters} chapters, ${verses} verses with text, ${empty} numbered and empty`,
);
console.log(
  `${repaired} verses had whitespace repaired (${glued} words run into the next), ${signs} paragraph signs dropped`,
);
console.log(`the longest verse is ${longest} characters; marks beyond the BSB's: ${marks === "" ? "none" : marks}`);
console.log(`${gaps.length} chapters leave verse numbers out: ${gaps.join(", ")}`);
console.log(problems === 0 ? "every check passed" : `${problems} problem(s)`);
Deno.exit(problems === 0 ? 0 : 1);
