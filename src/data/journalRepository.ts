// The data the screens read and write. The profile (step 17), the entries, the affirmations and the usage (step 25), and the prayers (step 29) are real: they come from Supabase through the read cache of step 24, unless the data source is the mock (a development switch). Keep the names and argument order.
import {
  addAffirmation as addAffirmationOnServer,
  deleteEntry as deleteEntryOnServer,
  processEntry,
} from "@/api/journalApi";
import {
  AMBIENT_SOUNDS,
  BIBLE_TRANSLATIONS,
  DEFAULT_BIBLE_TRANSLATION,
  FREE_DEVOTIONALS_PER_WEEK,
  MAX_GRATITUDE_NOTE_LENGTH,
  WEEK_STARTS_ON,
} from "@/constants/app";
import { copy } from "@/constants/copy";
import type { PrayerPatch } from "@/data/columns";
import * as live from "@/data/entriesLive";
import { selectReflectionStreak } from "@/data/entriesRemote";
import { getDeviceTimezone, toAffirmation, toJournalEntry, toUserProfile } from "@/data/mappers";
import { addMockAffirmation, addMockEntry, addMockPrayer, getMockDb, removeMockEntry } from "@/data/mock/db";
import {
  getDataSource,
  getEntriesPageSize,
  takeMockNetworkFailure,
  takeMockPrayerMutationFailure,
  takeMockSubmitOutcome,
  type MockSubmitOutcome,
} from "@/data/mock/scenario";
import { toPendingEntry } from "@/data/pendingEntries";
import { answerPatch, notePatch, trackPatch, unanswerPatch } from "@/data/prayerPatches";
import { toListedPrayer, withWaitingPrayers } from "@/data/selectors";
import { isDatabaseOpen } from "@/db/database";
import * as mutations from "@/db/mutations";
import * as outbox from "@/db/outbox";
import { hasAiPermission } from "@/services/aiPermission";
import { scheduleProfileSync, syncProfile } from "@/services/profileSync";
import { getSupabaseUserId } from "@/services/supabaseClient";
import { useEntitlementStore } from "@/store/entitlementStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { useOnboardingStore } from "@/store/onboardingStore";
import { useProfilePrefsStore } from "@/store/profilePrefsStore";
import type {
  Affirmation,
  AmbientDefault,
  BibleTranslation,
  CurrentWord,
  HelpKind,
  HomeEntry,
  InputType,
  JournalEntry,
  ListedPrayer,
  MarkAnsweredInput,
  OutboxItem,
  PlanUsage,
  ProcessEntryRequest,
  ProcessingStage,
  ProcessOutcome,
  ProfilePatch,
  RepoResult,
  SubscriptionTier,
  UserProfile,
} from "@/types";
import { byPosition } from "@/utils/affirmationOrder";
import { answeredDateToTimestamp, isValidAnsweredDate } from "@/utils/prayerDates";
import { weekWindow } from "@/utils/week";
import { deckWordsOf, selectPoolEntries, type DeckHistoryRow } from "@/utils/wordDeck";
import { calendarDayIn, isTimeZone } from "@/utils/zonedTime";

// Where the real server answers: the free limit is checked before the devotional is written, so a "limit" outcome stops
// earlier. A heavy moment ("crisis") is a whole reflection since 2026-11-08, so it goes through every stage.
const STAGES: Record<MockSubmitOutcome, readonly ProcessingStage[]> = {
  ready: ["receiving", "reflecting", "preparing"],
  crisis: ["receiving", "reflecting", "preparing"],
  failed: ["receiving", "reflecting"],
  limit: ["receiving"],
  too_short: ["receiving"],
};
const STAGE_MS = 1200;

// Simulates the network in dev so screens show their loading state.
function simulateLatency(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, __DEV__ ? 300 : 0));
}

// Freshly mapped on every call, so a screen can never change the rows by accident.
function readEntries(): JournalEntry[] {
  return getMockDb()
    .entries.map(toJournalEntry)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function readAffirmations(entryId: string): Affirmation[] {
  const { affirmations } = getMockDb();
  return affirmations
    .filter((row) => row.entry_id === entryId)
    .map(toAffirmation)
    .sort(byPosition);
}

// The next week start at 00:00 local. When today is that day, it is a week away.
function nextWeekStart(now: Date): Date {
  const daysUntil = (WEEK_STARTS_ON - now.getDay() + 7) % 7 || 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntil);
}

// The reminder times are the ones saved on this device, so an edit on Profile reaches the Journal's current
// slot and Reflection's times at once (the profile sync keeps them in step with users_profile).
function readMockProfile(): UserProfile {
  return {
    ...toUserProfile(getMockDb().profile),
    reminders: { ...useOnboardingStore.getState().reminders },
  };
}

// The signed-in user's profile as this device knows it: the sign-up date, the plan and the settings from the last sync,
// the settings changed since then (not yet sent) on top, and the reminder times from the onboarding store. Null until
// the first sync has finished.
function readLocalProfile(userId: string): UserProfile | null {
  const entry = useProfilePrefsStore.getState().byUser[userId];
  if (entry === undefined || entry.snapshot === null) return null;
  const { unsent, snapshot } = entry;
  return {
    id: userId,
    createdAt: snapshot.createdAt,
    subscriptionTier: snapshot.subscriptionTier,
    reminders: { ...useOnboardingStore.getState().reminders },
    timezone: getDeviceTimezone(),
    ambientSound: unsent.ambientSound ?? snapshot.ambientSound,
    ambientVolume: unsent.ambientVolume ?? snapshot.ambientVolume,
    affirmationsEnabled: unsent.affirmationsEnabled ?? snapshot.affirmationsEnabled,
    bibleTranslation: unsent.bibleTranslation ?? snapshot.bibleTranslation,
  };
}

