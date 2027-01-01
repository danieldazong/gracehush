export type AuthErrorCode =
  "INVALID_EMAIL" | "INVALID_CODE" | "CANCELLED" | "NETWORK" | "RATE_LIMITED" | "NOT_SUPPORTED" | "UNKNOWN";
export type AuthResult = { ok: true } | { ok: false; code: AuthErrorCode; message: string };

// "undetermined" also covers a permission that can still be asked (see services/permissions.ts).
export type PermissionResult = "granted" | "denied" | "undetermined";

export type TimeSlot = "morning" | "afternoon" | "evening";
export type InputType = "text" | "audio";
export type SubscriptionTier = "free" | "trial" | "pro";
// "prayer" (prompt 42): a saved prayer, the person's words and no reflection.
export type ProcessingStatus = "pending" | "uploading" | "processing" | "ready" | "failed" | "prayer";
export type EmotionKey = "anxious" | "weary" | "grateful" | "grieving" | "hopeful";
export type AmbientSound = "off" | "soft-rain" | "gentle-piano" | "morning-birds";
// Where a new person heard about GraceHush (2026-11-20, onboarding's second step), or "skipped".
export type AcquisitionSource =
  | "tiktok"
  | "instagram"
  | "facebook"
  | "youtube"
  | "google"
  | "app_store"
  | "friend_family"
  | "church"
  | "other"
  | "skipped";
// A sound that has a file to loop (step 27): every choice but "off".
export type AmbientLoop = Exclude<AmbientSound, "off">;
export type PrayerCategory =
  "FAMILY & HEALING" | "VOCATION & CALLING" | "INNER PEACE" | "RELATIONSHIPS" | "PROVISION" | "GUIDANCE";

// Used by every repository write added in steps 14, 15, 17, 25 and 29.
export type RepoResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: "NOT_FOUND" | "INVALID" | "NETWORK" | "UNAUTHORIZED" | "UNKNOWN";
      message: string;
    };

// App models. Plain JSON (step 24 caches them as JSON): ISO strings for dates, null instead of
// undefined, and no Date, Map or function values.

export interface UserProfile {
  id: string;
  createdAt: string;
  subscriptionTier: SubscriptionTier;
  reminders: Record<TimeSlot, string>; // "HH:mm", 24-hour
  timezone: string;
  ambientSound: AmbientSound;
  ambientVolume: number; // 0–1
  affirmationsEnabled: boolean;
  // The Bible translation the person reads in (prompt 43b), chosen in the Bible tab: the BSB by default.
  bibleTranslation: BibleTranslation;
}

// What updateProfile can change (step 15). The reminder times are not here: they live in the onboarding store,
// and the profile sync (step 17) keeps them in step with users_profile.
export type ProfilePatch = Partial<
  Pick<UserProfile, "affirmationsEnabled" | "ambientSound" | "ambientVolume" | "bibleTranslation">
>;

// The four public-domain translations GraceHush keeps in its own storage (prompt 43b): the Berean Standard Bible (the default,
// and always in a heavy moment), the King James Version, the World English Bible and the American Standard Version of 1901.
// The codes in order are BIBLE_TRANSLATIONS (src/constants/app.ts). Same as the server's copy (contractParity.ts).
export type BibleTranslation = "BSB" | "KJV" | "WEB" | "ASV";

// A passage, in the translation it was made in (prompt 43b: chosen in the BSB, shown in the person's translation, and kept as
// made; every reflection before 1.6 is the BSB).
export interface Scripture {
  reference: string; // e.g. "Philippians 4:6–7"
  text: string | null; // null unless verified
  translation: BibleTranslation;
  verified: boolean;
}

export interface Devotional {
  title: string;
  validation: string | null; // the first line on the Reflection screen (step 36), written from the entry; null before it
  script: string; // plain text, paragraphs separated by a blank line
  closingPrayer: string | null; // stored without the final "Amen" (step 11 shows it)
  audioPath: string | null; // a storage path, never a URL
  durationMs: number | null;
}

// Step 37: the verse an affirmation carries, its reference and its exact text, read from the Bible by the server, in the
// translation it was made in (prompt 43b; the BSB before 1.6). A notification shows it under the headline.
export interface AffirmationVerse {
  reference: string;
  text: string;
  translation: BibleTranslation;
}

export interface Affirmation {
  id: string;
  entryId: string;
  // The lock-screen slot it carries, or null for an affirmation added beyond the first three (2026-11-09): the three slotted
  // ones are the notifications, and a new one may take a slot over when it fits that time of day better.
  slot: TimeSlot | null;
  // Its place among the reflection's affirmations, 1 to 10 (AFFIRMATION_LIMIT): the order the cards are shown in.
  position: number;
  headline: string;
  text: string;
  isFavorite: boolean;
  // Null for an affirmation saved before step 37, or one whose verse could not be found.
  verse: AffirmationVerse | null;
}

// What the affirmation notifications are made from (step 28): the newest finished reflection on the phone and, when it is not
// a crisis entry, its affirmations (a crisis entry has none).
// Today's word (2026-11-17): the affirmation the last reminder carried, from the Word Deck's calendar, with the reflection it is
// from (null when the phone no longer holds it) and the slot it was delivered at, which is not always its own.
export type CurrentWord = {
  affirmation: Affirmation;
  entry: JournalEntry | null;
  slot: TimeSlot;
  fireAt: number;
};

// The tabs of Reflection's carousel. A notification opens Reflection on "affirmations" (step 28).
export type ReflectionTab = "devotional" | "affirmations" | "prayer";

export interface Prayer {
  id: string; // the journal entry id: a prayer lives on its entry
  title: string;
  category: PrayerCategory | null;
  summary: string;
  scriptureReference: string | null;
  // The prayer's date (prompt 42): when it was saved (prayed_at), or the entry's created_at for a reflection tracked before 1.1.
  createdAt: string;
  isAnswered: boolean;
  answeredAt: string | null;
  answeredNote: string | null;
}

// Prompt 42: where a prayer on the Prayers list stands. From the server: "saved" (the person's words and no reflection),
// "reflecting" (its reflection is being written) or "reflected" (it has one). From this phone's outbox: "waiting" (not sent, or
// sent and not answered yet) or "failed" (refused for a reason only the person can fix).
export type PrayerStage = "saved" | "reflecting" | "reflected" | "waiting" | "failed";

// Today's card of an entry of the person's own with no reflection (prompt 44): a Prayers card, with where the entry stands on
// Prayers: a prayer request, an answered prayer, or on no list (null).
export type EntryMark = "request" | "answered" | null;
export type ListedEntry = ListedPrayer & { mark: EntryMark };

// A card of the Prayers list (prompt 42): the prayer, with what the card shows beside it. App-only: the contract's Prayer is
// unchanged. A prayer still on this phone has its client id as `id`, an edit waiting on this phone the saved prayer's id.
export type ListedPrayer = Prayer & {
  // The id this phone gave it: "Reflect on this" and an edit send it. Null only for an entry that never had one.
  clientEntryId: string | null;
  // The person's own words, on up to three lines; "" for a spoken prayer whose words are not known yet.
  words: string;
  inputType: InputType;
  stage: PrayerStage;
  // A prayer of the person's own (it has its day, or waits on this phone), not a reflection marked as one: its name is shown
  // only when it has one, and the words come first without one.
  own: boolean;
};

// What marking a prayer answered needs (step 14). `answeredDate` is a local calendar day, "YYYY-MM-DD".
export type MarkAnsweredInput = {
  prayerId: string;
  answeredDate: string;
  note: string | null;
};

// The help line a heavy moment shows (2026-11-11), chosen by the server's screening: the 988 line (crisis), the domestic
// violence line with 911 (abuse), 988 with 911 (harm_others) or 911 first (emergency). Outside the US the app shows a helpline
// directory and the local emergency number instead (src/utils/region.ts). Same as the server's copy (contractParity.ts).
export type HelpKind = "crisis" | "abuse" | "harm_others" | "emergency";

