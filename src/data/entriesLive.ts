import {
  ENTRY_CACHE_LIMIT,
  PRAYERS_LIMIT,
  WORD_CALENDAR_KEEP_DAYS,
  WORD_CURRENT_MAX_AGE_MS,
  WORD_DECK_LOOKBACK,
} from "@/constants/app";
import { copy } from "@/constants/copy";
import type { PrayerPatch } from "@/data/columns";
import {
  selectAffirmations,
  selectAffirmationsForEntries,
  selectEntriesPage,
  selectEntry,
  selectHeavyMark,
  selectPrayerRows,
  updateAffirmationFavorite,
  updatePrayerColumns,
} from "@/data/entriesRemote";
import { toAffirmation, toHelpLine, toJournalEntry } from "@/data/mappers";
import { applyPrayerPatch, trackPatch } from "@/data/prayerPatches";
import { getNewestReadyEntry, isListedEntry } from "@/data/selectors";
import * as cache from "@/db/cache";
import { isDatabaseOpen } from "@/db/database";
import * as mutations from "@/db/mutations";
import * as calendar from "@/db/wordCalendar";
import type { Affirmation, CurrentWord, HelpKind, JournalEntry, RepoResult } from "@/types";
import { byPosition } from "@/utils/affirmationOrder";
import { deckWordsOf, selectPoolEntries, type DeckHistoryRow, type DeckReflection } from "@/utils/wordDeck";

// The real source of the Journal's entries and affirmations (step 25), used by journalRepository.ts when the data source is
// Supabase: what this phone already has comes first (the read cache of step 24), then the network, and everything read from the
// network is written to the cache. The cache never breaks a screen: with the database closed, or a row that cannot be read, a
// read gives "nothing cached" and a write is skipped.

// Every row read from the cache is decrypted, so a screen reads what it shows and a few rows more, not the whole cache: a failed
// entry or a stale one is read and then left out. The affirmations of the newest finished entry look at the newest few.
const SPARE_ROWS = 20;
const LATEST_LOOKBACK = 20;

async function safely<T>(task: () => Promise<T>, fallback: T): Promise<T> {
  if (!isDatabaseOpen()) return fallback;
  try {
    return await task();
  } catch {
    return fallback;
  }
}

// The default `keep` of fetchEntry and fetchAffirmations: the answer is always wanted.
const always = () => true;

// Entries read from the server, with the prayer changes this phone has not sent yet on top (step 29), so a change that waits
// never flickers back when the server's copy is read. Without the database there is nothing waiting to know of.
async function withPendingChanges(entries: JournalEntry[]): Promise<JournalEntry[]> {
  const waiting = await safely(() => mutations.listMutations(), []);
  if (waiting.length === 0) return entries;
  const patches = new Map(waiting.map((change) => [change.entryId, change.patch]));
  return entries.map((entry) => {
    const patch = patches.get(entry.id);
    return patch === undefined ? entry : applyPrayerPatch(entry, patch);
  });
}

// ---- what the phone already has ------------------------------------------------------------------------------------------
// The entries the Journal lists, newest first (a failed entry, or one still "processing" long after its request died, is kept
// but not listed).
export async function readCachedEntries(limit: number = ENTRY_CACHE_LIMIT): Promise<JournalEntry[]> {
  const entries = await safely(() => cache.listEntries(Math.min(ENTRY_CACHE_LIMIT, limit + SPARE_ROWS)), []);
  const now = Date.now();
  return entries.filter((entry) => isListedEntry(entry, now)).slice(0, limit);
}

export function readCachedEntry(id: string): Promise<JournalEntry | null> {
  return safely(() => cache.getEntry(id), null);
}

// The cached copy of a reflection by the id this phone gave it (2026-11-10): what Reflection, opened by that id the moment New
// Entry hands the reflection over, finds once the sync engine has written the finished reflection to the cache under its
// server id.
export function readCachedEntryByClientId(clientEntryId: string): Promise<JournalEntry | null> {
  return safely(() => cache.getEntryByClientId(clientEntryId), null);
}

export async function readCachedAffirmations(entryId: string): Promise<Affirmation[]> {
  return safely(() => cache.listAffirmationsForEntry(entryId), []);
}

