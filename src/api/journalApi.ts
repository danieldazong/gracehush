import { FunctionRegion, FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from "@supabase/supabase-js";

import {
  ADD_AFFIRMATION_TIMEOUT_MS,
  BIBLE_TRANSLATIONS,
  CONFIRM_SCRIPTURE_TIMEOUT_MS,
  DEFAULT_BIBLE_TRANSLATION,
  DELETE_ACCOUNT_TIMEOUT_MS,
  DELETE_ENTRY_TIMEOUT_MS,
  EXPORT_DATA_TIMEOUT_MS,
  FRIENDS_TIMEOUT_MS,
  GROUP_POST_TIMEOUT_MS,
  PROCESS_ENTRY_TIMEOUT_MS,
  READ_BIBLE_TIMEOUT_MS,
  READ_BIBLE_AUDIO_TIMEOUT_MS,
  READ_PLAN_TIMEOUT_MS,
  READING_GROUP_TIMEOUT_MS,
  REGISTER_PUSH_TIMEOUT_MS,
  SCHOLAR_SPEAK_TIMEOUT_MS,
  SCHOLAR_SPOKEN_TURN_TIMEOUT_MS,
  SCHOLAR_TURN_TIMEOUT_MS,
  SCHOLAR_VOICE_END_TIMEOUT_MS,
  SCHOLAR_VOICE_START_TIMEOUT_MS,
  SYNC_SUBSCRIPTION_TIMEOUT_MS,
} from "@/constants/app";
import { BIBLE_BOOKS } from "@/constants/bibleBooks";
import { getSupabase } from "@/services/supabaseClient";
import type {
  AddAffirmationRequest,
  AddAffirmationResponse,
  Affirmation,
  BibleTranslation,
  ConfirmScriptureRequest,
  ConfirmScriptureResponse,
  DeleteAccountRequest,
  DeleteAccountResponse,
  DeleteEntryRequest,
  DeleteEntryResponse,
  Devotional,
  ExportDataResponse,
  FoundGroup,
  FriendAnswerResponse,
  FriendAskResponse,
  FriendCodeResponse,
  FriendPictureResponse,
  FriendPrayer,
  FriendPreviewResponse,
  FriendsHomeResponse,
  FriendSetProfileResponse,
  FriendsOkResponse,
  FriendsRequest,
  FriendsStatusResponse,
  GroupJoinRequest,
  GroupJourney,
  GroupPostDoneResponse,
  GroupPostAnswerResponse,
  GroupPostRequest,
  GroupPostResponse,
  JournalEntry,
  OwnPrayerRequest,
  Prayer,
  ProcessEntryRequest,
  ProcessEntryResponse,
  GuidedPrayerRequest,
  GuidedPrayerResponse,
  ReadBibleAudioRequest,
  ReadBibleAudioResponse,
  ReadBibleRequest,
  ReadBibleResponse,
  ReadingGroupAnswerResponse,
  ReadingGroupAskResponse,
  ReadingGroupCodeResponse,
  ReadingGroupDoneResponse,
  ReadingGroupFindResponse,
  ReadingGroupJoinedResponse,
  ReadingGroupPictureResponse,
  ReadingGroupPreviewResponse,
  ReadingGroupOkResponse,
  ReadingGroupRequest,
  ReadingGroupRequestsResponse,
  ReadingGroupSharingResponse,
  ReadingGroupStatusResponse,
  ReadPlanRequest,
  ReadPlanResponse,
  ScholarBlock,
  ScholarConversation,
  ScholarMessage,
  ScholarSpeakRequest,
  ScholarSpeakResponse,
  ScholarTurnRequest,
  ScholarTurnResponse,
  ScholarUsage,
  ScholarVoiceEndRequest,
  ScholarVoiceEndResponse,
  ScholarVoiceLimits,
  ScholarVoiceStartRequest,
  ScholarVoiceStartResponse,
  RegisterPushRequest,
  RegisterPushResponse,
  Scripture,
  SyncSubscriptionResponse,
  WholeBibleRequest,
  WholeBibleResponse,
} from "@/types";
import { affirmationPosition } from "@/utils/affirmationOrder";
import { readAffirmationVerse } from "@/utils/affirmationVerse";
import { readBlocks } from "@/utils/bible";
import { readInviteCode } from "@/utils/groupCode";
import { readPrayer } from "@/utils/guidedPrayer";
import { plainAffirmation, plainEntry, plainMessage, plainScripture } from "@/utils/plainWords";
import { readPlanResponse } from "@/utils/planFile";
import { NO_SESSION_ERROR_NAME } from "@/utils/supabaseErrors";
import { normalizeTimestamp } from "@/utils/timestamp";

// The only code that calls the Edge Functions (step 25, delete-entry since step 29b, sync-subscription since step 30, export-data
// and delete-account since step 31, add-affirmation since 2026-11-09, Scholar's scholar-turn and scholar-speak since step 38,
// the live talk's scholar-voice-start and scholar-voice-end since step 39, the Bible tab's read-bible since prompt 43, the
// reading plans' read-plan since prompt 45, the readings' read-bible-audio since prompt 46, the reading groups'
// reading-group and group-post since prompt 47, the push token's register-push since prompt 48, and friends since prompt 55).
// supabase-js sends the Clerk session token as the bearer token by itself (the accessToken option of
// src/services/supabaseClient.ts), so nothing here builds an Authorization
// header or asks Clerk for a token. Every call answers with data or with a failure that carries the HTTP status and a
// code; it never throws.
//
// supabase.functions.invoke does not throw either: a non-2xx answer comes back as a FunctionsHttpError whose `context` is
// the Response, which is where the function's own error code (and, for a 402, the saved entry and the numbers) is read.
// Nothing here logs a body, a token, a text or an id: the dev panel's Supabase check reads getLastFunctionCall().

export type FunctionName =
  | "process-entry"
  | "confirm-scripture"
  | "delete-entry"
  | "sync-subscription"
  | "export-data"
  | "delete-account"
  | "add-affirmation"
  | "scholar-turn"
  | "scholar-speak"
  | "scholar-voice-start"
  | "scholar-voice-end"
  | "read-bible"
  | "read-plan"
  | "read-bible-audio"
  | "reading-group"
  | "group-post"
  | "register-push"
  | "friends";

export type FunctionResult<T> =
  | { ok: true; data: T }
  // `code` is the function's own error code, or one of NETWORK (no answer), UNAUTHORIZED, RATE_LIMITED, INTERNAL and UNKNOWN
  // worked out from the status. `body` is the parsed error body (null when there was none): a 402 carries the entry that
  // was saved and when the week resets.
  | { ok: false; status: number; code: string; body: unknown };

export type FunctionCall = {
  name: FunctionName;
  status: number;
  code: string | null;
  ms: number;
};

let lastCall: FunctionCall | null = null;

// For the developer panel: what the last call to a function came to. A name, a status, a code and a time, nothing else.
export function getLastFunctionCall(): FunctionCall | null {
  return lastCall;
}

function record<T>(name: FunctionName, started: number, result: FunctionResult<T>): FunctionResult<T> {
  lastCall = {
    name,
    status: result.ok ? 200 : result.status,
    code: result.ok ? null : result.code,
    ms: Date.now() - started,
  };
  return result;
}

// ---- shapes: small guards for what the functions promise (src/types/index.ts, kept equal to contracts.ts) -------------
const STATUSES: readonly string[] = ["pending", "uploading", "processing", "ready", "failed", "prayer"];
const SLOTS: readonly string[] = ["morning", "afternoon", "evening"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

// One of the four translations GraceHush keeps (prompt 43b).
function isTranslation(value: unknown): value is BibleTranslation {
  return BIBLE_TRANSLATIONS.some((code) => code === value);
}

function isScripture(value: unknown): value is Scripture {
  return (
    isRecord(value) &&
    isString(value.reference) &&
    isNullableString(value.text) &&
    isTranslation(value.translation) &&
    typeof value.verified === "boolean"
  );
}

function isDevotional(value: unknown): value is Devotional {
  return (
    isRecord(value) &&
    isString(value.title) &&
    isString(value.script) &&
    isNullableString(value.closingPrayer) &&
    isNullableString(value.audioPath) &&
    (value.durationMs === null || typeof value.durationMs === "number")
  );
}

function isPrayer(value: unknown): value is Prayer {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isNullableString(value.category) &&
    isString(value.summary) &&
    isNullableString(value.scriptureReference) &&
    isString(value.createdAt) &&
    typeof value.isAnswered === "boolean" &&
    isNullableString(value.answeredAt) &&
    isNullableString(value.answeredNote)
  );
}

function isEntry(value: unknown): value is JournalEntry {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isNullableString(value.clientEntryId) &&
    isString(value.createdAt) &&
    isString(value.updatedAt) &&
    // Prompt 42: a function from before it sends none (read as null below); prompt 44, the name, the same.
    (value.prayedAt === undefined || isNullableString(value.prayedAt)) &&
    (value.name === undefined || isNullableString(value.name)) &&
    (value.inputType === "text" || value.inputType === "audio") &&
    isNullableString(value.transcript) &&
    isNullableString(value.dominantEmotion) &&
    isString(value.status) &&
    STATUSES.includes(value.status) &&
    typeof value.isCrisis === "boolean" &&
    (value.scripture === null || isScripture(value.scripture)) &&
    (value.devotional === null || isDevotional(value.devotional)) &&
    (value.prayer === null || isPrayer(value.prayer)) &&
    isNullableString(value.failureCode) &&
    typeof value.isLocalOnly === "boolean"
  );
}

