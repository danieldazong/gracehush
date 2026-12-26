import { BIBLE_DAYS_ASKED, BIBLE_DAYS_FROM, BIBLE_MILESTONE_DAYS, READING_PLAN_REFRESH_MS } from "@/constants/app";
import { selectBibleDays } from "@/data/bibleDaysRemote";
import { getDeviceTimezone } from "@/data/mappers";
import { getDataSource } from "@/data/mock/scenario";
import { refreshReading } from "@/data/readingRepository";
import * as bibleDays from "@/db/bibleDays";
import { databaseOpening } from "@/db/database";
import * as readingChanges from "@/db/readingChanges";
import { listTickTimes } from "@/db/readingDb";
import { track } from "@/services/analytics";
import { syncNow } from "@/services/syncEngine";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { isoDate } from "@/utils/planCalendar";
import { calendarDayIn } from "@/utils/zonedTime";

// The days with the Bible (prompt 59): the dates on which the person marked a plan's reading as read, heard one to its end, kept the
// Bible's words on the screen for a minute, or heard the verse of the day or the guided prayer to its end. The date alone, never which of
// these it was. A day is only ever added, on the phone first and then on the server (db/readingChanges.ts, sent by the sync engine), so
// the count works offline, and the number never goes down: the server's days and the phone's are laid together and neither takes one
// away. Nothing here is logged: a date alone says when a person turned to God. On the mock data source nothing is sent or asked.

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // A listener's failure must not stop the others.
    }
  }
}

// Listens for a day added to this phone: by a mark, or from the server.
export function subscribeBibleDays(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const sends = (): boolean => getDataSource() !== "mock";
const canAsk = (): boolean => sends() && selectCanSend(useOfflineStore.getState());
// The phone's own date at a moment.
const dayOf = (at: Date): string => isoDate(calendarDayIn(at, getDeviceTimezone()));

// Every day on this phone, the earliest first. A closed database is no day.
export async function readBibleDays(): Promise<string[]> {
  try {
    return await bibleDays.listBibleDays();
  } catch {
    return [];
  }
}

// Adds days of this phone's own and queues the ones that were not there. True when there was one. A date from before the reading plans
// is a clock set wrong, and nothing is written once the database that was open when the day was made has closed.
async function add(days: readonly string[], opening: number): Promise<boolean> {
  if (databaseOpening() !== opening) return false;
  const added = await bibleDays.addBibleDays(days.filter((day) => day >= BIBLE_DAYS_FROM));
  if (added.length === 0) return false;
  if (sends()) await readingChanges.enqueueBibleDays(added);
  emit();
  if (sends()) void syncNow("mutation");
  return true;
}

// What the count starts from, once for the account: the dates of the plan ticks on this phone, none after today. The plans are brought up
// to date first: on a phone that has just signed in their ticks arrive one by one, and a part of them would be taken for all.
async function tickDays(): Promise<string[]> {
  await refreshReading();
  const today = dayOf(new Date());
  return (await listTickTimes()).map((time) => dayOf(new Date(time))).filter((day) => day <= today);
}

// ---------------------------------------------------------------------------------------------------------------- the refresh

// The minute belongs to one sign-in: at a sign-out the phone keeps nothing, so whoever signs in next asks at once.
let lastRefresh: { opening: number | null; at: number } = { opening: null, at: 0 };
let refreshing: Promise<void> | null = null;

// Lays the server's days beside this phone's, at most once every READING_PLAN_REFRESH_MS of a sign-in unless forced. When neither side has
// one, the count starts from the plan ticks. A day the phone has and the server lacks, though it was sent, goes again: one refused
// while the phone's clock was wrong, or one the app closed on before it was queued. Nothing on the mock, offline or with the database
// closed. It never throws.
export function refreshBibleDays(force = false): Promise<void> {
  if (refreshing !== null) return refreshing;
  const opening = databaseOpening();
  if (!force && lastRefresh.opening === opening && Date.now() - lastRefresh.at < READING_PLAN_REFRESH_MS) return Promise.resolve();
  if (opening === null || !canAsk()) return Promise.resolve();
  refreshing = reconcile(opening).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function reconcile(opening: number): Promise<void> {
  try {
    // What this phone has, and what of it still waits, are read before the server is asked: its answer then holds every other one.
    const mine = await bibleDays.listBibleDays();
    const waiting = new Set((await readingChanges.listReadingChanges()).flatMap((change) => change.value.days ?? []));
    const theirs = await selectBibleDays();
    // An answer that comes after a sign-out is never laid in the next account's database.
    if (!theirs.ok || databaseOpening() !== opening) return;
    lastRefresh = { opening, at: Date.now() };
    if ((await bibleDays.addBibleDays(theirs.data)).length > 0) emit();
    if (mine.length === 0) {
      if (theirs.data.length === 0) await add(await tickDays(), opening);
      return;
    }
    // Of an answer as long as was asked for, what lies before its earliest day cannot be judged.
    const server = new Set(theirs.data);
    const from = theirs.data.length < BIBLE_DAYS_ASKED ? BIBLE_DAYS_FROM : theirs.data[theirs.data.length - 1];
    const today = dayOf(new Date());
    const lost = mine.filter((day) => day >= from && day <= today && !server.has(day) && !waiting.has(day));
    if (lost.length === 0) return;
    await readingChanges.enqueueBibleDays(lost);
    void syncNow("mutation");
  } catch {
    // The database closed (sign-out) while the server was asked or its answer laid down.
  }
}

// ---------------------------------------------------------------------------------------------------------------- the marks

let marking: Promise<void> = Promise.resolve();

// Today is a day with the Bible. The date is taken at once, one mark is made at a time, and a day that is there already writes and sends
// nothing. It never throws.
export function markBibleDay(): Promise<void> {
  const day = dayOf(new Date());
  const opening = databaseOpening();
  if (opening === null) return Promise.resolve();
  marking = marking
    .then(() => mark(day, opening))
    .catch(() => {
      // The database closed (sign-out).
    });
  return marking;
}

// A phone whose list is empty asks the server first: that is where the count starts, once for the account (refreshBibleDays). When the server
// cannot be asked it starts here, from this phone's plan ticks together with this day, and a milestone they reach is not told of.
async function mark(day: string, opening: number): Promise<void> {
  let starts = (await bibleDays.listBibleDays()).length === 0;
  if (starts) {
    await refreshBibleDays(true);
    starts = (await bibleDays.listBibleDays()).length === 0;
  }
  if (!(await add(starts ? [...(await tickDays()), day] : [day], opening)) || starts) return;
  const count = await bibleDays.countBibleDays(`${day.slice(0, 4)}-01-01`, day);
  if (BIBLE_MILESTONE_DAYS.includes(count)) track("bible_milestone_reached", {});
}
