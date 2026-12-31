import type { HelpKind } from "../../process-entry/contracts.ts";
import { type GeminiStats, newStats } from "../../process-entry/gemini.ts";
import { readJsonBody } from "../../process-entry/validate.ts";
import { corsHeaders, preflightResponse } from "../cors.ts";
import { AppError, errorResponse } from "../errors.ts";
import { screenEntry, type ScreenResult, screenTiming } from "../safety/screen.ts";
import {
  blankLogLine,
  type CrisisSource,
  type GroupAction,
  type KindnessStatus,
  type ReportOutcome,
  type ScreenStatus,
  writeLog,
} from "../log.ts";
import { readScreeningConfig, type ScreeningConfig } from "./config.ts";
import { groupTiming } from "./constants.ts";
import { checkKindness, KINDNESS_VERSION } from "./kindness.ts";
import { hasBlockedWord } from "./names.ts";

// What reading-group and group-post share (prompt 47): one request's context, its body, the two checks every group's words pass
// (Decisions 8 and 9), and the door with its one allow-listed log line.
//
// The words of a group (a post, a reply, a group's name, the name a member appears as) are screened exactly as an entry is,
// before anything else is decided about them: a heavy result answers { heavy, helpKind } and nothing is saved or counted, and a
// screening that gives no answer saves nothing. Only clear words go on to the action's own rules, the day's limit and the
// kindness check. A name has no kindness check (2026-12-31): a short list of words stands in its place (names.ts).

// The largest body either function reads: a post of 1,000 characters is at most 4 KB of UTF-8, with its ids.
const MAX_BODY_BYTES = 8_192;

export type GroupContext = {
  requestId: string;
  startedAt: number;
  // Date.now() by which the whole request must be done (groupTiming.requestMs).
  deadlineAt: number;
  userHash: string | null;
  authMs: number;
  dbMs: number;
  stats: GeminiStats;
  model: string | null;
  action: GroupAction | null;
  screen: ScreenStatus | null;
  screenMs: number;
  screenAttempts: number;
  crisisSource: CrisisSource | null;
  kindness: KindnessStatus | null;
  // Prompt 50b: what the database did with a report (group-post's `report` alone).
  reportOutcome: ReportOutcome | null;
};

export function newGroupContext(): GroupContext {
  const startedAt = Date.now();
  return {
    requestId: crypto.randomUUID(),
    startedAt,
    deadlineAt: startedAt + groupTiming.requestMs,
    userHash: null,
    authMs: 0,
    dbMs: 0,
    stats: newStats(),
    model: null,
    action: null,
    screen: null,
    screenMs: 0,
    screenAttempts: 0,
    crisisSource: null,
    kindness: null,
    reportOutcome: null,
  };
}

export type Body = Record<string, unknown>;

export async function readGroupBody(req: Request): Promise<Body> {
  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof AppError && error.code === "PAYLOAD_TOO_LARGE") {
      throw new AppError("INVALID_REQUEST", "body_size");
    }
    throw error;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new AppError("INVALID_REQUEST", "body_shape");
  }
  return body as Body;
}

// The time spent waiting on the database, for the log line.
export async function timedDb<T>(context: GroupContext, work: () => PromiseLike<T>): Promise<T> {
  const started = Date.now();
  try {
    return await work();
  } finally {
    context.dbMs += Date.now() - started;
  }
}

// ---- the fields of a body ---------------------------------------------------------------------------------------------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A Clerk user id ("user_" and letters and digits); never more than this.
const USER_ID = /^[A-Za-z0-9_-]{1,128}$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function uuidField(body: Body, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || !UUID.test(value)) throw new AppError("INVALID_REQUEST", key);
  return value.toLowerCase();
}

export function userIdField(body: Body, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || !USER_ID.test(value)) throw new AppError("INVALID_REQUEST", key);
  return value;
}

// Words as they are kept: trimmed, from `min` to `max` characters (counted as the database counts them).
export function textField(body: Body, key: string, max: number, min = 1): string {
  const value = body[key];
  if (typeof value !== "string") throw new AppError("INVALID_REQUEST", key);
  const trimmed = value.trim();
  const length = [...trimmed].length;
  if (length < min || length > max) throw new AppError("INVALID_REQUEST", key);
  return trimmed;
}

// A calendar day ("2026-12-18") as a count of days since 1970, or null when it is not one.
export function dayNumber(value: unknown): number | null {
  const match = typeof value === "string" ? DAY.exec(value) : null;
  if (match === null) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Date(ms).toISOString().slice(0, 10) === value ? ms / DAY_MS : null;
}

// Today on the server's calendar (UTC), as a count of days.
export function serverDay(): number {
  return Math.floor(Date.now() / DAY_MS);
}

// The phone's own date (a new journey's, a prayer's): a real day, within a day of the server's.
export function todayField(body: Body): string {
  const today = dayNumber(body.today);
  if (today === null || Math.abs(today - serverDay()) > 1) throw new AppError("INVALID_REQUEST", "today");
  return body.today as string;
}

// ---- the two checks of a group's words ---------------------------------------------------------------------------------
export type Heavy = { heavy: true; helpKind: HelpKind };

