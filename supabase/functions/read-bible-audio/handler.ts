import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdmin } from "../_shared/admin.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { buildReadingScript, type ReadingPlace } from "../_shared/bible/audioScript.ts";
import { bookById } from "../_shared/bible/books.ts";
import { type GuidedPrayer, prayerMoments, spokenPart, VERSE_PART } from "../_shared/bible/guidedPrayer.ts";
import { makePrayerCache, readGuidedPrayer } from "../_shared/bible/prayerStore.ts";
import { readBlocks } from "../_shared/bible/store.ts";
import { isBibleTranslation, servedTranslation } from "../_shared/bible/translations.ts";
import { isVerseOfDay, type VersePlace } from "../_shared/bible/verseOfDay.ts";
import { corsHeaders, preflightResponse } from "../_shared/cors.ts";
import { optionalEnv } from "../_shared/env.ts";
import { AppError, errorResponse, jsonResponse } from "../_shared/errors.ts";
import { blankLogLine, shortHash, type SpeechStatus, writeLog } from "../_shared/log.ts";
import { PLAN_CATALOG, type PlanInfo, planInfo } from "../_shared/plans/catalog.ts";
import { loadPlan, makePlanCache } from "../_shared/plans/load.ts";
import { readTtsConfig, type TtsConfig } from "../_shared/tts/config.ts";
import { synthesize } from "../_shared/tts/synthesize.ts";
import { wavDurationMs } from "../_shared/tts/wavDuration.ts";
import type {
  BibleTranslation,
  GuidedPrayerResponse,
  PlanDay,
  PlanReading,
  ReadBibleAudioResponse,
} from "../process-entry/contracts.ts";
import { readJsonBody } from "../process-entry/validate.ts";

// read-bible-audio (prompt 46): one part of the speech of one reading of a plan's day, for "Listen" on the Bible tab. The
// reading is named by its place in the plan (the plan, the day, the position), never by a verse range, so only the plans' own
// readings are ever spoken. The server reads the reading from the plan's file (_shared/plans/load.ts) and its chapter from the
// Bible GraceHush keeps (prompt 43b, _shared/bible/store.ts), in the translation asked for (the BSB when none is asked, and
// whatever is asked while the server's switch is off), builds the script (_shared/bible/audioScript.ts: the reading's name,
// then its verses, in parts) and has the devotional's Google voice read the part the first time anyone asks for it. The part is
// kept in the private bible-audio bucket, shared by every account (Scripture is the same for everyone, and the file holds
// nothing about a person), and the phone gets a signed link to it. The part's file is named by a hash of the voice, the rate
// and the text, so each translation's parts are their own files with no new path segment. The narrators' recordings, copied
// from the Bible service's links, were removed in prompt 43b (their licence was never confirmed); any recorded/ file already in
// the bucket stays unused. No model is called, no table is touched, nothing is counted: listening is free on every plan. What a
// person listens to is theirs: the log never names the plan, the book, the chapter, the range, a path, a link or a word.
//
// Since prompt 51 it also reads the verse of the day, asked for by its place instead of a plan's. Only the calendar's own 370
// passages are spoken (_shared/bible/verseOfDay.ts), so its cost has a ceiling too; everything after the place is the same: the
// script, the voice, the file's path, the link and the switch. One is always a single part.
//
// Since prompt 58 it also gives the guided prayer of the day, by its verse's place: its words with its silences first, then its sound one
// part at a time. The words are GraceHush's own, written ahead and read by people (_shared/bible/prayerStore.ts); nothing is made up while
// someone listens. Our parts are made once and kept under google/prayer/, one file for every translation, and the verse inside a prayer is
// the verse of the day's own file, so the card's Listen and the prayer share it. It has a switch of its own, GUIDED_PRAYER_ENABLED, and a
// phone names the version of the words it shows: a prayer corrected or taken away since is NOT_FOUND, and the phone lets go of it.
//
// Since 2026-12-28 it also reads a whole chapter, asked for by its book and its number (the Bible tab's Listen): never a range of the
// phone's own choosing, so the cost keeps its ceiling, the Bible's 1,189 chapters in each translation. A chapter is the same file whether a
// plan's day or the Bible tab asks for it, and everything after its place is the same.

