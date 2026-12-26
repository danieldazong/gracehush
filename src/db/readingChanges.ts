import { MARK_COLORS } from "@/constants/app";
import { getDb } from "@/db/database";
import type { BibleMark, MarkColor } from "@/types";

// The reading-plan changes made on this phone that the server has not confirmed yet (prompt 45, schema version 8), on the model
// of db/mutations.ts. One row per journey for its start or stop (key "journey:{id}") and for its finish ("finish:{id}"), and one
// per reading for its tick or untick ("tick:{journeyId}:{day}:{position}"). A later change to the same key replaces the earlier
// one and counts a revision, so the engine removes a row only when nothing was merged into it while it was on its way: a tick
// taken back while the tick was being sent goes next, as an untick. A change of a journey waits for the journey's own start, so a
// tick never reaches the server before the journey it belongs to; a stop takes the journey's other waiting changes with it. Since
// version 9 (prompt 47) a start can also wait for another journey's finish (after_journey_id): the next journey of a group
// journey's finish starts behind it, because the server allows one unfinished journey of a plan. Since version 11 (prompt 54) the
// table has no list of kinds and a change may have no journey: a plan saved for later, or taken off, is one row per plan
// ("bookmark:{planId}"), held behind nothing. Since prompt 52 a highlighted or saved verse is one too: one row per verse
// ("mark:{book}:{chapter}:{verse}") with the verse's whole state, so the last change made to it is the one that is sent. Since
// prompt 59 the days with the Bible are too: one row for the days added together, named after the first of them
// ("bible_day:{date}"). Plan ids, places in the Bible, days and dates only: nothing sealed. The sync engine sends due rows before the prayer changes and the
// outbox, and never holds them for the AI permission: they go to no AI (services/syncEngine.ts).

export type ReadingChangeKind = "start" | "finish" | "stop" | "tick" | "untick" | "bookmark" | "mark" | "bible_day";

// What a change carries besides its key: a start's plan and first day (and its group and year one, prompt 47), a finish's time,
// a tick's time, a bookmark's plan and whether it is saved, a mark's place, color and save, the days with the Bible that were added
// together. A stop and an untick carry nothing.
export type ReadingChangeValue = {
  planId?: string;
  startsOn?: string;
  groupId?: string;
  yearOne?: number;
  finishedAt?: string;
  readAt?: string;
  saved?: boolean;
  mark?: BibleMark;
  days?: string[];
};

export type PendingReadingChange = {
  key: string;
  // Null for a change that has no journey (a bookmark, a mark, days with the Bible).
  journeyId: string | null;
  kind: ReadingChangeKind;
  day: number | null;
  position: number | null;
  value: ReadingChangeValue;
  // How many changes were merged into the row. The engine removes a row only when this has not moved since it read it.
  revision: number;
  attempts: number;
  nextAttemptAt: number; // epoch ms
  lastErrorCode: string | null;
};

// A refused session pauses every change until the app starts or comes to the front again, as the outbox's paused_auth does.
const PAUSED = "UNAUTHORIZED";

type Row = {
  key: string;
  journey_id: string | null;
  kind: ReadingChangeKind;
  day: number | null;
  position: number | null;
  value_json: string;
  revision: number;
  attempts: number;
  next_attempt_at: number;
  last_error_code: string | null;
};

const COLUMNS = "key, journey_id, kind, day, position, value_json, revision, attempts, next_attempt_at, last_error_code";

// A change of a journey whose start still waits is not due: it goes after the start. A start that follows another journey's
// finish (after_journey_id) waits while that finish waits; any other start is never held.
const NOT_HELD = `NOT EXISTS (
  SELECT 1 FROM reading_changes s WHERE s.kind = 'start' AND s.journey_id = c.journey_id AND s.key != c.key
) AND (c.after_journey_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM reading_changes f WHERE f.key = 'finish:' || c.after_journey_id
))`;

export const journeyKey = (journeyId: string): string => `journey:${journeyId}`;
export const finishKey = (journeyId: string): string => `finish:${journeyId}`;
export const tickKey = (journeyId: string, day: number, position: number): string =>
  `tick:${journeyId}:${day}:${position}`;
export const bookmarkKey = (planId: string): string => `bookmark:${planId}`;
export const markKey = ({ book, chapter, verse }: Pick<BibleMark, "book" | "chapter" | "verse">): string =>
  `mark:${book}:${chapter}:${verse}`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isMarkColor = (value: unknown): value is MarkColor => MARK_COLORS.some((color) => color === value);