// Never waits for the network once the account has synced, so Journal, Reflection and Profile open offline and as
// fast as they did on the mock. The first call after sign-in waits for the sync the app already started (one request).
// Failing to read the profile at all throws: the hooks that call this already show their error state and retry on the
// next focus.
export async function getProfile(): Promise<UserProfile> {
  if (getDataSource() === "mock") {
    await simulateLatency();
    return readMockProfile();
  }
  const userId = getSupabaseUserId();
  if (userId === null) throw new Error("There is no signed-in user.");
  const known = readLocalProfile(userId);
  if (known !== null) return known;
  // The sync saves the profile as soon as it has read the row, so even a sync that failed later (while sending an
  // edit) leaves one to show. Only a sync that could not read the row leaves nothing.
  await syncProfile();
  const afterSync = readLocalProfile(userId);
  if (afterSync === null) throw new Error(copy.profile.errors.load);
  return afterSync;
}

// What the screens show as the plan (step 30): what RevenueCat last reported for the signed-in account, otherwise the server's
// plan (getKnownTier). RevenueCat's answer arrives first after a purchase, so the screens follow it at once.
function shownTier(): SubscriptionTier | null {
  return shownTierFor(getSupabaseUserId());
}

// The same plan for a given account (2026-11-19: the picture's tag reads it with Clerk's own user id, which equals the
// Supabase session's once the session is set). On the mock data source it is the mock plan, as Profile's plan card shows it.
// Null until RevenueCat has answered for this account or the first profile sync has read the server's plan.
export function shownTierFor(userId: string | null): SubscriptionTier | null {
  if (getDataSource() === "mock") return getMockSubscriptionTier();
  const entitlement = useEntitlementStore.getState();
  if (userId !== null && entitlement.userId === userId && entitlement.tier !== null) return entitlement.tier;
  return knownTierFor(userId);
}

// What Profile and the Paywall show of the plan. The mock data says what the Profile design says ("2 of 3 audio devotionals
// used this week"). Otherwise the plan is the one the screens show (shownTier), and on the free plan the count is of the
// devotionals this phone has this week, in the time zone of the profile and with the week the server uses (utils/week.ts):
// it needs no network, so Profile opens offline. It is a number to show and nothing more. Only the server's 402 opens the
// Paywall, because only the server counts every device.
export async function getUsage(): Promise<PlanUsage> {
  if (getDataSource() === "mock") {
    await simulateLatency();
    const { subscriptionTier: tier } = toUserProfile(getMockDb().profile);
    const resetsAt = nextWeekStart(new Date()).toISOString();
    // Fixed mock data, not counted from the entries, which would give a different number on each weekday. Both paid tiers are
    // unlimited.
    return tier === "free"
      ? { tier, used: 2, limit: FREE_DEVOTIONALS_PER_WEEK, resetsAt }
      : { tier, used: 0, limit: null, resetsAt };
  }
  const tier = shownTier() ?? "free";
  const zone = await getProfile().then(
    (profile) => profile.timezone,
    () => getDeviceTimezone(),
  );
  const week = weekWindow(new Date(), zone);
  const resetsAt = week.end.toISOString();
  if (tier !== "free") return { tier, used: 0, limit: null, resetsAt };
  // A person who was paying earlier in the week and lapsed can have made more than the limit: the card shows the limit.
  const made = await live.countDevotionalsSince(week.start);
  return { tier, used: Math.min(made, FREE_DEVOTIONALS_PER_WEEK), limit: FREE_DEVOTIONALS_PER_WEEK, resetsAt };
}

// The run of reflection days for Journal Home's chip (step 33), counted by the server from every entry the account has, in the
// time zone `tz` (the profile's). The last answer is kept in memory for the account and the day it was counted, so a failed call
// later that day answers it. null for the mock data, and when the server has not answered today: Journal then counts what the
// phone holds (getReflectionDays).
let keptStreak: { key: string; days: number } | null = null;

export async function getReflectionStreak(tz: string): Promise<number | null> {
  if (getDataSource() === "mock") return null;
  const userId = getSupabaseUserId();
  if (userId === null) return null;
  const day = calendarDayIn(new Date(), isTimeZone(tz) ? tz : "UTC");
  const key = `${userId}|${tz}|${day.year}-${day.month}-${day.day}`;
  const result = await selectReflectionStreak(tz);
  if (result.ok) {
    keptStreak = { key, days: result.data };
    return result.data;
  }
  return keptStreak?.key === key ? keptStreak.days : null;
}

// What this phone has, newest first: Profile counts it and the developer panel reads it. The mock data: every entry, every
// status. The real source: the entries the Journal lists, from the read cache.
export async function listEntries(): Promise<JournalEntry[]> {
  if (getDataSource() === "mock") {
    await simulateLatency();
    return readEntries();
  }
  return live.readCachedEntries();
}

// The first thing Journal Home and Reflection show is what the phone already has, so these read the read cache and nothing
// else (step 25). The mock data has no cache: they answer nothing, and the screens go straight to the mock reads below.
export async function readCachedEntries(): Promise<JournalEntry[]> {
  return getDataSource() === "mock" ? [] : live.readCachedEntries(getEntriesPageSize());
}

