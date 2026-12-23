import type { BibleTranslation } from "../../process-entry/contracts.ts";
import { BSB_BOOKS, resolveBook, type UsfmBookId } from "./books.ts";

// Each translation's own text, from its publisher (2026-12-23). The Bible service makes its text from the publishers' tagged
// editions and leaves small faults in it. It loses the space beside a tagged word in the words of Jesus ("I am the vineand you
// are the branches", John 15:5; "said to him,“Rabbi", John 3:2 in the WEB). It breaks a line of poetry where a footnote stood in
// it ("my Redeemer" / "lives,", Job 19:25). It runs a name that is no part of a verse into the verse ("forsake me not utterly.
// ב BETH.", Psalm 119:8 in the ASV). No rule can tell "vineand" from a word, so nothing is guessed. Each publisher gives the same
// text in two files, and each is the authority on one thing:
//
//   - the plain text, one verse a line: the spaces between the words;
//   - the tagged edition, which has the service's letters and marks: where a line begins, and what is a name and no verse.
//
// The BSB's are its publisher's own (bsb.txt and {book}.usfm); the WEB's, the KJV's and the ASV's are eBible.org's. Only
// whitespace changes, and only what is no part of the verse goes: such a name, and the two single quotes that the BSB's tagged
// edition alone sets where a chapter ends inside a speech ("of its own.’’", Matthew 6:34). A verse that is not the publisher's,
// letter for letter, is refused, and the build then writes nothing; the few that a publisher has corrected since are named
// (CORRECTED_SINCE). build_text.ts and sweep_check.ts use this; nothing deployed imports it.

// A name that the tagged edition sets before, inside or after a verse, and that is none of its words: a psalm's title, the
// Hebrew letter over a part of Psalm 119, who speaks in the Song of Songs. `at` is its place among the verse's characters.
export type Name = { at: number; text: string };

// One verse as the publisher gives it: its plain text, the tagged edition's characters with no whitespace, the places among
// them where a line begins, and the names beside them.
export type PublishedVerse = {
  plain: string;
  marks: string;
  lines: ReadonlySet<number>;
  names: readonly Name[];
};

// Every verse with words, by "JHN 15:5".
export type Published = ReadonlyMap<string, PublishedVerse>;

type TaggedVerse = { marks: string; lines: Set<number>; names: Name[] };

// Verses whose publisher has corrected its own words or quotes since the service took its copy (eBible.org's WEB of 2026-12-21:
// "Terror and dread falls on them" is "fall" now, Exodus 15:16). They take the publisher's words (the owner, 2026-12-23). Any
// other verse that differs stops the build, so that a person reads it before it is named here.
export const CORRECTED_SINCE: Readonly<Record<BibleTranslation, readonly string[]>> = {
  BSB: [],
  KJV: [],
  WEB: ["EXO 15:13", "EXO 15:16", "EXO 35:23", "MAL 2:9", "MAL 2:13", "MAL 2:14", "MAL 2:16"],
  ASV: [],
};

export function verseKey(book: UsfmBookId, chapter: number, verse: number): string {
  return `${book} ${chapter}:${verse}`;
}

// ------------------------------------------------------------------ the BSB's files

// The plain file: "John 15:5", a tab and the text. Its first lines (a title, the licence) are no verses. The sixteen verses the
// BSB leaves out have nothing after their tab, and no place in the tagged edition.
function parsePlain(file: string): Map<string, string> {
  const verses = new Map<string, string>();
  for (const line of file.split(/\r?\n/)) {
    const match = /^(.+) (\d+):(\d+)\t(.*)$/.exec(line);
    const book = match === null ? null : resolveBook(match[1]);
    if (match === null || book === null) continue;
    verses.set(verseKey(book.id, Number(match[2]), Number(match[3])), match[4]);
  }
  return verses;
}

// The tags that open a line of verse text: a paragraph, a line of poetry or of a list, a blank line, a psalm's title. A line with
// any other tag is a heading, a cross-reference or the file's own.
const VERSE_LINE = /^\\(?:p|pc|lf|b|d|qr|q[12]|li[12]) /;

function parseTagged(book: UsfmBookId, file: string): Map<string, TaggedVerse> {
  const verses = new Map<string, TaggedVerse>();
  let chapter = 0;
  let verse: TaggedVerse | null = null;
  for (const line of file.replace(/\\f .*?\\f\*/gs, "").split(/\r?\n/)) {
    const opened = /^\\c (\d+)/.exec(line);
    if (opened !== null) {
      chapter = Number(opened[1]);
      verse = null;
    }
    if (!VERSE_LINE.test(line)) continue;
    verse?.lines.add(verse.marks.length);
    for (const part of line.split(/(?=\\v \d+ )/)) {
      const number = /^\\v (\d+) /.exec(part);
      if (number !== null) {
        verse = { marks: "", lines: new Set(), names: [] };
        verses.set(verseKey(book, chapter, Number(number[1])), verse);
      }
      const words = number === null ? part : part.slice(number[0].length);
      if (verse !== null) verse.marks += words.replace(/\\[a-z]+\d?\*?/g, "").replace(/\s+/g, "");
    }
  }
  return verses;
}