function isAffirmation(value: unknown): value is Affirmation {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.entryId) &&
    // 2026-11-09: an added affirmation has no slot; a function from before then sends no position (normalizeAffirmation fills it).
    (value.slot === null || (isString(value.slot) && SLOTS.includes(value.slot))) &&
    (value.position === undefined || typeof value.position === "number") &&
    isString(value.headline) &&
    isString(value.text) &&
    typeof value.isFavorite === "boolean"
  );
}

function isProcessEntryResponse(value: unknown): value is ProcessEntryResponse {
  return (
    isRecord(value) &&
    isEntry(value.entry) &&
    Array.isArray(value.affirmations) &&
    value.affirmations.every(isAffirmation)
  );
}

function isAddAffirmationResponse(value: unknown): value is AddAffirmationResponse {
  return isRecord(value) && Array.isArray(value.affirmations) && value.affirmations.every(isAffirmation);
}

// What the gateway hands on of an affirmation: its verse, or null (a function from before step 37 sends none), its position (a
// function from before 2026-11-09 sends none: its slot's place), and its words without long dashes (utils/plainWords.ts).
function normalizeAffirmation(item: Affirmation): Affirmation {
  return plainAffirmation({
    ...item,
    position: affirmationPosition(item.position, item.slot),
    verse: readAffirmationVerse(item.verse),
  });
}

function isConfirmScriptureResponse(value: unknown): value is ConfirmScriptureResponse {
  return isRecord(value) && "scripture" in value && (value.scripture === null || isScripture(value.scripture));
}

// read-bible (prompt 43): one chapter, its blocks the text the server read, and the passage of a reference when one was asked for.
// Prompt 43b: the translation served and the ones offered, each one of the four; a function from before 1.6 names neither (it
// serves the BSB alone), and readBible reads that as the BSB.
type ReadBibleAnswer = Omit<ReadBibleResponse, "translation" | "translations"> & {
  translation?: BibleTranslation;
  translations?: BibleTranslation[];
};
function isReadBibleResponse(value: unknown): value is ReadBibleAnswer {
  if (!isRecord(value)) return false;
  const { highlight, translation, translations } = value;
  return (
    isString(value.bookId) &&
    isString(value.bookName) &&
    typeof value.chapter === "number" &&
    typeof value.chapters === "number" &&
    readBlocks(value.blocks) !== null &&
    (highlight === null ||
      (isRecord(highlight) && typeof highlight.start === "number" && typeof highlight.end === "number")) &&
    (translation === undefined || isTranslation(translation)) &&
    (translations === undefined ||
      (Array.isArray(translations) && translations.length > 0 && translations.every(isTranslation)))
  );
}

// read-bible's third answer (prompt 53): a link to each of the 66 books of one translation, with the version of its words.
function isWholeBibleResponse(value: unknown): value is WholeBibleResponse {
  if (!isRecord(value)) return false;
  const { translation, translations, books } = value;
  return (
    isTranslation(translation) &&
    Array.isArray(translations) &&
    translations.length > 0 &&
    translations.every(isTranslation) &&
    Array.isArray(books) &&
    books.length === BIBLE_BOOKS.length &&
    BIBLE_BOOKS.every(({ id }) =>
      books.some(
        (book: unknown) =>
          isRecord(book) &&
          book.bookId === id &&
          isString(book.version) &&
          book.version !== "" &&
          isString(book.url) &&
          book.url.startsWith("https://"),
      ),
    )
  );
}