// The newest finished reflection (one with its devotional), among the newest few the phone has.
async function cachedNewestReady(): Promise<JournalEntry | null> {
  const entries = await safely(() => cache.listEntries(LATEST_LOOKBACK), []);
  const now = Date.now();
  return getNewestReadyEntry(entries.filter((entry) => isListedEntry(entry, now)));
}

// The affirmations of the newest finished reflection the phone has.
export async function readCachedLatestAffirmations(): Promise<Affirmation[]> {
  const latest = await cachedNewestReady();
  return latest === null ? [] : readCachedAffirmations(latest.id);
}

// ---- the Word Deck (2026-11-17) -------------------------------------------------------------------------------------------
// What the three daily reminders carry is dealt from the reflections of the week (utils/wordDeck.ts has the rules). The scheduler
// reads the pool and the calendar from here, writes the calendar after each deal, and Today's card reads the word that last
// arrived. Everything but the card's read throws when the cache cannot be read (a closed database included): a bad read must
// not look like "no reflection", which would cancel the notifications.
export type WordPool = {
  // The reflections the deck draws from that the phone has words for: the week's first, newest first, then older ones.
  reflections: DeckReflection[];
  // The newest finished reflection is one saved before 2026-11-08, a heavy moment with only the person's words and no devotional
  // (so no affirmations): nothing is sent while it is the newest, as since step 28, and an older reflection's words are not used.
  quiet: boolean;
  // The pool's reflections the phone has no affirmations cached for yet: hydrateWordPool fetches them.
  missing: string[];
};

// The reflections of the pool among the newest entries the phone has. An entry still being prepared is not finished, so it never
// counts, and a reflection with no devotional is no reflection of the deck.
async function cachedPoolEntries(now: Date, timeZone: string): Promise<{ picked: ReturnType<typeof selectPoolEntries>; quiet: boolean }> {
  const entries = await cache.listEntries(WORD_DECK_LOOKBACK);
  const nowMs = now.getTime();
  const finished = entries.filter((entry) => entry.status === "ready" && isListedEntry(entry, nowMs));
  const newest = finished[0];
  if (newest === undefined) return { picked: [], quiet: false };
  if (newest.devotional === null) return { picked: [], quiet: true };
  const picked = selectPoolEntries(
    finished.filter((entry) => entry.devotional !== null),
    now,
    timeZone,
  );
  return { picked, quiet: false };
}

export async function readCachedWordPool(now: Date, timeZone: string): Promise<WordPool> {
  const { picked, quiet } = await cachedPoolEntries(now, timeZone);
  const reflections: DeckReflection[] = [];
  const missing: string[] = [];
  for (const { entry, tier } of picked) {
    const affirmations = await cache.listAffirmationsForEntry(entry.id);
    if (affirmations.length === 0) missing.push(entry.id);
    else reflections.push({ entryId: entry.id, tier, words: deckWordsOf(affirmations) });
  }
  return { reflections, quiet, missing };
}

// What each reminder carried or will carry (db/wordCalendar.ts).
export function readCachedWordCalendar(): Promise<DeckHistoryRow[]> {
  return calendar.listWordCalendar();
}

export function writeWordCalendar(rows: readonly DeckHistoryRow[], nowMs: number): Promise<void> {
  return calendar.saveWordCalendar(rows, nowMs, WORD_CALENDAR_KEEP_DAYS * 86_400_000);
}

// The word that last arrived (the reminder that fired last, within WORD_CURRENT_MAX_AGE_MS), with the reflection it is from. Null
// when the calendar has none, or the phone no longer holds that word or reflection: the card then shows the newest reflection's
// word for the current slot, as before the deck. It never throws.
export function readCachedCurrentWord(nowMs: number): Promise<CurrentWord | null> {
  return safely(async () => {
    const row = await calendar.getCurrentWordRow(nowMs, WORD_CURRENT_MAX_AGE_MS);
    if (row === null) return null;
    const [entry, affirmations] = await Promise.all([cache.getEntry(row.entryId), cache.listAffirmationsForEntry(row.entryId)]);
    const affirmation = affirmations.find((candidate) => candidate.id === row.affirmationId);
    if (affirmation === undefined) return null;
    return { affirmation, entry, slot: row.slot, fireAt: row.fireAt };
  }, null);
}

