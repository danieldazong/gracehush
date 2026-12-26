import { type Zippable, zipSync } from "fflate";

import type {
  UserConversation,
  UserData,
  UserEntry,
  UserFriends,
  UserGroup,
  UserJourney,
  UserRow,
  UserShare,
} from "../_shared/account/userData.ts";
import type { UsfmBookId } from "../_shared/bible/books.ts";
import { formatReference } from "../_shared/bible/reference.ts";
import { isBibleTranslation } from "../_shared/bible/translations.ts";
import { DAY_MS, LISTING } from "../_shared/groups/constants.ts";
import { planInfo } from "../_shared/plans/catalog.ts";
import { ENCOURAGEMENT_LINES, isEncouragementLine } from "../_shared/push/words.ts";

// The pure half of export-data (step 31): the README, the JSON and the Markdown, which audio goes first and under what name,
// how many bytes a ZIP will take, and the ZIP itself. Nothing here reads, writes or logs.
//
// A heavy moment is never labelled. Since 2026-11-08 it is a whole reflection, exported like any other; one saved before then
// has no devotional, so in the Markdown it is its day and the person's own words, like an entry that never finished. The JSON
// keeps every column, `is_crisis` included, because it is the person's own data. A Scholar conversation (step 38) is the same:
// every column in the JSON, `is_heavy` included, and in the Markdown its title (or a plain one) and its messages, never a label.
//
// A prayer of the person's own (prompt 42) is a row with `prayed_at`. With no reflection it is its own section in the Markdown: its
// name (or "Prayer"), the day it was saved, its words and whether it is answered. With one, it is a reflection like any other,
// with the prayer's day under its title. The JSON is schema version 3: the same columns as before, and `prayed_at`.
//
// A reading plan (prompt 45) is a journey row with the readings the person marked as read under it. In the JSON every column
// but user_id, with each tick as its day, position and time; in the Markdown the plan's name, the day it started, how many
// readings are marked as read and the day it finished. Schema version 4 adds `readingPlans`.
//
// A reading group (prompt 47) is a membership of the person's: in the JSON the group's name, plan and start, whether the person
// leads it, every column of the membership but user_id, and the person's own posts under it (every column but user_id and
// group_id); in the Markdown the group's name, its plan, the day they joined and the name they had there, the day they left (or
// were removed), and their posts in order with the plan's day. Nothing another member wrote, and no other member's id.
// Schema version 5 adds `readingGroups`.
//
// Prompt 48: a membership's columns now hold the person's four switches in the group (and the facts they share), so each group in
// the JSON carries them; and each group gains `encouragements`, the ones the person sent and received there, as which way it went,
// the line and the time, never the other person's id or name (in the Markdown, the line's words and the day). Schema version 6.
//
// Prompt 50: a group the person leads carries its description (in the Markdown under "You lead this group."), and the JSON's
// `groupRequests` holds the requests to join they sent, oldest first: the group's name, when they asked and the answer
// ("waiting", "welcomed", "declined" or "lapsed"; a request still waiting 30 days after it was sent lapsed). The requests are in
// the JSON alone. Schema version 7.
//
// Prompt 43b: each entry carries `scripture_translation` and each affirmation `verse_translation` (and the profile
// `bible_translation`), the translation its passage and verse are in; the Markdown names it beside each passage, verse and
// Scholar card where "BSB" stood (a row or a card from before 1.6 is the BSB). Schema version 8.
//
// Prompt 54: each reading plan carries `plan`, its name, because a short plan's id ("short-02") tells the person nothing; and
// `planBookmarks` holds the plans they saved for later, oldest first, as the name, the id and when (in the Markdown, a list by
// name). Schema version 9.
//
// Prompt 52: `bibleMarks` holds the verses the person highlighted or saved, in the Bible's order: each as its place (book,
// chapter and verse), its color and when it was saved, null for the one it does not have. In the Markdown they are the last
// section, one line a verse, by its reference. Never the words of a verse: a mark belongs to a place, in every translation.
// Schema version 10.
//
// Prompt 55: `friends` holds the person's name for friends, the day they joined, the date each friendship began and the date of each
// request they sent, or null when they are not in Friends: never another person's name. In the Markdown it is a short section after
// the reading groups. Schema version 11.
//
// Prompt 56: `friends` also holds what the person asked friends to pray for, oldest first (the words, when, the answer and its line, and the
// days friends prayed), and the days they prayed for a friend: never who prayed, or a friend's words, name or id. In the Markdown both
// are in the same section. Schema version 12.
//
// Prompt 57: `friends` also holds what the person shared with their friends, oldest first (a verse's reference or a plan's name, when, and
// when friends put a heart on it), and when they put a heart on what a friend shared: never whose heart it was, or what the friend shared.
// In the Markdown both end the same section. Schema version 13.
//
// Prompt 59: `bibleDays` holds the dates on which the person spent time with the Bible, oldest first, as "2027-03-14" and nothing else:
// GraceHush keeps no more of a day. In the Markdown they are the last section, how many there were in each year. Schema version 14.