// scripture and devotional are null for pending, uploading, processing, failed and prayer entries, and for a heavy moment saved
// before 2026-11-08, which holds only the person's words. prayer is null unless the entry is a tracked or answered prayer that is
// ready, saved as a prayer, or a prayer whose reflection is being written (prompt 42).
export interface JournalEntry {
  id: string;
  clientEntryId: string | null;
  createdAt: string;
  updatedAt: string;
  // When the prayer was saved (prompt 42), null on an entry that was never a prayer. A reflection made from a prayer keeps it,
  // and its createdAt is the moment the reflection was made.
  prayedAt: string | null;
  // The entry's name (prompt 44): prayer_title on an entry of the person's own (one with its day), on Prayers or not; null on a
  // reflection, whose prayer title is the model's and travels in `prayer`.
  name: string | null;
  inputType: InputType;
  transcript: string | null; // null while an audio entry has not been transcribed
  dominantEmotion: string | null; // raw lowercase AI string; null for crisis and unfinished entries
  status: ProcessingStatus;
  isCrisis: boolean;
  // The help line under a heavy moment: null for every other entry ("crisis" for one saved before 2026-11-11).
  helpLine: HelpKind | null;
  scripture: Scripture | null;
  devotional: Devotional | null;
  prayer: Prayer | null;
  failureCode: StoredErrorCode | null;
  isLocalOnly: boolean;
}

export interface PlanUsage {
  tier: SubscriptionTier;
  used: number;
  limit: number | null; // null for unlimited
  resetsAt: string;
}

// The paywall (step 16). Shaped like RevenueCat's package and product so step 30 maps the SDK one to one:
// `id` is the package identifier, `priceString` is the store's localized price and `price` is only for sums.
export type PackageKind = "annual" | "monthly";
export type IntroOffer = { kind: "free_trial"; periodDays: number };
export type PlanPackage = {
  id: string;
  kind: PackageKind;
  productId: string;
  priceString: string;
  price: number;
  currencyCode: string;
  periodLabel: "year" | "month";
  pricePerMonthString: string | null; // the SDK's own per-month string, when it has one
  introOffer: IntroOffer | null;
};
export type Offering = { id: string; packages: PlanPackage[] };

export type PurchaseErrorCode = "CANCELLED" | "PENDING" | "NETWORK" | "NOT_ALLOWED" | "ALREADY_OWNED" | "UNKNOWN";
// What RevenueCat says about a trial the account is in (2026-11-18): when it ends (milliseconds), and whether it turns into a paid
// plan. A trial cancelled in the store stays active until its end, with willRenew false.
export type TrialStatus = { endsAt: number; willRenew: boolean };
// trialEndsAt is set only by a trial purchase: the trial's end, which the trial-end reminder is planned from.
export type PurchaseResult =
  | { ok: true; tier: "trial" | "pro"; trialEndsAt?: number | null }
  | { ok: false; code: PurchaseErrorCode; message: string };
export type RestoreResult =
  { ok: true; restored: boolean; tier: SubscriptionTier } | { ok: false; code: "NETWORK" | "UNKNOWN"; message: string };

// Keep in sync with supabase/functions/process-entry/contracts.ts (step 19)
export type AudioMimeType = "audio/mp4" | "audio/m4a" | "audio/x-m4a" | "audio/aac";

// What a request makes (prompt 42). No kind is a 1.0 app: today's reflection, the model's tracking of a prayer included.
// "reflection" is an entry from 1.1 (never tracked by the server), "prayer" saves or edits a prayer of the person's own, and
// "reflect" makes a reflection from a saved prayer, whose words are read from its row.
export type EntryKind = "reflection" | "prayer";
// Where an entry of the person's own was saved from (prompt 44, one entry, two views): from the Prayers tab it is a prayer
// request by the person's choice; from Today the server's one question decides. Absent means Prayers (a 1.1 phone before prompt
// 44). Only with `kind: "prayer"`.
export type EntryOrigin = "today" | "prayers";
export type ProcessEntryRequest =
  | {
      clientEntryId: string;
      inputType: "text";
      text: string;
      kind?: EntryKind;
      name?: string | null;
      origin?: EntryOrigin;
    }
  | {
      clientEntryId: string;
      inputType: "audio";
      audioPath: string;
      durationMs: number;
      mimeType: AudioMimeType;
      kind?: EntryKind;
      name?: string | null;
      origin?: EntryOrigin;
    }
  | { clientEntryId: string; kind: "reflect" };

// HTTP statuses for these are defined in step 19.
export type ProcessEntryErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "LIMIT_REACHED" // opens the Paywall (step 22)
  | "METHOD_NOT_ALLOWED"
  | "ALREADY_PROCESSING"
  | "PAYLOAD_TOO_LARGE"
  | "TOO_SHORT"
  | "AUDIO_NOT_FOUND"
  | "NO_SPEECH"
  | "RATE_LIMITED"
  | "INTERNAL"
  | "AI_UNAVAILABLE"
  // Prompt 42: "reflect" on a row that is not this person's saved prayer.
  | "NOT_FOUND";

// What `error_code` can hold. TTS_FAILED is stored only: the entry is still ready as text (step 22).
export type StoredErrorCode = ProcessEntryErrorCode | "TTS_FAILED";

export interface ProcessEntryError {
  error: { code: ProcessEntryErrorCode; message: string; requestId: string };
}

// The 402 body (step 22): the usual error, the entry that was saved, and the numbers the Paywall needs. `used` is the real
// count and can be higher than `limit` (a person who was Pro earlier in the week and then lapsed), so a screen that shows
// it shows the smaller of the two.
export interface LimitUsage {
  used: number;
  limit: number;
  resetsAt: string; // ISO 8601: the start of next week on the person's clock
}
export interface ProcessEntryLimitError {
  error: { code: "LIMIT_REACHED"; message: string; requestId: string };
  entryId: string;
  usage: LimitUsage;
}

// A crisis entry comes back with `affirmations: []`. A devotional's `audioPath` and `durationMs` are a path and a number:
// the function returns and stores no link (step 22), and the app asks Supabase for a short-lived link of its own to download
// the file once (step 26).
export type ProcessEntryResponse = {
  entry: JournalEntry;
  affirmations: Affirmation[];
};

// add-affirmation (2026-11-09): one more affirmation for a finished reflection, up to AFFIRMATION_LIMIT (10) in all. The
// answer is every affirmation of the reflection as it now stands, in position order: the new one, and the slot a lock-screen
// affirmation may have lost to it. AFFIRMATION_LIMIT is a reflection that already has all ten; NOT_FOUND another person's
// entry or one that does not exist; ALREADY_PROCESSING a reflection still being made (or two requests at once).
export type AddAffirmationRequest = { entryId: string };
export type AddAffirmationResponse = { affirmations: Affirmation[] };
export type AddAffirmationErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "ALREADY_PROCESSING"
  | "AFFIRMATION_LIMIT"
  | "METHOD_NOT_ALLOWED"
  | "AI_UNAVAILABLE"
  | "INTERNAL";
export interface AddAffirmationError {
  error: { code: AddAffirmationErrorCode; message: string; requestId: string };
}

// confirm-scripture (step 20): asked again for the passage of a reflection whose text could not be read when it was made.
// The answer is the entry's passage as it now stands: verified with its text, still unverified, or null when the entry has
// none (a crisis entry, one still being prepared, or a reference that turned out not to exist). Step 25 calls it.
export type ConfirmScriptureRequest = { entryId: string };
export type ConfirmScriptureResponse = { scripture: Scripture | null };
export type ConfirmScriptureErrorCode =
  "INVALID_REQUEST" | "UNAUTHORIZED" | "NOT_FOUND" | "METHOD_NOT_ALLOWED" | "INTERNAL";
export interface ConfirmScriptureError {
  error: {
    code: ConfirmScriptureErrorCode;
    message: string;
    requestId: string;
  };
}