function isDeleteEntryResponse(value: unknown): value is DeleteEntryResponse {
  return isRecord(value) && value.deleted === true;
}

const TIERS: readonly string[] = ["free", "trial", "pro"];

function isSyncSubscriptionResponse(value: unknown): value is SyncSubscriptionResponse {
  return isRecord(value) && isString(value.tier) && TIERS.includes(value.tier) && isNullableString(value.expiresAt);
}

function isExportDataResponse(value: unknown): value is ExportDataResponse {
  return (
    isRecord(value) &&
    isString(value.url) &&
    isString(value.expiresAt) &&
    typeof value.partial === "boolean" &&
    typeof value.reused === "boolean" &&
    typeof value.sizeBytes === "number"
  );
}

function isDeleteAccountResponse(value: unknown): value is DeleteAccountResponse {
  return isRecord(value) && value.deleted === true;
}

// ---- Scholar (step 38) ----
const HELP_KINDS: readonly string[] = ["crisis", "abuse", "harm_others", "emergency"];
const MESSAGE_STATUSES: readonly string[] = ["pending", "ready", "failed"];
// 2026-11-18: Scholar is Pro's, and a Pro account spends credits ("credits"); the plan kinds carry no numbers. 2026-11-20: an
// account that is not Pro has one free conversation, whose answers carry its messages ("free").
const USAGE_KINDS: readonly string[] = ["credits", "free", "scholar_plan", "listen_plan", "talk_plan", "talk_month"];

function isScholarBlock(value: unknown): value is ScholarBlock {
  if (!isRecord(value)) return false;
  if (value.type === "text" || value.type === "prayer") return isString(value.text);
  return value.type === "passage" && isScripture(value.scripture);
}

function isScholarMessage(value: unknown): value is ScholarMessage {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.conversationId) &&
    (value.role === "user" || value.role === "scholar") &&
    isNullableString(value.replyTo) &&
    (value.inputType === null || value.inputType === "text" || value.inputType === "audio") &&
    isString(value.status) &&
    MESSAGE_STATUSES.includes(value.status) &&
    isNullableString(value.errorCode) &&
    Array.isArray(value.blocks) &&
    value.blocks.every(isScholarBlock) &&
    typeof value.isHeavy === "boolean" &&
    (value.helpLine === null || (isString(value.helpLine) && HELP_KINDS.includes(value.helpLine))) &&
    isString(value.createdAt)
  );
}

function isScholarConversation(value: unknown): value is ScholarConversation {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isNullableString(value.entryId) &&
    isNullableString(value.title) &&
    typeof value.isHeavy === "boolean" &&
    isString(value.lastMessageAt) &&
    isString(value.createdAt)
  );
}

function isScholarUsage(value: unknown): value is ScholarUsage {
  return (
    isRecord(value) &&
    isString(value.kind) &&
    USAGE_KINDS.includes(value.kind) &&
    typeof value.used === "number" &&
    typeof value.limit === "number" &&
    typeof value.remaining === "number" &&
    isNullableString(value.resetsAt)
  );
}

function isScholarTurnResponse(value: unknown): value is ScholarTurnResponse {
  return (
    isRecord(value) &&
    isScholarConversation(value.conversation) &&
    isScholarMessage(value.message) &&
    isScholarMessage(value.answer) &&
    (value.usage === null || isScholarUsage(value.usage))
  );
}

function isScholarSpeakResponse(value: unknown): value is ScholarSpeakResponse {
  return (
    isRecord(value) &&
    typeof value.part === "number" &&
    typeof value.parts === "number" &&
    isString(value.audioBase64) &&
    value.audioBase64 !== "" &&
    typeof value.durationMs === "number"
  );
}

// ---- The live talk (step 39) ----
function isNullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function isScholarVoiceLimits(value: unknown): value is ScholarVoiceLimits {
  return (
    isRecord(value) && isNullableNumber(value.talkSeconds) && isNullableNumber(value.monthSecondsLeft) && isString(value.resetsAt)
  );
}

function isScholarVoiceStartResponse(value: unknown): value is ScholarVoiceStartResponse {
  return (
    isRecord(value) &&
    isString(value.talkId) &&
    isString(value.conversationId) &&
    isString(value.conversationToken) &&
    value.conversationToken !== "" &&
    isString(value.session) &&
    value.session !== "" &&
    isString(value.voice) &&
    typeof value.heavy === "boolean" &&
    isScholarVoiceLimits(value.limits)
  );
}

function isScholarVoiceEndResponse(value: unknown): value is ScholarVoiceEndResponse {
  return isRecord(value) && isScholarVoiceLimits(value.limits);
}

// ---- failures ------------------------------------------------------------------------------------------------------
// For an answer that has none of our codes in it: the platform's own 4xx and 5xx (a function that is not deployed, a
// worker that ran out of memory, a request that took too long).
function codeFromStatus(status: number): string {
  if (status === 401 || status === 403) return "UNAUTHORIZED";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "INTERNAL";
  return "UNKNOWN";
}

async function readFailure(error: unknown): Promise<{ status: number; code: string; body: unknown }> {
  if (error instanceof FunctionsHttpError || error instanceof FunctionsRelayError) {
    const response = error.context as Response;
    const status = typeof response.status === "number" ? response.status : 0;
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // An answer with no JSON in it (the platform's own page): the status says what it was.
    }
    const named = isRecord(body) && isRecord(body.error) && isString(body.error.code) ? body.error.code : null;
    return { status, code: named ?? codeFromStatus(status), body };
  }
  if (error instanceof FunctionsFetchError) {
    // No answer at all: offline, a dropped connection, our own timeout, or the token callback of the Supabase client
    // that threw. Only the last one is about the session: the Clerk token could not be had because nobody is signed in.
    const cause: unknown = error.context;
    const noSession = cause instanceof Error && cause.name === NO_SESSION_ERROR_NAME;
    return { status: 0, code: noSession ? "UNAUTHORIZED" : "NETWORK", body: null };
  }
  return { status: 0, code: "UNKNOWN", body: null };
}