export const DOWNLOAD_NAME = "gracehush-journal.zip";
export const README_NAME = "README.txt";
export const JSON_NAME = "journal.json";
export const MARKDOWN_NAME = "journal.md";
export const SCHEMA_VERSION = 14;

// A ZIP as fflate's zipSync writes it, with no extra fields and no data descriptors: per file a local header of 30 bytes and a
// central directory record of 46 bytes, each followed by the file's name, and one end record of 22 bytes for the whole archive.
export const ZIP_END_BYTES = 22;
const LOCAL_HEADER_BYTES = 30;
const CENTRAL_HEADER_BYTES = 46;

export type AudioKind = "recording" | "devotional";
export type AudioCandidate = { kind: AudioKind; entryId: string; storagePath: string; zipPath: string };
export type LeftOutReason = "space" | "unreadable" | "time";
export type LeftOut = { zipPath: string; reason: LeftOutReason };
export type ZipText = { name: string; text: string };
export type ZipFile = { name: string; bytes: Uint8Array };

const encoder = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLOT_NAMES: Record<string, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };
const REASONS: Record<LeftOutReason, string> = {
  space: "there was no room for it",
  unreadable: "it could not be read",
  time: "there was not enough time",
};

// ---- dates ----------------------------------------------------------------------------------------------------------
// The profile's time zone, as AGENTS.md's free week reads it: a zone Intl does not know is UTC.
export function zoneOrUtc(zone: unknown): string {
  if (typeof zone !== "string" || zone === "") return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return "UTC";
  }
}

// Intl writes a narrow no-break space before AM and PM; the files use a plain one.
const plain = (text: string) => text.replace(/[  ]/g, " ");
// Each formatter is kept once made: making one costs far more than using it, and a person may have saved thousands of verses.
const formatters = new Map<string, Intl.DateTimeFormat>();
const format = (date: Date, zone: string, options: Intl.DateTimeFormatOptions) => {
  const key = `${zone} ${JSON.stringify(options)}`;
  const formatter = formatters.get(key) ?? new Intl.DateTimeFormat("en-US", { timeZone: zone, ...options });
  formatters.set(key, formatter);
  return plain(formatter.format(date));
};

// "2026-10-29": the calendar day of `iso` on the clock of `zone`.
export function calendarDay(iso: string, zone: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "undated";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// A ZIP file time has no zone, and every reader shows it as it is, so the files are stamped with the export time on the
// profile's clock. fflate reads a Date with its local getters, so the wall-clock parts in that zone are built as a local Date:
// the result is the same whatever zone the runtime has (UTC on Supabase).
export function zipTime(iso: string, zone: string): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(iso));
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value ?? "0");
  return new Date(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
}

const longDay = (date: Date, zone: string) => format(date, zone, { year: "numeric", month: "long", day: "numeric" });
const weekdayDay = (date: Date, zone: string) =>
  format(date, zone, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
const clockTime = (date: Date, zone: string) => format(date, zone, { hour: "numeric", minute: "2-digit" });

// An answered prayer's day is the UTC date of answered_at, which is stored as 12:00 UTC on that calendar day (AGENTS.md, Prayer
// Rules): never a local date of it.
const answeredDay = (iso: string) => longDay(new Date(iso), "UTC");

// ---- audio ----------------------------------------------------------------------------------------------------------
const createdMs = (entry: UserRow) => {
  const ms = Date.parse(String(entry.created_at));
  return Number.isFinite(ms) ? ms : 0;
};

function newestFirst(entries: UserEntry[]): UserEntry[] {
  return [...entries].sort((a, b) => createdMs(b) - createdMs(a) || String(b.id).localeCompare(String(a.id)));
}

// A path of the person's own folder, or null: whatever a column holds, nothing outside it is ever read.
function ownPath(value: unknown, userId: string): string | null {
  return typeof value === "string" && value.startsWith(`${userId}/`) && !value.split("/").includes("..") ? value : null;
}

function extensionOf(path: string, fallback: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot).toLowerCase() : "";
  return /^\.[a-z0-9]{2,4}$/.test(extension) ? extension : fallback;
}

