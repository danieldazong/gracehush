import { PRAYERS_LIMIT } from "@/constants/app";
import { copy } from "@/constants/copy";
import {
  AFFIRMATION_COLUMNS,
  ENTRY_COLUMNS,
  HEAVY_MARK_COLUMNS,
  type AffirmationRow,
  type EntryRow,
  type HeavyMarkRow,
  type PrayerPatch,
} from "@/data/columns";
import { getSupabase, getSupabaseUserId } from "@/services/supabaseClient";
import type { RepoResult } from "@/types";
import { describeFailure, NO_SESSION_CODE, toFailureCode } from "@/utils/supabaseErrors";
import { normalizeTimestamp } from "@/utils/timestamp";

// The only code that sends a request about journal_entries and daily_affirmations (step 25), as profileRemote.ts is for
// users_profile. It reads with the explicit column lists of data/columns.ts and writes only what the migration grants the app:
// is_favorite, and the prayer columns (step 29). Every query filters by the user's id as well as relying on row level security.
// Nothing here logs more than a table and an error code.

// The statuses the Journal lists. A failed entry is not listed: the phone that made it keeps it as a card of its own until it
// is prepared, and a refused or deleted one is no reflection (step 25). Prompt 44 (one entry, two views): a saved entry of the
// person's own (`prayer`) is listed with the reflections, on Prayers or not, and so is one being saved or reflected.
const LISTED_STATUSES = ["ready", "processing", "prayer"];

// The statuses a prayer can be listed in (prompt 42): a reflection, a saved prayer, and one being saved or reflected (the
// mapper's toPrayer keeps a processing row only when it has its day).
const PRAYER_STATUSES = ["ready", "prayer", "processing"];

let lastError: string | null = null;

// For the dev panel's Supabase check: the table and code of the last failure, or null after a success.
export function getLastEntriesError(): string | null {
  return lastError;
}

function unauthorized(message: string): RepoResult<never> {
  lastError = "no session";
  return { ok: false, code: "UNAUTHORIZED", message };
}

function fail(
  table: string,
  status: number,
  error: { message?: string | null; code?: string | null },
  message: string,
): RepoResult<never> {
  lastError = describeFailure(table, status, error);
  if (__DEV__) {
    // Only the table and the code, never a message, a row, a token or an id.
    console.warn(`[supabase] ${lastError}`);
  }
  return { ok: false, code: toFailureCode(status, error), message };
}

export type EntryRows = {
  // The page, with its times in the form the app keeps (utils/timestamp.ts).
  rows: EntryRow[];
  // The created_at to ask the next page from, exactly as the server wrote it (microseconds and all: PostgREST compares them), or
  // null when there is no row older than this page (the page was asked for one row more than it holds).
  nextCursor: string | null;
  // How many entries the Journal lists in all. Known for the first page only: a later page counts only what is older.
  total: number | null;
};

// The times of a row in the form the app keeps them. The rest of the row is untouched.
function withCanonicalTimes(row: EntryRow): EntryRow {
  return {
    ...row,
    created_at: normalizeTimestamp(row.created_at),
    updated_at: normalizeTimestamp(row.updated_at),
    prayed_at: row.prayed_at === null ? null : normalizeTimestamp(row.prayed_at),
    answered_at: row.answered_at === null ? null : normalizeTimestamp(row.answered_at),
  };
}

// One page of the Journal, newest first. `cursor` is the created_at of the last row of the page before, or null for the first.
export async function selectEntriesPage(cursor: string | null, limit: number): Promise<RepoResult<EntryRows>> {
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  if (supabase === null || userId === null) return unauthorized(copy.journal.error.message);
  let query = supabase
    .from("journal_entries")
    .select(ENTRY_COLUMNS, { count: "exact" })
    .eq("user_id", userId)
    .in("processing_status", LISTED_STATUSES)
    .order("created_at", { ascending: false });
  if (cursor !== null) query = query.lt("created_at", cursor);
  const { data, error, status, count } = await query.limit(limit + 1);
  if (error !== null) return fail("journal_entries", status, error, copy.journal.error.message);
  lastError = null;
  const page = data.slice(0, limit);
  const last = page[page.length - 1];
  return {
    ok: true,
    data: {
      rows: page.map(withCanonicalTimes),
      nextCursor: data.length > limit && last !== undefined ? last.created_at : null,
      total: cursor === null ? count : null,
    },
  };
}

// One entry of any status, or null when there is none (or it is not this user's).
export async function selectEntry(id: string): Promise<RepoResult<EntryRow | null>> {
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  if (supabase === null || userId === null) return unauthorized(copy.journal.error.message);
  const { data, error, status } = await supabase
    .from("journal_entries")
    .select(ENTRY_COLUMNS)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error !== null) return fail("journal_entries", status, error, copy.journal.error.message);
  lastError = null;
  return { ok: true, data: data === null ? null : withCanonicalTimes(data) };
}

// Whether the server has marked an entry this phone sent as a heavy moment, by the id this phone gave it (2026-12-27). Null when the
// server does not have the entry yet.
export async function selectHeavyMark(clientEntryId: string): Promise<RepoResult<HeavyMarkRow | null>> {
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  if (supabase === null || userId === null) return unauthorized(copy.journal.error.message);
  const { data, error, status } = await supabase
    .from("journal_entries")
    .select(HEAVY_MARK_COLUMNS)
    .eq("client_entry_id", clientEntryId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error !== null) return fail("journal_entries", status, error, copy.journal.error.message);
  lastError = null;
  return { ok: true, data };
}