async function callFunction<T>(
  name: FunctionName,
  body:
    | ProcessEntryRequest
    | ConfirmScriptureRequest
    | DeleteEntryRequest
    | DeleteAccountRequest
    | AddAffirmationRequest
    | ScholarTurnRequest
    | ScholarSpeakRequest
    | ScholarVoiceStartRequest
    | ScholarVoiceEndRequest
    | ReadBibleRequest
    | WholeBibleRequest
    | ReadPlanRequest
    | ReadBibleAudioRequest
    | GuidedPrayerRequest
    | ReadingGroupRequest
    | GroupPostRequest
    | RegisterPushRequest
    | FriendsRequest
    | Record<string, never>,
  timeout: number,
  isValid: (value: unknown) => value is T,
  // Scholar's two functions run beside the database (us-east-1), so their many database calls do not cross an ocean.
  region?: FunctionRegion,
): Promise<FunctionResult<T>> {
  const started = Date.now();
  const supabase = getSupabase();
  // Signed out (or no Supabase address): nothing is sent.
  if (supabase === null) return record(name, started, { ok: false, status: 0, code: "UNAUTHORIZED", body: null });
  try {
    // `timeout` aborts the request itself, which comes back as a FunctionsFetchError: no answer, so NETWORK.
    const { data, error } = await supabase.functions.invoke<unknown>(
      name,
      region === undefined ? { body, timeout } : { body, timeout, region },
    );
    if (error !== null) return record(name, started, { ok: false, ...(await readFailure(error)) });
    if (isValid(data)) return record(name, started, { ok: true, data });
    // The function answered 200 with something that is not what it promises.
    return record(name, started, { ok: false, status: 200, code: "UNKNOWN", body: null });
  } catch {
    return record(name, started, { ok: false, status: 0, code: "UNKNOWN", body: null });
  }
}

// process-entry (steps 19 to 22). It takes up to about 145 seconds (the function stops itself at 150), so the call gives up
// at PROCESS_ENTRY_TIMEOUT_MS, and the sync engine's own ceiling is above that.
export async function processEntry(request: ProcessEntryRequest): Promise<FunctionResult<ProcessEntryResponse>> {
  const result = await callFunction("process-entry", request, PROCESS_ENTRY_TIMEOUT_MS, isProcessEntryResponse);
  if (!result.ok) return result;
  const { entry } = result.data;
  return {
    ok: true,
    data: {
      entry: plainEntry({
        ...entry,
        prayedAt: entry.prayedAt ?? null,
        name: entry.name ?? null,
      }),
      affirmations: result.data.affirmations.map(normalizeAffirmation),
    },
  };
}

// read-bible (prompt 43): one chapter, by book and chapter or by a reflection's stored reference, in the translation asked for
// (prompt 43b); the answer says which the server served (the BSB while its switch is off) and which it offers.
export async function readBible(request: ReadBibleRequest): Promise<FunctionResult<ReadBibleResponse>> {
  const result = await callFunction("read-bible", request, READ_BIBLE_TIMEOUT_MS, isReadBibleResponse);
  if (!result.ok) return result;
  const { translation, translations, ...chapter } = result.data;
  return {
    ok: true,
    data: {
      ...chapter,
      translation: translation ?? DEFAULT_BIBLE_TRANSLATION,
      translations: translations ?? [DEFAULT_BIBLE_TRANSLATION],
    },
  };
}

// read-bible for the whole Bible (prompt 53): a link to each of the 66 book files of a translation, good for an hour, with the version
// of its words, so the phone can keep them all (services/wholeBible.ts) and later replace the ones that changed.
export function readWholeBible(request: WholeBibleRequest): Promise<FunctionResult<WholeBibleResponse>> {
  return callFunction("read-bible", request, READ_BIBLE_TIMEOUT_MS, isWholeBibleResponse);
}

// An answer with the contract's shape, every day and reading checked (utils/planFile.ts).
function isReadPlanResponse(value: unknown): value is ReadPlanResponse {
  return readPlanResponse(value) !== null;
}

// read-plan (prompt 45): one reading plan's file, every day with its readings' places. The phone keeps it (db/readingDb.ts) and
// asks again only when the kept copy is a week old. It is handed on as the check reads it, its ranges with a short hyphen.
export async function readPlan(request: ReadPlanRequest): Promise<FunctionResult<ReadPlanResponse>> {
  const result = await callFunction("read-plan", request, READ_PLAN_TIMEOUT_MS, isReadPlanResponse);
  return result.ok ? { ok: true, data: readPlanResponse(result.data) ?? result.data } : result;
}

// An answer with the contract's shape: the part asked for, its count, an https link, the two lengths and the voice, which is
// always the devotional's (prompt 43b removed the narrators' recordings). The translation served is one of the four; a function
// from before 1.6 names none (it serves the BSB alone), and readBibleAudio reads that as the BSB.
type ReadBibleAudioAnswer = Omit<ReadBibleAudioResponse, "translation"> & { translation?: BibleTranslation };
function isReadBibleAudioResponse(value: unknown): value is ReadBibleAudioAnswer {
  if (!isRecord(value)) return false;
  const { part, parts, url, durationMs, readingMs, voice, translation } = value;
  const isCount = (candidate: unknown): candidate is number =>
    typeof candidate === "number" && Number.isInteger(candidate) && candidate >= 1;
  const isLength = (candidate: unknown): candidate is number =>
    typeof candidate === "number" && Number.isFinite(candidate) && candidate >= 0;
  return (
    isCount(part) &&
    isCount(parts) &&
    part <= parts &&
    typeof url === "string" &&
    url.startsWith("https://") &&
    isLength(durationMs) &&
    isLength(readingMs) &&
    voice === "google" &&
    (translation === undefined || isTranslation(translation))
  );
}

// read-bible-audio (prompt 46): one part of one reading of a plan's day read aloud, as a signed link the reading player
// downloads at once (services/readingPlayer.ts). The reading is named by its place in the plan, never by a range, and read in
// the translation asked for (prompt 43b); the answer says which the server served. Or the verse of the day (prompt 51,
// services/verseAudio.ts), named by its place: the server speaks only its calendar's own.
export async function readBibleAudio(request: ReadBibleAudioRequest): Promise<FunctionResult<ReadBibleAudioResponse>> {
  const result = await callFunction("read-bible-audio", request, READ_BIBLE_AUDIO_TIMEOUT_MS, isReadBibleAudioResponse);
  if (!result.ok) return result;
  return { ok: true, data: { ...result.data, translation: result.data.translation ?? DEFAULT_BIBLE_TRANSLATION } };
}

// The words of a passage's guided prayer with its silences (prompt 58, services/guidedPrayer.ts). Its sound is asked for part by part with
// readBibleAudio. Refused with NOT_FOUND (it has none), AUDIO_OFF (switched off) or INVALID_REQUEST (a function from before the prayers).
export function readGuidedPrayer(request: GuidedPrayerRequest): Promise<FunctionResult<GuidedPrayerResponse>> {
  const isPrayer = (value: unknown): value is GuidedPrayerResponse => readPrayer(value) !== null;
  return callFunction("read-bible-audio", request, READ_BIBLE_AUDIO_TIMEOUT_MS, isPrayer);
}