// The verses both files have.
export function parsePublished(plain: string, tagged: ReadonlyMap<UsfmBookId, string>): Published {
  const lines = new Map([...tagged].flatMap(([book, file]) => [...parseTagged(book, file)]));
  const verses = new Map<string, PublishedVerse>();
  for (const [key, text] of parsePlain(plain)) {
    const verse = lines.get(key);
    if (verse !== undefined) verses.set(key, { plain: text, ...verse });
  }
  return verses;
}

// ------------------------------------------------------------------ eBible.org's files

// The plain file: "PSA 3:1 A Psalm by David, …". Its books are in the Bible's order and some have codes of its own (SOL, EZE,
// JOH), so a book is known by its place. The paragraph signs and the brackets around added words are this file's.
function parseEbiblePlain(file: string): Map<string, string> {
  const verses = new Map<string, string>();
  const codes: string[] = [];
  for (const line of file.split(/\r?\n/)) {
    const match = /^\uFEFF?(\w{3}) (\d+):(\d+) (.*)$/.exec(line);
    if (match === null) continue;
    if (!codes.includes(match[1])) codes.push(match[1]);
    const book = BSB_BOOKS[codes.indexOf(match[1])];
    if (book === undefined) continue;
    verses.set(verseKey(book.id, Number(match[2]), Number(match[3])), match[4].replace(/[¶[\]]/g, ""));
  }
  return verses;
}

// The tags that open a line of verse text, and the tags of a word or a phrase within a line. A name has a tag of its own: a
// psalm's title (\d, which is also the WEB's tag for the letters of Psalm 119), a letter (\qc in the ASV), a speaker (\sp). What
// any other tag opens is a heading or the file's own.
const EBIBLE_LINE = /^(?:p|m|mi|nb|b|pi1|li1|q[123])$/;
const EBIBLE_WORD = /^(?:w|wj|add|nd|qs|bk|k|tl|sc|it|bd)$/;
const EBIBLE_NAME = /^(?:d|qc|sp)$/;

function parseEbibleTagged(book: UsfmBookId, file: string): Map<string, TaggedVerse> {
  const verses = new Map<string, TaggedVerse>();
  let chapter = 0;
  let verse: TaggedVerse | null = null;
  // The names before the chapter's first verse, which are that verse's.
  let over: Name[] = [];
  let add: (words: string) => void = () => {};
  // The KJV's paragraph signs are in this edition too, and are none of the verse (helloao.ts).
  const ofVerse = (words: string) => {
    if (verse !== null) verse.marks += words.replace(/[\s¶]+/g, "");
  };
  const text = file.replace(/\\([fx]) .*?\\\1\*/gs, "").replace(/\|[^\\]*/g, "");
  for (const [, tag, words] of text.matchAll(/\\\+?([a-z]+\d?)\*?([^\\]*)/g)) {
    if (tag === "c") {
      chapter = Number.parseInt(words, 10);
      verse = null;
      over = [];
      add = () => {};
    } else if (tag === "v") {
      const number = Number.parseInt(words, 10);
      verse = { marks: "", lines: new Set(), names: over };
      over = [];
      verses.set(verseKey(book, chapter, number), verse);
      add = ofVerse;
      add(words.replace(/^\s*\d+/, ""));
    } else if (EBIBLE_LINE.test(tag) || (tag === "d" && verse !== null && !(book === "PSA" && chapter === 119))) {
      // A \d after a verse is its last line, words of the Bible (Habakkuk 3:19 in the ASV).
      const open: TaggedVerse | null = verse;
      open?.lines.add(open.marks.length);
      add = ofVerse;
      add(words);
    } else if (EBIBLE_NAME.test(tag)) {
      const beside: TaggedVerse | null = verse;
      const name = { at: beside?.marks.length ?? 0, text: "" };
      (beside?.names ?? over).push(name);
      add = (more) => name.text += more;
      add(words);
    } else if (EBIBLE_WORD.test(tag)) {
      add(words);
    } else {
      add = () => {};
    }
  }
  for (const { names } of verses.values()) {
    for (const name of names) name.text = name.text.replace(/\s+/g, " ").trim();
  }
  return verses;
}

