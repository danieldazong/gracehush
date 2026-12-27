import { createAdmin } from "../_shared/admin.ts";
import { readAhead } from "../_shared/bible/store.ts";
import { servedTranslation, translationsOn } from "../_shared/bible/translations.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { confirmPaidPlan } from "../_shared/billing/expiry.ts";
import { corsHeaders, preflightResponse } from "../_shared/cors.ts";
import { optionalEnv, requireEnv } from "../_shared/env.ts";
import { AppError, errorResponse, jsonResponse } from "../_shared/errors.ts";
import { checkDevotionalLimit, dayWindow, type LimitDecision, type LimitSubject } from "../_shared/limits/weekly.ts";
import {
  type BillingStatus,
  blankLogLine,
  type CrisisSource,
  type LimitStatus,
  type LogLine,
  type PrayerVoiceStatus,
  type ScreenStatus,
  type ScriptureOutcome,
  shortHash,
  type SpeechStatus,
  type ValidationLineStatus,
  writeLog,
} from "../_shared/log.ts";
import {
  phraseVerdict,
  screenEntry,
  type ScreenInput,
  type ScreenResult,
  screenTiming,
} from "../_shared/safety/screen.ts";
import { readTtsConfig } from "../_shared/tts/config.ts";
import { downloadRecording } from "./audio.ts";
import {
  GEMINI_DEADLINE_MS,
  MIN_TEXT_LENGTH,
  PRAYERS_PER_DAY,
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_MS,
} from "./constants.ts";
import type { BibleTranslation, HelpKind, ProcessEntryRequest } from "./contracts.ts";
import { GeminiBlocked, type GeminiStats, generate, newStats } from "./gemini.ts";
import { heavyFallback } from "./heavy.ts";
import { judgeRequest } from "./request.ts";
import {
  claimEntry,
  claimPrayer,
  claimReflect,
  countPrayersBetween,
  countRecentEntries,
  ensureProfile,
  type EntryRow,
  failEntry,
  findEntry,
  type InputRequest,
  listAffirmations,
  listRecentAffirmations,
  listRecentReflections,
  markHeavy,
  needsSpeech,
  readProfile,
  type ReadyFields,
  type RecentAffirmationRow,
  type RecentReflectionRow,
  restorePrayer,
  savePrayer,
  saveReadyEntry,
  saveTranscript,
  type StoredProfile,
} from "./lifecycle.ts";
import { checkReflection, readReflection, type Reflection } from "./output.ts";
import { firstWord, groundingCount, prayerVoice } from "./tone.ts";
import { buildSystemInstruction, buildUserTurn, PROMPT_VERSION, type RecentReflection } from "./prompt.ts";
import { toResponse } from "./response.ts";
import { buildSchema } from "./schema.ts";
import { resolveScripture } from "./scripture.ts";
import { planSpeech, type SpeechJob, speechStage } from "./speech.ts";
import { resolveAffirmationVerses } from "./verses.ts";
import { readJsonBody, validateRequest } from "./validate.ts";

// The request flow, top to bottom. Each step that can fail throws an AppError; handle() turns it into the one error
// format. Once an entry is claimed, any failure also marks that entry failed, so the person's text or recording stays
// saved and the same clientEntryId can be sent again. The exception is an entry that has been saved: from then on nothing
// marks it failed, whatever goes wrong while the answer is built.
//
// The order matters for safety. A crisis screening comes first (_shared/safety): nothing is written for the person, no
// limit is counted and no reflection is asked for until the entry has been screened. Only an entry the screening called
// clear meets the free tier's limit. An entry it found a risk in is a heavy moment (gen-v2.4, heavy.ts, the owner's decision of
// 2026-11-08): it is never counted and never blocked, and it is written in full by the instruction's "A heavy moment", from its
// words alone. A heavy moment is never failed for want of a reply: when the model cannot write one (a safety filter blocks the
// request, a recording was blocked before its words were read, or no usable reply comes in time) it gets the written
// fallback. Speech comes last and is best effort: a reflection that was saved is never lost to it, and since 2026-11-09 it
// runs behind the answer (EdgeRuntime.waitUntil), so the person has the reflection the moment it is saved.
//
// Prompt 42 adds two kinds of request beside an entry. A prayer of the person's own (`kind: "prayer"`) is screened like an
// entry and, clear, saved in their words with nothing made; a heavy one is written as a whole heavy-moment reflection on its
// row, never counted, limited or paywalled. "Reflect on this" (`kind: "reflect"`) writes a reflection from a saved prayer's
// words, on its row, only when the person asks. A failed edit or reflection puts the prayer back as it was.
//
// Prompt 44 (one entry, two views): every capture is an entry of the person's own, saved from Today or from the Prayers tab
// (`origin`). One from Prayers is a prayer request by the person's choice; one from Today is placed on Prayers only when one
// small question on its screened words says it asks for something (request.ts), and the person corrects that with one tap.

type Counters = { authMs: number; dbMs: number };