export const AUDIO_BUCKET = "bible-audio";
// How long a part's link lasts: the phone downloads the part at once, as it does the devotional.
export const LINK_SECONDS = 300;
// Google's time for one part: the longest part is about two minutes of speech, which took the devotional's voice up to about
// 20 seconds; within this a busy answer is tried once more (ttsTiming).
export const SPEECH_DEADLINE_MS = 45_000;
// The largest body this function reads: a plan id, three numbers and a translation's code (or a chapter's or a passage's place and the code).
const MAX_BODY_BYTES = 1_024;
const MAX_PLAN_ID_LENGTH = 64;
const PLAN_KEYS = new Set(["planId", "day", "position", "part", "translation"]);
const VERSE_KEYS = new Set(["verseOfDay", "translation"]);
const PRAYER_KEYS = new Set(["guidedPrayer"]);
const PRAYER_PART_KEYS = new Set(["guidedPrayer", "version", "part", "translation"]);
const PLACE_KEYS = new Set(["book", "chapter", "first", "last"]);
const CHAPTER_KEYS = new Set(["chapter", "part", "translation"]);
const CHAPTER_PLACE_KEYS = new Set(["book", "chapter"]);
const PRAYER_VERSION = /^[0-9a-f]{16}$/;
// Of a prayer's six spoken parts one is the verse.
const PRAYER_PARTS = 6;
// A part's WAV, as Cloud Text-to-Speech writes it (LINEAR16, 24 kHz, mono, 16-bit): a header of about 44 bytes, then 48 bytes a
// millisecond. A part made in this request is measured from its bytes (wavDurationMs); one already in the bucket from the size
// Storage's listing gives, which agrees within a millisecond (handler_test.ts proves it on the fixture WAV).
const WAV_HEADER_BYTES = 44;
const WAV_BYTES_PER_MS = 48;

type PlanRequest = { planId: string; day: number; position: number; part: number; translation: BibleTranslation };
type VerseRequest = { place: ReadingPlace; part: 1; translation: BibleTranslation };
type ChapterRequest = { chapter: ReadingPlace; part: number; translation: BibleTranslation };
type Place = { book: string; chapter: number; first: number; last: number };
type PrayerWordsRequest = { prayer: Place };
type PrayerPartRequest = { prayer: Place; version: string; part: number; translation: BibleTranslation };
// One piece of speech: its words, the folder its file is in and its number there, and what the answer says of it: which part of how many
// it is, and how long the whole is for each character of it.
type Speech = { text: string; folder: string; file: number; part: number; parts: number; wholeChars: number };
// Whether a request's part was in the bucket or made now, or that it asked for a prayer's words.
type Outcome = "found" | "made" | "words";
type Stored = { size: number };
type Located = { day: PlanDay; reading: PlanReading; place: ReadingPlace };

type Context = {
  requestId: string;
  startedAt: number;
  userHash: string | null;
  authMs: number;
  // The time spent on the bucket: the plan's file and the part's.
  dbMs: number;
  // The time spent reading the chapter from the Bible store.
  bibleMs: number;
  tts: SpeechStatus | null;
  ttsMs: number;
  ttsAttempts: number;
  ttsChars: number;
  audioMs: number | null;
  outcome: Outcome | null;
};

type StorageFailure = { message?: unknown; statusCode?: unknown } | null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function timed<T>(context: Context, bucket: "authMs" | "dbMs" | "bibleMs", work: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    return await work();
  } finally {
    context[bucket] += Date.now() - started;
  }
}

function requireKeys(value: Record<string, unknown>, keys: ReadonlySet<string>): void {
  for (const key of Object.keys(value)) {
    if (!keys.has(key)) throw new AppError("INVALID_REQUEST", "body_keys");
  }
}

