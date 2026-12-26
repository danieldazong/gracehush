import { getDb } from "@/db/database";

// The days with the Bible on this phone (prompt 59, schema version 13): dates alone, "2027-03-14", the server's and this phone's
// together. A day is only ever added. Every query binds its values. Everything here throws when the database is not open: the
// repository (data/bibleDaysRepository.ts) treats that as "nothing kept".

export async function listBibleDays(): Promise<string[]> {
  const rows = await getDb().getAllAsync<{ day: string }>("SELECT day FROM bible_days ORDER BY day ASC");
  return rows.map((row) => row.day);
}

// Adds the days that are not there yet, in one statement, and answers which ones were new, the earliest first.
export async function addBibleDays(days: readonly string[]): Promise<string[]> {
  if (days.length === 0) return [];
  const rows = await getDb().getAllAsync<{ day: string }>(
    "INSERT OR IGNORE INTO bible_days (day) SELECT value FROM json_each(?) RETURNING day",
    JSON.stringify(days),
  );
  return rows.map((row) => row.day).sort();
}

// How many there are from one date to another, both included.
export async function countBibleDays(from: string, to: string): Promise<number> {
  const row = await getDb().getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM bible_days WHERE day BETWEEN ? AND ?", from, to);
  return row?.n ?? 0;
}
