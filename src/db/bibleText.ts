import { Directory, File, Paths } from "expo-file-system";
import * as SQLite from "expo-sqlite";

import { BIBLE_SEARCH_LIMIT } from "@/constants/app";
import { BIBLE_BOOKS } from "@/constants/bibleBooks";
import type { BibleBlock, BibleTranslation } from "@/types";
import { bibleBook, bookIndex } from "@/utils/bible";
import { BOOK_PLACES, CHAPTER_PLACES, KNOWN_PLACES, type SearchWord, verseQuery } from "@/utils/bibleSearch";

// The whole Bible on the phone (prompt 53): one SQLite file for each translation the person searched or kept, in
// Paths.cache/bible/ ("KJV.db"), with every chapter's blocks and an index of the verses' words. It is never the person's own
// database (db/database.ts): that one has a single connection, and a long write here would take in whatever else is saved
// meanwhile. The text is public and can be fetched again, so it sits in the caches folder, which iOS may empty when the phone is
// almost full, and out of the iCloud backup.
//
// Whether the Bible is kept is read from the file, never from a saved flag, and a question never makes the file. Whatever goes
// wrong in a question means "not kept": the file is closed and deleted, and reading goes on to the chapters kept in the person's
// database and to the server (data/bibleRepository.ts). SQLite's own journal stays (no WAL): a second file left behind by an
// emptied folder could bring half a Bible back. Sign-out deletes the folder, because a file's name says which translation the
// person chose. Nothing here logs.

const FOLDER = "bible";

// One row a block, in the chapter's order: id = the book's order * 1000000 + the chapter * 1000 + its place in the chapter. A verse has
// its number; a heading has text alone; a paragraph break has neither. The index holds each verse's words only (contentless).
const TABLES = `
  CREATE TABLE IF NOT EXISTS bible_books (book_id TEXT PRIMARY KEY NOT NULL, version TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS bible_text (id INTEGER PRIMARY KEY NOT NULL, verse INTEGER, poetic INTEGER, text TEXT);
  CREATE VIRTUAL TABLE IF NOT EXISTS bible_search USING fts5(words, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2');
`;

// The book's file as it came, read by SQLite itself: JavaScript never parses it.
const IS_THE_BOOK = `
  SELECT json_extract(file, '$.translation') = ? AND json_extract(file, '$.book') = ? AND json_array_length(file, '$.chapters') = ? AS right
  FROM (SELECT ? AS file)`;
const ADD_TEXT = `
  INSERT INTO bible_text (id, verse, poetic, text)
    SELECT ? + json_extract(c.value, '$.chapter') * ${CHAPTER_PLACES} + b.key,
      json_extract(b.value, '$.number'), json_extract(b.value, '$.poetic'), json_extract(b.value, '$.text')
    FROM json_each(?, '$.chapters') c, json_each(c.value, '$.blocks') b`;
// A verse's words without apostrophes, with "æ" as "ae", and, where it has a hyphen, the same words once more with the hyphens gone, so
// "bethlehem" finds "Beth-lehem".
const PLAIN = "replace(replace(replace(text, '’', ''), 'æ', 'ae'), 'Æ', 'Ae')";
const ADD_WORDS = `
  INSERT INTO bible_search (rowid, words)
    SELECT id, iif(instr(text, '-'), ${PLAIN} || ' ' || replace(${PLAIN}, '-', ''), ${PLAIN})
    FROM bible_text WHERE id BETWEEN ? AND ? AND verse IS NOT NULL`;

const databases = new Map<BibleTranslation, SQLite.SQLiteDatabase>();
// Raised by clearBibleText (sign-out): what was asked for before it, a book that arrives afterwards included, is dropped.
let era = 0;

// One thing at a time, so a question never sees half a book and a file is never closed under one. A question goes before the books
// that wait to be stored: nobody who reads or searches waits for more than the book being written.
type Job = () => Promise<void>;
const questions: Job[] = [];
const books: Job[] = [];
let working = false;