// ---- reading groups (prompt 47) ------------------------------------------------------------------------------------------


// A screened write's two private answers: a heavy moment (with the help line the screening chose) or a refusal.
function isScreenedRefusal(value: Record<string, unknown>): boolean {
  if (value.heavy === true) return typeof value.helpKind === "string" && HELP_KINDS.includes(value.helpKind);
  return value.refused === true;
}

function isGroupJourney(value: unknown): value is GroupJourney {
  if (!isRecord(value)) return false;
  const { id, planId, startsOn, createdAt, finishedAt, groupId, yearOne, dayOne } = value;
  return (
    isString(id) &&
    isString(planId) &&
    isString(startsOn) &&
    isString(createdAt) &&
    isNullableString(finishedAt) &&
    isNullableString(groupId) &&
    (yearOne === null || (typeof yearOne === "number" && Number.isInteger(yearOne))) &&
    isNullableString(dayOne)
  );
}

// Prompt 50 added `discoverable` to the status and four fields to a preview. A server from before it answers without them, so
// each may be missing: the status then reads the second switch as off, and a preview as an invitation-only group with no
// leader's name, no description and no request (normalized in readingGroup). A field that is there must have its shape.
const isGroupStatus = (value: unknown): value is ReadingGroupStatusResponse =>
  isRecord(value) &&
  typeof value.enabled === "boolean" &&
  (value.discoverable === undefined || typeof value.discoverable === "boolean");

const isGroupJoined = (value: unknown): value is ReadingGroupJoinedResponse =>
  isRecord(value) && (isScreenedRefusal(value) || (isString(value.groupId) && isGroupJourney(value.journey)));

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const GROUP_JOIN_RULES: readonly unknown[] = ["invite", "request", "anyone"];

const isGroupPreview = (value: unknown): value is ReadingGroupPreviewResponse =>
  isRecord(value) &&
  isString(value.name) &&
  isString(value.planId) &&
  isCount(value.members) &&
  isNullableString(value.groupId) &&
  (value.leaderName === undefined || isNullableString(value.leaderName)) &&
  (value.description === undefined || isNullableString(value.description)) &&
  (value.joinRule === undefined || GROUP_JOIN_RULES.includes(value.joinRule)) &&
  (value.request === undefined || value.request === null || value.request === "waiting" || value.request === "declined");

function normalizeGroupStatus(value: ReadingGroupStatusResponse): ReadingGroupStatusResponse {
  return { enabled: value.enabled, discoverable: value.discoverable === true };
}

function normalizeGroupPreview(value: ReadingGroupPreviewResponse): ReadingGroupPreviewResponse {
  return {
    name: value.name,
    planId: value.planId,
    members: value.members,
    groupId: value.groupId,
    leaderName: value.leaderName ?? null,
    description: value.description ?? null,
    joinRule: value.joinRule ?? "invite",
    request: value.request ?? null,
  };
}

// find (prompt 50): what a stranger may see of each group, and nothing else is read from the answer.
function isFoundGroup(value: unknown): value is FoundGroup {
  if (!isRecord(value)) return false;
  return (
    isString(value.groupId) &&
    isString(value.name) &&
    isString(value.planId) &&
    isCount(value.members) &&
    isString(value.leaderName) &&
    isNullableString(value.description) &&
    (value.joinRule === "request" || value.joinRule === "anyone") &&
    typeof value.member === "boolean"
  );
}

const isGroupsFound = (value: unknown): value is ReadingGroupFindResponse =>
  isRecord(value) && Array.isArray(value.groups) && value.groups.every(isFoundGroup) && typeof value.more === "boolean";

const isAskAnswer = (value: unknown): value is ReadingGroupAskResponse =>
  isRecord(value) && (value.ok === true || isString(value.groupId) || isScreenedRefusal(value));

function isJoinRequest(value: unknown): value is GroupJoinRequest {
  if (!isRecord(value)) return false;
  return (
    isString(value.requestId) &&
    isString(value.displayName) &&
    (value.pictureUrl === null || (isString(value.pictureUrl) && value.pictureUrl.startsWith("https://"))) &&
    isString(value.createdAt)
  );
}

const isJoinRequests = (value: unknown): value is ReadingGroupRequestsResponse =>
  isRecord(value) && Array.isArray(value.requests) && value.requests.every(isJoinRequest);

const isRequestAnswered = (value: unknown): value is ReadingGroupAnswerResponse =>
  isRecord(value) && (value.ok === true || value.lapsed === true);

const isGroupCode = (value: unknown): value is ReadingGroupCodeResponse =>
  isRecord(value) && isString(value.inviteCode) && readInviteCode(value.inviteCode) === value.inviteCode;

const isGroupPicture = (value: unknown): value is ReadingGroupPictureResponse =>
  isRecord(value) &&
  (value.pictureUrl === null || (isString(value.pictureUrl) && value.pictureUrl.startsWith("https://")));

const isGroupDone = (value: unknown): value is ReadingGroupDoneResponse =>
  isRecord(value) && (value.ok === true || isScreenedRefusal(value));

function isGroupPost(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { id, groupId, userId, day, parentId, body, createdAt } = value;
  return (
    isString(id) &&
    isString(groupId) &&
    isString(userId) &&
    typeof day === "number" &&
    Number.isInteger(day) &&
    isNullableString(parentId) &&
    isString(body) &&
    isString(createdAt)
  );
}

const isPostSent = (value: unknown): value is GroupPostResponse =>
  isRecord(value) && (isScreenedRefusal(value) || (isGroupPost(value.post) && (value.waiting === undefined || value.waiting === true)));

const isPostAnswered = (value: unknown): value is GroupPostAnswerResponse =>
  isRecord(value) && (value.state === "approved" || value.state === "declined");

const isPostDone = (value: unknown): value is GroupPostDoneResponse => isRecord(value) && value.ok === true;

// Prompt 48: a member's four switches in a group (sharing, set-sharing), and the plain { ok: true } of progress, encourage and
// register-push.
const isGroupSharing = (value: unknown): value is ReadingGroupSharingResponse =>
  isRecord(value) &&
  typeof value.shareFinishedDays === "boolean" &&
  typeof value.shareProgress === "boolean" &&
  typeof value.welcomeEncouragement === "boolean" &&
  typeof value.notificationsOn === "boolean";

const isOk = (value: unknown): value is { ok: true } => isRecord(value) && value.ok === true;