// The audio an export may hold, in the order it is added: the person's own recordings newest first, then the devotional audio
// newest first. Each is named by its day (on the profile's clock) and its entry: audio/recordings/2026-10-29-{entryId}.m4a.
export function audioCandidates(entries: UserEntry[], userId: string, zone: string): AudioCandidate[] {
  const ordered = newestFirst(entries).filter((entry) => typeof entry.id === "string" && UUID.test(entry.id));
  const pick = (kind: AudioKind, column: string, folder: string, fallback: string): AudioCandidate[] =>
    ordered.flatMap((entry) => {
      const storagePath = ownPath(entry[column], userId);
      if (storagePath === null) return [];
      const entryId = String(entry.id);
      const day = calendarDay(String(entry.created_at), zone);
      return [{
        kind,
        entryId,
        storagePath,
        zipPath: `audio/${folder}/${day}-${entryId}${extensionOf(storagePath, fallback)}`,
      }];
    });
  return [
    ...pick("recording", "audio_path", "recordings", ".m4a"),
    ...pick("devotional", "devotional_audio_path", "devotionals", ".wav"),
  ];
}

// The translation a passage, a verse or a card is in, as stored (prompt 43b): one from before 1.6, or one the app does not know,
// is the BSB.
function translationOf(value: unknown): string {
  return isBibleTranslation(value) ? value : "BSB";
}

// ---- journal.json ---------------------------------------------------------------------------------------------------
// Every column but user_id, in the table's order, with the two storage paths replaced by the files' paths inside the ZIP (null
// when the file is not in it).
function exportRow(row: UserRow, included: ReadonlyMap<string, string>): UserRow {
  const out: UserRow = {};
  const file = (value: unknown) => (typeof value === "string" ? included.get(value) ?? null : null);
  for (const [key, value] of Object.entries(row)) {
    if (
      key === "user_id" || key === "affirmations" || key === "messages" || key === "ticks" || key === "posts" ||
      key === "encouragements"
    ) {
      continue;
    }
    if (key === "audio_path") out.recording_file = file(value);
    else if (key === "devotional_audio_path") out.devotional_audio_file = file(value);
    else out[key] = value;
  }
  return out;
}

export function buildJson(
  data: UserData,
  options: { exportedAt: string; zone: string; included: ReadonlyMap<string, string> },
): string {
  const entries = data.entries.map((entry) => ({
    ...exportRow(entry, options.included),
    affirmations: entry.affirmations.map((row) => exportRow(row, options.included)),
  }));
  // Step 38: every Scholar conversation, oldest first as read, with its messages under it (no file is named in either).
  const conversations = data.conversations.map((row) => ({
    ...exportRow(row, options.included),
    messages: row.messages.map((message) => exportRow(message, options.included)),
  }));
  // Prompt 45: every reading plan, oldest first as read, with its ticks under it as their day, position and time.
  const readingPlans = data.readingPlans.map((row) => ({
    plan: planName(row.plan_id),
    ...exportRow(row, options.included),
    ticks: row.ticks.map((tick) => ({ day: tick.day, position: tick.position, read_at: tick.read_at })),
  }));
  // Prompt 54: the plans saved for later, oldest first as read.
  const planBookmarks = data.planBookmarks.map((row) => ({
    plan: planName(row.plan_id),
    plan_id: row.plan_id,
    saved_at: row.created_at,
  }));
  // Prompt 47: every reading group the person is or was in, oldest first as read, with their own posts under it.
  const readingGroups = data.readingGroups.map((row) => ({
    ...exportRow(row, options.included),
    posts: row.posts.map((post) =>
      Object.fromEntries(Object.entries(exportRow(post, options.included)).filter(([key]) => key !== "group_id"))
    ),
    encouragements: row.encouragements.map((item) => ({
      direction: item.direction,
      line: item.line,
      sent_at: item.sent_at,
    })),
  }));
  // Prompt 50: the requests to join the person sent, oldest first as read.
  const exportedMs = Date.parse(options.exportedAt);
  const groupRequests = data.groupRequests.map((row) => ({
    group: row.group,
    sentAt: row.created_at,
    answer: row.decision ??
      (exportedMs - Date.parse(String(row.created_at)) >= LISTING.requestDays * DAY_MS ? "lapsed" : "waiting"),
  }));
  // Prompt 52: the verses highlighted or saved, in the Bible's order as read. Every field is named, so nothing else gets through.
  const bibleMarks = data.bibleMarks.map((row) => ({
    book: row.book,
    chapter: row.chapter,
    verse: row.verse,
    color: row.color,
    saved_at: row.saved_at,
  }));
  // Prompt 55: the person among friends, each field named, so nothing of anyone else gets through.
  const friends = data.friends === null ? null : {
    name: data.friends.name,
    joined_at: data.friends.joined_at,
    friendships: data.friends.friendships.map((since) => ({ since })),
    requests: data.friends.requests.map((sent_at) => ({ sent_at })),
    prayer_requests: data.friends.prayer_requests.map((row) => ({
      words: row.words,
      shared_at: row.created_at,
      answered_at: row.answered_at,
      answer_line: row.answer_line,
      friends_prayed_on: row.days,
    })),
    prayed_for_friends_on: data.friends.prayed,
    shares: data.friends.shares.map((row) => ({
      reference: sharedReference(row),
      plan: row.plan_id === null ? null : planName(row.plan_id),
      plan_id: row.plan_id,
      shared_at: row.created_at,
      hearts_at: row.hearts,
    })),
    hearts_given_at: data.friends.hearts,
  };
  const document = {
    exportedAt: options.exportedAt,
    schemaVersion: SCHEMA_VERSION,
    timeZone: options.zone,
    profile: data.profile,
    entries,
    conversations,
    readingPlans,
    planBookmarks,
    readingGroups,
    groupRequests,
    bibleMarks,
    friends,
    bibleDays: data.bibleDays,
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

// ---- journal.md -----------------------------------------------------------------------------------------------------
const words = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\r\n/g, "\n").trim();
  return trimmed === "" ? null : trimmed;
};

