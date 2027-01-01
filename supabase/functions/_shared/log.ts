// One JSON line per request, and since 2026-11-09 a second line for a spoken devotional made behind the answer (the same
// requestId, the reason "speech", the speech fields and the times; everything else empty).
//
// Allowed: the request id, a short hash of the user id, the status, an error code or category, the input kind,
// durations, attempt and token counts, the model name, what became of the passage as one word (step 20), what the
// crisis screening answered as one word, with the stage that decided (step 21), and what the speech step and the free
// tier's check did, as one word each with their numbers (step 22), and what billing did, as one word with its time and, for
// RevenueCat's webhook, the event's type as one word (step 30), and what an export or an account deletion did, as one word with
// counts (step 31), what became of Sign in with Apple at a deletion, as one word (step 35), and how a reflection is written
// from the entry, as a count and two words (step 36), and (prompt 47) the action a reading group's request asked for and what
// the kindness check answered, as one word each, and (prompt 48) what register-push did and a push's counts. Never: a token or
// its claims, a push token or an Expo ticket, an email, a
// transcript, entry text, audio, model output, the script that was read aloud, scripture (not even which book or chapter),
// the categories of concern the screening named, a phrase that matched, a link, a storage path, a key, the service
// account's address, SQL, a provider's error message (those can quote what the user wrote), a webhook's body, a RevenueCat
// answer, a price, a product or a store transaction, a file name, an export's link, an Apple code, token or client secret, or an
// id of any kind.

// What became of the passage: verified on the first try, replaced by a second choice that was verified, kept without its
// text because the Bible text could not be read, or dropped because no valid passage was found. null: no passage was
// looked up (the request failed first, or it was a crisis entry).
export type ScriptureOutcome = "verified" | "replaced" | "unverified" | "dropped";

// What the crisis screening answered (step 21). null in the log: screening did not run (a refused request, or a retry
// of an entry that was already finished).
export type ScreenStatus = "clear" | "crisis" | "no_speech" | "failed";

// Why an entry became a crisis entry: a phrase of the backstop list, the screening model saying so, the screening model
// being unsure (which counts as a crisis), or a safety filter blocking the request. The generation stage uses the same
// words when it is the one that catches a crisis the screening called clear.
export type CrisisSource = "phrase" | "model" | "uncertain" | "blocked";

// What the speech step did (step 22). null in the log: it did not run (a refused request, an entry the free limit held back,
// or a retry of an entry that needed no speech). "bad_config" names the secret to look at, and "failed" holds Google's or
// storage's short words only (tts_http_403:PERMISSION_DENIED/SERVICE_DISABLED, tts_timeout, storage...), never a message of
// theirs. "background" (2026-11-09): the stage runs behind the answer, and a second line with the same requestId and the
// reason "speech" says what it did, with its numbers. Listen in the chosen voice (scholar-speak, 2026-11-19): "voice" when
// ElevenLabs read the part, and "voice_fallback:<its short words>" when the Google voice read it instead (the voice is never
// named); a second line with the same requestId and the reason "voice:history_<word>" says that what ElevenLabs kept of a reading
// could not be deleted.
export type SpeechStatus =
  | "ok"
  | "off"
  | "background"
  | "skipped:time"
  | "skipped:script"
  | "voice"
  | `voice_fallback:${string}`
  | `bad_config:${string}`
  | `failed:${string}`;

// What the free tier's check found (step 22). null: it did not run (the request ended before it, or it was a crisis).
// "exempt" is a trial or Pro account, for which nothing is counted. ":bad_timezone": the profile's zone was not one Intl
// knows, so the week was worked out in UTC. Scholar (step 38, credits since 2026-11-18) logs "free_blocked" and "trial_blocked"
// for an account it is not part of, "pro_ok" and "pro_blocked" for a Pro account's credits (a live talk: its month's minutes),
// and "exempt" for a heavy conversation.
export type LimitStatus =
  | "exempt"
  | "free_ok"
  | "free_blocked"
  | "free_ok:bad_timezone"
  | "free_blocked:bad_timezone"
  | "trial_ok"
  | "trial_blocked"
  | "pro_ok"
  | "pro_blocked"
  | "pro_ok:bad_timezone"
  | "pro_blocked:bad_timezone";

// What billing did (step 30). null in the log: no billing step ran. "synced": RevenueCat was read and the plan written;
// "throttled": sync-subscription answered the plan it had just written; "skipped": the webhook had nothing to sync (its TEST
// event, or only anonymous ids); "unknown_user": the ids it named have no profile; "off": process-entry's expiry guard found no
// billing key; "bad_auth" and "bad_signature": a webhook request that is not RevenueCat's; "bad_config" names the secret to
// look at; "failed" holds the short reason (http_5xx, timeout, network, bad_body, db:update), never a message.
export type BillingStatus =
  | "synced"
  | "throttled"
  | "skipped"
  | "unknown_user"
  | "off"
  | "bad_auth"
  | "bad_signature"
  | `bad_config:${string}`
  | `failed:${string}`;