type GroupChange = Extract<
  ReadingGroupRequest,
  { action: "leave" | "remove" | "hand-over" | "rename" | "delete" | "set-name" | "set-listing" | "set-approval" }
>;

// reading-group (prompt 47): the switch's answer, creating and joining (a journey, or a heavy or refused name), a preview by code,
// a new code, the picture read again, and the changes that answer `{ ok: true }` (or, for a name, heavy or refused). Prompt 48:
// a member's switches read and written, the phone's two facts and an encouragement. Prompt 50: a preview and a join by a group's
// id, a group's listing (screened like a name), Find, a request to join, and the leader's requests and answers.
export function readingGroup(request: { action: "status" }): Promise<FunctionResult<ReadingGroupStatusResponse>>;
export function readingGroup(
  request: Extract<ReadingGroupRequest, { action: "create" | "join" }>,
): Promise<FunctionResult<ReadingGroupJoinedResponse>>;
export function readingGroup(
  request: Extract<ReadingGroupRequest, { action: "preview" }>,
): Promise<FunctionResult<ReadingGroupPreviewResponse>>;
export function readingGroup(request: { action: "new-code"; groupId: string }): Promise<FunctionResult<ReadingGroupCodeResponse>>;
export function readingGroup(request: { action: "refresh-picture" }): Promise<FunctionResult<ReadingGroupPictureResponse>>;
export function readingGroup(request: GroupChange): Promise<FunctionResult<ReadingGroupDoneResponse>>;
export function readingGroup(
  request: Extract<ReadingGroupRequest, { action: "sharing" | "set-sharing" }>,
): Promise<FunctionResult<ReadingGroupSharingResponse>>;
export function readingGroup(
  request: Extract<ReadingGroupRequest, { action: "progress" | "encourage" }>,
): Promise<FunctionResult<ReadingGroupOkResponse>>;
export function readingGroup(
  request: Extract<ReadingGroupRequest, { action: "find" }>,
): Promise<FunctionResult<ReadingGroupFindResponse>>;
export function readingGroup(
  request: Extract<ReadingGroupRequest, { action: "ask" }>,
): Promise<FunctionResult<ReadingGroupAskResponse>>;
export function readingGroup(
  request: Extract<ReadingGroupRequest, { action: "requests" }>,
): Promise<FunctionResult<ReadingGroupRequestsResponse>>;
export function readingGroup(
  request: Extract<ReadingGroupRequest, { action: "answer" }>,
): Promise<FunctionResult<ReadingGroupAnswerResponse>>;
export async function readingGroup(request: ReadingGroupRequest): Promise<FunctionResult<unknown>> {
  const isValid = (value: unknown): value is unknown => {
    switch (request.action) {
      case "status":
        return isGroupStatus(value);
      case "create":
      case "join":
        return isGroupJoined(value);
      case "preview":
        return isGroupPreview(value);
      case "new-code":
        return isGroupCode(value);
      case "refresh-picture":
        return isGroupPicture(value);
      case "sharing":
      case "set-sharing":
        return isGroupSharing(value);
      case "progress":
      case "encourage":
        return isOk(value);
      case "find":
        return isGroupsFound(value);
      case "ask":
        return isAskAnswer(value);
      case "requests":
        return isJoinRequests(value);
      case "answer":
        return isRequestAnswered(value);
      default:
        return isGroupDone(value);
    }
  };
  const result = await callFunction("reading-group", request, READING_GROUP_TIMEOUT_MS, isValid);
  if (!result.ok) return result;
  if (request.action === "status") return { ok: true, data: normalizeGroupStatus(result.data as ReadingGroupStatusResponse) };
  if (request.action === "preview") return { ok: true, data: normalizeGroupPreview(result.data as ReadingGroupPreviewResponse) };
  return result;
}

// group-post (prompt 47): a post or a reply (saved, or heavy or refused), and a delete, a report or a block. Prompt 50c: a post may
// be saved to wait for the group's leader (`waiting`), and the leader answers one that waits.
export function groupPost(
  request: Extract<GroupPostRequest, { action: "post" }>,
): Promise<FunctionResult<GroupPostResponse>>;
export function groupPost(
  request: Extract<GroupPostRequest, { action: "answer-post" }>,
): Promise<FunctionResult<GroupPostAnswerResponse>>;
export function groupPost(
  request: Extract<GroupPostRequest, { action: "delete" | "report" | "block" }>,
): Promise<FunctionResult<GroupPostDoneResponse>>;
export function groupPost(request: GroupPostRequest): Promise<FunctionResult<unknown>> {
  const isValid = (value: unknown): value is unknown => {
    if (request.action === "post") return isPostSent(value);
    return request.action === "answer-post" ? isPostAnswered(value) : isPostDone(value);
  };
  return callFunction("group-post", request, GROUP_POST_TIMEOUT_MS, isValid);
}

// register-push (prompt 48): the phone's push token saved for the account (kept only while it is in a reading group or, since prompt
// 55, in Friends) or removed.
// The token is never logged: the dev panel sees the name, the status and the code (getLastFunctionCall).
export function registerPush(request: RegisterPushRequest): Promise<FunctionResult<RegisterPushResponse>> {
  return callFunction("register-push", request, REGISTER_PUSH_TIMEOUT_MS, isOk);
}

// ---- friends (prompt 55) -------------------------------------------------------------------------------------------------

const isPicture = (value: unknown): value is string | null =>
  value === null || (isString(value) && value.startsWith("https://"));
const isCode = (value: unknown): value is string => isString(value) && readInviteCode(value) === value;

const isFriendsStatus = (value: unknown): value is FriendsStatusResponse =>
  isRecord(value) && typeof value.enabled === "boolean" && typeof value.joined === "boolean" && isCount(value.waiting);

const isPerson = (value: unknown): value is Record<string, unknown> =>
  isRecord(value) && isString(value.userId) && isString(value.displayName) && isPicture(value.pictureUrl);

const isMoment = (value: unknown): value is string | null => value === null || isString(value);
const isPrayerWords = (value: unknown): value is Record<string, unknown> =>
  isRecord(value) &&
  isString(value.requestId) &&
  isString(value.words) &&
  isString(value.sharedAt) &&
  isMoment(value.answeredAt) &&
  isMoment(value.answerLine);
const isFriendPrayer = (value: unknown): value is FriendPrayer =>
  isPrayerWords(value) && isString(value.userId) && isMoment(value.prayedOn);
const isOwnRequest = (value: unknown): value is OwnPrayerRequest =>
  isPrayerWords(value) &&
  typeof value.shown === "boolean" &&
  isCount(value.sharedWith) &&
  Array.isArray(value.prayed) &&
  value.prayed.every(isString);