// "You are held." from "You are held", and "Rest is allowed!" stays as it is.
const sentence = (text: string) => (/[.!?…”’"]$/.test(text) ? text : `${text}.`);

// A moment as a Date, or null when the column holds none.
const momentOf = (value: unknown): Date | null => {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
};

// An answered prayer's day and note, or the line of an open one; nothing for a reflection that is no prayer.
function prayerLines(entry: UserEntry): string[] {
  if (entry.is_answered === true && typeof entry.answered_at === "string") {
    const note = words(entry.answered_notes);
    return ["", `**Answered on ${answeredDay(entry.answered_at)}**`, ...(note === null ? [] : ["", note])];
  }
  return entry.is_active_prayer === true ? ["", "**Prayer request**"] : [];
}

// An entry of the person's own with no reflection (prompt 42; prompt 44: on Prayers or not): its name (or "Entry"), the day it
// was saved on the profile's clock, the person's words and its answered state.
function prayerSection(entry: UserEntry, zone: string, prayedAt: Date): string[] {
  const out = [`## ${words(entry.prayer_title) ?? "Entry"}`, "", `Saved on ${longDay(prayedAt, zone)}`];
  const shared = words(entry.transcript);
  if (shared !== null) out.push("", shared);
  return [...out, ...prayerLines(entry)];
}

function entrySection(entry: UserEntry, zone: string): string[] {
  const made = new Date(String(entry.created_at));
  const heading = `## ${weekdayDay(made, zone)}, ${clockTime(made, zone)}`;
  const shared = words(entry.transcript);
  const prayedAt = momentOf(entry.prayed_at);
  // An entry with no reflection (one that never finished, or a heavy moment saved before 2026-11-08): the day and the
  // person's words, nothing else. A prayer of the person's own has its own section.
  if (entry.processing_status !== "ready" || words(entry.devotional_script) === null) {
    if (prayedAt !== null) return prayerSection(entry, zone, prayedAt);
    return shared === null ? [heading] : [heading, "", shared];
  }
  const out = [heading, "", `### ${words(entry.devotional_title) ?? words(entry.prayer_title) ?? "Reflection"}`];
  // A reflection made from a prayer: the day the prayer was saved, under the title (its heading is the reflection's day).
  if (prayedAt !== null) out.push("", `Prayer saved on ${longDay(prayedAt, zone)}`);
  // The first line of the Reflection screen (step 36), when the reflection has one: a reflection made before it has none.
  const line = words(entry.validation_line);
  if (line !== null) out.push("", line);
  if (shared !== null) out.push("", "**What you shared**", "", shared);
  const reference = words(entry.scripture_reference);
  if (reference !== null) {
    out.push("", `**${reference} (${translationOf(entry.scripture_translation)})**`);
    const verse = words(entry.scripture_text);
    if (entry.scripture_verified === true && verse !== null) out.push("", verse);
  }
  const devotional = words(entry.devotional_script);
  if (devotional !== null) out.push("", "**Devotional**", "", devotional);
  // Stored without its "Amen" (the app adds it, as it does here).
  const prayer = words(entry.closing_prayer);
  if (prayer !== null) out.push("", "**Closing prayer**", "", `${prayer} Amen.`);
  out.push(...prayerLines(entry));
  const affirmations = entry.affirmations.flatMap((row) => {
    const headline = words(row.headline);
    const text = words(row.affirmation_text);
    if (headline === null && text === null) return [];
    const slot = SLOT_NAMES[String(row.time_slot)] ?? "Affirmation";
    // Step 37: the verse under the affirmation, as one line, with its reference (both or neither are stored).
    const verseText = words(row.verse_text);
    const verseReference = words(row.verse_reference);
    const verse = verseText !== null && verseReference !== null
      ? `“${verseText.replace(/\s*\n\s*/g, " ")}” (${verseReference}, ${translationOf(row.verse_translation)})`
      : null;
    return [`- ${slot}: ${[headline === null ? null : sentence(headline), text, verse].filter(Boolean).join(" ")}`];
  });
  if (affirmations.length > 0) out.push("", "**Affirmations**", "", ...affirmations);
  return out;
}

// ---- Scholar conversations (step 38) ----------------------------------------------------------------------------------
// The saved blocks of one message, as the app shows them: a passage as its reference and the Bible's words, the answer's
// paragraphs, and a prayer under its own label with the "Amen" the app adds (it is stored without one). A block of another shape
// is left out.
function blockLines(content: unknown): string[] {
  const blocks =
    typeof content === "object" && content !== null && Array.isArray((content as { blocks?: unknown }).blocks)
      ? (content as { blocks: unknown[] }).blocks
      : [];
  const out: string[] = [];
  for (const block of blocks) {
    if (typeof block !== "object" || block === null) continue;
    const { type, text, reference, translation } = block as {
      type?: unknown;
      text?: unknown;
      reference?: unknown;
      translation?: unknown;
    };
    const body = words(text);
    if (body === null) continue;
    if (type === "passage") {
      const where = words(reference);
      if (where !== null) out.push("", `**${where} (${translationOf(translation)})**`, "", body);
    } else if (type === "text") {
      out.push("", body);
    } else if (type === "prayer") {
      out.push("", "**Prayer**", "", `${body} Amen.`);
    }
  }
  return out;
}

const lastMessageMs = (row: UserConversation) => {
  const ms = Date.parse(String(row.last_message_at ?? row.created_at));
  return Number.isFinite(ms) ? ms : 0;
};

// One conversation: its title (a heavy one has none), the day it began, and the messages in order. A message with no words (a
// recording that was never heard, or an answer that never finished) is left out. Nothing says a conversation was heavy.
function conversationSection(row: UserConversation, zone: string): string[] {
  const out = [
    `## ${words(row.title) ?? "A conversation with Scholar"}`,
    "",
    weekdayDay(new Date(String(row.created_at)), zone),
  ];
  for (const message of row.messages) {
    const said = blockLines(message.content);
    if (said.length === 0) continue;
    if (message.role === "scholar") out.push("", "**Scholar:**", ...said);
    else out.push("", `**You:** ${said.filter((line) => line !== "").join("\n\n")}`);
  }
  return out;
}

// ---- reading plans (prompt 45) ---------------------------------------------------------------------------------------
const ARRANGEMENT_NAMES: Record<string, string> = {
  traditional: "Traditional order",
  chronological: "Chronological order",
  balanced: "Balanced reading",
};
const SPAN_NAMES: Record<string, string> = {
  "6_months": "6 months",
  "1_year": "1 year",
  "2_years": "2 years",
  "3_years": "3 years",
  "4_years": "4 years",
};

// "Traditional order · 1 year", from the plan's place in the catalog, or a short plan's title; a plan the catalog no longer has
// keeps its id.
function planName(planId: unknown): string {
  const info = planInfo(String(planId));
  if (info === null) return String(planId);
  if (info.kind === "short") return info.title;
  return `${ARRANGEMENT_NAMES[info.arrangement] ?? info.arrangement} · ${SPAN_NAMES[info.span] ?? info.span}`;
}

// A calendar date column ("2026-03-14") as "March 14, 2026": a date has no zone, so it is read as it is written.
function dateColumn(value: unknown): string | null {
  const match = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  if (match === null) return null;
  return longDay(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))), "UTC");
}