// Whether an entry is a heavy moment, as this phone has it (2026-11-08). Since then a heavy moment may be a prayer its person
// marked, and Prayers asks before it sends an analytics event, because no event is about a heavy moment (Analytics Rules). It
// never throws, and an entry the phone does not have is not one.
export async function isHeavyMoment(entryId: string): Promise<boolean> {
  if (getDataSource() === "mock") return readEntries().some((entry) => entry.id === entryId && entry.isCrisis);
  const entry = await live.readCachedEntry(entryId).catch(() => null);
  return entry?.isCrisis === true;
}

// Whether this phone holds a heavy moment made since a moment (prompt 59): for a week after one, the year's count says no milestone. It is
// asked for that row alone, and nothing about it is sent, logged or explained.
export async function hadHeavyMomentSince(since: Date): Promise<boolean> {
  if (getDataSource() === "mock") return readEntries().some((entry) => entry.isCrisis && Date.parse(entry.createdAt) >= since.getTime());
  return (await live.readCachedEntriesSince(since)).some((entry) => entry.isCrisis);
}

export async function readCachedEntry(id: string): Promise<JournalEntry | null> {
  return getDataSource() === "mock" ? null : live.readCachedEntry(id);
}

export async function readCachedAffirmations(entryId: string): Promise<Affirmation[]> {
  return getDataSource() === "mock" ? [] : live.readCachedAffirmations(entryId);
}

export async function readCachedLatestAffirmations(): Promise<Affirmation[]> {
  return getDataSource() === "mock" ? [] : live.readCachedLatestAffirmations();
}

// What the affirmation notifications are made from (step 28; the Word Deck since 2026-11-17): the reflections of the week, with
// their words, from this phone only, never the network (utils/wordDeck.ts has the rules). A heavy moment's affirmations are
// sent like any other's; one saved before 2026-11-08 has none, and nothing is sent while it is the newest reflection (`quiet`).
// The real source throws when the cache cannot be read, so the scheduler then changes nothing. The mock data's own rows in
// development.
export type WordPool = live.WordPool;

export async function readWordPool(now: Date, timeZone: string): Promise<WordPool> {
  if (getDataSource() === "mock") {
    const finished = readEntries().filter((entry) => entry.status === "ready");
    const newest = finished[0];
    if (newest === undefined) return { reflections: [], quiet: false, missing: [] };
    if (newest.devotional === null) return { reflections: [], quiet: true, missing: [] };
    const picked = selectPoolEntries(
      finished.filter((entry) => entry.devotional !== null),
      now,
      timeZone,
    );
    return {
      reflections: picked.map(({ entry, tier }) => ({
        entryId: entry.id,
        tier,
        words: deckWordsOf(readAffirmations(entry.id)),
      })),
      quiet: false,
      missing: [],
    };
  }
  return live.readCachedWordPool(now, timeZone);
}

// What each reminder carried or will carry (the local table word_calendar): the scheduler reads it before a deal and writes the
// new deal after. The calendar is the phone's, whatever the data source, and a bad read throws (the scheduler then changes nothing).
export function readWordCalendar(): Promise<DeckHistoryRow[]> {
  return live.readCachedWordCalendar();
}

export function saveWordCalendar(rows: readonly DeckHistoryRow[], nowMs: number): Promise<void> {
  return live.writeWordCalendar(rows, nowMs);
}

// The word that last arrived, for Today's card: from the calendar, with the reflection it is from. Null when there is none (the
// card then shows the newest reflection's word for the current slot), and always null for the mock data, whose rows are not in
// the cache. It never throws.
export async function readCurrentWord(nowMs: number): Promise<CurrentWord | null> {
  return getDataSource() === "mock" ? null : live.readCachedCurrentWord(nowMs);
}

// Fetches the affirmations of the pool's reflections that this phone has none cached for, in one request, and writes them to the
// cache: Journal does it after its first page, before the notifications are planned again, so the deal sees the whole week. True
// when something was written. Nothing is fetched for the mock data, and with no answer nothing changes.
export async function hydrateWordPool(now: Date): Promise<boolean> {
  return getDataSource() === "mock" ? false : live.hydrateWordPool(now, getDeviceTimezone());
}

// The Today tab's deck of words (2026-11-20) shows one card for each reflection the Journal lists, so it needs the affirmations
// of all of them. What this phone holds for these entries, by entry id, each list in position order; an entry it holds none for
// is left out. The mock data's own rows in development. It never throws.
export async function readCachedWords(entryIds: readonly string[]): Promise<Record<string, Affirmation[]>> {
  if (getDataSource() !== "mock") return live.readCachedWords(entryIds);
  const words: Record<string, Affirmation[]> = {};
  for (const entryId of entryIds) {
    const list = readAffirmations(entryId);
    if (list.length > 0) words[entryId] = list;
  }
  return words;
}

// Fetches, in one request, the affirmations of those of these entries that this phone has none cached for, and writes them to
// the cache: Journal does it for each page it has shown, so the deck can go on through the whole history. True when something was
// written. Nothing is fetched for the mock data, and with no answer nothing changes. It never throws.
export async function hydrateWords(entryIds: readonly string[]): Promise<boolean> {
  return getDataSource() === "mock" ? false : live.hydrateWords(entryIds);
}