// delete-entry (step 29b): deletes one reflection for good: its recording, its devotional audio, its affirmations and the row.
// NOT_FOUND means it is already gone (or never was this person's): the app counts that as deleted. ALREADY_PROCESSING is a
// reflection that a request is still making.
export type DeleteEntryRequest = { entryId: string };
export type DeleteEntryResponse = { deleted: true };
export type DeleteEntryErrorCode =
  "INVALID_REQUEST" | "UNAUTHORIZED" | "NOT_FOUND" | "METHOD_NOT_ALLOWED" | "ALREADY_PROCESSING" | "INTERNAL";
export interface DeleteEntryError {
  error: { code: DeleteEntryErrorCode; message: string; requestId: string };
}

// sync-subscription (step 30): the server re-reads the caller's RevenueCat customer and writes the plan on their profile, then
// answers it. The app calls it after a purchase or a restore, and when its plan and the server's differ; the body is ignored.
// NOT_FOUND is a caller with no profile yet; BILLING_UNAVAILABLE is RevenueCat that could not be read (the plan stays as it was).
export type SyncSubscriptionResponse = {
  tier: SubscriptionTier;
  expiresAt: string | null;
};
export type SyncSubscriptionErrorCode =
  "UNAUTHORIZED" | "METHOD_NOT_ALLOWED" | "NOT_FOUND" | "BILLING_UNAVAILABLE" | "INTERNAL";
export interface SyncSubscriptionError {
  error: {
    code: SyncSubscriptionErrorCode;
    message: string;
    requestId: string;
  };
}

// export-data (step 31): a ZIP of everything the person has (a README, the data as JSON, the journal as Markdown, and their audio
// while it fits), kept in the private exports bucket, and a link to it that lives one hour. `partial` is an export that left
// audio out (the README lists it); `reused` is the same ZIP handed back again within ten minutes. The body is ignored.
export type ExportDataResponse = {
  url: string;
  expiresAt: string;
  partial: boolean;
  reused: boolean;
  sizeBytes: number;
};
export type ExportDataErrorCode = "UNAUTHORIZED" | "METHOD_NOT_ALLOWED" | "INTERNAL";
export interface ExportDataError {
  error: { code: ExportDataErrorCode; message: string; requestId: string };
}

// delete-account (step 31): deletes the caller's account for good: their files, their rows, their RevenueCat customer and their
// Clerk user. The body must be { confirm: "DELETE" }, with Apple's one-time code beside it when the person signed in with Apple
// (step 35: it lets the server end Gracehush's access to their Sign in with Apple, and no code or a bad one never stops a deletion).
// DELETE_INCOMPLETE is a step that failed: what was done stays done, and the same request sent again continues.
export type DeleteAccountRequest = {
  confirm: "DELETE";
  appleAuthorizationCode?: string;
};
export type DeleteAccountResponse = { deleted: true };
export type DeleteAccountErrorCode =
  "INVALID_REQUEST" | "UNAUTHORIZED" | "METHOD_NOT_ALLOWED" | "DELETE_INCOMPLETE" | "INTERNAL";
export interface DeleteAccountError {
  error: { code: DeleteAccountErrorCode; message: string; requestId: string };
}

// ---- Scholar (step 38): scholar-turn and scholar-speak --------------------------------------------------------------------
// The app's copy of the server's contract (supabase/functions/process-entry/contracts.ts); src/types/contractParity.ts makes any
// difference between the two a type error.

// A typed message's words, or a spoken message's length (its recording is read from storage, never sent in a body).
export type ScholarInput = { type: "text"; text: string } | { type: "audio"; durationMs: number };

export type ScholarTurnRequest = {
  conversationId: string; // a lowercase UUID v4 made on the phone
  messageId: string; // the same, one per message; a retry reuses it
  input: ScholarInput;
  entryId?: string; // only when the conversation is opened from a reflection
  region?: string; // the phone's region, two capital letters ("US"); the US when missing. Chooses the emergency number.
};

// An answer's blocks, in the order they are drawn: the lead passage, the text, the supporting passage, the prayer.
export type ScholarBlock =
  | { type: "text"; text: string } // paragraphs separated by a blank line
  | { type: "passage"; scripture: Scripture } // always verified; its translation as saved (a card before 1.6 is the BSB)
  | { type: "prayer"; text: string }; // without "Amen": the app adds it

export type ScholarRole = "user" | "scholar";
export type ScholarMessageStatus = "pending" | "ready" | "failed";

export interface ScholarMessage {
  id: string;
  conversationId: string;
  role: ScholarRole;
  replyTo: string | null;
  inputType: "text" | "audio" | null;
  status: ScholarMessageStatus;
  errorCode: string | null;
  blocks: ScholarBlock[];
  isHeavy: boolean;
  // The help line under an answer to a flagged message and under the written fallback; null otherwise.
  helpLine: HelpKind | null;
  // A welcome (scholar-v3): the answer to a greeting, or to an opening that says nothing of what the person needs. The app
  // shows the situations' chips under it. False for every other message, and in a heavy conversation.
  welcome: boolean;
  // A goodbye (scholar-v5): the answer to a message that says the person is finished for now. A live talk ends by itself once
  // it has been spoken. False for every other message, and in a heavy conversation.
  farewell: boolean;
  createdAt: string;
}

export interface ScholarConversation {
  id: string;
  entryId: string | null;
  title: string | null;
  isHeavy: boolean;
  lastMessageAt: string;
  createdAt: string;
}

// What `usage` counts (2026-11-18). "credits": a Pro account's window, what is used and left of its allowance and when it renews
// (resetsAt null until a spend starts a window). "scholar_plan", "listen_plan" and "talk_plan": Scholar is not part of this
// account's plan (no numbers; for a free trial, resetsAt is the day its Pro plan begins). "talk_month": a live talk's own time a
// calendar month (step 39). "free" (2026-11-20): an account that is not Pro, in its one free conversation: how many of its free
// messages are answered and left (resetsAt null: they do not renew).
export type ScholarUsageKind = "credits" | "free" | "scholar_plan" | "listen_plan" | "talk_plan" | "talk_month";

export interface ScholarUsage {
  kind: ScholarUsageKind;
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string | null;
}

export type ScholarTurnResponse = {
  conversation: ScholarConversation;
  message: ScholarMessage; // the person's, with the transcript for a spoken one
  answer: ScholarMessage; // role "scholar"
  usage: ScholarUsage | null; // null in a heavy conversation
};

export type ScholarTurnErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "LIMIT_REACHED"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "ALREADY_PROCESSING"
  | "PAYLOAD_TOO_LARGE"
  | "AUDIO_NOT_FOUND"
  | "NO_SPEECH"
  | "RATE_LIMITED"
  | "AI_UNAVAILABLE"
  | "SCHOLAR_UNAVAILABLE"
  | "SCHOLAR_ADULTS_ONLY"
  | "INTERNAL";
export interface ScholarTurnError {
  error: { code: ScholarTurnErrorCode; message: string; requestId: string };
}
// The 402 (after a clear screening only): the day's numbers beside `error`.
export interface ScholarLimitError {
  error: { code: "LIMIT_REACHED"; message: string; requestId: string };
  usage: ScholarUsage;
}

// `voice` (2026-11-19): one of the eight voices of a live talk, to read the part in (the app sends it only once the person has
// allowed ElevenLabs); with none, the devotional's Google voice reads it.
export type ScholarSpeakRequest = {
  messageId: string;
  part: number;
  region?: string;
  voice?: string;
};
export type ScholarSpeakResponse = {
  part: number;
  parts: number;
  audioBase64: string;
  durationMs: number;
};
export type ScholarSpeakErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "LIMIT_REACHED"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "AI_UNAVAILABLE"
  | "INTERNAL";
export interface ScholarSpeakError {
  error: { code: ScholarSpeakErrorCode; message: string; requestId: string };
}