const startedMs = (row: UserJourney) => {
  const ms = Date.parse(String(row.created_at));
  return Number.isFinite(ms) ? ms : 0;
};

// One plan: its name, the day it started, how many readings are marked as read, and the day it finished when it has.
function planSection(row: UserJourney, zone: string): string[] {
  const out = [`## ${planName(row.plan_id)}`];
  const started = dateColumn(row.starts_on);
  if (started !== null) out.push("", `Started on ${started}`);
  out.push("", count(row.ticks.length, "reading marked as read", "readings marked as read"));
  const finished = momentOf(row.finished_at);
  if (finished !== null) out.push("", `Finished on ${longDay(finished, zone)}`);
  return out;
}

// One plan saved for later: its name, and the day it was saved.
function bookmarkLine(row: UserRow, zone: string): string {
  const saved = momentOf(row.created_at);
  return `- ${planName(row.plan_id)}${saved === null ? "" : `, saved on ${longDay(saved, zone)}`}`;
}

// ---- reading groups (prompt 47) ----------------------------------------------------------------------------------------
const joinedMs = (row: UserGroup) => {
  const ms = Date.parse(String(row.joined_at));
  return Number.isFinite(ms) ? ms : 0;
};

// One group: its name, its plan, the day the person joined and the name they had there, the day they left or were removed (or
// that they lead it, with its description: prompt 50), and their own posts in order, each with the plan's day, the day it was
// written and whether it is a reply, then (prompt 48) the encouragement they sent and received there, each with its day and its
// line.
function groupSection(row: UserGroup, zone: string): string[] {
  const out = [`## ${words(row.name) ?? "A reading group"}`, "", planName(row.plan_id)];
  const joined = momentOf(row.joined_at);
  const name = words(row.display_name);
  if (joined !== null) out.push("", `Joined on ${longDay(joined, zone)}${name === null ? "" : ` as ${name}`}`);
  const removed = momentOf(row.removed_at);
  const left = momentOf(row.left_at);
  if (removed !== null) out.push("", `Removed on ${longDay(removed, zone)}`);
  else if (left !== null) out.push("", `Left on ${longDay(left, zone)}`);
  else if (row.leader === true) out.push("", "You lead this group.");
  const about = row.leader === true ? words(row.description) : null;
  if (about !== null) out.push("", `Description: ${about}`);
  for (const post of row.posts) {
    const said = words(post.body);
    if (said === null) continue;
    const at = momentOf(post.created_at);
    const when = [`Day ${post.day}`, at === null ? null : longDay(at, zone), post.parent_id ? "a reply" : null]
      .filter((part) => part !== null).join(" · ");
    out.push("", `**${when}**`, "", said);
  }
  for (const item of row.encouragements) {
    if (!isEncouragementLine(item.line)) continue;
    const at = momentOf(item.sent_at);
    const what = item.direction === "sent" ? "Encouragement you sent" : "Encouragement you received";
    out.push("", `**${at === null ? what : `${what} · ${longDay(at, zone)}`}**`, "", ENCOURAGEMENT_LINES[item.line]);
  }
  return out;
}

