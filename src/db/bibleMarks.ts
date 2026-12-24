import { getDb } from "@/db/database";
import type { BibleMark } from "@/types";

// The verses the person highlighted or saved, on this phone (prompt 52, schema version 12), as the server has them with this
// phone's unsent changes on top (db/readingChanges.ts holds those). A place in the Bible, a color and a time: no words, nothing
// sealed. A row is here only while the verse has a color or a save. Every query binds its values. Everything here throws when the
// database is not open: the repository (data/marksRepository.ts) treats that as "nothing kept".

export type MarkPlace = Pick<BibleMark, "book" | "chapter" | "verse">;

type Row = { book: string; chapter: number; verse: number; color: BibleMark["color"]; saved_at: string | null };

const toMark = ({ saved_at, ...row }: Row): BibleMark => ({ ...row, savedAt: saved_at });

export async function listMarks(): Promise<BibleMark[]> {
  const rows = await getDb().getAllAsync<Row>("SELECT book, chapter, verse, color, saved_at FROM bible_marks");
  return rows.map(toMark);
}

export async function listChapterMarks(book: string, chapter: number): Promise<BibleMark[]> {
  const rows = await getDb().getAllAsync<Row>(
    "SELECT book, chapter, verse, color, saved_at FROM bible_marks WHERE book = ? AND chapter = ?",
    book,
    chapter,
  );
  return rows.map(toMark);
}

export async function putMark(mark: BibleMark): Promise<void> {
  await getDb().runAsync(
    "INSERT OR REPLACE INTO bible_marks (book, chapter, verse, color, saved_at) VALUES (?, ?, ?, ?, ?)",
    mark.book,
    mark.chapter,
    mark.verse,
    mark.color,
    mark.savedAt,
  );
}

export async function removeMark({ book, chapter, verse }: MarkPlace): Promise<void> {
  await getDb().runAsync("DELETE FROM bible_marks WHERE book = ? AND chapter = ? AND verse = ?", book, chapter, verse);
}
