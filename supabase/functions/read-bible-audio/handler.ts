import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdmin } from "../_shared/admin.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { buildReadingScript, type ReadingPlace } from "../_shared/bible/audioScript.ts";
import { bookById } from "../_shared/bible/books.ts";
import { readBlocks } from "../_shared/bible/store.ts";
import { isBibleTranslation, servedTranslation } from "../_shared/bible/translations.ts";
import { isVerseOfDay } from "../_shared/bible/verseOfDay.ts";
import { corsHeaders, preflightResponse } from "../_shared/cors.ts";
import { optionalEnv } from "../_shared/env.ts";
import { AppError, errorResponse, jsonResponse } from "../_shared/errors.ts";
import { blankLogLine, shortHash, type SpeechStatus, writeLog } from "../_shared/log.ts";
import { PLAN_CATALOG, type PlanInfo, planInfo } from "../_shared/plans/catalog.ts";
import { loadPlan, makePlanCache } from "../_shared/plans/load.ts";
import { readTtsConfig, type TtsConfig } from "../_shared/tts/config.ts";
import { synthesize } from "../_shared/tts/synthesize.ts";
import { wavDurationMs } from "../_shared/tts/wavDuration.ts";
import type { BibleTranslation, PlanDay, PlanReading, ReadBibleAudioResponse } from "../process-entry/contracts.ts";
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

export const AUDIO_BUCKET = "bible-audio";
// How long a part's link lasts: the phone downloads the part at once, as it does the devotional.
export const LINK_SECONDS = 300;
// Google's time for one part: the longest part is about two minutes of speech, which took the devotional's voice up to about
// 20 seconds; within this a busy answer is tried once more (ttsTiming).
export const SPEECH_DEADLINE_MS = 45_000;
// The largest body this function reads: a plan id, three numbers and a translation's code (or a passage's place and the code).
const MAX_BODY_BYTES = 1_024;
const MAX_PLAN_ID_LENGTH = 64;
const PLAN_KEYS = new Set(["planId", "day", "position", "part", "translation"]);
const VERSE_KEYS = new Set(["verseOfDay", "translation"]);
const PLACE_KEYS = new Set(["book", "chapter", "first", "last"]);
// A part's WAV, as Cloud Text-to-Speech writes it (LINEAR16, 24 kHz, mono, 16-bit): a header of about 44 bytes, then 48 bytes a
// millisecond. A part made in this request is measured from its bytes (wavDurationMs); one already in the bucket from the size
// Storage's listing gives, which agrees within a millisecond (handler_test.ts proves it on the fixture WAV).
const WAV_HEADER_BYTES = 44;
const WAV_BYTES_PER_MS = 48;

type PlanRequest = { planId: string; day: number; position: number; part: number; translation: BibleTranslation };
type VerseRequest = { place: ReadingPlace; part: 1; translation: BibleTranslation };
type Outcome = "found" | "made";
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

// The verse of the day's place: four values of the right shape, and one of the calendar's passages. Anything else is NOT_FOUND
// before a chapter is read or a word is spoken.
function readVersePlace(value: unknown): ReadingPlace {
  if (!isRecord(value)) throw new AppError("INVALID_REQUEST", "verse");
  requireKeys(value, PLACE_KEYS);
  const { book, chapter, first, last } = value;
  if (typeof book !== "string" || !isCount(chapter, 1) || !isCount(first, 1) || !isCount(last, first)) {
    throw new AppError("INVALID_REQUEST", "verse");
  }
  const place = { book, chapter, first, last };
  if (!isVerseOfDay(place)) throw new AppError("NOT_FOUND", "no_verse_of_day");
  return { book: place.book, chapter, verses: [first, last] };
}