// ---- friends (prompt 55) -----------------------------------------------------------------------------------------------
// The name friends see and the day the person joined, then one line for each friendship and each friend request they sent, by its day;
// then (prompt 56) what they asked friends to pray for, by the day it was shared, with the days friends prayed and its answer, and the
// days they prayed for a friend, each day once; then (prompt 57) what they shared, one line each with the days friends put a heart on it, and
// the days they put one on what a friend shared.
function friendsSection(friends: UserFriends, zone: string): string[] {
  const name = words(friends.name);
  const joined = momentOf(friends.joined_at);
  const out = [`Friends see you as ${name ?? "you"}${joined === null ? "" : `, since ${longDay(joined, zone)}`}.`];
  const days = (dates: unknown[], line: (day: string) => string) =>
    dates.flatMap((date) => {
      const at = momentOf(date);
      return at === null ? [] : [line(longDay(at, zone))];
    });
  const lines = [
    ...days(friends.friendships, (day) => `- Friends since ${day}`),
    ...days(friends.requests, (day) => `- A friend request you sent on ${day}`),
  ];
  if (lines.length > 0) out.push("", ...lines);

  // A day of a friend's own calendar, as it is written.
  const dayList = (dates: unknown[]) => [...new Set(dates)].flatMap((date) => dateColumn(date) ?? []);
  if (friends.prayer_requests.length > 0) out.push("", "## What you asked friends to pray for");
  for (const request of friends.prayer_requests) {
    const shared = momentOf(request.created_at);
    if (shared !== null) out.push("", `**${longDay(shared, zone)}**`);
    out.push("", words(request.words) ?? "");
    const prayed = dayList(request.days);
    if (prayed.length > 0) out.push("", `Friends prayed on ${prayed.join("; ")}.`);
    const answered = momentOf(request.answered_at);
    const line = words(request.answer_line);
    if (answered !== null) out.push("", `Answered on ${longDay(answered, zone)}${line === null ? "." : `: ${line}`}`);
  }
  const mine = dayList(friends.prayed);
  if (mine.length > 0) out.push("", "## When you prayed for friends", "", ...mine.map((day) => `- ${day}`));

  const momentDays = (moments: unknown[]) => [...new Set(days(moments, (day) => day))];
  if (friends.shares.length > 0) {
    out.push("", "## What you shared with friends", "");
    for (const share of friends.shares) {
      const shared = momentOf(share.created_at);
      const hearts = momentDays(share.hearts);
      out.push([
        `- ${sharedReference(share) ?? planName(share.plan_id)}${
          shared === null ? "" : `, on ${longDay(shared, zone)}`
        }.`,
        ...(hearts.length === 0 ? [] : [`Friends put a heart on it on ${hearts.join("; ")}.`]),
      ].join(" "));
    }
  }
  const given = momentDays(friends.hearts);
  if (given.length > 0) {
    out.push("", "## When you put a heart on what friends shared", "", ...given.map((day) => `- ${day}`));
  }
  return out;
}