// The Daily Affirmations switch as this phone knows it, with no waiting: null until the profile has been read on this phone
// (the scheduler plans nothing until then). The mock data's own row in development.
export function getKnownAffirmationsEnabled(userId: string): boolean | null {
  if (getDataSource() === "mock") return readMockProfile().affirmationsEnabled;
  return readLocalProfile(userId)?.affirmationsEnabled ?? null;
}

// The Bible translation the person chose, as this phone knows it, with no waiting (prompt 43b): a choice made here and not yet
// sent on top of the last sync, and the BSB before the first sync. The mock data's own row in development.
export function getKnownBibleTranslation(): BibleTranslation {
  if (getDataSource() === "mock") return readMockProfile().bibleTranslation;
  const userId = getSupabaseUserId();
  return (userId === null ? null : readLocalProfile(userId))?.bibleTranslation ?? DEFAULT_BIBLE_TRANSLATION;
}

// The person's own ambient sound and its volume, as this phone knows them, with no waiting (prompt 58): what plays under a guided prayer.
// None before the first sync. The mock data's own row in development.
export function getKnownAmbient(): AmbientDefault {
  const userId = getSupabaseUserId();
  const own = getDataSource() === "mock" ? readMockProfile() : userId === null ? null : readLocalProfile(userId);
  return own === null ? { ambientSound: "off", ambientVolume: 0 } : { ambientSound: own.ambientSound, ambientVolume: own.ambientVolume };
}

// One page of the Journal (step 25): the entries it lists, newest first, the cursor of the next page (null when there is no
// older entry) and, for the first page, how many entries there are in all. A failed read is a RepoResult, so a screen keeps
// what it has. The real source writes what it read to the cache. The mock data is one page.
export async function loadEntriesPage(cursor: string | null): Promise<RepoResult<live.EntriesPage>> {
  if (getDataSource() === "mock") {
    await simulateLatency();
    return { ok: true, data: { entries: readEntries(), nextCursor: null, total: null } };
  }
  return live.loadEntriesPage(cursor, getEntriesPageSize());
}

// A reflection that is still only on this phone has no server id: its id is its client entry id, and it is an entry
// that is not finished yet (Reflection shows "still being prepared"), never "not found" (step 24). One that has finished since
// is found in the cache by that same id (2026-11-10). Otherwise the real source asks the server (null when it has no such
// entry) and falls back to the cached copy when there is no answer; with neither, it throws, and the screen shows its error
// state.
export async function getEntry(id: string): Promise<HomeEntry | null> {
  if (getDataSource() === "mock") {
    await simulateLatency();
    const entries = readEntries();
    const found = entries.find((entry) => entry.id === id) ?? entries.find((entry) => entry.clientEntryId === id);
    if (found) return found;
    const waiting = await findPendingItem(id);
    return waiting === null ? null : toPendingEntry(waiting);
  }
  const waiting = await findPendingItem(id);
  if (waiting !== null) return toPendingEntry(waiting);
  // Reflection opens by the id this phone gave a reflection the moment New Entry hands it over (2026-11-10). Once the sync
  // engine has finished it, the item is gone from the outbox and the reflection is in the cache under its server id: it is
  // found by the client id here, so a finish that lands between the handoff and the first read never reads as "not found".
  const finished = await live.readCachedEntryByClientId(id);
  if (finished !== null) return finished;
  return live.fetchEntry(id);
}

// The help line to show while a reflection this phone sent is still being written (2026-12-27): the server marks a heavy moment's entry
// as soon as its screening has found it, 15 to 45 seconds before its reflection is there. Null for any other entry, with no answer, and
// with the mock data.
export async function findWaitingHelp(clientEntryId: string): Promise<HelpKind | null> {
  return getDataSource() === "mock" ? null : live.fetchWaitingHelp(clientEntryId);
}

async function findPendingItem(clientEntryId: string): Promise<OutboxItem | null> {
  if (!isDatabaseOpen()) return null;
  try {
    return await outbox.get(clientEntryId);
  } catch {
    return null;
  }
}

// What is saved on this phone and not sent yet, newest first: the reflections and, since prompt 44, the entries of the person's
// own, which Today lists too. Empty while the database is not open, and when it cannot be read: Today and Profile show what the
// server has either way.
export async function listPendingItems(): Promise<OutboxItem[]> {
  if (!isDatabaseOpen()) return [];
  try {
    return await outbox.listPending();
  } catch {
    return [];
  }
}

// How many reflections signing out would lose: the ones the server has never been given. 0 while the database is not open.
export async function countUnsentItems(): Promise<number> {
  if (!isDatabaseOpen()) return 0;
  try {
    return await outbox.countUnsent();
  } catch {
    return 0;
  }
}

// The plan as the server last said it, with no waiting: the plan the last profile sync read, or null before the first sync.
// The sync engine uses it to send what the free limit held back as soon as the plan is paid, wherever the purchase was made.
// It follows the server only, never RevenueCat's answer on this phone (step 30): only the server decides a 402. The mock data
// source has its own plan (step 16).
export function getKnownTier(): SubscriptionTier | null {
  return knownTierFor(getSupabaseUserId());
}

function knownTierFor(userId: string | null): SubscriptionTier | null {
  if (getDataSource() === "mock") return getMockSubscriptionTier();
  return userId === null ? null : (readLocalProfile(userId)?.subscriptionTier ?? null);
}