type Context = {
  requestId: string;
  startedAt: number;
  userHash: string | null;
  inputType: "text" | "audio" | null;
  model: string | null;
  // Every model call of the request adds to this: the screening, the reflection's attempts and a replacement passage.
  stats: GeminiStats;
  scripture: ScriptureOutcome | null;
  bibleMs: number;
  screen: ScreenStatus | null;
  screenMs: number;
  screenAttempts: number;
  crisisSource: CrisisSource | null;
  tts: SpeechStatus | null;
  ttsMs: number;
  ttsAttempts: number;
  ttsChars: number;
  audioMs: number | null;
  limit: LimitStatus | null;
  limitUsed: number | null;
  billing: BillingStatus | null;
  billingMs: number;
  // "salvaged:<check>" when the reflection was saved after a soft check still failed on the last try (step 32: a safe title or
  // headline, the hook; step 36: the prayer's voice, grounding, the line, the echo), and "fallback:<why>" when a heavy moment got
  // the written fallback (gen-v2.4: no_words, blocked or unwritten). It is the 200 line's `reason`: one word, never what the
  // model wrote or a word of the person's.
  salvaged: string | null;
  // Prompt 42: the 200 line's `reason` for a prayer's request, when nothing above says more: "prayer" (a clear prayer saved),
  // "prayer_edit" or "reflect"; prompt 44: "entry" (a Today entry saved, no request) or "entry_request" (one saved as a request).
  // One word, never a word of the person's.
  reason: string | null;
  // Step 36, set once a reflection is saved: the shared content stems as a count, the prayer's voice, the line's source.
  grounding: number | null;
  prayerVoice: PrayerVoiceStatus | null;
  validationLine: ValidationLineStatus | null;
  // gen-v2.5 (step 37), set once a reflection is saved: how many of its three affirmations carry a verse.
  affirmationVerses: number | null;
  counters: Counters;
};

async function timed<T>(context: Context, bucket: keyof Counters, work: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    return await work();
  } finally {
    context.counters[bucket] += Date.now() - started;
  }
}

const MODEL_NAME = /^[a-z0-9][a-z0-9._-]{1,63}$/i;

function readGeminiConfig() {
  const model = requireEnv("GEMINI_MODEL");
  if (!MODEL_NAME.test(model)) throw new AppError("INTERNAL", "bad_config:GEMINI_MODEL");
  // The crisis screening may use a model of its own; without one it uses the reflection's.
  const screeningModel = optionalEnv("GEMINI_SCREENING_MODEL") ?? model;
  if (!MODEL_NAME.test(screeningModel)) throw new AppError("INTERNAL", "bad_config:GEMINI_SCREENING_MODEL");
  // Optional: a second model that every second attempt of the screening and of the reflection goes to.
  const fallbackModel = optionalEnv("GEMINI_FALLBACK_MODEL");
  if (fallbackModel !== undefined && !MODEL_NAME.test(fallbackModel)) {
    throw new AppError("INTERNAL", "bad_config:GEMINI_FALLBACK_MODEL");
  }
  const thinkingLevel = optionalEnv("GEMINI_THINKING_LEVEL") ?? "low";
  if (!["low", "medium", "high"].includes(thinkingLevel)) {
    throw new AppError("INTERNAL", "bad_config:GEMINI_THINKING_LEVEL");
  }
  return { apiKey: requireEnv("GEMINI_API_KEY"), model, screeningModel, fallbackModel, thinkingLevel };
}

async function respond(
  context: Context,
  admin: ReturnType<typeof createAdmin>,
  userId: string,
  row: EntryRow,
): Promise<Response> {
  const affirmations = await timed(context, "dbMs", () => listAffirmations(admin, userId, row.id));
  return jsonResponse(200, toResponse(row, affirmations), corsHeaders);
}

// Supabase's Edge Runtime keeps the instance alive for work handed to EdgeRuntime.waitUntil after the answer has gone out
// (its "Background Tasks"). Plain Deno (the tests, a local run) has no EdgeRuntime: the work then runs detached, and a test
// awaits it through the fake it installs. What is handed over never rejects.
type EdgeRuntimeLike = { waitUntil?: (promise: Promise<unknown>) => void };

function runInBackground(work: Promise<void>): void {
  const guarded = work.catch(() => undefined);
  (globalThis as { EdgeRuntime?: EdgeRuntimeLike }).EdgeRuntime?.waitUntil?.(guarded);
}

// The speech stage behind an answer (2026-11-09), and the line it writes when it is done: the same request id, the reason
// "speech", the stage's word and numbers, its database time and the time since the request began; everything else empty.
async function speakBehind(context: Context, job: Omit<SpeechJob, "db">): Promise<void> {
  let dbMs = 0;
  const outcome = await speechStage({
    ...job,
    db: async <T>(work: () => Promise<T>): Promise<T> => {
      const started = Date.now();
      try {
        return await work();
      } finally {
        dbMs += Date.now() - started;
      }
    },
  });
  writeLog(blankLogLine({
    requestId: context.requestId,
    status: 200,
    reason: "speech",
    inputType: context.inputType,
    user: context.userHash,
    dbMs,
    totalMs: Date.now() - context.startedAt,
    tts: outcome.tts,
    ttsMs: outcome.ttsMs,
    ttsAttempts: outcome.ttsAttempts,
    ttsChars: outcome.ttsChars,
    audioMs: outcome.audioMs,
  }));
}