function readMark(value: unknown): BibleMark | null {
  if (!isRecord(value)) return null;
  const { book, chapter, verse, color, savedAt } = value;
  if (typeof book !== "string" || !Number.isInteger(chapter) || !Number.isInteger(verse)) return null;
  if ((color !== null && !isMarkColor(color)) || (savedAt !== null && typeof savedAt !== "string")) return null;
  return { book, chapter: Number(chapter), verse: Number(verse), color, savedAt };
}

function readValue(json: string): ReadingChangeValue {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!isRecord(parsed)) return {};
    const value: ReadingChangeValue = {};
    if (typeof parsed.planId === "string") value.planId = parsed.planId;
    if (typeof parsed.startsOn === "string") value.startsOn = parsed.startsOn;
    if (typeof parsed.groupId === "string") value.groupId = parsed.groupId;
    if (typeof parsed.yearOne === "number" && Number.isInteger(parsed.yearOne)) value.yearOne = parsed.yearOne;
    if (typeof parsed.finishedAt === "string") value.finishedAt = parsed.finishedAt;
    if (typeof parsed.readAt === "string") value.readAt = parsed.readAt;
    if (typeof parsed.saved === "boolean") value.saved = parsed.saved;
    const mark = readMark(parsed.mark);
    if (mark !== null) value.mark = mark;
    if (Array.isArray(parsed.days)) value.days = parsed.days.filter((day): day is string => typeof day === "string");
    return value;
  } catch {
    return {};
  }
}

const toChange = (row: Row): PendingReadingChange => ({
  key: row.key,
  journeyId: row.journey_id,
  kind: row.kind,
  day: row.day,
  position: row.position,
  value: readValue(row.value_json),
  revision: row.revision,
  attempts: row.attempts,
  nextAttemptAt: row.next_attempt_at,
  lastErrorCode: row.last_error_code,
});

// Merges run one at a time: each reads the row, adds to it and writes it back, and two at once would lose one.
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.catch(() => undefined);
  return run;
}

async function upsert(
  key: string,
  journeyId: string | null,
  kind: ReadingChangeKind,
  day: number | null,
  position: number | null,
  value: ReadingChangeValue,
  now: number,
  afterJourneyId: string | null = null,
): Promise<void> {
  await getDb().runAsync(
    `INSERT INTO reading_changes (key, journey_id, kind, day, position, value_json, revision, attempts, next_attempt_at,
       last_error_code, updated_at, after_journey_id)
     VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, NULL, ?, ?)
     ON CONFLICT (key) DO UPDATE SET kind = excluded.kind, value_json = excluded.value_json,
       revision = reading_changes.revision + 1, attempts = 0, next_attempt_at = excluded.next_attempt_at,
       last_error_code = NULL, updated_at = excluded.updated_at, after_journey_id = excluded.after_journey_id`,
    key,
    journeyId,
    kind,
    day,
    position,
    JSON.stringify(value),
    now,
    now,
    afterJourneyId,
  );
}

// A journey started on this phone: its id, plan and first day (and its group and year one) go to the server as one row. With
// `afterJourneyId` it waits until that journey's finish has been sent (prompt 47, Decision 21).
export function enqueueStart(
  journey: { id: string; planId: string; startsOn: string; groupId?: string | null; yearOne?: number | null },
  now: number = Date.now(),
  afterJourneyId: string | null = null,
): Promise<void> {
  const value: ReadingChangeValue = { planId: journey.planId, startsOn: journey.startsOn };
  if (typeof journey.groupId === "string" && typeof journey.yearOne === "number") {
    value.groupId = journey.groupId;
    value.yearOne = journey.yearOne;
  }
  return serial(() => upsert(journeyKey(journey.id), journey.id, "start", null, null, value, now, afterJourneyId));
}

export function enqueueFinish(journeyId: string, finishedAt: string, now: number = Date.now()): Promise<void> {
  return serial(() => upsert(finishKey(journeyId), journeyId, "finish", null, null, { finishedAt }, now));
}

// A stop replaces the journey's start, if one still waits, and takes the journey's other changes with it: a tick or a finish of
// a journey that is going has nothing left to say. (Deleting a journey the server never had is nothing to the server.)
export function enqueueStop(journeyId: string, now: number = Date.now()): Promise<void> {
  return serial(async () => {
    await getDb().runAsync(
      "DELETE FROM reading_changes WHERE journey_id = ? AND key != ?",
      journeyId,
      journeyKey(journeyId),
    );
    await upsert(journeyKey(journeyId), journeyId, "stop", null, null, {}, now);
  });
}

export function enqueueTick(
  journeyId: string,
  day: number,
  position: number,
  readAt: string,
  now: number = Date.now(),
): Promise<void> {
  return serial(() => upsert(tickKey(journeyId, day, position), journeyId, "tick", day, position, { readAt }, now));
}