// ---- Live talk (step 39): scholar-voice-start and scholar-voice-end ---------------------------------------------------------
// The app's copy; the server's is in supabase/functions/process-entry/contracts.ts, and contractParity.ts compares the two.
// A talk belongs to a conversation, and each of its turns is saved as that conversation's messages. ElevenLabs hears and speaks:
// the phone connects to it with `conversationToken` and hands it `session`, which the server signed and only the server can read
// as the talk's owner. Every limit number comes from the server.

// What a person may still talk: this talk's own cap and what is left of the month, in seconds, and when the month's time
// returns. Both numbers are null in a heavy conversation, which is never counted and never cut.
export type ScholarVoiceLimits = {
  talkSeconds: number | null;
  monthSecondsLeft: number | null;
  resetsAt: string;
};

// Whether the phone may make Scholar's wordless "mm" while the person talks (2026-11-26, the server's switch
// SCHOLAR_TALK_HUM): never, from the person's second turn, or from their first. Always "off" in a heavy conversation.
export type ScholarTalkHum = "off" | "second_turn" | "first_turn";

export type ScholarVoiceStartRequest = {
  conversationId: string; // a lowercase UUID v4 made on the phone, as for a message
  entryId?: string; // only when the conversation is opened from a reflection
  voice: string; // one of Scholar's eight voice keys; one the server does not know becomes the default
  region?: string; // the phone's region, two letters; the US when missing
};
export type ScholarVoiceStartResponse = {
  talkId: string;
  conversationId: string; // the conversation the talk's turns are saved in (a reflection's existing one wins)
  conversationToken: string; // ElevenLabs' one-time token for this talk
  session: string; // passed to ElevenLabs as the custom LLM extra body, unchanged
  voice: string; // the voice the talk uses
  heavy: boolean;
  limits: ScholarVoiceLimits;
  hum?: ScholarTalkHum; // always sent since 2026-11-26; a server before it sends none, which the phone reads as "off"
};
export type ScholarVoiceStartErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "LIMIT_REACHED"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "AI_UNAVAILABLE"
  | "SCHOLAR_UNAVAILABLE"
  | "SCHOLAR_ADULTS_ONLY"
  | "INTERNAL";
export interface ScholarVoiceStartError {
  error: {
    code: ScholarVoiceStartErrorCode;
    message: string;
    requestId: string;
  };
}
// The 402: a free account (talk_plan), or the month's talk time used up (talk_month, with when it returns).
export interface ScholarVoiceLimitError {
  error: { code: "LIMIT_REACHED"; message: string; requestId: string };
  usage: ScholarUsage;
}

export type ScholarVoiceEndRequest = { talkId: string };
export type ScholarVoiceEndResponse = { limits: ScholarVoiceLimits };
export type ScholarVoiceEndErrorCode =
  "INVALID_REQUEST" | "UNAUTHORIZED" | "NOT_FOUND" | "METHOD_NOT_ALLOWED" | "INTERNAL";
export interface ScholarVoiceEndError {
  error: { code: ScholarVoiceEndErrorCode; message: string; requestId: string };
}

// read-bible (prompt 43): one chapter for the Bible tab, as the server read it from GraceHush's own copy of the translation
// (prompt 43b, the private bible-text bucket): the headings, the paragraph breaks and the verses, in order (a poetic verse's
// lines are split by "\n"). Asked by book and chapter, or by a reflection's stored reference ("Philippians 4:6–7"), which the
// server parses; then `highlight` holds the passage's verses (null for a whole chapter). `translation` asks for one of the
// four (absent: the BSB, as every build before 1.6 asks); the answer says which it served, the BSB while the server's switch is
// off, and `translations` lists the ones the server offers (the four, or the BSB alone). INVALID_REQUEST: an unknown
// translation among others. NOT_FOUND: no such book or chapter. BIBLE_UNAVAILABLE: the book could not be read.
export type ReadBibleRequest =
  & ({ bookId: string; chapter: number } | { reference: string })
  & { translation?: BibleTranslation };
export type BibleBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph" }
  | { type: "verse"; number: number; text: string; poetic: boolean };
export interface ReadBibleResponse {
  bookId: string;
  bookName: string;
  chapter: number;
  chapters: number; // in this book
  blocks: BibleBlock[];
  highlight: { start: number; end: number } | null; // the verses of a reference, when one was asked for
  translation: BibleTranslation; // the translation served
  translations: BibleTranslation[]; // the translations the server offers now
}
export type ReadBibleErrorCode =
  "INVALID_REQUEST" | "UNAUTHORIZED" | "NOT_FOUND" | "METHOD_NOT_ALLOWED" | "BIBLE_UNAVAILABLE" | "INTERNAL";
export interface ReadBibleError {
  error: { code: ReadBibleErrorCode; message: string; requestId: string };
}

// read-bible, the whole Bible (prompt 53): a link to each of the 66 book files of one translation in the private bible-text
// bucket, in the Bible's order, so the phone can keep it all. `whole` stands alone but for `translation` (beside a book, a
// chapter or a reference it is INVALID_REQUEST). `version` is the file's own mark in Storage (its ETag), which changes when its
// words change; `url` is good for an hour. BIBLE_UNAVAILABLE: a book is missing, or the links could not be made.
export interface WholeBibleRequest {
  whole: true;
  translation?: BibleTranslation;
}
export interface WholeBibleResponse {
  translation: BibleTranslation; // the translation served, as for a chapter
  translations: BibleTranslation[];
  books: { bookId: string; version: string; url: string }[];
}

// read-plan (prompt 45): one reading plan of the catalog, as the server read and checked its file. Every day with its
// calendar place (the guide's: day 1 is January 1, no February 29, a year only in a multi-year plan; a short plan's day has
// none, prompt 54), its title parts and its readings in order; a reading is a whole chapter (verses null) or a verse range.
// `version` is the first 16 hex characters of the file's SHA-256: the app asks again when it changes. NOT_FOUND: a plan the
// catalog does not have. PLAN_UNAVAILABLE: the file is missing or did not pass its checks.
export interface ReadPlanRequest {
  planId: string;
}
export type PlanSlot = "old_testament" | "new_testament" | "psalms" | "proverbs";
export interface PlanReading {
  slot: PlanSlot;
  label: string;
  book: string;
  chapter: number;
  verses: [number, number] | null;
}
export interface PlanDay {
  day: number;
  year: number | null;
  // Null for a short plan (prompt 54), whose days have no date.
  month: number | null;
  dayOfMonth: number | null;
  summary: string | null;
  era: string | null;
  secondSlot: "new_testament" | "psalms" | "proverbs" | null;
  oldTestament: string | null;
  second: string | null;
  readings: PlanReading[];
}
export interface ReadPlanResponse {
  planId: string;
  version: string;
  totalDays: number;
  eras: { name: string; firstDay: number }[] | null;
  days: PlanDay[];
}
export type ReadPlanErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "PLAN_UNAVAILABLE"
  | "INTERNAL";
export interface ReadPlanError {
  error: { code: ReadPlanErrorCode; message: string; requestId: string };
}

