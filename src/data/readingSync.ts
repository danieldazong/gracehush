import { insertBibleDays } from "@/data/bibleDaysRemote";
import { deleteMark, upsertMark } from "@/data/marksRemote";
import {
  deleteBookmark,
  deleteJourney,
  deleteTick,
  insertBookmark,
  insertJourney,
  insertTick,
  type ReadingWriteResult,
  updateJourneyFinished,
} from "@/data/readingRemote";
import * as readingChanges from "@/db/readingChanges";
import * as readingDb from "@/db/readingDb";
import type { ReadingRefusal } from "@/types";

// What the sync engine does with one reading-plan change (prompt 45), one highlighted or saved verse (prompt 52) or the days with the
// Bible (prompt 59), which wait in the same queue: the request it stands for, and what happens to the phone when the server refuses
// it for good. A change that reached the server before, whose answer was lost, is no refusal: a journey, a tick or a saved plan that
// is already there counts as saved. The engine decides retry, pause or drop (services/syncPolicy.ts); this knows the tables.

export type ReadingSendOutcome = { kind: "saved" } | { kind: "failed"; status: number; code: string; message: string };

const DUPLICATE_KEY = "23505";
const CHECK_FAILED = "23514";
// The partial unique index of the migration: one unfinished journey per plan and person.
const ONE_OPEN_PER_PLAN = "reading_journeys_one_open_per_plan";

const unreadable: ReadingWriteResult = { ok: false, status: 400, code: "UNREADABLE", message: "" };

function request(change: readingChanges.PendingReadingChange): Promise<ReadingWriteResult> {
  const { journeyId, day, position, value } = change;
  if (change.kind === "bookmark") {
    if (value.planId === undefined || value.saved === undefined) return Promise.resolve(unreadable);
    return value.saved ? insertBookmark(value.planId) : deleteBookmark(value.planId);
  }
  if (change.kind === "mark") {
    const { mark } = value;
    if (mark === undefined) return Promise.resolve(unreadable);
    return mark.color === null && mark.savedAt === null ? deleteMark(mark) : upsertMark(mark);
  }
  if (change.kind === "bible_day") {
    return value.days === undefined || value.days.length === 0 ? Promise.resolve(unreadable) : insertBibleDays(value.days);
  }
  // Every other change is a journey's.
  if (journeyId === null) return Promise.resolve(unreadable);
  switch (change.kind) {
    case "start":
      if (value.planId === undefined || value.startsOn === undefined) return Promise.resolve(unreadable);
      // A journey read alone sends its three columns; the next journey of a group journey's finish (prompt 47) adds its group and
      // year one, which the server accepts only for a group the person is in.
      return insertJourney(
        value.groupId === undefined || value.yearOne === undefined
          ? { id: journeyId, plan_id: value.planId, starts_on: value.startsOn }
          : { id: journeyId, plan_id: value.planId, starts_on: value.startsOn, group_id: value.groupId, year_one: value.yearOne },
      );
    case "finish":
      return updateJourneyFinished(journeyId, value.finishedAt ?? new Date().toISOString());
    case "stop":
      return deleteJourney(journeyId);
    case "tick":
      if (day === null || position === null) return Promise.resolve(unreadable);
      return insertTick({ journey_id: journeyId, day, position, read_at: value.readAt ?? new Date().toISOString() });
    case "untick":
      if (day === null || position === null) return Promise.resolve(unreadable);
      return deleteTick(journeyId, day, position);
  }
}

// Whether a refused start was the same plan running twice (the index), and not a row that was already there (a start sent
// twice is the primary key's own duplicate, which is a success).
function isSecondJourneyOfPlan(change: readingChanges.PendingReadingChange, failure: { code: string; message: string }) {
  return change.kind === "start" && failure.code === DUPLICATE_KEY && failure.message.includes(ONE_OPEN_PER_PLAN);
}

// Sends a waiting change. When the server took it (or already had it), the change leaves the queue unless a later one was merged
// into it while it was on its way (that one goes next).
export async function sendReadingChange(change: readingChanges.PendingReadingChange): Promise<ReadingSendOutcome> {
  const result = await request(change);
  if (!result.ok && (result.code !== DUPLICATE_KEY || isSecondJourneyOfPlan(change, result))) {
    return { kind: "failed", status: result.status, code: result.code, message: result.message };
  }
  await readingChanges.removeReadingChange(change.key, change.revision);
  return { kind: "saved" };
}

// A change the server refused for good. A journey's start: the journey, its ticks and its other changes leave the phone (the
// server never had them), and the person is told why. Any other change leaves alone and silently: the next refresh shows what
// the server has. Null when there is nothing to tell.
export async function dropReadingChange(
  change: readingChanges.PendingReadingChange,
  failure: { code: string; message: string },
): Promise<ReadingRefusal | null> {
  if (change.kind !== "start" || change.journeyId === null) {
    await readingChanges.removeReadingChange(change.key, change.revision);
    return null;
  }
  await readingChanges.dropJourneyChanges(change.journeyId);
  await readingDb.removeJourney(change.journeyId);
  if (isSecondJourneyOfPlan(change, failure)) return "duplicate";
  if (failure.code === CHECK_FAILED) return "limit";
  return "failed";
}
