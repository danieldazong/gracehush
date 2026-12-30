import { getDb } from "@/db/database";
import type { PlanBookmark, ReadingJourney, ReadingTick, ReadPlanResponse } from "@/types";
import { readPlanResponse } from "@/utils/planFile";

// The reading plans on this phone (prompt 45, schema version 8): the plan files read-plan sent, the person's journeys and the
// readings they marked as read, as the server has them with this phone's unsent changes on top (db/readingChanges.ts holds
// those). Plan ids, days, positions and dates: no words, nothing sealed. Since version 9 (prompt 47) a journey keeps its group's
// id and year one; the groups themselves are kept by db/groupDb.ts. Since version 11 (prompt 54) the plans saved for later are
// here too. Every query binds its values. Everything here throws
// when the database is not open: the repository (data/readingRepository.ts) treats that as "nothing kept".

type PlanRow = { version: string; days_json: string; fetched_at: number };
type JourneyRow = {
  id: string;
  plan_id: string;
  starts_on: string;
  created_at: string;
  finished_at: string | null;
  group_id: string | null;
  year_one: number | null;
  day_one: string | null;
};
type TickRow = { journey_id: string; day: number; position: number; read_at: string };

export type KeptPlan = { file: ReadPlanResponse; fetchedAt: number };

const JOURNEY_COLUMNS = "id, plan_id, starts_on, created_at, finished_at, group_id, year_one, day_one";
const TICK_COLUMNS = "journey_id, day, position, read_at";

const toJourney = (row: JourneyRow): ReadingJourney => ({
  id: row.id,
  planId: row.plan_id,
  startsOn: row.starts_on,
  createdAt: row.created_at,
  finishedAt: row.finished_at,
  groupId: row.group_id,
  yearOne: row.year_one,
  dayOne: row.day_one,
});

const toTick = (row: TickRow): ReadingTick => ({
  journeyId: row.journey_id,
  day: row.day,
  position: row.position,
  readAt: row.read_at,
});

// A kept plan file (days_json holds the whole file as read-plan sent it: its days, and the eras of a chronological plan), or
// null when none is kept or the kept one cannot be read (the server's copy then takes its place).
export async function getKeptPlan(planId: string): Promise<KeptPlan | null> {
  const row = await getDb().getFirstAsync<PlanRow>(
    "SELECT version, days_json, fetched_at FROM reading_plans WHERE plan_id = ?",
    planId,
  );
  if (row === null) return null;
  let file: ReadPlanResponse | null = null;
  try {
    file = readPlanResponse(JSON.parse(row.days_json));
  } catch {
    // Not JSON: treated as not kept.
  }
  if (file === null || file.planId !== planId) return null;
  return { file, fetchedAt: row.fetched_at };
}

// Keeps a plan file the server sent, in place of any earlier copy.
export async function keepPlan(file: ReadPlanResponse, now: number = Date.now()): Promise<void> {
  await getDb().runAsync(
    "INSERT OR REPLACE INTO reading_plans (plan_id, version, days_json, fetched_at) VALUES (?, ?, ?, ?)",
    file.planId,
    file.version,
    JSON.stringify(file),
    now,
  );
}

// The person's journeys, the oldest first.
export async function listJourneys(): Promise<ReadingJourney[]> {
  const rows = await getDb().getAllAsync<JourneyRow>(
    `SELECT ${JOURNEY_COLUMNS} FROM reading_journeys ORDER BY created_at ASC, id ASC`,
  );
  return rows.map(toJourney);
}

export async function getJourney(id: string): Promise<ReadingJourney | null> {
  const row = await getDb().getFirstAsync<JourneyRow>(
    `SELECT ${JOURNEY_COLUMNS} FROM reading_journeys WHERE id = ?`,
    id,
  );
  return row === null ? null : toJourney(row);
}

// Adds a journey, or replaces the kept one with the same id.
export async function putJourney(journey: ReadingJourney): Promise<void> {
  await getDb().runAsync(
    `INSERT OR REPLACE INTO reading_journeys (id, plan_id, starts_on, created_at, finished_at, group_id, year_one, day_one)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    journey.id,
    journey.planId,
    journey.startsOn,
    journey.createdAt,
    journey.finishedAt,
    journey.groupId,
    journey.yearOne,
    journey.dayOne,
  );
}

export async function setJourneyFinished(id: string, finishedAt: string | null): Promise<void> {
  await getDb().runAsync("UPDATE reading_journeys SET finished_at = ? WHERE id = ?", finishedAt, id);
}

// A journey and its ticks go together.
export async function removeJourney(id: string): Promise<void> {
  const db = getDb();
  await db.runAsync("DELETE FROM reading_progress WHERE journey_id = ?", id);
  await db.runAsync("DELETE FROM reading_journeys WHERE id = ?", id);
}

// A journey's ticks, by day and position.
export async function listTicks(journeyId: string): Promise<ReadingTick[]> {
  const rows = await getDb().getAllAsync<TickRow>(
    `SELECT ${TICK_COLUMNS} FROM reading_progress WHERE journey_id = ? ORDER BY day ASC, position ASC`,
    journeyId,
  );
  return rows.map(toTick);
}

export async function putTick(tick: ReadingTick): Promise<void> {
  await getDb().runAsync(
    "INSERT OR REPLACE INTO reading_progress (journey_id, day, position, read_at) VALUES (?, ?, ?, ?)",
    tick.journeyId,
    tick.day,
    tick.position,
    tick.readAt,
  );
}

// When the ticks on this phone were made, every plan's: what the count of the days with the Bible starts from (prompt 59).
export async function listTickTimes(): Promise<string[]> {
  const rows = await getDb().getAllAsync<{ read_at: string }>("SELECT DISTINCT read_at FROM reading_progress");
  return rows.map((row) => row.read_at);
}

export async function removeTick(journeyId: string, day: number, position: number): Promise<void> {
  await getDb().runAsync(
    "DELETE FROM reading_progress WHERE journey_id = ? AND day = ? AND position = ?",
    journeyId,
    day,
    position,
  );
}

export async function countTicks(journeyId: string): Promise<number> {
  const row = await getDb().getFirstAsync<{ n: number }>(
    "SELECT COUNT(*) AS n FROM reading_progress WHERE journey_id = ?",
    journeyId,
  );
  return row?.n ?? 0;
}

// The plans saved for later, the newest first.
export async function listBookmarks(): Promise<PlanBookmark[]> {
  const rows = await getDb().getAllAsync<{ plan_id: string; created_at: string }>(
    "SELECT plan_id, created_at FROM plan_bookmarks ORDER BY created_at DESC, plan_id ASC",
  );
  return rows.map((row) => ({ planId: row.plan_id, savedAt: row.created_at }));
}

export async function putBookmark(bookmark: PlanBookmark): Promise<void> {
  await getDb().runAsync(
    "INSERT OR REPLACE INTO plan_bookmarks (plan_id, created_at) VALUES (?, ?)",
    bookmark.planId,
    bookmark.savedAt,
  );
}

export async function removeBookmark(planId: string): Promise<void> {
  await getDb().runAsync("DELETE FROM plan_bookmarks WHERE plan_id = ?", planId);
}