// What export-data or delete-account did (step 31). null in the log: neither ran. An export was built, or handed back again
// within its ten minutes, or failed with a short reason (storage_list_failed, db:export_read, storage_upload, storage_sign...). A
// deletion finished (":cascade_missed": rows were left after the profile went and were deleted one table at a time;
// ":late_data": the final pass found files or rows written during the run and removed them; ":final_pass_failed": the final
// pass itself failed, after the account was gone), or failed at a step (config, clerk, storage, database, revenuecat) with a
// short reason. Never a path, a link, a file name or an id.
export type AccountStatus =
  | "export:built"
  | "export:reused"
  | `export:failed:${string}`
  | "delete:done"
  | "delete:done:cascade_missed"
  | "delete:done:late_data"
  | "delete:done:final_pass_failed"
  | `delete:failed:${string}`;

// What became of Sign in with Apple at an account's deletion (step 35). null in the log: the deletion did not reach that step.
// "no_code": the app sent no code (no Apple account, or the phone could not ask); "off": the Apple secrets are not set; "bad_config"
// names the secret to look at; "token" and "revoke" hold the short reason from Apple's two endpoints (invalid_grant, http_500,
// timeout, network...). Only "revoked" says Apple was told. None of them ever stops a deletion.
export type AppleStatus =
  | "revoked"
  | "no_code"
  | "off"
  | `bad_config:${string}`
  | `token:${string}`
  | `revoke:${string}`;

// The closing prayer's voice (step 36): "i" is the person's own prayer, "we" one prayed with them (allowed only when they wrote
// as "we"), "none" neither. null in the log: no reflection was saved.
export type PrayerVoiceStatus = "i" | "we" | "none";

// The validation line (step 36): "ok", the model's own line; "salvaged", the devotional's first sentence or no line took its
// place after the retries. null: no reflection was saved.
export type ValidationLineStatus = "ok" | "salvaged";

// Reading groups (prompt 47): the action a request of reading-group or group-post asked for (null for one that named none the
// function knows), and what the kindness check answered: "clear", "refused" or "failed" (null: it did not run). Never the
// check's reason, a name, a post's words, or a group's, post's or member's id.
export type GroupAction =
  | "status"
  | "create"
  | "preview"
  | "join"
  | "leave"
  | "remove"
  | "hand-over"
  | "new-code"
  // 2026-12-31: a link that makes two people friends when it is accepted. Never its code.
  | "invite-link"
  | "rename"
  | "delete"
  | "set-name"
  | "refresh-picture"
  | "post"
  | "report"
  | "block"
  | "sharing"
  | "set-sharing"
  | "progress"
  | "encourage"
  // Prompt 50: groups anyone can find. Never a search's words, a description or a request's id.
  | "set-listing"
  | "find"
  | "ask"
  | "requests"
  | "answer"
  // Prompt 50c: a leader reads posts before the group does. Never a word of a post, or its id.
  | "set-approval"
  | "answer-post"
  // Prompt 55: friends, which share the words above. Never a name, a code or whose friend anyone is.
  | "home"
  | "set-profile"
  | "set-notifications"
  // Prompt 56: prayer requests among friends. Never a word of one, of its answer, or its id.
  | "share-request"
  | "pray"
  | "answer-request"
  | "remove-request"
  | "report-request"
  // Prompt 57: what friends share, and the bell. Never which verse or plan, or whose.
  | "share"
  | "remove-share"
  | "heart"
  | "see-inbox";
export type KindnessStatus = "clear" | "refused" | "failed";

// What the database did with a report (prompt 50b), as report_in_group answered it: "already" (the person had reported this
// target), "noted" (kept; no threshold reached, or "worried"), "post_removed", "member_removed", "leader_struck" or
// "group_delisted"; "invalid" when nothing was kept. Prompt 55, report_friend's words: "closed" (the person can no longer ask new
// friends) and "barred". Prompt 56, report_prayer_request's: "removed" (the request is taken away from everyone). Never who reported
// whom, the reason or an id.
export type ReportOutcome =
  | "invalid"
  | "already"
  | "noted"
  | "post_removed"
  | "member_removed"
  | "leader_struck"
  | "group_delisted"
  | "closed"
  | "barred"
  | "removed";

// Push (prompt 48): what a register-push request did, as one word (null for a request that named neither).
export type PushAction = "save" | "remove";