function isCount(value: unknown, least: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least;
}

// A passage as the app names one: four values of the right shape.
function readPlace(value: unknown): Place {
  if (!isRecord(value)) throw new AppError("INVALID_REQUEST", "verse");
  requireKeys(value, PLACE_KEYS);
  const { book, chapter, first, last } = value;
  if (typeof book !== "string" || !isCount(chapter, 1) || !isCount(first, 1) || !isCount(last, first)) {
    throw new AppError("INVALID_REQUEST", "verse");
  }
  return { book, chapter, first, last };
}

// The verse of the day's place: one of the calendar's passages. Anything else is NOT_FOUND before a chapter is read or a word is spoken.
function onCalendar(place: Place): VersePlace {
  if (!isVerseOfDay(place)) throw new AppError("NOT_FOUND", "no_verse_of_day");
  return place;
}

const readingPlace = ({ book, chapter, first, last }: VersePlace): ReadingPlace => ({
  book,
  chapter,
  verses: [first, last],
});

// The guided prayer's two shapes: its passage alone asks for the words; with the version of the words and a part's number, for that part's
// sound. The passage's place on the calendar is looked at after the prayers' own switch.
function readPrayerRequest(body: Record<string, unknown>): PrayerWordsRequest | PrayerPartRequest {
  const wantsSound = Object.keys(body).length > 1;
  requireKeys(body, wantsSound ? PRAYER_PART_KEYS : PRAYER_KEYS);
  const prayer = readPlace(body.guidedPrayer);
  if (!wantsSound) return { prayer };
  const { version, part, translation } = body;
  if (typeof version !== "string" || !PRAYER_VERSION.test(version)) throw new AppError("INVALID_REQUEST", "version");
  if (!isCount(part, 1)) throw new AppError("INVALID_REQUEST", "part");
  return { prayer, version, part, translation: readTranslation(translation) };
}

// The translation asked for; the BSB when none is, as every build before 1.6 asks. A code that is not one of the four is refused.
// A whole chapter, by its book and its number, with the part asked for.
function readChapterRequest(body: Record<string, unknown>): ChapterRequest {
  requireKeys(body, CHAPTER_KEYS);
  const { chapter: place, part } = body;
  if (!isRecord(place)) throw new AppError("INVALID_REQUEST", "chapter");
  requireKeys(place, CHAPTER_PLACE_KEYS);
  const book = typeof place.book === "string" ? bookById(place.book) : null;
  // A chapter its book does not have is NOT_FOUND when it is read (readBlocks), before anything is.
  if (book === null || !isCount(place.chapter, 1)) throw new AppError("INVALID_REQUEST", "chapter");
  if (!isCount(part, 1)) throw new AppError("INVALID_REQUEST", "part");
  return {
    chapter: { book: book.id, chapter: place.chapter, verses: null },
    part,
    translation: readTranslation(body.translation),
  };
}

function readTranslation(value: unknown): BibleTranslation {
  if (value === undefined) return "BSB";
  if (!isBibleTranslation(value)) throw new AppError("INVALID_REQUEST", "translation");
  return value;
}