// read-bible-audio (prompt 46): one part of the speech of one reading of a plan's day, for "Listen". The reading is named by
// its place in the plan (the plan, the day as the plan file counts it, the position as the ticks count it), never by a verse
// range, so only the plans' own readings are ever spoken. The answer is a signed link to the part in the private bible-audio
// bucket, with the part's length and the whole reading's estimated length. `translation` asks for one of the four (absent: the
// BSB, prompt 43b); the answer says which it served. AUDIO_OFF: the server's switch is off. PLAN_UNAVAILABLE: as read-plan.
// BIBLE_UNAVAILABLE: the book could not be read. SPEECH_UNAVAILABLE: the voice could not read the part. NOT_FOUND: a plan, a
// day, a position or a part the plan does not have. INVALID_REQUEST: an unknown translation among others.
//
// Since prompt 51 it also reads the verse of the day aloud, asked for by its place and never by a date. Only the calendar's own
// 370 passages are spoken (anything else is NOT_FOUND), and one is always a single part, so it is answered as part 1 of 1.
//
// The guided prayer of the day (prompt 58) is asked for in two steps, by its verse's place and never by a date. First its words
// (GuidedPrayerRequest): the moments in the order they are heard, what is said, where the verse comes and how long each silence lasts, with
// the version of the file they are from. Then its sound, one spoken part at a time, answered as a reading's part, with the version whose
// words the phone shows. AUDIO_OFF: the prayers' own switch is off. NOT_FOUND: a passage with no prayer, or another version by now.
export type ReadBibleAudioRequest =
  | {
      planId: string;
      day: number; // 1-based, as the plan file counts
      position: number; // 0-based, as the ticks count
      part: number; // 1-based
      translation?: BibleTranslation;
    }
  | {
      // A whole chapter, by its book and number (the Bible tab's Listen, 2026-12-28): never a range.
      chapter: { book: string; chapter: number };
      part: number; // 1-based
      translation?: BibleTranslation;
    }
  | {
      verseOfDay: { book: string; chapter: number; first: number; last: number };
      translation?: BibleTranslation;
    }
  | {
      guidedPrayer: { book: string; chapter: number; first: number; last: number };
      version: string;
      part: number; // as the moments name it; the verse is one of them
      translation?: BibleTranslation; // for the verse alone
    };
export type GuidedPrayerMoment =
  | { kind: "words"; part: number; text: string }
  | { kind: "verse"; part: number } // its words come from the chapter the phone reads
  | { kind: "quiet"; ms: number };
export interface GuidedPrayerRequest {
  guidedPrayer: { book: string; chapter: number; first: number; last: number };
}
export interface GuidedPrayerResponse {
  version: string; // the first 16 hex characters of SHA-256 over the prayer's file
  moments: GuidedPrayerMoment[]; // in the order they are heard
}
export interface ReadBibleAudioResponse {
  part: number;
  parts: number;
  url: string; // a signed link to the part in bible-audio, valid for 300 seconds
  durationMs: number; // the part's length
  readingMs: number; // the whole reading's length, estimated from this part's speed
  voice: "google"; // the devotional's voice (the narrators' recordings were removed in prompt 43b)
  translation: BibleTranslation; // the translation served
}
export type ReadBibleAudioErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "AUDIO_OFF"
  | "PLAN_UNAVAILABLE"
  | "BIBLE_UNAVAILABLE"
  | "SPEECH_UNAVAILABLE"
  | "INTERNAL";
export interface ReadBibleAudioError {
  error: { code: ReadBibleAudioErrorCode; message: string; requestId: string };
}

// reading-group (prompt 47): private reading groups, one function with actions, POST only. `status` says whether groups are
// open (the server's switch). A name (a group's, or the person's name in groups) is screened like an entry, then checked for
// kindness, before anything is written: a heavy one answers { heavy: true, helpKind } and saves nothing; a refused one answers
// { refused: true }. A journey in an answer is the person's journey on the group's plan as the server now holds it. A preview
// names the group, its plan and its member count, and the group's id only to a person already in it. GROUPS_OFF: the switch is
// off. BARRED: GraceHush barred the person from every group. INVITE_INVALID: no group has the code, or the person was removed
// from it. GROUP_FULL: the group has 50 members. JOURNEY_IN_GROUP and PLAN_LIMIT: Decision 4's refusals.
// NOT_MEMBER: the person is no longer in the group. NOT_FOUND: no such group or journey, or not one the person may change.
// RATE_LIMITED: the day's limit of groups created or joined. AI_UNAVAILABLE: the screening or the kindness check gave no answer.
// Prompt 48: `sharing` answers the person's four switches in the group, and `set-sharing` writes any of them and answers the
// four (a fact whose switch goes off is cleared in the same write). `progress` keeps the facts whose switch is on and ignores the
// others: finishedOn is the phone's own date when today's day of the plan is complete (else null), daysRead the days read on the
// plan's page. `encourage` sends one of three fixed lines to a member: ENCOURAGED_RECENTLY for a second one to the same member
// within 24 hours, NOT_WELCOME to a member who turned encouragement off, and NOT_FOUND for a block either way, yourself or a
// member who is not in the group, so a block is never told.
// Prompt 50 (groups anyone can find): a second server switch; `status` answers `discoverable` only while both are on, and
// every action of this step answers GROUPS_OFF otherwise. A leader may make their group discoverable (`create`'s listing
// fields, or `set-listing`), joined by request ("request") or at once ("anyone"); a private group is invitation only. A
// description (1 to 200 characters, a discoverable group's alone) is screened with the names, refused with a link (LINK) and
// checked for kindness; `set-listing` screens it only when it changed, and an empty one clears it. ACCOUNT_TOO_NEW: the
// leader's account is under 7 days old. LISTING_REFUSED: GraceHush upheld a report about them. `find` answers 20 discoverable
// groups at a time, the most recent post first, by order or by part of the name (2 to 40 characters), with what a stranger
// may see and nothing else. `preview` and `join` by a group's id (`join` only for "anyone") and `ask` (a "request" group)
// answer NOT_TAKING_MEMBERS when the group is not open to the person (private, reported, a block either way, removed, or a
// request declined in the last 30 days); `ask` answers { groupId } to a member, and RATE_LIMITED after 10 requests in 24
// hours. `requests` and `answer` are the leader's: a welcome puts the person in on their own day, or answers
// { lapsed: true } when they can no longer join; GROUP_FULL leaves the request waiting.
// Prompt 50c: `set-approval` is the leader's switch "Approve posts first" (group-post's `waiting` and `answer-post`); it goes off by
// itself when the lead passes on.
export type GroupEncouragementLine = "keep_going" | "praying" | "together";
export type GroupVisibility = "private" | "discoverable";
export type DiscoverableJoinRule = "request" | "anyone";
export type GroupJoinRule = "invite" | DiscoverableJoinRule;
export type GroupRequestState = "waiting" | "declined";
export type GroupFindArrangement = "traditional" | "chronological" | "balanced";
export type ReadingGroupRequest =
  | { action: "status" }
  | {
    action: "create";
    name: string;
    displayName: string;
    planId: string;
    startsOn: string;
    visibility?: GroupVisibility;
    joinRule?: DiscoverableJoinRule;
    description?: string;
  }
  | {
    action: "create";
    name: string;
    displayName: string;
    journeyId: string;
    visibility?: GroupVisibility;
    joinRule?: DiscoverableJoinRule;
    description?: string;
  }
  | { action: "preview"; code: string }
  | { action: "preview"; groupId: string }
  | { action: "join"; code: string; displayName: string; today: string }
  | { action: "join"; groupId: string; displayName: string; today: string }
  | { action: "leave"; groupId: string; stop?: boolean }
  | { action: "remove"; groupId: string; userId: string }
  | { action: "hand-over"; groupId: string; userId: string }
  | { action: "new-code"; groupId: string }
  | { action: "rename"; groupId: string; name: string }
  | { action: "delete"; groupId: string }
  | { action: "set-name"; displayName: string }
  | { action: "refresh-picture" }
  | { action: "sharing"; groupId: string }
  | {
    action: "set-sharing";
    groupId: string;
    shareFinishedDays?: boolean;
    shareProgress?: boolean;
    welcomeEncouragement?: boolean;
    notificationsOn?: boolean;
  }
  | { action: "progress"; groupId: string; finishedOn: string | null; daysRead: number }
  | { action: "encourage"; groupId: string; recipientId: string; line: GroupEncouragementLine }
  | {
    action: "set-listing";
    groupId: string;
    visibility: GroupVisibility;
    joinRule?: DiscoverableJoinRule;
    description?: string;
  }
  | { action: "find"; arrangement?: GroupFindArrangement; query?: string; offset?: number }
  | { action: "ask"; groupId: string; displayName: string }
  | { action: "requests"; groupId: string }
  | { action: "answer"; groupId: string; requestId: string; welcome: boolean }
  | { action: "set-approval"; groupId: string; on: boolean };
