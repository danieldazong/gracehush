import { randomUUID } from "expo-crypto";

import { readPlan } from "@/api/journalApi";
import { READING_PLAN_FILE_MAX_AGE_MS, READING_PLAN_REFRESH_MS, READING_PLANS_MAX_OPEN } from "@/constants/app";
import { copy } from "@/constants/copy";
import { planById } from "@/constants/readingPlans";
import { getDataSource } from "@/data/mock/scenario";
import { selectJourneys, selectTicks } from "@/data/readingRemote";
import { isDatabaseOpen } from "@/db/database";
import * as readingChanges from "@/db/readingChanges";
import * as readingDb from "@/db/readingDb";
import { subscribe as subscribeSync, syncNow } from "@/services/syncEngine";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { ReadingJourney, ReadingTick, ReadPlanResponse, RepoResult } from "@/types";
import { isoDate } from "@/utils/planCalendar";
import { completedDays } from "@/utils/planProgress";
import type { CalendarDay } from "@/utils/zonedTime";

// The reading plans (prompt 45). The phone's copy is what every screen shows (db/readingDb.ts), and every change is made there
// first and queued for the server (db/readingChanges.ts, sent by the sync engine): a plan is started, a reading ticked and a plan
// stopped offline as well as online, and nothing waits for the AI permission, because none of it goes to an AI. The server's
// rows are read at most once a minute and laid under the phone's unsent changes. A plan's file comes from read-plan once and is
// kept; it is asked for again when the kept copy is a week old and the phone is online. The server keeps the rules (at most three
// unfinished plans, never the same plan twice), and the same rules are checked here first, so the usual case never reaches a
// refusal; the engine tells the person when the server refuses anyway (store/noticeStore.ts). On the mock data source nothing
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

// ---------------------------------------------------------------------------------------------------------------- the refresh

let lastRefreshAt = 0;
let refreshing: Promise<void> | null = null;

