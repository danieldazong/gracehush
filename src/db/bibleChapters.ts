import { BIBLE_CHAPTERS_KEPT } from "@/constants/app";
import { getDb } from "@/db/database";
import type { BibleBlock } from "@/types";
import { readBlocks } from "@/utils/bible";

// The Bible tab's chapters on this phone (prompt 43, schema version 6): each chapter the person has read, so it opens again
// offline and with no call. The text is the Berean Standard Bible as the server read it, public and never changing, so unlike
// the person's own words it is not sealed. The one read longest ago goes past BIBLE_CHAPTERS_KEPT, and the whole table goes
// with the database at sign-out. Both functions throw when the database cannot be used (a closed one included): the
// repository then goes to the server.

type Row = { blocks_json: string };

// A kept chapter, now the newest read, or null when it is not kept (or what is kept cannot be read).
export async function getKeptChapter(bookId: string, chapter: number): Promise<BibleBlock[] | null> {
  const db = getDb();
  const row = await db.getFirstAsync<Row>(
    "SELECT blocks_json FROM bible_chapters WHERE book_id = ? AND chapter = ?",
    bookId,
    chapter,
  );
  if (row === null) return null;
  let blocks: BibleBlock[] | null = null;
  try {
    blocks = readBlocks(JSON.parse(row.blocks_json));
  } catch {
    // Not JSON: treated as not kept, and the server's copy takes its place.
  }
  if (blocks === null) return null;
  await db.runAsync("UPDATE bible_chapters SET read_at = ? WHERE book_id = ? AND chapter = ?", Date.now(), bookId, chapter);
  return blocks;
}

// Keeps a chapter the server sent, as the newest read, then lets the oldest reads go.
export async function keepChapter(bookId: string, chapter: number, blocks: BibleBlock[]): Promise<void> {
  const db = getDb();
  await db.runAsync(
    "INSERT OR REPLACE INTO bible_chapters (book_id, chapter, blocks_json, read_at) VALUES (?, ?, ?, ?)",
    bookId,
    chapter,
    JSON.stringify(blocks),
    Date.now(),
  );
  await db.runAsync(
    "DELETE FROM bible_chapters WHERE rowid IN (SELECT rowid FROM bible_chapters ORDER BY read_at DESC, rowid DESC LIMIT -1 OFFSET ?)",
    BIBLE_CHAPTERS_KEPT,
  );
}
