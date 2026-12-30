import { randomUUID } from "expo-crypto";

import { readPlan } from "@/api/journalApi";
import { READING_PLAN_FILE_MAX_AGE_MS, READING_PLAN_REFRESH_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { calendarPlanById, planById } from "@/constants/readingPlans";
import { getDeviceTimezone } from "@/data/mappers";
import { getDataSource } from "@/data/mock/scenario";
import { selectBookmarks, selectJourneys, selectTicks } from "@/data/readingRemote";
import { databaseOpening } from "@/db/database";
import * as readingChanges from "@/db/readingChanges";
import * as readingDb from "@/db/readingDb";
import { subscribe as subscribeSync, syncNow } from "@/services/syncEngine";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { PlanBookmark, ReadingJourney, ReadingTick, ReadPlanResponse, RepoResult } from "@/types";
import { dayOn, dayOneOf, isoDate } from "@/utils/planCalendar";
import { completedDays, roomForWholeBible } from "@/utils/planProgress";
import { calendarDayIn, type CalendarDay } from "@/utils/zonedTime";

// The reading plans (prompt 45). The phone's copy is what every screen shows (db/readingDb.ts), and every change is made there
// first and queued for the server (db/readingChanges.ts, sent by the sync engine): a plan is started, a reading ticked and a plan
// stopped offline as well as online, and nothing waits for the AI permission, because none of it goes to an AI. The server's
// rows are read at most once a minute and laid under the phone's unsent changes. A plan's file comes from read-plan once and is
// kept; it is asked for again when the kept copy is a week old and the phone is online. The server keeps the rules (at most three
// unfinished plans through the whole Bible, never the same plan twice), and the same rules are checked here first, so the usual case never reaches a
// refusal; the engine tells the person when the server refuses anyway (store/noticeStore.ts). The plans saved for later (prompt
// 54) go the same way: on the phone first, one waiting change per plan. On the mock data source nothing
// is sent or asked: the phone's copy alone, with no plan file unless one is kept.

const listeners = new Set<() => void>();
let stopEngineListening: (() => void) | null = null;

function emit(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // A listener's failure must not stop the others.
    }
  }
}

// Listens for a change to the plans on this phone: a change made here, a refresh from the server, or a change the engine settled.
export function subscribeReading(listener: () => void): () => void {
  if (listeners.size === 0) {
    stopEngineListening = subscribeSync((event) => {
      if (event.type === "reading") emit();
    });
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopEngineListening?.();
      stopEngineListening = null;
    }
  };
}

function failure(code: "NOT_FOUND" | "INVALID" | "NETWORK" | "UNAUTHORIZED" | "UNKNOWN", message: string): RepoResult<never> {
  return { ok: false, code, message };
}

const canAsk = (): boolean => getDataSource() !== "mock" && selectCanSend(useOfflineStore.getState());
const sends = (): boolean => getDataSource() !== "mock";

// ---------------------------------------------------------------------------------------------------------------- reading

// The person's journeys on this phone, the oldest first. A closed database is no journey.
export async function readJourneys(): Promise<ReadingJourney[]> {
  try {
    return await readingDb.listJourneys();
  } catch {
    return [];
  }
}

export async function readJourney(journeyId: string): Promise<ReadingJourney | null> {
  try {
    return await readingDb.getJourney(journeyId);
  } catch {
    return null;
  }
}

export async function readTicks(journeyId: string): Promise<ReadingTick[]> {
  try {
    return await readingDb.listTicks(journeyId);
  } catch {
    return [];
  }
}