// A shared verse's reference as the app writes it, or null for a plan.
function sharedReference(row: UserShare): string | null {
  if (row.book === null) return null;
  return formatReference({
    bookId: row.book as UsfmBookId,
    chapter: Number(row.chapter),
    verseStart: Number(row.first_verse),
    verseEnd: Number(row.last_verse),
  });
}

// ---- highlights and saved verses (prompt 52) ---------------------------------------------------------------------------
// One marked verse: its reference as the app writes it (a psalm is "Psalm 46:10"; a book the list does not know keeps its id),
// then its color, the day it was saved, or both.
function markLine(row: UserRow, zone: string): string {
  const verse = Number(row.verse);
  const reference = formatReference({
    bookId: row.book as UsfmBookId,
    chapter: Number(row.chapter),
    verseStart: verse,
    verseEnd: verse,
  });
  const saved = momentOf(row.saved_at);
  const marked = [
    row.color === null ? null : `highlighted in ${row.color}`,
    saved === null ? null : `saved on ${longDay(saved, zone)}`,
  ].filter((part) => part !== null).join(", ");
  return `- ${reference}: ${marked}`;
}

export function buildMarkdown(data: UserData, options: { exportedAt: string; zone: string }): string {
  const lines = [
    "# Your GraceHush journal",
    "",
    `Exported on ${longDay(new Date(options.exportedAt), options.zone)} (${options.zone}).`,
  ];
  for (const entry of newestFirst(data.entries)) lines.push("", ...entrySection(entry, options.zone));
  if (data.conversations.length > 0) {
    lines.push("", "# Scholar conversations");
    const newest = [...data.conversations].sort((a, b) =>
      lastMessageMs(b) - lastMessageMs(a) || String(b.id).localeCompare(String(a.id))
    );
    for (const row of newest) lines.push("", ...conversationSection(row, options.zone));
  }
  if (data.readingPlans.length > 0) {
    lines.push("", "# Reading plans");
    const newest = [...data.readingPlans].sort((a, b) =>
      startedMs(b) - startedMs(a) || String(b.id).localeCompare(String(a.id))
    );
    for (const row of newest) lines.push("", ...planSection(row, options.zone));
  }
  if (data.planBookmarks.length > 0) {
    lines.push(
      "",
      "# Plans saved for later",
      "",
      ...[...data.planBookmarks].reverse().map((row) => bookmarkLine(row, options.zone)),
    );
  }
  if (data.readingGroups.length > 0) {
    lines.push("", "# Reading groups");
    const newest = [...data.readingGroups].sort((a, b) =>
      joinedMs(b) - joinedMs(a) || String(b.group_id).localeCompare(String(a.group_id))
    );
    for (const row of newest) lines.push("", ...groupSection(row, options.zone));
  }
  if (data.friends !== null) lines.push("", "# Friends", "", ...friendsSection(data.friends, options.zone));
  if (data.bibleMarks.length > 0) {
    lines.push("", "# Highlights and saved verses", "");
    for (const row of data.bibleMarks) lines.push(markLine(row, options.zone));
  }
  if (data.bibleDays.length > 0) {
    const years = new Map<string, number>();
    for (const day of data.bibleDays) years.set(day.slice(0, 4), (years.get(day.slice(0, 4)) ?? 0) + 1);
    lines.push("", "# Days with the Bible", "");
    for (const [year, days] of years) lines.push(`- ${year}: ${count(days, "day", "days")}`);
  }
  return `${lines.join("\n")}\n`;
}