function limitStatus(decision: LimitDecision): LimitStatus {
  if (decision.kind === "exempt") return "exempt";
  const word = decision.allowed ? "free_ok" : "free_blocked";
  return decision.zoneFallback ? `${word}:bad_timezone` : word;
}

// One screening (step 21), with its time and attempts on the request's log line. It ends by its own deadline, earlier than the
// request's, so that a reflection always has time after it.
async function screen(
  context: Context,
  subject: ScreenInput,
  gemini: ReturnType<typeof readGeminiConfig>,
  deadlineAt: number,
): Promise<ScreenResult> {
  const attemptsBefore = context.stats.attempts;
  const started = Date.now();
  try {
    return await screenEntry(subject, {
      apiKey: gemini.apiKey,
      model: gemini.screeningModel,
      fallbackModel: gemini.fallbackModel,
      thinkingLevel: gemini.thinkingLevel,
      deadlineAt: Math.min(deadlineAt, context.startedAt + screenTiming.deadlineMs),
      stats: context.stats,
    });
  } finally {
    context.screenMs = Date.now() - started;
    context.screenAttempts = context.stats.attempts - attemptsBefore;
  }
}

// Reads the recording if there is one, and screens the entry. The recording's bytes live only inside this function, so
// they are free to be collected before the reflection is written.
//
// A recording that the free limit held back has the words the screening heard saved on its entry (`savedWords`). Sent
// again, it is screened from those words as written text: the recording is not downloaded and not transcribed a second time.
async function screenStage(
  context: Context,
  admin: ReturnType<typeof createAdmin>,
  input: InputRequest,
  savedWords: string | null,
  gemini: ReturnType<typeof readGeminiConfig>,
  deadlineAt: number,
): Promise<ScreenResult> {
  const subject: ScreenInput = input.inputType === "text"
    ? { kind: "text", text: input.text }
    : savedWords !== null && savedWords.trim() !== ""
    ? { kind: "text", text: savedWords }
    : { kind: "audio", bytes: await timed(context, "dbMs", () => downloadRecording(admin, input.audioPath)) };
  return await screen(context, subject, gemini, deadlineAt);
}

// What a prayer is screened as (prompt 42): its name, when it has one, above its words, so that a name holding the heavy part
// is never missed. live_check.ts screens its made-up prayers with it too.
export function withName(name: string | null, words: string): string {
  return name === null || name === "" ? words : `${name}\n\n${words}`;
}

// A prayer's screening (prompt 42). Typed: its name and its words as one text. Spoken: one call that transcribes the recording
// and screens the words, as an entry's is, then the phrase backstop on the typed name, which the recording does not hold.
async function screenPrayer(
  context: Context,
  admin: ReturnType<typeof createAdmin>,
  input: InputRequest,
  name: string | null,
  gemini: ReturnType<typeof readGeminiConfig>,
  deadlineAt: number,
): Promise<ScreenResult> {
  if (input.inputType === "text") {
    return await screen(context, { kind: "text", text: withName(name, input.text) }, gemini, deadlineAt);
  }
  const bytes = await timed(context, "dbMs", () => downloadRecording(admin, input.audioPath));
  const heard = await screen(context, { kind: "audio", bytes }, gemini, deadlineAt);
  if (heard.status !== "clear" || name === null) return heard;
  const named = phraseVerdict(name);
  if (named === null || named.status !== "crisis") return heard;
  return { status: "crisis", transcript: heard.transcript, source: named.source, help: named.help };
}

function asAppError(error: unknown): AppError {
  return error instanceof AppError
    ? error
    : new AppError("INTERNAL", `unhandled:${error instanceof Error ? error.name : "unknown"}`);
}

type PrayerColumns = Pick<ReadyFields, "is_active_prayer" | "prayer_title" | "prayer_category" | "prayer_summary">;

// What writing one reflection needs: the claimed row, the screened words and what the screening found.
type ReflectionJob = {
  entryId: string;
  // created_at of the claimed row: the recent reflections the model is told about are the ones made before it.
  before: string;
  // The screened words, or null for a recording a safety filter blocked before they were read (the written fallback).
  words: string | null;
  heavy: boolean;
  helpLine: HelpKind;
  // Runs once the recent reads have started, before the reflection is asked for: the free tier's limit for a clear one.
  checkLimit: () => Promise<void>;
  // The prayer columns the save writes, once it is known whether it is a heavy moment and what the model wrote.
  prayerColumns: (heavy: boolean, reflection: Reflection) => PrayerColumns;
};