export function enqueueUntick(journeyId: string, day: number, position: number, now: number = Date.now()): Promise<void> {
  return serial(() => upsert(tickKey(journeyId, day, position), journeyId, "untick", day, position, {}, now));
}

// A plan saved for later, or taken off again (prompt 54): one row per plan, so saved and taken off while offline is one request.
export function enqueueBookmark(planId: string, saved: boolean, now: number = Date.now()): Promise<void> {
  return serial(() => upsert(bookmarkKey(planId), null, "bookmark", null, null, { planId, saved }, now));
}

// A verse as it is now (prompt 52): its color and its save together. A verse with neither is a delete.
export function enqueueMark(mark: BibleMark, now: number = Date.now()): Promise<void> {
  return serial(() => upsert(markKey(mark), null, "mark", null, null, { mark }, now));
}

// Days with the Bible that this phone added together (prompt 59), the earliest first: nearly always one, and at the count's start all
// the earlier ones. The row is named after the first of them, not after today: a start's list would lose its place to the day's own
// row. A day is added to the phone's list once, so it waits in one row alone.
export function enqueueBibleDays(days: readonly string[], now: number = Date.now()): Promise<void> {
  return serial(() => upsert(`bible_day:${days[0]}`, null, "bible_day", null, null, { days: [...days] }, now));
}

// The change that has waited longest among the ones that are due: not paused, and not a change of a journey whose start still
// waits.
export async function nextDueReadingChange(now: number): Promise<PendingReadingChange | null> {
  const row = await getDb().getFirstAsync<Row>(
    `SELECT ${COLUMNS} FROM reading_changes c
     WHERE c.next_attempt_at <= ? AND c.last_error_code IS NOT ? AND ${NOT_HELD}
     ORDER BY c.rowid ASC LIMIT 1`,
    now,
    PAUSED,
  );
  return row === null ? null : toChange(row);
}

// When the engine should wake for the next retry: null when no change waits for one. A change held behind its journey's start
// wakes nothing of its own: the start's time is the one that counts.
export async function nextReadingChangeAt(): Promise<number | null> {
  const row = await getDb().getFirstAsync<{ at: number | null }>(
    `SELECT MIN(c.next_attempt_at) AS at FROM reading_changes c WHERE c.last_error_code IS NOT ? AND ${NOT_HELD}`,
    PAUSED,
  );
  return row?.at ?? null;
}

// A send that failed and goes again later. A change merged meanwhile (another revision) is left alone: it is due now.
export async function markReadingRetry(
  key: string,
  revision: number,
  nextAttemptAtMs: number,
  code: string,
  now: number = Date.now(),
): Promise<void> {
  await getDb().runAsync(
    `UPDATE reading_changes SET attempts = attempts + 1, next_attempt_at = ?, last_error_code = ?, updated_at = ?
     WHERE key = ? AND revision = ?`,
    nextAttemptAtMs,
    code,
    now,
    key,
    revision,
  );
}

// The session was refused: every change waits for the next start or return to the app.
export async function markReadingPausedAuth(now: number = Date.now()): Promise<void> {
  await getDb().runAsync("UPDATE reading_changes SET last_error_code = ?, updated_at = ?", PAUSED, now);
}

export async function resumePausedReadingChanges(now: number = Date.now()): Promise<number> {
  const result = await getDb().runAsync(
    `UPDATE reading_changes SET last_error_code = NULL, attempts = 0, next_attempt_at = ?, updated_at = ?
     WHERE last_error_code = ?`,
    now,
    now,
    PAUSED,
  );
  return result.changes;
}

// Removes a settled change, but only when nothing was merged into it since it was read (`revision`). True when it went.
export async function removeReadingChange(key: string, revision: number): Promise<boolean> {
  const result = await getDb().runAsync("DELETE FROM reading_changes WHERE key = ? AND revision = ?", key, revision);
  return result.changes > 0;
}

// Drops every change of a journey, whatever its revision: the journey itself is gone from this phone.
export async function dropJourneyChanges(journeyId: string): Promise<void> {
  await getDb().runAsync("DELETE FROM reading_changes WHERE journey_id = ?", journeyId);
}

// Every waiting change, in the order they were made.
export async function listReadingChanges(): Promise<PendingReadingChange[]> {
  const rows = await getDb().getAllAsync<Row>(`SELECT ${COLUMNS} FROM reading_changes ORDER BY rowid ASC`);
  return rows.map(toChange);
}

export async function countReadingChanges(): Promise<number> {
  const row = await getDb().getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM reading_changes");
  return row?.n ?? 0;
}