// The request, one of its shapes and nothing else, with the translation's code when one is asked for: a plan id and three whole numbers,
// a whole chapter's book and number, the verse of the day's place, or a guided prayer's (two shapes, above). A key of another shape, a
// verse range of its own or any other key is refused: the server speaks only what a plan's day lists, a whole chapter, what the calendar
// holds and the prayers' own words.
async function readRequest(
  req: Request,
): Promise<PlanRequest | ChapterRequest | VerseRequest | PrayerWordsRequest | PrayerPartRequest> {
  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    // Nothing this function accepts is anywhere near the size limit, so a body that is too big is just a bad request.
    if (error instanceof AppError && error.code === "PAYLOAD_TOO_LARGE") {
      throw new AppError("INVALID_REQUEST", "body_size");
    }
    throw error;
  }
  if (!isRecord(body)) throw new AppError("INVALID_REQUEST", "body_shape");
  if (Object.hasOwn(body, "guidedPrayer")) return readPrayerRequest(body);
  if (Object.hasOwn(body, "chapter")) return readChapterRequest(body);
  const asksVerse = Object.hasOwn(body, "verseOfDay");
  requireKeys(body, asksVerse ? VERSE_KEYS : PLAN_KEYS);
  const translation = readTranslation(body.translation);
  if (asksVerse) return { place: readingPlace(onCalendar(readPlace(body.verseOfDay))), part: 1, translation };
  const { planId, day, position, part } = body;
  if (typeof planId !== "string" || planId.length === 0 || planId.length > MAX_PLAN_ID_LENGTH) {
    throw new AppError("INVALID_REQUEST", "plan_id");
  }
  if (!isCount(day, 1)) throw new AppError("INVALID_REQUEST", "day");
  if (!isCount(position, 0)) throw new AppError("INVALID_REQUEST", "position");
  if (!isCount(part, 1)) throw new AppError("INVALID_REQUEST", "part");
  return { planId, day, position, part, translation };
}

// What was asked for, in the plan: the day, the reading and its place in the Bible, or NOT_FOUND.
function locate(days: readonly PlanDay[], request: PlanRequest): Located {
  const day = days[request.day - 1];
  if (day === undefined || day.day !== request.day) throw new AppError("NOT_FOUND", "no_day");
  const reading = day.readings[request.position];
  if (reading === undefined) throw new AppError("NOT_FOUND", "no_reading");
  // The plan's file was checked against the server's list of books before it was kept, so this cannot fail.
  const book = bookById(reading.book);
  if (book === null) throw new AppError("INTERNAL", "plan:book");
  return { day, reading, place: { book: book.id, chapter: reading.chapter, verses: reading.verses } };
}

// --- Storage: the bible-audio bucket.

// Storage's word for a failure, from the body's status code ("404", "409") or its message, never the message itself.
function storageWord(error: StorageFailure): "missing" | "duplicate" | "other" {
  if (error === null) return "other";
  const code = String(error.statusCode ?? "");
  const message = typeof error.message === "string" ? error.message : "";
  if (code === "404" || /not.?found/i.test(message)) return "missing";
  if (code === "409" || /already exists|duplicate/i.test(message)) return "duplicate";
  return "other";
}

// Whether the file is in the bucket, with its size, from the listing of its folder (one call, and the size gives a part's
// length). Null when it is not there.
async function findStored(admin: SupabaseClient, path: string): Promise<Stored | null> {
  const slash = path.lastIndexOf("/");
  const folder = path.slice(0, slash);
  const name = path.slice(slash + 1);
  const { data, error } = await admin.storage.from(AUDIO_BUCKET).list(folder, { limit: 100, search: name });
  if (error !== null || data === null) throw new AppError("INTERNAL", "storage:list");
  const found = data.find((item) => item.name === name);
  if (found === undefined) return null;
  const size = isRecord(found.metadata) && typeof found.metadata.size === "number" ? found.metadata.size : 0;
  return { size };
}

// A link to the file, good for LINK_SECONDS.
async function signStored(admin: SupabaseClient, path: string): Promise<string> {
  const { data, error } = await admin.storage.from(AUDIO_BUCKET).createSignedUrl(path, LINK_SECONDS);
  if (error !== null || data === null) throw new AppError("INTERNAL", "storage:sign");
  return data.signedUrl;
}

// Stores a file once: a file that another request stored first is left as it is (the bucket answers a duplicate, and the two
// are the same bytes for the same name).
async function store(admin: SupabaseClient, path: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const { error } = await admin.storage.from(AUDIO_BUCKET).upload(path, bytes, {
    contentType,
    upsert: false,
    cacheControl: "31536000",
  });
  if (error !== null && storageWord(error) !== "duplicate") throw new AppError("INTERNAL", "storage:upload");
}

// --- The Google voice.

