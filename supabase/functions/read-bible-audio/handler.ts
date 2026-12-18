import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdmin } from "../_shared/admin.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { buildReadingScript, type ReadingPlace } from "../_shared/bible/audioScript.ts";
import { bookById } from "../_shared/bible/books.ts";
import { bibleTiming, fetchChapterBlocks } from "../_shared/bible/helloao.ts";
import { corsHeaders, preflightResponse } from "../_shared/cors.ts";
import { optionalEnv } from "../_shared/env.ts";
import { AppError, errorResponse, jsonResponse } from "../_shared/errors.ts";
import { blankLogLine, shortHash, type SpeechStatus, writeLog } from "../_shared/log.ts";
import { PLAN_CATALOG, type PlanInfo, planInfo } from "../_shared/plans/catalog.ts";
import { loadPlan, makePlanCache } from "../_shared/plans/load.ts";
import { readTtsConfig, type TtsConfig } from "../_shared/tts/config.ts";
import { synthesize } from "../_shared/tts/synthesize.ts";
import { wavDurationMs } from "../_shared/tts/wavDuration.ts";
import type { PlanDay, PlanReading, ReadBibleAudioResponse } from "../process-entry/contracts.ts";
import { readJsonBody } from "../process-entry/validate.ts";

// read-bible-audio (prompt 46): one part of the speech of one reading of a plan's day, for "Listen" on the Bible tab. The
// reading is named by its place in the plan (the plan, the day, the position), never by a verse range, so only the plans' own
// readings are ever spoken. The server reads the reading from the plan's file (_shared/plans/load.ts) and its chapter from the
// Bible API, builds the script (_shared/bible/audioScript.ts: the reading's name, then its verses, in parts) and has the
// devotional's Google voice read the part the first time anyone asks for it. The part is kept in the private bible-audio
// bucket, shared by every account (Scripture is the same for everyone, and the file holds nothing about a person), and the
// phone gets a signed link to it. While BIBLE_AUDIO_RECORDED is on and every reading of the day is a whole chapter, the
// narrator's recording of the chapter (BIBLE_AUDIO_NARRATOR, one of the Bible service's) is copied from its link once and
// served instead, in one part; anything short of that falls back to the voice, so a day never changes voice halfway. No model
// is called, no table is touched, nothing is counted: listening is free on every plan. What a person listens to is theirs:
// the log never names the plan, the book, the chapter, the range, a path, a link or a word.

export const AUDIO_BUCKET = "bible-audio";
// How long a part's link lasts: the phone downloads the part at once, as it does the devotional.
export const LINK_SECONDS = 300;
// The longest recording (Psalm 119) is 21.9 MB; the bucket takes 25 MiB a file.
export const MAX_RECORDING_BYTES = 26_214_400;
// Google's time for one part: the longest part is about two minutes of speech, which took the devotional's voice up to about
// 20 seconds; within this a busy answer is tried once more (ttsTiming).
export const SPEECH_DEADLINE_MS = 45_000;
// The largest body this function reads: a plan id and three numbers.
const MAX_BODY_BYTES = 1_024;
const MAX_PLAN_ID_LENGTH = 64;
const REQUEST_KEYS = new Set(["planId", "day", "position", "part"]);
// A narrator's key, as the chapter answer names one ("david"): it ends up in a path, so nothing else is accepted.
const NARRATOR_KEY = /^[a-z0-9_-]{1,32}$/;
// Anything smaller is not a recording.
const MIN_RECORDING_BYTES = 1_024;
// A part's WAV, as Cloud Text-to-Speech writes it (LINEAR16, 24 kHz, mono, 16-bit): a header of about 44 bytes, then 48 bytes a
// millisecond. A part made in this request is measured from its bytes (wavDurationMs); one already in the bucket from the size
// Storage's listing gives, which agrees within a millisecond (handler_test.ts proves it on the fixture WAV).
const WAV_HEADER_BYTES = 44;
const WAV_BYTES_PER_MS = 48;