export type ScreenedRefusal = { heavy: true; helpKind: HelpKind } | { refused: true };
export interface GroupJourney {
  id: string;
  planId: string;
  startsOn: string;
  createdAt: string;
  finishedAt: string | null;
  groupId: string | null;
  yearOne: number | null;
  dayOne: string | null;
}
export interface ReadingGroupStatusResponse {
  enabled: boolean;
  discoverable: boolean;
}
export type ReadingGroupJoinedResponse = { groupId: string; journey: GroupJourney } | ScreenedRefusal; // create, join
export interface ReadingGroupPreviewResponse {
  name: string;
  planId: string;
  members: number;
  groupId: string | null;
  leaderName: string | null;
  description: string | null;
  joinRule: GroupJoinRule;
  request: GroupRequestState | null;
}
export interface ReadingGroupCodeResponse {
  inviteCode: string;
}
export interface ReadingGroupPictureResponse {
  pictureUrl: string | null;
}
// leave, remove, hand-over, rename, delete, set-name, set-listing, set-approval
export type ReadingGroupDoneResponse = { ok: true } | ScreenedRefusal;
// sharing, set-sharing
export interface ReadingGroupSharingResponse {
  shareFinishedDays: boolean;
  shareProgress: boolean;
  welcomeEncouragement: boolean;
  notificationsOn: boolean;
}
// progress, encourage
export interface ReadingGroupOkResponse {
  ok: true;
}
// find
export interface FoundGroup {
  groupId: string;
  name: string;
  planId: string;
  members: number;
  leaderName: string;
  description: string | null;
  joinRule: DiscoverableJoinRule;
  member: boolean;
}
export interface ReadingGroupFindResponse {
  groups: FoundGroup[];
  more: boolean;
}
// ask: the request waits (sent now or before), the person is already in the group (it opens), or the name was not taken.
export type ReadingGroupAskResponse = { ok: true } | { groupId: string } | ScreenedRefusal;
// requests: the group's waiting requests, oldest first.
export interface GroupJoinRequest {
  requestId: string;
  displayName: string;
  pictureUrl: string | null;
  createdAt: string;
}
export interface ReadingGroupRequestsResponse {
  requests: GroupJoinRequest[];
}
// answer: done (welcomed, already in, or declined), or the person can no longer join and the request lapsed.
export type ReadingGroupAnswerResponse = { ok: true } | { lapsed: true };
export type ReadingGroupErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "AI_UNAVAILABLE"
  | "GROUPS_OFF"
  | "BARRED"
  | "INVITE_INVALID"
  | "GROUP_FULL"
  | "JOURNEY_IN_GROUP"
  | "PLAN_LIMIT"
  | "NOT_MEMBER"
  | "ENCOURAGED_RECENTLY"
  | "NOT_WELCOME"
  | "LINK"
  | "NOT_TAKING_MEMBERS"
  | "ACCOUNT_TOO_NEW"
  | "LISTING_REFUSED"
  | "INTERNAL";
export interface ReadingGroupError {
  error: { code: ReadingGroupErrorCode; message: string; requestId: string };
}

// group-post (prompt 47): what members share. `post` is screened like an entry before anything else (a heavy post answers
// { heavy: true, helpKind }, is never saved and meets no other check), then the links rule (LINK), the day's limit
// (RATE_LIMITED) and the kindness check ({ refused: true }), and only then saved. A post belongs to a day of the group's plan; a
// reply answers a post of the same day that is not itself a reply. `delete`: the person's own post, or any post of a group
// they lead. `report` answers the same whatever it was; `block` hides each one's posts from the other in every group and is
// never told. NOT_MEMBER: the person is not in the group. NOT_FOUND: no such post, or not one the person may delete.
// Prompt 50: a report about the group itself names neither a post nor a member, with one of three reasons; it needs both
// switches (GROUPS_OFF) and comes from a member, or from anyone while the group is discoverable (else NOT_MEMBER).
// Prompt 50b: the database answers every report at once (report_in_group), by fixed rules: a post two people reported is
// hidden from everyone, a member two people reported is removed, a group three people reported is delisted for good, and
// "worried" is never counted. Nothing of that reaches the answer: the reporter is never told what happened.
// Prompt 50c: in a group whose leader reads posts before the group does, a member's post that passed every check waits, and
// `post` answers it with `waiting: true` beside it (an app that does not know the word shows it as posted until its next read).
// `answer-post` is the leader's yes or no: `{ state }`, or NOT_FOUND when the post is not waiting for them any more (declined,
// deleted, over 7 days, another leader). `delete` also deletes the person's own post that waits or was not shared.
export type GroupReportReason = "unkind" | "inappropriate" | "spam" | "worried";
export type GroupPostRequest =
  | { action: "post"; groupId: string; day: number; body: string; parentId?: string }
  | { action: "answer-post"; postId: string; approve: boolean }
  | { action: "delete"; postId: string }
  | { action: "report"; groupId: string; postId: string; reason: GroupReportReason }
  | { action: "report"; groupId: string; userId: string; reason: GroupReportReason }
  | { action: "report"; groupId: string; reason: Exclude<GroupReportReason, "worried"> }
  | { action: "block"; groupId: string; userId: string };
export interface GroupPost {
  id: string;
  groupId: string;
  userId: string;
  day: number;
  parentId: string | null;
  body: string;
  createdAt: string;
}
export type GroupPostResponse = { post: GroupPost; waiting?: true } | ScreenedRefusal; // post
// answer-post
export interface GroupPostAnswerResponse {
  state: "approved" | "declined";
}
// delete, report, block
export interface GroupPostDoneResponse {
  ok: true;
}
export type GroupPostErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "AI_UNAVAILABLE"
  | "GROUPS_OFF"
  | "BARRED"
  | "NOT_MEMBER"
  | "LINK"
  | "INTERNAL";
export interface GroupPostError {
  error: { code: GroupPostErrorCode; message: string; requestId: string };
}

// register-push (prompt 48): the phone's Expo push token, POST only. `{ token, platform: "ios" }` saves it for the account: kept
// only while the account is in a reading group or in Friends (prompt 55), at most five an account (the oldest goes), one account a token (it moves to the
// account registering it). `{ token, remove: true }` removes it when it is this account's. Both answer { ok: true }.
// INVALID_REQUEST: not a token of the shape Expo gives, or neither a platform nor remove.
export type RegisterPushRequest = { token: string; platform: "ios" } | { token: string; remove: true };
export interface RegisterPushResponse {
  ok: true;
}
export type RegisterPushErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "METHOD_NOT_ALLOWED"
  | "PAYLOAD_TOO_LARGE"
  | "INTERNAL";
export interface RegisterPushError {
  error: { code: RegisterPushErrorCode; message: string; requestId: string };
}