// The first 16 hex characters of SHA-256 over the voice's name, its rate and the part's text: a new voice, a new rate or a
// changed text makes a new file, and the voice's name never appears in a path.
async function partKey(config: TtsConfig, text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${config.voiceName}\n${config.speakingRate}\n${text}`),
  );
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readingFolder(place: ReadingPlace): string {
  const range = place.verses === null ? "whole" : `${place.verses[0]}-${place.verses[1]}`;
  return `google/${place.book}/${place.chapter}/${range}`;
}

// One part of our own words in a prayer, or null when it has none by that number: one file, whatever the translation.
function prayerSpeech(prayer: GuidedPrayer, part: number): Speech | null {
  const text = spokenPart(prayer, part);
  if (text === null) return null;
  const folder = `google/prayer/${prayer.book}-${prayer.chapter}-${prayer.first}-${prayer.last}`;
  return { text, folder, file: part, part, parts: PRAYER_PARTS, wholeChars: text.length };
}

// Has the voice read one part and stores it; answers the part's length. What went wrong is in the log's speech words.
async function makePart(
  admin: SupabaseClient,
  context: Context,
  path: string,
  text: string,
  config: TtsConfig,
): Promise<number> {
  const started = Date.now();
  const spoken = await synthesize(text, config, Date.now() + SPEECH_DEADLINE_MS);
  context.ttsMs = Date.now() - started;
  context.ttsAttempts = spoken.attempts;
  context.ttsChars = Array.from(text).length;
  if (!spoken.ok) {
    context.tts = `failed:${spoken.reason}`;
    throw new AppError("SPEECH_UNAVAILABLE", `tts:${spoken.kind.toLowerCase()}`);
  }
  const durationMs = wavDurationMs(spoken.audio);
  if (durationMs === null) {
    context.tts = "failed:tts_not_wav";
    throw new AppError("SPEECH_UNAVAILABLE", "tts:not_wav");
  }
  context.tts = "ok";
  context.audioMs = durationMs;
  await timed(context, "dbMs", () => store(admin, path, spoken.audio, "audio/wav"));
  return durationMs;
}

// The voice, from the secrets; a voice that is switched off or set up wrong is SPEECH_UNAVAILABLE, with the word in the log.
function readVoice(context: Context): TtsConfig {
  const setup = readTtsConfig(optionalEnv);
  if (setup.state === "ready") return setup.config;
  context.tts = setup.state === "off" ? "off" : `bad_config:${setup.name}`;
  throw new AppError("SPEECH_UNAVAILABLE", setup.state === "off" ? "speech_off" : `bad_config:${setup.name}`);
}

// One part's file and length: it is in the bucket already, or it is made once (two requests for the same new part on one instance
// share one reading; on two instances the second's upload finds the file there).
async function haveSpoken(
  admin: SupabaseClient,
  context: Context,
  inFlight: Map<string, Promise<number>>,
  { text, folder, file }: Speech,
  config: TtsConfig,
): Promise<{ path: string; durationMs: number }> {
  const path = `${folder}/${file}-${await partKey(config, text)}.wav`;
  const found = await timed(context, "dbMs", () => findStored(admin, path));
  const pending = inFlight.get(path);
  if (found !== null || pending !== undefined) {
    context.outcome = "found";
    if (found === null) return { path, durationMs: await pending! };
    return { path, durationMs: Math.max(0, Math.round((found.size - WAV_HEADER_BYTES) / WAV_BYTES_PER_MS)) };
  }
  context.outcome = "made";
  const making = makePart(admin, context, path, text, config).finally(() => inFlight.delete(path));
  inFlight.set(path, making);
  return { path, durationMs: await making };
}

// One part read by the voice, with a signed link to its file.
async function voicePart(
  admin: SupabaseClient,
  context: Context,
  inFlight: Map<string, Promise<number>>,
  speech: Speech,
  config: TtsConfig,
  translation: BibleTranslation,
): Promise<ReadBibleAudioResponse> {
  const { path, durationMs } = await haveSpoken(admin, context, inFlight, speech, config);
  const url = await timed(context, "dbMs", () => signStored(admin, path));
  const { part, parts, wholeChars, text } = speech;
  const readingMs = Math.round((durationMs * wholeChars) / text.length);
  return { part, parts, url, durationMs, readingMs, voice: "google", translation };
}

// A line of the log with what this function adds to it.
function logSpeech(context: Context, status: number, failure: AppError | null, reason: string | null): void {
  writeLog(blankLogLine({
    requestId: context.requestId,
    status,
    code: failure?.code ?? null,
    reason,
    user: context.userHash,
    authMs: context.authMs,
    dbMs: context.dbMs,
    bibleMs: context.bibleMs,
    totalMs: Date.now() - context.startedAt,
    tts: context.tts,
    ttsMs: context.ttsMs,
    ttsAttempts: context.ttsAttempts,
    ttsChars: context.ttsChars,
    audioMs: context.audioMs,
  }));
}

function newContext(requestId: string, userHash: string | null): Context {
  return {
    requestId,
    startedAt: Date.now(),
    userHash,
    authMs: 0,
    dbMs: 0,
    bibleMs: 0,
    tts: null,
    ttsMs: 0,
    ttsAttempts: 0,
    ttsChars: 0,
    audioMs: null,
    outcome: null,
  };
}

// Supabase's Edge Runtime keeps the instance alive for work handed to waitUntil after the answer has gone out. Plain Deno has none.
type EdgeRuntimeLike = { waitUntil?: (promise: Promise<unknown>) => void };

function runInBackground(work: Promise<unknown>): void {
  const guarded = work.catch(() => undefined);
  (globalThis as { EdgeRuntime?: EdgeRuntimeLike }).EdgeRuntime?.waitUntil?.(guarded);
}

// The handler, with the plans it knows, this instance's plans and prayers, and the parts it is making. The tests make one that knows
// their three-day fixture.
export function makeHandler(catalog: readonly PlanInfo[] = PLAN_CATALOG): (req: Request) => Promise<Response> {
  const cache = makePlanCache();
  const prayers = makePrayerCache();
  const inFlight = new Map<string, Promise<number>>();

  // A plan reading's place, from the plan's file.
  async function planPlace(request: PlanRequest, context: Context): Promise<ReadingPlace> {
    const info = planInfo(request.planId, catalog);
    if (info === null) throw new AppError("NOT_FOUND", "no_plan");
    const { plan } = await loadPlan(info, cache, context);
    return locate(plan.days, request).place;
  }

  // One part of a reading of the Bible, in the translation served, from its chapter.
  async function readingSpeech(
    place: ReadingPlace,
    part: number,
    translation: BibleTranslation,
    context: Context,
  ): Promise<Speech> {
    const chapter = await timed(context, "bibleMs", () => readBlocks(translation, place.book, place.chapter));
    if (!chapter.ok) {
      if (chapter.kind === "NOT_FOUND") throw new AppError("NOT_FOUND", "no_chapter");
      throw new AppError("BIBLE_UNAVAILABLE", "bible_unavailable");
    }
    const parts = buildReadingScript(chapter.blocks, place);
    if (parts === null) throw new AppError("NOT_FOUND", "no_verses");
    if (part > parts.length) throw new AppError("NOT_FOUND", "no_part");
    const wholeChars = parts.reduce((sum, one) => sum + one.length, 0);
    return { text: parts[part - 1], folder: readingFolder(place), file: part, part, parts: parts.length, wholeChars };
  }

  // The verse of the day. The calendar's passages are short enough to be one part (the Scripture sweep checks it): never half of one.
  async function verseSpeech(place: ReadingPlace, translation: BibleTranslation, context: Context): Promise<Speech> {
    const speech = await readingSpeech(place, 1, translation, context);
    if (speech.parts !== 1) throw new AppError("INTERNAL", "verse_parts");
    return speech;
  }

  // The first words of a prayer, spoken behind the answer that shows them when nobody has heard them yet. Every other part is made while
  // the one before it plays; only the opening has nothing before it.
  async function makeOpening(prayer: GuidedPrayer, asked: Context): Promise<void> {
    const speech = prayerSpeech(prayer, 1);
    const setup = readTtsConfig(optionalEnv);
    if (speech === null || setup.state !== "ready") return;
    const context = newContext(asked.requestId, asked.userHash);
    let failure: AppError | null = null;
    try {
      await haveSpoken(createAdmin(), context, inFlight, speech, setup.config);
    } catch (error) {
      failure = error instanceof AppError ? error : new AppError("INTERNAL", "opening");
    }
    if (context.outcome !== "found") logSpeech(context, failure?.status ?? 200, failure, "opening");
  }

  // A guided prayer: its words, or one part of its sound, after its own switch, the calendar and its file, in this order.
  async function answerPrayer(request: PrayerWordsRequest | PrayerPartRequest, context: Context): Promise<Response> {
    if (optionalEnv("GUIDED_PRAYER_ENABLED") !== "true") throw new AppError("AUDIO_OFF", "prayer_off");
    const place = onCalendar(request.prayer);
    const { prayer, version } = await readGuidedPrayer(
      place,
      "part" in request ? request.version : null,
      prayers,
      context,
    );
    if (!("part" in request)) {
      context.outcome = "words";
      runInBackground(makeOpening(prayer, context));
      const words: GuidedPrayerResponse = { version, moments: prayerMoments(prayer) };
      return jsonResponse(200, words, corsHeaders);
    }
    if (request.version !== version) throw new AppError("NOT_FOUND", "prayer_changed");
    const translation = servedTranslation(request.translation);
    const speech = request.part === VERSE_PART
      ? { ...await verseSpeech(readingPlace(place), translation, context), part: VERSE_PART, parts: PRAYER_PARTS }
      : prayerSpeech(prayer, request.part);
    if (speech === null) throw new AppError("NOT_FOUND", "no_part");
    const body = await voicePart(createAdmin(), context, inFlight, speech, readVoice(context), translation);
    return jsonResponse(200, body, corsHeaders);
  }

  async function run(req: Request, context: Context): Promise<Response> {
    if (req.method !== "POST") throw new AppError("METHOD_NOT_ALLOWED");
    const user = await timed(context, "authMs", () => verifyClerkRequest(req, readAuthConfig()));
    context.userHash = await shortHash(user.userId);
    if (optionalEnv("BIBLE_AUDIO_ENABLED") !== "true") throw new AppError("AUDIO_OFF", "audio_off");
    const request = await readRequest(req);
    if ("prayer" in request) return await answerPrayer(request, context);
    const translation = servedTranslation(request.translation);
    const speech = "place" in request
      ? await verseSpeech(request.place, translation, context)
      : "chapter" in request
      ? await readingSpeech(request.chapter, request.part, translation, context)
      : await readingSpeech(await planPlace(request, context), request.part, translation, context);
    const body = await voicePart(createAdmin(), context, inFlight, speech, readVoice(context), translation);
    return jsonResponse(200, body, corsHeaders);
  }

  return async function handle(req: Request): Promise<Response> {
    const context = newContext(crypto.randomUUID(), null);
    let status = 200;
    let failure: AppError | null = null;
    try {
      if (req.method === "OPTIONS") {
        status = 204;
        return preflightResponse();
      }
      const response = await run(req, context);
      status = response.status;
      return response;
    } catch (error) {
      failure = error instanceof AppError
        ? error
        : new AppError("INTERNAL", `unhandled:${error instanceof Error ? error.name : "unknown"}`);
      status = failure.status;
      return errorResponse(failure, context.requestId, corsHeaders);
    } finally {
      // The allow-listed line (_shared/log.ts): who asked (hashed), how it went and how long each step took, whether the part
      // was found or made, and the speech words and numbers. Never the plan, the book, the chapter, the range, a prayer, a path, a
      // link or a word.
      logSpeech(context, status, failure, failure?.reason ?? context.outcome);
    }
  };
}

export const handle = makeHandler();
