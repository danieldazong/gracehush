// One error format for every Edge Function: { error: { code, message, requestId } }. The 402 (LIMIT_REACHED) also carries
// the saved entry's id and the week's usage beside `error` (step 22, AppError.details).
// Each function's contract (process-entry/contracts.ts) lists the codes that function can answer with, and the app's
// copy of that list must match (src/types/contractParity.ts checks it). process-entry answers NOT_FOUND only for "Reflect on
// this" on a row that is not this person's saved prayer (prompt 42);
// confirm-scripture does, and so does delete-entry (which also answers ALREADY_PROCESSING, for a reflection that is still
// being made). sync-subscription (step 30) answers NOT_FOUND for a caller with no profile and BILLING_UNAVAILABLE when
// RevenueCat cannot be read. delete-account (step 31) answers DELETE_INCOMPLETE when a step of the deletion failed: what was done
// stays done, and the same request sent again continues. add-affirmation (2026-11-09) answers AFFIRMATION_LIMIT (409) for a
// reflection that already has all ten affirmations. scholar-turn (step 38) answers SCHOLAR_UNAVAILABLE (503) while the server's
// switch is off or the free daily budget is used up; never for a flagged message or in a heavy conversation. It answers
// SCHOLAR_ADULTS_ONLY (403, 2026-11-11) for a clear message from an account Scholar was closed for, after the person said they are
// under 18; a message that shows danger is still answered, with full care. read-bible (prompt 43) answers NOT_FOUND for a book or
// chapter the Bible does not have (the app goes back to the book list and never shows its message), and BIBLE_UNAVAILABLE (503)
// when the Bible API could not be read. read-plan (prompt 45) answers NOT_FOUND for a plan the catalog does not have and
// PLAN_UNAVAILABLE (503) when the plan's file is missing from its bucket or did not pass its checks. read-bible-audio (prompt
// 46) answers AUDIO_OFF (503) while the server's switch for listening is off, and SPEECH_UNAVAILABLE (503) when the voice could
// not read a part (speech off, set up wrong, or Google failing). reading-group and group-post (prompt 47) answer GROUPS_OFF (503)
// while the server's switch for reading groups is off, BARRED (403) to a person GraceHush barred from every group, NOT_MEMBER
// (403) to a person who is not, or no longer, in the group, INVITE_INVALID (404) for a code no group has or a group the person
// was removed from, GROUP_FULL (409) for a group of fifty, JOURNEY_OTHER_YEAR, JOURNEY_IN_GROUP and PLAN_LIMIT (409) for
// Decision 4's refusals of a journey, and LINK (422) for a post with a web address in it. reading-group's encourage (prompt
// 48) answers ENCOURAGED_RECENTLY (409) for a second encouragement to the same member within 24 hours and NOT_WELCOME (409) to
// a member who turned encouragement off; a block, yourself and a member who is not in the group answer NOT_FOUND, so a block
// is never told. Prompt 50: reading-group answers NOT_TAKING_MEMBERS (409) when a group reached by its id is not open to the
// person (one answer for a private group, a report, a block either way, a removal or a recent decline), ACCOUNT_TOO_NEW (403)
// to a leader whose account is under a week old and LISTING_REFUSED (403) to one against whom a report was upheld, when they
// make a group discoverable; GROUP_FULL is now also a discoverable group of 200, and RATE_LIMITED the day's ten requests.
// friends (prompt 55) answers FRIENDS_OFF (503) while its own switch is off, FRIENDS_CLOSED (403) to a person whose way to new
// friends reports closed, FRIENDS_FULL (409) when one of the two has all the friends allowed, INVITE_INVALID for a friend's code
// (a block and a bar included, so neither is told), and RATE_LIMITED for twenty requests that wait.

export type ErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "LIMIT_REACHED"
  | "METHOD_NOT_ALLOWED"
  | "ALREADY_PROCESSING"
  | "PAYLOAD_TOO_LARGE"
  | "TOO_SHORT"
  | "AUDIO_NOT_FOUND"
  | "NO_SPEECH"
  | "RATE_LIMITED"
  | "INTERNAL"
  | "AI_UNAVAILABLE"
  | "BILLING_UNAVAILABLE"
  | "DELETE_INCOMPLETE"
  | "AFFIRMATION_LIMIT"
  | "SCHOLAR_UNAVAILABLE"
  | "SCHOLAR_ADULTS_ONLY"
  | "BIBLE_UNAVAILABLE"
  | "PLAN_UNAVAILABLE"
  | "AUDIO_OFF"
  | "SPEECH_UNAVAILABLE"
  | "GROUPS_OFF"
  | "BARRED"
  | "LINK"
  | "INVITE_INVALID"
  | "GROUP_FULL"
  | "JOURNEY_OTHER_YEAR"
  | "JOURNEY_IN_GROUP"
  | "PLAN_LIMIT"
  | "NOT_MEMBER"
  | "ENCOURAGED_RECENTLY"
  | "NOT_WELCOME"
  | "NOT_TAKING_MEMBERS"
  | "ACCOUNT_TOO_NEW"
  | "LISTING_REFUSED"
  | "FRIENDS_OFF"
  | "FRIENDS_CLOSED"
  | "FRIENDS_FULL";