const isPrayers = (value: unknown): value is FriendsHomeResponse["prayers"] =>
  isRecord(value) &&
  Array.isArray(value.asked) &&
  value.asked.every(isFriendPrayer) &&
  Array.isArray(value.mine) &&
  value.mine.every(isOwnRequest);

// Prompt 57: what friends share, a place or a plan, and the bell. A kind of line this app does not know is left out where it is shown.
const isSharedVerse = (value: unknown): boolean =>
  isRecord(value) && isString(value.book) && [value.chapter, value.first, value.last].every(isCount);
const isShare = (value: unknown): boolean =>
  isRecord(value) &&
  isString(value.shareId) &&
  isString(value.userId) &&
  (value.verse === null ? isString(value.planId) : isSharedVerse(value.verse) && value.planId === null) &&
  isString(value.sharedAt) &&
  typeof value.hearted === "boolean" &&
  (value.hearts === null || (Array.isArray(value.hearts) && value.hearts.every(isString))) &&
  typeof value.referenceOnly === "boolean";
const isInbox = (value: unknown): boolean =>
  isRecord(value) &&
  isMoment(value.seenAt) &&
  Array.isArray(value.items) &&
  value.items.every((item) => isRecord(item) && isString(item.kind) && isString(item.userId) && isString(item.at));

function isFriendsHome(value: unknown): value is FriendsHomeResponse {
  if (!isRecord(value)) return false;
  const { me, friends: people, requests, waiting, asked, prayers, shares, inbox } = value;
  return (
    isPrayers(prayers) &&
    Array.isArray(shares) &&
    shares.every(isShare) &&
    isInbox(inbox) &&
    (me === null ||
      (isRecord(me) &&
        isString(me.displayName) &&
        isPicture(me.pictureUrl) &&
        isCode(me.code) &&
        typeof me.notificationsOn === "boolean")) &&
    Array.isArray(people) &&
    people.every((person) => isPerson(person) && isString(person.since)) &&
    Array.isArray(requests) &&
    requests.every((person) => isPerson(person) && isString(person.askedAt)) &&
    isCount(waiting) &&
    Array.isArray(asked) &&
    asked.every(isString)
  );
}

const FRIEND_STATES: readonly unknown[] = ["self", "friends", "waiting", "none"];
const isFriendPreview = (value: unknown): value is FriendPreviewResponse =>
  isRecord(value) &&
  isString(value.displayName) &&
  isPicture(value.pictureUrl) &&
  FRIEND_STATES.includes(value.state) &&
  typeof value.invited === "boolean";

const nowFriends = (value: Record<string, unknown>): boolean => value.state === "friends" && typeof value.made === "boolean";
const isFriendAsked = (value: unknown): value is FriendAskResponse =>
  isRecord(value) && (value.state === "asked" || nowFriends(value));
const isFriendAnswered = (value: unknown): value is FriendAnswerResponse =>
  isRecord(value) && (value.state === "passed" || nowFriends(value));
const isFriendPicture = (value: unknown): value is FriendPictureResponse => isRecord(value) && isPicture(value.pictureUrl);
const isFriendCode = (value: unknown): value is FriendCodeResponse => isRecord(value) && isCode(value.code);

type FriendsAsking<A extends FriendsRequest["action"]> = Extract<FriendsRequest, { action: A }>;

// friends (prompt 55): whether Friends is open and the person's place in it, everything the Friends view shows, the person's name,
// picture, code and notifications, and what is asked, answered and ended between two people. A name can answer heavy or refused, as
// a name in groups does. The times come from the database and are kept as every other server time is. Prompt 56: what friends ask each
// other to pray for; a request and the line of its answer can answer heavy or refused too. Prompt 57: what they share, and the bell.
export function friends(request: FriendsAsking<"status">): Promise<FunctionResult<FriendsStatusResponse>>;
export function friends(request: FriendsAsking<"home">): Promise<FunctionResult<FriendsHomeResponse>>;
export function friends(request: FriendsAsking<"set-profile">): Promise<FunctionResult<FriendSetProfileResponse>>;
export function friends(request: FriendsAsking<"refresh-picture">): Promise<FunctionResult<FriendPictureResponse>>;
export function friends(request: FriendsAsking<"new-code" | "invite-link">): Promise<FunctionResult<FriendCodeResponse>>;
export function friends(request: FriendsAsking<"preview">): Promise<FunctionResult<FriendPreviewResponse>>;
export function friends(request: FriendsAsking<"ask">): Promise<FunctionResult<FriendAskResponse>>;
export function friends(request: FriendsAsking<"answer">): Promise<FunctionResult<FriendAnswerResponse>>;
export function friends(
  request: FriendsAsking<"share-request" | "answer-request">,
): Promise<FunctionResult<FriendSetProfileResponse>>;
export function friends(
  request: FriendsAsking<
    | "remove"
    | "block"
    | "report"
    | "set-notifications"
    | "leave"
    | "pray"
    | "remove-request"
    | "report-request"
    | "share"
    | "remove-share"
    | "heart"
    | "see-inbox"
  >,
): Promise<FunctionResult<FriendsOkResponse>>;
export async function friends(request: FriendsRequest): Promise<FunctionResult<unknown>> {
  const isValid = (value: unknown): value is unknown => {
    switch (request.action) {
      case "status":
        return isFriendsStatus(value);
      case "home":
        return isFriendsHome(value);
      case "set-profile":
      case "share-request":
      case "answer-request":
        return isGroupDone(value);
      case "refresh-picture":
        return isFriendPicture(value);
      case "new-code":
      case "invite-link":
        return isFriendCode(value);
      case "preview":
        return isFriendPreview(value);
      case "ask":
        return isFriendAsked(value);
      case "answer":
        return isFriendAnswered(value);
      default:
        return isOk(value);
    }
  };
  const result = await callFunction("friends", request, FRIENDS_TIMEOUT_MS, isValid);
  if (!result.ok || request.action !== "home") return result;
  const home = result.data as FriendsHomeResponse;
  return {
    ok: true,
    data: {
      ...home,
      friends: home.friends.map((friend) => ({ ...friend, since: normalizeTimestamp(friend.since) })),
      requests: home.requests.map((asker) => ({ ...asker, askedAt: normalizeTimestamp(asker.askedAt) })),
      prayers: { asked: home.prayers.asked.map(inOurTime), mine: home.prayers.mine.map(inOurTime) },
      shares: home.shares.map((share) => ({ ...share, sharedAt: normalizeTimestamp(share.sharedAt) })),
      inbox: {
        seenAt: home.inbox.seenAt === null ? null : normalizeTimestamp(home.inbox.seenAt),
        items: home.inbox.items.map((item) => ({ ...item, at: normalizeTimestamp(item.at) })),
      },
    },
  };
}

