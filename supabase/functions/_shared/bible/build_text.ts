// The build of GraceHush's own Bible (prompt 43b): one translation's download from the Free Use Bible API made into the 66 book
// files of the private bible-text bucket (bookFile.ts). It is run by hand on a developer's machine, once per translation, and never
// deployed; it is the only function file that names the service's host. The text is public domain and never changes, so the
// files are built once and uploaded by the owner (prompt 43b, "What you do yourself").
//
//   curl -A "bible-source-check/1.0" -o KJV.json https://bible.helloao.org/api/eng_kjv/complete.simple.json
//   npx --yes deno@2.9.6 run --no-lock --node-modules-dir=none --config supabase/functions/process-entry/deno.json \
//     --allow-read --allow-write supabase/functions/_shared/bible/build_text.ts KJV KJV.json bible-text [fixtures] \
//     --published=published/KJV
//
// It also needs the translation's own text from its publisher, for the small faults the service leaves in it (published.ts):
// the plain text and the tagged edition, unzipped into one folder for each translation, given as --published=<folder>:
//
//   BSB   https://bereanbible.com/bsb.txt and https://bereanbible.com/bsb_usfm.zip (its 66 files)
//   KJV   https://ebible.org/Scriptures/eng-kjv2006_vpl.zip and eng-kjv2006_usfm.zip beside it
//   WEB   https://ebible.org/Scriptures/engwebp_vpl.zip and engwebp_usfm.zip
//   ASV   https://ebible.org/Scriptures/eng-asv_vpl.zip and eng-asv_usfm.zip
//
// The service's ids are BSB, eng_kjv, ENGWEBP and eng_asv (translations.ts SERVICE_IDS). The build reads every chapter through
// the service's parser with the repairs (build.ts), checks the 66 books and their chapter counts against books.ts, proves
// for every chapter that the verses taken from its blocks equal the service parser's, and that the translation has every verse
// its publisher has, and writes the book files, compact, into the folder (the repository ignores it: /bible-text/). With a
// fixtures folder it also writes, in the service's own format, the chapters the tests read in that translation
// (FIXTURE_CHAPTERS) into its {code}/ folder. It prints counts only, and stops with nothing written when any check fails.
import type { BibleBlock } from "../../process-entry/contracts.ts";
import { bookFileName, buildBookFile } from "./bookFile.ts";
import { BSB_BOOKS, type UsfmBookId } from "./books.ts";
import { buildChapter, serviceChapter } from "./build.ts";
import { readPublished } from "./published.ts";
import { isBibleTranslation, SERVICE_IDS } from "./translations.ts";

// The chapters the tests read in each translation (the BSB's are in fixtures/ already): John 3 and Psalm 23 in each, Romans 16
// in the WEB (it lacks 16:25–27) and Psalm 3 in the ASV (its "[Selah").
const FIXTURE_CHAPTERS: Readonly<Record<string, readonly [UsfmBookId, number][]>> = {
  BSB: [],
  KJV: [["JHN", 3], ["PSA", 23]],
  WEB: [["JHN", 3], ["PSA", 23], ["ROM", 16]],
  ASV: [["JHN", 3], ["PSA", 23], ["PSA", 3]],
};

const PUBLISHED = "--published=";
const publishedDir = Deno.args.find((arg) => arg.startsWith(PUBLISHED))?.slice(PUBLISHED.length);
const [code, downloadPath, outDir, fixturesDir] = Deno.args.filter((arg) => !arg.startsWith(PUBLISHED));
if (!isBibleTranslation(code) || !downloadPath || !outDir || !publishedDir) {
  console.error(
    "usage: build_text.ts <BSB|KJV|WEB|ASV> <complete.simple.json> <out folder> [fixtures folder] --published=<folder>",
  );
  Deno.exit(2);
}
const published = await readPublished(code, publishedDir);

type Json = Record<string, unknown>;
const whole = JSON.parse(await Deno.readTextFile(downloadPath)) as { translation: Json; books: Json[] };

