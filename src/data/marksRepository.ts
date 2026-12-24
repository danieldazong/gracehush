import { READING_PLAN_REFRESH_MS } from "@/constants/app";
import type { VersePlace } from "@/constants/verseOfDay";
import { selectMarks } from "@/data/marksRemote";
import { getDataSource } from "@/data/mock/scenario";
import * as bibleMarks from "@/db/bibleMarks";
import { databaseOpening } from "@/db/database";
import * as readingChanges from "@/db/readingChanges";
import { syncNow } from "@/services/syncEngine";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { BibleMark, MarkColor } from "@/types";

// The highlighted and saved verses (prompt 52). The phone's copy is what every screen shows (db/bibleMarks.ts). A change is made there
// at once and queued for the server with the verse's whole state (db/readingChanges.ts, one row per verse, sent by the sync
// engine), so it works offline, and of two phones the last change made to a verse wins, its color and its save together. The
// server's rows are read at most once a minute and laid under what this phone changed. Nothing here goes to an AI, is counted
// or logged. On the mock data source nothing is sent or asked.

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

// Listens for a change to the marks on this phone: made here, or laid down from the server.
export function subscribeMarks(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const sends = (): boolean => getDataSource() !== "mock";
const canAsk = (): boolean => sends() && selectCanSend(useOfflineStore.getState());

// ---------------------------------------------------------------------------------------------------------------- reading

// Every mark on this phone, in no order. A closed database is no mark.
export async function readMarks(): Promise<BibleMark[]> {
  try {
    return await bibleMarks.listMarks();
  } catch {
    return [];
  }
}

export async function readChapterMarks(book: string, chapter: number): Promise<BibleMark[]> {
  try {
    return await bibleMarks.listChapterMarks(book, chapter);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------------------------- the changes

// The keys of the verses changed on this phone while the server is being asked (null while it is not). A verse names its key here
// before it is written: changed and sent meanwhile, it waits in no list by the time the answer is laid down, and an answer older
// than it would undo it.
let changedSince: Set<string> | null = null;

// One change at a time, the refresh's own writing included: each reads a verse's state, changes one half of it and writes it
// back, and two at once (a color and a save pressed together) would lose one.
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.catch(() => undefined);
  return run;
}

// Changes every verse of the place, on the phone and in the queue. True when the phone kept it: false is a closed database
// (sign-out).
function change(place: VersePlace, next: (mark: BibleMark) => BibleMark): Promise<boolean> {
  return serial(async () => {
    const { book, chapter, first, last } = place;
    try {
      const kept = new Map((await bibleMarks.listChapterMarks(book, chapter)).map((mark) => [mark.verse, mark]));
      for (let verse = first; verse <= last; verse += 1) {
        const mark = next(kept.get(verse) ?? { book, chapter, verse, color: null, savedAt: null });
        changedSince?.add(readingChanges.markKey(mark));
        if (mark.color === null && mark.savedAt === null) await bibleMarks.removeMark(mark);
        else await bibleMarks.putMark(mark);
        if (sends()) await readingChanges.enqueueMark(mark);
      }
    } catch {
      return false;
    }
    emit();
    if (sends()) void syncNow("mutation");
    return true;
  });
}

// Highlights the verses in a color, or takes their color off (null). A saved verse stays saved.
export function highlightVerses(place: VersePlace, color: MarkColor | null): Promise<boolean> {
  return change(place, (mark) => ({ ...mark, color }));
}

// Saves the verses, or takes the save off. One moment for all of them: verses saved together are one passage in the list. A
// highlighted verse keeps its color.
export function saveVerses(place: VersePlace, saved: boolean): Promise<boolean> {
  const savedAt = saved ? new Date().toISOString() : null;
  return change(place, (mark) => ({ ...mark, savedAt }));
}

// ---------------------------------------------------------------------------------------------------------------- the refresh

// The minute belongs to one sign-in: at a sign-out the phone keeps nothing, so whoever signs in next asks at once.
let lastRefresh: { opening: number | null; at: number } = { opening: null, at: 0 };
let refreshing: Promise<void> | null = null;

// Lays the server's marks under this phone's own changes, at most once every READING_PLAN_REFRESH_MS of a sign-in unless forced.
// A verse that waited when the server was asked, or that was changed on this phone since, keeps what the phone has; everything
// else is the server's: what it no longer has goes, and what it has comes. Nothing on the mock, offline or with the database
// closed. It never throws.
export function refreshMarks(force = false): Promise<void> {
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
  const since = new Set<string>();
  changedSince = since;
  try {
    // What waits is read before the server is asked, and between two changes, never in the middle of one; what is changed from here
    // on is in `since`, looked at when it is needed.
    const waiting = new Set((await serial(() => readingChanges.listReadingChanges())).map((item) => item.key));
    const theirs = await selectMarks();
    // An answer that comes after a sign-out is never laid in the next account's database.
    if (!theirs.ok || databaseOpening() !== opening) return;
    lastRefresh = { opening, at: Date.now() };
    if (await serial(() => lay(theirs.data, (key) => waiting.has(key) || since.has(key)))) emit();
  } catch {
    // The database closed (sign-out) while the server was asked or its answer laid down.
  } finally {
    changedSince = null;
  }
}

// True when it changed anything on the phone.
async function lay(theirs: readonly BibleMark[], held: (key: string) => boolean): Promise<boolean> {
  let changed = false;
  const ours = new Map((await bibleMarks.listMarks()).map((mark) => [readingChanges.markKey(mark), mark]));
  const server = new Set<string>();
  for (const mark of theirs) {
    const key = readingChanges.markKey(mark);
    server.add(key);
    const mine = ours.get(key);
    if (held(key) || (mine !== undefined && mine.color === mark.color && mine.savedAt === mark.savedAt)) continue;
    await bibleMarks.putMark(mark);
    changed = true;
  }
  for (const [key, mark] of ours) {
    if (server.has(key) || held(key)) continue;
    await bibleMarks.removeMark(mark);
    changed = true;
  }
  return changed;
}