// Prayers (step 29). A prayer lives on its entry, so the two never disagree; its card holds the prayer's name and the person's
// own words (toListedPrayer, prompt 42). Newest first: the step 14 selectors filter and sort.
function listedPrayers(entries: readonly JournalEntry[]): ListedPrayer[] {
  const now = Date.now();
  return entries.flatMap((entry) => {
    const prayer = toListedPrayer(entry, now);
    return prayer === null ? [] : [prayer];
  });
}

// The entries of the person's own that wait on this phone (prompt 42): new ones not sent yet, and edits. Which of them Prayers
// lists is withWaitingPrayers' rule (prompt 44: not one saved from Today). None while the database is not open.
async function listWaitingPrayers(): Promise<OutboxItem[]> {
  if (!isDatabaseOpen()) return [];
  try {
    return await outbox.listPending("prayer");
  } catch {
    return [];
  }
}

// What the phone already has, shown first: the cached prayers, with the changes not sent yet already in them, and the prayers
// that wait on this phone. The mock data has no cache, so it answers nothing here and Prayers waits for listPrayers.
export async function readCachedPrayers(): Promise<ListedPrayer[]> {
  if (getDataSource() === "mock") return [];
  const cached = listedPrayers(await live.readCachedPrayerEntries());
  return withWaitingPrayers(cached, await listWaitingPrayers());
}

// The prayers the server has, with this phone's waiting changes on top and its waiting prayers. With no answer it is what the
// phone has, and no error.
export async function listPrayers(): Promise<RepoResult<ListedPrayer[]>> {
  if (getDataSource() === "mock") {
    await simulateLatency();
    return { ok: true, data: listedPrayers(readEntries()) };
  }
  const result = await live.loadPrayerEntries();
  if (!result.ok && result.code !== "NETWORK") return result;
  const entries = result.ok ? result.data : await live.readCachedPrayerEntries();
  return {
    ok: true,
    data: withWaitingPrayers(listedPrayers(entries), await listWaitingPrayers()),
  };
}

// "Reflect on this" (prompt 42): a reflection from a saved prayer's words, asked of process-entry directly, online only and only
// with the AI permission (the screens offer it then). Nothing is written to the phone here: Realtime, or Reflection's own reading,
// brings the reflection, as it brings any change the server makes. "running" is a reflection already being written.
export type ReflectOutcome =
  | {
      kind: "ready";
      entryId: string;
      isCrisis: boolean;
      inputType: InputType;
      scriptureVerified: boolean;
    }
  | { kind: "running"; entryId: string }
  | { kind: "limit" }
  | { kind: "failed" };

export async function reflectOnPrayer(prayer: Pick<ListedPrayer, "id" | "clientEntryId">): Promise<ReflectOutcome> {
  if (getDataSource() === "mock" || prayer.clientEntryId === null) return { kind: "failed" };
  if (!hasAiPermission() || !selectCanSend(useOfflineStore.getState())) return { kind: "failed" };
  const result = await processEntry({
    clientEntryId: prayer.clientEntryId,
    kind: "reflect",
  });
  if (result.ok) {
    const { entry } = result.data;
    return {
      kind: "ready",
      entryId: entry.id,
      isCrisis: entry.isCrisis,
      inputType: entry.inputType,
      scriptureVerified: entry.scripture?.verified === true,
    };
  }
  if (result.code === "LIMIT_REACHED") return { kind: "limit" };
  if (result.code === "ALREADY_PROCESSING") return { kind: "running", entryId: prayer.id };
  return { kind: "failed" };
}

// The handoff of "Reflect on this" opens Reflection while the reflection is being written (prompt 42). A cached copy that still
// says "prayer" (Realtime has not brought the claim yet) is marked as being prepared, so Reflection never opens on a prayer that
// reads as a reflection that could not be made. Its time is left as it was, so the server's own change is still newer and Realtime
// and the reads replace it.
export async function markReflecting(entryId: string): Promise<void> {
  if (getDataSource() === "mock" || !isDatabaseOpen()) return;
  await live.markCachedReflecting(entryId);
}

// A prayer the server refused for a reason only the person can fix, sent again from its card (prompt 42). True when it went back
// in the queue; the caller wakes the sync engine.
export async function retryWaitingPrayer(clientEntryId: string): Promise<boolean> {
  if (!isDatabaseOpen()) return false;
  try {
    return await outbox.requeue(clientEntryId, Date.now());
  } catch {
    return false;
  }
}

// How many prayer changes this phone has not sent yet: Prayers' offline line and the developer panel. 0 while the database is
// not open.
export async function countPendingPrayerChanges(): Promise<number> {
  if (!isDatabaseOpen()) return 0;
  try {
    return await mutations.countMutations();
  } catch {
    return 0;
  }
}

// A write waits a little here, so a sheet or a dialog shows its spinner. The prayer writes, the profile write and
// the account requests (services/account.ts) share it. Steps 17, 29 and 31 replace the mocks with real calls.
const PRAYER_CHANGE_MS = 500;
const PROFILE_CHANGE_MS = 600;