// friends (prompt 55, 1.7): the people someone prays and reads with, in the Plans tab. POST only, the same Clerk token, behind the
// server's switch FRIENDS_ENABLED (FRIENDS_OFF while it is off, for every action but `status`), then the bar (BARRED). Two people are
// friends when one asks and the other says yes; a person is in Friends once they have a name there (`set-profile`, screened like a
// name in groups). `status`: whether Friends is open, whether the person is in it, and how many people wait for their answer.
// `home`: everything the Friends view shows. `preview` and `ask` by a code answer INVITE_INVALID for a code nobody has, a block
// either way and a barred person alike, so a block is never told; `ask` by a person's id is for a member of a group both are in
// (NOT_FOUND otherwise). When the other had asked first, `ask` makes them friends. `invite-link` makes a link of its own for each share
// (2026-12-31): sending it is the sender's yes, so `ask` with its code makes the two friends at once, for the first person alone, within
// 30 days; a used one is INVITE_INVALID to anyone else. `invited` in a preview: the code is a link's. `made`: this very request made the two
// friends (the app sends its one event then); false when they were friends already. `answer`: NOT_FOUND when no request waits.
// FRIENDS_CLOSED: reports closed the person's way to new friends. FRIENDS_FULL: one of the two has all the friends allowed.
// RATE_LIMITED: too many requests wait. `remove`, `block` and `report` answer the same whatever was found, and are never told.
// Prayer requests (prompt 56): `share-request` asks friends to pray for something, all of them or the ones named in `friends`. Its id is
// made on the phone, so one sent twice is shared once. The words, and the line of an `answer-request`, are screened and checked as a
// group's post is, and answer as `set-profile` does. LINK: they hold a web address. RATE_LIMITED: too many in a day. NOT_FOUND: nobody
// left to share with, or a request that is gone, ended or answered. `pray`: once for each of the person's own days (`today`).
// What friends share (prompt 57): `share` shows every friend a place in the Bible or a plan of the catalog, never words: a body that holds
// anything else is INVALID_REQUEST, as is a place or a plan there is not. NOT_FOUND: the person has no friend. The same one again is the
// same share, and only the last three stay. `remove-share` takes the person's own back, still there or not. `heart` gives a friend's a
// heart or takes it back; NOT_FOUND: it is gone. Nobody is notified of either. `see-inbox`: the bell was opened, and `at` is the time of
// the newest line it showed, which only ever moves forward.
export type FriendPreviewState = "self" | "friends" | "waiting" | "none";
export type FriendReportReason = "unkind" | "inappropriate" | "spam";
export type FriendsRequest =
  | { action: "status" }
  | { action: "home" }
  | { action: "set-profile"; displayName: string }
  | { action: "refresh-picture" }
  | { action: "new-code" }
  | { action: "invite-link" }
  | { action: "preview"; code: string }
  | { action: "ask"; code: string }
  | { action: "ask"; userId: string }
  | { action: "answer"; userId: string; accept: boolean }
  | { action: "remove"; userId: string }
  | { action: "block"; userId: string }
  | { action: "report"; userId: string; reason: FriendReportReason }
  | { action: "set-notifications"; on: boolean }
  | { action: "leave" }
  | { action: "share-request"; requestId: string; words: string; friends?: string[] }
  | { action: "pray"; requestId: string; today: string }
  | { action: "answer-request"; requestId: string; line?: string }
  | { action: "remove-request"; requestId: string }
  | { action: "report-request"; requestId: string; reason: GroupReportReason }
  | { action: "share"; verse: SharedVerse }
  | { action: "share"; planId: string }
  | { action: "remove-share"; shareId: string }
  | { action: "heart"; shareId: string; on: boolean }
  | { action: "see-inbox"; at: string };
export interface FriendsStatusResponse {
  enabled: boolean;
  joined: boolean;
  waiting: number;
}
export interface FriendProfile {
  displayName: string;
  pictureUrl: string | null;
  code: string;
  notificationsOn: boolean;
}
export interface Friend {
  userId: string;
  displayName: string;
  pictureUrl: string | null;
  since: string;
}
export interface FriendAsker {
  userId: string;
  displayName: string;
  pictureUrl: string | null;
  askedAt: string;
}
// What a friend asks prayer for. `prayedOn`: the last day this person prayed for it, and never who else did.
export interface FriendPrayer {
  requestId: string;
  userId: string;
  words: string;
  sharedAt: string;
  prayedOn: string | null;
  answeredAt: string | null;
  answerLine: string | null;
}
// What the person asked themselves. `shown`: friends still see it. `sharedWith`: how many of them. `prayed`: the friends who prayed, the
// latest first.
export interface OwnPrayerRequest {
  requestId: string;
  words: string;
  sharedAt: string;
  shown: boolean;
  sharedWith: number;
  prayed: string[];
  answeredAt: string | null;
  answerLine: string | null;
}
// A place in the Bible: a book by its three letters, a chapter, and one verse or several in a row.
export interface SharedVerse {
  book: string;
  chapter: number;
  first: number;
  last: number;
}
// What someone shared with their friends: a place or a plan (the other is null), and when. `hearted`: whether this person put a heart on
// a friend's. `hearts`: the friends who put one on the person's own, the latest first; null on a friend's, because nobody else is told.
// `referenceOnly`: a place whose words are not shown outside its chapter.
export interface FriendShare {
  shareId: string;
  userId: string;
  verse: SharedVerse | null;
  planId: string | null;
  sharedAt: string;
  hearted: boolean;
  hearts: string[] | null;
  referenceOnly: boolean;
}
// One line of the bell: what a friend did for this person, and when last. `request`: asked to be friends. `friend`: said yes. `asked`: asked
// for prayer. `prayed`: prayed for this person's request. `answered`: marked one this person prayed for as answered. `hearted`: put a
// heart on what this person shared.
export type InboxKind = "request" | "friend" | "asked" | "prayed" | "answered" | "hearted";
export interface InboxItem {
  kind: InboxKind;
  userId: string;
  at: string;
}
// home: `me` is null for a person who is not in Friends; `requests` the oldest 50 that wait; `asked` the ids of the people asked;
// `prayers` the prayer requests, each list newest first and 50 at most; `shares` what friends shared in the last 30 days and the person's own,
// newest first; `inbox` the bell, newest first, with the time of the newest line the person has seen (null for someone not in Friends).
export interface FriendsHomeResponse {
  me: FriendProfile | null;
  friends: Friend[];
  requests: FriendAsker[];
  waiting: number;
  asked: string[];
  prayers: { asked: FriendPrayer[]; mine: OwnPrayerRequest[] };
  shares: FriendShare[];
  inbox: { seenAt: string | null; items: InboxItem[] };
}
export interface FriendPreviewResponse {
  displayName: string;
  pictureUrl: string | null;
  state: FriendPreviewState;
  invited: boolean;
}
export type FriendAskResponse = { state: "asked" } | { state: "friends"; made: boolean };
export type FriendAnswerResponse = { state: "friends"; made: boolean } | { state: "passed" };
export interface FriendPictureResponse {
  pictureUrl: string | null;
}
export interface FriendCodeResponse {
  code: string;
}
export interface FriendsOkResponse {
  ok: true;
}
// set-profile, share-request and answer-request: done, or heavy (kept nowhere; its writer alone sees the private sheet) or refused.
export type FriendSetProfileResponse = FriendsOkResponse | ScreenedRefusal;
export type FriendsErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "AI_UNAVAILABLE"
  | "FRIENDS_OFF"
  | "BARRED"
  | "INVITE_INVALID"
  | "FRIENDS_CLOSED"
  | "FRIENDS_FULL"
  | "LINK"
  | "INTERNAL";
export interface FriendsError {
  error: { code: FriendsErrorCode; message: string; requestId: string };
}