let problems = 0;
const fail = (message: string) => {
  problems += 1;
  if (problems <= 20) console.log(`PROBLEM  ${message}`);
};

if (whole.translation?.id !== SERVICE_IDS[code]) fail(`the download is not ${SERVICE_IDS[code]}`);
if (whole.books.length !== BSB_BOOKS.length) fail(`${whole.books.length} books, the table has ${BSB_BOOKS.length}`);

const files: { name: string; text: string }[] = [];
const fixtures: { name: string; text: string }[] = [];
let chapters = 0;
let verses = 0;
let glued = 0;
let signs = 0;
let repaired = 0;
let names = 0;
let paragraphsAdded = 0;

for (const [index, known] of BSB_BOOKS.entries()) {
  const book = whole.books[index];
  if (book?.id !== known.id) {
    fail(`book ${index + 1} is not ${known.id}`);
    continue;
  }
  const list = book.chapters as Json[];
  if (list.length !== known.chapters) fail(`${known.id}: ${list.length} chapters, the table has ${known.chapters}`);
  const built: BibleBlock[][] = [];
  for (const [position, entry] of list.entries()) {
    const chapter = entry.chapter as Json;
    if (chapter?.number !== position + 1) {
      fail(`${known.id}: chapter ${position + 1} is out of place`);
      continue;
    }
    const json = serviceChapter(code, known.id, chapter);
    const result = buildChapter(code, known.id, position + 1, json, published);
    if (!result.ok) {
      fail(`${known.id} ${position + 1}: ${result.why}`);
      continue;
    }
    chapters += 1;
    const verseBlocks = result.blocks.filter((block) => block.type === "verse").length;
    verses += verseBlocks;
    glued += result.glued;
    signs += result.signs;
    repaired += result.repaired;
    names += result.names;
    // Paragraphs the sign added: the blocks' paragraphs past the service's own line breaks.
    const breaks = (chapter.content as Json[]).filter((item) => item.type === "line_break").length;
    paragraphsAdded += result.blocks.filter((block) => block.type === "paragraph").length - breaks;
    built.push(result.blocks);
    if (FIXTURE_CHAPTERS[code].some(([bookId, number]) => bookId === known.id && number === position + 1)) {
      const { footnotes: _footnotes, ...served } = chapter;
      const fixture = {
        translation: { id: SERVICE_IDS[code] },
        book: { id: known.id },
        numberOfVerses: entry.numberOfVerses,
        chapter: served,
      };
      fixtures.push({ name: `${known.id}_${position + 1}.simple.json`, text: `${JSON.stringify(fixture, null, 2)}\n` });
    }
  }
  files.push({ name: bookFileName(code, known.id), text: JSON.stringify(buildBookFile(code, known.id, built)) });
}

if (published.size !== verses) fail(`${verses} verses, the publisher has ${published.size}`);

if (problems > 0) {
  console.log(`${problems} problem(s): nothing written`);
  Deno.exit(1);
}

await Deno.mkdir(outDir, { recursive: true });
let bytes = 0;
let largest = 0;
for (const file of files) {
  await Deno.writeTextFile(`${outDir}/${file.name}`, file.text);
  const size = new TextEncoder().encode(file.text).length;
  bytes += size;
  largest = Math.max(largest, size);
}
if (fixturesDir) {
  await Deno.mkdir(`${fixturesDir}/${code}`, { recursive: true });
  for (const fixture of fixtures) await Deno.writeTextFile(`${fixturesDir}/${code}/${fixture.name}`, fixture.text);
}

console.log(`${code}: ${files.length} books, ${chapters} chapters, ${verses} verses with text`);
console.log(
  `repairs: ${glued} glued words, ${signs} paragraph signs dropped, ${paragraphsAdded} paragraphs added, ` +
    `${repaired} verses made their publisher's own, ${names} names taken out of them`,
);
console.log(
  `${files.length} files, ${bytes} bytes in all, the largest ${largest} bytes; ${fixtures.length} fixture chapters`,
);
