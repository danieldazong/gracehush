import { MARK_COLORS, READING_TICKS_PAGE_SIZE } from "@/constants/app";
import { MARK_COLUMNS, type MarkRow } from "@/data/columns";
import { failed, NO_SESSION, type ReadingWriteResult, type RemoteResult, session } from "@/data/readingRemote";
import type { MarkPlace } from "@/db/bibleMarks";
import type { BibleMark } from "@/types";
import { normalizeTimestamp } from "@/utils/timestamp";

// The only code that sends a request about bible_marks (prompt 52), as readingRemote.ts is for the reading plans. It reads with the
// explicit column list of data/columns.ts and writes the five columns the migration grants the app, a verse's whole state at once.
// Every query filters by the user's id as well as relying on row level security (a write's user_id is the token's, by the
// column's default). Nothing here logs more than a table and an error code: never a place, a color or a time.

// A color this version of the app does not know reads as none, and a verse left with nothing by that is not a mark.
const toMark = (row: MarkRow): BibleMark => ({
  book: row.book,
  chapter: row.chapter,
  verse: row.verse,
  color: MARK_COLORS.find((color) => color === row.color) ?? null,
  savedAt: row.saved_at === null ? null : normalizeTimestamp(row.saved_at),
});

// Every verse the person marked, in pages.
export async function selectMarks(): Promise<RemoteResult<BibleMark[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const marks: BibleMark[] = [];
  for (let from = 0; ; from += READING_TICKS_PAGE_SIZE) {
    const { data, error, status } = await live.supabase
      .from("bible_marks")
      .select(MARK_COLUMNS)
      .eq("user_id", live.userId)
      .order("book", { ascending: true })
      .order("chapter", { ascending: true })
      .order("verse", { ascending: true })
      .range(from, from + READING_TICKS_PAGE_SIZE - 1);
    if (error !== null) return failed("bible_marks", status, error);
    marks.push(...data.map(toMark).filter((mark) => mark.color !== null || mark.savedAt !== null));
    if (data.length < READING_TICKS_PAGE_SIZE) return { ok: true, data: marks };
  }
}

// A verse as it is now, made or changed.
export async function upsertMark({ book, chapter, verse, color, savedAt }: BibleMark): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase
    .from("bible_marks")
    .upsert({ book, chapter, verse, color, saved_at: savedAt }, { onConflict: "user_id,book,chapter,verse" });
  return error !== null ? failed("bible_marks", status, error) : { ok: true };
}

// A verse with neither a color nor a save any more.
export async function deleteMark({ book, chapter, verse }: MarkPlace): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase
    .from("bible_marks")
    .delete()
    .eq("book", book)
    .eq("chapter", chapter)
    .eq("verse", verse)
    .eq("user_id", live.userId);
  return error !== null ? failed("bible_marks", status, error) : { ok: true };
}
