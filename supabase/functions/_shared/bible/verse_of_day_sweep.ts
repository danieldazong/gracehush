// A manual check of the verse of the day's calendar against the Bible GraceHush keeps (prompt 51), in each of the four
// translations. It is not a test and never runs on a deploy. It reads the built book files on this machine (build_text.ts makes
// them, in the git-ignored bible-text/ folder) through the server's own store:
//
//   npx --yes deno@2.9.6 run --no-lock --node-modules-dir=none --config supabase/functions/process-entry/deno.json \
//     --allow-read --allow-env supabase/functions/_shared/bible/verse_of_day_sweep.ts bible-text
//
// For every one of the 370 passages, in each translation, it checks: every verse exists, with text; the text is at most
// MAX_VERSE_CHARS; it is not verse 1 of a psalm that a translation opens with a title (the BSB keeps the title inside the
// verse); its script is one part (buildReadingScript), so it is one file of audio; and no two words of it are run together. That
// last one is there because the BSB and the WEB were first stored with such places ("I am the vineand you are the branches",
// John 15:5; found and repaired on 2026-12-23, published.ts): a word that no other translation has, and that splits into two
// words this one uses often. A real word that looks like that is named in WHOLE_WORDS once it has been read by eye. It
// prints places and counts, never a verse. Run it again when the calendar or a translation changes.
import { buildReadingScript } from "./audioScript.ts";
import { BSB_BOOKS, type UsfmBookId } from "./books.ts";
import { readBlocks, setBibleSource } from "./store.ts";
import { BIBLE_TRANSLATIONS } from "./translations.ts";
import { MOVABLE, VERSE_OF_DAY } from "./verseOfDay.ts";

const MAX_VERSE_CHARS = 320;
// How often each half of a word must stand on its own in the translation for the word to look like two.
const COMMON = 20;
const WHOLE_WORDS = new Set([
  "comfortless",
  "downcast",
  "everybody",
  "facedown",
  "farthings",
  "forevermore",
  "outdo",
  "praiseworthy",
  "protector",
  "seedtime",
]);

const [folder] = Deno.args;
if (!folder) {
  console.error("usage: verse_of_day_sweep.ts <bible-text folder>");
  Deno.exit(2);
}
setBibleSource(folder);

let problems = 0;
const fail = (message: string) => {
  problems += 1;
  if (problems <= 40) console.log(`PROBLEM  ${message}`);
};

const wordsOf = (text: string): string[] => text.toLowerCase().match(/\p{L}+/gu) ?? [];

// How often each translation uses each word, and the psalms a translation other than the BSB opens with a title.
const uses = new Map(BIBLE_TRANSLATIONS.map((translation) => [translation, new Map<string, number>()]));
const titled = new Set<number>();
for (const translation of BIBLE_TRANSLATIONS) {
  const counts = uses.get(translation)!;
  for (const book of BSB_BOOKS) {
    for (let chapter = 1; chapter <= book.chapters; chapter += 1) {
      const read = await readBlocks(translation, book.id, chapter);
      if (!read.ok) {
        fail(`${translation} ${book.id} ${chapter}: the chapter could not be read`);
        continue;
      }
      if (book.id === "PSA" && translation !== "BSB") {
        const first = read.blocks.findIndex((block) => block.type === "verse");
        if (read.blocks.slice(0, first).some((block) => block.type === "heading")) titled.add(chapter);
      }
      for (const block of read.blocks) {
        if (block.type !== "verse") continue;
        for (const word of wordsOf(block.text)) counts.set(word, (counts.get(word) ?? 0) + 1);
      }
    }
  }
}

function looksLikeTwo(word: string, counts: ReadonlyMap<string, number>): boolean {
  for (let cut = 1; cut < word.length; cut += 1) {
    const [left, right] = [word.slice(0, cut), word.slice(cut)];
    if (right.length === 1 || (left.length === 1 && !["a", "i", "o"].includes(left))) continue;
    if ((counts.get(left) ?? 0) >= COMMON && (counts.get(right) ?? 0) >= COMMON) return true;
  }
  return false;
}

const passages: { book: UsfmBookId; chapter: number; first: number; last: number }[] = [...VERSE_OF_DAY, ...MOVABLE];
for (const translation of BIBLE_TRANSLATIONS) {
  const counts = uses.get(translation)!;
  const others = BIBLE_TRANSLATIONS.filter((other) => other !== translation);
  let longest = 0;
  for (const { book, chapter, first, last } of passages) {
    const where = `${translation} ${book} ${chapter}:${first}-${last}`;
    const read = await readBlocks(translation, book, chapter);
    if (!read.ok) continue;
    const verses = read.blocks.filter((block) =>
      block.type === "verse" && block.number >= first && block.number <= last
    );
    if (verses.length !== last - first + 1) fail(`${where}: a verse is missing or empty`);
    const text = verses.map((block) => block.type === "verse" ? block.text : "").join(" ");
    longest = Math.max(longest, text.length);
    if (text.length > MAX_VERSE_CHARS) fail(`${where}: ${text.length} characters`);
    if (book === "PSA" && first === 1 && titled.has(chapter)) fail(`${where}: verse 1 of a psalm with a title`);
    const parts = buildReadingScript(read.blocks, { book, chapter, verses: [first, last] });
    if (parts?.length !== 1) fail(`${where}: ${parts?.length ?? 0} parts of audio`);
    for (const word of wordsOf(text)) {
      if (WHOLE_WORDS.has(word) || others.some((other) => uses.get(other)!.has(word))) continue;
      if (looksLikeTwo(word, counts)) fail(`${where}: "${word}" looks like two words run together`);
    }
  }
  console.log(`${translation}: ${passages.length} passages read, the longest ${longest} characters`);
}

console.log(problems === 0 ? "ALL GOOD" : `${problems} problem(s)`);
Deno.exit(problems === 0 ? 0 : 1);
