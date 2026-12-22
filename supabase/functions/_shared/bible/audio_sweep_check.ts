// A manual check of every reading of the lead's fifteen plans through the script that Listen reads aloud (prompt 46), in each
// of the four translations (prompt 43b). It is not a test and never runs on a deploy. Download the translation once
// (build_text.ts names the command), and point this at it, with its code, and at the plan files:
//
//   npx --yes deno@2.9.6 run --no-lock --node-modules-dir=none --config supabase/functions/process-entry/deno.json \
//     --allow-read supabase/functions/_shared/bible/audio_sweep_check.ts KJV KJV.json reading-plans
//
// It feeds every reading of every day of every plan through the build's own chapter (build.ts) and the real script
// (buildReadingScript) and checks: the reading has verses to read; part 1 starts with the reading's spoken name and the pause,
// and holds whole verses within FIRST_PART_CHARS unless its first verse alone takes it past that; every later part holds whole
// verses within PART_GROWTH times the part before and within MAX_PART_CHARS, unless it is one long verse on its own; the parts
// together are exactly the reading's verses in order (no verse cut, dropped or repeated), so no verse number is spoken (the
// parser keeps a verse's number apart from its text, and a part is that text alone), and no section heading is read (a
// heading is a block of its own, never a verse); and no part holds a bracket (the name's pause tag aside). The translation
// writes a number inside a verse in digits ("130 years"), so a digit is not a verse number: the parts that hold one are
// counted, not failed, and so are the readings in which a verse says a heading's own words ("Rejoice in the Lord"). Run it
// again when a plan file or a translation changes.
import {
  buildReadingScript,
  FIRST_PART_CHARS,
  MAX_PART_CHARS,
  PART_GROWTH,
  readingVerses,
  spokenReadingName,
} from "./audioScript.ts";
import type { BibleBlock, BibleTranslation } from "../../process-entry/contracts.ts";
import { bookById, type UsfmBookId } from "./books.ts";
import { buildChapter, serviceChapter } from "./build.ts";
import { isBibleTranslation } from "./translations.ts";
import { PLAN_CATALOG } from "../plans/catalog.ts";
import { parsePlanFile } from "../plans/validate.ts";

const [code, biblePath, plansDir] = Deno.args;
if (!isBibleTranslation(code) || !biblePath || !plansDir) {
  console.error("usage: audio_sweep_check.ts <BSB|KJV|WEB|ASV> <complete.simple.json> <reading-plans folder>");
  Deno.exit(2);
}

type Json = Record<string, unknown>;
type WholeBible = { books: { id: string; chapters: { chapter: Json }[] }[] };
const whole = JSON.parse(await Deno.readTextFile(biblePath)) as WholeBible;
// The pause the script puts after the name (audioScript.ts), the one bracketed thing a part may hold.
const NAME_PAUSE = "[pause short]";

let problems = 0;
const fail = (message: string) => {
  problems += 1;
  if (problems <= 20) console.log(`PROBLEM  ${message}`);
};

// A chapter's blocks once: several plans read the same chapter.
const blocksCache = new Map<string, BibleBlock[] | null>();
function blocksOf(bookId: UsfmBookId, chapter: number): BibleBlock[] | null {
  const key = `${bookId} ${chapter}`;
  const known = blocksCache.get(key);
  if (known !== undefined) return known;
  const entry = whole.books.find((book) => book.id === bookId)?.chapters[chapter - 1];
  const built = entry === undefined ? null : buildChapter(
    code as BibleTranslation,
    bookId,
    chapter,
    serviceChapter(code as BibleTranslation, bookId, entry.chapter),
  );
  const blocks = built?.ok ? built.blocks : null;
  blocksCache.set(key, blocks);
  return blocks;
}

let plans = 0;
let readings = 0;
let parts = 0;
let longest = 0;
let mostParts = 0;
// First parts past FIRST_PART_CHARS because their one verse is long, and later parts past their limit for the same reason.
let longFirstVerses = 0;
let longLoneVerses = 0;
// Parts whose text holds a digit: the translation's own numbers (ages, counts, measures), read as numbers by the voice.
let partsWithDigits = 0;
// Readings in which a verse says a section heading's words: the verse's own, read because the verse says them.
let headingWordsInVerses = 0;