type AudioRequest = { planId: string; day: number; position: number; part: number };
type Outcome = "found" | "made" | "recorded_found" | "recorded_copied";
type Stored = { size: number };
type Located = { day: PlanDay; reading: PlanReading; place: ReadingPlace };

type Context = {
  requestId: string;
  startedAt: number;
  userHash: string | null;
  authMs: number;
  // The time spent on the bucket: the plan's file and the part's.
  dbMs: number;
  // The time spent on the Bible service: the chapter, and a recording copied.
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// The request: a plan id and three whole numbers, and nothing else. A verse range, or any other key, is refused: the server
// speaks only what a plan's day lists.
async function readRequest(req: Request): Promise<AudioRequest> {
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
  for (const key of Object.keys(body)) {
    if (!REQUEST_KEYS.has(key)) throw new AppError("INVALID_REQUEST", "body_keys");
  }
  const { planId, day, position, part } = body;
  if (typeof planId !== "string" || planId.length === 0 || planId.length > MAX_PLAN_ID_LENGTH) {
    throw new AppError("INVALID_REQUEST", "plan_id");
  }
  const count = (value: unknown, least: number): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= least;
  if (!count(day, 1)) throw new AppError("INVALID_REQUEST", "day");
  if (!count(position, 0)) throw new AppError("INVALID_REQUEST", "position");
  if (!count(part, 1)) throw new AppError("INVALID_REQUEST", "part");
  return { planId, day, position, part };
}

// The narrator whose recordings are served: only while the recorded narration is on and names one. Null means the voice.
function narratorOn(): string | null {
  if (optionalEnv("BIBLE_AUDIO_RECORDED") !== "true") return null;
  const narrator = optionalEnv("BIBLE_AUDIO_NARRATOR");
  return narrator !== undefined && NARRATOR_KEY.test(narrator) ? narrator : null;
}

// What was asked for, in the plan: the day, the reading and its place in the Bible, or NOT_FOUND.
function locate(days: readonly PlanDay[], request: AudioRequest): Located {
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
  request: AudioRequest,
  config: TtsConfig,
): Promise<ReadBibleAudioResponse> {
  const text = parts[request.part - 1];
  const path = partPath(place, request.part, await partKey(config, text));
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
  const readingChars = parts.reduce((sum, part) => sum + part.length, 0);
  return {
    part: request.part,
    parts: parts.length,
    url,
    durationMs,
    readingMs: Math.round((durationMs * readingChars) / text.length),
    voice: "google",
  };
}

// --- The recorded narration.

type Fetched = Uint8Array | "retry" | "invalid";

// One attempt at the recording's link, with the chapter request's timeout: a busy or failed answer is "retry", a refusal or a
// file past the bucket's limit "invalid".
async function fetchRecordingOnce(link: string): Promise<Fetched> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), bibleTiming.requestTimeoutMs);
  try {
    const response = await fetch(link, { signal: controller.signal });
    const discard = () => response.body?.cancel().catch(() => undefined);
    if (response.status === 408 || response.status === 429 || response.status >= 500) {
      await discard();
      return "retry";
    }
    if (!response.ok) {
      await discard();
      return "invalid";
    }
    const length = Number(response.headers.get("content-length"));
    if (Number.isFinite(length) && length > MAX_RECORDING_BYTES) {
      await discard();
      return "invalid";
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > MAX_RECORDING_BYTES || bytes.length < MIN_RECORDING_BYTES) return "invalid";
    return bytes;
  } catch {
    return "retry";
  } finally {
    clearTimeout(timer);
  }
}

// The recording's bytes, after at most one retry; null when they could not be had.
async function fetchRecording(link: string): Promise<Uint8Array | null> {
  let attempt = await fetchRecordingOnce(link);
  if (attempt === "retry") {
    await sleep(bibleTiming.retryDelayMs);
    attempt = await fetchRecordingOnce(link);
  }
  return attempt === "retry" || attempt === "invalid" ? null : attempt;
}