// The verses with words that both files have. The plain file runs some names into its verses too (a psalm's title into its
// verse 1; the WEB's letters and speakers), so they are taken out of it first.
export function parseEbible(plain: string, tagged: ReadonlyMap<UsfmBookId, string>): Published {
  const editions = new Map([...tagged].flatMap(([book, file]) => [...parseEbibleTagged(book, file)]));
  const verses = new Map<string, PublishedVerse>();
  for (const [key, text] of parseEbiblePlain(plain)) {
    const verse = editions.get(key);
    if (verse === undefined || verse.marks === "") continue;
    const words = pieces(text);
    takeNames(words, verse);
    verses.set(key, { plain: words.map(({ gap, char }) => gap + char).join("").trim(), ...verse });
  }
  return verses;
}

// ------------------------------------------------------------------ a verse against its publisher

// The publisher's files in a folder on this machine (build_text.ts says where they come from): the BSB's bsb.txt and 66
// {book}.usfm; for the others eBible.org's {id}_vpl.txt and the .usfm files of its tagged edition, each naming its book.
export async function readPublished(translation: BibleTranslation, folder: string): Promise<Published> {
  const tagged = new Map<UsfmBookId, string>();
  if (translation === "BSB") {
    for (const { id } of BSB_BOOKS) tagged.set(id, await Deno.readTextFile(`${folder}/${id}.usfm`));
    return parsePublished(await Deno.readTextFile(`${folder}/bsb.txt`), tagged);
  }
  let plain = "";
  for await (const { name } of Deno.readDir(folder)) {
    if (name.endsWith("_vpl.txt")) plain = await Deno.readTextFile(`${folder}/${name}`);
    if (!name.endsWith(".usfm")) continue;
    const file = await Deno.readTextFile(`${folder}/${name}`);
    const book = BSB_BOOKS.find(({ id }) => id === /^\uFEFF?\\id (\w{3})/.exec(file)?.[1]);
    if (book !== undefined) tagged.set(book.id, file);
  }
  return parseEbible(plain, tagged);
}

type Piece = { char: string; gap: "" | " " | "\n" };

// The characters of a text that are not whitespace, each with the whitespace before it.
function pieces(text: string): Piece[] {
  const found: Piece[] = [];
  let gap: Piece["gap"] = "";
  for (const char of text) {
    if (/\s/.test(char)) {
      gap = gap === "\n" || char === "\n" ? "\n" : " ";
    } else {
      found.push({ char, gap });
      gap = "";
    }
  }
  return found;
}

const lettersOf = (found: readonly Piece[]) => found.map(({ char }) => char).join("");

// Takes out of a verse the names that were run into it, each only where the tagged edition sets it, and says which they were. A
// verse that has the edition's letters already has none.
function takeNames(found: Piece[], { marks, names }: TaggedVerse | PublishedVerse): Name[] {
  if (lettersOf(found) === marks) return [];
  return names.filter(({ at, text }) => {
    const name = lettersOf(pieces(text));
    if (name === "" || lettersOf(found.slice(at, at + name.length)) !== name) return false;
    found.splice(at, name.length);
    return true;
  });
}

// The names the service ran into a verse.
export function namesIn(text: string, published: PublishedVerse): Name[] {
  return takeNames(pieces(text), published);
}

// A verse in its publisher's own words, for one corrected since the service took its copy: the plain text, with a line break where
// the tagged edition begins a line. Null when the publisher's two files do not say the same.
export function ownWords({ plain, marks, lines }: PublishedVerse): string | null {
  const words = pieces(plain);
  if (lettersOf(words) !== marks) return null;
  return words.map(({ char, gap }, index) => (index > 0 && lines.has(index) ? "\n" : gap) + char).join("");
}

// The service's verse as its publisher has it: with the publisher's spacing, and without a name that was run into it or the
// closing quotes that only the BSB's tagged edition sets. Null when it is not the publisher's verse, letter for letter. A line
// break stays where the tagged edition begins a line. Everywhere else two characters stand as far apart as in the plain text.
// Beside a mark that only the tagged edition prints (the brackets around words some manuscripts lack, an ellipsis) there is no
// plain text to follow, and the service's own spacing stays.
export function respace(text: string, published: PublishedVerse): string | null {
  const ours = pieces(text);
  takeNames(ours, published);
  const plain = pieces(published.plain);
  if (lettersOf(ours) !== published.marks) return null;
  let spaced = "";
  let next = 0; // the plain text's next character
  let beside = false; // whether the character just written is the plain text's too
  for (const [index, { char, gap }] of ours.entries()) {
    const shared = plain[next]?.char === char;
    if (!shared && /[\p{L}\p{N}]/u.test(char)) return null;
    if (gap === "\n" && published.lines.has(index)) spaced += "\n";
    else if (shared && beside) spaced += plain[next].gap;
    else if (gap !== "") spaced += " ";
    spaced += char;
    if (shared) next += 1;
    beside = shared;
  }
  if (next !== plain.length) return null;
  return published.plain.endsWith("’’") ? spaced.trim() : spaced.trim().replace(/’’$/, "");
}