export const STATUS_BY_CODE: Record<ErrorCode, number> = {
  INVALID_REQUEST: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  LIMIT_REACHED: 402,
  METHOD_NOT_ALLOWED: 405,
  ALREADY_PROCESSING: 409,
  PAYLOAD_TOO_LARGE: 413,
  TOO_SHORT: 422,
  AUDIO_NOT_FOUND: 422,
  NO_SPEECH: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  AI_UNAVAILABLE: 503,
  BILLING_UNAVAILABLE: 503,
  DELETE_INCOMPLETE: 500,
  AFFIRMATION_LIMIT: 409,
  SCHOLAR_UNAVAILABLE: 503,
  SCHOLAR_ADULTS_ONLY: 403,
  BIBLE_UNAVAILABLE: 503,
  PLAN_UNAVAILABLE: 503,
  AUDIO_OFF: 503,
  SPEECH_UNAVAILABLE: 503,
  GROUPS_OFF: 503,
  BARRED: 403,
  LINK: 422,
  INVITE_INVALID: 404,
  GROUP_FULL: 409,
  JOURNEY_OTHER_YEAR: 409,
  JOURNEY_IN_GROUP: 409,
  PLAN_LIMIT: 409,
  NOT_MEMBER: 403,
  ENCOURAGED_RECENTLY: 409,
  NOT_WELCOME: 409,
  NOT_TAKING_MEMBERS: 409,
  ACCOUNT_TOO_NEW: 403,
  LISTING_REFUSED: 403,
  FRIENDS_OFF: 503,
  FRIENDS_CLOSED: 403,
  FRIENDS_FULL: 409,
};

// The only text a response ever carries about a failure: calm, user-safe, and never built from a provider's words.
export const MESSAGE_BY_CODE: Record<ErrorCode, string> = {
  INVALID_REQUEST: "We couldn’t read that request. Please try again.",
  UNAUTHORIZED: "Please sign in again.",
  NOT_FOUND: "We couldn’t find this reflection.",
  LIMIT_REACHED: "You’ve reached this week’s free limit.",
  METHOD_NOT_ALLOWED: "That isn’t supported.",
  ALREADY_PROCESSING: "This reflection is still being prepared.",
  PAYLOAD_TOO_LARGE: "That’s too long to send. Please shorten it and try again.",
  TOO_SHORT: "Please share a little more and try again.",
  AUDIO_NOT_FOUND: "We couldn’t find your recording. Please try again.",
  NO_SPEECH: "We couldn’t hear any words in that recording.",
  RATE_LIMITED: "You’re going a little fast. Please wait a moment and try again.",
  INTERNAL: "Something went wrong on our side. Please try again.",
  AI_UNAVAILABLE: "We couldn’t prepare your reflection right now. Please try again.",
  // Never shown in the app, which treats sync-subscription as best effort (step 30).
  BILLING_UNAVAILABLE: "We couldn’t check your subscription right now. Please try again in a moment.",
  DELETE_INCOMPLETE: "We couldn’t finish deleting your account. Please try again.",
  AFFIRMATION_LIMIT: "This reflection already has all ten affirmations.",
  SCHOLAR_UNAVAILABLE: "Scholar is resting right now. Please try again later.",
  SCHOLAR_ADULTS_ONLY:
    "Scholar is for adults, so it isn’t available on this account. If you think this is a mistake, write to support@nouvrix.com.",
  BIBLE_UNAVAILABLE: "We couldn’t open this chapter. Please try again.",
  PLAN_UNAVAILABLE: "We couldn’t load this plan. Please try again.",
  AUDIO_OFF: "Listening isn’t available right now.",
  SPEECH_UNAVAILABLE: "We couldn’t prepare the audio. Please try again.",
  GROUPS_OFF: "Reading groups aren’t open yet.",
  BARRED: "You can’t take part in reading groups. If you think this is a mistake, write to support@nouvrix.com.",
  LINK: "Links can’t be shared in a group yet.",
  INVITE_INVALID: "This invitation isn’t valid anymore.",
  GROUP_FULL: "This group is full.",
  JOURNEY_OTHER_YEAR: "You’re following this plan on your own from another year. To join, stop it first.",
  JOURNEY_IN_GROUP: "You’re reading this plan with another group. To join, leave that group first.",
  PLAN_LIMIT: "You can follow up to three plans at a time. To join, stop one first.",
  NOT_MEMBER: "You’re no longer in this group.",
  ENCOURAGED_RECENTLY: "You’ve already encouraged them today.",
  NOT_WELCOME: "They aren’t receiving encouragement right now.",
  NOT_TAKING_MEMBERS: "This group isn’t taking new members right now.",
  ACCOUNT_TOO_NEW: "You can make a group discoverable once your account is a week old.",
  LISTING_REFUSED: "This group can’t be made discoverable.",
  FRIENDS_OFF: "Friends isn’t open yet.",
  FRIENDS_CLOSED: "You can’t add friends right now. If you think this is a mistake, write to support@nouvrix.com.",
  FRIENDS_FULL: "One of you already has all the friends GraceHush allows.",
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  // A short category for the log line. It is never sent to the client and never holds user content,
  // a token, a provider's message or SQL.
  readonly reason: string;
  // Values the function built itself (never the person's words, a provider's message or SQL), which errorResponse puts beside
  // `error` in the body. Only the 402 uses it (the entry that was saved and the week's usage). It is never logged.
  readonly details: Record<string, unknown> | null;

  constructor(code: ErrorCode, reason: string = code.toLowerCase(), details: Record<string, unknown> | null = null) {
    super(code);
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.reason = reason;
    this.details = details;
  }
}

export function jsonResponse(status: number, body: unknown, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

export function errorResponse(error: AppError, requestId: string, headers: HeadersInit = {}): Response {
  return jsonResponse(
    error.status,
    { error: { code: error.code, message: MESSAGE_BY_CODE[error.code], requestId }, ...(error.details ?? {}) },
    headers,
  );
}