const inOurTime = <T extends { sharedAt: string; answeredAt: string | null }>(request: T): T => ({
  ...request,
  sharedAt: normalizeTimestamp(request.sharedAt),
  answeredAt: request.answeredAt === null ? null : normalizeTimestamp(request.answeredAt),
});

// confirm-scripture (step 20): the passage of one reflection, read again from the Bible.
export async function confirmScripture(entryId: string): Promise<FunctionResult<ConfirmScriptureResponse>> {
  const result = await callFunction("confirm-scripture", { entryId }, CONFIRM_SCRIPTURE_TIMEOUT_MS, isConfirmScriptureResponse);
  if (!result.ok || result.data.scripture === null) return result;
  return { ok: true, data: { ...result.data, scripture: plainScripture(result.data.scripture) } };
}

// add-affirmation (2026-11-09): one more affirmation for a finished reflection, written by the model from the entry with a verse
// of its own, and the whole list as it now stands, in position order. AFFIRMATION_LIMIT (409) means the reflection already has
// MAX_AFFIRMATIONS; NOT_FOUND an entry that is not the caller's finished reflection.
export async function addAffirmation(entryId: string): Promise<FunctionResult<AddAffirmationResponse>> {
  const result = await callFunction("add-affirmation", { entryId }, ADD_AFFIRMATION_TIMEOUT_MS, isAddAffirmationResponse);
  if (!result.ok) return result;
  return { ok: true, data: { affirmations: result.data.affirmations.map(normalizeAffirmation) } };
}

// delete-entry (step 29b): one reflection, deleted for good on the server (its files, its affirmations and the row). NOT_FOUND
// means it is already gone: the caller counts that as deleted.
export function deleteEntry(entryId: string): Promise<FunctionResult<DeleteEntryResponse>> {
  return callFunction("delete-entry", { entryId }, DELETE_ENTRY_TIMEOUT_MS, isDeleteEntryResponse);
}

// sync-subscription (step 30): the server re-reads this account's RevenueCat customer and writes the plan. Nothing travels in the
// body: the session token says who is asking.
export function syncSubscription(): Promise<FunctionResult<SyncSubscriptionResponse>> {
  return callFunction("sync-subscription", {}, SYNC_SUBSCRIPTION_TIMEOUT_MS, isSyncSubscriptionResponse);
}

// export-data (step 31): a ZIP of everything the person has, kept in the private exports bucket, and a link to it that lives one
// hour. Nothing travels in the body: the session token says whose data it is.
export function exportData(): Promise<FunctionResult<ExportDataResponse>> {
  return callFunction("export-data", {}, EXPORT_DATA_TIMEOUT_MS, isExportDataResponse);
}

// delete-account (step 31): the account goes for good, its files, rows, RevenueCat customer and Clerk user. The body is the confirm
// the function insists on, with Apple's one-time code beside it when there is one (step 35); DELETE_INCOMPLETE is a step that failed,
// and the same call again continues.
export function deleteAccount(appleAuthorizationCode: string | null): Promise<FunctionResult<DeleteAccountResponse>> {
  const body: DeleteAccountRequest =
    appleAuthorizationCode === null ? { confirm: "DELETE" } : { confirm: "DELETE", appleAuthorizationCode };
  return callFunction("delete-account", body, DELETE_ACCOUNT_TIMEOUT_MS, isDeleteAccountResponse);
}

// scholar-turn (step 38): one message of a Scholar conversation and its answer, screened before any of it is shown. A spoken
// message waits longer (its recording is transcribed first). LIMIT_REACHED (402) carries the plan (scholar_plan) or a Pro
// account's credits (readScholarUsage).
export async function scholarTurn(request: ScholarTurnRequest): Promise<FunctionResult<ScholarTurnResponse>> {
  const timeout = request.input.type === "audio" ? SCHOLAR_SPOKEN_TURN_TIMEOUT_MS : SCHOLAR_TURN_TIMEOUT_MS;
  const result = await callFunction("scholar-turn", request, timeout, isScholarTurnResponse, FunctionRegion.UsEast1);
  if (!result.ok) return result;
  return { ok: true, data: { ...result.data, answer: plainMessage(result.data.answer) } };
}

// scholar-speak (step 38): one part of a saved answer read aloud, as a base64 WAV that is stored nowhere.
export function scholarSpeak(request: ScholarSpeakRequest): Promise<FunctionResult<ScholarSpeakResponse>> {
  return callFunction("scholar-speak", request, SCHOLAR_SPEAK_TIMEOUT_MS, isScholarSpeakResponse, FunctionRegion.UsEast1);
}

// scholar-voice-start (step 39): starts one live talk. The answer holds ElevenLabs' one-time token and the session the server
// signed, which the phone hands to ElevenLabs unchanged and never reads. LIMIT_REACHED (402) carries talk_plan or talk_month.
export function scholarVoiceStart(request: ScholarVoiceStartRequest): Promise<FunctionResult<ScholarVoiceStartResponse>> {
  return callFunction(
    "scholar-voice-start",
    request,
    SCHOLAR_VOICE_START_TIMEOUT_MS,
    isScholarVoiceStartResponse,
    FunctionRegion.UsEast1,
  );
}

// scholar-voice-end (step 39): the talk is over. The answer is what is left of the month's talk time.
export function scholarVoiceEnd(talkId: string): Promise<FunctionResult<ScholarVoiceEndResponse>> {
  const body: ScholarVoiceEndRequest = { talkId };
  return callFunction("scholar-voice-end", body, SCHOLAR_VOICE_END_TIMEOUT_MS, isScholarVoiceEndResponse, FunctionRegion.UsEast1);
}

// What a Scholar 402 carries beside its error (the plan, or a Pro account's credits), or null for any other body.
export function readScholarUsage(body: unknown): ScholarUsage | null {
  return isRecord(body) && isScholarUsage(body.usage) ? body.usage : null;
}

// The 402 body (step 22): the entry the server saved and when the free week ends. Null for any other body.
export function readLimitBody(body: unknown): { entryId: string; resetsAt: string } | null {
  if (!isRecord(body) || !isString(body.entryId) || !isRecord(body.usage) || !isString(body.usage.resetsAt)) return null;
  return { entryId: body.entryId, resetsAt: body.usage.resetsAt };
}
