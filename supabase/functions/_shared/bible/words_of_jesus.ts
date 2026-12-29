// Where the words of Jesus stand in GraceHush's own Bible text (2026-12-28, the reader's "Jesus' words in red"). The publishers'
// tagged editions mark them (\wj … \wj*): the BSB's own files, and eBible.org's for the KJV and the WEB. The ASV of 1901 marks
// none, so it has no index. This tool reads those marks and the book files of bible-text/ (build_text.ts), and writes, for each
// verse with such words, the length of the verse's text as GraceHush keeps it and the places in it where they begin and end:
//
//   { "translation": "BSB", "books": { "JHN": { "3": { "3": [112, 15, 112] } } } }
//
// Places only, never a word: the app colours the text the server sent, and a verse whose text is not of that length is left
// plain (src/utils/wordsOfJesus.ts). It is run by hand, once per translation, after any rebuild of the text, and never deployed:
//
//   npx --yes deno@2.9.6 run --no-lock --node-modules-dir=none --config supabase/functions/process-entry/deno.json \
//     --allow-read --allow-write supabase/functions/_shared/bible/words_of_jesus.ts BSB published/BSB bible-text \
//     src/constants/wordsOfJesus
//
// It prints counts and places only, and writes nothing when a marked verse cannot be laid over the kept text letter for letter.
import { bookFileName, parseBookFile } from "./bookFile.ts";
import { BSB_BOOKS, type UsfmBookId } from "./books.ts";
import { isBibleTranslation } from "./translations.ts";

const [code, publishedDir, textDir, outDir] = Deno.args;
if (!isBibleTranslation(code) || code === "ASV" || !publishedDir || !textDir || !outDir) {
  console.error("usage: words_of_jesus.ts <BSB|KJV|WEB> <the publisher's folder> <bible-text folder> <out folder>");
  Deno.exit(2);
}

// The tags whose text is a verse's: a paragraph or a line (wherever the two editions differ, the kept text decides below), and
// a word or a phrase within one. Any other tag opens a heading, a name or the file's own.
const LINE = /^(?:p|pc|m|mi|nb|b|lf|d|qr|pi\d?|li\d?|q\d?)$/;
const WORD = /^(?:w|wj|add|nd|qs|bk|k|tl|sc|it|bd)$/;

type Letter = { char: string; ofJesus: boolean };

// Every verse's letters (no whitespace), each with whether it stands inside \wj … \wj*.
function lettersOf(file: string): Map<string, Letter[]> {
  const verses = new Map<string, Letter[]>();
  let text = file.replace(/\\f .*?\\f\*/gs, "").replace(/\\x .*?\\x\*/gs, "");
  if (code !== "BSB") text = text.replace(/\|[^\\]*/g, "");
  let chapter = 0;
  let verse: Letter[] | null = null;
  let taking = false;
  let ofJesus = false;
  const take = (words: string) => {
    if (verse === null || !taking) return;
    for (const char of words.replace(/[\s¶]+/g, "")) verse.push({ char, ofJesus });
  };
  for (const [, tag, closes, words] of text.matchAll(/\\\+?([a-z]+\d?)(\*?)([^\\]*)/g)) {
    if (closes === "*") {
      if (tag === "wj") ofJesus = false;
      take(words);
    } else if (tag === "c") {
      chapter = Number.parseInt(words, 10);
      verse = null;
      taking = false;
      ofJesus = false;
    } else if (tag === "v") {
      verse = [];
      verses.set(`${chapter}:${Number.parseInt(words, 10)}`, verse);
      taking = true;
      take(words.replace(/^\s*\d+/, ""));
    } else if (tag === "wj") {
      ofJesus = true;
      take(words);
    } else if (WORD.test(tag)) {
      take(words);
    } else if (LINE.test(tag)) {
      // A mark ends with its paragraph (USFM); the editions open it again on the next line.
      ofJesus = false;
      taking = verse !== null;
      take(words);
    } else {
      ofJesus = false;
      taking = false;
    }
  }
  return verses;
}

