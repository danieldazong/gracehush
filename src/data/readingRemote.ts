import { READING_TICKS_PAGE_SIZE } from "@/constants/app";
import {
  BOOKMARK_COLUMNS,
  type BookmarkRow,
  JOURNEY_COLUMNS,
  type JourneyRow,
  TICK_COLUMNS,
  type TickRow,
} from "@/data/columns";
import { getSupabase, getSupabaseUserId } from "@/services/supabaseClient";
import type { PlanBookmark, ReadingJourney, ReadingTick } from "@/types";
import type { ReadingJourneyInsert, ReadingProgressInsert } from "@/types/database";
import { describeFailure, NO_SESSION_CODE, toFailureCode } from "@/utils/supabaseErrors";
import { normalizeTimestamp } from "@/utils/timestamp";

// The only code that sends a request about reading_journeys, reading_progress (prompt 45) and plan_bookmarks (prompt 54), as
// entriesRemote.ts is for the journal. It reads with the explicit column lists of data/columns.ts and writes only what the
// migrations grant the app: a journey's id, plan and start (and its group and year one, prompt 47), its finished_at, a tick's
// journey, day, position and time, a saved plan's id, and a delete of any of them. Every query filters by the user's id as well
// as relying on row level security (an insert's user_id is the token's, by the column's default). Nothing here logs more than a
// table and an error code; the failure's message is kept for the engine alone, which reads a constraint's name in it and never
// shows or logs it.

export type RemoteResult<T> = { ok: true; data: T } | RemoteFailure;
export type RemoteFailure = { ok: false; status: number; code: string; message: string };
export type ReadingWriteResult = { ok: true } | RemoteFailure;

export const NO_SESSION: RemoteFailure = { ok: false, status: 0, code: NO_SESSION_CODE, message: "" };

export function failed(table: string, status: number, error: { message?: string | null; code?: string | null }): RemoteFailure {
  if (__DEV__) {
    // Only the table and the code, never a message, a row, a token or an id.
    console.warn(`[supabase] ${describeFailure(table, status, error)}`);
  }
  // A token request that threw before anything was sent (NoSessionError) is the same as no session.
  const noSession = status === 0 && toFailureCode(status, error) === "UNAUTHORIZED";
  return { ok: false, status, code: noSession ? NO_SESSION_CODE : (error.code ?? ""), message: error.message ?? "" };
}

const toJourney = (row: JourneyRow): ReadingJourney => ({
  id: row.id,
  planId: row.plan_id,
  startsOn: row.starts_on,
  createdAt: normalizeTimestamp(row.created_at),
  finishedAt: row.finished_at === null ? null : normalizeTimestamp(row.finished_at),
  groupId: row.group_id,
  yearOne: row.year_one,
  dayOne: row.day_one,
});

const toTick = (row: TickRow): ReadingTick => ({
  journeyId: row.journey_id,
  day: row.day,
  position: row.position,
  readAt: normalizeTimestamp(row.read_at),
});

const toBookmark = (row: BookmarkRow): PlanBookmark => ({
  planId: row.plan_id,
  savedAt: normalizeTimestamp(row.created_at),
});

export function session(): { supabase: NonNullable<ReturnType<typeof getSupabase>>; userId: string } | null {
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  return supabase === null || userId === null ? null : { supabase, userId };
}

// Every journey of the person's, the oldest first.
export async function selectJourneys(): Promise<RemoteResult<ReadingJourney[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { data, error, status } = await live.supabase
    .from("reading_journeys")
    .select(JOURNEY_COLUMNS)
    .eq("user_id", live.userId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error !== null) return failed("reading_journeys", status, error);
  return { ok: true, data: data.map(toJourney) };
}

// Every tick of the person's, in pages: a four-year plan read with the Psalms can hold a few thousand.
export async function selectTicks(): Promise<RemoteResult<ReadingTick[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const ticks: ReadingTick[] = [];
  for (let from = 0; ; from += READING_TICKS_PAGE_SIZE) {
    const { data, error, status } = await live.supabase
      .from("reading_progress")
      .select(TICK_COLUMNS)
      .eq("user_id", live.userId)
      .order("journey_id", { ascending: true })
      .order("day", { ascending: true })
      .order("position", { ascending: true })
      .range(from, from + READING_TICKS_PAGE_SIZE - 1);
    if (error !== null) return failed("reading_progress", status, error);
    ticks.push(...data.map(toTick));
    if (data.length < READING_TICKS_PAGE_SIZE) return { ok: true, data: ticks };
  }
}

export async function insertJourney(row: ReadingJourneyInsert): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase.from("reading_journeys").insert(row);
  return error !== null ? failed("reading_journeys", status, error) : { ok: true };
}

export async function updateJourneyFinished(id: string, finishedAt: string | null): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase
    .from("reading_journeys")
    .update({ finished_at: finishedAt })
    .eq("id", id)
    .eq("user_id", live.userId);
  return error !== null ? failed("reading_journeys", status, error) : { ok: true };
}

// The journey's ticks go with it (the table's cascade).
export async function deleteJourney(id: string): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase
    .from("reading_journeys")
    .delete()
    .eq("id", id)
    .eq("user_id", live.userId);
  return error !== null ? failed("reading_journeys", status, error) : { ok: true };
}

export async function insertTick(row: ReadingProgressInsert): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase.from("reading_progress").insert(row);
  return error !== null ? failed("reading_progress", status, error) : { ok: true };
}

export async function deleteTick(journeyId: string, day: number, position: number): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase
    .from("reading_progress")
    .delete()
    .eq("journey_id", journeyId)
    .eq("day", day)
    .eq("position", position)
    .eq("user_id", live.userId);
  return error !== null ? failed("reading_progress", status, error) : { ok: true };
}

// The plans the person saved for later, the newest first. A person can save each plan of the catalog once, so one page holds them.
export async function selectBookmarks(): Promise<RemoteResult<PlanBookmark[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { data, error, status } = await live.supabase
    .from("plan_bookmarks")
    .select(BOOKMARK_COLUMNS)
    .eq("user_id", live.userId)
    .order("created_at", { ascending: false });
  if (error !== null) return failed("plan_bookmarks", status, error);
  return { ok: true, data: data.map(toBookmark) };
}

export async function insertBookmark(planId: string): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase.from("plan_bookmarks").insert({ plan_id: planId });
  return error !== null ? failed("plan_bookmarks", status, error) : { ok: true };
}

export async function deleteBookmark(planId: string): Promise<ReadingWriteResult> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase
    .from("plan_bookmarks")
    .delete()
    .eq("plan_id", planId)
    .eq("user_id", live.userId);
  return error !== null ? failed("plan_bookmarks", status, error) : { ok: true };
}