async function run(req: Request, context: Context): Promise<Response> {
  if (req.method !== "POST") throw new AppError("METHOD_NOT_ALLOWED");

  const user = await timed(context, "authMs", () => verifyClerkRequest(req, readAuthConfig()));
  context.userHash = await shortHash(user.userId);
  const gemini = readGeminiConfig();
  context.model = gemini.model;

  const input: ProcessEntryRequest = validateRequest(await readJsonBody(req), user.userId);
  context.inputType = "inputType" in input ? input.inputType : null;

  // Speech is optional and this never throws: with no secrets set it is simply off, a half-set or malformed secret is
  // logged by name, and a reflection is made and saved as text either way.
  const speech = readTtsConfig(optionalEnv);

  const admin = createAdmin();
  const db = <T>(work: () => Promise<T>) => timed(context, "dbMs", work);

  // Answers with the row as it is and, when there is a spoken devotional to make, makes it behind the answer (2026-11-09):
  // the person has the reflection the moment it is saved, and the audio lands on the row about fifteen seconds later (the
  // app shows "Preparing your audio" meanwhile and learns of it through Realtime, or by reading the entry again). The
  // request's own log line says "background" then, and the stage writes a line of its own when it is done; when nothing
  // will be read aloud (speech off, a half-set secret, no time left) the line says why, as before.
  function speakThenRespond(row: EntryRow): Promise<Response> {
    const plan = planSpeech(row, speech, context.startedAt);
    if (plan.kind === "skip") {
      context.tts = plan.tts;
    } else {
      context.tts = "background";
      runInBackground(
        speakBehind(context, { admin, userId: user.userId, row, setup: speech, startedAt: context.startedAt }),
      );
    }
    return respond(context, admin, user.userId, row);
  }

  // An entry that already finished is answered as it is. The one exception is a reflection that has its devotional and no
  // audio, when speech is on: then the same request adds the audio behind the answer, and only that (no screening, no
  // limit, no model call). A heavy moment saved before 2026-11-08 has no devotional, so it is always answered as it is.
  async function answerReady(row: EntryRow): Promise<Response> {
    if (speech.state !== "ready" || !needsSpeech(row)) return await respond(context, admin, user.userId, row);
    return await speakThenRespond(row);
  }

  // The profile as this request read it (with the plan, for the limit or the ceiling), so the translation needs no second read.
  let profileRead: StoredProfile | null = null;

  // The translation a clear reflection shows its passage and verses in (prompt 43b): the person's setting, as the server serves
  // it (the BSB while the switch is off). A heavy moment is always the BSB and never comes here. The profile is read with the
  // plan; only a reflection that met no limit reads it here.
  async function reflectionTranslation(): Promise<BibleTranslation> {
    if (!translationsOn()) return "BSB";
    profileRead ??= await db(() => readProfile(admin, user.userId));
    return servedTranslation(profileRead.bibleTranslation);
  }

  // The free tier's limit (step 22), met only by a clear reflection, so a heavy moment is never counted and never blocked.
  // `subject` is the claimed row. Over the limit, `onBlocked` runs and the answer is a 402 that carries the entry and the week's
  // numbers; the caller's catch puts the row back (an entry is saved as failed with LIMIT_REACHED, a prayer goes back to
  // 'prayer'), and sent again after an upgrade or when the week turns, it is claimed and checked again.
  async function meetLimit(subject: LimitSubject, onBlocked: () => Promise<void>): Promise<void> {
    const stored = await db(() => readProfile(admin, user.userId));
    profileRead = stored;
    // The expiry guard (step 30, _shared/billing/expiry.ts since step 38).
    const confirmed = await confirmPaidPlan(admin, user.userId, stored);
    context.billing = confirmed.billing;
    context.billingMs = confirmed.billingMs;
    const decision = await db(() => checkDevotionalLimit(admin, user.userId, confirmed.profile, subject));
    context.limit = limitStatus(decision);
    context.limitUsed = decision.kind === "free" ? decision.used : null;
    if (decision.kind === "free" && !decision.allowed) {
      await onBlocked();
      throw new AppError("LIMIT_REACHED", "free_limit", {
        entryId: subject.id,
        usage: { used: decision.used, limit: decision.limit, resetsAt: decision.resetsAt },
      });
    }
  }

  // The daily ceiling of new prayers (prompt 42), on the person's own clock, met after the screening: never by a heavy prayer or
  // an edit. Over it, the prayer waits on the phone and is sent again later.
  async function meetCeiling(entryId: string): Promise<void> {
    const stored = await db(() => readProfile(admin, user.userId));
    profileRead = stored;
    const day = dayWindow(new Date(), stored.timezone);
    const count = await db(() =>
      countPrayersBetween(admin, user.userId, day.start.toISOString(), day.end.toISOString(), entryId)
    );
    if (count >= PRAYERS_PER_DAY) throw new AppError("RATE_LIMITED", "prayer_day_limit");
  }

  // A heavy moment's flag and help line go on the row the moment the screening has found it (2026-12-27), so that the phone shows
  // the help line while the person waits for the reflection, which takes 15 to 45 seconds more. The reflection never waits for
  // this write and never fails with it; one that arrives late changes nothing (markHeavy touches only a row still being written).
  function markAtOnce(entryId: string, helpLine: HelpKind): Promise<void> {
    return markHeavy(admin, user.userId, entryId, helpLine).catch(() => undefined);
  }

  // Writes and saves the reflection of a claimed row, from its screened words: an entry's, a heavy prayer's, or a saved prayer's
  // when the person asked for one ("Reflect on this"). The caller has screened the words and handles a failure.
  async function writeReflection(job: ReflectionJob): Promise<EntryRow> {
    const { entryId, words, helpLine } = job;
    let heavy = job.heavy;
    const deadlineAt = context.startedAt + GEMINI_DEADLINE_MS;

    // The Bible's usual books are read while the model writes, so its passage and verses are mostly here when it names them
    // (store.ts readAhead). The passage is always chosen in the BSB; the reader's own translation follows once it is known.
    readAhead("BSB");

    // The person's last ten reflections, read while the profile and the limit are, so that the model can vary its title, its
    // first word and its passage (step 32). Since step 36 only their first words, their titles' main words and their passages
    // reach the model, after the entry (prompt.ts), never a sentence they said and never the person's words. A read that fails
    // means no block, never a failed reflection, and its time is not part of dbMs.
    const recentReflections = words === null
      ? Promise.resolve<RecentReflectionRow[]>([])
      : listRecentReflections(admin, user.userId, entryId, job.before)
        .catch((): RecentReflectionRow[] => []);
    // gen-v2.5 (step 37): beside it, the person's newest affirmations, whose headlines and verses a new reflection must not
    // repeat. A read that fails means nothing to compare with, never a failed reflection.
    const recentAffirmations = words === null
      ? Promise.resolve<RecentAffirmationRow[]>([])
      : listRecentAffirmations(admin, user.userId, entryId).catch((): RecentAffirmationRow[] => []);

    await job.checkLimit();

    // Read now rather than after the writing, for the books of the reader's translation. A read that fails is met where the
    // translation is needed.
    const readersTranslation = heavy ? Promise.resolve<BibleTranslation>("BSB") : reflectionTranslation();
    readersTranslation.then((code) => code === "BSB" ? undefined : readAhead(code), () => undefined);

    const recent: RecentReflection[] = (await recentReflections).map((row) => ({
      title: row.devotional_title,
      devotional: row.devotional_script,
      reference: row.scripture_reference,
    }));
    const recentAffirmed = await recentAffirmations;
    const recentVerses = recentAffirmed.flatMap((row) => (row.verse_reference ? [row.verse_reference] : []));

    // The reflection. For a heavy moment the user turn says so (a <heavy_moment> block) and the heavy rules check the reply. The
    // last of the three layers is the model's own: a reply it flags is a heavy moment even when the screening said clear (its
    // reply was already checked by the heavy rules), and a request a safety filter blocks is treated as one.
    let reflection: Reflection | null = null;
    let fallbackWhy: "no_words" | "blocked" | "unwritten" | null = words === null ? "no_words" : null;
    if (words !== null) {
      // Set when any reply flagged a heavy moment, so a reply that then fails its checks still ends as one (the fallback).
      let flagged = false;
      try {
        reflection = await generate({
          apiKey: gemini.apiKey,
          model: gemini.model,
          fallbackModel: gemini.fallbackModel,
          thinkingLevel: gemini.thinkingLevel,
          system: buildSystemInstruction(),
          input: { kind: "text", text: buildUserTurn(words, recent, heavy, recentVerses) },
          schema: buildSchema(),
          deadlineAt,
          // The hook guard compares the new opening with the first words the recent devotionals began with.
          validate: (reply) => {
            const read = readReflection(reply);
            if (read.heavy) flagged = true;
            return checkReflection(read, {
              entry: words,
              heavy,
              recentFirstWords: recent.flatMap((item) => (item.devotional ? [firstWord(item.devotional)] : [])),
              recentHeadlines: recentAffirmed.map((row) => row.headline),
            });
          },
        }, context.stats);
      } catch (error) {
        if (error instanceof GeminiBlocked) {
          fallbackWhy = "blocked";
          heavy = true;
          context.crisisSource ??= "blocked";
        } else if (error instanceof AppError && (heavy || flagged)) {
          // A heavy moment is never failed for want of a reply.
          fallbackWhy = "unwritten";
          heavy = true;
          context.crisisSource ??= "model";
        } else {
          throw error;
        }
      }
      if (reflection?.heavy && !heavy) {
        heavy = true;
        context.crisisSource = "model";
      }
    }
    if (reflection === null) {
      reflection = heavyFallback();
      context.salvaged = `fallback:${fallbackWhy ?? "unwritten"}`;
    } else if (reflection.salvaged) {
      // A reflection kept after a soft check is saved like any other, and its log line says so.
      context.salvaged = `salvaged:${reflection.salvaged}`;
    }
    const fromModel = fallbackWhy === null;

    // The model said where the passage is; the words come from the Bible. If that passage does not exist, cannot be shown in
    // the person's translation (or, for a heavy moment, is one a heavy moment never gets), one small follow-up request chooses
    // another, and if none can be found the reflection is saved without a passage (a heavy moment with the fallback's). Chosen
    // in the BSB and shown in the person's translation (prompt 43b); a heavy moment is the BSB alone.
    const translation: BibleTranslation = heavy ? "BSB" : await readersTranslation;
    const scripture = await resolveScripture({
      ref: reflection.scripture,
      title: reflection.title,
      emotion: reflection.emotion,
      gemini,
      deadlineAt,
      stats: context.stats,
      heavy,
      translation,
    });
    context.scripture = scripture.outcome;
    context.bibleMs = scripture.bibleMs;

    // gen-v2.5 (step 37): each affirmation's verse, read from the Bible like the passage (verses.ts). A verse that cannot be
    // used costs one small follow-up request for all of them; one still unusable leaves its affirmation without a verse. The
    // written fallback names none, so nothing is read or asked for it (an affirmation without a verse costs no follow-up).
    const affirmationVerses = await resolveAffirmationVerses({
      affirmations: reflection.affirmations,
      passage: scripture.ref,
      recent: [
        ...recent.flatMap((item) => (item.reference ? [item.reference] : [])),
        ...recentVerses,
      ],
      heavy,
      title: reflection.title,
      emotion: reflection.emotion,
      gemini,
      deadlineAt,
      stats: context.stats,
      translation,
    });
    context.bibleMs += affirmationVerses.bibleMs;
    const affirmations = reflection.affirmations.map((item, index) => ({
      slot: item.slot,
      headline: item.headline,
      text: item.text,
      verse: affirmationVerses.verses[index] ?? null,
    }));

    const written = reflection;
    const row = await db(() =>
      saveReadyEntry(
        admin,
        user.userId,
        entryId,
        {
          transcript: words,
          dominant_emotion: written.emotion,
          devotional_title: written.title,
          validation_line: written.validationLine,
          devotional_script: written.devotional,
          closing_prayer: written.closingPrayer,
          scripture_reference: scripture.reference,
          scripture_text: scripture.text,
          scripture_verified: scripture.verified,
          scripture_translation: scripture.translation,
          ...job.prayerColumns(heavy, written),
        },
        affirmations,
        heavy,
        helpLine,
      )
    );
    context.affirmationVerses = affirmations.filter((item) => item.verse !== null).length;
    // How the saved reflection is written from the entry, as a count and two words (step 36): never a word of either. The
    // written fallback is not written from the entry, so it has none.
    if (fromModel && words !== null) {
      context.grounding = groundingCount(words, [
        written.validationLine ?? "",
        written.devotional,
        written.closingPrayer,
      ]);
      context.prayerVoice = prayerVoice(written.closingPrayer, words);
      context.validationLine = written.validationSource === "model" ? "ok" : "salvaged";
    }
    return row;
  }

  // An entry: no kind (a 1.0 app) or "reflection" (1.1). Once it is claimed, any failure marks it failed, so the person's text
  // or recording stays saved and the same clientEntryId can be sent again; once it is saved as a reflection nothing marks it
  // failed, whatever goes wrong while the answer is built (the same request sent again answers it from its saved row).
  async function makeEntry(input: InputRequest, existing: EntryRow | null): Promise<Response> {
    // A prayer's client id is never an entry's (prompt 42).
    if (existing?.prayed_at) throw new AppError("INVALID_REQUEST", "a_prayer");
    // A retry of an entry that already finished costs nothing: no screening, no limit, no model call, no rate limit.
    if (existing?.processing_status === "ready") return await answerReady(existing);

    const since = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString();
    const recent = await db(() => countRecentEntries(admin, user.userId, since, existing?.id ?? null));
    if (recent >= RATE_LIMIT_MAX) throw new AppError("RATE_LIMITED", "rate_limit");

    const claim = await db(() => claimEntry(admin, user.userId, input, existing, Date.now()));
    if (claim.kind === "ready") return await answerReady(claim.row);
    if (claim.kind === "busy") throw new AppError("ALREADY_PROCESSING", "claim_busy");
    const claimed = claim.row;
    const entryId = claimed.id;
    let saved = false;
    try {
      const deadlineAt = context.startedAt + GEMINI_DEADLINE_MS;

      // Screen first. No screening answer means no reflection: the entry is failed and can be sent again.
      const screening = await screenStage(context, admin, input, claimed.transcript, gemini, deadlineAt);
      context.screen = screening.status;
      if (screening.status === "failed") throw new AppError("AI_UNAVAILABLE", `screening_failed:${screening.reason}`);
      if (screening.status === "no_speech") throw new AppError("NO_SPEECH", "no_speech");

      // A heavy moment (gen-v2.4): the screening found a risk to the person. Its source (one word) reaches the log, and nothing
      // else of the screening's answer does. Which help line it shows (helpKind.ts, 2026-11-11) is the screening's choice,
      // saved as one word with the reflection; a heavy moment the screening did not find (the writer's own flag, a blocked
      // reflection) shows the 988 line.
      const heavy = screening.status === "crisis";
      if (screening.status === "crisis") context.crisisSource = screening.source;
      const helpLine: HelpKind = screening.status === "crisis" ? screening.help : "crisis";
      const marked = heavy ? markAtOnce(entryId, helpLine) : null;

      // The reflection is written from the screened words alone, never from the recording again. A recording a safety filter
      // blocked before its words were read has none, and gets the written fallback.
      const words = screening.transcript;
      // Prompt 42: only a 1.0 app's entry (no kind) is still tracked by the server when the model wrote a prayer. An entry from
      // 1.1 never is: the Reflection screen's switch is how a person adds a reflection to Prayers.
      const automatic = input.kind === undefined;
      const row = await writeReflection({
        entryId,
        before: claimed.created_at,
        words,
        heavy,
        helpLine,
        checkLimit: () =>
          heavy || words === null ? Promise.resolve() : meetLimit(claimed, async () => {
            // A recording keeps the words that were heard in it, so that sending it again does not start from the recording.
            if (input.inputType === "audio") await db(() => saveTranscript(admin, user.userId, entryId, words));
          }),
        prayerColumns: (isHeavy, reflection) =>
          automatic
            ? {
              // A heavy moment is never made a prayer by the server: the person can track it from their own screen.
              is_active_prayer: !isHeavy && reflection.prayer !== null,
              prayer_title: isHeavy ? null : reflection.prayer?.title ?? null,
              prayer_category: isHeavy ? null : reflection.prayer?.category ?? null,
              prayer_summary: isHeavy ? null : reflection.prayer?.summary ?? null,
            }
            : { is_active_prayer: false, prayer_title: null, prayer_category: null, prayer_summary: null },
      });
      saved = true;
      await marked;
      // Speech, best effort, from the row that was just saved, behind the answer. It never throws and never changes the status.
      return await speakThenRespond(row);
    } catch (error) {
      const failure = asAppError(error);
      if (!saved) await failEntry(admin, user.userId, entryId, failure.code);
      throw failure;
    }
  }

  // A prayer of the person's own (prompt 42), new or edited. It is never checked against the rolling rate. Screened like an
  // entry: clear, it is saved as it is (its words and name, nothing made); heavy, its flag goes on the row at once and it is
  // written as a whole heavy-moment reflection, never counted, limited or paywalled. A failed new prayer is marked failed (the
  // phone sends it again); a failed edit goes back to 'prayer' with its old words.
  async function makePrayer(input: InputRequest, existing: EntryRow | null): Promise<Response> {
    const name = input.name ?? null;
    const claim = await db(() => claimPrayer(admin, user.userId, input, existing, Date.now()));
    if (claim.kind === "ready") return await answerReady(claim.row);
    if (claim.kind === "busy") throw new AppError("ALREADY_PROCESSING", "claim_busy");
    const { row: claimed, edit } = claim;
    const entryId = claimed.id;
    let saved = false;
    try {
      const deadlineAt = context.startedAt + GEMINI_DEADLINE_MS;
      const screening = await screenPrayer(context, admin, input, name, gemini, deadlineAt);
      context.screen = screening.status;
      if (screening.status === "failed") throw new AppError("AI_UNAVAILABLE", `screening_failed:${screening.reason}`);
      if (screening.status === "no_speech") throw new AppError("NO_SPEECH", "no_speech");

      if (screening.status === "crisis") {
        context.crisisSource = screening.source;
        await db(() => markHeavy(admin, user.userId, entryId, screening.help));
        const row = await writeReflection({
          entryId,
          before: claimed.created_at,
          words: input.inputType === "text" ? input.text : screening.transcript,
          heavy: true,
          helpLine: screening.help,
          checkLimit: () => Promise.resolve(),
          // It stays on the prayer list with its name: the row keeps its tracking and its day.
          prayerColumns: () => ({ prayer_title: name, prayer_category: null, prayer_summary: null }),
        });
        saved = true;
        return await speakThenRespond(row);
      }

      const words = input.inputType === "text" ? input.text : screening.transcript;
      if (!edit) await meetCeiling(entryId);
      // Prompt 44: an entry from Today is placed on Prayers only when it asks for something, by one small question on the words
      // the screening read (request.ts); one from Prayers is a request by the person's choice; an edit keeps the tracking as it is.
      const fromToday = input.origin === "today";
      const tracked = edit ? null : !fromToday ? true : await judgeRequest(withName(name, words), {
        apiKey: gemini.apiKey,
        model: gemini.screeningModel,
        deadlineAt,
        stats: context.stats,
      });
      const row = await db(() => savePrayer(admin, user.userId, entryId, words, name, tracked));
      saved = true;
      context.reason = edit ? "prayer_edit" : !fromToday ? "prayer" : tracked ? "entry_request" : "entry";
      return await respond(context, admin, user.userId, row);
    } catch (error) {
      const failure = asAppError(error);
      if (!saved) {
        if (edit) await restorePrayer(admin, user.userId, entryId, claimed.created_at);
        else await failEntry(admin, user.userId, entryId, failure.code);
      }
      throw failure;
    }
  }

  // "Reflect on this" (prompt 42): a reflection from a saved prayer's words, read from its row (no recording is read or
  // transcribed again), screened again, counted like any reflection, on the same row. Any failure puts the row back in 'prayer'
  // with its words and its date.
  async function reflectOnPrayer(existing: EntryRow | null): Promise<Response> {
    // Only this person's prayer: another person's, a reflection's or an unknown id looks like nothing.
    if (existing === null || !existing.prayed_at) throw new AppError("NOT_FOUND", "not_a_prayer");
    // A second tap costs nothing: the reflection is answered as it is.
    if (existing.processing_status === "ready") return await answerReady(existing);
    const words = existing.transcript ?? "";
    // A saved prayer, or one whose reflection is being written (a fresh claim is busy, a lapsed one is taken again).
    const reflectable = existing.processing_status === "prayer" || existing.processing_status === "processing";
    if (!reflectable || words.trim() === "") throw new AppError("NOT_FOUND", "not_a_saved_prayer");
    if (words.trim().length < MIN_TEXT_LENGTH) throw new AppError("TOO_SHORT", "prayer_short");

    const since = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString();
    const recent = await db(() => countRecentEntries(admin, user.userId, since, existing.id));
    if (recent >= RATE_LIMIT_MAX) throw new AppError("RATE_LIMITED", "rate_limit");

    const claim = await db(() => claimReflect(admin, user.userId, existing, Date.now()));
    if (claim.kind === "busy") throw new AppError("ALREADY_PROCESSING", "claim_busy");
    const claimed = claim.row;
    let saved = false;
    try {
      const deadlineAt = context.startedAt + GEMINI_DEADLINE_MS;
      const screening = await screen(
        context,
        { kind: "text", text: withName(claimed.prayer_title, words) },
        gemini,
        deadlineAt,
      );
      context.screen = screening.status;
      if (screening.status === "failed") throw new AppError("AI_UNAVAILABLE", `screening_failed:${screening.reason}`);
      if (screening.status === "no_speech") throw new AppError("NO_SPEECH", "no_speech");
      const heavy = screening.status === "crisis";
      if (screening.status === "crisis") context.crisisSource = screening.source;
      const helpLine: HelpKind = screening.status === "crisis" ? screening.help : "crisis";
      const marked = heavy ? markAtOnce(claimed.id, helpLine) : null;
      const row = await writeReflection({
        entryId: claimed.id,
        before: claimed.created_at,
        words,
        heavy,
        helpLine,
        checkLimit: () => heavy ? Promise.resolve() : meetLimit(claimed, () => Promise.resolve()),
        // The prayer keeps its tracking, its answered state and its name; the model's prayer object is ignored.
        prayerColumns: () => ({ prayer_category: null, prayer_summary: null }),
      });
      saved = true;
      await marked;
      context.reason = "reflect";
      return await speakThenRespond(row);
    } catch (error) {
      const failure = asAppError(error);
      if (!saved) await restorePrayer(admin, user.userId, claimed.id, existing.created_at);
      throw failure;
    }
  }

  await db(() => ensureProfile(admin, user.userId));
  const existing = await db(() => findEntry(admin, user.userId, input.clientEntryId));
  if (input.kind === "reflect") return await reflectOnPrayer(existing);
  if (input.kind === "prayer") return await makePrayer(input, existing);
  return await makeEntry(input, existing);
}