// Fetches, in one request, the affirmations of the pool's reflections that the phone has none cached for (a reflection made
// before the deck existed, or on another phone) and writes them to the cache. True when anything was written. Online only; with no
// answer, or nothing missing, it changes nothing. `keep` answers false once the caller no longer wants the answer.
export async function hydrateWordPool(now: Date, timeZone: string, keep: () => boolean = always): Promise<boolean> {
  const missing: string[] = [];
  try {
    const { picked } = await cachedPoolEntries(now, timeZone);
    for (const { entry } of picked) {
      if (!(await cache.hasAffirmations(entry.id))) missing.push(entry.id);
    }
  } catch {
    return false;
  }
  return fetchMissingAffirmations(missing, keep);
}

// One request for the affirmations of the entries in `missing`, written to the cache entry by entry. True when anything was
// written.
async function fetchMissingAffirmations(missing: readonly string[], keep: () => boolean): Promise<boolean> {
  if (missing.length === 0) return false;
  const result = await selectAffirmationsForEntries(missing);
  if (!result.ok || !keep()) return false;
  const byEntry = new Map<string, Affirmation[]>();
  for (const row of result.data) {
    const affirmation = toAffirmation(row);
    byEntry.set(affirmation.entryId, [...(byEntry.get(affirmation.entryId) ?? []), affirmation]);
  }
  let wrote = false;
  for (const [entryId, list] of byEntry) {
    await safely(async () => {
      await cache.upsertAffirmations(entryId, [...list].sort(byPosition));
      wrote = true;
    }, undefined);
  }
  return wrote;
}

// ---- the Today tab's deck of words (2026-11-20) --------------------------------------------------------------------------
// The deck shows one card for each reflection the Journal lists, so it needs the affirmations of all of them, where the rest of
// the screen needs only the newest reflection's.

// What the phone holds for these entries: each one's affirmations in position order, by entry id. An entry the phone holds none
// for is left out.
export async function readCachedWords(entryIds: readonly string[]): Promise<Record<string, Affirmation[]>> {
  const words: Record<string, Affirmation[]> = {};
  for (const entryId of entryIds) {
    const list = await readCachedAffirmations(entryId);
    if (list.length > 0) words[entryId] = list;
  }
  return words;
}

// Fetches, in one request, the affirmations of those of these entries that the phone has none cached for, and writes them to
// the cache. True when anything was written. Online only; with no answer, or nothing missing, it changes nothing.
export async function hydrateWords(entryIds: readonly string[]): Promise<boolean> {
  const missing: string[] = [];
  try {
    for (const entryId of entryIds) {
      if (!(await cache.hasAffirmations(entryId))) missing.push(entryId);
    }
  } catch {
    return false;
  }
  return fetchMissingAffirmations(missing, always);
}

// The week's count of devotionals, from the entries this phone has: a finished entry that holds a devotional and is not a heavy
// moment, which is never counted (the server's rule, step 22). `since` is the start of the week.
export async function countDevotionalsSince(since: Date): Promise<number> {
  return (await readCachedEntriesSince(since)).filter((entry) => !entry.isCrisis && entry.devotional !== null).length;
}

// The entries this phone has that were made since a moment. The query allows a margin, because created_at is compared as text, and the
// exact test is made on the dates.
export async function readCachedEntriesSince(since: Date): Promise<JournalEntry[]> {
  const bound = new Date(since.getTime() - 36 * 3_600_000).toISOString();
  const entries = await safely(() => cache.listEntriesSince(bound), []);
  return entries.filter((entry) => Date.parse(entry.createdAt) >= since.getTime());
}

// Remembers one entry (the passage of a reflection that was just confirmed).
export function rememberEntry(entry: JournalEntry): Promise<void> {
  return safely(() => cache.upsertEntry(entry), undefined);
}

// ---- from the network, written to the cache ------------------------------------------------------------------------------
export type EntriesPage = {
  entries: JournalEntry[];
  // The created_at to ask the next page from, or null when there is no older entry.
  nextCursor: string | null;
  // How many entries the Journal lists in all: known for the first page only.
  total: number | null;
};