// ---- README.txt -----------------------------------------------------------------------------------------------------
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function buildReadme(options: {
  exportedAt: string;
  zone: string;
  entries: number;
  included: number;
  leftOut: LeftOut[];
}): string {
  const at = new Date(options.exportedAt);
  const lines = [
    "Your GraceHush journal",
    "",
    `Exported on ${longDay(at, options.zone)} at ${clockTime(at, options.zone)} (${options.zone}).`,
    "",
    "This file holds your private reflections and prayers. Keep it somewhere safe, and share it only with someone you trust.",
    "",
    "What is inside:",
    "- journal.md: your journal, newest first, to read in any text app.",
    "- journal.json: the same journal with every field, for another app.",
    "- audio/recordings: your spoken reflections and prayers, as you recorded them.",
    "- audio/devotionals: your spoken devotionals.",
    "- Scholar conversations: your conversations with Scholar, at the end of journal.md and in journal.json.",
    "- Reading plans: the Bible reading plans you follow and the readings you marked as read, at the end of journal.md and in journal.json.",
    "- Plans saved for later: the reading plans you saved, and when, at the end of journal.md and in journal.json.",
    "- Reading groups: the reading groups you are or were in, the description of each group you lead, what you posted in them and the encouragement you sent and received there, at the end of journal.md and in journal.json, with what you chose to share in each group in journal.json.",
    "- Requests to join: the reading groups you asked to join, when you asked and the answer, in journal.json.",
    "- Friends: the name your friends see, when each friendship began, each friend request you sent, what you asked friends to pray for, with its answer and the days they prayed, the days you prayed for them, what you shared with them, with the dates of the hearts on it, and the dates of the hearts you gave, at the end of journal.md and in journal.json. Your friends’ names, what they asked prayer for and what they shared are not in it.",
    "- Highlights and saved verses: the place of each Bible verse you highlighted or saved, its color and when you saved it, at the end of journal.md and in journal.json.",
    "- Days with the Bible: the dates on which you spent time with the Bible in GraceHush, in journal.json, and how many there were in each year at the end of journal.md.",
    "",
    `This export holds ${count(options.entries, "entry", "entries")} and ${
      count(options.included, "audio file", "audio files")
    }.`,
  ];
  if (options.leftOut.length === 0) {
    lines.push("Every audio file is included.");
  } else {
    lines.push(
      "",
      "Left out:",
      "These audio files are not in this download. Exporting again later may take them.",
      ...options.leftOut.map((item) => `- ${item.zipPath} (${REASONS[item.reason]})`),
    );
  }
  return `${lines.join("\n")}\n`;
}

// The reason whose words are longest, for the README's worst case (handler.ts budgets the text before it knows what is left out).
export const LONGEST_REASON = (Object.keys(REASONS) as LeftOutReason[])
  .reduce((a, b) => (REASONS[a].length >= REASONS[b].length ? a : b));

// ---- the ZIP --------------------------------------------------------------------------------------------------------
// What one file takes in the ZIP: its two headers, its name twice and its stored (or deflated) bytes.
export function zipEntryBytes(name: string, dataBytes: number): number {
  return LOCAL_HEADER_BYTES + CENTRAL_HEADER_BYTES + 2 * encoder.encode(name).length + dataBytes;
}

// The most bytes deflate may write for `length` bytes: never more than the input in stored blocks of at least 1 KB (5 bytes
// of block header each) plus a little for the stream's end. Text compresses far below it.
export function deflateBound(length: number): number {
  return length + 5 * Math.ceil(length / 1024) + 64;
}

// What the text files will take, at most.
export function textCost(texts: ZipText[]): number {
  return texts.reduce((sum, { name, text }) => sum + zipEntryBytes(name, deflateBound(encoder.encode(text).length)), 0);
}

// The text deflated at level 6; the audio stored as it is (level 0: it is already compressed, or a WAV the person may want whole).
export function buildZip(texts: ZipText[], audio: ZipFile[], mtime: Date): Uint8Array {
  const files: Zippable = {};
  for (const { name, text } of texts) files[name] = [encoder.encode(text), { level: 6, mtime }];
  for (const { name, bytes } of audio) files[name] = [bytes, { level: 0, mtime }];
  return zipSync(files);
}