async function work(): Promise<void> {
  if (working) return;
  working = true;
  for (let job = questions.shift() ?? books.shift(); job !== undefined; job = questions.shift() ?? books.shift()) await job();
  working = false;
}

function inTurn<T>(line: Job[], task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    line.push(() => task().then(resolve, reject));
    void work();
  });
}

const folder = (): Directory => new Directory(Paths.cache, FOLDER);
const fileName = (translation: BibleTranslation): string => `${translation}.db`;

async function open(translation: BibleTranslation): Promise<SQLite.SQLiteDatabase> {
  const kept = databases.get(translation);
  if (kept !== undefined) return kept;
  const db = await SQLite.openDatabaseAsync(fileName(translation), {}, folder().uri);
  databases.set(translation, db);
  return db;
}

async function drop(translation: BibleTranslation): Promise<void> {
  const db = databases.get(translation);
  databases.delete(translation);
  await db?.closeAsync().catch(() => undefined);
  await SQLite.deleteDatabaseAsync(fileName(translation), folder().uri).catch(() => undefined);
}

// Asks the translation's file; `otherwise` when there is none, or when it cannot be read (it is then deleted).
function ask<T>(translation: BibleTranslation, otherwise: T, question: (db: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const asked = era;
  return inTurn(questions, async () => {
    if (asked !== era) return otherwise;
    try {
      if (!databases.has(translation) && !new File(folder(), fileName(translation)).exists) return otherwise;
      return await question(await open(translation));
    } catch {
      await drop(translation);
      return otherwise;
    }
  });
}

const placesOf = (bookId: string): [low: number, high: number] => {
  const low = (bookIndex(bookId) + 1) * BOOK_PLACES;
  return [low, low + BOOK_PLACES - 1];
};

// Stores a book's file (`json`, as it came) in place of the one kept, or leaves the kept one whole and throws: a file that is not
// this book in this translation, or a phone with no room left. After a sign-out it stores nothing.
export function keepBook(translation: BibleTranslation, bookId: string, version: string, json: string): Promise<void> {
  const asked = era;
  const [low, high] = placesOf(bookId);
  return inTurn(books, async () => {
    if (asked !== era) return;
    const db = await open(translation);
    await db.execAsync(TABLES);
    const answer = await db.getFirstAsync<{ right: number | null }>(IS_THE_BOOK, translation, bookId, bibleBook(bookId)?.chapters ?? 0, json);
    if (answer?.right !== 1) throw new Error("not the book asked for");
    await db.withTransactionAsync(async () => {
      await db.runAsync("DELETE FROM bible_books WHERE book_id = ?", bookId);
      await db.runAsync("DELETE FROM bible_search WHERE rowid BETWEEN ? AND ?", low, high);
      await db.runAsync("DELETE FROM bible_text WHERE id BETWEEN ? AND ?", low, high);
      await db.runAsync(ADD_TEXT, low, json);
      await db.runAsync(ADD_WORDS, low, high);
      await db.runAsync("INSERT INTO bible_books (book_id, version) VALUES (?, ?)", bookId, version);
    });
  });
}

// The books kept in a translation, each with the version it was stored in. None when nothing is kept.
export function keptBooks(translation: BibleTranslation): Promise<ReadonlyMap<string, string>> {
  return ask<ReadonlyMap<string, string>>(translation, new Map(), async (db) => {
    const rows = await db.getAllAsync<{ book_id: string; version: string }>("SELECT book_id, version FROM bible_books");
    return new Map(rows.map((row) => [row.book_id, row.version]));
  });
}

type BlockRow = { verse: number | null; poetic: number | null; text: string | null };

function toBlock({ verse, poetic, text }: BlockRow): BibleBlock {
  if (verse !== null) return { type: "verse", number: verse, text: text ?? "", poetic: poetic === 1 };
  return text !== null ? { type: "heading", text } : { type: "paragraph" };
}

// A chapter's blocks exactly as its book's file has them, or null when the chapter is not kept.
export function readBookChapter(translation: BibleTranslation, bookId: string, chapter: number): Promise<BibleBlock[] | null> {
  const low = placesOf(bookId)[0] + chapter * CHAPTER_PLACES;
  return ask<BibleBlock[] | null>(translation, null, async (db) => {
    const rows = await db.getAllAsync<BlockRow>(
      "SELECT verse, poetic, text FROM bible_text WHERE id BETWEEN ? AND ? ORDER BY id",
      low,
      low + CHAPTER_PLACES - 1,
    );
    return rows.some((row) => row.verse !== null) ? rows.map(toBlock) : null;
  });
}

export type FoundVerse = { bookId: string; chapter: number; verse: number; text: string };
export type FoundVerses = {
  // "all": every word is in each verse; "some": no verse has them all, and these have the most of them.
  how: "all" | "some";
  verses: FoundVerse[];
  // More were found than are listed.
  more: boolean;
  // The words the verses were found by, to mark them in their text.
  words: SearchWord[];
};

const NO_VERSES: FoundVerses = { how: "all", verses: [], more: false, words: [] };

type FoundRow = { id: number; verse: number; text: string };

const HAS = "(s.rowid IN (SELECT rowid FROM bible_search WHERE bible_search MATCH ?))";
const KNOWN = `((t.id / ${CHAPTER_PLACES}) * ${CHAPTER_PLACES} + t.verse IN (SELECT value FROM json_each(?)))`;
const find = (first: string): string =>
  `SELECT t.id, t.verse, t.text FROM bible_search s JOIN bible_text t ON t.id = s.rowid
   WHERE s.bible_search MATCH ? ORDER BY ${first}, ${KNOWN} DESC, rank LIMIT ${BIBLE_SEARCH_LIMIT + 1}`;

const toVerse = ({ id, verse, text }: FoundRow): FoundVerse => ({
  bookId: BIBLE_BOOKS[Math.floor(id / BOOK_PLACES) - 1].id,
  chapter: Math.floor((id % BOOK_PLACES) / CHAPTER_PLACES),
  verse,
  text,
});

// The verses a text finds (utils/bibleSearch.ts says how it is read): the ones with the exact phrase first, then those with every word
// whole, then the rest, and among them a verse of the verse of the day's calendar before the others. With no verse that has every
// word, the ones that have the most of them. Null when the translation is not kept.
export function searchVerses(translation: BibleTranslation, text: string): Promise<FoundVerses | null> {
  const query = verseQuery(text);
  if (query === null) return Promise.resolve(NO_VERSES);
  const { all, some } = query;
  return ask<FoundVerses | null>(translation, null, async (db) => {
    const list = (how: FoundVerses["how"], rows: FoundRow[], words: SearchWord[]): FoundVerses => ({
      how,
      verses: rows.slice(0, BIBLE_SEARCH_LIMIT).map(toVerse),
      more: rows.length > BIBLE_SEARCH_LIMIT,
      words,
    });
    const every = await db.getAllAsync<FoundRow>(find(`${HAS} DESC, ${HAS} DESC`), all.match, all.phrase, all.whole, KNOWN_PLACES);
    if (every.length > 0 || some === null) return list("all", every, all.words);
    const count = some.each.map(() => HAS).join(" + ");
    return list("some", await db.getAllAsync<FoundRow>(find(`${count} DESC`), some.match, ...some.each, KNOWN_PLACES), some.words);
  });
}

// Sign-out and account deletion: every translation goes, after the one thing being done now. It never throws.
export async function clearBibleText(): Promise<void> {
  era += 1;
  await inTurn(questions, async () => {
    for (const db of databases.values()) await db.closeAsync().catch(() => undefined);
    databases.clear();
    const kept = folder();
    if (kept.exists) kept.delete();
  }).catch(() => undefined);
}