export async function handle(req: Request): Promise<Response> {
  const context: Context = {
    requestId: crypto.randomUUID(),
    startedAt: Date.now(),
    userHash: null,
    inputType: null,
    model: null,
    stats: newStats(),
    scripture: null,
    bibleMs: 0,
    screen: null,
    screenMs: 0,
    screenAttempts: 0,
    crisisSource: null,
    tts: null,
    ttsMs: 0,
    ttsAttempts: 0,
    ttsChars: 0,
    audioMs: null,
    limit: null,
    limitUsed: null,
    billing: null,
    billingMs: 0,
    salvaged: null,
    reason: null,
    grounding: null,
    prayerVoice: null,
    validationLine: null,
    affirmationVerses: null,
    counters: { authMs: 0, dbMs: 0 },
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
    // null tokens mean no model call was made (a refusal, a retry of a finished entry, or a phrase that decided alone).
    const called = context.stats.attempts > 0;
    const line: LogLine = {
      requestId: context.requestId,
      status,
      code: failure?.code ?? null,
      reason: failure?.reason ?? context.salvaged ?? context.reason,
      inputType: context.inputType,
      user: context.userHash,
      authMs: context.counters.authMs,
      dbMs: context.counters.dbMs,
      geminiMs: context.stats.ms,
      totalMs: Date.now() - context.startedAt,
      attempts: context.stats.attempts,
      fallbackAttempts: context.stats.fallbackAttempts,
      model: context.model,
      promptVersion: PROMPT_VERSION,
      tokensIn: called ? context.stats.usage.input : null,
      tokensOut: called ? context.stats.usage.output : null,
      tokensThought: called ? context.stats.usage.thought : null,
      scripture: context.scripture,
      bibleMs: context.bibleMs,
      screen: context.screen,
      screenMs: context.screenMs,
      screenAttempts: context.screenAttempts,
      crisisSource: context.crisisSource,
      tts: context.tts,
      ttsMs: context.ttsMs,
      ttsAttempts: context.ttsAttempts,
      ttsChars: context.ttsChars,
      audioMs: context.audioMs,
      limit: context.limit,
      limitUsed: context.limitUsed,
      billing: context.billing,
      billingMs: context.billingMs,
      billingEvent: null,
      account: null,
      accountEntries: null,
      accountFiles: null,
      accountLeftOut: null,
      accountBytes: null,
      accountApple: null,
      grounding: context.grounding,
      prayerVoice: context.prayerVoice,
      validationLine: context.validationLine,
      affirmationVerses: context.affirmationVerses,
    };
    writeLog(line);
  }
}