export type LogLine = {
  requestId: string;
  status: number;
  code: string | null;
  reason: string | null;
  inputType: "text" | "audio" | null;
  user: string | null;
  authMs: number;
  dbMs: number;
  geminiMs: number;
  totalMs: number;
  attempts: number;
  // How many of `attempts` went to GEMINI_FALLBACK_MODEL (0 when it is not set, or when the first attempts answered).
  fallbackAttempts: number;
  model: string | null;
  promptVersion: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  tokensThought: number | null;
  scripture: ScriptureOutcome | null;
  // Time spent reading the Bible text (the API calls of one request, or none when the chapter was already known).
  bibleMs: number;
  // The screening stage: its answer, how long it took and how many model attempts it made (they are also counted in
  // `attempts`). `crisisSource` is set whenever the entry ended as a crisis, whichever stage decided: with `screen`
  // "clear" it was the generation stage that caught it.
  screen: ScreenStatus | null;
  screenMs: number;
  screenAttempts: number;
  crisisSource: CrisisSource | null;
  // The speech step (step 22): its outcome; the time, the calls and the billed characters it spent (0 when none ran or
  // when the call failed); and the length of the WAV it stored.
  tts: SpeechStatus | null;
  ttsMs: number;
  ttsAttempts: number;
  ttsChars: number;
  audioMs: number | null;
  // The free tier (step 22): what the check found, and the count it found (null when no count was made).
  limit: LimitStatus | null;
  limitUsed: number | null;
  // Billing (step 30): what it did, the time spent on RevenueCat, and, for the webhook only, the event's type as one word from
  // RevenueCat's list ("other" for a type this code does not know).
  billing: BillingStatus | null;
  billingMs: number;
  billingEvent: string | null;
  // Exports and account deletion (step 31): what happened as one word, and its counts. An export: the entries in it, the audio
  // files in it, the audio files left out and the ZIP's size. A deletion: the files removed (accountFiles). null when it does
  // not apply.
  account: AccountStatus | null;
  accountEntries: number | null;
  accountFiles: number | null;
  accountLeftOut: number | null;
  accountBytes: number | null;
  // Sign in with Apple at a deletion (step 35).
  accountApple: AppleStatus | null;
  // A saved reflection (step 36): how many content stems of the entry the line, the devotional and the prayer share (a count,
  // never a word), the prayer's voice, and whether the line is the model's own. null when no reflection was saved.
  grounding: number | null;
  prayerVoice: PrayerVoiceStatus | null;
  validationLine: ValidationLineStatus | null;
  // gen-v2.5 (step 37): how many of a saved reflection's three affirmations carry a verse (0 to 3). null when no reflection was
  // saved.
  affirmationVerses: number | null;
  // Reading groups (prompt 47): only reading-group and group-post write these two, always both (null when they do not apply), so
  // every other function's line keeps its fields.
  groupAction?: GroupAction | null;
  kindness?: KindnessStatus | null;
  // Prompt 50b: group-post's `report` writes what the database did with the report, one word (null for every other action).
  reportOutcome?: ReportOutcome | null;
  // Push (prompt 48): register-push writes pushAction; a push writes a second line (the same requestId, the reason "push",
  // the group action that caused it) with how many notifications Expo took, how many failed, how many tokens were deleted
  // because Apple no longer knows them, and the time spent, also when nothing was sent. Counts only, never a token, a ticket,
  // a name, a group or a line.
  pushAction?: PushAction | null;
  pushSent?: number;
  pushFailed?: number;
  pushRemoved?: number;
  pushMs?: number;
};

// The first 8 hex characters of SHA-256(value): enough to follow one user through the logs, not to find them.
export async function shortHash(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest).slice(0, 4), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function writeLog(line: LogLine): void {
  console.log(JSON.stringify(line));
}

// A log line with every field empty, for a function that has only a few to say (delete-entry, step 29b). The LogLine type above
// is the allow-list: a field that is not in it cannot be logged. process-entry and confirm-scripture build their own lines.
export function blankLogLine(fields: Pick<LogLine, "requestId" | "status"> & Partial<LogLine>): LogLine {
  const { requestId, status, ...rest } = fields;
  return {
    requestId,
    status,
    code: null,
    reason: null,
    inputType: null,
    user: null,
    authMs: 0,
    dbMs: 0,
    geminiMs: 0,
    totalMs: 0,
    attempts: 0,
    fallbackAttempts: 0,
    model: null,
    promptVersion: null,
    tokensIn: null,
    tokensOut: null,
    tokensThought: null,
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
    billingEvent: null,
    account: null,
    accountEntries: null,
    accountFiles: null,
    accountLeftOut: null,
    accountBytes: null,
    accountApple: null,
    grounding: null,
    prayerVoice: null,
    validationLine: null,
    affirmationVerses: null,
    ...rest,
  };
}
