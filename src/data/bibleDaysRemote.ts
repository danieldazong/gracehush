import { BIBLE_DAYS_ASKED } from "@/constants/app";
import { BIBLE_DAY_COLUMNS } from "@/data/columns";
import { failed, NO_SESSION, type ReadingWriteResult, type RemoteResult, session } from "@/data/readingRemote";

// The only code that sends a request about bible_days (prompt 59), as marksRemote.ts is for the marks. It reads and writes the date alone;
// the query filters by the user's id as well as relying on row level security (a write's user_id is the token's, by the column's
// default). Nothing here logs more than a table and an error code: never a date, because a date alone says when a person turned to God.

// The newest days, the latest first: enough for any whole year. None at all is an account that has never had one.
export async function selectBibleDays(): Promise<RemoteResult<string[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { data, error, status } = await live.supabase
    .from("bible_days")
    .select(BIBLE_DAY_COLUMNS)
    .eq("user_id", live.userId)
    .order("day", { ascending: false })
    .limit(BIBLE_DAYS_ASKED);
  if (error !== null) return failed("bible_days", status, error);
  return { ok: true, data: data.map((row) => row.day) };
}

// Adds days, and leaves one the server has already as it is. A plain insert of a list would be refused whole for one such day.
export async function insertBibleDays(days: readonly string[]): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase
    .from("bible_days")
    .upsert(
      days.map((day) => ({ day })),
      { onConflict: "user_id,day", ignoreDuplicates: true },
    );
  return error !== null ? failed("bible_days", status, error) : { ok: true };
}