// The plans saved for later, the newest first.
export async function readBookmarks(): Promise<PlanBookmark[]> {
  try {
    return await readingDb.listBookmarks();
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------------------------- the refresh

// The minute belongs to one sign-in: at a sign-out the phone keeps nothing, so whoever signs in next asks at once.
let lastRefresh: { opening: number | null; at: number } = { opening: null, at: 0 };
let refreshing: Promise<void> | null = null;
// Journeys written on the phone from a function's answer (a group created, joined or left, prompt 47), which no waiting change
// protects: a server answer read before such a write is older than the phone's copy, so it is not laid down.
let answerWrites = 0;
// The keys of the changes made on this phone while a refresh is on its way (null while none is). Every change below names its key
// here before the phone's copy is written: made and sent meanwhile, it waits in no list by the time the answer is laid down, and
// an answer older than it would undo it.
let changedSince: Set<string> | null = null;

function noteChange(key: string): void {
  changedSince?.add(key);
}

// Lays the server's journeys, ticks and saved plans under this phone's own changes, at most once every READING_PLAN_REFRESH_MS
// of a sign-in unless forced. A plan, a tick or a saved plan that waited when the server was asked, or that was changed on this
// phone since, keeps what the phone has; everything else is the server's: what it no longer has goes, and what it has comes.
// Nothing on the mock, offline or with the database closed. It never throws.
export function refreshReading(force = false): Promise<void> {
  if (refreshing !== null) return refreshing;
  const opening = databaseOpening();
  if (!force && lastRefresh.opening === opening && Date.now() - lastRefresh.at < READING_PLAN_REFRESH_MS) return Promise.resolve();
  if (opening === null || !canAsk()) return Promise.resolve();
  refreshing = reconcile(opening).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

// The server is read once more when a journey was written from a function's answer while it was read (answerWrites).
async function reconcile(opening: number): Promise<void> {
  if (!(await reconcileOnce(opening))) await reconcileOnce(opening);
}

// False when a journey was written from a function's answer while it ran: nothing more is laid down from its older answer.
async function reconcileOnce(opening: number): Promise<boolean> {
  const seen = answerWrites;
  const since = new Set<string>();
  changedSince = since;
  let changed = false;
  let current = true;
  try {
    // What waits is read before the server is asked; what is changed from here on is in `since`, looked at when it is needed.
    const waiting = new Set((await readingChanges.listReadingChanges()).map((change) => change.key));
    const held = (key: string): boolean => waiting.has(key) || since.has(key);
    const [journeys, ticks, bookmarks] = await Promise.all([selectJourneys(), selectTicks(), selectBookmarks()]);
    // An answer that comes after a sign-out is never laid in the next account's database.
    if (!journeys.ok || !ticks.ok || databaseOpening() !== opening) return true;
    lastRefresh = { opening, at: Date.now() };
    const local = await readingDb.listJourneys();
    const serverIds = new Set(journeys.data.map((journey) => journey.id));
    for (const journey of local) {
      if (answerWrites !== seen) {
        current = false;
        break;
      }
      if (!serverIds.has(journey.id) && !held(readingChanges.journeyKey(journey.id))) {
        await readingDb.removeJourney(journey.id);
        changed = true;
      }
    }
    const localById = new Map(local.map((journey) => [journey.id, journey]));
    for (const journey of journeys.data) {
      if (answerWrites !== seen) {
        current = false;
        break;
      }
      if (held(readingChanges.journeyKey(journey.id))) continue;
      const mine = localById.get(journey.id);
      const next =
        held(readingChanges.finishKey(journey.id)) && mine !== undefined ? { ...journey, finishedAt: mine.finishedAt } : journey;
      if (mine === undefined || !sameJourney(mine, next)) {
        await readingDb.putJourney(next);
        changed = true;
      }
      const theirs = new Map(
        ticks.data.filter((tick) => tick.journeyId === journey.id).map((tick) => [keyOf(tick), tick] as const),
      );
      const ours = new Map((await readingDb.listTicks(journey.id)).map((tick) => [keyOf(tick), tick] as const));
      for (const [key, tick] of theirs) {
        if (!ours.has(key) && !held(key)) {
          await readingDb.putTick(tick);
          changed = true;
        }
      }
      for (const [key, tick] of ours) {
        if (!theirs.has(key) && !held(key)) {
          await readingDb.removeTick(tick.journeyId, tick.day, tick.position);
          changed = true;
        }
      }
    }
    // The saved plans that could not be read stay as they are; the plans and the ticks are laid down all the same.
    if (bookmarks.ok && (await layBookmarks(bookmarks.data, held))) changed = true;
  } catch {
    // The database closed (sign-out) while the server was asked or its answer laid down.
  } finally {
    changedSince = null;
  }
  if (changed) emit();
  return current;
}

// Lays the server's saved plans under the phone's own; true when that changed anything. A plan saved on both keeps the phone's.
async function layBookmarks(theirs: readonly PlanBookmark[], held: (key: string) => boolean): Promise<boolean> {
  let changed = false;
  const ours = new Set((await readingDb.listBookmarks()).map((bookmark) => bookmark.planId));
  const server = new Set(theirs.map((bookmark) => bookmark.planId));
  for (const bookmark of theirs) {
    if (ours.has(bookmark.planId) || held(readingChanges.bookmarkKey(bookmark.planId))) continue;
    await readingDb.putBookmark(bookmark);
    changed = true;
  }
  for (const planId of ours) {
    if (server.has(planId) || held(readingChanges.bookmarkKey(planId))) continue;
    await readingDb.removeBookmark(planId);
    changed = true;
  }
  return changed;
}

const keyOf = (tick: ReadingTick): string => readingChanges.tickKey(tick.journeyId, tick.day, tick.position);

const sameJourney = (a: ReadingJourney, b: ReadingJourney): boolean =>
  a.planId === b.planId &&
  a.startsOn === b.startsOn &&
  a.createdAt === b.createdAt &&
  a.finishedAt === b.finishedAt &&
  a.groupId === b.groupId &&
  a.yearOne === b.yearOne &&
  a.dayOne === b.dayOne;

// ---------------------------------------------------------------------------------------------------------------- the plan file

const loading = new Map<string, Promise<RepoResult<ReadPlanResponse>>>();

// A plan's file: the kept one at once; the server's when none is kept, or when the kept one is older than a week and the phone is
// online (a changed file replaces the kept one; a failed ask leaves it). Offline with nothing kept is NETWORK ("Connect to the
// internet to load this plan."). One ask at a time per plan.
export function loadPlanFile(planId: string): Promise<RepoResult<ReadPlanResponse>> {
  const inFlight = loading.get(planId);
  if (inFlight !== undefined) return inFlight;
  const work = load(planId).finally(() => {
    loading.delete(planId);
  });
  loading.set(planId, work);
  return work;
}

async function load(planId: string): Promise<RepoResult<ReadPlanResponse>> {
  if (planById(planId) === null) return failure("NOT_FOUND", copy.reading.state.unavailablePlan);
  let kept: readingDb.KeptPlan | null = null;
  try {
    kept = await readingDb.getKeptPlan(planId);
  } catch {
    // The database cannot be read now: the server is asked instead.
  }
  const fresh = kept !== null && Date.now() - kept.fetchedAt < READING_PLAN_FILE_MAX_AGE_MS;
  if (kept !== null && (fresh || !canAsk())) return { ok: true, data: kept.file };
  if (!canAsk()) return failure("NETWORK", copy.reading.state.offlinePlan);
  const result = await readPlan({ planId });
  if (!result.ok) {
    if (kept !== null) return { ok: true, data: kept.file };
    if (result.code === "NETWORK") return failure("NETWORK", copy.reading.state.offlinePlan);
    if (result.code === "UNAUTHORIZED") return failure("UNAUTHORIZED", copy.reading.state.unavailablePlan);
    if (result.code === "NOT_FOUND") return failure("NOT_FOUND", copy.reading.state.unavailablePlan);
    return failure("UNKNOWN", copy.reading.state.unavailablePlan);
  }
  if (result.data.planId !== planId) return failure("UNKNOWN", copy.reading.state.unavailablePlan);
  try {
    await readingDb.keepPlan(result.data);
  } catch {
    // The database could not keep it: the plan is still shown, and is asked for again next time.
  }
  return { ok: true, data: result.data };
}

// ---------------------------------------------------------------------------------------------------------------- the changes

// The start that is on its way, if one is. Starts wait for one another: two asked at once (a second tap on "Start my plan") would
// each find the plan free and the room there, and the phone would hold the plan twice, the second copy staying behind when the
// plan is stopped (2026-12-28). A start with none on its way begins at once.
let starting: Promise<unknown> | null = null;

// Starts a plan on this phone, from `startsOn` (today, or the plan's next start date): the journey is saved and its start queued,
// so it works offline. The server's two rules are checked here first (INVALID, with the notice My plans would show). A plan
// that was saved for later is taken off the saved ones: it runs now (prompt 54, Decision 11).
export function startReadingJourney(planId: string, startsOn: CalendarDay): Promise<RepoResult<ReadingJourney>> {
  const begin = () => beginJourney(planId, startsOn);
  const start = starting === null ? begin() : starting.then(begin, begin);
  starting = start;
  const clear = () => {
    if (starting === start) starting = null;
  };
  void start.then(clear, clear);
  return start;
}

async function beginJourney(planId: string, startsOn: CalendarDay): Promise<RepoResult<ReadingJourney>> {
  const plan = planById(planId);
  if (plan === null) return failure("NOT_FOUND", copy.reading.state.unavailablePlan);
  try {
    const open = (await readingDb.listJourneys()).filter((journey) => journey.finishedAt === null);
    if (open.some((journey) => journey.planId === planId)) return failure("INVALID", copy.reading.notice.duplicate);
    if (plan.kind === "calendar" && !roomForWholeBible(open)) return failure("INVALID", copy.reading.notice.limit);
    const journey: ReadingJourney = {
      id: randomUUID(),
      planId,
      startsOn: isoDate(startsOn),
      createdAt: new Date().toISOString(),
      finishedAt: null,
      groupId: null,
      yearOne: null,
      dayOne: null,
    };
    noteChange(readingChanges.journeyKey(journey.id));
    await readingDb.putJourney(journey);
    if (sends()) await readingChanges.enqueueStart(journey);
    if ((await readingDb.listBookmarks()).some((bookmark) => bookmark.planId === planId)) await writeBookmark(planId, false);
    emit();
    if (sends()) void syncNow("mutation");
    return { ok: true, data: journey };
  } catch {
    return failure("UNKNOWN", copy.reading.state.unavailablePlan);
  }
}

// Saves a plan for later, or takes it off (prompt 54): on the phone at once, and one waiting change per plan. A plan the catalog
// does not have, and a closed database, change nothing.
export async function setBookmark(planId: string, saved: boolean): Promise<void> {
  if (planById(planId) === null) return;
  try {
    await writeBookmark(planId, saved);
  } catch {
    // The database closed (sign-out).
  }
  emit();
  if (sends()) void syncNow("mutation");
}

async function writeBookmark(planId: string, saved: boolean): Promise<void> {
  noteChange(readingChanges.bookmarkKey(planId));
  if (saved) await readingDb.putBookmark({ planId, savedAt: new Date().toISOString() });
  else await readingDb.removeBookmark(planId);
  if (sends()) await readingChanges.enqueueBookmark(planId, saved);
}

// One reading marked as read, or taken back. Saved on the phone at once and sent later; the plan is finished when this completes
// its last day, and only then is the answer true (prompt 49: the phone that finishes it says so, once). Every other path answers
// false, the closed database included.
export async function setReadingRead(journeyId: string, day: number, position: number, read: boolean): Promise<boolean> {
  let finished = false;
  try {
    const readAt = new Date().toISOString();
    noteChange(readingChanges.tickKey(journeyId, day, position));
    if (read) await readingDb.putTick({ journeyId, day, position, readAt });
    else await readingDb.removeTick(journeyId, day, position);
    if (sends()) {
      if (read) await readingChanges.enqueueTick(journeyId, day, position, readAt);
      else await readingChanges.enqueueUntick(journeyId, day, position);
    }
    finished = await finishIfComplete(journeyId);
  } catch {
    // The database closed (sign-out).
  }
  emit();
  if (sends()) void syncNow("mutation");
  return finished;
}

// "Mark as complete": every reading of the day that is not ticked yet is ticked. True only when this finished the plan.
export async function completeReadingDay(journeyId: string, day: number, positions: readonly number[]): Promise<boolean> {
  let finished = false;
  try {
    const readAt = new Date().toISOString();
    const ticked = new Set((await readingDb.listTicks(journeyId)).filter((tick) => tick.day === day).map((tick) => tick.position));
    for (const position of positions) {
      if (ticked.has(position)) continue;
      noteChange(readingChanges.tickKey(journeyId, day, position));
      await readingDb.putTick({ journeyId, day, position, readAt });
      if (sends()) await readingChanges.enqueueTick(journeyId, day, position, readAt);
    }
    finished = await finishIfComplete(journeyId);
  } catch {
    // The database closed (sign-out).
  }
  emit();
  if (sends()) void syncNow("mutation");
  return finished;
}

// A journey whose every day is complete is finished (Decision 17), once: a finished journey stays finished. True when this call
// set the finish. One check at a time, so two ticks made at once never finish a journey (or start its next one) twice.
let finishing: Promise<unknown> = Promise.resolve();
function finishIfComplete(journeyId: string): Promise<boolean> {
  const run = finishing.then(
    () => finishOnce(journeyId),
    () => finishOnce(journeyId),
  );
  finishing = run.catch(() => undefined);
  return run;
}

async function finishOnce(journeyId: string): Promise<boolean> {
  const journey = await readingDb.getJourney(journeyId);
  if (journey === null || journey.finishedAt !== null) return false;
  const kept = await readingDb.getKeptPlan(journey.planId);
  if (kept === null) return false;
  const ticks = await readingDb.listTicks(journeyId);
  if (completedDays(kept.file, ticks).size < kept.file.totalDays) return false;
  const finishedAt = new Date().toISOString();
  noteChange(readingChanges.finishKey(journeyId));
  await readingDb.setJourneyFinished(journeyId, finishedAt);
  if (sends()) await readingChanges.enqueueFinish(journeyId, finishedAt);
  if (journey.groupId !== null && journey.yearOne !== null) await startNextGroupJourney(journey, ticks);
  return true;
}

// A journey read with a group goes on (prompt 47, Decision 21): the member stays in the group, so their next journey on the
// group's plan starts at once, from today, with the group and its day one (the server gives it the same, from the group), and
// with today's readings ticked as they were on the finished journey. It is queued like any start, offline too, and waits behind
// the finish (the server allows one unfinished journey of a plan); the finished journey frees its place among the three. A
// journey read alone never gets one.
async function startNextGroupJourney(finished: ReadingJourney, ticks: readonly ReadingTick[]): Promise<void> {
  // A group reads one of the fifteen, never a short plan.
  const plan = calendarPlanById(finished.planId);
  if (plan === null) return;
  const today = calendarDayIn(new Date(), getDeviceTimezone());
  const next: ReadingJourney = {
    id: randomUUID(),
    planId: finished.planId,
    startsOn: isoDate(today),
    createdAt: new Date().toISOString(),
    finishedAt: null,
    groupId: finished.groupId,
    yearOne: finished.yearOne,
    dayOne: finished.dayOne,
  };
  noteChange(readingChanges.journeyKey(next.id));
  await readingDb.putJourney(next);
  if (sends()) await readingChanges.enqueueStart(next, Date.now(), finished.id);
  const state = dayOn(plan, today, today, dayOneOf(finished));
  if (state.kind !== "day") return;
  for (const tick of ticks) {
    if (tick.day !== state.day) continue;
    noteChange(readingChanges.tickKey(next.id, tick.day, tick.position));
    await readingDb.putTick({ ...tick, journeyId: next.id });
    if (sends()) await readingChanges.enqueueTick(next.id, tick.day, tick.position, tick.readAt);
  }
}

// "Stop this plan" (Decision 18): the journey and its ticks leave the phone now and the server when the stop is sent. There is no
// pause, and the plan can be started again at any time.
export async function stopReadingJourney(journeyId: string): Promise<void> {
  noteChange(readingChanges.journeyKey(journeyId));
  try {
    await readingDb.removeJourney(journeyId);
    if (sends()) await readingChanges.enqueueStop(journeyId);
  } catch {
    // The database closed (sign-out).
  }
  emit();
  if (sends()) void syncNow("mutation");
}

// ---------------------------------------------------------------------------------------------------------------- groups

// A journey as the server now holds it, after reading-group created or joined a group with it (prompt 47): it takes the place of
// the phone's copy (the same id when a journey read alone was linked, a new one when the server started it).
export async function keepServerJourney(journey: ReadingJourney): Promise<void> {
  answerWrites += 1;
  try {
    await readingDb.putJourney(journey);
  } catch {
    // The database closed (sign-out).
  }
  emit();
}

// The person left a group, was removed, or the group was deleted (prompt 47): its journeys on the phone read on alone, keeping
// their day one, so their day never moves. With `stop` ("Stop this plan", which the server has already done) the unfinished one
// goes, with its ticks and its waiting changes.
export async function detachGroupJourneys(groupId: string, stop: boolean): Promise<void> {
  answerWrites += 1;
  try {
    for (const journey of await readingDb.listJourneys()) {
      if (journey.groupId !== groupId) continue;
      if (stop && journey.finishedAt === null) {
        await readingChanges.dropJourneyChanges(journey.id);
        await readingDb.removeJourney(journey.id);
      } else {
        await readingDb.putJourney({ ...journey, groupId: null });
      }
    }
  } catch {
    // The database closed (sign-out).
  }
  emit();
}

// Whether a journey's start still waits for the server: a group can be made from it only once the server has it.
export async function journeyStartWaits(journeyId: string): Promise<boolean> {
  try {
    return (await readingChanges.listReadingChanges()).some(
      (change) => change.journeyId === journeyId && change.kind === "start",
    );
  } catch {
    return false;
  }
}

// For the developer panel and the tests: how many reading changes wait for the server.
export function countPendingReadingChanges(): Promise<number> {
  return readingChanges.countReadingChanges().catch(() => 0);
}