for (const info of PLAN_CATALOG) {
  const raw: unknown = JSON.parse(await Deno.readTextFile(`${plansDir}/${info.id}.json`));
  const checked = parsePlanFile(raw, info);
  if (!checked.ok) {
    fail(`${info.id}: the plan file does not parse (${checked.reason})`);
    continue;
  }
  plans += 1;
  for (const day of checked.plan.days) {
    for (const [position, reading] of day.readings.entries()) {
      const book = bookById(reading.book);
      if (book === null) {
        fail(`${info.id} day ${day.day} reading ${position}: unknown book`);
        continue;
      }
      const range = reading.verses === null ? "" : `:${reading.verses[0]}-${reading.verses[1]}`;
      const where = `${info.id} day ${day.day} reading ${position} (${book.id} ${reading.chapter}${range})`;
      const place = { book: book.id, chapter: reading.chapter, verses: reading.verses };
      const blocks = blocksOf(book.id, reading.chapter);
      if (blocks === null) {
        fail(`${where}: the chapter did not parse`);
        continue;
      }
      readings += 1;
      const verses = readingVerses(blocks, place);
      const script = buildReadingScript(blocks, place);
      if (script === null) {
        fail(`${where}: no verse to read`);
        continue;
      }
      parts += script.length;
      mostParts = Math.max(mostParts, script.length);
      const head = `${spokenReadingName(place)} ${NAME_PAUSE} `;
      // Walk the parts against the verses: whole verses, in order, none cut, dropped or repeated.
      let next = 0;
      script.forEach((part, index) => {
        longest = Math.max(longest, part.length);
        let rest = part;
        if (index === 0) {
          if (!rest.startsWith(head)) fail(`${where}: part 1 does not start with the spoken name and the pause`);
          else rest = rest.slice(head.length);
        }
        const body = rest;
        let count = 0;
        while (rest !== "" && next < verses.length && rest.startsWith(verses[next])) {
          rest = rest.slice(verses[next].length);
          if (rest.startsWith(" ")) rest = rest.slice(1);
          next += 1;
          count += 1;
        }
        if (rest !== "") fail(`${where}: part ${index + 1} is not whole verses in order (at "${rest.slice(0, 40)}")`);
        if (count === 0) fail(`${where}: part ${index + 1} holds no verse`);
        if (index === 0 && part.length > FIRST_PART_CHARS) {
          if (count > 1) fail(`${where}: part 1 is ${part.length} characters with ${count} verses`);
          else longFirstVerses += 1;
        }
        if (index > 0) {
          const limit = Math.min(MAX_PART_CHARS, Math.floor(script[index - 1].length * PART_GROWTH));
          if (part.length > limit) {
            if (count > 1) {
              fail(
                `${where}: part ${
                  index + 1
                } is ${part.length} characters, over its limit of ${limit}, with ${count} verses`,
              );
            } else longLoneVerses += 1;
          }
        }
        if (/[[\]]/.test(body)) fail(`${where}: part ${index + 1} holds a bracket`);
        if (/\d/.test(body)) partsWithDigits += 1;
      });
      if (next !== verses.length) fail(`${where}: ${verses.length - next} verse(s) are missing from the parts`);
      if (blocks.some((block) => block.type === "heading" && script.some((part) => part.includes(block.text)))) {
        headingWordsInVerses += 1;
      }
    }
  }
}

console.log(
  `${code}: ${plans} plans, ${readings} readings, ${parts} parts (at most ${mostParts} a reading, the longest ${longest} characters); ` +
    `${longFirstVerses} first parts past ${FIRST_PART_CHARS} by one long verse, ${longLoneVerses} later parts past their limit by one long verse; ` +
    `${partsWithDigits} parts with a number in the text, ${headingWordsInVerses} readings whose verses say a heading's words; ` +
    `${blocksCache.size} chapters read`,
);
console.log(problems === 0 ? "ALL GOOD" : `${problems} problem(s)`);
Deno.exit(problems === 0 ? 0 : 1);