// The chapter's recording, as the one part of the reading: found in the bucket, or copied there once from the narrator's
// link. Null when it could not be had (the voice reads the chapter then). The phone reads its length from the file.
async function recordedPart(
  admin: SupabaseClient,
  context: Context,
  narrator: string,
  link: string,
  place: ReadingPlace,
  request: AudioRequest,
): Promise<ReadBibleAudioResponse | null> {
  if (request.part !== 1) throw new AppError("NOT_FOUND", "no_part");
  const path = `recorded/${narrator}/${place.book}/${place.chapter}.mp3`;
  const found = await timed(context, "dbMs", () => findStored(admin, path));
  if (found !== null) {
    context.outcome = "recorded_found";
  } else {
    const bytes = await timed(context, "bibleMs", () => fetchRecording(link));
    if (bytes === null) return null;
    try {
      await timed(context, "dbMs", () => store(admin, path, bytes, "audio/mpeg"));
    } catch (error) {
      if (error instanceof AppError) return null;
      throw error;
    }
    context.outcome = "recorded_copied";
  }
  const url = await timed(context, "dbMs", () => signStored(admin, path));
  return { part: 1, parts: 1, url, durationMs: null, readingMs: null, voice: "recorded" };
}

// The handler, with the plans it knows, this instance's plan cache and the parts it is making. The tests make one that knows
// their three-day fixture.
export function makeHandler(catalog: readonly PlanInfo[] = PLAN_CATALOG): (req: Request) => Promise<Response> {
  const cache = makePlanCache();
  const inFlight = new Map<string, Promise<number>>();

  async function run(req: Request, context: Context): Promise<Response> {
    if (req.method !== "POST") throw new AppError("METHOD_NOT_ALLOWED");
    const user = await timed(context, "authMs", () => verifyClerkRequest(req, readAuthConfig()));
    context.userHash = await shortHash(user.userId);
    if (optionalEnv("BIBLE_AUDIO_ENABLED") !== "true") throw new AppError("AUDIO_OFF", "audio_off");
    const request = await readRequest(req);

    const info = planInfo(request.planId, catalog);
    if (info === null) throw new AppError("NOT_FOUND", "no_plan");
    const { plan } = await loadPlan(info, cache, context);
    const { day, place } = locate(plan.days, request);

    const chapter = await timed(context, "bibleMs", () => fetchChapterBlocks(place.book, place.chapter));
    if (!chapter.ok) {
      if (chapter.kind === "NOT_FOUND") throw new AppError("NOT_FOUND", "no_chapter");
      throw new AppError("BIBLE_UNAVAILABLE", chapter.kind === "TRANSIENT" ? "bible_transient" : "bible_invalid");
    }

    const admin = createAdmin();
    // The recording, for a day of whole chapters with a link for the narrator; the voice for everything else.
    const narrator = narratorOn();
    if (narrator !== null && day.readings.every((reading) => reading.verses === null)) {
      const link = chapter.audioLinks[narrator];
      if (link !== undefined) {
        const recorded = await recordedPart(admin, context, narrator, link, place, request);
        if (recorded !== null) return jsonResponse(200, recorded, corsHeaders);
      }
    }

    const parts = buildReadingScript(chapter.blocks, place);
    if (parts === null) throw new AppError("NOT_FOUND", "no_verses");
    if (request.part > parts.length) throw new AppError("NOT_FOUND", "no_part");
    const setup = readTtsConfig(optionalEnv);
    if (setup.state === "off") {
      context.tts = "off";
      throw new AppError("SPEECH_UNAVAILABLE", "speech_off");
    }
    if (setup.state === "bad") {
      context.tts = `bad_config:${setup.name}`;
      throw new AppError("SPEECH_UNAVAILABLE", `bad_config:${setup.name}`);
    }
    const body = await voicePart(admin, context, inFlight, place, parts, request, setup.config);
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
      // was found or made (or the recording found or copied), and the speech words and numbers. Never the plan, the book, the
      // chapter, the range, a path, a link or a word.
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