// The request, one of two shapes and nothing else, with the translation's code when one is asked for (absent: the BSB, as every
// build before 1.6 asks; a code that is not one of the four is refused): a plan id and three whole numbers, or the verse of the
// day's place. A key of the other shape, a verse range of its own or any other key is refused: the server speaks only what a
// plan's day lists and what the calendar holds.
async function readRequest(req: Request): Promise<PlanRequest | VerseRequest> {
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
  const asksVerse = Object.hasOwn(body, "verseOfDay");
  requireKeys(body, asksVerse ? VERSE_KEYS : PLAN_KEYS);
  const { translation } = body;
  if (translation !== undefined && !isBibleTranslation(translation)) {
    throw new AppError("INVALID_REQUEST", "translation");
  }
  if (asksVerse) return { place: readVersePlace(body.verseOfDay), part: 1, translation: translation ?? "BSB" };
  const { planId, day, position, part } = body;
  if (typeof planId !== "string" || planId.length === 0 || planId.length > MAX_PLAN_ID_LENGTH) {
    throw new AppError("INVALID_REQUEST", "plan_id");
  }
  if (!isCount(day, 1)) throw new AppError("INVALID_REQUEST", "day");
  if (!isCount(position, 0)) throw new AppError("INVALID_REQUEST", "position");
  if (!isCount(part, 1)) throw new AppError("INVALID_REQUEST", "part");
  return { planId, day, position, part, translation: translation ?? "BSB" };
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

function partPath(place: ReadingPlace, part: number, key: string): string {
  const range = place.verses === null ? "whole" : `${place.verses[0]}-${place.verses[1]}`;
  return `google/${place.book}/${place.chapter}/${range}/${part}-${key}.wav`;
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

// One part read by the voice: signed when it is already in the bucket, else made once (two requests for the same new part on
// one instance share one reading; on two instances the second's upload finds the file there) and then signed.
async function voicePart(
  admin: SupabaseClient,
  context: Context,
  inFlight: Map<string, Promise<number>>,
  place: ReadingPlace,
  parts: readonly string[],
  part: number,
  config: TtsConfig,
  translation: BibleTranslation,
): Promise<ReadBibleAudioResponse> {
  const text = parts[part - 1];
  const path = partPath(place, part, await partKey(config, text));
  const found = await timed(context, "dbMs", () => findStored(admin, path));
  let durationMs: number;
  if (found !== null) {
    durationMs = Math.max(0, Math.round((found.size - WAV_HEADER_BYTES) / WAV_BYTES_PER_MS));
    context.outcome = "found";
  } else {
    const pending = inFlight.get(path);
    if (pending !== undefined) {
      durationMs = await pending;
      context.outcome = "found";
    } else {
      const making = makePart(admin, context, path, text, config).finally(() => inFlight.delete(path));
      inFlight.set(path, making);
      durationMs = await making;
      context.outcome = "made";
    }
  }
  const url = await timed(context, "dbMs", () => signStored(admin, path));
  const readingChars = parts.reduce((sum, one) => sum + one.length, 0);
  return {
    part,
    parts: parts.length,
    url,
    durationMs,
    readingMs: Math.round((durationMs * readingChars) / text.length),
    voice: "google",
    translation,
  };
}

// The handler, with the plans it knows, this instance's plan cache and the parts it is making. The tests make one that knows
// their three-day fixture.
export function makeHandler(catalog: readonly PlanInfo[] = PLAN_CATALOG): (req: Request) => Promise<Response> {
  const cache = makePlanCache();
  const inFlight = new Map<string, Promise<number>>();

  // A plan reading's place, from the plan's file.
  async function planPlace(request: PlanRequest, context: Context): Promise<ReadingPlace> {
    const info = planInfo(request.planId, catalog);
    if (info === null) throw new AppError("NOT_FOUND", "no_plan");
    const { plan } = await loadPlan(info, cache, context);
    return locate(plan.days, request).place;
  }

  async function run(req: Request, context: Context): Promise<Response> {
    if (req.method !== "POST") throw new AppError("METHOD_NOT_ALLOWED");
    const user = await timed(context, "authMs", () => verifyClerkRequest(req, readAuthConfig()));
    context.userHash = await shortHash(user.userId);
    if (optionalEnv("BIBLE_AUDIO_ENABLED") !== "true") throw new AppError("AUDIO_OFF", "audio_off");
    const request = await readRequest(req);
    const place = "place" in request ? request.place : await planPlace(request, context);

    const translation = servedTranslation(request.translation);
    const chapter = await timed(context, "bibleMs", () => readBlocks(translation, place.book, place.chapter));
    if (!chapter.ok) {
      if (chapter.kind === "NOT_FOUND") throw new AppError("NOT_FOUND", "no_chapter");
      throw new AppError("BIBLE_UNAVAILABLE", "bible_unavailable");
    }

    const admin = createAdmin();
    const parts = buildReadingScript(chapter.blocks, place);
    if (parts === null) throw new AppError("NOT_FOUND", "no_verses");
    if (request.part > parts.length) throw new AppError("NOT_FOUND", "no_part");
    // The calendar's passages are short enough to be one part (the Scripture sweep checks it): never half a verse of the day.
    if ("place" in request && parts.length !== 1) throw new AppError("INTERNAL", "verse_parts");
    const setup = readTtsConfig(optionalEnv);
    if (setup.state === "off") {
      context.tts = "off";
      throw new AppError("SPEECH_UNAVAILABLE", "speech_off");
    }
    if (setup.state === "bad") {
      context.tts = `bad_config:${setup.name}`;
      throw new AppError("SPEECH_UNAVAILABLE", `bad_config:${setup.name}`);
    }
    const body = await voicePart(admin, context, inFlight, place, parts, request.part, setup.config, translation);
    return jsonResponse(200, body, corsHeaders);
  }

  return async function handle(req: Request): Promise<Response> {
    const context: Context = {
      requestId: crypto.randomUUID(),
      startedAt: Date.now(),
      userHash: null,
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
      // was found or made, and the speech words and numbers. Never the plan, the book, the chapter, the range, a path, a link
      // or a word.
      writeLog(blankLogLine({
        requestId: context.requestId,
        status,
        code: failure?.code ?? null,
        reason: failure?.reason ?? context.outcome,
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
  };
}

export const handle = makeHandler();