// The kept text's letters laid over the edition's: the same letters in the same order, where the edition may have more (a name
// the kept text leaves out) and never fewer. Null when they cannot be.
function layOver(kept: string, edition: readonly Letter[]): boolean[] | null {
  const marks: boolean[] = [];
  let at = 0;
  for (const char of kept) {
    if (/\s/.test(char)) {
      marks.push(false);
      continue;
    }
    while (at < edition.length && edition[at].char !== char) at += 1;
    if (at === edition.length) return null;
    marks.push(edition[at].ofJesus);
    at += 1;
  }
  return marks;
}

// The places where marked letters begin and end, in UTF-16 units of the kept text; the spaces between marked letters are theirs.
function placesOf(kept: string, marks: readonly boolean[]): number[] {
  const places: number[] = [];
  let unit = 0;
  let start = -1;
  let end = -1;
  let index = 0;
  for (const char of kept) {
    if (!/\s/.test(char)) {
      if (marks[index]) {
        if (start < 0) start = unit;
        end = unit + char.length;
      } else if (start >= 0) {
        places.push(start, end);
        start = -1;
      }
    }
    unit += char.length;
    index += 1;
  }
  if (start >= 0) places.push(start, end);
  return places;
}

const editions = new Map<UsfmBookId, Map<string, Letter[]>>();
for await (const entry of Deno.readDir(publishedDir)) {
  if (!entry.isFile || !/\.usfm$/i.test(entry.name)) continue;
  const file = await Deno.readTextFile(`${publishedDir}/${entry.name}`);
  const id = /\\id (\w{3})/.exec(file)?.[1];
  const book = BSB_BOOKS.find((known) => known.id === id);
  if (book !== undefined) editions.set(book.id, lettersOf(file));
}

const books: Record<string, Record<string, Record<string, number[]>>> = {};
const notLaid: string[] = [];
const inexact: string[] = [];
let versesMarked = 0;
let places = 0;
let lettersMarked = 0;
for (const book of BSB_BOOKS) {
  const edition = editions.get(book.id);
  if (edition === undefined) {
    console.log(`PROBLEM  the publisher's ${book.id} is not in the folder`);
    Deno.exit(1);
  }
  const json = JSON.parse(await Deno.readTextFile(`${textDir}/${bookFileName(code, book.id)}`));
  const chapters = parseBookFile(json, code, book.id);
  if (chapters === null) {
    console.log(`PROBLEM  ${bookFileName(code, book.id)} is not a book file`);
    Deno.exit(1);
  }
  for (const [index, blocks] of chapters.entries()) {
    for (const block of blocks) {
      if (block.type !== "verse") continue;
      const letters = edition.get(`${index + 1}:${block.number}`);
      if (letters === undefined || !letters.some((letter) => letter.ofJesus)) continue;
      const where = `${book.id} ${index + 1}:${block.number}`;
      const marks = layOver(block.text, letters);
      if (marks === null) {
        notLaid.push(where);
        continue;
      }
      if (block.text.replace(/\s+/g, "") !== letters.map((letter) => letter.char).join("")) inexact.push(where);
      const found = placesOf(block.text, marks);
      if (found.length === 0) continue;
      versesMarked += 1;
      places += found.length / 2;
      lettersMarked += marks.filter(Boolean).length;
      ((books[book.id] ??= {})[String(index + 1)] ??= {})[String(block.number)] = [block.text.length, ...found];
    }
  }
}

const inBooks = Object.entries(books).map(([id, chapters]) =>
  `${id} ${Object.values(chapters).reduce((sum, verses) => sum + Object.keys(verses).length, 0)}`
);
console.log(`${code}: ${versesMarked} verses with words of Jesus, ${places} places, ${lettersMarked} letters`);
console.log(`by book: ${inBooks.join(", ")}`);
console.log(
  `laid over the kept text with letters to spare (a name beside the verse): ${inexact.length} ${
    inexact.slice(0, 12).join(", ")
  }`,
);
if (notLaid.length > 0) {
  console.log(
    `${notLaid.length} marked verse(s) are not the kept text, letter for letter: ${notLaid.slice(0, 20).join(", ")}`,
  );
  console.log("nothing written");
  Deno.exit(1);
}
await Deno.mkdir(outDir, { recursive: true });
const out = `${JSON.stringify({ translation: code, books })}\n`;
await Deno.writeTextFile(`${outDir}/${code}.json`, out);
console.log(`${outDir}/${code}.json: ${new TextEncoder().encode(out).length} bytes`);
