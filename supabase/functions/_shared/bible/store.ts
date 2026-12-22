import type { BibleBlock, BibleTranslation } from "../../process-entry/contracts.ts";
import { createAdmin } from "../admin.ts";
import { BIBLE_TEXT_BUCKET, bookFileName, parseBookFile, versesOf } from "./bookFile.ts";
import { bookById, type UsfmBookId } from "./books.ts";
import type { VerseText } from "./helloao.ts";

// The one reader of the Bible on the server (prompt 43b). Every word of Scripture GraceHush shows or speaks is read here, from
// the four public-domain translations GraceHush keeps in its private bible-text bucket, one file per book per translation
// (bookFile.ts). Nothing reads an outside Bible service at run time.
//
// A book's file is downloaded once per instance with the service role (the app has no way into the bucket), checked strictly
// (parseBookFile), and kept parsed: up to BOOKS_KEPT books, the one used longest ago going first. A missing file, a failed
// download (after one retry) or a broken file is UNAVAILABLE, and nothing of it is kept, so the next read tries again; a
// chapter the book does not have is NOT_FOUND. The text is public and never changes, so it is the same for everyone.
//
// For this machine only, setBibleSource(folder) reads the built files from a local folder instead (process-entry/live_check.ts
// and the two evaluations). Nothing deployed calls it, and no setting switches it.

export const BOOKS_KEPT = 16;

// Shortened by the tests.
export const storeTiming = { downloadTimeoutMs: 5_000, retryDelayMs: 300 };

export type BlocksRead =
  | { ok: true; blocks: BibleBlock[]; cached: boolean }
  | { ok: false; kind: "NOT_FOUND" | "UNAVAILABLE" };

export type VersesRead =
  | { ok: true; verses: ReadonlyMap<number, VerseText> }
  | { ok: false; kind: "NOT_FOUND" | "UNAVAILABLE" };

type Book = { chapters: BibleBlock[][]; verses: Map<number, ReadonlyMap<number, VerseText>> };

const books = new Map<string, Book>();
// A book being read: a second read of it waits for the same download.
const reading = new Map<string, Promise<Book | null>>();
let localFolder: string | null = null;

// The tests' and this machine's: forgets every book kept.
export function clearBibleStore(): void {
  books.clear();
  reading.clear();
}

// This machine only: read the built files from `folder` (null: the bucket again).
export function setBibleSource(folder: string | null): void {
  localFolder = folder;
  clearBibleStore();
}

type StorageFailure = { message?: unknown; statusCode?: unknown; status?: unknown } | null;

// Storage answers a file that is not there as an error with 404 (or a "not found" message): no second try helps.
function isMissing(error: StorageFailure): boolean {
  if (error === null) return false;
  const code = String(error.statusCode ?? error.status ?? "");
  return code === "404" || (typeof error.message === "string" && /not.?found/i.test(error.message));
}

type Attempt = { kind: "bytes"; bytes: Uint8Array } | { kind: "missing" } | { kind: "retry" };

async function downloadOnce(name: string): Promise<Attempt> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Attempt>((resolve) => {
    timer = setTimeout(() => resolve({ kind: "retry" }), storeTiming.downloadTimeoutMs);
  });
  const download = (async (): Promise<Attempt> => {
    try {
      const { data, error } = await createAdmin().storage.from(BIBLE_TEXT_BUCKET).download(name);
      if (error !== null || data === null) {
        return isMissing(error as StorageFailure) ? { kind: "missing" } : { kind: "retry" };
      }
      return { kind: "bytes", bytes: new Uint8Array(await data.arrayBuffer()) };
    } catch {
      return { kind: "retry" };
    }
  })();
  try {
    return await Promise.race([download, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function readLocal(name: string, folder: string): Promise<Uint8Array | null> {
  try {
    return await Deno.readFile(`${folder}/${name}`);
  } catch {
    return null;
  }
}

async function loadBook(translation: BibleTranslation, book: UsfmBookId): Promise<Book | null> {
  const name = bookFileName(translation, book);
  let bytes: Uint8Array | null = null;
  if (localFolder !== null) {
    bytes = await readLocal(name, localFolder);
  } else {
    let attempt = await downloadOnce(name);
    if (attempt.kind === "retry") {
      await new Promise((resolve) => setTimeout(resolve, storeTiming.retryDelayMs));
      attempt = await downloadOnce(name);
    }
    if (attempt.kind === "bytes") bytes = attempt.bytes;
  }
  if (bytes === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  const chapters = parseBookFile(json, translation, book);
  return chapters === null ? null : { chapters, verses: new Map() };
}

// A book, kept or read now: `cached` says whether this instance already held it.
async function bookOf(
  translation: BibleTranslation,
  book: UsfmBookId,
): Promise<{ book: Book; cached: boolean } | null> {
  const key = `${translation}/${book}`;
  const kept = books.get(key);
  if (kept !== undefined) {
    books.delete(key);
    books.set(key, kept);
    return { book: kept, cached: true };
  }
  let read = reading.get(key);
  if (read === undefined) {
    read = loadBook(translation, book).finally(() => reading.delete(key));
    reading.set(key, read);
  }
  const loaded = await read;
  if (loaded === null) return null;
  books.delete(key);
  books.set(key, loaded);
  while (books.size > BOOKS_KEPT) {
    const oldest = books.keys().next().value;
    if (oldest === undefined) break;
    books.delete(oldest);
  }
  return { book: loaded, cached: false };
}

function chapterOf(bookId: UsfmBookId, chapter: number): boolean {
  const count = bookById(bookId)?.chapters ?? 0;
  return Number.isInteger(chapter) && chapter >= 1 && chapter <= count;
}

// A chapter's blocks as the reader shows them (read-bible, read-bible-audio).
export async function readBlocks(
  translation: BibleTranslation,
  bookId: UsfmBookId,
  chapter: number,
): Promise<BlocksRead> {
  if (!chapterOf(bookId, chapter)) return { ok: false, kind: "NOT_FOUND" };
  const found = await bookOf(translation, bookId);
  if (found === null) return { ok: false, kind: "UNAVAILABLE" };
  return { ok: true, blocks: found.book.chapters[chapter - 1], cached: found.cached };
}

// A chapter's verses, taken from its verse blocks (bookFile.ts versesOf), for passages (hydrate.ts).
export async function readVerses(
  translation: BibleTranslation,
  bookId: UsfmBookId,
  chapter: number,
): Promise<VersesRead> {
  if (!chapterOf(bookId, chapter)) return { ok: false, kind: "NOT_FOUND" };
  const found = await bookOf(translation, bookId);
  if (found === null) return { ok: false, kind: "UNAVAILABLE" };
  let verses = found.book.verses.get(chapter);
  if (verses === undefined) {
    verses = versesOf(found.book.chapters[chapter - 1]);
    found.book.verses.set(chapter, verses);
  }
  return { ok: true, verses };
}