// The screening, as process-entry runs it: the entry's model, fallback and thinking level, the groups' own time for one attempt
// (groupTiming.screenAttemptMs), and a deadline that is the earlier of the request's and the screening's own. A heavy result (a
// phrase, the model's "crisis", "uncertain" or a blocked request) answers heavy; a screening that gives no answer is
// AI_UNAVAILABLE. null: the words are clear.
export async function screenWords(context: GroupContext, config: ScreeningConfig, text: string): Promise<Heavy | null> {
  const before = context.stats.attempts;
  const started = Date.now();
  let result: ScreenResult;
  try {
    result = await screenEntry({ kind: "text", text }, {
      apiKey: config.apiKey,
      model: config.model,
      fallbackModel: config.fallbackModel,
      thinkingLevel: config.thinkingLevel,
      deadlineAt: Math.min(context.deadlineAt, context.startedAt + screenTiming.deadlineMs),
      attemptTimeoutMs: groupTiming.screenAttemptMs,
      stats: context.stats,
    });
  } finally {
    context.screenMs = Date.now() - started;
    context.screenAttempts = context.stats.attempts - before;
    if (context.screenAttempts > 0) context.model = config.model;
  }
  context.screen = result.status;
  if (result.status === "crisis") {
    context.crisisSource = result.source;
    return { heavy: true, helpKind: result.help };
  }
  if (result.status === "failed") throw new AppError("AI_UNAVAILABLE", `screening_failed:${result.reason}`);
  // Written words always have words; a recording is never screened here.
  if (result.status === "no_speech") throw new AppError("AI_UNAVAILABLE", "screening_failed:no_speech");
  return null;
}

// The kindness check (kindness.ts), within what is left of the request. true: the words may be shown; false: they are refused.
// A check that cannot be had is AI_UNAVAILABLE.
export async function kindWords(context: GroupContext, config: ScreeningConfig, text: string): Promise<boolean> {
  const result = await checkKindness(text, { ...config, deadlineAt: context.deadlineAt, stats: context.stats });
  context.model = config.model;
  context.kindness = result.status;
  if (result.status === "failed") throw new AppError("AI_UNAVAILABLE", `kindness_failed:${result.reason}`);
  return result.status === "clear";
}

// Screened, then (only when clear) checked: what a request answers for words that may not be saved, or null when they may.
// `rules` runs between the two (the action's own rules and the day's limit), so a heavy name meets none of them.
export async function screenAndCheck(
  context: GroupContext,
  text: string,
  rules: () => Promise<void> = async () => {},
): Promise<Heavy | { refused: true } | null> {
  const config = readScreeningConfig();
  const heavy = await screenWords(context, config, text);
  if (heavy !== null) return heavy;
  await rules();
  return (await kindWords(context, config, text)) ? null : { refused: true };
}

const describe = (description: string) => `Group description: ${description}`;

// The same for names (a group's, and the one a person appears as), which no model judges since 2026-12-31: screened as one text,
// then the rules, then only the list of names.ts. A listed group's description is screened with them and is still checked for
// kindness, alone.
//
// Each goes to the model with what it is in front of it. Bare, a word or two can be stopped by Google's own filter, which counts as
// heavy: "Lords Peaple" was, every time, and never with its label. A name's own words are screened no less for it.
export async function screenNames(
  context: GroupContext,
  names: { group?: string; person?: string },
  rules: () => Promise<void> = async () => {},
  description: string | null = null,
): Promise<Heavy | { refused: true } | null> {
  const config = readScreeningConfig();
  const lines = [
    names.group === undefined ? null : `Group name: ${names.group}`,
    names.person === undefined ? null : `Person’s name: ${names.person}`,
    description === null ? null : describe(description),
  ];
  const heavy = await screenWords(context, config, lines.filter((line) => line !== null).join("\n"));
  if (heavy !== null) return heavy;
  await rules();
  if ([names.group ?? "", names.person ?? ""].some(hasBlockedWord)) {
    context.kindness = "refused";
    return { refused: true };
  }
  return description === null || (await kindWords(context, config, describe(description))) ? null : { refused: true };
}

// ---- the door and the log line -----------------------------------------------------------------------------------------
export async function serveGroupRequest(
  req: Request,
  run: (req: Request, context: GroupContext) => Promise<Response>,
): Promise<Response> {
  const context = newGroupContext();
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
    // The allow-listed line (_shared/log.ts, Decision 8 of the log): the action, how it went and how long it took, who asked
    // (hashed), the model calls' counts, and the screening's and the kindness check's one word each. Never a name, a post's
    // words, an id, the help line's kind or the check's reason.
    const called = context.stats.attempts > 0;
    writeLog(blankLogLine({
      requestId: context.requestId,
      status,
      code: failure?.code ?? null,
      reason: failure?.reason ?? null,
      user: context.userHash,
      authMs: context.authMs,
      dbMs: context.dbMs,
      geminiMs: context.stats.ms,
      totalMs: Date.now() - context.startedAt,
      attempts: context.stats.attempts,
      fallbackAttempts: context.stats.fallbackAttempts,
      model: called ? context.model : null,
      promptVersion: context.kindness === null ? null : KINDNESS_VERSION,
      tokensIn: called ? context.stats.usage.input : null,
      tokensOut: called ? context.stats.usage.output : null,
      tokensThought: called ? context.stats.usage.thought : null,
      screen: context.screen,
      screenMs: context.screenMs,
      screenAttempts: context.screenAttempts,
      crisisSource: context.crisisSource,
      groupAction: context.action,
      kindness: context.kindness,
      reportOutcome: context.reportOutcome,
    }));
  }
}
