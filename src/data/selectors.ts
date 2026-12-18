import { AUDIO_PENDING_MS, STALE_PROCESSING_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import type {
  Affirmation,
  EmotionKey,
  HomeEntry,
  JournalEntry,
  ListedEntry,
  ListedPrayer,
  OutboxItem,
  PlaybackTrack,
  Prayer,
  PrayerStage,
  TimeSlot,
} from "@/types";
import { byPosition } from "@/utils/affirmationOrder";
import { calendarDaysBetween } from "@/utils/format";
import { rankScenes } from "@/utils/sceneMatch";
import { addDays, calendarDayIn, isTimeZone, type CalendarDay } from "@/utils/zonedTime";

const SLOTS: readonly TimeSlot[] = ["morning", "afternoon", "evening"];

// How many of a reflection's best scenes Now Playing's card drifts through while its voice is heard (20 seconds each).
const PLAYER_SCENES_SHOWN = 5;

export type JournalFilter = "all" | EmotionKey | "prayers";

function minutesOfDay(hhmm: string): number {
  const [hours = 0, minutes = 0] = hhmm.split(":").map(Number);
  return hours * 60 + minutes;
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

// The most recent slot whose time has passed. Before the first reminder of the day it is the
// last one, so before the morning time the answer is the evening slot.
export function getCurrentSlot(now: Date, reminders: Record<TimeSlot, string>): TimeSlot {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const latestFirst = [...SLOTS].sort((a, b) => minutesOfDay(reminders[b]) - minutesOfDay(reminders[a]));
  return latestFirst.find((slot) => minutesOfDay(reminders[slot]) <= nowMinutes) ?? latestFirst[0] ?? "evening";
}

// The affirmation that carries a lock-screen slot, narrowed to one that has it: Journal Home's card names its time of day. An
// added affirmation has no slot (2026-11-09) and is never the card.
export function getAffirmationForSlot(
  affirmations: Affirmation[],
  slot: TimeSlot,
): (Affirmation & { slot: TimeSlot }) | null {
  return (
    affirmations.find((affirmation): affirmation is Affirmation & { slot: TimeSlot } => affirmation.slot === slot) ?? null
  );
}

// A day with something in it: a finished reflection (one that has its devotional, a heavy moment's included) or, since prompt
// 44, an entry of the person's own saved as it is. Failed, processing and pending entries do not count, nor a heavy moment saved
// before 2026-11-08 (the words only). The server's reflection_streak_days has the same rule.
function marksDay(entry: JournalEntry): boolean {
  return (entry.status === "ready" && entry.devotional !== null) || entry.status === "prayer";
}

// Consecutive local days with something in them (marksDay), ending today or yesterday. Nothing negative is surfaced.
export function getReflectionDays(entries: JournalEntry[], now: Date): number {
  const days = new Set(entries.filter(marksDay).map((entry) => dayKey(new Date(entry.createdAt))));
  const dayAt = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
  let offset = days.has(dayKey(now)) ? 0 : 1;
  let count = 0;
  while (days.has(dayKey(dayAt(offset)))) {
    count += 1;
    offset += 1;
  }
  return count;
}

// The Today tab's week strip (2026-11-16): the last seven calendar days in the profile's time zone, oldest first, today last.
// A day is "reflected" when it holds a finished reflection or a saved entry (marksDay, the rule of getReflectionDays). Nothing
// here counts what was missed: a day without one is just a day.
export type WeekDot = {
  // "2026-11-16", for a list key.
  key: string;
  // "M", the strip's letter.
  letter: string;
  // "Monday", for the spoken label.
  name: string;
  reflected: boolean;
  today: boolean;
};

const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export function getWeekDots(entries: readonly JournalEntry[], now: Date, timeZone: string): WeekDot[] {
  // A time zone Intl does not know falls back to the phone's own, so the strip never throws.
  const zone = isTimeZone(timeZone) ? timeZone : Intl.DateTimeFormat().resolvedOptions().timeZone;
  const key = (day: CalendarDay) =>
    `${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`;
  const reflectedDays = new Set(
    entries.filter(marksDay).map((entry) => key(calendarDayIn(new Date(entry.createdAt), zone))),
  );
  const today = calendarDayIn(now, zone);
  const dots: WeekDot[] = [];
  for (let back = 6; back >= 0; back -= 1) {
    const day = addDays(today, -back);
    const weekday = new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay();
    dots.push({
      key: key(day),
      letter: WEEKDAY_LETTERS[weekday],
      name: WEEKDAY_NAMES[weekday],
      reflected: reflectedDays.has(key(day)),
      today: back === 0,
    });
  }
  return dots;
}

export function getPrayerCounts(prayers: readonly Prayer[]): {
  active: number;
  answered: number;
  total: number;
} {
  const answered = prayers.filter((prayer) => prayer.isAnswered).length;
  return { active: prayers.length - answered, answered, total: prayers.length };
}

// Where a prayer the server has stands (prompt 42). A processing prayer that nothing has touched for STALE_PROCESSING_MS belongs to
// a request that died: it is the saved prayer it was, and the server takes the lapsed claim again.
function prayerStage(entry: JournalEntry, nowMs: number): PrayerStage {
  if (entry.status === "ready") return "reflected";
  if (entry.status === "processing" && nowMs - Date.parse(entry.updatedAt) < STALE_PROCESSING_MS) return "reflecting";
  return "saved";
}

// The card Prayers shows for an entry (step 29), or null when the entry is none. Prompt 42 (Decision 5): a card holds the prayer's
// name and the person's own words, and never a category or a summary the model wrote; a reflection tracked before 1.1 keeps the
// title it has ("Prayer from Oct 2" when it has none) and shows its words in place of the summary. The mapper is left as it is,
// so it still gives what the Edge Function gives for the same row.
export function toListedPrayer(entry: JournalEntry, nowMs: number = Date.now()): ListedPrayer | null {
  const { prayer } = entry;
  if (prayer === null) return null;
  return {
    ...prayer,
    category: null,
    summary: "",
    clientEntryId: entry.clientEntryId,
    words: entry.transcript?.trim() ?? "",
    inputType: entry.inputType,
    stage: prayerStage(entry, nowMs),
    own: entry.prayedAt !== null,
  };
}

// A prayer that waits on this phone (prompt 42), as its card: its words and name, read on the phone, and where it stands. An
// edit of a saved prayer is that prayer (`saved`) with the new words and name; a new one is dated when it was saved here.
export function toWaitingPrayer(item: OutboxItem, saved: ListedPrayer | null): ListedPrayer {
  const base: Prayer = saved ?? {
    id: item.clientEntryId,
    title: "",
    category: null,
    summary: "",
    scriptureReference: null,
    createdAt: new Date(item.createdAt).toISOString(),
    isAnswered: false,
    answeredAt: null,
    answeredNote: null,
  };
  return {
    ...base,
    title: item.name ?? "",
    category: null,
    summary: "",
    clientEntryId: item.clientEntryId,
    words: item.text?.trim() ?? "",
    inputType: saved?.inputType ?? item.inputType,
    stage: item.status === "needs_action" ? "failed" : "waiting",
    own: true,
  };
}

// The prayers the server has, with the ones that wait on this phone (prompt 42): an item that is a saved prayer's (an edit, or a
// new prayer the server is saving) takes that prayer's place, by the id this phone gave it, and the others are added. Prompt 44:
// a new entry from the Prayers tab waits here; one from Today waits on Today alone until the server has judged it; and an edit
// of an entry that is not on Prayers stays off it.
export function withWaitingPrayers(listed: readonly ListedPrayer[], items: readonly OutboxItem[]): ListedPrayer[] {
  const waiting = new Map(items.filter((item) => item.kind === "prayer").map((item) => [item.clientEntryId, item]));
  const merged = listed.map((prayer) => {
    const item = prayer.clientEntryId === null ? undefined : waiting.get(prayer.clientEntryId);
    if (item === undefined) return prayer;
    waiting.delete(item.clientEntryId);
    return toWaitingPrayer(item, prayer);
  });
  for (const item of waiting.values()) {
    if (item.serverEntryId === null && item.origin !== "today") merged.push(toWaitingPrayer(item, null));
  }
  return merged;
}

// A prayer the server has never had (prompt 42): its card is its outbox item, under the id this phone gave it (toWaitingPrayer).
export function isOnlyOnPhone(prayer: Pick<ListedPrayer, "id" | "clientEntryId">): boolean {
  return prayer.id === prayer.clientEntryId;
}

// Today's card of an entry of the person's own that has no reflection (prompt 44): a saved entry, one being saved or reflected,
// or one still on this phone (its outbox item, as Prayers' waiting card). It has the shape of a Prayers card, so the two tabs
// draw one card (PrayerCard's "entry" variant), and `mark` says where it stands on Prayers. Null for a reflection, a reflection
// waiting on this phone, and anything else Today draws as a reflection's card.
export function toListedEntry(entry: HomeEntry, nowMs: number = Date.now()): ListedEntry | null {
  if (entry.prayedAt === null || entry.status === "ready") return null;
  const { prayer, pending } = entry;
  const stage: PrayerStage =
    pending !== undefined ? (pending.status === "needs_action" ? "failed" : "waiting") : prayerStage(entry, nowMs);
  // One waiting on this phone is not on any list yet: one from the Prayers tab will be a request, one from Today is judged.
  const mark =
    pending !== undefined
      ? pending.origin === "prayers" && pending.serverEntryId === null
        ? "request"
        : null
      : prayer === null
        ? null
        : prayer.isAnswered
          ? "answered"
          : "request";
  return {
    id: entry.id,
    title: entry.name ?? prayer?.title ?? "",
    category: null,
    summary: "",
    scriptureReference: null,
    createdAt: entry.prayedAt,
    isAnswered: prayer?.isAnswered === true,
    answeredAt: prayer?.answeredAt ?? null,
    answeredNote: prayer?.answeredNote ?? null,
    clientEntryId: entry.clientEntryId,
    words: entry.transcript?.trim() ?? "",
    inputType: entry.inputType,
    stage,
    own: true,
    mark,
  };
}

// Open prayers, the one that has waited longest first. Filtering copies the list, so the sort never touches the input.
export function selectActivePrayers<T extends Prayer>(prayers: readonly T[]): T[] {
  return prayers
    .filter((prayer) => !prayer.isAnswered)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

// Answered prayers, the latest answer first. One with no answer date sorts by when it was created.
export function selectAnsweredPrayers<T extends Prayer>(prayers: readonly T[]): T[] {
  const answeredTime = (prayer: Prayer) => Date.parse(prayer.answeredAt ?? prayer.createdAt);
  return prayers.filter((prayer) => prayer.isAnswered).sort((a, b) => answeredTime(b) - answeredTime(a));
}

// What Profile's "Offline Reflections" row shows. An entry that exists only on this device is pending, every
// other one is synced. `unsent` is how many reflections the outbox holds (step 24): they are not entries yet, so they
// are pending and no part of the synced count.
export function getSyncSummary(
  entries: readonly JournalEntry[],
  unsent: number = 0,
): { synced: number; pending: number } {
  const local = entries.filter((entry) => entry.isLocalOnly).length;
  return { synced: entries.length - local, pending: local + unsent };
}

// How many reflections the phone will send by itself once it can: the ones waiting or being sent, and the mock's
// local-only entries. A refused one (needs the person), one held by the free limit and one waiting for a sign-in are
// not counted: reconnecting does not send them. The offline banner says this number.
export function getUnsentCount(entries: readonly HomeEntry[]): number {
  return entries.filter(
    (entry) =>
      entry.isLocalOnly &&
      (entry.pending === undefined || entry.pending.status === "queued" || entry.pending.status === "sending"),
  ).length;
}

// Whether the Journal lists an entry that comes from the server (step 25): a finished one (a heavy moment included), a saved
// entry of the person's own (prompt 44: every entry shows on Today, on Prayers or not), or one that is still being prepared, saved
// or reflected and was touched lately. A "processing" entry that nothing has touched for STALE_PROCESSING_MS belongs to a request
// that died, and would be a card that never finishes. A failed entry is not listed: the phone that made it shows it as a card of
// its own until it is prepared (step 24), and one that was refused or deleted is no reflection.
export function isListedEntry(entry: JournalEntry, nowMs: number): boolean {
  if (entry.status === "ready" || entry.status === "prayer") return true;
  return entry.status === "processing" && nowMs - Date.parse(entry.updatedAt) < STALE_PROCESSING_MS;
}

// `incoming` joins `existing`, and newest first. An entry that is in both is the incoming one, which is the newer read.
export function mergeEntries(existing: readonly JournalEntry[], incoming: readonly JournalEntry[]): JournalEntry[] {
  const byId = new Map<string, JournalEntry>();
  for (const entry of existing) byId.set(entry.id, entry);
  for (const entry of incoming) byId.set(entry.id, entry);
  return [...byId.values()].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  );
}

// The newest finished reflection, from a list that is newest first: the one whose affirmations Journal Home shows. A heavy moment
// counts like any other; one saved before 2026-11-08 has no devotional and no affirmations, so it is passed over.
export function getNewestReadyEntry(entries: readonly JournalEntry[]): JournalEntry | null {
  return entries.find((entry) => entry.status === "ready" && entry.devotional !== null) ?? null;
}

// Whole local calendar days, never negative: a prayer started yesterday at 11 PM is 1 day old at 1 AM.
export function getDaysSince(iso: string, now: Date): number {
  return Math.max(0, calendarDaysBetween(new Date(iso), now)) || 0;
}

// Any filter except "all" hides pending, uploading, processing and failed entries, and a heavy moment saved before 2026-11-08:
// they have no emotion and no prayer (the mappers null both), so they never match.
export function filterEntries<T extends JournalEntry>(entries: T[], filter: JournalFilter): T[] {
  if (filter === "all") return entries;
  if (filter === "prayers") return entries.filter((entry) => entry.prayer !== null);
  return entries.filter((entry) => entry.dominantEmotion?.toLowerCase() === filter);
}

// What a player plays for this entry, or null when there is nothing to play: an entry that is not finished, one with no
// devotional (a heavy moment saved before 2026-11-08), and a devotional with no audio or no measured length (a length is never
// invented). A heavy moment's devotional plays like any other. The mini player and Now Playing both build their track with it.
// Its scenes are the five that interpret the reflection best (rankScenes), for Now Playing's card and the lock screen.
export function getPlaybackTrack(entry: JournalEntry): PlaybackTrack | null {
  const { devotional } = entry;
  if (entry.status !== "ready" || devotional === null) return null;
  const { audioPath, durationMs } = devotional;
  if (audioPath === null || durationMs === null || !Number.isFinite(durationMs) || durationMs <= 0) {
    return null;
  }
  return {
    entryId: entry.id,
    title: devotional.title,
    subtitle: copy.nowPlaying.subtitle(entry.scripture?.reference ?? null),
    durationMs,
    audioPath,
    scenes: rankScenes(entry).slice(0, PLAYER_SCENES_SHOWN),
  };
}

// The reflection the Today tab's "Listen again" row plays (2026-11-16): the newest one whose devotional can be played. A heavy
// moment is never put on the first screen, so a glance at the phone shows nothing of one. Entries come newest first.
export function getListenAgainEntry<T extends JournalEntry>(entries: readonly T[]): T | null {
  return entries.find((entry) => !entry.isCrisis && getPlaybackTrack(entry) !== null) ?? null;
}

// A finished reflection whose spoken devotional is still being made (2026-11-09): the server answers as soon as the text is
// saved and reads it aloud behind the answer, so for a while a ready entry has no audio and no failure mark. The window is
// AUDIO_PENDING_MS from the entry's last change; after it (speech off on that project, or a speech that was lost) the entry
// counts as having no audio, and a speech that failed says so at once (TTS_FAILED). The Journal card and the mini player read it.
export function isAudioPending(entry: JournalEntry, nowMs: number): boolean {
  const { devotional } = entry;
  if (entry.status !== "ready" || devotional === null || devotional.audioPath !== null) return false;
  if (entry.failureCode === "TTS_FAILED") return false;
  const updated = Date.parse(entry.updatedAt);
  return Number.isFinite(updated) && nowMs - updated < AUDIO_PENDING_MS;
}

export function getGreeting(now: Date): TimeSlot {
  const hour = now.getHours();
  if (hour >= 5 && hour <= 11) return "morning";
  if (hour >= 12 && hour <= 16) return "afternoon";
  return "evening";
}

// The painted scene for an hour of the day, 0 to 23, as an index into `playerScenes`: the bedside at night, the back steps at
// first light, the armchair in the morning, the park bench in the afternoon. These are the greeting's parts of the day
// (getGreeting), with its morning split at 9. Since 2026-11-20 a reflection takes the scene that interprets it
// (utils/sceneMatch.ts), and this is the scene of a card whose reflection the screen does not hold.
export function getPlayerSceneForHour(hour: number): number {
  if (hour >= 5 && hour <= 8) return 1;
  if (hour >= 9 && hour <= 11) return 2;
  if (hour >= 12 && hour <= 16) return 3;
  return 0;
}

// One card of the Today tab's deck of words (2026-11-20): an affirmation, the reflection it is from when the screen holds it,
// and the slot it was delivered at, which only today's word has.
export type WordStackCard = {
  affirmation: Affirmation;
  entry: JournalEntry | null;
  slot: TimeSlot | null;
};

// The deck: today's word first, then one card for each other finished reflection in `entries`, in their order (newest first).
// A reflection's card is its first affirmation in position order that has a verse, else its first. The reflection today's word
// is from is not repeated, so each reflection is one card, and a reflection with no affirmations in `words` (by entry id) is
// passed over: its card joins once they are on the phone. A heavy moment is a card like any other, never labelled; one saved
// before 2026-11-08 has no devotional and no affirmations. With no word for today there is no deck.
export function getWordStack(
  top: WordStackCard | null,
  entries: readonly JournalEntry[],
  words: Readonly<Record<string, readonly Affirmation[]>>,
): WordStackCard[] {
  if (top === null) return [];
  const cards = [top];
  for (const entry of entries) {
    if (entry.status !== "ready" || entry.devotional === null || entry.id === top.affirmation.entryId) continue;
    const list = [...(words[entry.id] ?? [])].sort(byPosition);
    const affirmation = list.find((item) => item.verse !== null) ?? list[0];
    if (affirmation) cards.push({ affirmation, entry, slot: null });
  }
  return cards;
}