// Lays the server's journeys and ticks under this phone's unsent changes, at most once every READING_PLAN_REFRESH_MS unless
// forced: a journey the server no longer has goes (unless its start still waits here), a journey it has comes (unless its stop
// waits here), a finish or a tick that waits here stands, and everything else is the server's. Nothing on the mock, offline or
// with the database closed. It never throws.
export function refreshReading(force = false): Promise<void> {
  if (refreshing !== null) return refreshing;
  if (!force && Date.now() - lastRefreshAt < READING_PLAN_REFRESH_MS) return Promise.resolve();
  if (!canAsk() || !isDatabaseOpen()) return Promise.resolve();
  refreshing = reconcile().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function reconcile(): Promise<void> {
  const [journeys, ticks] = await Promise.all([selectJourneys(), selectTicks()]);
  if (!journeys.ok || !ticks.ok) return;
  lastRefreshAt = Date.now();
  let changed = false;
  try {
    const pending = await readingChanges.listReadingChanges();
    const starting = new Set(pending.filter((change) => change.kind === "start").map((change) => change.journeyId));
    const stopping = new Set(pending.filter((change) => change.kind === "stop").map((change) => change.journeyId));
    const finishing = new Set(pending.filter((change) => change.kind === "finish").map((change) => change.journeyId));
    const ticking = new Set(
      pending.filter((change) => change.kind === "tick" || change.kind === "untick").map((change) => change.key),
    );
    const local = await readingDb.listJourneys();
    const serverIds = new Set(journeys.data.map((journey) => journey.id));
    for (const journey of local) {
      if (!serverIds.has(journey.id) && !starting.has(journey.id)) {
        await readingDb.removeJourney(journey.id);
        changed = true;
      }
    }
    const localById = new Map(local.map((journey) => [journey.id, journey]));
    for (const journey of journeys.data) {
      if (stopping.has(journey.id) || starting.has(journey.id)) continue;
      const mine = localById.get(journey.id);
      const next = finishing.has(journey.id) && mine !== undefined ? { ...journey, finishedAt: mine.finishedAt } : journey;
      if (mine === undefined || !sameJourney(mine, next)) {
        await readingDb.putJourney(next);
        changed = true;
      }
      const theirs = new Map(
        ticks.data.filter((tick) => tick.journeyId === journey.id).map((tick) => [keyOf(tick), tick] as const),
      );
      const ours = new Map((await readingDb.listTicks(journey.id)).map((tick) => [keyOf(tick), tick] as const));
      for (const [key, tick] of theirs) {
        if (!ours.has(key) && !ticking.has(key)) {
          await readingDb.putTick(tick);
          changed = true;
        }
      }
      for (const [key, tick] of ours) {
        if (!theirs.has(key) && !ticking.has(key)) {
          await readingDb.removeTick(tick.journeyId, tick.day, tick.position);
          changed = true;
        }
      }
    }
  } catch {
    // The database closed (sign-out) while the answer was being laid down.
  }
  if (changed) emit();
}

const keyOf = (tick: ReadingTick): string => readingChanges.tickKey(tick.journeyId, tick.day, tick.position);

const sameJourney = (a: ReadingJourney, b: ReadingJourney): boolean =>
  a.planId === b.planId && a.startsOn === b.startsOn && a.createdAt === b.createdAt && a.finishedAt === b.finishedAt;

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

// Starts a plan on this phone, from `startsOn` (today, or the plan's next start date): the journey is saved and its start queued,
// so it works offline. The server's two rules are checked here first (INVALID, with the notice the Bible tab would show).
export async function startReadingJourney(planId: string, startsOn: CalendarDay): Promise<RepoResult<ReadingJourney>> {
  if (planById(planId) === null) return failure("NOT_FOUND", copy.reading.state.unavailablePlan);
  try {
    const open = (await readingDb.listJourneys()).filter((journey) => journey.finishedAt === null);
    if (open.some((journey) => journey.planId === planId)) return failure("INVALID", copy.reading.notice.duplicate);
    if (open.length >= READING_PLANS_MAX_OPEN) return failure("INVALID", copy.reading.notice.limit);
    const journey: ReadingJourney = {
      id: randomUUID(),
      planId,
      startsOn: isoDate(startsOn),
      createdAt: new Date().toISOString(),
      finishedAt: null,
    };
    await readingDb.putJourney(journey);
    if (sends()) await readingChanges.enqueueStart(journey);
    emit();
    if (sends()) void syncNow("mutation");
    return { ok: true, data: journey };
  } catch {
    return failure("UNKNOWN", copy.reading.state.unavailablePlan);
  }
}

// One reading marked as read, or taken back. Saved on the phone at once and sent later; the plan is finished when this completes
// its last day.
export async function setReadingRead(journeyId: string, day: number, position: number, read: boolean): Promise<void> {
  try {
    const readAt = new Date().toISOString();
    if (read) await readingDb.putTick({ journeyId, day, position, readAt });
    else await readingDb.removeTick(journeyId, day, position);
    if (sends()) {
      if (read) await readingChanges.enqueueTick(journeyId, day, position, readAt);
      else await readingChanges.enqueueUntick(journeyId, day, position);
    }
    await finishIfComplete(journeyId);
  } catch {
    // The database closed (sign-out).
  }
  emit();
  if (sends()) void syncNow("mutation");
}

// "Mark as complete": every reading of the day that is not ticked yet is ticked.
export async function completeReadingDay(journeyId: string, day: number, positions: readonly number[]): Promise<void> {
  try {
    const readAt = new Date().toISOString();
    const ticked = new Set((await readingDb.listTicks(journeyId)).filter((tick) => tick.day === day).map((tick) => tick.position));
    for (const position of positions) {
      if (ticked.has(position)) continue;
      await readingDb.putTick({ journeyId, day, position, readAt });
      if (sends()) await readingChanges.enqueueTick(journeyId, day, position, readAt);
    }
    await finishIfComplete(journeyId);
  } catch {
    // The database closed (sign-out).
  }
  emit();
  if (sends()) void syncNow("mutation");
}

// A journey whose every day is complete is finished (Decision 17), once: a finished journey stays finished.
async function finishIfComplete(journeyId: string): Promise<void> {
  const journey = await readingDb.getJourney(journeyId);
  if (journey === null || journey.finishedAt !== null) return;
  const kept = await readingDb.getKeptPlan(journey.planId);
  if (kept === null) return;
  const ticks = await readingDb.listTicks(journeyId);
  if (completedDays(kept.file, ticks).size < kept.file.totalDays) return;
  const finishedAt = new Date().toISOString();
  await readingDb.setJourneyFinished(journeyId, finishedAt);
  if (sends()) await readingChanges.enqueueFinish(journeyId, finishedAt);
}

// "Stop this plan" (Decision 18): the journey and its ticks leave the phone now and the server when the stop is sent. There is no
// pause, and the plan can be started again at any time.
export async function stopReadingJourney(journeyId: string): Promise<void> {
  try {
    await readingDb.removeJourney(journeyId);
    if (sends()) await readingChanges.enqueueStop(journeyId);
  } catch {
    // The database closed (sign-out).
  }
  emit();
  if (sends()) void syncNow("mutation");
}

// For the developer panel and the tests: how many reading changes wait for the server.
export function countPendingReadingChanges(): Promise<number> {
  return readingChanges.countReadingChanges().catch(() => 0);
}