export function simulateWrite(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function failure(
  code: "NOT_FOUND" | "INVALID" | "NETWORK" | "UNAUTHORIZED" | "UNKNOWN",
  message: string,
): RepoResult<never> {
  return { ok: false, code, message };
}

// A note is trimmed, and an empty one is no note.
function cleanNote(note: string | null): string | null {
  const trimmed = note?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

// What a prayer write does to its entry: the change of journal_entries columns, or why there is none. It sees the entry as the
// phone has it, a finished reflection, a heavy moment's included (anything else is NOT_FOUND before it is asked).
type BuildChange = (entry: JournalEntry) => RepoResult<PrayerPatch>;

// The mock data: the mock row changes at once, after a short wait so a sheet or a dialog shows its spinner, and the developer
// panel's "Fail next save" fails it once.
async function changeMockPrayer(entryId: string, build: BuildChange): Promise<RepoResult<ListedPrayer | null>> {
  await simulateWrite(PRAYER_CHANGE_MS);
  if (takeMockPrayerMutationFailure()) return failure("NETWORK", copy.prayers.errors.save);
  const row = getMockDb().entries.find((candidate) => candidate.id === entryId);
  const entry = row === undefined ? null : toJournalEntry(row);
  if (row === undefined || entry === null || (entry.status !== "ready" && entry.status !== "prayer")) {
    return failure("NOT_FOUND", copy.prayers.errors.save);
  }
  const built = build(entry);
  if (!built.ok) return built;
  if (Object.keys(built.data).length > 0) {
    Object.assign(row, built.data);
    row.updated_at = new Date().toISOString();
  }
  return { ok: true, data: toListedPrayer(toJournalEntry(row)) };
}

// The prayer writes (steps 14 and 29). Each answers with the prayer as it now stands, or null when the entry is no longer one.
// With the real data the change shows at once (the cached entry) and waits in the change queue until the sync engine sends it,
// so it works offline: the caller wakes the engine (syncNow). The mock data changes the mock rows.
async function changePrayer(entryId: string, build: BuildChange): Promise<RepoResult<ListedPrayer | null>> {
  if (getDataSource() === "mock") return changeMockPrayer(entryId, build);
  const changed = await live.changePrayer(entryId, build);
  return changed.ok ? { ok: true, data: toListedPrayer(changed.data) } : changed;
}

// The writes on a prayer that stays one: an answer that is not a prayer any more is NOT_FOUND.
function asPrayer(result: RepoResult<ListedPrayer | null>): RepoResult<ListedPrayer> {
  if (!result.ok) return result;
  return result.data === null ? failure("NOT_FOUND", copy.prayers.errors.save) : { ok: true, data: result.data };
}

// Reflection's Mark as Prayer Request (step 29). Off also clears an answered date and a gratitude note.
export async function setPrayerTracked(entryId: string, tracked: boolean): Promise<RepoResult<ListedPrayer | null>> {
  return changePrayer(entryId, () => ({ ok: true, data: trackPatch(tracked) }));
}

export async function markPrayerAnswered(input: MarkAnsweredInput): Promise<RepoResult<ListedPrayer>> {
  const result = await changePrayer(input.prayerId, (entry) => {
    if (entry.prayer === null) return failure("NOT_FOUND", copy.prayers.errors.save);
    const answeredAt = answeredDateToTimestamp(input.answeredDate);
    // Not before the prayer's own day (prompt 42: a prayer reflected on later keeps the day it was prayed).
    if (answeredAt === null || !isValidAnsweredDate(input.answeredDate, entry.prayer.createdAt, new Date())) {
      return failure("INVALID", copy.prayers.errors.date);
    }
    const note = cleanNote(input.note);
    if (note !== null && note.length > MAX_GRATITUDE_NOTE_LENGTH) {
      return failure("INVALID", copy.prayers.errors.save);
    }
    return { ok: true, data: answerPatch(answeredAt, note) };
  });
  return asPrayer(result);
}

// Back to Active. Unmarking an open prayer changes nothing and answers ok.
export async function unmarkPrayerAnswered(prayerId: string): Promise<RepoResult<ListedPrayer>> {
  const result = await changePrayer(prayerId, (entry) => {
    if (entry.prayer === null) return failure("NOT_FOUND", copy.prayers.errors.save);
    return { ok: true, data: entry.prayer.isAnswered ? unanswerPatch() : {} };
  });
  return asPrayer(result);
}

export async function updateAnsweredNote(prayerId: string, note: string | null): Promise<RepoResult<ListedPrayer>> {
  const result = await changePrayer(prayerId, (entry) => {
    if (entry.prayer === null) return failure("NOT_FOUND", copy.prayers.errors.save);
    const cleaned = cleanNote(note);
    if (!entry.prayer.isAnswered || (cleaned !== null && cleaned.length > MAX_GRATITUDE_NOTE_LENGTH)) {
      return failure("INVALID", copy.prayers.errors.save);
    }
    return { ok: true, data: notePatch(cleaned) };
  });
  return asPrayer(result);
}

// Whether a delete can be tried now: the mock data always; otherwise only while NetInfo does not say there is no connection
// (step 29b). The screens ask before they open the dialog, so nothing opens that cannot work.
export function canDeleteNow(): boolean {
  return getDataSource() === "mock" || selectCanSend(useOfflineStore.getState());
}

// Deletes a reflection for good (step 29b). The mock data waits a little, honours "Fail next save (dev)" and removes the mock
// row. Otherwise the server deletes it first (with no connection nothing is sent); an answer of NOT_FOUND means it is already
// gone, which is the same as deleted. Only then does the phone forget its copy: the cached entry, its affirmations and any
// prayer change that waits for it. Nothing is queued: a delete is online only. Never throws.
export async function deleteEntry(entryId: string): Promise<RepoResult<null>> {
  const message = copy.deleteReflection.failed;
  if (getDataSource() === "mock") {
    await simulateWrite(PRAYER_CHANGE_MS);
    if (takeMockPrayerMutationFailure()) return failure("NETWORK", message);
    removeMockEntry(entryId);
    return { ok: true, data: null };
  }
  if (!canDeleteNow()) return failure("NETWORK", message);
  try {
    const result = await deleteEntryOnServer(entryId);
    if (!result.ok && result.code !== "NOT_FOUND") {
      if (result.code === "NETWORK") return failure("NETWORK", message);
      if (result.code === "UNAUTHORIZED") return failure("UNAUTHORIZED", message);
      return failure("UNKNOWN", message);
    }
    await live.forgetEntry(entryId);
    return { ok: true, data: null };
  } catch {
    return failure("UNKNOWN", message);
  }
}

// The same checks in both modes: an unknown sound, an unknown Bible translation or a volume that is not a number is INVALID, and
// a volume outside 0..1 is clamped. An empty patch is fine.
function checkProfilePatch(patch: ProfilePatch): RepoResult<ProfilePatch> {
  const { affirmationsEnabled, ambientSound, ambientVolume, bibleTranslation } = patch;
  if (affirmationsEnabled !== undefined && typeof affirmationsEnabled !== "boolean") {
    return failure("INVALID", copy.profile.errors.save);
  }
  if (ambientSound !== undefined && !AMBIENT_SOUNDS.includes(ambientSound)) {
    return failure("INVALID", copy.profile.errors.save);
  }
  if (ambientVolume !== undefined && !Number.isFinite(ambientVolume)) {
    return failure("INVALID", copy.profile.errors.save);
  }
  if (bibleTranslation !== undefined && !BIBLE_TRANSLATIONS.includes(bibleTranslation)) {
    return failure("INVALID", copy.profile.errors.save);
  }
  const clean: ProfilePatch = {};
  if (affirmationsEnabled !== undefined) clean.affirmationsEnabled = affirmationsEnabled;
  if (ambientSound !== undefined) clean.ambientSound = ambientSound;
  if (ambientVolume !== undefined) clean.ambientVolume = Math.min(1, Math.max(0, ambientVolume));
  if (bibleTranslation !== undefined) clean.bibleTranslation = bibleTranslation;
  return { ok: true, data: clean };
}

// Saves what Profile can change. Same order as the prayer writes: wait (mock only), the dev failure flag, validate,
// write. The mock mode writes the mock row. Otherwise the change is kept on this device as an unsent edit for the
// signed-in user and a sync sends it to users_profile 800 ms later, so it also works offline (step 18).
export async function updateProfile(patch: ProfilePatch): Promise<RepoResult<UserProfile>> {
  const isMock = getDataSource() === "mock";
  if (isMock) await simulateWrite(PROFILE_CHANGE_MS);
  if (takeMockPrayerMutationFailure()) return failure("NETWORK", copy.profile.errors.save);
  const checked = checkProfilePatch(patch);
  if (!checked.ok) return checked;
  const clean = checked.data;
  if (isMock) {
    const row = getMockDb().profile;
    if (clean.affirmationsEnabled !== undefined) row.affirmations_enabled = clean.affirmationsEnabled;
    if (clean.ambientSound !== undefined) row.ambient_sound = clean.ambientSound;
    if (clean.ambientVolume !== undefined) row.ambient_volume = clean.ambientVolume;
    if (clean.bibleTranslation !== undefined) row.bible_translation = clean.bibleTranslation;
    if (Object.keys(clean).length > 0) row.updated_at = new Date().toISOString();
    return { ok: true, data: readMockProfile() };
  }
  const userId = getSupabaseUserId();
  if (userId === null) return failure("UNAUTHORIZED", copy.profile.errors.save);
  useProfilePrefsStore.getState().saveUnsent(userId, clean);
  scheduleProfileSync();
  const saved = readLocalProfile(userId);
  return saved === null ? failure("NOT_FOUND", copy.profile.errors.save) : { ok: true, data: saved };
}

// The mock data source's plan (step 16). The dev panel and the purchase mock (services/purchases.ts) change it to reach the
// trial and Pro states; the mock submit reads it, because a paid plan never hits the free limit.
export function setMockSubscriptionTier(tier: SubscriptionTier): void {
  getMockDb().profile.subscription_tier = tier;
}

export function getMockSubscriptionTier(): SubscriptionTier {
  return toUserProfile(getMockDb().profile).subscriptionTier;
}

// In position order (2026-11-09). The real source asks the server and falls back to the cached copy; with neither it throws.
// A reflection that is only in this phone's outbox has no affirmations yet and no row on the server, so nobody is asked.
export async function listAffirmationsForEntry(entryId: string): Promise<Affirmation[]> {
  if (getDataSource() === "mock") {
    await simulateLatency();
    return readAffirmations(entryId);
  }
  if ((await findPendingItem(entryId)) !== null) return [];
  return live.fetchAffirmations(entryId);
}

// From the newest finished reflection (getNewestReadyEntry's rule). The real source never throws: with no answer it is the cached
// copy (fetchAffirmations falls back to it), or nothing when there is none, and Journal Home then shows no affirmation card.
export async function getLatestAffirmations(): Promise<Affirmation[]> {
  if (getDataSource() === "mock") {
    await simulateLatency();
    const latest = readEntries().find((entry) => entry.status === "ready" && entry.devotional !== null);
    return latest ? readAffirmations(latest.id) : [];
  }
  try {
    return await live.fetchLatestAffirmations();
  } catch {
    return [];
  }
}

// Saves the heart on an affirmation: the one column of daily_affirmations the app may write (step 18). The mock data changes
// the mock row, and fails when the developer panel's "Fail next save" is armed, like the other mock writes.
export async function setAffirmationFavorite(id: string, value: boolean): Promise<RepoResult<Affirmation>> {
  if (getDataSource() !== "mock") return live.saveFavorite(id, value);
  await simulateLatency();
  if (takeMockPrayerMutationFailure()) return failure("NETWORK", copy.journal.affirmation.saveError);
  const row = getMockDb().affirmations.find((candidate) => candidate.id === id);
  if (row === undefined) return failure("NOT_FOUND", copy.journal.affirmation.saveError);
  row.is_favorite = value;
  return { ok: true, data: toAffirmation(row) };
}

// One more affirmation for a finished reflection (2026-11-09): add-affirmation writes it from the entry, with a verse of its own,
// and answers the whole list in position order, which replaces what the phone holds for that entry (a lock-screen slot may have
// moved). Online only and never queued: the model writes it while the person waits, and a failure is a calm line and another tap.
// At MAX_AFFIRMATIONS the server answers AFFIRMATION_LIMIT, which comes back as INVALID: the screen then reads the list again.
// The mock data adds one of its own extras.
export async function addAffirmation(entryId: string): Promise<RepoResult<Affirmation[]>> {
  const message = copy.reflection.affirmations.addError;
  if (getDataSource() === "mock") {
    await simulateLatency();
    if (takeMockPrayerMutationFailure()) return failure("NETWORK", message);
    if (!addMockAffirmation(entryId)) return failure("INVALID", message);
    return { ok: true, data: readAffirmations(entryId) };
  }
  const result = await addAffirmationOnServer(entryId);
  if (!result.ok) {
    if (result.code === "AFFIRMATION_LIMIT") return failure("INVALID", message);
    if (result.code === "NOT_FOUND") return failure("NOT_FOUND", message);
    if (result.code === "NETWORK") return failure("NETWORK", message);
    if (result.code === "UNAUTHORIZED") return failure("UNAUTHORIZED", message);
    return failure("UNKNOWN", message);
  }
  const list = [...result.data.affirmations].sort(byPosition);
  await live.replaceAffirmations(entryId, list);
  return { ok: true, data: list };
}

// What the mock database needs of an outbox item. It reads the words of a written entry and nothing else.
function toMockRequest(item: OutboxItem): Extract<ProcessEntryRequest, { inputType: InputType }> {
  if (item.inputType === "text") {
    return { clientEntryId: item.clientEntryId, inputType: "text", text: item.text ?? "" };
  }
  return {
    clientEntryId: item.clientEntryId,
    inputType: "audio",
    audioPath: "",
    durationMs: item.durationMs ?? 0,
    mimeType: item.mimeType ?? "audio/mp4",
  };
}

// A mock run for the sync engine, used while the data source is the mock (services/entryProcessor.ts): it reports each
// stage 1.2 s apart, then answers with what the dev store asked for (one shot, see takeMockSubmitOutcome), or with no answer at
// all when the dev panel failed the network. A finished outcome, a heavy moment's included, adds an entry to the mock database
// and answers with it, as the server does.
export async function processMock(
  item: OutboxItem,
  onStage: (stage: ProcessingStage) => void,
): Promise<ProcessOutcome> {
  if (takeMockNetworkFailure()) {
    onStage("receiving");
    await new Promise((resolve) => setTimeout(resolve, STAGE_MS));
    return { ok: false, code: "NETWORK" };
  }
  const taken = takeMockSubmitOutcome();
  // A paid plan never hits the free limit, so there a "limit" run finishes like a normal one.
  const outcome = taken === "limit" && getMockSubscriptionTier() !== "free" ? "ready" : taken;
  // The outcome is never logged: a heavy moment must leave no log line (AGENTS.md Crisis Safety Rules).
  for (const stage of STAGES[outcome]) {
    if (__DEV__) console.log(`[process] stage ${stage}`);
    onStage(stage);
    await new Promise((resolve) => setTimeout(resolve, STAGE_MS));
  }
  switch (outcome) {
    case "ready":
    case "crisis": {
      // A prayer of the person's own (prompt 42) is saved as it is when the run finishes like a normal one. The mock data writes
      // no heavy prayer: a "crisis" run is a heavy reflection for either kind.
      const entryId =
        item.kind === "prayer" && outcome === "ready"
          ? addMockPrayer(toMockRequest(item), item.name)
          : addMockEntry(outcome, toMockRequest(item));
      const entry = readEntries().find((candidate) => candidate.id === entryId);
      if (entry === undefined) return { ok: false, code: "INTERNAL" };
      return { ok: true, entry, affirmations: readAffirmations(entryId) };
    }
    case "failed":
      return { ok: false, code: "AI_UNAVAILABLE" };
    case "too_short":
      return { ok: false, code: "TOO_SHORT" };
    case "limit":
      // The real 402 also names the entry the server saved; the mock data has no server entry.
      return { ok: false, code: "LIMIT_REACHED", resetsAt: nextWeekStart(new Date()).toISOString() };
  }
}