// One page of the Journal. The first page also trims the cache to the newest ENTRY_CACHE_LIMIT entries.
export async function loadEntriesPage(cursor: string | null, limit: number): Promise<RepoResult<EntriesPage>> {
  const result = await selectEntriesPage(cursor, limit);
  if (!result.ok) return result;
  const { rows, nextCursor, total } = result.data;
  const entries = await withPendingChanges(rows.map(toJournalEntry));
  await safely(async () => {
    for (const entry of entries) await cache.upsertEntry(entry);
    if (cursor === null) await cache.pruneEntries(ENTRY_CACHE_LIMIT);
  }, undefined);
  const now = Date.now();
  return {
    ok: true,
    data: {
      entries: entries.filter((entry) => isListedEntry(entry, now)),
      nextCursor,
      total,
    },
  };
}

// One entry of any status, or null when the server has none (it is then removed from the cache). With no answer from the server
// it is the cached copy; with none of those it throws, so the screen shows its error state. `keep` answers false once the caller
// no longer wants the answer (step 33: Realtime has stopped since the read began): the cache is then left as it is.
export async function fetchEntry(id: string, keep: () => boolean = always): Promise<JournalEntry | null> {
  const result = await selectEntry(id);
  if (result.ok) {
    if (result.data === null) {
      if (keep()) await safely(() => cache.removeEntry(id), undefined);
      return null;
    }
    const [entry] = await withPendingChanges([toJournalEntry(result.data)]);
    if (keep()) await safely(() => cache.upsertEntry(entry), undefined);
    return entry;
  }
  const cached = await readCachedEntry(id);
  if (cached !== null) return cached;
  throw new Error(result.code);
}

// The help line of a heavy moment whose reflection the server is still writing (2026-12-27), by the id this phone gave the entry. Null
// for an entry that is not marked, and with no answer. Nothing is written: the sync engine brings the entry itself.
export async function fetchWaitingHelp(clientEntryId: string): Promise<HelpKind | null> {
  const result = await selectHeavyMark(clientEntryId);
  return result.ok && result.data !== null ? toHelpLine(result.data) : null;
}

// A saved prayer whose reflection is being written (repository's markReflecting, prompt 42): the cached copy says so until the
// server's own change replaces it. Its time is kept. Never throws.
export async function markCachedReflecting(entryId: string): Promise<void> {
  await safely(async () => {
    const cached = await cache.getEntry(entryId);
    if (cached !== null && cached.status === "prayer") await cache.upsertEntry({ ...cached, status: "processing" });
  }, undefined);
}

// ---- prayers (step 29) -----------------------------------------------------------------------------------------------------
// The entries the phone has that are prayers, newest first, with the changes not sent yet already in them (a change is written
// to the cached entry when it is made).
export async function readCachedPrayerEntries(): Promise<JournalEntry[]> {
  return safely(() => cache.listPrayerEntries(), []);
}

// Every prayer the server has (up to PRAYERS_LIMIT), with this phone's waiting changes on top, written to the cache. A cached
// prayer the server no longer counts as one (changed on another phone) is no prayer in the cache either, unless a change made
// here says otherwise; that is known only when the server's list is whole.
export async function loadPrayerEntries(): Promise<RepoResult<JournalEntry[]>> {
  const result = await selectPrayerRows();
  if (!result.ok) return result;
  const entries = await withPendingChanges(result.data.map(toJournalEntry));
  await safely(async () => {
    for (const entry of entries) await cache.upsertEntry(entry);
    if (result.data.length >= PRAYERS_LIMIT) return;
    const listed = new Set(entries.map((entry) => entry.id));
    const waiting = new Set((await mutations.listMutations()).map((change) => change.entryId));
    for (const cached of await cache.listPrayerEntries()) {
      if (!listed.has(cached.id) && !waiting.has(cached.id)) {
        await cache.upsertEntry(applyPrayerPatch(cached, trackPatch(false)));
      }
    }
  }, undefined);
  return { ok: true, data: entries.filter((entry) => entry.prayer !== null) };
}

// A prayer change made on this phone: the cached entry shows it at once and the queue keeps it until the sync engine has sent
// it. `build` checks the entry and gives the change, or a failure; nothing is written then. The caller wakes the engine.
export async function changePrayer(
  entryId: string,
  build: (entry: JournalEntry) => RepoResult<PrayerPatch>,
): Promise<RepoResult<JournalEntry>> {
  const message = copy.prayers.errors.save;
  const entry = await readCachedEntry(entryId);
  if (entry === null) return { ok: false, code: "NOT_FOUND", message };
  // A reflection, or a saved prayer (prompt 42); never one being saved or reflected.
  if (entry.status !== "ready" && entry.status !== "prayer") return { ok: false, code: "INVALID", message };
  const built = build(entry);
  if (!built.ok) return built;
  const next = applyPrayerPatch(entry, built.data);
  try {
    await cache.upsertEntry(next);
    try {
      await mutations.enqueuePatch(entryId, built.data);
    } catch (error) {
      // The change could not be kept, so the entry must not show it.
      await cache.upsertEntry(entry).catch(() => undefined);
      throw error;
    }
  } catch {
    return { ok: false, code: "UNKNOWN", message };
  }
  return { ok: true, data: next };
}