// The person's reading plans on the phone (prompt 45; data/readingRepository.ts). A journey is one plan the person follows:
// `startsOn` is the calendar day they started ("2026-03-14", the phone's own day, no zone), and `finishedAt` is set once every
// day of the plan is read. A tick is one reading marked as read: a day of the plan and the reading's position in that day.
// No words: the plan's file (ReadPlanResponse) holds the titles and the passages' places, and the Bible holds the text.
export interface ReadingJourney {
  id: string;
  planId: string;
  startsOn: string;
  createdAt: string;
  finishedAt: string | null;
  // Prompt 47: the group the journey reads with (null when read alone), and the calendar year of that group's start, which the
  // database wants beside a group and which decides no day any more (null for a journey that was never in a group).
  groupId: string | null;
  yearOne: number | null;
  // 2026-12-30: the date that is day 1 when it is not the journey's own start ("YYYY-MM-DD"): the start of the group it reads
  // with, or read with, so every member is on the group's day. Null for a journey always read alone. Only the server writes it.
  dayOne: string | null;
}
// Reading groups as the app shows them (prompt 47; data/groupRepository.ts). A group is one the person is in. Its members include
// the ones who left (their posts keep their name, marked "Former member"); a thread is one day of the plan, its posts oldest
// first, each reply under its post. What other members wrote is held in memory only, never on the phone's disk.
export interface ReadingGroupInfo {
  id: string;
  name: string;
  planId: string;
  startsOn: string;
  leaderId: string;
  inviteCode: string;
  // Prompt 50c: its leader reads posts before the group does.
  approvePosts: boolean;
}
export interface GroupMember {
  userId: string;
  displayName: string;
  pictureUrl: string | null;
  joinedAt: string;
  leftAt: string | null;
  // Prompt 48: whether the member welcomes encouragement, and the two facts they share, each null while its switch is off: the
  // day they last finished the day's reading ("2026-12-19", their phone's date) and how many days of the plan they have read.
  welcomesEncouragement: boolean;
  finishedOn: string | null;
  daysRead: number | null;
}
// Prompt 48: an encouragement of the last 24 hours in a group, sent or received by the person: the other member (the one it went
// to, or the one it came from), the line's key and when it was sent.
export interface GroupEncouragement {
  userId: string;
  line: GroupEncouragementLine;
  sentAt: string;
}
export interface GroupThreadPost {
  id: string;
  userId: string;
  day: number;
  parentId: string | null;
  body: string;
  createdAt: string;
  hearts: number;
  hearted: boolean;
}
// Prompt 50c: a post that waits for the group's leader, or that was not shared: declined, or not answered in time. The person sees
// their own, and the leader the ones that wait. For a reply, whose post it answers (null when that post cannot be read).
export interface GroupWaitingPost {
  id: string;
  userId: string;
  day: number;
  parentId: string | null;
  parentUserId: string | null;
  body: string;
  createdAt: string;
  declinedAt: string | null;
}
export interface UserBlock {
  blockedId: string;
  name: string;
  createdAt: string;
}
// A plan saved for later (prompt 54): which one, and when it was saved.
export interface PlanBookmark {
  planId: string;
  savedAt: string;
}
// A verse the person highlighted or saved (prompt 52): its place alone, never its words. A place is the same in all four
// translations. Verses saved together have the same savedAt, so they are one passage in the list.
export type MarkColor = "rose" | "gold" | "sage" | "lavender";
export interface BibleMark {
  book: string;
  chapter: number;
  verse: number;
  color: MarkColor | null;
  savedAt: string | null;
}
export interface ReadingTick {
  journeyId: string;
  day: number;
  position: number;
  readAt: string;
}
// Why the server refused a journey's start for good (the sync engine dropped it from the phone): the same plan was already
// running, three plans were, or something else refused it.
export type ReadingRefusal = "duplicate" | "limit" | "failed";

// New Entry (step 10). Step 23 swapped the mock recorder for the real one without changing these; step 24 moved the submit to the
// sync engine, and step 25 gave the engine the real server.
export type RecorderStatus = {
  isRecording: boolean;
  durationMs: number;
  metering: number;
}; // metering 0..1
export type RecordingResult = {
  uri: string;
  durationMs: number;
  mimeType: AudioMimeType;
};
// A finished recording as the rest of the app sees it (step 23): the file is recordings/{clientEntryId}.m4a on this
// phone and `sizeBytes` was measured on disk. Step 24 queues it and step 25 uploads it.
export type RecordedAudio = {
  clientEntryId: string;
  uri: string;
  durationMs: number;
  mimeType: AudioMimeType;
  sizeBytes: number;
};
export type ProcessingStage = "receiving" | "reflecting" | "preparing";

// The offline queue (step 24). An item is a reflection that is saved on this phone and has not been prepared yet.
//   queued         waiting its turn, or for the next retry
//   sending        being prepared now
//   needs_action   the server refused it for a reason only the person can fix (no speech heard, too short, ...)
//   limit_reached  the free limit stopped it: it goes again when the plan is paid or the week resets
//   paused_auth    the session was refused: it goes again at the next sign-in
export type OutboxStatus = "queued" | "sending" | "needs_action" | "limit_reached" | "paused_auth";
export type OutboxItem = {
  clientEntryId: string;
  inputType: InputType;
  text: string | null; // a written entry's words. null for a recording, and for words that could not be read
  durationMs: number | null; // a recording's length
  mimeType: AudioMimeType | null; // a recording's type
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: number; // epoch ms
  lastErrorCode: string | null;
  // The entry the server saved when the free limit stopped this one, or (prompt 42) the saved prayer an edit changes.
  serverEntryId: string | null;
  limitResetsAt: number | null; // epoch ms: when the week that holds it back ends
  createdAt: number; // epoch ms
  uploaded: boolean; // a recording is already in the journal_media bucket (step 25): it is not uploaded again
  // Prompt 42: a reflection, or a prayer of the person's own, and a prayer's name (null for a reflection, and for a prayer with
  // none or one that could not be read).
  kind: EntryKind;
  name: string | null;
  // Prompt 44: where an entry of the person's own was saved from; null for a reflection. A prayer item from before prompt 44
  // reads as Prayers.
  origin: EntryOrigin | null;
};

// What Journal Home knows about an entry that is still in the outbox: it is listed as an entry-shaped card.
export type PendingInfo = {
  status: OutboxStatus;
  lastErrorCode: string | null;
  serverEntryId: string | null;
  resetsAt: string | null; // ISO 8601
  // Prompt 44: the tab an entry of the person's own was saved from (null for a reflection): one from Prayers is a request.
  origin: EntryOrigin | null;
};
export type HomeEntry = JournalEntry & { pending?: PendingInfo };

// What preparing one item gives back (services/entryProcessor.ts). `code` is a process-entry error code, NETWORK when
// no answer came, or UNKNOWN for an answer the app does not know. A LIMIT_REACHED answer carries the entry the server
// saved and when the week resets.
export type ProcessOutcome =
  | { ok: true; entry: JournalEntry; affirmations: Affirmation[] }
  | {
      ok: false;
      code: ProcessEntryErrorCode | "NETWORK" | "UNKNOWN";
      entryId?: string;
      resetsAt?: string;
    };

// The player (step 12). Steps 15, 26 and 27 read these names: they may add to them, never rename.
export type PlaybackStatus = "idle" | "playing" | "paused" | "ended";
export type PlaybackRate = 0.8 | 1 | 1.2;
// Why a devotional's audio could not be had (step 26): the phone has no connection ("offline"), or the file is missing or
// would not open ("unavailable"). The next play tries again.
export type PlaybackError = "offline" | "unavailable";
// `subtitle` is "Gracehush • Philippians 4:6–7", the same string step 26 puts on the lock screen. `audioPath` is where the
// file is in Storage (step 22): the player downloads it once and plays it from the phone. `scenes` are the painted scenes that
// interpret the reflection best, best first, as indexes into `playerScenes` (2026-11-20, utils/sceneMatch.ts): Now Playing's
// card drifts through them and the lock screen shows the first.
export type PlaybackTrack = {
  entryId: string;
  title: string;
  subtitle: string;
  durationMs: number;
  audioPath: string;
  scenes: readonly number[];
};
export type AmbientDefault = Pick<UserProfile, "ambientSound" | "ambientVolume">;

// Realtime (step 33): the two messages the database sends to its owner's private channel, user:{userId}. They hold ids, an
// operation, a status and a time, and nothing a person wrote. The guards in services/realtime.ts read only these keys (the
// affirmations message also carries the affirmation's own id, which the app does not need).
export type EntryChangedMessage = {
  id: string;
  op: "INSERT" | "UPDATE" | "DELETE";
  status: ProcessingStatus | null;
  updated_at: string | null;
};
export type AffirmationsChangedMessage = { entry_id: string };
// offline: stopped, or waiting to try again; connecting: asking for the token or waiting for the join; live: joined.
export type RealtimeStatus = "connecting" | "live" | "offline";