// The affirmations of one entry (three to ten for a finished reflection, in position order; none for any other).
export async function selectAffirmations(entryId: string): Promise<RepoResult<AffirmationRow[]>> {
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  if (supabase === null || userId === null) return unauthorized(copy.journal.error.message);
  const { data, error, status } = await supabase
    .from("daily_affirmations")
    .select(AFFIRMATION_COLUMNS)
    .eq("entry_id", entryId)
    .eq("user_id", userId)
    .order("position", { ascending: true });
  if (error !== null) return fail("daily_affirmations", status, error, copy.journal.error.message);
  lastError = null;
  return { ok: true, data };
}

// The affirmations of several entries in one request (2026-11-17): the Word Deck's reflections that the phone has none cached
// for, a few at most, and since 2026-11-20 those of a Journal page for the Today tab's deck of words, thirty at most. Three to
// ten rows each, in position order within an entry.
export async function selectAffirmationsForEntries(entryIds: readonly string[]): Promise<RepoResult<AffirmationRow[]>> {
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  if (supabase === null || userId === null) return unauthorized(copy.journal.error.message);
  const { data, error, status } = await supabase
    .from("daily_affirmations")
    .select(AFFIRMATION_COLUMNS)
    .in("entry_id", [...entryIds])
    .eq("user_id", userId)
    .order("position", { ascending: true });
  if (error !== null) return fail("daily_affirmations", status, error, copy.journal.error.message);
  lastError = null;
  return { ok: true, data };
}

// The run of reflection days for Journal Home's chip (step 33): reflection_streak_days counts the user's own entries in the
// database (consecutive days in the zone `tz`, ending today or yesterday, each with a finished reflection, a heavy moment's included),
// so the number does not depend on how many entries the phone holds. A zone the database does not know is refused (22023).
export async function selectReflectionStreak(tz: string): Promise<RepoResult<number>> {
  const message = copy.journal.error.message;
  const supabase = getSupabase();
  if (supabase === null || getSupabaseUserId() === null) return unauthorized(message);
  const { data, error, status } = await supabase.rpc("reflection_streak_days", { tz });
  if (error !== null) return fail("reflection_streak_days", status, error, message);
  if (typeof data !== "number" || !Number.isInteger(data) || data < 0) {
    lastError = "reflection_streak_days: an answer that is not a count";
    return { ok: false, code: "UNKNOWN", message };
  }
  lastError = null;
  return { ok: true, data };
}

// The entries that are prayers, tracked or answered, newest first, at most PRAYERS_LIMIT (step 29): reflections, and (prompt 42)
// saved prayers and prayers being saved or reflected. Any other unfinished entry never is. A heavy moment is when its person
// marked it (since 2026-11-08: the server never makes one a prayer by itself), or when it was written from a prayer.
// TODO: paginate if a user passes 300 prayers.
export async function selectPrayerRows(): Promise<RepoResult<EntryRow[]>> {
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  if (supabase === null || userId === null) return unauthorized(copy.prayers.error.message);
  const { data, error, status } = await supabase
    .from("journal_entries")
    .select(ENTRY_COLUMNS)
    .eq("user_id", userId)
    .in("processing_status", PRAYER_STATUSES)
    .or("is_active_prayer.eq.true,is_answered.eq.true")
    .order("created_at", { ascending: false })
    .limit(PRAYERS_LIMIT);
  if (error !== null) return fail("journal_entries", status, error, copy.prayers.error.message);
  lastError = null;
  return { ok: true, data: data.map(withCanonicalTimes) };
}

// What sending a prayer change gave: the row as the server now has it (null when this user has no such entry: it was
// deleted), or the HTTP status and the database's error code, which the failure policy reads (services/syncPolicy.ts).
// NO_SESSION_CODE is the app's own: nobody is signed in, so nothing was sent.
export type PrayerWriteResult = { ok: true; row: EntryRow | null } | { ok: false; status: number; code: string };

// Sends one prayer change: the columns of the patch and no other (db/mutations.ts keeps only the prayer columns).
export async function updatePrayerColumns(entryId: string, patch: PrayerPatch): Promise<PrayerWriteResult> {
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  if (supabase === null || userId === null) {
    lastError = "no session";
    return { ok: false, status: 0, code: NO_SESSION_CODE };
  }
  const { data, error, status } = await supabase
    .from("journal_entries")
    .update(patch)
    .eq("id", entryId)
    .eq("user_id", userId)
    .select(ENTRY_COLUMNS)
    .maybeSingle();
  if (error !== null) {
    lastError = describeFailure("journal_entries", status, error);
    if (__DEV__) {
      console.warn(`[supabase] ${lastError}`);
    }
    // A token request that threw before anything was sent (NoSessionError) is the same as no session.
    const noSession = status === 0 && toFailureCode(status, error) === "UNAUTHORIZED";
    return { ok: false, status, code: noSession ? NO_SESSION_CODE : (error.code ?? "") };
  }
  lastError = null;
  return { ok: true, row: data === null ? null : withCanonicalTimes(data) };
}

// The one column of daily_affirmations the app may write. An update that changes no row means the affirmation is missing or
// not this user's.
export async function updateAffirmationFavorite(id: string, value: boolean): Promise<RepoResult<AffirmationRow>> {
  const message = copy.journal.affirmation.saveError;
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  if (supabase === null || userId === null) return unauthorized(message);
  const { data, error, status } = await supabase
    .from("daily_affirmations")
    .update({ is_favorite: value })
    .eq("id", id)
    .eq("user_id", userId)
    .select(AFFIRMATION_COLUMNS);
  if (error !== null) return fail("daily_affirmations", status, error, message);
  lastError = null;
  const row = data[0];
  return row === undefined ? { ok: false, code: "NOT_FOUND", message } : { ok: true, data: row };
}