// What sending one waiting change gave (the sync engine acts on it): saved, or the entry is gone, or the server's status and
// the database's code.
export type PrayerSendOutcome =
  | { kind: "saved" }
  | { kind: "gone" }
  | { kind: "failed"; status: number; code: string };

// Sends a waiting change. When the server took it, the cache gets the entry as the server now has it, with any change made
// while this one was on its way on top, and the change leaves the queue unless such a change was merged into it (it goes next).
// An entry the server no longer has leaves the cache.
export async function sendPrayerChange(change: mutations.PendingChange): Promise<PrayerSendOutcome> {
  const result = await updatePrayerColumns(change.entryId, change.patch);
  if (!result.ok) return { kind: "failed", status: result.status, code: result.code };
  const removed = await mutations.removeMutation(change.entryId, change.revision);
  if (result.row === null) {
    await cache.removeEntry(change.entryId);
    return { kind: "gone" };
  }
  const saved = toJournalEntry(result.row);
  const later = removed ? null : await mutations.getMutation(change.entryId);
  await cache.upsertEntry(later === null ? saved : applyPrayerPatch(saved, later.patch));
  return { kind: "saved" };
}

// A change the server refused for good: it leaves the queue (unless another was merged into it while it was on its way, which
// then goes next), and the entry is read again so the phone shows what the server has. True when the change was dropped.
export async function dropPrayerChange(change: mutations.PendingChange): Promise<boolean> {
  if (!(await mutations.removeMutation(change.entryId, change.revision))) return false;
  const result = await selectEntry(change.entryId);
  if (result.ok) {
    if (result.data === null) await cache.removeEntry(change.entryId);
    else await cache.upsertEntry(toJournalEntry(result.data));
  }
  return true;
}

// A reflection was deleted for good (step 29b): its cached entry, its affirmations and any prayer change that waited for it go. A
// closed database is "nothing cached".
export async function forgetEntry(entryId: string): Promise<void> {
  await safely(() => cache.removeEntry(entryId), undefined);
  await safely(() => mutations.dropMutation(entryId), undefined);
}

// The affirmations of an entry, with the same fallbacks and the same `keep` as fetchEntry.
export async function fetchAffirmations(entryId: string, keep: () => boolean = always): Promise<Affirmation[]> {
  const result = await selectAffirmations(entryId);
  if (result.ok) {
    const list = result.data.map(toAffirmation).sort(byPosition);
    if (keep()) await safely(() => cache.upsertAffirmations(entryId, list), undefined);
    return list;
  }
  const cached = await readCachedAffirmations(entryId);
  if (cached.length > 0) return cached;
  throw new Error(result.code);
}

// The affirmations of the newest finished entry the phone has, which is the first page after a refresh.
export async function fetchLatestAffirmations(): Promise<Affirmation[]> {
  const latest = await cachedNewestReady();
  return latest === null ? [] : fetchAffirmations(latest.id);
}

// Saves a favorite. The cache follows only when the server accepted it.
export async function saveFavorite(id: string, value: boolean): Promise<RepoResult<Affirmation>> {
  const result = await updateAffirmationFavorite(id, value);
  if (!result.ok) return result;
  const saved = toAffirmation(result.data);
  await safely(() => cache.upsertAffirmations(saved.entryId, [saved]), undefined);
  return { ok: true, data: saved };
}

// The whole list of an entry's affirmations as the server now has it (add-affirmation's answer, 2026-11-09): every row is written
// to the cache by id, so a lock-screen slot that moved from one affirmation to another is right on both.
export function replaceAffirmations(entryId: string, list: readonly Affirmation[]): Promise<void> {
  return safely(() => cache.upsertAffirmations(entryId, list), undefined);
}
