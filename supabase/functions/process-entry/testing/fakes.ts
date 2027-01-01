import { exportJWK, exportPKCS8, generateKeyPair, jwtVerify, SignJWT } from "jose";

import { PLAN_CATALOG, planInfo } from "../../_shared/plans/catalog.ts";
import { buildBookFile } from "../../_shared/bible/bookFile.ts";
import { bookById, USFM_BOOK_IDS, type UsfmBookId } from "../../_shared/bible/books.ts";
import { buildChapter, serviceChapter } from "../../_shared/bible/build.ts";
import { clearBibleStore, storeTiming } from "../../_shared/bible/store.ts";
import { pushTiming } from "../../_shared/push/expo.ts";
import { clearTokenCache } from "../../_shared/tts/googleAuth.ts";
import { ttsTiming } from "../../_shared/tts/synthesize.ts";
import { makeServiceAccount, synthOk, tokenOk } from "../../_shared/tts/testing.ts";
import { REPORTS } from "../../_shared/groups/constants.ts";
import { listenSpeechTiming } from "../../_shared/voice/constants.ts";
import { VOICE_KEYS, type VoiceKey, VOICES } from "../../_shared/voice/voices.ts";
import { speechTiming } from "../constants.ts";
import type { BibleBlock, BibleTranslation } from "../contracts.ts";
import type { EntryRow } from "../lifecycle.ts";

// An offline world for the tests: a stand-in for Clerk's key set, Gemini, Google (its token endpoint and Text-to-Speech),
// PostgREST and Storage (with the Bible's own bucket, prompt 43b) that is installed as `globalThis.fetch`. It refuses every
// host it does not serve, so a function that reads an outside Bible service fails here. The real handler, the real jose and the
// real supabase-js run unchanged on top of it, so a test sees the same requests the hosted function would send.
//
// The fake database enforces what the migrations enforce for these tables (check constraints, the unique keys, the foreign
// keys; the crisis rules and trigger are gone since 2026-11-08) and refuses a column that does not exist, so a wrong column
// name fails here.

export const ISSUER = "https://clerk.test";
export const SUPABASE_URL = "https://project.supabase.test";
export const GEMINI_HOST = "generativelanguage.googleapis.com";
export const GOOGLE_TOKEN_HOST = "oauth2.googleapis.com";
export const GOOGLE_TTS_HOST = "texttospeech.googleapis.com";
export const REVENUECAT_HOST = "api.revenuecat.com";
export const CLERK_API_HOST = "api.clerk.com";
export const APPLE_HOST = "appleid.apple.com";
export const ELEVENLABS_HOST = "api.elevenlabs.io";
// Expo's push service (prompt 48).
export const EXPO_HOST = "exp.host";

type Row = Record<string, unknown>;

export type Recorded = { method: string; url: URL; headers: Headers; text: string; json: unknown };

export type GeminiReply =
  | { kind: "json"; status: number; body: unknown; delayMs?: number }
  | { kind: "network" }
  // Never answers; the request ends when its AbortSignal fires (our own timeout).
  | { kind: "hang" };

// Google's replies have the same three shapes.
export type GoogleReply = GeminiReply;

// A real WAV (_shared/tts/fixtures: Cloud Text-to-Speech's own LINEAR16 answer, 24 kHz mono 16-bit, "Amen."), which a
// synthesize request is answered with unless a test queued something else. Its length, by ffprobe and by wavDuration.ts, is
// FIXTURE_WAV_MS.
export const FIXTURE_WAV = Deno.readFileSync(
  new URL("../../_shared/tts/fixtures/a-24k-mono-amen.wav", import.meta.url),
);
export const FIXTURE_WAV_MS = 1282;

// What ElevenLabs answers a reading with (Listen in the chosen voice, 2026-11-19): a WAV of its own shape, as its wav_24000
// answers are (PCM, 24 kHz, mono, 16-bit, with a LIST chunk naming its encoder between "fmt " and "data"). 24,000 bytes of
// silence: half a second, ELEVEN_WAV_MS.
export const ELEVEN_WAV = elevenLabsWav(24_000);
export const ELEVEN_WAV_MS = 500;

function elevenLabsWav(dataBytes: number): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder().encode("Lavf60.16.100\0");
  const list = 4 + 4 + 4 + encoder.length; // "INFO", "ISFT", its size and the encoder's name
  const size = 4 + (8 + 16) + (8 + list) + (8 + dataBytes);
  const bytes = new Uint8Array(8 + size);
  const view = new DataView(bytes.buffer);
  const ascii = (at: number, word: string) => {
    for (let index = 0; index < word.length; index += 1) bytes[at + index] = word.charCodeAt(index);
  };
  ascii(0, "RIFF");
  view.setUint32(4, size, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 24_000, true);
  view.setUint32(28, 48_000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "LIST");
  view.setUint32(40, list, true);
  ascii(44, "INFO");
  ascii(48, "ISFT");
  view.setUint32(52, encoder.length, true);
  bytes.set(encoder, 56);
  const data = 56 + encoder.length;
  ascii(data, "data");
  view.setUint32(data + 4, dataBytes, true);
  return bytes;
}

// What the journal_media bucket accepts (step 18, and audio/wav since the 2026-10-24 migration): these types, and files up
// to 25 MiB.
const BUCKET_MIME_TYPES = ["audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/wav"];
const BUCKET_MAX_BYTES = 26_214_400;
// The exports bucket (step 31): ZIP files only, up to the project's 50 MB upload limit (the dashboard counts a megabyte as
// 1,048,576 bytes).
export const EXPORTS_MAX_BYTES = 52_428_800;
// What Storage's list reports as created_at for a journal_media file a test put there by hand.
export const MEDIA_CREATED_AT = "2026-10-01T09:00:00.000Z";

// The speech secrets of the test world: a real RSA key in a service account (so the sign-in signs for real), made once.
const SPEECH_ACCOUNT = await makeServiceAccount();
export const SPEECH_VOICE = "en-US-Chirp3-HD-Aoede";
export const SPEECH_EMAIL = SPEECH_ACCOUNT.account.clientEmail;
const SPEECH_NAMES = ["GOOGLE_TTS_CREDENTIALS_B64", "TTS_VOICE_NAME", "TTS_SPEAKING_RATE"];

// Listening to a plan's readings (prompt 46), the four translations (prompt 43b) and the guided prayer (prompt 58): off in a fresh
// world; bibleAudioOn(), bibleTranslationsOn() and guidedPrayerOn() turn them on. The names are cleared with the speech secrets and put back with them. The bible-audio
// bucket takes 25 MiB a file.
const AUDIO_NAMES = ["BIBLE_AUDIO_ENABLED", "BIBLE_TRANSLATIONS_ENABLED", "GUIDED_PRAYER_ENABLED"];
export const BIBLE_AUDIO_MAX_BYTES = 26_214_400;

// The Sign in with Apple secrets of the test world (step 35). They are off in a fresh world: appleOn(world) sets them. The two
// ids are made up, in the shape Apple's are.
const APPLE_NAMES = ["APPLE_TEAM_ID", "APPLE_SIWA_KEY_ID", "APPLE_SIWA_PRIVATE_KEY_B64"];
export const APPLE_TEST_TEAM_ID = "TESTTEAM01";
export const APPLE_TEST_KEY_ID = "TESTKEY001";
// The app's bundle ID: the fake refuses a client secret or a request for any other.
const APPLE_TEST_CLIENT_ID = "com.gracehush.app";

// The live-talk secrets of the test world (step 39). They are off in a fresh world: voiceOn(world) sets them, and listenVoiceOn()
// the switch of Listen in the chosen voice with the workspace's key (2026-11-19). Every value is made up, in the shape the real
// one has; each voice has an agent of its own.
const VOICE_NAMES = [
  "SCHOLAR_VOICE_ENABLED",
  "SCHOLAR_LISTEN_VOICE_ENABLED",
  // 2026-11-27: off in a fresh world, so every test that does not turn it on runs as before the rule.
  "SCHOLAR_TALK_PIECES",
  "ELEVENLABS_API_KEY",
  "ELEVENLABS_AGENTS",
  "SCHOLAR_VOICE_SESSION_SECRET",
  "ELEVENLABS_LLM_SECRET",
];
export const VOICE_TEST = {
  apiKey: "sk_testvoiceworkspacekey000000",
  sessionSecret: "test-voice-session-secret-0123456789abcdef",
  llmSecret: "test-llm-shared-secret-0123456789abcdef0123",
  agents: Object.fromEntries(VOICE_KEYS.map((key) => [key, `agent_test_${key}`])) as Record<VoiceKey, string>,
};

// The bible-text bucket (prompt 43b). A book's file is built on request by the build's own functions (_shared/bible/build.ts and
// bookFile.ts) from the chapters in _shared/bible/fixtures as the Bible service served them (the BSB's at the folder's top, the
// other translations' in a folder of their code), each other chapter a one-verse stand-in. world.bible overrides one chapter,
// keyed "PHP/4" for the BSB and "KJV:JHN/3" for another translation: a chapter in the service's shape (json) is built into the
// book, and one the build refuses makes the whole file broken; a status, a network failure or a hang is what the whole book's
// download meets (a 404 is a file that is not there).
export type BibleReply =
  | { kind: "status"; status: number }
  | { kind: "json"; body: unknown }
  | { kind: "network" }
  | { kind: "hang" };

const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
const publicJwk = { ...(await exportJWK(publicKey)), kid: "ins_test", alg: "RS256", use: "sig" };

// For a test that needs a token token() cannot make (for example one with no expiry).
export const privateTestKey = privateKey;

const ENV = {
  CLERK_ISSUER: ISSUER,
  GEMINI_API_KEY: "test-gemini-key",
  GEMINI_MODEL: "gemini-test-model",
  SUPABASE_URL,
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_test_key" }),
  // Billing (step 30): the V1 secret key, and the webhook's Authorization value and signing secret.
  REVENUECAT_SECRET_API_KEY: "sk_test_billing_key",
  REVENUECAT_WEBHOOK_AUTH: "test-webhook-auth",
  REVENUECAT_WEBHOOK_SIGNING_SECRET: "test-signing-secret",
  // Account deletion (step 31): the Clerk instance's secret key, for its Backend API.
  CLERK_SECRET_KEY: "sk_test_clerk_backend_key",
};

const ENTRY_DEFAULTS = (): Row => ({
  client_entry_id: null,
  input_type: null,
  transcript: null,
  audio_path: null,
  processing_status: "pending",
  error_code: null,
  is_crisis: false,
  dominant_emotion: null,
  scripture_reference: null,
  scripture_text: null,
  scripture_verified: false,
  devotional_title: null,
  devotional_script: null,
  closing_prayer: null,
  devotional_audio_path: null,
  devotional_duration_ms: null,
  is_active_prayer: false,
  is_answered: false,
  answered_at: null,
  answered_notes: null,
  prayer_title: null,
  prayer_category: null,
  prayer_summary: null,
  // Step 36: the sentence the Reflection screen shows first.
  validation_line: null,
  // 2026-11-11 (migration 13): the help line a heavy moment shows, one of four words, null on every other entry.
  help_line: null,
  // Prompt 42 (supabase/migrations/20261216120000_prayers_of_their_own.sql): when a prayer was saved, null on every other entry.
  prayed_at: null,
  // Prompt 43b (supabase/migrations/20261221120000_bible_translations.sql): the translation the passage was made in.
  scripture_translation: "BSB",
});

// The four codes the migration's checks accept (prompt 43b), written out as the migration writes them.
const TRANSLATION_CODES = ["BSB", "KJV", "WEB", "ASV"];

const COLUMNS: Record<string, string[]> = {
  users_profile: [
    "id",
    "created_at",
    "subscription_tier",
    "timezone",
    "subscription_expires_at",
    "subscription_synced_at",
    // 2026-11-11 (migration 13): when Scholar was closed for an account that said it is under 18. Only the server writes it.
    "scholar_closed_at",
    // Prompt 47: the person's name in groups, and when GraceHush barred them from every group. Only the server writes them.
    "group_name",
    "groups_barred_at",
    // Prompt 50 and 50b: the person's first strike (an automatic action against them, report_in_group) and its group.
    "groups_upheld_at",
    "groups_upheld_group",
    // Prompt 55: when reports closed the person's way to new friends. Only the server writes it.
    "friends_closed_at",
    // Prompt 43b: the Bible translation the person chose in the Bible tab, one of four codes.
    "bible_translation",
  ],
  journal_entries: ["id", "user_id", "created_at", "updated_at", ...Object.keys(ENTRY_DEFAULTS())],
  daily_affirmations: [
    "id",
    "user_id",
    "entry_id",
    "time_slot",
    "headline",
    "affirmation_text",
    "is_delivered",
    "is_favorite",
    "scheduled_for",
    "created_at",
    // gen-v2.5 (step 37).
    "verse_reference",
    "verse_text",
    // 2026-11-09 (more affirmations).
    "position",
    // Prompt 43b: the translation the verse was made in.
    "verse_translation",
  ],
  deleted_devotionals: ["entry_id", "user_id", "made_at", "deleted_at"],
  // Prompt 45 (supabase/migrations/20261217130000_reading_plans.sql): a person's reading plans and their ticks.
  // 2026-12-30 (20261230120000_group_days.sql): day_one, the start of the group a journey reads with, or read with.
  reading_journeys: [
    "id",
    "user_id",
    "plan_id",
    "starts_on",
    "created_at",
    "finished_at",
    "group_id",
    "year_one",
    "day_one",
  ],
  reading_progress: ["journey_id", "user_id", "day", "position", "read_at"],
  // Prompt 54 (supabase/migrations/20261223180000_short_plans.sql): the plans saved for later.
  plan_bookmarks: ["user_id", "plan_id", "created_at"],
  // Prompt 52 (supabase/migrations/20261224120000_bible_marks.sql): the verses highlighted or saved, one row a verse.
  bible_marks: ["user_id", "book", "chapter", "verse", "color", "saved_at"],
  // Prompt 59 (supabase/migrations/20261225210000_bible_days.sql): the dates with the Bible, one row a day.
  bible_days: ["user_id", "day"],
  // Prompt 47 (supabase/migrations/20261218120000_reading_groups.sql): reading groups, as the migration shapes them.
  reading_groups: [
    "id",
    "name",
    "plan_id",
    "starts_on",
    "leader_id",
    "invite_code",
    "created_at",
    // Prompt 50 (supabase/migrations/20261220120000_discoverable_groups.sql): the group's listing, and its last post.
    "visibility",
    "join_rule",
    "description",
    "last_post_at",
    // Prompt 50b (supabase/migrations/20261220180000_report_actions.sql): set when three people reported the group itself.
    "delisted_at",
    // Prompt 50c (supabase/migrations/20261224180000_group_post_approval.sql): the leader reads posts before the group does.
    "approve_posts",
  ],
  // Prompt 50c: the posts that wait for a leader's answer.
  reading_group_waiting_posts: ["id", "group_id", "user_id", "day", "parent_id", "body", "created_at", "declined_at"],
  // Prompt 50: a person's request to join a group, the server's alone.
  reading_group_requests: [
    "id",
    "group_id",
    "user_id",
    "display_name",
    "picture_url",
    "created_at",
    "decided_at",
    "decision",
  ],
  reading_group_members: [
    "group_id",
    "user_id",
    "display_name",
    "picture_url",
    "joined_at",
    "left_at",
    "removed_at",
    // Prompt 48 (supabase/migrations/20261219120000_group_sharing.sql): the four switches and the two facts.
    "share_finished_days",
    "share_progress",
    "welcome_encouragement",
    "notifications_on",
    "finished_on",
    "days_read",
  ],
  reading_group_posts: ["id", "group_id", "user_id", "day", "parent_id", "body", "created_at", "hidden_at"],
  reading_group_hearts: ["post_id", "user_id", "created_at"],
  reading_group_reports: [
    "id",
    "reporter_id",
    "group_id",
    "post_id",
    "reported_user_id",
    "reason",
    "created_at",
    "resolved_at",
    // Prompt 50b: what the report led to, set with resolved_at; and when an action was undone on appeal (its reports then
    // count no more).
    "resolution",
    "overturned_at",
  ],
  user_blocks: ["blocker_id", "blocked_id", "blocked_name", "created_at"],
  // Prompt 55: friends, the server's alone.
  friend_profiles: [
    "user_id",
    "display_name",
    "picture_url",
    "code",
    "notifications_on",
    "created_at",
    "inbox_seen_at",
  ],
  friendships: ["user_low", "user_high", "asked_by", "created_at"],
  friend_requests: ["from_id", "to_id", "created_at", "passed_at"],
  // 2026-12-31: a link accepted once.
  friend_links: ["code", "user_id", "created_at", "used_by"],
  // Prompt 56: a report may be about a prayer request (request_id).
  friend_reports: [
    "id",
    "reporter_id",
    "reported_user_id",
    "request_id",
    "reason",
    "created_at",
    "resolution",
    "overturned_at",
  ],
  prayer_requests: ["id", "user_id", "words", "created_at", "answered_at", "answer_line", "hidden_at"],
  prayer_request_friends: ["request_id", "friend_id"],
  prayer_responses: ["request_id", "user_id", "day", "prayed_at"],
  // Prompt 57: what friends share.
  friend_shares: ["id", "user_id", "book", "chapter", "first_verse", "last_verse", "plan_id", "created_at"],
  friend_share_hearts: ["share_id", "user_id", "created_at"],
  // Prompt 48: encouragement between members, and the phones' push tokens.
  group_encouragements: ["id", "group_id", "sender_id", "recipient_id", "line", "sent_at"],
  push_tokens: ["token", "user_id", "platform", "updated_at", "last_ticket_id", "last_ticket_at"],
  // Step 38 (supabase/migrations/20261111120000_scholar_conversations.sql).
  scholar_conversations: ["id", "user_id", "entry_id", "title", "is_heavy", "last_message_at", "created_at"],
  scholar_messages: [
    "id",
    "conversation_id",
    "user_id",
    "role",
    "reply_to",
    "input_type",
    "status",
    "error_code",
    "content",
    "is_heavy",
    "claimed_at",
    "created_at",
  ],
  scholar_usage: ["user_id", "day", "messages", "listens"],
  // 2026-11-18 (supabase/migrations/20261118120000_scholar_credits.sql): a Pro account's credits, one row per person.
  scholar_credits: ["user_id", "used", "allowance", "renews_at", "updated_at"],
  // 2026-11-20 (supabase/migrations/20261120120000_scholar_free_conversation.sql): the free conversation, one row per person.
  scholar_free_use: ["user_id", "conversation_id", "messages", "created_at", "updated_at"],
  scholar_safety_daily: [
    "day",
    "screened",
    "flagged_phrase",
    "flagged_model",
    "flagged_uncertain",
    "flagged_blocked",
    "flagged_writer",
    "fallbacks",
    "screen_failed",
    "free_answered",
  ],
  // Step 39 (supabase/migrations/20261113120000_scholar_voice.sql): the server's record of each live talk.
  scholar_voice_sessions: [
    "id",
    "user_id",
    "conversation_id",
    "voice",
    "started_at",
    "last_turn_at",
    "ended_at",
    "cap_seconds",
    "seconds",
    "turns",
    "is_heavy",
  ],
};

// Step 38: the nine anonymous counters of scholar_safety_daily (bump_scholar_safety takes only these names).
export const SAFETY_COUNTERS = COLUMNS.scholar_safety_daily.filter((column) => column !== "day");

const CATEGORIES = [
  "FAMILY & HEALING",
  "VOCATION & CALLING",
  "INNER PEACE",
  "RELATIONSHIPS",
  "PROVISION",
  "GUIDANCE",
];

class PgError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export type World = {
  users: Row[];
  entries: Row[];
  affirmations: Row[];
  storage: Map<string, Uint8Array>;
  requests: Recorded[];
  // The reflection's requests (and a replacement passage's) and their replies. The crisis screening's requests are kept
  // apart, so a test can say how many of each were made; a screening request is told apart by the `risk` in its schema.
  geminiCalls: Recorded[];
  geminiQueue: GeminiReply[];
  // When this is empty a screening request is answered "clear" (see defaultScreenReply), so a test only queues what it
  // is about.
  screenCalls: Recorded[];
  screenQueue: GeminiReply[];
  // Scholar's judge (2026-11-11), told apart by the `addressed` in its schema. When judgeQueue is empty it answers that the
  // answer responded to what was asked, so a test only queues a judgment it is about.
  judgeCalls: Recorded[];
  judgeQueue: GeminiReply[];
  // The request judge (prompt 44, process-entry/request.ts), told apart by the `request` in its schema. When requestQueue is
  // empty it answers that the entry is a request, so a test only queues a judgment it is about.
  requestCalls: Recorded[];
  requestQueue: GeminiReply[];
  // Every model request in the order it was made: "screening", "judge", "request" or "reflection" (a replacement passage is a
  // reflection).
  callOrder: ("screening" | "reflection" | "judge" | "request" | "kindness")[];
  // The kindness check of a reading group's words (prompt 47, _shared/groups/kindness.ts), told apart by the `allowed` in its
  // schema. When kindnessQueue is empty it answers that the words are allowed, so a test only queues a refusal it is about.
  kindnessCalls: Recorded[];
  kindnessQueue: GeminiReply[];
  bible: Map<string, BibleReply>;
  // Every download of a book's file from the bible-text bucket (since prompt 53 its list and the signing of its links too), and
  // files that replace a built one by name ("BSB-JHN.json").
  bibleCalls: Recorded[];
  bibleTextFiles: Map<string, Uint8Array>;
  // Prompt 53: a test changes the files the bucket lists, or the links it signs, before they are answered.
  bibleListed: ((files: Row[]) => Row[]) | null;
  bibleSigned: ((links: Row[]) => Row[]) | null;
  // Google, for the speech step (step 22). A token request is answered with a fresh token ("ya29.test-1", "-2"...) unless
  // tokenQueue holds a reply, and a synthesize request with FIXTURE_WAV unless ttsQueue does.
  tokenCalls: Recorded[];
  tokenQueue: GoogleReply[];
  ttsCalls: Recorded[];
  ttsQueue: GoogleReply[];
  // Every file the function uploaded to journal_media, as storage-js sent it (the bytes are in `storage`).
  uploads: { path: string; contentType: string; upsert: boolean; cacheControl: string }[];
  // delete-entry (step 29b): the server-only record of devotionals that were deleted, every Storage removal as the paths storage-js
  // sent it, and calls to fail on purpose (each counter is how many more calls of that kind will fail, one after another).
  deletedDevotionals: Row[];
  removals: string[][];
  // Calls to fail on purpose (each counter is how many more calls of that kind will fail, one after another). Step 31 added
  // storageList (a folder listing in any bucket), storageSign (a signed link), exportUpload (a ZIP into the exports bucket),
  // profileDelete (deleting a users_profile row) and rowsRead (reading journal_entries or daily_affirmations); storageRemove
  // covers every bucket since then. Step 32 added recentRead: the read of a person's recent reflections (process-entry's only
  // read of journal_entries that asks for the newest rows first, with a limit).
  fail: {
    storageRemove: number;
    recordDeleted: number;
    deleteEntry: number;
    profileUpdate: number;
    storageList: number;
    storageSign: number;
    exportUpload: number;
    profileDelete: number;
    rowsRead: number;
    recentRead: number;
    // Step 38: a call of either Scholar counter that fails.
    bump: number;
    // 2026-11-18: a call of spend_scholar_credits that fails.
    spend: number;
    // 2026-11-20: a call of use_scholar_free_message or claim_scholar_free_conversation that fails.
    free: number;
    // Step 39: a read of scholar_voice_sessions that fails.
    talksRead: number;
    // Prompt 47: a call of one of the reading groups' functions that fails.
    groupRpc: number;
    // Prompt 50: a call of set_reading_group_listing that fails (the other functions keep groupRpc).
    listingRpc: number;
    // 2026-12-27: the early write of a heavy moment's flag and help line (lifecycle.ts markHeavy) that fails.
    markHeavy: number;
  };
  // RevenueCat (step 30): GET /v1/subscribers/{id} with a secret key. A queued reply answers first; otherwise the customer
  // stored here for that app user id (200), or, as the real API does for an id it has never seen, a new empty customer (201).
  // DELETE /v1/subscribers/{id} (step 31) removes the stored customer (200), or answers 404 when there is none.
  revenuecat: Map<string, Row>;
  revenuecatQueue: GeminiReply[];
  revenuecatCalls: Recorded[];
  // The exports bucket (step 31): the ZIPs export-data wrote, with the time each was made (what Storage's list reports as
  // created_at). Its uploads and removals are kept apart from journal_media's (`uploads`, `removals`).
  exports: Map<string, { bytes: Uint8Array; createdAt: string }>;
  exportUploads: { path: string; contentType: string; upsert: boolean }[];
  exportRemovals: string[][];
  // Every Storage request of step 31's kinds, as storage-js sent it: folder listings, signed links and files read.
  lists: { bucket: string; prefix: string; limit: number; offset: number }[];
  signs: { bucket: string; path: string; expiresIn: number }[];
  downloads: string[];
  // Clerk's Backend API (step 31): GET and DELETE /v1/users/{id} with the instance's secret key. The users that exist are the
  // ids in clerkUsers; a queued reply answers first. A well-formed secret key of another instance finds nobody (404).
  clerkUsers: Set<string>;
  // Prompt 47: a user's picture, as Clerk's user answer carries it (has_image and image_url). A user with none here answers
  // neither field.
  clerkImages: Map<string, { has_image: boolean; image_url: string }>;
  clerkQueue: GeminiReply[];
  clerkCalls: Recorded[];
  // Sign in with Apple (step 35): POST /auth/token and /auth/revoke, form-encoded. The token endpoint verifies the client secret
  // against the public half of appleOn's key and takes each code in appleCodes once; anything else gets Apple's error shape. The
  // revoke endpoint answers 200 whatever it is given, a bad token included, as the real one does (probed on 2026-11-02), so
  // appleRevoked, the tokens it received, is the only record of what was sent. A queued reply answers first.
  appleKey: CryptoKey | null;
  appleCodes: Set<string>;
  appleTokenCalls: Recorded[];
  appleTokenQueue: GeminiReply[];
  appleRevokeCalls: Recorded[];
  appleRevokeQueue: GeminiReply[];
  appleRevoked: string[];
  // Scholar (step 38): the four tables (conversations, messages, a person's day of usage, the anonymous day of counts), every
  // call of the two counters (rpcCalls), when each journal_media file was made (storageTimes; MEDIA_CREATED_AT otherwise), and
  // beforeReply, which runs once when a writer's request (not a screening) reaches Gemini, so a test can change the world while
  // the reply is being written.
  conversations: Row[];
  messages: Row[];
  scholarUsage: Row[];
  safetyDaily: Row[];
  // A Pro account's credits (2026-11-18): written only by spend_scholar_credits, and gone with its account.
  scholarCredits: Row[];
  // The free conversation (2026-11-20): written only by use_scholar_free_message and claim_scholar_free_conversation, and gone
  // with its account. Its conversation_id has no foreign key, so a row outlives its conversation.
  scholarFree: Row[];
  // Live talk (step 39): the server's record of each talk. Its conversation_id has no foreign key, so a row outlives its
  // conversation, and it goes with its account.
  voiceSessions: Row[];
  // Reading plans (prompt 45): a person's journeys and ticks (export-data reads them, delete-account deletes them, both go
  // with the account), and the private reading-plans bucket: the files by name (a guided prayer's in guided-prayers/, prompt 58), every
  // file asked for, and how many of the next asks fail with a server's error.
  journeys: Row[];
  readingTicks: Row[];
  // Prompt 54: the plans a person saved for later (export-data reads them, delete-account deletes them, gone with the account).
  planBookmarks: Row[];
  // Prompt 52: the verses a person highlighted or saved (export-data reads them, delete-account deletes them, gone with the
  // account).
  bibleMarks: Row[];
  // Prompt 59.
  bibleDays: Row[];
  // Prompt 47: reading groups, their members, posts, hearts and reports, and the people's blocks. The five functions of the
  // migration (create_reading_group, join_reading_group, leave_reading_group, release_reading_groups and
  // bar_from_reading_groups) are served as PostgREST serves an RPC, with the migration's rules (groupRpc below).
  groups: Row[];
  groupMembers: Row[];
  groupPosts: Row[];
  groupHearts: Row[];
  groupReports: Row[];
  userBlocks: Row[];
  // Prompt 48: encouragements (written only by send_group_encouragement, served as PostgREST serves an RPC) and push tokens.
  encouragements: Row[];
  pushTokens: Row[];
  // Prompt 50: requests to join a group (written by ask_reading_group, answer_reading_group_request and
  // set_reading_group_listing, served as PostgREST serves an RPC, with the migration's rules: discoverRpc below).
  groupRequests: Row[];
  // Prompt 50c: the posts that wait for a leader (written by group-post, answered by answer_waiting_post, served as PostgREST
  // serves an RPC, with the migration's rules: waitingRpc below).
  groupWaiting: Row[];
  // Prompt 55: friends (written by the friends function and by ask_friend, answer_friend_request and report_friend, served as
  // PostgREST serves an RPC, with the migration's rules: friendRpc below). A block and a bar end what they end there, whoever made
  // them (blockEndsFriends, barEndsFriends).
  friendProfiles: Row[];
  friendships: Row[];
  friendRequests: Row[];
  // 2026-12-31: the links (written by make_friend_link and ask_friend; the friends function deletes the unused ones for a new code).
  friendLinks: Row[];
  friendReports: Row[];
  // Prompt 56: prayer requests among friends (written by share_prayer_request, pray_for_request and report_prayer_request, and by the
  // friends function when one is answered or removed; prayerRpc below).
  prayerRequests: Row[];
  prayerFriends: Row[];
  prayerResponses: Row[];
  // Prompt 57: what friends share and the hearts on it (written by share_with_friends and heart_share, and by the friends function when one
  // is removed).
  friendShares: Row[];
  shareHearts: Row[];
  // Expo's push service (prompt 48): POST /--/api/v2/push/send takes at most 100 messages and answers one ticket each, in order:
  // an error ticket with DeviceNotRegistered for a token in expoUnregistered, otherwise an ok ticket with a new id (each message
  // is kept in expoSent with its ticket's id). POST /--/api/v2/push/getReceipts answers, for at most 1,000 ids, the receipts in
  // expoReceipts; an id it does not hold is left out, as Expo leaves out one it does not have yet or no longer keeps. A queued
  // reply answers first, whatever the call; every call is kept, with its headers.
  expoCalls: Recorded[];
  expoQueue: GeminiReply[];
  expoSent: Row[];
  expoUnregistered: Set<string>;
  expoReceipts: Map<string, Row>;
  plans: Map<string, Uint8Array>;
  planDownloads: string[];
  planFailures: number;
  // Listening (prompt 46): the private bible-audio bucket (the files by path, and every file read-bible-audio stored, as
  // storage-js sent it).
  bibleAudio: Map<string, Uint8Array>;
  bibleAudioUploads: { path: string; contentType: string; upsert: boolean }[];
  // ElevenLabs (step 39): the three calls the voice functions make, each with the workspace's API key in xi-api-key (anything
  // else is a 401). GET /v1/convai/conversation/token?agent_id= answers a fresh one-time token for an agent the workspace has
  // (elevenAgents) and 404 for any other; GET /v1/convai/conversations?agent_id= lists that agent's talks from elevenTalks, in
  // ElevenLabs' own row shape; DELETE /v1/convai/conversations/{id} removes a talk (204), answers 404 for one that is not
  // there, and 500 for one a test named in elevenDeleteFails. A queued reply answers first, whatever the call.
  elevenAgents: Set<string>;
  elevenTalks: Row[];
  elevenDeleteFails: Set<string>;
  elevenQueue: GeminiReply[];
  elevenCalls: Recorded[];
  // Listen in the chosen voice (2026-11-19): POST /v1/text-to-speech/{voiceId}?output_format=wav_24000 reads a part in one of the
  // eight ready-made voices (404 for any other voice, 422 for another format) and answers elevenSpeechBytes (ELEVEN_WAV unless a
  // test sets them), after elevenSpeechDelayMs, with a history-item-id header naming the item it keeps in elevenHistory (left out
  // while elevenSpeechNoHistoryId is set). DELETE /v1/history/{id} answers as ElevenLabs does (measured 2026-11-21): 404
  // invalid_parameters for an item not saved yet (a reading is saved elevenHistorySaveMs after it answers) and for an id it never
  // made, 200 once it removes a saved item, 200 again for an item already deleted, and 401 missing_permissions while
  // elevenHistoryDeleteFails is set (a key without History write). A reading cut off by the request's own timeout keeps nothing
  // here.
  elevenHistory: Set<string>;
  elevenHistorySaveMs: number;
  elevenHistorySavedAt: Map<string, number>;
  elevenHistoryDeleted: Set<string>;
  elevenSpeechBytes: Uint8Array<ArrayBuffer> | null;
  elevenSpeechDelayMs: number;
  elevenSpeechNoHistoryId: boolean;
  elevenHistoryDeleteFails: boolean;
  rpcCalls: { name: string; args: Row }[];
  // Prompt 50b: a word report_in_group answers once in place of its own, after doing its work (a database whose function is
  // newer than the deployed handler). Not a counter, so not in `fail`.
  reportWordOnce: string | null;
  storageTimes: Map<string, string>;
  beforeReply: (() => void) | null;
  // The same for a name, which no writer is asked about (2026-12-31): once when its screening arrives, and once when Clerk is asked
  // for the picture, which is after the action's rules and right before the write.
  beforeScreen: (() => void) | null;
  beforePicture: (() => void) | null;
  // Runs after each database request has been applied (2026-11-27), with its table and the request: a test can change the world
  // between two writes of the function, as another request of the same person would (a turn in pieces: _shared/voice/pieces.ts).
  afterRest: ((table: string, request: Recorded) => void) | null;
  // A table whose inserts are answered only after a delay (POST /rest/v1/<table>), so a test can hold a save open: what a caller
  // does before the save has ended (a talk speaks its answer while it is saved, step 39) can then be seen.
  slowInsert: { table: string; ms: number } | null;
  // How long (ms) the early write of a heavy moment's flag and help line takes before it is applied (lifecycle.ts markHeavy, 2026-12-27),
  // so a test can see that the reflection does not wait for it.
  slowMark: number;
  // False makes deleting a profile leave its entries, affirmations and records behind: a cascade that did not happen.
  cascade: boolean;
  logs: string[];
  // Work the handler hands to EdgeRuntime.waitUntil (the spoken devotional behind the answer, 2026-11-09): the fake runtime
  // collects it here, and settleBackground() awaits it, so a test reads the row and the log once the stage is done.
  background: Promise<unknown>[];
  settleBackground(): Promise<void>;
  // The database's clock: every call gives a later time than the one before, to the millisecond, so that two rows never
  // share a created_at (the real database hands out a distinct time to each insert).
  now(): string;
  token(claims?: Row, options?: { expiresIn?: number; kid?: string }): Promise<string>;
  seedUser(id: string): void;
  // Returns the stored row itself, which a request changes in place: a test that compares a row after a request with what it
  // seeded copies the values first (prayer_test.ts's seedPrayer does).
  seedEntry(fields: Row): EntryRow;
  restore(): void;
};

let lastClockMs = 0;
function isoNow(): string {
  lastClockMs = Math.max(Date.now(), lastClockMs + 1);
  return new Date(lastClockMs).toISOString();
}

function jsonResponse(status: number, body: unknown, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

// `inserting` is false for an update, whose row keeps its own id (the primary keys are checked on insert only).
function check(table: string, row: Row, world: World, inserting = true): void {
  const fail = (code: string, message: string): never => {
    throw new PgError(code === "23505" || code === "23503" ? 409 : 400, code, message);
  };
  if (table === "journal_entries") {
    if (!["text", "audio"].includes(String(row.input_type))) fail("23514", "journal_entries_input_type_check");
    if (!["pending", "uploading", "processing", "ready", "failed", "prayer"].includes(String(row.processing_status))) {
      fail("23514", "journal_entries_status_check");
    }
    // Prompt 42: a saved prayer has its day and its words and holds no devotional. Prompt 44 (the migration of 2026-12-17)
    // dropped "tracked or answered" from the rule: a saved entry may be on no list.
    if (
      row.processing_status === "prayer" &&
      (row.prayed_at === null || row.transcript === null || row.devotional_script !== null)
    ) {
      fail("23514", "prayer_row_shape");
    }
    if (row.prayer_category !== null && !CATEGORIES.includes(String(row.prayer_category))) {
      fail("23514", "journal_entries_prayer_category_check");
    }
    if (typeof row.prayer_summary === "string" && row.prayer_summary.length > 200) {
      fail("23514", "journal_entries_prayer_summary_check");
    }
    // A heavy moment (is_crisis) may hold everything a reflection holds since the migration of 2026-11-08, which dropped
    // journal_entries_crisis_check, crisis_not_prayer, validation_line_crisis and the affirmations trigger.
    if (typeof row.validation_line === "string" && row.validation_line.length > 240) {
      fail("23514", "validation_line_length");
    }
    // Migration 13 (2026-11-11): one of four words, and only on a heavy moment.
    const helpLine = row.help_line ?? null;
    if (helpLine !== null && !["crisis", "abuse", "harm_others", "emergency"].includes(String(helpLine))) {
      fail("23514", "help_line_kind");
    }
    if (helpLine !== null && row.is_crisis !== true) fail("23514", "help_line_crisis");
    if (row.is_answered !== (row.answered_at !== null)) fail("23514", "answered_fields_match");
    if (row.scripture_verified === true && (row.scripture_reference === null || row.scripture_text === null)) {
      fail("23514", "scripture_verified_check");
    }
    if (!TRANSLATION_CODES.includes(String(row.scripture_translation))) {
      fail("23514", "journal_entries_scripture_translation_check");
    }
    if (!world.users.some((user) => user.id === row.user_id)) fail("23503", "journal_entries_user_id_fkey");
    const clash = world.entries.some((other) =>
      other.id !== row.id && row.client_entry_id !== null &&
      other.user_id === row.user_id && other.client_entry_id === row.client_entry_id
    );
    if (clash) fail("23505", "journal_entries_client_entry_key");
  }
  if (table === "daily_affirmations") {
    // The slot is optional since 2026-11-09 (an affirmation added beyond the first three has none); a named one is one of three.
    if (row.time_slot !== null && !["morning", "afternoon", "evening"].includes(String(row.time_slot))) {
      fail("23514", "daily_affirmations_time_slot_check");
    }
    for (const column of ["headline", "affirmation_text", "user_id", "entry_id"]) {
      if (typeof row[column] !== "string") fail("23502", `${column} is null`);
    }
    const entry = world.entries.find((candidate) => candidate.id === row.entry_id && candidate.user_id === row.user_id);
    if (!entry) fail("23503", "daily_affirmations_entry_user_fkey");
    // One affirmation per slot (a partial unique index since 2026-11-09: two without a slot are no clash).
    const clash = row.time_slot !== null &&
      world.affirmations.some((other) =>
        other.id !== row.id && other.entry_id === row.entry_id && other.time_slot === row.time_slot
      );
    if (clash) fail("23505", "daily_affirmations_entry_slot_key");
    // The migration of 2026-11-09: a position from 1 to 10, unique in its entry.
    const position = row.position;
    if (typeof position !== "number" || !Number.isInteger(position) || position < 1 || position > 10) {
      fail("23514", "affirmation_position_range");
    }
    const samePlace = world.affirmations.some((other) =>
      other.id !== row.id && other.entry_id === row.entry_id && other.position === position
    );
    if (samePlace) fail("23505", "daily_affirmations_entry_position_key");
    // The step 37 migration's two rules: a verse is both its reference and its text, or neither, and both are short.
    const reference = row.verse_reference ?? null;
    const verse = row.verse_text ?? null;
    if ((reference === null) !== (verse === null)) fail("23514", "affirmation_verse_pair");
    if (!TRANSLATION_CODES.includes(String(row.verse_translation))) {
      fail("23514", "daily_affirmations_verse_translation_check");
    }
    if (
      typeof verse === "string" &&
      (verse.length === 0 || verse.length > 200 || String(reference).length === 0 || String(reference).length > 60)
    ) {
      fail("23514", "affirmation_verse_length");
    }
  }
  if (table === "scholar_conversations") {
    if (!world.users.some((user) => user.id === row.user_id)) fail("23503", "scholar_conversations_user_id_fkey");
    if (inserting && world.conversations.some((other) => other.id === row.id)) {
      fail("23505", "scholar_conversations_pkey");
    }
    if (row.entry_id !== null) {
      const entry = world.entries.find((candidate) =>
        candidate.id === row.entry_id && candidate.user_id === row.user_id
      );
      if (!entry) fail("23503", "scholar_conversations_entry_user_fkey");
      const clash = world.conversations.some((other) =>
        other !== row && other.id !== row.id && other.user_id === row.user_id && other.entry_id === row.entry_id
      );
      if (clash) fail("23505", "scholar_conversations_user_entry_key");
    }
    if (row.title !== null && (typeof row.title !== "string" || row.title.length < 1 || row.title.length > 60)) {
      fail("23514", "scholar_conversations_title_length");
    }
  }
  if (table === "scholar_messages") {
    if (inserting && world.messages.some((other) => other.id === row.id)) fail("23505", "scholar_messages_pkey");
    if (!["user", "scholar"].includes(String(row.role))) fail("23514", "scholar_messages_role_check");
    if (!["pending", "ready", "failed"].includes(String(row.status))) fail("23514", "scholar_messages_status_check");
    if (row.input_type !== null && !["text", "audio"].includes(String(row.input_type))) {
      fail("23514", "scholar_messages_input_type_check");
    }
    if ((row.role === "scholar") !== (row.reply_to !== null)) fail("23514", "scholar_messages_reply_shape");
    if (row.content !== null && new TextEncoder().encode(JSON.stringify(row.content)).length > 16_384) {
      fail("23514", "scholar_messages_content_size");
    }
    const conversation = world.conversations.find((candidate) =>
      candidate.id === row.conversation_id && candidate.user_id === row.user_id
    );
    if (!conversation) fail("23503", "scholar_messages_conversation_user_fkey");
    if (row.reply_to !== null) {
      if (!world.messages.some((candidate) => candidate.id === row.reply_to)) {
        fail("23503", "scholar_messages_reply_to_fkey");
      }
      const answered = world.messages.some((other) =>
        other !== row && other.id !== row.id && other.reply_to === row.reply_to
      );
      if (answered) fail("23505", "scholar_messages_reply_to_key");
    }
  }
  if (table === "scholar_voice_sessions") {
    for (const column of ["id", "user_id", "conversation_id", "voice"]) {
      if (typeof row[column] !== "string") fail("23502", `${column} is null`);
    }
    if (inserting && world.voiceSessions.some((other) => other.id === row.id)) {
      fail("23505", "scholar_voice_sessions_pkey");
    }
    if (!world.users.some((user) => user.id === row.user_id)) fail("23503", "scholar_voice_sessions_user_id_fkey");
    const whole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);
    if (!whole(row.seconds) || row.seconds < 0 || row.seconds > 1900) {
      fail("23514", "scholar_voice_sessions_seconds_range");
    }
    if (!whole(row.turns) || row.turns < 0) fail("23514", "scholar_voice_sessions_turns_min");
    const cap = row.cap_seconds ?? null;
    if (cap !== null && (!whole(cap) || cap < 30 || cap > 600)) fail("23514", "scholar_voice_sessions_cap_range");
    const voice = String(row.voice);
    if (voice.length < 1 || voice.length > 24) fail("23514", "scholar_voice_sessions_voice_length");
  }
  checkGroups(table, row, world, inserting, fail);
  if (table === "deleted_devotionals") {
    for (const column of ["entry_id", "user_id", "made_at"]) {
      if (typeof row[column] !== "string") fail("23502", `${column} is null`);
    }
    if (!world.users.some((user) => user.id === row.user_id)) fail("23503", "deleted_devotionals_user_id_fkey");
    if (world.deletedDevotionals.some((other) => other.entry_id === row.entry_id)) {
      fail("23505", "deleted_devotionals_pkey");
    }
  }
}

// Prompt 47 (supabase/migrations/20261218120000_reading_groups.sql): the reading groups' checks, keys and foreign keys, and the
// two new columns of users_profile and reading_journeys.
const INVITE_CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const CLERK_IMAGE = /^https:\/\/img\.clerk\.com\/\S+$/;
const GROUP_REPORT_REASONS = ["unkind", "inappropriate", "spam", "worried"];
const REPORT_RESOLUTIONS = ["noted", "post_removed", "member_removed", "leader_struck", "group_delisted"];
const GROUP_TABLES = new Set([
  "reading_groups",
  "reading_group_members",
  "reading_group_posts",
  "reading_group_hearts",
  "reading_group_reports",
  "user_blocks",
  "group_encouragements",
  "push_tokens",
  "reading_group_requests",
  "reading_group_waiting_posts",
  "friend_profiles",
  "friendships",
  "friend_requests",
  "friend_links",
  "friend_reports",
  "prayer_requests",
  "prayer_request_friends",
  "prayer_responses",
  "friend_shares",
  "friend_share_hearts",
]);
const ENCOURAGEMENT_KEYS = ["keep_going", "praying", "together"];
// Prompt 50: a group's listing, a request's answer, and the days and caps the migration holds.
const GROUP_VISIBILITIES = ["private", "discoverable"];
const GROUP_JOIN_RULES = ["invite", "request", "anyone"];
const REQUEST_DECISIONS = ["welcomed", "declined", "lapsed"];
const DAY_MS = 24 * 60 * 60 * 1000;
const memberCap = (group: Row) => (group.visibility === "discoverable" ? 200 : 50);
const PUSH_TOKEN = /^Expo(nent)?PushToken\[[^\s]+\]$/;

function checkGroups(
  table: string,
  row: Row,
  world: World,
  inserting: boolean,
  fail: (code: string, m: string) => never,
) {
  const text = (value: unknown, min: number, max: number) =>
    typeof value === "string" && [...value].length >= min && [...value].length <= max;
  const isUser = (id: unknown) => world.users.some((user) => user.id === id);
  if (table === "users_profile") {
    if ((row.group_name ?? null) !== null && !text(row.group_name, 1, 40)) {
      fail("23514", "users_profile_group_name_check");
    }
    // Prompt 43b: one of the four codes.
    if (!TRANSLATION_CODES.includes(String(row.bible_translation))) {
      fail("23514", "users_profile_bible_translation_check");
    }
  }
  if (table === "reading_journeys") {
    const yearOne = row.year_one ?? null;
    if (yearOne !== null && (typeof yearOne !== "number" || yearOne < 2000 || yearOne > 2200)) {
      fail("23514", "reading_journeys_year_one_check");
    }
    if ((row.group_id ?? null) !== null && yearOne === null) fail("23514", "reading_journeys_group_year_check");
    if ((row.group_id ?? null) !== null && !world.groups.some((group) => group.id === row.group_id)) {
      fail("23503", "reading_journeys_group_id_fkey");
    }
  }
  if (table === "reading_groups") {
    if (!text(row.name, 1, 60)) fail("23514", "reading_groups_name_check");
    if (!INVITE_CODE.test(String(row.invite_code))) fail("23514", "reading_groups_invite_code_check");
    if (world.groups.some((other) => other !== row && other.id !== row.id && other.invite_code === row.invite_code)) {
      fail("23505", "reading_groups_invite_code_key");
    }
    if (inserting && world.groups.some((other) => other.id === row.id)) fail("23505", "reading_groups_pkey");
    if (!isUser(row.leader_id)) fail("23503", "reading_groups_leader_id_fkey");
    // The trigger of prompt 54 comes before the foreign key: a group reads one of the fifteen.
    if (PLAN_CATALOG.some((plan) => plan.id === row.plan_id && plan.kind === "short")) {
      fail("23514", "reading_groups_plan");
    }
    if (!PLAN_CATALOG.some((plan) => plan.id === row.plan_id)) fail("23503", "reading_groups_plan_id_fkey");
    // Prompt 50: private exactly when invitation only, and a description only on a discoverable group, 1 to 200 characters.
    if (!GROUP_VISIBILITIES.includes(String(row.visibility))) fail("23514", "reading_groups_visibility_check");
    if (
      !GROUP_JOIN_RULES.includes(String(row.join_rule)) ||
      (row.visibility === "private") !== (row.join_rule === "invite")
    ) {
      fail("23514", "reading_groups_join_rule_check");
    }
    if ((row.description ?? null) !== null && (!text(row.description, 1, 200) || row.visibility !== "discoverable")) {
      fail("23514", "reading_groups_description_check");
    }
  }
  if (table === "reading_group_requests") {
    if (!text(row.display_name, 1, 40)) fail("23514", "reading_group_requests_display_name_check");
    if ((row.picture_url ?? null) !== null && !CLERK_IMAGE.test(String(row.picture_url))) {
      fail("23514", "reading_group_requests_picture_url_check");
    }
    if ((row.decision ?? null) !== null && !REQUEST_DECISIONS.includes(String(row.decision))) {
      fail("23514", "reading_group_requests_decision_check");
    }
    if (((row.decision ?? null) === null) !== ((row.decided_at ?? null) === null)) {
      fail("23514", "reading_group_requests_decided_check");
    }
    if (!world.groups.some((group) => group.id === row.group_id)) fail("23503", "reading_group_requests_group_id_fkey");
    if (!isUser(row.user_id)) fail("23503", "reading_group_requests_user_id_fkey");
    if (inserting && world.groupRequests.some((other) => other.id === row.id)) {
      fail("23505", "reading_group_requests_pkey");
    }
    // One waiting request per person and group (a partial unique index).
    if (
      (row.decided_at ?? null) === null &&
      world.groupRequests.some((other) =>
        other !== row && other.id !== row.id && other.group_id === row.group_id && other.user_id === row.user_id &&
        (other.decided_at ?? null) === null
      )
    ) {
      fail("23505", "reading_group_requests_waiting_key");
    }
  }
  if (table === "reading_group_members") {
    // Prompt 48's trigger: a member who left or was removed keeps no fact.
    if ((row.left_at ?? null) !== null) Object.assign(row, { finished_on: null, days_read: null });
    for (const column of ["share_finished_days", "share_progress", "welcome_encouragement", "notifications_on"]) {
      if (typeof row[column] !== "boolean") fail("23502", `${column} is null`);
    }
    if (row.share_finished_days === false && (row.finished_on ?? null) !== null) {
      fail("23514", "reading_group_members_finished_on_check");
    }
    const daysRead = row.days_read ?? null;
    if (
      (row.share_progress === false && daysRead !== null) ||
      (daysRead !== null &&
        (typeof daysRead !== "number" || !Number.isInteger(daysRead) || daysRead < 0 || daysRead > 1460))
    ) {
      fail("23514", "reading_group_members_days_read_check");
    }
    if (!text(row.display_name, 1, 40)) fail("23514", "reading_group_members_display_name_check");
    if ((row.picture_url ?? null) !== null && !CLERK_IMAGE.test(String(row.picture_url))) {
      fail("23514", "reading_group_members_picture_url_check");
    }
    if ((row.removed_at ?? null) !== null && (row.left_at ?? null) === null) {
      fail("23514", "reading_group_members_removed_check");
    }
    if (!world.groups.some((group) => group.id === row.group_id)) fail("23503", "reading_group_members_group_id_fkey");
    if (!isUser(row.user_id)) fail("23503", "reading_group_members_user_id_fkey");
    if (
      inserting &&
      world.groupMembers.some((other) => other.group_id === row.group_id && other.user_id === row.user_id)
    ) {
      fail("23505", "reading_group_members_pkey");
    }
  }
  // Prompt 50c: a post that waits meets a post's checks, and a reply its rule (the same trigger).
  if (table === "reading_group_posts" || table === "reading_group_waiting_posts") {
    const stored = table === "reading_group_posts" ? world.groupPosts : world.groupWaiting;
    if (typeof row.day !== "number" || !Number.isInteger(row.day) || row.day < 1 || row.day > 1460) {
      fail("23514", `${table}_day_check`);
    }
    if (!text(row.body, 1, 1000)) fail("23514", `${table}_body_check`);
    if (!world.groups.some((group) => group.id === row.group_id)) fail("23503", `${table}_group_id_fkey`);
    if (!isUser(row.user_id)) fail("23503", `${table}_user_id_fkey`);
    if (inserting && stored.some((other) => other.id === row.id)) fail("23505", `${table}_pkey`);
    if ((row.parent_id ?? null) !== null) {
      const parent = world.groupPosts.find((other) => other.id === row.parent_id);
      if (!parent) fail("23503", "reading_group_posts_parent_id_fkey");
      if (parent?.group_id !== row.group_id || parent?.day !== row.day || (parent?.parent_id ?? null) !== null) {
        fail("23514", "reading_group_posts_reply");
      }
    }
  }
  if (table === "reading_group_hearts") {
    if (!world.groupPosts.some((post) => post.id === row.post_id)) fail("23503", "reading_group_hearts_post_id_fkey");
    if (!isUser(row.user_id)) fail("23503", "reading_group_hearts_user_id_fkey");
    if (
      inserting && world.groupHearts.some((other) => other.post_id === row.post_id && other.user_id === row.user_id)
    ) {
      fail("23505", "reading_group_hearts_pkey");
    }
  }
  if (table === "reading_group_reports") {
    if (!GROUP_REPORT_REASONS.includes(String(row.reason))) fail("23514", "reading_group_reports_reason_check");
    // Prompt 50: a post, a member, or the group itself (neither); "worried" only about a post or a member. Prompt 50b: one
    // report per reporter and target, for good, and a resolution exactly when the report is answered.
    const targets = [row.post_id, row.reported_user_id].filter((value) => (value ?? null) !== null).length;
    if (targets > 1) fail("23514", "reading_group_reports_target_check");
    if (row.reason === "worried" && targets !== 1) fail("23514", "reading_group_reports_worried_check");
    if ((row.resolution ?? null) !== null && !REPORT_RESOLUTIONS.includes(String(row.resolution))) {
      fail("23514", "reading_group_reports_resolution_check");
    }
    if (((row.resolution ?? null) === null) !== ((row.resolved_at ?? null) === null)) {
      fail("23514", "reading_group_reports_resolved_check");
    }
    if ((row.overturned_at ?? null) !== null && (row.resolved_at ?? null) === null) {
      fail("23514", "reading_group_reports_overturned_check");
    }
    const sameTarget = (other: Row) =>
      other !== row && other.id !== row.id && other.reporter_id === row.reporter_id &&
      (other.post_id ?? null) === (row.post_id ?? null) &&
      (other.reported_user_id ?? null) === (row.reported_user_id ?? null) &&
      ((row.post_id ?? null) !== null || other.group_id === row.group_id);
    if (world.groupReports.some(sameTarget)) {
      fail(
        "23505",
        (row.post_id ?? null) !== null
          ? "reading_group_reports_post_key"
          : (row.reported_user_id ?? null) !== null
          ? "reading_group_reports_member_key"
          : "reading_group_reports_group_key",
      );
    }
    if (!isUser(row.reporter_id)) fail("23503", "reading_group_reports_reporter_id_fkey");
    if (!world.groups.some((group) => group.id === row.group_id)) fail("23503", "reading_group_reports_group_id_fkey");
    if ((row.post_id ?? null) !== null && !world.groupPosts.some((post) => post.id === row.post_id)) {
      fail("23503", "reading_group_reports_post_id_fkey");
    }
    if ((row.reported_user_id ?? null) !== null && !isUser(row.reported_user_id)) {
      fail("23503", "reading_group_reports_reported_user_id_fkey");
    }
  }
  if (table === "group_encouragements") {
    if (!ENCOURAGEMENT_KEYS.includes(String(row.line))) fail("23514", "group_encouragements_line_check");
    if (row.sender_id === row.recipient_id) fail("23514", "group_encouragements_not_self");
    if (!world.groups.some((group) => group.id === row.group_id)) fail("23503", "group_encouragements_group_id_fkey");
    if (!isUser(row.sender_id)) fail("23503", "group_encouragements_sender_id_fkey");
    if (!isUser(row.recipient_id)) fail("23503", "group_encouragements_recipient_id_fkey");
  }
  if (table === "push_tokens") {
    if (typeof row.token !== "string" || [...row.token].length > 200 || !PUSH_TOKEN.test(row.token)) {
      fail("23514", "push_tokens_token_check");
    }
    if (row.platform !== "ios") fail("23514", "push_tokens_platform_check");
    if (((row.last_ticket_id ?? null) === null) !== ((row.last_ticket_at ?? null) === null)) {
      fail("23514", "push_tokens_ticket_check");
    }
    if (!isUser(row.user_id)) fail("23503", "push_tokens_user_id_fkey");
    if (inserting && world.pushTokens.some((other) => other !== row && other.token === row.token)) {
      fail("23505", "push_tokens_pkey");
    }
  }
  // Prompt 55 (supabase/migrations/20261224210000_friends.sql): the checks, keys and foreign keys of friends.
  const inFriends = (id: unknown) => world.friendProfiles.some((other) => other.user_id === id);
  if (table === "friend_profiles") {
    if (!text(row.display_name, 1, 40)) fail("23514", "friend_profiles_name_check");
    if ((row.picture_url ?? null) !== null && !CLERK_IMAGE.test(String(row.picture_url))) {
      fail("23514", "friend_profiles_picture_check");
    }
    if (!INVITE_CODE.test(String(row.code))) fail("23514", "friend_profiles_code_check");
    if (!isUser(row.user_id)) fail("23503", "friend_profiles_user_id_fkey");
    if (inserting && inFriends(row.user_id)) fail("23505", "friend_profiles_pkey");
    if (world.friendProfiles.some((other) => other.user_id !== row.user_id && other.code === row.code)) {
      fail("23505", "friend_profiles_code_key");
    }
  }
  if (table === "friendships") {
    if (!(String(row.user_low) < String(row.user_high))) fail("23514", "friendships_order_check");
    if (![row.user_low, row.user_high].includes(row.asked_by)) fail("23514", "friendships_asked_check");
    if (!inFriends(row.user_low) || !inFriends(row.user_high)) fail("23503", "friendships_user_fkey");
    if (
      inserting &&
      world.friendships.some((other) => other.user_low === row.user_low && other.user_high === row.user_high)
    ) {
      fail("23505", "friendships_pkey");
    }
  }
  if (table === "friend_requests") {
    if (row.from_id === row.to_id) fail("23514", "friend_requests_not_self_check");
    if (!inFriends(row.from_id)) fail("23503", "friend_requests_from_id_fkey");
    if (!isUser(row.to_id)) fail("23503", "friend_requests_to_id_fkey");
    if (inserting && world.friendRequests.some((other) => other.from_id === row.from_id && other.to_id === row.to_id)) {
      fail("23505", "friend_requests_pkey");
    }
  }
  if (table === "friend_reports") {
    const reasons = ["unkind", "inappropriate", "spam", ...((row.request_id ?? null) === null ? [] : ["worried"])];
    if (!reasons.includes(String(row.reason))) fail("23514", "friend_reports_reason_check");
    if (row.reporter_id === row.reported_user_id) fail("23514", "friend_reports_not_self_check");
    if (!isUser(row.reporter_id) || !isUser(row.reported_user_id)) fail("23503", "friend_reports_user_fkey");
  }
  // Prompt 56 (supabase/migrations/20261225120000_prayer_requests.sql).
  if (table === "prayer_requests") {
    if (!text(row.words, 10, 500)) fail("23514", "prayer_requests_words_check");
    const line = row.answer_line ?? null;
    if (line !== null && ((row.answered_at ?? null) === null || !text(line, 1, 200))) {
      fail("23514", "prayer_requests_answer_check");
    }
    if (!inFriends(row.user_id)) fail("23503", "prayer_requests_user_id_fkey");
    if (inserting && world.prayerRequests.some((other) => other.id === row.id)) fail("23505", "prayer_requests_pkey");
  }
  // Prompt 57 (supabase/migrations/20261225180000_friend_shares.sql): a place that runs forward or a plan, never both and never neither.
  if (table === "friend_shares") {
    const place = [row.book, row.chapter, row.first_verse, row.last_verse].map((part) => part ?? null);
    const between = (value: unknown, low: number, high: number) => Number(value) >= low && Number(value) <= high;
    const right = (row.plan_id ?? null) === null
      ? /^[1-3A-Z][A-Z]{2}$/.test(String(place[0])) && between(place[1] ?? 0, 1, 150) &&
        between(place[2] ?? 0, 1, 176) &&
        between(place[3] ?? 0, Number(place[2]), 176)
      : place.every((part) => part === null);
    if (!right) fail("23514", "friend_shares_what_check");
    if (!inFriends(row.user_id)) fail("23503", "friend_shares_user_id_fkey");
    if ((row.plan_id ?? null) !== null && planInfo(String(row.plan_id)) === null) {
      fail("23503", "friend_shares_plan_id_fkey");
    }
  }
  if (table === "user_blocks") {
    if (row.blocker_id === row.blocked_id) fail("23514", "user_blocks_not_self");
    if (!text(row.blocked_name, 1, 40)) fail("23514", "user_blocks_blocked_name_check");
    if (!isUser(row.blocker_id)) fail("23503", "user_blocks_blocker_id_fkey");
    if (!isUser(row.blocked_id)) fail("23503", "user_blocks_blocked_id_fkey");
    if (
      inserting &&
      world.userBlocks.some((other) => other.blocker_id === row.blocker_id && other.blocked_id === row.blocked_id)
    ) {
      fail("23505", "user_blocks_pkey");
    }
  }
}

// Prompt 55: what goes with a name for friends (on delete cascade): every friendship, and every request the person sent. Prompt 56: their
// prayer requests, their place in others' and their prayers. Prompt 57: what they shared and the hearts they gave.
function dropFromFriends(world: World, users: ReadonlySet<unknown>): void {
  const keep = (list: Row[], kept: (row: Row) => boolean) => list.splice(0, list.length, ...list.filter(kept));
  keep(world.friendProfiles, (row) => !users.has(row.user_id));
  keep(world.friendships, (row) => !users.has(row.user_low) && !users.has(row.user_high));
  keep(world.friendRequests, (row) => !users.has(row.from_id));
  keep(world.friendLinks, (row) => !users.has(row.user_id) && !users.has(row.used_by));
  dropPrayerRequests(world, world.prayerRequests.filter((row) => users.has(row.user_id)));
  keep(world.prayerFriends, (row) => !users.has(row.friend_id));
  keep(world.prayerResponses, (row) => !users.has(row.user_id));
  dropShares(world, world.friendShares.filter((row) => users.has(row.user_id)));
  keep(world.shareHearts, (row) => !users.has(row.user_id));
}
// The hearts go with a share.
function dropShares(world: World, shares: Row[]): void {
  const gone = new Set(shares.map((row) => row.id));
  const keep = (list: Row[], kept: (row: Row) => boolean) => list.splice(0, list.length, ...list.filter(kept));
  keep(world.shareHearts, (row) => !gone.has(row.share_id));
  keep(world.friendShares, (row) => !gone.has(row.id));
}
// What goes with a deleted prayer request. A report about it stays (it has no foreign key).
function dropPrayerRequests(world: World, requests: Row[]): void {
  const gone = new Set(requests.map((row) => row.id));
  for (const list of [world.prayerFriends, world.prayerResponses]) {
    list.splice(0, list.length, ...list.filter((row) => !gone.has(row.request_id)));
  }
  world.prayerRequests.splice(
    0,
    world.prayerRequests.length,
    ...world.prayerRequests.filter((row) => !gone.has(row.id)),
  );
}

// The migration's two triggers: a block ends what is between the two, and a bar takes the person out of Friends.
function blockEndsFriends(world: World, a: unknown, b: unknown): void {
  const between = (one: unknown, other: unknown) => (one === a && other === b) || (one === b && other === a);
  const keep = (list: Row[], kept: (row: Row) => boolean) => list.splice(0, list.length, ...list.filter(kept));
  keep(world.friendships, (row) => !between(row.user_low, row.user_high));
  keep(world.friendRequests, (row) => !between(row.from_id, row.to_id));
}
function barEndsFriends(world: World, user: unknown): void {
  const kept = world.friendRequests.filter((row) => row.to_id !== user);
  world.friendRequests.splice(0, world.friendRequests.length, ...kept);
  dropFromFriends(world, new Set([user]));
}

const FRIENDS_MAX = 150;
const LINKS_PER_DAY = 20;
const REQUESTS_MAX = 20;
const REQUEST_DAYS = 30;
const standsStill = (row: Row) => Date.parse(String(row.created_at)) > Date.now() - REQUEST_DAYS * DAY_MS;
const friendPair = (a: unknown, b: unknown) => {
  const [user_low, user_high] = [String(a), String(b)].sort((x, y) => (x < y ? -1 : 1));
  return { user_low, user_high };
};

// ask_friend, answer_friend_request and report_friend (with strike_friend), one word each, and friends_home, as the migration writes
// them, rule for rule and in its order. What the database alone can prove is proven by rls_selftest.sql (checks 197 to 214).
function friendRpc(world: World, name: string, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  world.rpcCalls.push({ name, args: { ...args } });
  if (world.fail.groupRpc > 0) {
    world.fail.groupRpc -= 1;
    throw new PgError(500, "XX000", `${name} failed`);
  }
  switch (name) {
    case "friends_home":
      return jsonResponse(200, friendsHome(world, args.p_user));
    case "friend_prayers":
      return jsonResponse(200, friendPrayers(world, args.p_user));
    case "prayer_request_audience":
      return jsonResponse(200, prayerAudience(world, args));
    case "friend_feed":
      return jsonResponse(200, friendFeed(world, args.p_user));
    case "friend_inbox":
      return jsonResponse(200, friendInbox(world, args.p_user));
    case "share_with_friends":
      return jsonResponse(200, shareWithFriends(world, args));
    case "heart_share":
      return jsonResponse(200, heartShare(world, args));
    case "ask_friend":
      return jsonResponse(200, askFriend(world, args));
    case "make_friend_link":
      return jsonResponse(200, makeFriendLink(world, args));
    case "answer_friend_request":
      return jsonResponse(200, answerFriend(world, args));
    case "share_prayer_request":
      return jsonResponse(200, sharePrayer(world, args));
    case "pray_for_request":
      return jsonResponse(200, prayFor(world, args));
    case "report_prayer_request":
      return jsonResponse(200, reportPrayer(world, args));
    default:
      return jsonResponse(200, reportFriend(world, args));
  }
}

// ---- prayer requests (prompt 56): the migration's functions in its order (rls_selftest.sql, checks 215 to 229) -----------------
const friendsOf = (world: World, me: unknown) =>
  world.friendships.filter((row) => row.user_low === me || row.user_high === me)
    .map((row) => row.user_low === me ? row.user_high : row.user_low);
const responsesTo = (world: World, request: unknown, me?: unknown) =>
  world.prayerResponses.filter((row) => row.request_id === request && (me === undefined || row.user_id === me));
const within30 = (moment: unknown) =>
  (moment ?? null) !== null && Date.parse(String(moment)) > Date.now() - REQUEST_DAYS * DAY_MS;

function prayerShown(world: World, friend: unknown, id: unknown): boolean {
  const request = world.prayerRequests.find((row) => row.id === id);
  if (request === undefined || (request.hidden_at ?? null) !== null) return false;
  if (!world.prayerFriends.some((row) => row.request_id === id && row.friend_id === friend)) return false;
  if (!isFriend(world, request.user_id, friend)) return false;
  if (
    world.friendReports.some((row) => row.request_id === id && row.reporter_id === friend && row.reason !== "worried")
  ) {
    return false;
  }
  return within30(request.created_at) || (within30(request.answered_at) && responsesTo(world, id, friend).length > 0);
}

const prayerAudience = (world: World, { p_request: id, p_prayed: prayed }: Row) =>
  world.prayerFriends.filter((row) =>
    row.request_id === id && prayerShown(world, row.friend_id, id) &&
    (prayed !== true || responsesTo(world, id, row.friend_id).length > 0)
  ).map((row) => row.friend_id);

function sharePrayer(world: World, { p_user: me, p_request: id, p_words: words, p_friends: chosen }: Row): string {
  if (typeof me !== "string" || typeof id !== "string" || typeof words !== "string") {
    throw new PgError(400, "22023", "a person, an id and words are required");
  }
  if (world.prayerRequests.some((row) => row.id === id && row.user_id === me)) return "already";
  const today = world.prayerRequests.filter((row) =>
    row.user_id === me && Date.parse(String(row.created_at)) > Date.now() - DAY_MS
  );
  if (today.length >= 5) return "limit";
  const friends = friendsOf(world, me).filter((other) =>
    (chosen ?? null) === null || (chosen as unknown[]).includes(other)
  );
  if (friends.length === 0) return "nobody";
  const request: Row = {
    id,
    user_id: me,
    words,
    created_at: world.now(),
    answered_at: null,
    answer_line: null,
    hidden_at: null,
  };
  check("prayer_requests", request, world);
  world.prayerRequests.push(request);
  for (const friend of friends) world.prayerFriends.push({ request_id: id, friend_id: friend });
  return "shared";
}

function prayFor(world: World, { p_user: me, p_request: id, p_day: day }: Row): string {
  if (typeof me !== "string" || typeof id !== "string" || typeof day !== "string") {
    throw new PgError(400, "22023", "a person, a request and a day are required");
  }
  if (!prayerShown(world, me, id)) return "invalid";
  if ((world.prayerRequests.find((row) => row.id === id)?.answered_at ?? null) !== null) return "answered";
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const tell = !responsesTo(world, id).some((row) => row.user_id === me || Date.parse(String(row.prayed_at)) > hourAgo);
  if (responsesTo(world, id, me).some((row) => row.day === day)) return "already";
  world.prayerResponses.push({ request_id: id, user_id: me, day, prayed_at: world.now() });
  return tell ? "told" : "kept";
}

function reportPrayer(world: World, { p_user: me, p_request: id, p_reason: reason }: Row): string {
  if (typeof me !== "string" || typeof id !== "string" || typeof reason !== "string") {
    throw new PgError(400, "22023", "a person, a request and a reason are required");
  }
  if (!prayerShown(world, me, id)) return "invalid";
  const request = world.prayerRequests.find((row) => row.id === id) as Row;
  let report = world.friendReports.find((row) => row.request_id === id && row.reporter_id === me);
  if (report !== undefined) {
    if (report.reason !== "worried" || reason === "worried") return "already";
    Object.assign(report, { reason, created_at: world.now() });
  } else {
    report = {
      id: crypto.randomUUID(),
      reporter_id: me,
      reported_user_id: request.user_id,
      request_id: id,
      reason,
      created_at: world.now(),
      resolution: null,
      overturned_at: null,
    };
    check("friend_reports", report, world);
    world.friendReports.push(report);
  }
  let said = "noted";
  if (reason !== "worried") {
    const voices = countedVoices(world, (row) => row.request_id === id && row.reason !== "worried");
    if (voices.length >= 2) {
      request.hidden_at = world.now();
      said = strikeFriend(world, String(request.user_id), voices) === "barred" ? "barred" : "removed";
    }
  }
  report.resolution = said;
  return said;
}

function friendPrayers(world: World, me: unknown): Row {
  const newest = (a: Row, b: Row) => {
    const at = (row: Row) => Math.max(Date.parse(String(row.sharedAt)), Date.parse(String(row.answeredAt)) || 0);
    return at(b) - at(a) || String(a.requestId).localeCompare(String(b.requestId));
  };
  const friends = friendsOf(world, me);
  const said = (row: Row) => ({
    requestId: row.id,
    words: row.words,
    sharedAt: row.created_at,
    answeredAt: row.answered_at ?? null,
    answerLine: row.answer_line ?? null,
  });
  return {
    asked: world.prayerRequests.filter((row) => prayerShown(world, me, row.id)).map((row) => ({
      ...said(row),
      userId: row.user_id,
      prayedOn: responsesTo(world, row.id, me).map((response) => String(response.day)).sort().at(-1) ?? null,
    })).sort(newest).slice(0, 50),
    mine: world.prayerRequests.filter((row) => row.user_id === me && (row.hidden_at ?? null) === null).map((row) => {
      const latest = responsesTo(world, row.id).filter((response) => friends.includes(response.user_id))
        .sort((a, b) => String(b.prayed_at).localeCompare(String(a.prayed_at)));
      const prayed = [...new Set(latest.map((response) => response.user_id))];
      return {
        ...said(row),
        shown: within30(row.created_at) || (within30(row.answered_at) && prayed.length > 0),
        sharedWith: world.prayerFriends.filter((to) =>
          to.request_id === row.id && friends.includes(to.friend_id)
        ).length,
        prayed,
      };
    }).sort(newest).slice(0, 50),
  };
}

// ---- what friends share, and the bell (prompt 57): the migration's functions in its order (rls_selftest.sql, checks 230 to 241) --
const momentOf = (row: Row, key = "created_at") => Date.parse(String(row[key]));

function shareWithFriends(world: World, args: Row): string {
  const { p_user: me, p_book: book, p_chapter: chapter, p_first: first, p_last: last, p_plan: plan } = args;
  if (typeof me !== "string" || ((book ?? null) === null) === ((plan ?? null) === null)) {
    throw new PgError(400, "22023", "a person, and a verse or a plan, are required");
  }
  if (friendsOf(world, me).length === 0) return "nobody";
  const mine = () => world.friendShares.filter((row) => row.user_id === me);
  dropShares(world, mine().filter((row) => !within30(row.created_at)));
  const what: Row = { book, chapter, first_verse: first, last_verse: last, plan_id: plan };
  const same = mine().find((row) =>
    Object.entries(what).every(([key, value]) => (row[key] ?? null) === (value ?? null))
  );
  if (same !== undefined) same.created_at = world.now();
  else {
    const share: Row = { id: crypto.randomUUID(), user_id: me, ...what, created_at: world.now() };
    check("friend_shares", share, world);
    world.friendShares.push(share);
  }
  // The newest three stay. Two of one moment: the one shared last is the newer.
  const order = mine().map((row, index) => ({ row, index }));
  order.sort((a, b) => momentOf(b.row) - momentOf(a.row) || b.index - a.index);
  dropShares(world, order.slice(3).map(({ row }) => row));
  return "shared";
}

function heartShare(world: World, { p_user: me, p_share: id, p_on: on }: Row): string {
  if (typeof me !== "string" || typeof id !== "string" || typeof on !== "boolean") {
    throw new PgError(400, "22023", "a person, a share and an answer are required");
  }
  const share = world.friendShares.find((row) => row.id === id && within30(row.created_at));
  if (share === undefined || share.user_id === me || !isFriend(world, share.user_id, me)) return "invalid";
  const at = world.shareHearts.findIndex((row) => row.share_id === id && row.user_id === me);
  if (on && at < 0) world.shareHearts.push({ share_id: id, user_id: me, created_at: world.now() });
  if (!on && at >= 0) world.shareHearts.splice(at, 1);
  return "ok";
}

function friendFeed(world: World, me: unknown): Row[] {
  const friends = friendsOf(world, me);
  const newest = (a: Row, b: Row) => momentOf(b) - momentOf(a) || String(a.id).localeCompare(String(b.id));
  const now = world.friendShares.filter((row) => within30(row.created_at)).sort(newest);
  const theirs = now.filter((row) => friends.includes(row.user_id)).slice(0, 20);
  return now.filter((row) => row.user_id === me || theirs.includes(row)).map((row) => {
    const hearts = world.shareHearts.filter((heart) => heart.share_id === row.id);
    return {
      shareId: row.id,
      userId: row.user_id,
      book: row.book ?? null,
      chapter: row.chapter ?? null,
      first: row.first_verse ?? null,
      last: row.last_verse ?? null,
      planId: row.plan_id ?? null,
      sharedAt: row.created_at,
      hearted: hearts.some((heart) => heart.user_id === me),
      hearts: row.user_id !== me ? null : hearts.filter((heart) => friends.includes(heart.user_id))
        .sort((a, b) => momentOf(b) - momentOf(a)).map((heart) => heart.user_id),
    };
  });
}

function friendInbox(world: World, me: unknown): Row {
  const profile = world.friendProfiles.find((row) => row.user_id === me);
  if (profile === undefined) return { seenAt: null, items: [] };
  const friends = friendsOf(world, me);
  const said: { kind: string; userId: unknown; at: unknown }[] = [];
  const say = (kind: string, userId: unknown, at: unknown) => void said.push({ kind, userId, at });
  for (const row of world.friendRequests) {
    if (row.to_id === me && (row.passed_at ?? null) === null) say("request", row.from_id, row.created_at);
  }
  for (const row of world.friendships) {
    if (row.asked_by === me) say("friend", row.user_low === me ? row.user_high : row.user_low, row.created_at);
  }
  for (const request of world.prayerRequests) {
    if (request.user_id === me) {
      if ((request.hidden_at ?? null) !== null) continue;
      for (const row of responsesTo(world, request.id)) {
        if (friends.includes(row.user_id)) say("prayed", row.user_id, row.prayed_at);
      }
    } else if (prayerShown(world, me, request.id)) {
      if ((request.answered_at ?? null) === null) say("asked", request.user_id, request.created_at);
      else if (responsesTo(world, request.id, me).length > 0) say("answered", request.user_id, request.answered_at);
    }
  }
  for (const heart of world.shareHearts) {
    const share = world.friendShares.find((row) => row.id === heart.share_id);
    if (share !== undefined && share.user_id === me && within30(share.created_at) && friends.includes(heart.user_id)) {
      say("hearted", heart.user_id, heart.created_at);
    }
  }
  said.sort((a, b) => Date.parse(String(b.at)) - Date.parse(String(a.at)) || a.kind.localeCompare(b.kind));
  const items = said.filter((line) => within30(line.at)).filter((line, index, all) =>
    all.findIndex((other) => other.kind === line.kind && other.userId === line.userId) === index
  );
  return { seenAt: profile.inbox_seen_at ?? null, items: items.slice(0, 50) };
}

const friendCount = (world: World, user: unknown) =>
  world.friendships.filter((row) => row.user_low === user || row.user_high === user).length;
const isFriend = (world: World, a: unknown, b: unknown) => {
  const { user_low, user_high } = friendPair(a, b);
  return world.friendships.some((row) => row.user_low === user_low && row.user_high === user_high);
};
const requestBetween = (world: World, from: unknown, to: unknown) =>
  world.friendRequests.find((row) => row.from_id === from && row.to_id === to);
const dropRequest = (world: World, row: Row | undefined) => {
  if (row !== undefined) world.friendRequests.splice(world.friendRequests.indexOf(row), 1);
};
function makeFriends(world: World, a: unknown, b: unknown, askedBy: unknown): string {
  dropRequest(world, requestBetween(world, a, b));
  dropRequest(world, requestBetween(world, b, a));
  world.friendships.push({ ...friendPair(a, b), asked_by: askedBy, created_at: world.now() });
  return "made";
}

function makeFriendLink(world: World, { p_user: me, p_code: code }: Row): string {
  if (!world.friendProfiles.some((row) => row.user_id === me)) return "no_profile";
  if ((world.users.find((row) => row.id === me)?.friends_closed_at ?? null) !== null) return "closed";
  if (friendCount(world, me) >= FRIENDS_MAX) return "full";
  const kept = world.friendLinks.filter(standsStill);
  world.friendLinks.splice(0, world.friendLinks.length, ...kept);
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const today = kept.filter((row) => row.user_id === me && Date.parse(String(row.created_at)) > dayAgo);
  if (today.length >= LINKS_PER_DAY) return "limit";
  if ([...world.friendProfiles, ...world.friendLinks].some((row) => row.code === code)) return "code_taken";
  world.friendLinks.push({ code, user_id: me, created_at: world.now(), used_by: null });
  return "made";
}

function askFriend(world: World, { p_user: me, p_code: code, p_to: member }: Row): string {
  const given = [code, member].filter((value) => (value ?? null) !== null);
  if (typeof me !== "string" || given.length !== 1) {
    throw new PgError(400, "22023", "a person, and a code or a member, are required");
  }
  const link = (code ?? null) === null
    ? undefined
    : world.friendLinks.find((row) => row.code === code && standsStill(row));
  const to = (member ?? null) !== null
    ? member
    : (link ?? world.friendProfiles.find((row) => row.code === code))?.user_id;
  if (to === undefined) return "invalid";
  if (to === me) return "self";
  const user = (id: unknown) => world.users.find((row) => row.id === id);
  if (!user(me) || !user(to)) return "invalid";
  if (!world.friendProfiles.some((row) => row.user_id === me)) return "no_profile";
  const blocked = world.userBlocks.some((row) =>
    (row.blocker_id === me && row.blocked_id === to) || (row.blocker_id === to && row.blocked_id === me)
  );
  if (blocked || (user(to)?.groups_barred_at ?? null) !== null) return "invalid";
  if (isFriend(world, me, to)) return "friends";
  const theirs = requestBetween(world, to, me);
  const unused = link !== undefined && (link.used_by ?? null) === null;
  if (unused || (theirs !== undefined && standsStill(theirs))) {
    if (friendCount(world, me) >= FRIENDS_MAX || friendCount(world, to) >= FRIENDS_MAX) return "full";
    if (unused) link.used_by = me;
    return makeFriends(world, me, to, to);
  }
  if (link !== undefined) return "invalid";
  if ((code ?? null) === null) {
    const groupsOf = (id: unknown) =>
      world.groupMembers.filter((row) => row.user_id === id && (row.left_at ?? null) === null).map((row) =>
        row.group_id
      );
    const shared = new Set(groupsOf(to));
    if (!groupsOf(me).some((id) => shared.has(id))) return "invalid";
  }
  if ((user(me)?.friends_closed_at ?? null) !== null) return "closed";
  const old = world.friendRequests.filter((row) => row.from_id === me && !standsStill(row));
  for (const row of old) dropRequest(world, row);
  if (requestBetween(world, me, to) !== undefined) return "waiting";
  if (friendCount(world, me) >= FRIENDS_MAX) return "full";
  if (world.friendRequests.filter((row) => row.from_id === me).length >= REQUESTS_MAX) return "limit";
  world.friendRequests.push({ from_id: me, to_id: to, created_at: world.now(), passed_at: null });
  return "asked";
}

function answerFriend(world: World, { p_user: me, p_from: from, p_accept: accept }: Row): string {
  if (typeof me !== "string" || typeof from !== "string" || typeof accept !== "boolean") {
    throw new PgError(400, "22023", "two people and an answer are required");
  }
  if (isFriend(world, me, from)) return "friends";
  const asked = requestBetween(world, from, me);
  if (asked === undefined || (asked.passed_at ?? null) !== null || !standsStill(asked)) return "gone";
  if (!accept) {
    asked.passed_at = world.now();
    return "passed";
  }
  if (!world.friendProfiles.some((row) => row.user_id === me)) return "no_profile";
  if (friendCount(world, me) >= FRIENDS_MAX || friendCount(world, from) >= FRIENDS_MAX) return "full";
  return makeFriends(world, me, from, from);
}

function reportFriend(world: World, { p_user: me, p_reported: person, p_reason: reason }: Row): string {
  if (typeof me !== "string" || typeof person !== "string" || typeof reason !== "string" || me === person) {
    throw new PgError(400, "22023", "two people and a reason are required");
  }
  if (!isFriend(world, me, person) && requestBetween(world, person, me) === undefined) return "invalid";
  const name = world.friendProfiles.find((row) => row.user_id === person)?.display_name;
  const about = (row: Row) => row.reported_user_id === person && (row.request_id ?? null) === null;
  const had = world.friendReports.some((row) => row.reporter_id === me && about(row));
  if (!world.userBlocks.some((row) => row.blocker_id === me && row.blocked_id === person)) {
    world.userBlocks.push({ blocker_id: me, blocked_id: person, blocked_name: name, created_at: world.now() });
  }
  blockEndsFriends(world, me, person);
  if (had) return "already";
  const report: Row = {
    id: crypto.randomUUID(),
    reporter_id: me,
    reported_user_id: person,
    request_id: null,
    reason,
    created_at: world.now(),
    resolution: null,
    overturned_at: null,
  };
  check("friend_reports", report, world);
  world.friendReports.push(report);
  const voices = countedVoices(world, about);
  report.resolution = voices.length >= 2 ? strikeFriend(world, person, voices) : "noted";
  return String(report.resolution);
}

// The people whose report counts, among the reports `about` something: an account at least 7 days old, and not undone on appeal.
function countedVoices(world: World, about: (row: Row) => boolean): unknown[] {
  const weekOld = (id: unknown) =>
    Date.parse(String(world.users.find((row) => row.id === id)?.created_at)) <= Date.now() - 7 * DAY_MS;
  const counted = world.friendReports.filter((row) =>
    about(row) && (row.overturned_at ?? null) === null && weekOld(row.reporter_id)
  );
  return [...new Set(counted.map((row) => row.reporter_id))];
}

function strikeFriend(world: World, person: string, voices: unknown[]): string {
  const profile = world.users.find((row) => row.id === person);
  if (profile === undefined || (profile.groups_barred_at ?? null) !== null) return "noted";
  const closedAt = profile.friends_closed_at ?? null;
  if (closedAt === null) {
    profile.friends_closed_at = world.now();
    for (const row of world.friendRequests.filter((asked) => asked.from_id === person)) dropRequest(world, row);
    // The trigger of 2026-12-31: the links they had sent end too.
    const kept = world.friendLinks.filter((row) => row.user_id !== person || (row.used_by ?? null) !== null);
    world.friendLinks.splice(0, world.friendLinks.length, ...kept);
    if ((profile.groups_upheld_at ?? null) === null) return "closed";
    const fresh = voices.filter((id) =>
      !world.groupReports.some((row) => row.group_id === profile.groups_upheld_group && row.reporter_id === id)
    );
    if (fresh.length < 2) return "closed";
  } else {
    const fresh = voices.filter((id) =>
      !world.friendReports.some((row) =>
        row.reported_user_id === person && row.reporter_id === id && row.reason !== "worried" &&
        String(row.created_at) <= String(closedAt)
      )
    );
    if (fresh.length < 2) return "noted";
  }
  barFromGroups(world, person);
  return "barred";
}

function friendsHome(world: World, me: unknown): Row {
  const profileOf = (id: unknown) => world.friendProfiles.find((row) => row.user_id === id);
  const mine = profileOf(me);
  const waiting = world.friendRequests.filter((row) =>
    row.to_id === me && (row.passed_at ?? null) === null && standsStill(row)
  ).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const person = (id: unknown) => {
    const row = profileOf(id) as Row;
    return { userId: row.user_id, displayName: row.display_name, pictureUrl: row.picture_url ?? null };
  };
  return {
    me: mine === undefined ? null : {
      displayName: mine.display_name,
      pictureUrl: mine.picture_url ?? null,
      code: mine.code,
      notificationsOn: mine.notifications_on,
    },
    friends: world.friendships.filter((row) => row.user_low === me || row.user_high === me)
      .map((row) => ({ ...person(row.user_low === me ? row.user_high : row.user_low), since: row.created_at }))
      .sort((a, b) => String(a.displayName).toLowerCase().localeCompare(String(b.displayName).toLowerCase())),
    requests: mine === undefined
      ? []
      : waiting.slice(0, 50).map((row) => ({ ...person(row.from_id), askedAt: row.created_at })),
    waiting: waiting.length,
    asked: world.friendRequests.filter((row) => row.from_id === me && standsStill(row)).map((row) => row.to_id),
  };
}

// What goes with deleted posts (each foreign key's on delete cascade): their hearts, their replies, the reports of them, and the
// replies that wait for a leader (prompt 50c).
function dropGroupPosts(world: World, posts: Row[]): void {
  const replies = world.groupPosts.filter((row) => posts.some((post) => post.id === row.parent_id));
  const gone = new Set([...posts, ...replies].map((row) => row.id));
  const keep = (list: Row[], kept: (row: Row) => boolean) => list.splice(0, list.length, ...list.filter(kept));
  keep(world.groupPosts, (row) => !gone.has(row.id));
  keep(world.groupHearts, (row) => !gone.has(row.post_id));
  keep(world.groupReports, (row) => !gone.has(row.post_id));
  keep(world.groupWaiting, (row) => !gone.has(row.parent_id));
}

// What goes with deleted groups: their members, posts and reports; a journey that read with one keeps reading alone (its
// group_id goes null, on delete set null, and its year_one stays).
function dropGroups(world: World, groups: Row[]): void {
  const gone = new Set(groups.map((row) => row.id));
  const keep = (list: Row[], kept: (row: Row) => boolean) => list.splice(0, list.length, ...list.filter(kept));
  keep(world.groups, (row) => !gone.has(row.id));
  keep(world.groupMembers, (row) => !gone.has(row.group_id));
  keep(world.encouragements, (row) => !gone.has(row.group_id));
  dropGroupPosts(world, world.groupPosts.filter((row) => gone.has(row.group_id)));
  keep(world.groupReports, (row) => !gone.has(row.group_id));
  // Prompt 50: its requests to join; prompt 50c: the posts that wait.
  keep(world.groupRequests, (row) => !gone.has(row.group_id));
  keep(world.groupWaiting, (row) => !gone.has(row.group_id));
  for (const journey of world.journeys) if (gone.has(journey.group_id)) journey.group_id = null;
}

const yearOf = (isoDate: unknown) => Number(String(isoDate).slice(0, 4));
const openJourneys = (world: World, userId: unknown) =>
  world.journeys.filter((row) => row.user_id === userId && (row.finished_at ?? null) === null);
// Three at a time through the whole Bible; a short plan never counts (20261226190000_short_plans_not_counted.sql).
const noPlanLeft = (world: World, userId: unknown) =>
  openJourneys(world, userId).filter((row) => !String(row.plan_id).startsWith("short-")).length >= 3;

// The migration's leave_reading_group: the member leaves (or is removed); their journeys leave the group and keep their year
// one (the open one is deleted with p_stop); a leader who goes hands the group to the member who joined first after them, and a
// group left with no member is deleted.
function leaveGroup(world: World, userId: unknown, groupId: unknown, stop: boolean, removed: boolean): string {
  const group = world.groups.find((row) => row.id === groupId);
  if (!group) return "invalid";
  const member = world.groupMembers.find((row) =>
    row.group_id === groupId && row.user_id === userId && (row.left_at ?? null) === null
  );
  if (!member) return "not_member";
  const now = world.now();
  member.left_at = now;
  member.removed_at = removed ? now : null;
  // Prompt 48's trigger: a former member keeps no fact.
  member.finished_on = null;
  member.days_read = null;
  // Prompt 50c's trigger: the posts that wait go with them.
  const waiting = world.groupWaiting.filter((row) => row.group_id !== groupId || row.user_id !== userId);
  world.groupWaiting.splice(0, world.groupWaiting.length, ...waiting);
  if (stop) {
    const open = world.journeys.filter((row) =>
      row.user_id === userId && row.group_id === groupId && (row.finished_at ?? null) === null
    );
    const gone = new Set(open.map((row) => row.id));
    world.journeys.splice(0, world.journeys.length, ...world.journeys.filter((row) => !gone.has(row.id)));
    world.readingTicks.splice(
      0,
      world.readingTicks.length,
      ...world.readingTicks.filter((tick) => !gone.has(tick.journey_id)),
    );
  }
  for (const journey of world.journeys) {
    if (journey.user_id === userId && journey.group_id === groupId) journey.group_id = null;
  }
  if (group.leader_id === userId) {
    const next = world.groupMembers
      .filter((row) => row.group_id === groupId && (row.left_at ?? null) === null)
      .sort((a, b) =>
        String(a.joined_at).localeCompare(String(b.joined_at)) || String(a.user_id).localeCompare(String(b.user_id))
      )[0];
    if (!next) {
      dropGroups(world, [group]);
      return "deleted";
    }
    group.leader_id = next.user_id;
    // Prompt 50c's trigger: a new leader decides anew.
    group.approve_posts = false;
  }
  return "ok";
}

// A new member's switches and facts (prompt 48, Decision 5): the three sharing switches and notifications on, no fact yet. A
// member who comes back keeps the switches they had.
export const NEW_MEMBER_SHARING = {
  share_finished_days: true,
  share_progress: true,
  welcome_encouragement: true,
  notifications_on: true,
  finished_on: null,
  days_read: null,
};

// Prompt 48's send_group_encouragement, as PostgREST serves an RPC: one word, with the migration's rules in its order (the
// sender a current member, the receiver another current member, no block either way, a receiver who welcomes it, once in 24
// hours from one member to another in the group). Arguments missing or an unknown line: 22023, with nothing changed.
function encourageRpc(world: World, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  world.rpcCalls.push({ name: "send_group_encouragement", args: { ...args } });
  if (world.fail.groupRpc > 0) {
    world.fail.groupRpc -= 1;
    throw new PgError(500, "XX000", "send_group_encouragement failed");
  }
  const word = (value: string) => jsonResponse(200, value);
  const { p_sender: sender, p_group: groupId, p_recipient: recipient, p_line: line } = args;
  if ([sender, groupId, recipient, line].some((value) => typeof value !== "string" || value === "")) {
    throw new PgError(400, "22023", "every argument is required");
  }
  if (!ENCOURAGEMENT_KEYS.includes(String(line))) throw new PgError(400, "22023", "unknown line");
  const current = (userId: unknown) =>
    world.groupMembers.find((row) =>
      row.group_id === groupId && row.user_id === userId && (row.left_at ?? null) === null
    );
  if (!current(sender)) return word("not_member");
  if (recipient === sender) return word("no_recipient");
  const receiver = current(recipient);
  if (!receiver) return word("no_recipient");
  if (
    world.userBlocks.some((row) =>
      (row.blocker_id === sender && row.blocked_id === recipient) ||
      (row.blocker_id === recipient && row.blocked_id === sender)
    )
  ) {
    return word("blocked");
  }
  if (receiver.welcome_encouragement !== true) return word("not_welcome");
  const since = Date.now() - 24 * 60 * 60 * 1000;
  const recent = world.encouragements.some((row) =>
    row.group_id === groupId && row.sender_id === sender && row.recipient_id === recipient &&
    Date.parse(String(row.sent_at)) > since
  );
  if (recent) return word("already");
  const row: Row = {
    id: crypto.randomUUID(),
    group_id: groupId,
    sender_id: sender,
    recipient_id: recipient,
    line,
    sent_at: world.now(),
  };
  check("group_encouragements", row, world);
  world.encouragements.push(row);
  return word("sent");
}

// The migration's five functions for reading groups, as PostgREST serves an RPC: one word each (release and bar answer
// nothing), every argument named as the migration names it.
function groupRpc(world: World, name: string, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  world.rpcCalls.push({ name, args: { ...args } });
  if (world.fail.groupRpc > 0) {
    world.fail.groupRpc -= 1;
    throw new PgError(500, "XX000", `${name} failed`);
  }
  const word = (value: string) => jsonResponse(200, value);
  const user = args.p_user;
  if (typeof user !== "string" || user === "") throw new PgError(400, "22023", "user is required");

  if (name === "create_reading_group") {
    let planId: unknown;
    let startsOn: unknown;
    let linked: Row | undefined;
    if (args.p_plan === null || args.p_plan === undefined) {
      linked = world.journeys.find((row) =>
        row.id === args.p_journey && row.user_id === user && (row.finished_at ?? null) === null
      );
      if (!linked) return word("journey_missing");
      if ((linked.group_id ?? null) !== null) return word("journey_grouped");
      planId = linked.plan_id;
      // The journey's day 1: the day one it kept from a group it left, else its own start.
      startsOn = linked.day_one ?? linked.starts_on;
    } else {
      if (openJourneys(world, user).some((row) => row.plan_id === args.p_plan)) return word("plan_running");
      if (noPlanLeft(world, user)) return word("plan_limit");
      planId = args.p_plan;
      startsOn = args.p_starts_on;
    }
    if (world.groups.some((row) => row.invite_code === args.p_code)) return word("code_taken");
    const now = world.now();
    const group: Row = {
      id: args.p_group,
      name: args.p_name,
      plan_id: planId,
      starts_on: startsOn,
      leader_id: user,
      invite_code: args.p_code,
      created_at: now,
      ...GROUP_LISTING_DEFAULTS,
    };
    check("reading_groups", group, world);
    world.groups.push(group);
    const member: Row = {
      group_id: args.p_group,
      user_id: user,
      display_name: args.p_display_name,
      picture_url: args.p_picture_url ?? null,
      joined_at: now,
      left_at: null,
      removed_at: null,
      ...NEW_MEMBER_SHARING,
    };
    check("reading_group_members", member, world);
    world.groupMembers.push(member);
    if (linked) {
      Object.assign(linked, { group_id: args.p_group, year_one: yearOf(startsOn), day_one: startsOn });
    } else {
      world.journeys.push({
        id: args.p_journey,
        user_id: user,
        plan_id: planId,
        starts_on: startsOn,
        created_at: now,
        finished_at: null,
        group_id: args.p_group,
        year_one: yearOf(startsOn),
        day_one: startsOn,
      });
    }
    return word("ok");
  }

  if (name === "join_reading_group") return word(joinGroup(world, user, args));

  if (name === "leave_reading_group") {
    return word(leaveGroup(world, user, args.p_group, args.p_stop === true, args.p_removed === true));
  }

  if (name === "release_reading_groups" || name === "bar_from_reading_groups") {
    if (name === "bar_from_reading_groups") barFromGroups(world, user);
    else for (const groupId of currentGroupsOf(world, user)) leaveGroup(world, user, groupId, false, false);
    return new Response(null, { status: 204 });
  }
  throw new PgError(404, "PGRST202", `Could not find the function public.${name}`);
}

const currentGroupsOf = (world: World, user: unknown) =>
  world.groupMembers.filter((row) => row.user_id === user && (row.left_at ?? null) === null).map((row) => row.group_id);

// The migration's bar_from_reading_groups: the person is stamped barred and removed from every group they are in.
function barFromGroups(world: World, user: unknown): void {
  const profile = world.users.find((row) => row.id === user);
  if (profile) profile.groups_barred_at ??= world.now();
  barEndsFriends(world, user);
  for (const groupId of currentGroupsOf(world, user)) leaveGroup(world, user, groupId, false, true);
}

// A new group's listing, as the migration's defaults make it (prompt 50): private, invitation only, no description, no post.
export const GROUP_LISTING_DEFAULTS = {
  visibility: "private",
  join_rule: "invite",
  description: null,
  last_post_at: null,
  // Prompt 50b: not delisted.
  delisted_at: null,
  // Prompt 50c: posts show at once.
  approve_posts: false,
};

// The migration's join_reading_group (prompt 47, with prompt 50's two caps: 50 current members in a private group, 200 in a
// discoverable one): one word. Run by its RPC and by answer_reading_group_request's welcome, in the same step.
function joinGroup(world: World, user: unknown, args: Row): string {
  if (args.p_group == null || args.p_today == null || args.p_journey == null) {
    throw new PgError(400, "22023", "user, group, day and journey are required");
  }
  const group = world.groups.find((row) => row.id === args.p_group);
  if (!group) return "invalid";
  const member = world.groupMembers.find((row) => row.group_id === args.p_group && row.user_id === user);
  if (member && (member.removed_at ?? null) !== null) return "removed";
  if (member && (member.left_at ?? null) === null) return "member";
  const current = world.groupMembers.filter((row) => row.group_id === args.p_group && (row.left_at ?? null) === null);
  if (current.length >= memberCap(group)) return "full";
  const groupYear = yearOf(group.starts_on);
  // The person's own start in the group: the day of joining, or the group's start when that is later.
  const today = String(args.p_today);
  const startsOn = today > String(group.starts_on) ? today : group.starts_on;
  const journey = openJourneys(world, user).find((row) => row.plan_id === group.plan_id);
  if (journey) {
    if ((journey.group_id ?? null) !== null) return "other_group";
    // 2026-12-30: linked whatever its day. It takes the group's day one, and nothing before the joining counts as missed.
    Object.assign(journey, {
      group_id: args.p_group,
      year_one: groupYear,
      day_one: group.starts_on,
      starts_on: startsOn,
    });
  } else {
    if (noPlanLeft(world, user)) return "plan_limit";
    world.journeys.push({
      id: args.p_journey,
      user_id: user,
      plan_id: group.plan_id,
      starts_on: startsOn,
      created_at: world.now(),
      finished_at: null,
      group_id: args.p_group,
      year_one: groupYear,
      day_one: group.starts_on,
    });
  }
  const now = world.now();
  if (member) {
    Object.assign(member, {
      display_name: args.p_display_name,
      picture_url: args.p_picture_url ?? null,
      joined_at: now,
      left_at: null,
    });
    check("reading_group_members", member, world, false);
  } else {
    const row: Row = {
      group_id: args.p_group,
      user_id: user,
      display_name: args.p_display_name,
      picture_url: args.p_picture_url ?? null,
      joined_at: now,
      left_at: null,
      removed_at: null,
      ...NEW_MEMBER_SHARING,
    };
    check("reading_group_members", row, world);
    world.groupMembers.push(row);
  }
  return "ok";
}

// Decision 5 (prompt 50) on a group's leader: an account at least 7 days old, not barred, with no upheld report.
function mayListGroups(world: World, userId: unknown): boolean {
  const profile = world.users.find((row) => row.id === userId);
  return profile !== undefined && Date.parse(String(profile.created_at)) <= Date.now() - 7 * DAY_MS &&
    (profile.groups_barred_at ?? null) === null && (profile.groups_upheld_at ?? null) === null;
}

const blockedEitherWay = (world: World, one: unknown, other: unknown) =>
  world.userBlocks.some((row) =>
    (row.blocker_id === one && row.blocked_id === other) || (row.blocker_id === other && row.blocked_id === one)
  );

const currentMembers = (world: World, groupId: unknown) =>
  world.groupMembers.filter((row) => row.group_id === groupId && (row.left_at ?? null) === null);

// Prompt 50b: whether the person reported the group itself (Find leaves it out for them, and the door says closed).
const reportedGroup = (world: World, user: unknown, groupId: unknown) =>
  world.groupReports.some((row) =>
    row.group_id === groupId && row.reporter_id === user && (row.post_id ?? null) === null &&
    (row.reported_user_id ?? null) === null
  );

// The migration's reading_group_door (prompt 50, as 50b rewrote it), in its order: no such group; the person's own membership
// (removed, or current whatever else holds); a private or delisted group; Decision 5 on the leader, the person's own report of
// the group, a block either way between the leader and the person; a request of theirs declined in the last 30 days;
// otherwise open.
function doorWord(world: World, user: unknown, groupId: unknown): string {
  const group = world.groups.find((row) => row.id === groupId);
  if (!group) return "closed";
  const member = world.groupMembers.find((row) => row.group_id === groupId && row.user_id === user);
  if (member && (member.removed_at ?? null) !== null) return "removed";
  if (member && (member.left_at ?? null) === null) return "member";
  if (group.visibility !== "discoverable" || (group.delisted_at ?? null) !== null) return "closed";
  if (!mayListGroups(world, group.leader_id)) return "closed";
  if (reportedGroup(world, user, groupId)) return "closed";
  if (blockedEitherWay(world, group.leader_id, user)) return "closed";
  const declined = world.groupRequests.some((row) =>
    row.group_id === groupId && row.user_id === user && row.decision === "declined" &&
    Date.parse(String(row.decided_at)) > Date.now() - 30 * DAY_MS
  );
  return declined ? "declined" : "open";
}

// The migration's find_reading_groups (prompt 50): the discoverable groups the person may find, the most recent post first,
// then the newest group, then the id; by the plan's order and a part of the name (case ignored, every character literal);
// 21 rows at most from the offset.
function findGroups(world: World, user: unknown, args: Row): Row[] {
  const arrangement = args.p_arrangement ?? null;
  const query = args.p_query ?? null;
  const offset = args.p_offset ?? null;
  if (arrangement !== null && !["traditional", "chronological", "balanced"].includes(String(arrangement))) {
    throw new PgError(400, "22023", "unknown order");
  }
  if (query !== null && (typeof query !== "string" || [...query].length < 2 || [...query].length > 40)) {
    throw new PgError(400, "22023", "a search is 2 to 40 characters");
  }
  if (offset !== null && (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0)) {
    throw new PgError(400, "22023", "an offset is 0 or more");
  }
  const listed = world.groups.filter((group) => {
    const plan = PLAN_CATALOG.find((candidate) => candidate.id === group.plan_id);
    if (group.visibility !== "discoverable" || plan?.kind !== "calendar") return false;
    if (arrangement !== null && plan.arrangement !== arrangement) return false;
    if (query !== null && !String(group.name).toLowerCase().includes(String(query).toLowerCase())) return false;
    if ((group.delisted_at ?? null) !== null || !mayListGroups(world, group.leader_id)) return false;
    if (reportedGroup(world, user, group.id)) return false;
    const removed = world.groupMembers.some((row) =>
      row.group_id === group.id && row.user_id === user && (row.removed_at ?? null) !== null
    );
    if (removed || blockedEitherWay(world, group.leader_id, user)) return false;
    const current = currentMembers(world, group.id);
    return current.some((row) => row.user_id === group.leader_id) && current.length < 200;
  });
  const order = (group: Row) => String(group.last_post_at ?? "");
  listed.sort((a, b) =>
    (order(a) === order(b) ? 0 : order(a) === "" ? 1 : order(b) === "" ? -1 : order(a) < order(b) ? 1 : -1) ||
    (String(a.created_at) === String(b.created_at) ? 0 : String(a.created_at) < String(b.created_at) ? 1 : -1) ||
    (String(a.id) === String(b.id) ? 0 : String(a.id) < String(b.id) ? -1 : 1)
  );
  const from = Number(offset ?? 0);
  return listed.slice(from, from + 21).map((group) => {
    const current = currentMembers(world, group.id);
    return {
      group_id: group.id,
      name: group.name,
      plan_id: group.plan_id,
      members: current.length,
      leader_name: current.find((row) => row.user_id === group.leader_id)?.display_name,
      description: group.description ?? null,
      join_rule: group.join_rule,
      member: current.some((row) => row.user_id === user),
    };
  });
}

// The migration's ask_reading_group (prompt 50), with the group's row as the migration locks it: a waiting request older than
// 30 days lapses first; then the door ('member', or 'closed' unless it is open and the group takes requests), one waiting
// request per person and group ('waiting'), the 200 ('full'), and the request.
function askWord(world: World, user: unknown, args: Row): string {
  if (typeof args.p_group !== "string" || typeof args.p_display_name !== "string") {
    throw new PgError(400, "22023", "user, group and name are required");
  }
  const group = world.groups.find((row) => row.id === args.p_group);
  if (!group) return "closed";
  for (const row of world.groupRequests) {
    if (
      row.group_id === group.id && (row.decided_at ?? null) === null &&
      Date.parse(String(row.created_at)) <= Date.now() - 30 * DAY_MS
    ) {
      Object.assign(row, { decided_at: world.now(), decision: "lapsed" });
    }
  }
  const door = doorWord(world, user, group.id);
  if (door === "member") return "member";
  if (door !== "open" || group.join_rule !== "request") return "closed";
  if (
    world.groupRequests.some((row) =>
      row.group_id === group.id && row.user_id === user && (row.decided_at ?? null) === null
    )
  ) {
    return "waiting";
  }
  if (currentMembers(world, group.id).length >= 200) return "full";
  const request: Row = {
    id: crypto.randomUUID(),
    group_id: group.id,
    user_id: user,
    display_name: args.p_display_name,
    picture_url: args.p_picture_url ?? null,
    created_at: world.now(),
    decided_at: null,
    decision: null,
  };
  check("reading_group_requests", request, world);
  world.groupRequests.push(request);
  return "ok";
}

// The migration's answer_reading_group_request (prompt 50): the leader's answer to a waiting request of their group. A decline is
// kept; a welcome puts the person in through join_reading_group with the name they asked with, or lapses the request when they
// can no longer join (over 30 days, barred, a block either way, or join's own refusal); a full group leaves it waiting.
function answerWord(world: World, args: Row): string {
  const { p_leader: leader, p_group: groupId, p_request: requestId, p_welcome: welcome } = args;
  if ([leader, groupId, requestId].some((value) => typeof value !== "string" || value === "")) {
    throw new PgError(400, "22023", "leader, group, request and answer are required");
  }
  if (typeof welcome !== "boolean") throw new PgError(400, "22023", "leader, group, request and answer are required");
  const group = world.groups.find((row) => row.id === groupId && row.leader_id === leader);
  if (!group) return "not_leader";
  const request = world.groupRequests.find((row) =>
    row.id === requestId && row.group_id === groupId && (row.decided_at ?? null) === null
  );
  if (!request) return "gone";
  const decide = (decision: string) => Object.assign(request, { decided_at: world.now(), decision });
  if (!welcome) {
    decide("declined");
    return "declined";
  }
  const asker = request.user_id;
  const barred = (world.users.find((row) => row.id === asker)?.groups_barred_at ?? null) !== null;
  if (
    Date.parse(String(request.created_at)) <= Date.now() - 30 * DAY_MS || barred ||
    blockedEitherWay(world, leader, asker)
  ) {
    decide("lapsed");
    return "lapsed";
  }
  const said = joinGroup(world, asker, {
    p_group: groupId,
    p_display_name: request.display_name,
    p_picture_url: args.p_picture_url ?? null,
    p_today: args.p_today,
    p_journey: args.p_journey,
  });
  if (said === "full") return "full";
  if (said === "ok" || said === "member") {
    decide("welcomed");
    return said === "ok" ? "welcomed" : "member";
  }
  decide("lapsed");
  return "lapsed";
}

// The migration's set_reading_group_listing (prompt 50): private (invitation only, the description goes, every waiting request
// lapses) or discoverable with its join rule and description, as the table's checks allow.
function listingWord(world: World, args: Row): string {
  const { p_leader: leader, p_group: groupId, p_visibility: visibility } = args;
  if ([leader, groupId, visibility].some((value) => typeof value !== "string" || value === "")) {
    throw new PgError(400, "22023", "leader, group and visibility are required");
  }
  const group = world.groups.find((row) => row.id === groupId && row.leader_id === leader);
  if (!group) return "not_leader";
  if (visibility === "private") {
    Object.assign(group, { visibility: "private", join_rule: "invite", description: null });
    for (const row of world.groupRequests) {
      if (row.group_id === groupId && (row.decided_at ?? null) === null) {
        Object.assign(row, { decided_at: world.now(), decision: "lapsed" });
      }
    }
    return "ok";
  }
  // Prompt 50b: a delisted group is never discoverable again.
  if ((group.delisted_at ?? null) !== null) return "delisted";
  const next: Row = {
    ...group,
    visibility,
    join_rule: args.p_join_rule ?? null,
    description: args.p_description ?? null,
  };
  check("reading_groups", next, world, false);
  Object.assign(group, next);
  return "ok";
}

// The migration's report_in_group (prompt 50b), with the group's row as the migration locks it: the report is kept once per
// reporter and target ('already' for a second), the distinct reporters whose account is at least REPORTS.reporterDays old are
// counted ("worried" never), and at the threshold the post is hidden, the member removed, the leader struck or the group
// delisted, with a strike for the person concerned: the first stamps them (groups_upheld_at and its group), a second in a
// different group bars them when REPORTS.barNewReporters of its counted reporters reported nothing in the first strike's
// group. The resolution is written on the report, and answered.
function reportWord(world: World, args: Row): string {
  const { p_user: user, p_group: groupId, p_post: postId = null, p_reported: reported = null, p_reason: reason } = args;
  if (typeof user !== "string" || user === "" || typeof groupId !== "string" || typeof reason !== "string") {
    throw new PgError(400, "22023", "user, group and reason are required");
  }
  if (postId !== null && reported !== null) {
    throw new PgError(400, "22023", "a report is about a post, a member or the group");
  }
  const group = world.groups.find((row) => row.id === groupId);
  if (!group) return "invalid";
  if (postId !== null && !world.groupPosts.some((row) => row.id === postId && row.group_id === groupId)) {
    return "invalid";
  }
  const report: Row = {
    id: crypto.randomUUID(),
    reporter_id: user,
    group_id: groupId,
    post_id: postId,
    reported_user_id: reported,
    reason,
    created_at: world.now(),
    resolved_at: null,
    resolution: null,
    overturned_at: null,
  };
  try {
    check("reading_group_reports", report, world);
  } catch (error) {
    if (error instanceof PgError && error.code === "23505") return "already";
    throw error;
  }
  world.groupReports.push(report);

  let outcome = "noted";
  let struck: unknown = null;
  if (reason !== "worried") {
    const counted = new Set(
      world.groupReports
        .filter((row) =>
          row.group_id === groupId && (row.post_id ?? null) === postId && (row.reported_user_id ?? null) === reported &&
          row.reason !== "worried" && (row.overturned_at ?? null) === null &&
          accountDays(world, row.reporter_id) >= REPORTS.reporterDays
        )
        .map((row) => row.reporter_id),
    );
    const weighted = counted.size;
    if (postId !== null) {
      const post = world.groupPosts.find((row) => row.id === postId);
      if (weighted >= REPORTS.postRemovedAt && post && (post.hidden_at ?? null) === null) {
        post.hidden_at = world.now();
        outcome = "post_removed";
        struck = post.user_id;
      }
    } else if (reported !== null) {
      if (weighted >= REPORTS.memberRemovedAt) {
        if (reported === group.leader_id) {
          struck = reported;
        } else if (currentMembers(world, groupId).some((row) => row.user_id === reported)) {
          leaveGroup(world, reported, groupId, false, true);
          outcome = "member_removed";
          struck = reported;
        }
      }
    } else if (weighted >= REPORTS.groupDelistedAt && (group.delisted_at ?? null) === null) {
      Object.assign(group, { delisted_at: world.now(), visibility: "private", join_rule: "invite", description: null });
      for (const row of world.groupRequests) {
        if (row.group_id === groupId && (row.decided_at ?? null) === null) {
          Object.assign(row, { decided_at: world.now(), decision: "lapsed" });
        }
      }
      outcome = "group_delisted";
      struck = group.leader_id;
    }
    if (struck !== null) {
      const profile = world.users.find((row) => row.id === struck);
      if (profile && (profile.groups_barred_at ?? null) === null) {
        if ((profile.groups_upheld_at ?? null) === null) {
          Object.assign(profile, { groups_upheld_at: world.now(), groups_upheld_group: groupId });
          if (outcome === "noted") outcome = "leader_struck";
        } else if ((profile.groups_upheld_group ?? null) !== groupId) {
          const first = profile.groups_upheld_group;
          const fresh = [...counted].filter((id) =>
            !world.groupReports.some((row) => row.group_id === first && row.reporter_id === id)
          );
          if (fresh.length >= REPORTS.barNewReporters) {
            barFromGroups(world, struck);
            if (outcome === "noted") outcome = "leader_struck";
          }
        }
      }
    }
  }
  Object.assign(report, { resolution: outcome, resolved_at: world.now() });
  return outcome;
}

// How old a person's account is, in days (users_profile.created_at).
const accountDays = (world: World, userId: unknown) => {
  const profile = world.users.find((row) => row.id === userId);
  return profile ? (Date.now() - Date.parse(String(profile.created_at))) / DAY_MS : -1;
};

function reportRpc(world: World, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  world.rpcCalls.push({ name: "report_in_group", args: { ...args } });
  if (world.fail.groupRpc > 0) {
    world.fail.groupRpc -= 1;
    throw new PgError(500, "XX000", "report_in_group failed");
  }
  const said = reportWord(world, args);
  if (world.reportWordOnce !== null) {
    const other = world.reportWordOnce;
    world.reportWordOnce = null;
    return jsonResponse(200, other);
  }
  return jsonResponse(200, said);
}

// Prompt 50c's answer_waiting_post, as PostgREST serves an RPC: 'approved' (the post joins its day under its own id, with the time
// of the approval), 'declined', or 'gone' (nothing waits, it was declined, 7 days are over, not this leader's group, a block).
function waitingRpc(world: World, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  world.rpcCalls.push({ name: "answer_waiting_post", args: { ...args } });
  if (world.fail.groupRpc > 0) {
    world.fail.groupRpc -= 1;
    throw new PgError(500, "XX000", "answer_waiting_post failed");
  }
  const { p_leader: leader, p_post: postId, p_approve: approve } = args;
  if (typeof leader !== "string" || typeof postId !== "string" || typeof approve !== "boolean") {
    throw new PgError(400, "22023", "leader, post and answer are required");
  }
  const row = world.groupWaiting.find((candidate) => candidate.id === postId);
  const led = row !== undefined &&
    world.groups.some((group) => group.id === row.group_id && group.leader_id === leader);
  const over = row !== undefined && Date.parse(String(row.created_at)) <= Date.now() - 7 * DAY_MS;
  const blocked = row !== undefined &&
    world.userBlocks.some((block) =>
      (block.blocker_id === leader && block.blocked_id === row.user_id) ||
      (block.blocker_id === row.user_id && block.blocked_id === leader)
    );
  if (row === undefined || !led || over || blocked || (row.declined_at ?? null) !== null) {
    return jsonResponse(200, "gone");
  }
  if (!approve) {
    row.declined_at = world.now();
    return jsonResponse(200, "declined");
  }
  const { id, group_id, user_id, day, parent_id, body } = row;
  const post: Row = { id, group_id, user_id, day, parent_id, body, created_at: world.now(), hidden_at: null };
  check("reading_group_posts", post, world);
  world.groupPosts.push(post);
  world.groupWaiting.splice(world.groupWaiting.indexOf(row), 1);
  const group = world.groups.find((candidate) => candidate.id === group_id);
  if (group && String(group.last_post_at ?? "") < String(post.created_at)) group.last_post_at = post.created_at;
  return jsonResponse(200, "approved");
}

// Prompt 50's five functions, as PostgREST serves an RPC: one word each, and find_reading_groups its rows.
function discoverRpc(world: World, name: string, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  world.rpcCalls.push({ name, args: { ...args } });
  if (world.fail.groupRpc > 0) {
    world.fail.groupRpc -= 1;
    throw new PgError(500, "XX000", `${name} failed`);
  }
  const word = (value: string) => jsonResponse(200, value);
  if (name === "answer_reading_group_request") return word(answerWord(world, args));
  if (name === "set_reading_group_listing") {
    if (world.fail.listingRpc > 0) {
      world.fail.listingRpc -= 1;
      throw new PgError(500, "XX000", `${name} failed`);
    }
    return word(listingWord(world, args));
  }
  const user = args.p_user;
  if (typeof user !== "string" || user === "") throw new PgError(400, "22023", "user is required");
  if (name === "reading_group_door") {
    if (typeof args.p_group !== "string") throw new PgError(400, "22023", "user and group are required");
    return word(doorWord(world, user, args.p_group));
  }
  if (name === "find_reading_groups") return jsonResponse(200, findGroups(world, user, args));
  if (name === "ask_reading_group") return word(askWord(world, user, args));
  throw new PgError(404, "PGRST202", `Could not find the function public.${name}`);
}

// The early write of a heavy moment's flag and help line (lifecycle.ts markHeavy): those two columns and nothing else.
function isEarlyMark(table: string, request: Recorded): boolean {
  return table === "journal_entries" && request.method === "PATCH" &&
    Object.keys(request.json as Row).sort().join() === "help_line,is_crisis";
}

type Filter = { column: string; op: string; value: string; negate: boolean };

// PostgREST writes a filter as `column=op.value`, and a negated one as `column=not.op.value` (`not.is.null`).
function filtersOf(url: URL): Filter[] {
  const reserved = new Set(["select", "on_conflict", "columns", "order", "limit", "offset"]);
  const filters: Filter[] = [];
  for (const [column, spec] of url.searchParams) {
    if (reserved.has(column)) continue;
    const negate = spec.startsWith("not.");
    const rest = negate ? spec.slice(4) : spec;
    const dot = rest.indexOf(".");
    filters.push({ column, op: rest.slice(0, dot), value: rest.slice(dot + 1), negate });
  }
  return filters;
}

// The operators are compared as text, which is exact for the ISO timestamps and the ids the function filters on. As in
// SQL, a comparison with a null cell is not true (`is` is the way to ask about null).
function matches(row: Row, filters: Filter[]): boolean {
  return filters.every(({ column, op, value, negate }) => {
    const cell = row[column] === null || row[column] === undefined ? null : String(row[column]);
    let found: boolean;
    if (op === "eq") found = cell === value;
    else if (op === "neq") found = cell !== null && cell !== value;
    else if (op === "is") found = value === "null" ? cell === null : cell === value;
    else if (op === "lt") found = cell !== null && cell < value;
    else if (op === "lte") found = cell !== null && cell <= value;
    else if (op === "gt") found = cell !== null && cell > value;
    else if (op === "gte") found = cell !== null && cell >= value;
    // `in.(a,b,"c")`: one of the listed values (prompt 47 reads the groups a person is in).
    else if (op === "in") {
      const listed = value.replace(/^\(|\)$/g, "").split(",").map((part) => part.replace(/^"|"$/g, ""));
      found = cell !== null && listed.includes(cell);
    } else throw new Error(`fake PostgREST: operator "${op}" is not supported`);
    return negate ? !found : found;
  });
}

// PostgREST's `order=created_at.asc,id.asc`: compared as text, which is exact for the ISO timestamps and the ids used here.
function sortRows(rows: Row[], order: string): Row[] {
  const keys = order.split(",").map((part) => {
    const [column, direction] = part.split(".");
    return { column, sign: direction === "desc" ? -1 : 1 };
  });
  return [...rows].sort((a, b) => {
    for (const { column, sign } of keys) {
      // Two numbers (an affirmation's position, 2026-11-09) compare as numbers, so 10 comes after 9.
      if (typeof a[column] === "number" && typeof b[column] === "number" && a[column] !== b[column]) {
        return (a[column] as number) < (b[column] as number) ? -sign : sign;
      }
      const left = String(a[column] ?? "");
      const right = String(b[column] ?? "");
      if (left !== right) return left < right ? -sign : sign;
    }
    return 0;
  });
}

// The migration's feature_affirmation (2026-11-09), as PostgREST serves an RPC (supabase-js posts the arguments as the body):
// the holder of the slot loses it and the affirmation named takes it, in one step; an unknown slot is 22023 and an affirmation
// that is not the entry's is P0002, with nothing changed.
function featureAffirmation(world: World, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  const entry = String(args.p_entry ?? "");
  const target = String(args.p_affirmation ?? "");
  const slot = args.p_slot;
  if (!["morning", "afternoon", "evening"].includes(String(slot))) throw new PgError(400, "22023", "unknown time slot");
  const named = world.affirmations.find((row) => row.id === target && row.entry_id === entry);
  if (!named) throw new PgError(400, "P0002", "no such affirmation");
  for (const row of world.affirmations) {
    if (row.entry_id === entry && row.time_slot === slot && row.id !== target) row.time_slot = null;
  }
  named.time_slot = slot;
  return new Response(null, { status: 204 });
}

// Step 38: deleting conversations takes their messages with them (each message's composite key, on delete cascade).
function dropConversations(world: World, conversations: Row[]): void {
  const gone = new Set(conversations.map((row) => row.id));
  world.conversations.splice(0, world.conversations.length, ...world.conversations.filter((row) => !gone.has(row.id)));
  world.messages.splice(0, world.messages.length, ...world.messages.filter((row) => !gone.has(row.conversation_id)));
}

// An answer goes with the question it answers (reply_to, on delete cascade).
function dropAnswers(world: World, messages: Row[]): void {
  const gone = new Set(messages.map((row) => row.id));
  world.messages.splice(0, world.messages.length, ...world.messages.filter((row) => !gone.has(row.reply_to)));
}

// The migration's two counters (step 38), as PostgREST serves an RPC: bump_scholar_usage adds to a person's day (making it), and
// bump_scholar_safety adds 1 to one of the nine counters of a UTC day; anything else is 22023, with nothing changed.
function bumpCounter(world: World, name: string, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  world.rpcCalls.push({ name, args: { ...args } });
  if (world.fail.bump > 0) {
    world.fail.bump -= 1;
    throw new PgError(500, "XX000", "the counter could not be written");
  }
  const day = String(args.p_day ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new PgError(400, "22007", "invalid date");
  if (name === "bump_scholar_usage") {
    const messages = args.p_messages;
    const listens = args.p_listens;
    if (
      typeof messages !== "number" || typeof listens !== "number" || !Number.isInteger(messages) ||
      !Number.isInteger(listens) || messages < 0 || listens < 0
    ) {
      throw new PgError(400, "22023", "counts are 0 or more");
    }
    const user = String(args.p_user ?? "");
    if (!world.users.some((row) => row.id === user)) throw new PgError(409, "23503", "scholar_usage_user_id_fkey");
    let row = world.scholarUsage.find((candidate) => candidate.user_id === user && candidate.day === day);
    if (!row) {
      row = { user_id: user, day, messages: 0, listens: 0 };
      world.scholarUsage.push(row);
    }
    row.messages = Number(row.messages) + messages;
    row.listens = Number(row.listens) + listens;
    return new Response(null, { status: 204 });
  }
  const counter = String(args.p_counter ?? "");
  if (!SAFETY_COUNTERS.includes(counter)) throw new PgError(400, "22023", "unknown counter");
  let row: Row | undefined = world.safetyDaily.find((candidate) => candidate.day === day);
  if (row === undefined) {
    const made: Row = { day };
    for (const column of SAFETY_COUNTERS) made[column] = 0;
    world.safetyDaily.push(made);
    row = made;
  }
  row[counter] = Number(row[counter]) + 1;
  return new Response(null, { status: 204 });
}

// spend_scholar_credits (2026-11-18), as PostgREST serves an RPC: a cost and an allowance of 1 or more and a window of 60 seconds
// or more, else 22023; a user with no profile is 23503. A row whose window has ended (or none) starts again with this cost and a
// window from now; a running one adds the cost and keeps its end. The allowance is always the one given.
function spendCreditsRpc(world: World, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  world.rpcCalls.push({ name: "spend_scholar_credits", args: { ...args } });
  if (world.fail.spend > 0) {
    world.fail.spend -= 1;
    throw new PgError(500, "XX000", "the credits could not be written");
  }
  const whole = (value: unknown, min: number): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= min;
  const cost = args.p_cost;
  const allowance = args.p_allowance;
  const windowSeconds = args.p_window_seconds;
  if (!whole(cost, 1) || !whole(allowance, 1) || !whole(windowSeconds, 60)) {
    throw new PgError(400, "22023", "cost, allowance and window are positive");
  }
  const user = String(args.p_user ?? "");
  if (!world.users.some((row) => row.id === user)) throw new PgError(409, "23503", "scholar_credits_user_id_fkey");
  const now = Date.now();
  const renews = new Date(now + windowSeconds * 1000).toISOString();
  const row = world.scholarCredits.find((candidate) => candidate.user_id === user);
  if (row === undefined) {
    world.scholarCredits.push({ user_id: user, used: cost, allowance, renews_at: renews, updated_at: world.now() });
  } else if (Date.parse(String(row.renews_at)) <= now) {
    Object.assign(row, { used: cost, allowance, renews_at: renews, updated_at: world.now() });
  } else {
    Object.assign(row, { used: Number(row.used) + cost, allowance, updated_at: world.now() });
  }
  return new Response(null, { status: 204 });
}

// use_scholar_free_message and claim_scholar_free_conversation (2026-11-20), as PostgREST serves an RPC: a user and a
// conversation are required, else 22023; a user with no profile is 23503. A message: the first claims the free conversation with
// one message, a later one in the same conversation adds one, and one in another conversation changes nothing. A claim: the
// first claims it with no message; the answer is the conversation that holds it, whoever claimed it.
function freeRpc(world: World, name: string, request: Recorded): Response {
  if (request.method !== "POST") throw new PgError(405, "PGRST105", "method not allowed");
  const args = (request.json ?? {}) as Row;
  world.rpcCalls.push({ name, args: { ...args } });
  if (world.fail.free > 0) {
    world.fail.free -= 1;
    throw new PgError(500, "XX000", "the free conversation could not be written");
  }
  const user = typeof args.p_user === "string" ? args.p_user : "";
  const conversation = typeof args.p_conversation === "string" ? args.p_conversation : "";
  if (user === "" || conversation === "") throw new PgError(400, "22023", "user and conversation are required");
  if (!world.users.some((row) => row.id === user)) throw new PgError(409, "23503", "scholar_free_use_user_id_fkey");
  const row = world.scholarFree.find((candidate) => candidate.user_id === user);
  const claim = name === "claim_scholar_free_conversation";
  if (row === undefined) {
    world.scholarFree.push({
      user_id: user,
      conversation_id: conversation,
      messages: claim ? 0 : 1,
      created_at: world.now(),
      updated_at: world.now(),
    });
  } else if (!claim && row.conversation_id === conversation) {
    Object.assign(row, { messages: Number(row.messages) + 1, updated_at: world.now() });
  }
  if (!claim) return new Response(null, { status: 204 });
  const held = world.scholarFree.find((candidate) => candidate.user_id === user) as Row;
  return jsonResponse(200, held.conversation_id);
}

function prefer(request: Recorded): Set<string> {
  return new Set((request.headers.get("prefer") ?? "").split(",").map((part) => part.trim()).filter(Boolean));
}

function rest(world: World, table: string, request: Recorded): Response {
  const columns = COLUMNS[table];
  if (!columns) throw new PgError(404, "PGRST205", `Could not find the table '${table}' in the schema cache`);
  const rows = table === "users_profile"
    ? world.users
    : table === "journal_entries"
    ? world.entries
    : table === "deleted_devotionals"
    ? world.deletedDevotionals
    : table === "scholar_conversations"
    ? world.conversations
    : table === "scholar_messages"
    ? world.messages
    : table === "scholar_usage"
    ? world.scholarUsage
    : table === "scholar_credits"
    ? world.scholarCredits
    : table === "scholar_free_use"
    ? world.scholarFree
    : table === "scholar_safety_daily"
    ? world.safetyDaily
    : table === "scholar_voice_sessions"
    ? world.voiceSessions
    : table === "reading_journeys"
    ? world.journeys
    : table === "reading_progress"
    ? world.readingTicks
    : table === "plan_bookmarks"
    ? world.planBookmarks
    : table === "bible_marks"
    ? world.bibleMarks
    : table === "bible_days"
    ? world.bibleDays
    : table === "reading_groups"
    ? world.groups
    : table === "reading_group_members"
    ? world.groupMembers
    : table === "reading_group_posts"
    ? world.groupPosts
    : table === "reading_group_hearts"
    ? world.groupHearts
    : table === "reading_group_reports"
    ? world.groupReports
    : table === "user_blocks"
    ? world.userBlocks
    : table === "group_encouragements"
    ? world.encouragements
    : table === "push_tokens"
    ? world.pushTokens
    : table === "reading_group_requests"
    ? world.groupRequests
    : table === "reading_group_waiting_posts"
    ? world.groupWaiting
    : table === "friend_profiles"
    ? world.friendProfiles
    : table === "friendships"
    ? world.friendships
    : table === "friend_requests"
    ? world.friendRequests
    : table === "friend_links"
    ? world.friendLinks
    : table === "friend_reports"
    ? world.friendReports
    : table === "prayer_requests"
    ? world.prayerRequests
    : table === "prayer_request_friends"
    ? world.prayerFriends
    : table === "prayer_responses"
    ? world.prayerResponses
    : table === "friend_shares"
    ? world.friendShares
    : table === "friend_share_hearts"
    ? world.shareHearts
    : world.affirmations;
  const filters = filtersOf(request.url);
  const wants = prefer(request);
  const representation = wants.has("return=representation");

  const unknownColumns = (record: Row) => {
    for (const key of Object.keys(record)) {
      if (!columns.includes(key)) {
        throw new PgError(400, "PGRST204", `Could not find the '${key}' column of '${table}' in the schema cache`);
      }
    }
  };

  if (request.method === "GET" || request.method === "HEAD") {
    if (
      request.method === "GET" && world.fail.rowsRead > 0 &&
      (table === "journal_entries" || table === "daily_affirmations")
    ) {
      world.fail.rowsRead -= 1;
      throw new PgError(500, "XX000", "the rows could not be read");
    }
    if (
      request.method === "GET" && world.fail.recentRead > 0 && table === "journal_entries" &&
      request.url.searchParams.get("order") === "created_at.desc" && request.url.searchParams.has("limit")
    ) {
      world.fail.recentRead -= 1;
      throw new PgError(500, "XX000", "the recent reflections could not be read");
    }
    if (request.method === "GET" && world.fail.talksRead > 0 && table === "scholar_voice_sessions") {
      world.fail.talksRead -= 1;
      throw new PgError(500, "XX000", "the talks could not be read");
    }
    for (const { column } of filters) {
      if (!columns.includes(column)) throw new PgError(400, "42703", `column ${table}.${column} does not exist`);
    }
    const order = request.url.searchParams.get("order");
    const found = order === null
      ? rows.filter((row) => matches(row, filters))
      : sortRows(rows.filter((row) => matches(row, filters)), order);
    // `.range(from, to)` is sent as offset and limit (step 31 pages through a person's rows).
    const offset = Number(request.url.searchParams.get("offset") ?? 0);
    const limit = request.url.searchParams.get("limit");
    const page = limit === null ? found.slice(offset) : found.slice(offset, offset + Number(limit));
    const headers: Record<string, string> = {};
    if (wants.has("count=exact")) {
      headers["Content-Range"] = page.length === 0
        ? `*/${found.length}`
        : `${offset}-${offset + page.length - 1}/${found.length}`;
    }
    return request.method === "HEAD"
      ? new Response(null, { status: 200, headers })
      : jsonResponse(200, page.map((row) => ({ ...row })), headers);
  }

  if (request.method === "POST") {
    if (table === "deleted_devotionals" && world.fail.recordDeleted > 0) {
      world.fail.recordDeleted -= 1;
      throw new PgError(500, "XX000", "the record could not be written");
    }
    const incoming = (Array.isArray(request.json) ? request.json : [request.json]) as Row[];
    const created: Row[] = [];
    const ignore = wants.has("resolution=ignore-duplicates");
    // Prompt 48: an upsert that updates the row it meets (the columns the request names; the others stay).
    const merge = wants.has("resolution=merge-duplicates");
    const conflictColumns = (request.url.searchParams.get("on_conflict") ?? "").split(",").filter(Boolean);
    for (const record of incoming) {
      unknownColumns(record);
      if (ignore && conflictColumns.length > 0) {
        const exists = rows.some((row) => conflictColumns.every((column) => row[column] === record[column]));
        if (exists) continue;
      }
      if (merge && conflictColumns.length > 0) {
        const existing = rows.find((row) => conflictColumns.every((column) => row[column] === record[column]));
        if (existing) {
          const merged = { ...existing, ...record };
          check(table, merged, world, false);
          Object.assign(existing, merged);
          created.push(existing);
          continue;
        }
      }
      const now = world.now();
      let row: Row;
      if (table === "users_profile") {
        row = {
          created_at: now,
          subscription_tier: "free",
          timezone: "UTC",
          subscription_expires_at: null,
          subscription_synced_at: null,
          scholar_closed_at: null,
          group_name: null,
          groups_barred_at: null,
          groups_upheld_at: null,
          groups_upheld_group: null,
          friends_closed_at: null,
          bible_translation: "BSB",
          ...record,
        };
      } else if (table === "journal_entries") {
        row = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...ENTRY_DEFAULTS(), ...record };
      } else if (table === "deleted_devotionals") {
        row = { deleted_at: now, ...record };
      } else if (table === "scholar_conversations") {
        row = { entry_id: null, title: null, is_heavy: false, last_message_at: now, created_at: now, ...record };
      } else if (table === "reading_journeys") {
        row = { created_at: now, finished_at: null, group_id: null, year_one: null, ...record, day_one: null };
        // The trigger of 20261230120000: a journey inserted with a group takes that group's start.
        if (row.group_id !== null) {
          row.day_one = world.groups.find((group) => group.id === row.group_id)?.starts_on ?? null;
        }
      } else if (table === "reading_groups") {
        row = { id: crypto.randomUUID(), created_at: now, ...GROUP_LISTING_DEFAULTS, ...record };
      } else if (table === "reading_group_requests") {
        row = {
          id: crypto.randomUUID(),
          picture_url: null,
          created_at: now,
          decided_at: null,
          decision: null,
          ...record,
        };
      } else if (table === "reading_group_members") {
        row = { picture_url: null, joined_at: now, left_at: null, removed_at: null, ...NEW_MEMBER_SHARING, ...record };
      } else if (table === "group_encouragements") {
        row = { id: crypto.randomUUID(), sent_at: now, ...record };
      } else if (table === "push_tokens") {
        row = { platform: "ios", updated_at: now, last_ticket_id: null, last_ticket_at: null, ...record };
      } else if (table === "reading_group_posts") {
        row = { id: crypto.randomUUID(), parent_id: null, created_at: now, hidden_at: null, ...record };
      } else if (table === "reading_group_waiting_posts") {
        row = { id: crypto.randomUUID(), parent_id: null, created_at: now, declined_at: null, ...record };
      } else if (table === "reading_group_hearts" || table === "user_blocks") {
        row = { created_at: now, ...record };
      } else if (table === "friend_profiles") {
        row = { picture_url: null, notifications_on: true, created_at: now, inbox_seen_at: now, ...record };
      } else if (table === "friendships") {
        row = { created_at: now, ...record };
      } else if (table === "friend_requests") {
        row = { created_at: now, passed_at: null, ...record };
      } else if (table === "friend_reports") {
        row = { id: crypto.randomUUID(), created_at: now, resolution: null, overturned_at: null, ...record };
      } else if (table === "reading_group_reports") {
        row = {
          id: crypto.randomUUID(),
          post_id: null,
          reported_user_id: null,
          created_at: now,
          resolved_at: null,
          ...record,
        };
      } else if (table === "reading_progress") {
        row = { read_at: now, ...record };
      } else if (table === "scholar_messages") {
        row = {
          reply_to: null,
          input_type: null,
          status: "ready",
          error_code: null,
          content: null,
          is_heavy: false,
          claimed_at: null,
          created_at: now,
          ...record,
        };
      } else if (
        table === "scholar_usage" || table === "scholar_safety_daily" || table === "scholar_credits" ||
        table === "scholar_free_use"
      ) {
        throw new PgError(403, "42501", `only the counters write ${table}`);
      } else if (table === "scholar_voice_sessions") {
        row = {
          started_at: now,
          last_turn_at: null,
          ended_at: null,
          cap_seconds: null,
          seconds: 0,
          turns: 0,
          is_heavy: false,
          ...record,
        };
      } else {
        row = {
          id: crypto.randomUUID(),
          is_delivered: false,
          is_favorite: false,
          scheduled_for: null,
          created_at: now,
          verse_translation: "BSB",
          ...record,
        };
        // The migration's trigger (2026-11-09): a row inserted with no position takes the next one of its entry, so the rows the
        // tests seed and the three process-entry inserts need not name it.
        if (row.position === undefined || row.position === null) {
          const taken = world.affirmations.filter((other) => other.entry_id === row.entry_id)
            .map((other) => Number(other.position ?? 0));
          row.position = Math.max(0, ...taken) + 1;
        }
      }
      if (table === "users_profile" && rows.some((other) => other.id === row.id)) {
        throw new PgError(409, "23505", "users_profile_pkey");
      }
      check(table, row, world);
      rows.push(row);
      created.push(row);
      // Prompt 55's trigger: a block ends the friendship and the requests between the two.
      if (table === "user_blocks") blockEndsFriends(world, row.blocker_id, row.blocked_id);
      // Prompt 50's trigger: every published post (a reply too) moves its group's last post forward.
      if (table === "reading_group_posts") {
        const group = world.groups.find((candidate) => candidate.id === row.group_id);
        if (group && String(group.last_post_at ?? "") < String(row.created_at)) group.last_post_at = row.created_at;
      }
    }
    return representation ? jsonResponse(201, created.map((row) => ({ ...row }))) : new Response(null, { status: 201 });
  }

  if (request.method === "PATCH") {
    if (table === "users_profile" && world.fail.profileUpdate > 0) {
      world.fail.profileUpdate -= 1;
      throw new PgError(500, "XX000", "the profile could not be updated");
    }
    if (world.fail.markHeavy > 0 && isEarlyMark(table, request)) {
      world.fail.markHeavy -= 1;
      throw new PgError(500, "XX000", "the row could not be marked");
    }
    unknownColumns(request.json as Row);
    const targets = rows.filter((row) => matches(row, filters));
    const stamp = table.startsWith("scholar_") || GROUP_TABLES.has(table) ? {} : { updated_at: world.now() };
    const updated: Row[] = targets.map((row) => ({ ...row, ...(request.json as Row), ...stamp }));
    // Prompt 50c's trigger: a new leader decides anew.
    if (table === "reading_groups") {
      updated.forEach((next, index) => {
        if (next.leader_id !== targets[index].leader_id) next.approve_posts = false;
      });
    }
    for (const next of updated) check(table, next, world, false);
    targets.forEach((row, index) => Object.assign(row, updated[index]));
    return representation ? jsonResponse(200, updated.map((row) => ({ ...row }))) : new Response(null, { status: 204 });
  }

  if (request.method === "DELETE") {
    if (table === "journal_entries" && world.fail.deleteEntry > 0) {
      world.fail.deleteEntry -= 1;
      throw new PgError(500, "XX000", "the row could not be deleted");
    }
    if (table === "users_profile" && world.fail.profileDelete > 0) {
      world.fail.profileDelete -= 1;
      throw new PgError(500, "XX000", "the profile could not be deleted");
    }
    // A group's leader cannot go before the group is handed on (reading_groups.leader_id, on delete restrict; prompt 47).
    if (table === "users_profile") {
      const leaving = new Set(rows.filter((candidate) => matches(candidate, filters)).map((row) => row.id));
      if (world.groups.some((group) => leaving.has(group.leader_id))) {
        throw new PgError(409, "23503", "reading_groups_leader_id_fkey");
      }
    }
    const removed = rows.filter((candidate) => matches(candidate, filters));
    for (const row of removed) rows.splice(rows.indexOf(row), 1);
    // Prompt 55: what goes with a name for friends.
    if (table === "friend_profiles") dropFromFriends(world, new Set(removed.map((row) => row.user_id)));
    if (table === "prayer_requests") dropPrayerRequests(world, removed);
    if (table === "friend_shares") dropShares(world, removed);
    // Prompt 47: what goes with a group, and with a post.
    if (table === "reading_groups") dropGroups(world, removed);
    if (table === "reading_group_posts") dropGroupPosts(world, removed);
    // The affirmations of a deleted entry go with it (the foreign key's on delete cascade, step 18), and since step 38 its
    // Scholar conversation and that conversation's messages.
    if (table === "journal_entries") {
      const gone = new Set(removed.map((row) => row.id));
      const kept = world.affirmations.filter((affirmation) => !gone.has(affirmation.entry_id));
      world.affirmations.splice(0, world.affirmations.length, ...kept);
      dropConversations(world, world.conversations.filter((conversation) => gone.has(conversation.entry_id)));
    }
    // A conversation's messages go with it, and an answer goes with its question (step 38).
    if (table === "scholar_conversations") dropConversations(world, removed);
    // A reading plan's ticks go with it (prompt 45, the composite foreign key's on delete cascade).
    if (table === "reading_journeys") {
      const gone = new Set(removed.map((row) => row.id));
      const kept = world.readingTicks.filter((tick) => !gone.has(tick.journey_id));
      world.readingTicks.splice(0, world.readingTicks.length, ...kept);
    }
    if (table === "scholar_messages") dropAnswers(world, removed);
    // A deleted profile takes everything of its user with it (each table's user_id foreign key, on delete cascade): the
    // entries, the affirmations and the records of deleted devotionals. world.cascade false is a cascade that did not happen.
    if (table === "users_profile" && world.cascade) {
      const gone = new Set(removed.map((row) => row.id));
      for (
        const list of [
          world.entries,
          world.affirmations,
          world.deletedDevotionals,
          world.conversations,
          world.messages,
          world.scholarUsage,
          world.scholarCredits,
          world.scholarFree,
          world.voiceSessions,
          world.journeys,
          world.readingTicks,
          world.planBookmarks,
          world.bibleMarks,
          world.bibleDays,
        ]
      ) {
        const kept = list.filter((row) => !gone.has(row.user_id));
        list.splice(0, list.length, ...kept);
      }
      // Prompt 47: their posts (with the hearts, replies and reports that go with them), hearts, memberships, reports made by
      // them or about them, and blocks either way.
      dropGroupPosts(world, world.groupPosts.filter((row) => gone.has(row.user_id)));
      const keep = (list: Row[], kept: (row: Row) => boolean) => list.splice(0, list.length, ...list.filter(kept));
      keep(world.groupHearts, (row) => !gone.has(row.user_id));
      keep(world.groupMembers, (row) => !gone.has(row.user_id));
      keep(world.groupReports, (row) => !gone.has(row.reporter_id) && !gone.has(row.reported_user_id));
      keep(world.userBlocks, (row) => !gone.has(row.blocker_id) && !gone.has(row.blocked_id));
      // Prompt 48: encouragements sent or received, and the account's push tokens.
      keep(world.encouragements, (row) => !gone.has(row.sender_id) && !gone.has(row.recipient_id));
      keep(world.pushTokens, (row) => !gone.has(row.user_id));
      // Prompt 50: the requests to join they sent; prompt 50c: their posts that wait.
      keep(world.groupRequests, (row) => !gone.has(row.user_id));
      keep(world.groupWaiting, (row) => !gone.has(row.user_id));
      // Prompt 55: their place among friends, the requests sent to them, and the reports either way.
      dropFromFriends(world, gone);
      keep(world.friendRequests, (row) => !gone.has(row.to_id));
      keep(world.friendReports, (row) => !gone.has(row.reporter_id) && !gone.has(row.reported_user_id));
    }
    // Like PostgREST: the deleted rows come back when the request asks for them.
    return representation ? jsonResponse(200, removed.map((row) => ({ ...row }))) : new Response(null, { status: 204 });
  }

  throw new Error(`fake PostgREST: ${request.method} is not supported`);
}

export function geminiOk(output: unknown, usage = { in: 321, out: 654, thought: 87 }, delayMs = 0): GeminiReply {
  return {
    kind: "json",
    status: 200,
    delayMs,
    body: {
      id: "int_test",
      status: "completed",
      steps: [{
        type: "model_output",
        status: "done",
        content: [{ type: "text", text: typeof output === "string" ? output : JSON.stringify(output) }],
      }],
      usage: {
        total_input_tokens: usage.in,
        total_output_tokens: usage.out,
        total_thought_tokens: usage.thought,
        total_tokens: usage.in + usage.out + usage.thought,
      },
    },
  };
}

export function geminiError(
  status: number,
  body: unknown = { error: { code: status, message: "x", status: "UNAVAILABLE" } },
): GeminiReply {
  return { kind: "json", status, body };
}

// The crisis screening's request is the only one whose schema has a `risk`.
function isScreeningRequest(json: unknown): boolean {
  const body = json as { response_format?: { schema?: { properties?: Record<string, unknown> } } } | null;
  const properties = body?.response_format?.schema?.properties;
  return properties !== undefined && "risk" in properties;
}

// Scholar's judge (_shared/scholar/judge.ts) is the only request whose schema has an `addressed`.
function isJudgeRequest(json: unknown): boolean {
  const body = json as { response_format?: { schema?: { properties?: Record<string, unknown> } } } | null;
  const properties = body?.response_format?.schema?.properties;
  return properties !== undefined && "addressed" in properties;
}

// The request judge (process-entry/request.ts) is the only request whose schema has a `request`.
function isRequestJudgment(json: unknown): boolean {
  const body = json as { response_format?: { schema?: { properties?: Record<string, unknown> } } } | null;
  const properties = body?.response_format?.schema?.properties;
  return properties !== undefined && "request" in properties;
}

// The kindness check of a reading group's words (prompt 47) is the only request whose schema has an `allowed`.
function isKindnessRequest(json: unknown): boolean {
  const body = json as { response_format?: { schema?: { properties?: Record<string, unknown> } } } | null;
  const properties = body?.response_format?.schema?.properties;
  return properties !== undefined && "allowed" in properties;
}

// A judgment (the judge's reply). With no arguments: nothing was asked, and nothing was missed.
export function judgeOutput(over: Row = {}): Row {
  return { asked: false, addressed: true, prayer_requested: false, ...over };
}

// What the screening answers when a test has not queued a reply: clear. A recording is "heard" as SPOKEN.
function defaultScreenReply(json: unknown): GeminiReply {
  const audio = Array.isArray((json as { input?: unknown } | null)?.input);
  return geminiOk(screenOutput(audio ? { transcript: SPOKEN } : {}));
}

// Plays one queued reply as the network would: a connection that fails, a call that never answers (it ends when the
// request's own timeout aborts it), or an answer, after its delay if it has one.
let elevenTokens = 0;

async function elevenLabsApi(world: World, request: Request, recorded: Recorded): Promise<Response> {
  world.elevenCalls.push(recorded);
  // The workspace's own key is the world's, whatever a test has put in the environment since.
  if (request.headers.get("xi-api-key") !== VOICE_TEST.apiKey) {
    return jsonResponse(401, { detail: { status: "invalid_api_key", message: "Invalid API key" } });
  }
  const queued = world.elevenQueue.shift();
  if (queued) return await play(queued, request);
  const { pathname, searchParams } = recorded.url;
  if (request.method === "GET" && pathname === "/v1/convai/conversation/token") {
    const agent = searchParams.get("agent_id") ?? "";
    if (!world.elevenAgents.has(agent)) {
      return jsonResponse(404, { detail: { status: "agent_not_found", message: "Agent not found" } });
    }
    elevenTokens += 1;
    return jsonResponse(200, { token: `el-test-token-${String(elevenTokens).padStart(8, "0")}` });
  }
  if (request.method === "GET" && pathname === "/v1/convai/conversations") {
    const agent = searchParams.get("agent_id");
    const rows = world.elevenTalks.filter((talk) => agent === null || talk.agent_id === agent);
    return jsonResponse(200, { conversations: rows.map((row) => ({ ...row })), has_more: false, next_cursor: null });
  }
  const one = /^\/v1\/convai\/conversations\/([^/]+)$/.exec(pathname);
  if (one && request.method === "DELETE") {
    const id = decodeURIComponent(one[1]);
    if (world.elevenDeleteFails.has(id)) return jsonResponse(500, { detail: { status: "internal_error" } });
    const index = world.elevenTalks.findIndex((talk) => talk.conversation_id === id);
    if (index < 0) return jsonResponse(404, { detail: { status: "conversation_not_found" } });
    world.elevenTalks.splice(index, 1);
    return new Response(null, { status: 204 });
  }
  const speech = /^\/v1\/text-to-speech\/([^/]+)$/.exec(pathname);
  if (speech && request.method === "POST") {
    if (searchParams.get("output_format") !== "wav_24000") {
      return jsonResponse(422, { detail: { status: "invalid_output_format", message: "Invalid output format" } });
    }
    const voiceId = decodeURIComponent(speech[1]);
    if (!VOICES.some((voice) => voice.elevenLabsVoiceId === voiceId)) {
      return jsonResponse(404, { detail: { status: "voice_not_found", message: "Voice not found" } });
    }
    if (world.elevenSpeechDelayMs > 0) await waitOrAbort(world.elevenSpeechDelayMs, request.signal);
    const text = String((recorded.json as { text?: unknown } | null)?.text ?? "");
    elevenReadings += 1;
    const id = `hist${String(elevenReadings).padStart(16, "0")}`;
    world.elevenHistory.add(id);
    world.elevenHistorySavedAt.set(id, Date.now() + world.elevenHistorySaveMs);
    const headers: Record<string, string> = {
      "content-type": "audio/wav",
      "character-cost": String(Math.ceil(text.length / 5)),
    };
    if (!world.elevenSpeechNoHistoryId) headers["history-item-id"] = id;
    return new Response(world.elevenSpeechBytes ?? ELEVEN_WAV, { status: 200, headers });
  }
  const kept = /^\/v1\/history\/([^/]+)$/.exec(pathname);
  if (kept && request.method === "DELETE") {
    if (world.elevenHistoryDeleteFails) {
      return jsonResponse(401, {
        detail: { status: "missing_permissions", message: "The API key you used is missing a permission" },
      });
    }
    const id = decodeURIComponent(kept[1]);
    if (world.elevenHistoryDeleted.has(id)) return jsonResponse(200, { status: "ok" });
    const savedAt = world.elevenHistorySavedAt.get(id);
    if (!world.elevenHistory.has(id) || savedAt === undefined || Date.now() < savedAt) {
      return jsonResponse(404, { detail: { status: "invalid_parameters", message: "Invalid parameters" } });
    }
    world.elevenHistory.delete(id);
    world.elevenHistoryDeleted.add(id);
    return jsonResponse(200, { status: "ok" });
  }
  throw new Error(`the test world has no ElevenLabs route for ${request.method} ${pathname}`);
}

let elevenReadings = 0;

// Waits ms, or ends as the real fetch does when the request's own signal fires first (our timeout): with the signal's reason.
function waitOrAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason instanceof DOMException ? signal.reason : new DOMException("aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}

// Expo's push service (prompt 48), as documented on 2026-12-19: a send of at most 100 messages answers { data: [ticket] } in
// order; getReceipts of at most 1,000 ids answers { data: { id: receipt } } with the ids it holds.
async function expoApi(world: World, request: Request, recorded: Recorded): Promise<Response> {
  world.expoCalls.push(recorded);
  const queued = world.expoQueue.shift();
  if (queued) return await play(queued, request);
  const tooMany = (code: string) => jsonResponse(400, { errors: [{ code, message: "too many" }] });
  if (recorded.url.pathname === "/--/api/v2/push/send" && request.method === "POST") {
    const messages = (Array.isArray(recorded.json) ? recorded.json : [recorded.json]) as Row[];
    if (messages.length > 100) return tooMany("PUSH_TOO_MANY_NOTIFICATIONS");
    const data = messages.map((message) => {
      if (world.expoUnregistered.has(String(message.to))) {
        return {
          status: "error",
          message: "not a registered push notification recipient",
          details: { error: "DeviceNotRegistered", expoPushToken: message.to },
        };
      }
      const id = crypto.randomUUID();
      world.expoSent.push({ ...message, ticket: id });
      return { status: "ok", id };
    });
    return jsonResponse(200, { data });
  }
  if (recorded.url.pathname === "/--/api/v2/push/getReceipts" && request.method === "POST") {
    const ids = ((recorded.json as { ids?: unknown } | null)?.ids ?? []) as string[];
    if (ids.length > 1000) return tooMany("PUSH_TOO_MANY_RECEIPTS");
    return jsonResponse(200, {
      data: Object.fromEntries(
        ids.filter((id) => world.expoReceipts.has(id)).map((id) => [id, world.expoReceipts.get(id)]),
      ),
    });
  }
  return jsonResponse(404, { errors: [{ code: "NOT_FOUND", message: "not found" }] });
}

async function play(reply: GeminiReply, request: Request): Promise<Response> {
  if (reply.kind === "network") throw new TypeError("network down");
  if (reply.kind === "hang") {
    return await new Promise<Response>((_resolve, reject) => {
      request.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });
  }
  if (reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
  return jsonResponse(reply.status, reply.body);
}

// A file sent to journal_media. storage-js sends a Uint8Array as a plain POST that carries its type, its cache time and
// x-upsert in headers. The bucket refuses a type it does not list, a file over its limit, and a path that is taken when
// the upload does not say it may replace it (the answers are the real ones: a 400 whose body says 409 for a duplicate).
function upload(world: World, path: string, headers: Headers, bytes: Uint8Array): Response {
  const contentType = headers.get("content-type") ?? "";
  if (!BUCKET_MIME_TYPES.includes(contentType)) {
    return jsonResponse(415, {
      statusCode: "415",
      error: "invalid_mime_type",
      message: `mime type ${contentType} is not supported`,
    });
  }
  if (bytes.length > BUCKET_MAX_BYTES) {
    return jsonResponse(413, {
      statusCode: "413",
      error: "Payload too large",
      message: "The object exceeded the maximum allowed size",
    });
  }
  const upsert = headers.get("x-upsert") === "true";
  if (world.storage.has(path) && !upsert) {
    return jsonResponse(400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
  }
  world.storage.set(path, bytes);
  world.uploads.push({
    path,
    contentType,
    upsert,
    cacheControl: (headers.get("cache-control") ?? "").replace("max-age=", ""),
  });
  return jsonResponse(200, { Id: crypto.randomUUID(), Key: `journal_media/${path}` });
}

// A file sent to the bible-audio bucket (prompt 46): a WAV or an MP3, up to BIBLE_AUDIO_MAX_BYTES, and never over a file that
// is there unless the upload says it may replace it (the real answer for a duplicate: a 400 whose body says 409).
function uploadBibleAudio(world: World, path: string, headers: Headers, bytes: Uint8Array): Response {
  const contentType = headers.get("content-type") ?? "";
  if (!["audio/wav", "audio/mpeg"].includes(contentType)) {
    return jsonResponse(415, {
      statusCode: "415",
      error: "invalid_mime_type",
      message: `mime type ${contentType} is not supported`,
    });
  }
  if (bytes.length > BIBLE_AUDIO_MAX_BYTES) {
    return jsonResponse(413, {
      statusCode: "413",
      error: "Payload too large",
      message: "The object exceeded the maximum allowed size",
    });
  }
  const upsert = headers.get("x-upsert") === "true";
  if (world.bibleAudio.has(path) && !upsert) {
    return jsonResponse(400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
  }
  world.bibleAudio.set(path, bytes);
  world.bibleAudioUploads.push({ path, contentType, upsert });
  return jsonResponse(200, { Id: crypto.randomUUID(), Key: `bible-audio/${path}` });
}

// A chapter as the Bible service served it, from _shared/bible/fixtures (the BSB's at the folder's top, another translation's in
// the folder of its code), or null when there is none.
function fixtureChapter(translation: BibleTranslation, book: UsfmBookId, chapter: number): unknown {
  const folder = translation === "BSB" ? "" : `${translation}/`;
  try {
    const path = new URL(`../../_shared/bible/fixtures/${folder}${book}_${chapter}.simple.json`, import.meta.url);
    return JSON.parse(Deno.readTextFileSync(path));
  } catch {
    return null;
  }
}

// A chapter no fixture holds: one verse, in the service's shape, so every book has every chapter.
function standInChapter(translation: BibleTranslation, book: UsfmBookId, chapter: number): unknown {
  return serviceChapter(translation, book, {
    number: chapter,
    content: [{ type: "verse", number: 1, text: `The first verse of ${book} ${chapter}.` }],
  });
}

const BOOK_FILE = /^(BSB|KJV|WEB|ASV)-([1-3A-Z][A-Z0-9]{2})\.json$/;

// GET /storage/v1/object/bible-text/{code}-{BOOK}.json: a book's file, built from the fixtures by the build's own functions
// (BibleReply above), or a file a test put in its place, or what a test made the download meet. Storage answers a file that is
// not there with a 400 whose body says 404.
async function bibleTextFile(world: World, name: string, request: Request): Promise<Response> {
  const notThere = () => jsonResponse(400, { statusCode: "404", error: "not_found", message: "Object not found" });
  const fileResponse = (bytes: Uint8Array) =>
    new Response(new Uint8Array(bytes), { status: 200, headers: { "Content-Type": "application/json" } });
  const replaced = world.bibleTextFiles.get(name);
  if (replaced !== undefined) return fileResponse(replaced);
  const match = BOOK_FILE.exec(name);
  const book = match === null ? null : bookById(match[2]);
  if (match === null || book === null) return notThere();
  const translation = match[1] as BibleTranslation;
  const prefix = translation === "BSB" ? "" : `${translation}:`;
  const chapters: BibleBlock[][] = [];
  for (let chapter = 1; chapter <= book.chapters; chapter += 1) {
    const reply = world.bible.get(`${prefix}${book.id}/${chapter}`);
    if (reply !== undefined && reply.kind !== "json") {
      if (reply.kind === "network") throw new TypeError("network down");
      if (reply.kind === "hang") {
        return await new Promise<Response>((_resolve, reject) => {
          request.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        });
      }
      if (reply.status === 404) return notThere();
      return jsonResponse(reply.status, {
        statusCode: String(reply.status),
        error: "Internal",
        message: "Storage is busy",
      });
    }
    const json = reply?.body ?? fixtureChapter(translation, book.id, chapter) ??
      standInChapter(translation, book.id, chapter);
    const built = buildChapter(translation, book.id, chapter, json);
    if (!built.ok) return fileResponse(new TextEncoder().encode(JSON.stringify({ broken: built.why })));
    chapters.push(built.blocks);
  }
  return fileResponse(new TextEncoder().encode(JSON.stringify(buildBookFile(translation, book.id, chapters))));
}

// Whether the bible-text bucket holds a file: one a test put there, or a book no test said is missing (a 404 in world.bible).
function hasBibleText(world: World, name: string): boolean {
  if (world.bibleTextFiles.has(name)) return true;
  const match = BOOK_FILE.exec(name);
  if (match === null || bookById(match[2]) === null) return false;
  const book = `${match[1] === "BSB" ? "" : `${match[1]}:`}${match[2]}/`;
  return ![...world.bible].some(([key, reply]) =>
    key.startsWith(book) && reply.kind === "status" && reply.status === 404
  );
}

// storage-js list("", { limit, search }) on the bible-text bucket (prompt 53): POST /object/list/bible-text. As the real one, it
// answers the files whose name begins with `search`, sorted by name, each with its ETag: a mark of the file's bytes (the real one
// is their MD5), held inside quotes.
async function listBibleText(world: World, json: unknown): Promise<Response> {
  if (world.fail.storageList > 0) {
    world.fail.storageList -= 1;
    return jsonResponse(500, { statusCode: "500", error: "Internal", message: "the folder could not be listed" });
  }
  const { limit = 100, offset = 0, search = "" } = (json ?? {}) as { limit?: number; offset?: number; search?: string };
  const names = new Set(world.bibleTextFiles.keys());
  for (const code of TRANSLATION_CODES) for (const book of USFM_BOOK_IDS) names.add(`${code}-${book}.json`);
  const wanted = [...names].filter((name) =>
    name.toLowerCase().startsWith(search.toLowerCase()) && hasBibleText(world, name)
  ).sort();
  const files: Row[] = [];
  for (const name of wanted.slice(offset, offset + limit)) {
    const bytes = await (await bibleTextFile(world, name, new Request(SUPABASE_URL))).arrayBuffer();
    const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))];
    const mark = digest.slice(0, 16).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    files.push({
      name,
      id: crypto.randomUUID(),
      updated_at: MEDIA_CREATED_AT,
      created_at: MEDIA_CREATED_AT,
      last_accessed_at: MEDIA_CREATED_AT,
      metadata: {
        eTag: `"${mark}"`,
        size: bytes.byteLength,
        mimetype: "application/json",
        cacheControl: "max-age=3600",
        httpStatusCode: 200,
      },
    });
  }
  return jsonResponse(200, world.bibleListed?.(files) ?? files);
}

// storage-js createSignedUrls(paths, expiresIn) on the bible-text bucket (prompt 53): POST /object/sign/bible-text with
// { expiresIn, paths }. One answer a path, in the order asked: a file that is not there has no link and says why.
function signBibleText(world: World, json: unknown): Response {
  if (world.fail.storageSign > 0) {
    world.fail.storageSign -= 1;
    return jsonResponse(500, { statusCode: "500", error: "Internal", message: "the links could not be made" });
  }
  const paths = (json as { paths?: unknown } | null)?.paths;
  if (!Array.isArray(paths) || paths.length === 0) {
    return jsonResponse(400, { statusCode: "400", error: "Bad Request", message: "paths must be a list of paths" });
  }
  const links: Row[] = paths.map((path: string) =>
    hasBibleText(world, path)
      ? { error: null, path, signedURL: `/object/sign/bible-text/${path}?token=signed-test-token` }
      : { error: "Either the object does not exist or you do not have access to it", path, signedURL: null }
  );
  return jsonResponse(200, world.bibleSigned?.(links) ?? links);
}

// storage-js remove(): DELETE /object/{bucket} with { prefixes }. Storage answers with the objects it removed; a path that is not
// there is simply not in the answer, and that is not an error.
function removeObjects(world: World, bucket: string, request: Recorded): Response {
  if (world.fail.storageRemove > 0) {
    world.fail.storageRemove -= 1;
    return jsonResponse(500, { statusCode: "500", error: "Internal", message: "the files could not be removed" });
  }
  const prefixes = (request.json as { prefixes?: unknown } | null)?.prefixes;
  if (!Array.isArray(prefixes) || !prefixes.every((path) => typeof path === "string")) {
    return jsonResponse(400, { statusCode: "400", error: "Bad Request", message: "prefixes must be a list of paths" });
  }
  // The real Storage API takes at most 1,000 paths in one request.
  if (prefixes.length > 1000) {
    return jsonResponse(400, { statusCode: "400", error: "Bad Request", message: "too many paths" });
  }
  (bucket === "exports" ? world.exportRemovals : world.removals).push([...prefixes]);
  const removed = prefixes.filter((path) =>
    bucket === "exports" ? world.exports.delete(path) : world.storage.delete(path)
  );
  return jsonResponse(200, removed.map((name) => ({ name, bucket_id: bucket })));
}

// The files of a bucket as Storage's list sees them: each path with its size, its type and when it was made.
function bucketFiles(world: World, bucket: string): Map<string, { size: number; mimetype: string; createdAt: string }> {
  const files = new Map<string, { size: number; mimetype: string; createdAt: string }>();
  if (bucket === "exports") {
    for (const [path, file] of world.exports) {
      files.set(path, { size: file.bytes.length, mimetype: "application/zip", createdAt: file.createdAt });
    }
  } else if (bucket === "bible-audio") {
    for (const [path, bytes] of world.bibleAudio) {
      const mimetype = path.endsWith(".mp3") ? "audio/mpeg" : "audio/wav";
      files.set(path, { size: bytes.length, mimetype, createdAt: MEDIA_CREATED_AT });
    }
  } else {
    for (const [path, bytes] of world.storage) {
      const mimetype = path.endsWith(".wav") ? "audio/wav" : path.endsWith(".mp3") ? "audio/mpeg" : "audio/mp4";
      files.set(path, { size: bytes.length, mimetype, createdAt: world.storageTimes.get(path) ?? MEDIA_CREATED_AT });
    }
  }
  return files;
}

// storage-js list(prefix, { limit, offset }): POST /object/list/{bucket}. Like the real API it answers one level of the folder
// at a time, sorted by name: a file with its id and metadata, a sub-folder as an entry whose id and metadata are null.
function listObjects(world: World, bucket: string, json: unknown): Response {
  if (world.fail.storageList > 0) {
    world.fail.storageList -= 1;
    return jsonResponse(500, { statusCode: "500", error: "Internal", message: "the folder could not be listed" });
  }
  const body = (json ?? {}) as { prefix?: unknown; limit?: unknown; offset?: unknown };
  const prefix = typeof body.prefix === "string" ? body.prefix.replace(/\/+$/, "") : "";
  const limit = typeof body.limit === "number" ? body.limit : 100;
  const offset = typeof body.offset === "number" ? body.offset : 0;
  world.lists.push({ bucket, prefix, limit, offset });
  const children = new Map<string, Row>();
  for (const [path, file] of bucketFiles(world, bucket)) {
    if (prefix !== "" && !path.startsWith(`${prefix}/`)) continue;
    const rest = prefix === "" ? path : path.slice(prefix.length + 1);
    const slash = rest.indexOf("/");
    if (slash >= 0) {
      const name = rest.slice(0, slash);
      children.set(name, {
        name,
        id: null,
        updated_at: null,
        created_at: null,
        last_accessed_at: null,
        metadata: null,
      });
    } else {
      children.set(rest, {
        name: rest,
        id: crypto.randomUUID(),
        updated_at: file.createdAt,
        created_at: file.createdAt,
        last_accessed_at: file.createdAt,
        metadata: { size: file.size, mimetype: file.mimetype, cacheControl: "max-age=3600", httpStatusCode: 200 },
      });
    }
  }
  const sorted = [...children.values()].sort((a, b) =>
    String(a.name) < String(b.name) ? -1 : String(a.name) > String(b.name) ? 1 : 0
  );
  return jsonResponse(200, sorted.slice(offset, offset + limit));
}

// storage-js createSignedUrl(path, expiresIn): POST /object/sign/{bucket}/{path}. Storage refuses to sign a file that is not
// there (a 400 whose body says 404), and answers a relative signedURL that carries the token.
function signObject(world: World, bucket: string, path: string, json: unknown): Response {
  if (world.fail.storageSign > 0) {
    world.fail.storageSign -= 1;
    return jsonResponse(500, { statusCode: "500", error: "Internal", message: "the link could not be made" });
  }
  const exists = bucket === "exports"
    ? world.exports.has(path)
    : bucket === "bible-audio"
    ? world.bibleAudio.has(path)
    : world.storage.has(path);
  if (!exists) return jsonResponse(400, { statusCode: "404", error: "not_found", message: "Object not found" });
  const expiresIn = Number((json as { expiresIn?: unknown } | null)?.expiresIn);
  world.signs.push({ bucket, path, expiresIn });
  return jsonResponse(200, { signedURL: `/object/sign/${bucket}/${path}?token=signed-test-token` });
}

// A ZIP sent to the exports bucket: only application/zip, up to EXPORTS_MAX_BYTES, and never over a file that is there unless
// the upload says it may replace it.
function uploadExport(world: World, path: string, headers: Headers, bytes: Uint8Array): Response {
  if (world.fail.exportUpload > 0) {
    world.fail.exportUpload -= 1;
    return jsonResponse(500, { statusCode: "500", error: "Internal", message: "the file could not be stored" });
  }
  const contentType = headers.get("content-type") ?? "";
  if (contentType !== "application/zip") {
    return jsonResponse(415, {
      statusCode: "415",
      error: "invalid_mime_type",
      message: `mime type ${contentType} is not supported`,
    });
  }
  if (bytes.length > EXPORTS_MAX_BYTES) {
    return jsonResponse(413, {
      statusCode: "413",
      error: "Payload too large",
      message: "The object exceeded the maximum allowed size",
    });
  }
  const upsert = headers.get("x-upsert") === "true";
  if (world.exports.has(path) && !upsert) {
    return jsonResponse(400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
  }
  world.exports.set(path, { bytes, createdAt: world.now() });
  world.exportUploads.push({ path, contentType, upsert });
  return jsonResponse(200, { Id: crypto.randomUUID(), Key: `exports/${path}` });
}

// Clerk's Backend API (step 31): GET and DELETE /v1/users/{id}. The instance's own secret key finds the users in clerkUsers; a
// well-formed secret key of another instance finds nobody (404), and anything else is refused (401).
async function clerkApi(world: World, request: Request, recorded: Recorded): Promise<Response> {
  world.clerkCalls.push(recorded);
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer sk_")) {
    return jsonResponse(401, { errors: [{ code: "authentication_invalid", message: "Unauthorized request" }] });
  }
  const queued = world.clerkQueue.shift();
  if (queued) return await play(queued, request);
  const match = /^\/v1\/users\/([^/]+)$/.exec(recorded.url.pathname);
  if (!match) throw new Error(`the test world has no Clerk route for ${recorded.url.pathname}`);
  const id = decodeURIComponent(match[1]);
  // The instance's own key is the world's, whatever a test has put in the environment since.
  const sameInstance = authorization === `Bearer ${ENV.CLERK_SECRET_KEY}`;
  if (!sameInstance || !world.clerkUsers.has(id)) {
    return jsonResponse(404, { errors: [{ code: "resource_not_found", message: "not found" }] });
  }
  if (request.method === "GET") {
    const hook = world.beforePicture;
    world.beforePicture = null;
    hook?.();
    return jsonResponse(200, { id, object: "user", ...(world.clerkImages.get(id) ?? {}) });
  }
  if (request.method === "DELETE") {
    world.clerkUsers.delete(id);
    return jsonResponse(200, { id, object: "user", deleted: true });
  }
  throw new Error(`the test world has no Clerk route for ${request.method}`);
}

const appleError = (error: string) => jsonResponse(400, { error, error_description: "SECRET-APPLE-WORDS" });

// Whether a client secret is what Apple asks for: signed by the registered key with its id in the header, with the Team ID as
// `iss`, the bundle ID as `sub`, Apple as `aud`, and alive right now.
async function goodAppleSecret(world: World, secret: string, clientId: string): Promise<boolean> {
  if (world.appleKey === null || clientId !== APPLE_TEST_CLIENT_ID) return false;
  try {
    const { protectedHeader } = await jwtVerify(secret, world.appleKey, {
      algorithms: ["ES256"],
      issuer: APPLE_TEST_TEAM_ID,
      subject: APPLE_TEST_CLIENT_ID,
      audience: "https://appleid.apple.com",
      requiredClaims: ["iat", "exp"],
    });
    return protectedHeader.kid === APPLE_TEST_KEY_ID;
  } catch {
    return false;
  }
}

async function appleApi(world: World, request: Request, recorded: Recorded): Promise<Response> {
  const form = new URLSearchParams(recorded.text);
  if (recorded.url.pathname === "/auth/revoke") {
    world.appleRevokeCalls.push(recorded);
    const queued = world.appleRevokeQueue.shift();
    if (queued) return await play(queued, request);
    world.appleRevoked.push(form.get("token") ?? "");
    return new Response(null, { status: 200 });
  }
  if (recorded.url.pathname !== "/auth/token") {
    throw new Error(`the test world has no Apple route for ${recorded.url.pathname}`);
  }
  world.appleTokenCalls.push(recorded);
  const queued = world.appleTokenQueue.shift();
  if (queued) return await play(queued, request);
  if (form.get("grant_type") !== "authorization_code") return appleError("unsupported_grant_type");
  const secret = form.get("client_secret") ?? "";
  if (!(await goodAppleSecret(world, secret, form.get("client_id") ?? ""))) return appleError("invalid_client");
  const code = form.get("code") ?? "";
  if (!world.appleCodes.delete(code)) return appleError("invalid_grant");
  return jsonResponse(200, {
    access_token: `at.${code}`,
    token_type: "Bearer",
    expires_in: 3600,
    refresh_token: `rt.${code}`,
    id_token: "id.token.test",
  });
}

export function installWorld(): World {
  const original = globalThis.fetch;
  const saved: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(ENV)) {
    saved[name] = Deno.env.get(name);
    Deno.env.set(name, value);
  }
  // Speech is off in a fresh world, whatever the shell running the tests holds: speechOn(world) turns it on. So are Sign in
  // with Apple (appleOn) and live talk (voiceOn).
  for (const name of [...SPEECH_NAMES, ...APPLE_NAMES, ...VOICE_NAMES, ...AUDIO_NAMES]) {
    saved[name] = Deno.env.get(name);
    Deno.env.delete(name);
  }
  const originalLog = console.log;
  const originalRuntime = (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime;
  const savedStoreTiming = { ...storeTiming };
  // Prompt 48: a request to Expo is cut off after 300 milliseconds here, not five seconds, and the access token is unset.
  const savedPushTiming = { ...pushTiming };
  pushTiming.requestMs = 300;
  saved.EXPO_ACCESS_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN");
  Deno.env.delete("EXPO_ACCESS_TOKEN");
  // A book's download is cut off after 300 milliseconds here, not five seconds, and tried again after one.
  storeTiming.retryDelayMs = 1;
  storeTiming.downloadTimeoutMs = 300;
  // A busy Google is tried again after a millisecond here, not a second. A test that shortens the speech budget gets it
  // back as it was when the world is restored.
  const savedTtsTiming = { ...ttsTiming };
  const savedSpeechTiming = { ...speechTiming };
  const savedListenTiming = { ...listenSpeechTiming };
  ttsTiming.retryPauseMs = 1;
  // A Listen reading's item not saved yet is tried again after 20 milliseconds here, for at most 400 (a second, for 15, live).
  Object.assign(listenSpeechTiming, { deleteEveryMs: 20, deleteForMs: 400 });
  clearBibleStore();
  clearTokenCache();
  let googleTokens = 0;

  const world: World = {
    users: [],
    entries: [],
    affirmations: [],
    storage: new Map(),
    requests: [],
    geminiCalls: [],
    geminiQueue: [],
    screenCalls: [],
    screenQueue: [],
    judgeCalls: [],
    judgeQueue: [],
    requestCalls: [],
    requestQueue: [],
    callOrder: [],
    kindnessCalls: [],
    kindnessQueue: [],
    bible: new Map(),
    bibleCalls: [],
    bibleTextFiles: new Map(),
    bibleListed: null,
    bibleSigned: null,
    tokenCalls: [],
    tokenQueue: [],
    ttsCalls: [],
    ttsQueue: [],
    uploads: [],
    deletedDevotionals: [],
    removals: [],
    fail: {
      storageRemove: 0,
      recordDeleted: 0,
      deleteEntry: 0,
      profileUpdate: 0,
      storageList: 0,
      storageSign: 0,
      exportUpload: 0,
      profileDelete: 0,
      rowsRead: 0,
      recentRead: 0,
      bump: 0,
      spend: 0,
      free: 0,
      talksRead: 0,
      groupRpc: 0,
      listingRpc: 0,
      markHeavy: 0,
    },
    revenuecat: new Map(),
    revenuecatQueue: [],
    revenuecatCalls: [],
    exports: new Map(),
    exportUploads: [],
    exportRemovals: [],
    lists: [],
    signs: [],
    downloads: [],
    clerkUsers: new Set(),
    clerkImages: new Map(),
    clerkQueue: [],
    clerkCalls: [],
    appleKey: null,
    appleCodes: new Set(),
    appleTokenCalls: [],
    appleTokenQueue: [],
    appleRevokeCalls: [],
    appleRevokeQueue: [],
    appleRevoked: [],
    conversations: [],
    messages: [],
    scholarUsage: [],
    safetyDaily: [],
    scholarCredits: [],
    scholarFree: [],
    voiceSessions: [],
    journeys: [],
    readingTicks: [],
    planBookmarks: [],
    bibleMarks: [],
    bibleDays: [],
    groups: [],
    groupMembers: [],
    groupPosts: [],
    groupHearts: [],
    groupReports: [],
    userBlocks: [],
    encouragements: [],
    pushTokens: [],
    groupRequests: [],
    groupWaiting: [],
    friendProfiles: [],
    friendships: [],
    friendRequests: [],
    friendLinks: [],
    friendReports: [],
    prayerRequests: [],
    prayerFriends: [],
    prayerResponses: [],
    friendShares: [],
    shareHearts: [],
    expoCalls: [],
    expoQueue: [],
    expoSent: [],
    expoUnregistered: new Set(),
    expoReceipts: new Map(),
    plans: new Map(),
    planDownloads: [],
    planFailures: 0,
    bibleAudio: new Map(),
    bibleAudioUploads: [],
    elevenAgents: new Set(),
    elevenTalks: [],
    elevenDeleteFails: new Set(),
    elevenQueue: [],
    elevenCalls: [],
    elevenHistory: new Set(),
    elevenHistorySaveMs: 0,
    elevenHistorySavedAt: new Map(),
    elevenHistoryDeleted: new Set(),
    elevenSpeechBytes: null,
    elevenSpeechDelayMs: 0,
    elevenSpeechNoHistoryId: false,
    elevenHistoryDeleteFails: false,
    rpcCalls: [],
    reportWordOnce: null,
    storageTimes: new Map(),
    beforeReply: null,
    beforeScreen: null,
    beforePicture: null,
    afterRest: null,
    slowInsert: null,
    slowMark: 0,
    cascade: true,
    logs: [],
    background: [],
    async settleBackground() {
      while (world.background.length > 0) await Promise.all(world.background.splice(0));
    },
    now: isoNow,
    async token(claims = {}, options = {}) {
      const seconds = Math.floor(Date.now() / 1000);
      return await new SignJWT({ sid: "sess_test", role: "authenticated", ...claims })
        .setProtectedHeader({ alg: "RS256", kid: options.kid ?? "ins_test", typ: "JWT" })
        .setIssuer(ISSUER)
        .setSubject(typeof claims.sub === "string" ? claims.sub : "user_test")
        .setIssuedAt(seconds)
        .setNotBefore(seconds - 1)
        .setExpirationTime(seconds + (options.expiresIn ?? 60))
        .sign(privateKey);
    },
    seedUser(id) {
      if (!world.users.some((user) => user.id === id)) {
        world.users.push({
          id,
          created_at: world.now(),
          subscription_tier: "free",
          timezone: "UTC",
          subscription_expires_at: null,
          subscription_synced_at: null,
          scholar_closed_at: null,
          group_name: null,
          groups_barred_at: null,
          groups_upheld_at: null,
          groups_upheld_group: null,
          friends_closed_at: null,
          bible_translation: "BSB",
        });
      }
    },
    seedEntry(fields) {
      const now = world.now();
      const row: Row = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...ENTRY_DEFAULTS(), ...fields };
      world.seedUser(String(row.user_id));
      world.entries.push(row);
      return row as unknown as EntryRow;
    },
    restore() {
      globalThis.fetch = original;
      console.log = originalLog;
      if (originalRuntime === undefined) delete (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime;
      else (globalThis as { EdgeRuntime?: unknown }).EdgeRuntime = originalRuntime;
      Object.assign(storeTiming, savedStoreTiming);
      Object.assign(pushTiming, savedPushTiming);
      Object.assign(ttsTiming, savedTtsTiming);
      Object.assign(speechTiming, savedSpeechTiming);
      Object.assign(listenSpeechTiming, savedListenTiming);
      clearBibleStore();
      clearTokenCache();
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) Deno.env.delete(name);
        else Deno.env.set(name, value);
      }
    },
  };

  console.log = (...args: unknown[]) => {
    world.logs.push(args.map(String).join(" "));
  };
  // Supabase's runtime, as the handler sees it: what it hands over is kept for settleBackground().
  (globalThis as { EdgeRuntime?: { waitUntil: (promise: Promise<unknown>) => void } }).EdgeRuntime = {
    waitUntil: (promise) => {
      world.background.push(promise);
    },
  };

  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    // A file sent to Storage is binary, so it is read as bytes and never as text.
    const isUpload = url.origin === SUPABASE_URL && request.method === "POST" &&
      (url.pathname.startsWith("/storage/v1/object/journal_media/") ||
        url.pathname.startsWith("/storage/v1/object/exports/") ||
        url.pathname.startsWith("/storage/v1/object/bible-audio/"));
    const bytes = isUpload ? new Uint8Array(await request.arrayBuffer()) : null;
    const text = bytes !== null || request.method === "GET" || request.method === "HEAD" ? "" : await request.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // Not JSON (a form, as the Google token request is).
    }
    const recorded: Recorded = { method: request.method, url, headers: request.headers, text, json };

    if (url.origin === ISSUER) return jsonResponse(200, { keys: [publicJwk] });

    if (url.host === GEMINI_HOST && isJudgeRequest(json)) {
      world.judgeCalls.push(recorded);
      world.callOrder.push("judge");
      return await play(world.judgeQueue.shift() ?? geminiOk(judgeOutput()), request);
    }

    if (url.host === GEMINI_HOST && isKindnessRequest(json)) {
      // Prompt 47: a test changes the world while the words are checked (a group fills, a journey starts elsewhere).
      if (world.beforeReply !== null) {
        const hook = world.beforeReply;
        world.beforeReply = null;
        hook();
      }
      world.kindnessCalls.push(recorded);
      world.callOrder.push("kindness");
      return await play(world.kindnessQueue.shift() ?? geminiOk({ allowed: true, reason: "none" }), request);
    }

    if (url.host === GEMINI_HOST && isRequestJudgment(json)) {
      world.requestCalls.push(recorded);
      world.callOrder.push("request");
      return await play(world.requestQueue.shift() ?? geminiOk({ request: true }), request);
    }

    if (url.host === GEMINI_HOST) {
      const screening = isScreeningRequest(json);
      if (screening && world.beforeScreen !== null) {
        const hook = world.beforeScreen;
        world.beforeScreen = null;
        hook();
      }
      if (!screening && world.beforeReply !== null) {
        const hook = world.beforeReply;
        world.beforeReply = null;
        hook();
      }
      (screening ? world.screenCalls : world.geminiCalls).push(recorded);
      world.callOrder.push(screening ? "screening" : "reflection");
      const reply = (screening ? world.screenQueue : world.geminiQueue).shift() ??
        (screening ? defaultScreenReply(json) : undefined);
      if (!reply) throw new Error("the test queued no Gemini reply");
      return await play(reply, request);
    }

    if (url.host === GOOGLE_TOKEN_HOST) {
      world.tokenCalls.push(recorded);
      googleTokens += 1;
      return await play(world.tokenQueue.shift() ?? tokenOk(`ya29.test-${googleTokens}`), request);
    }

    if (url.host === GOOGLE_TTS_HOST) {
      world.ttsCalls.push(recorded);
      return await play(world.ttsQueue.shift() ?? synthOk(FIXTURE_WAV), request);
    }

    if (url.host === CLERK_API_HOST) return await clerkApi(world, request, recorded);

    if (url.host === APPLE_HOST) return await appleApi(world, request, recorded);

    if (url.host === ELEVENLABS_HOST) return await elevenLabsApi(world, request, recorded);

    if (url.host === EXPO_HOST) return await expoApi(world, request, recorded);

    if (url.host === REVENUECAT_HOST) {
      world.revenuecatCalls.push(recorded);
      // The real API refuses a request without a secret key (a public SDK key cannot read a customer).
      if (!(request.headers.get("authorization") ?? "").startsWith("Bearer sk_")) {
        return jsonResponse(401, { code: 7225, message: "Invalid API Key." });
      }
      const queued = world.revenuecatQueue.shift();
      if (queued) return await play(queued, request);
      const id = decodeURIComponent(url.pathname.slice("/v1/subscribers/".length));
      // Step 31: deleting the customer. RevenueCat queues the deletion and answers at once; an id it does not know is a 404.
      if (request.method === "DELETE") {
        if (!world.revenuecat.delete(id)) return jsonResponse(404, { code: 7259, message: "Subscriber not found." });
        return jsonResponse(200, { app_user_id: id, deleted: true });
      }
      const known = world.revenuecat.get(id);
      return jsonResponse(known ? 200 : 201, {
        request_date: new Date().toISOString(),
        request_date_ms: Date.now(),
        subscriber: known ?? rcCustomer(null),
      });
    }

    // The private bible-text bucket (prompt 43b): the store downloads a book's file with the service role, and since prompt 53
    // lists the files of a translation and signs a link to each. Counted in bibleCalls only, as the Bible service's reads were,
    // so world.requests still holds only what is about the person.
    const bibleText = /^\/storage\/v1\/object\/(list|sign)\/bible-text$/.exec(url.pathname);
    if (url.origin === SUPABASE_URL && bibleText !== null && request.method === "POST") {
      world.bibleCalls.push(recorded);
      return bibleText[1] === "list" ? await listBibleText(world, json) : signBibleText(world, json);
    }
    if (
      url.origin === SUPABASE_URL && url.pathname.startsWith("/storage/v1/object/bible-text/") &&
      request.method === "GET"
    ) {
      world.bibleCalls.push(recorded);
      return await bibleTextFile(
        world,
        decodeURIComponent(url.pathname.slice("/storage/v1/object/bible-text/".length)),
        request,
      );
    }

    if (url.origin === SUPABASE_URL) {
      world.requests.push(recorded);
      try {
        if (url.pathname === "/rest/v1/rpc/feature_affirmation") return featureAffirmation(world, recorded);
        const counter = /^\/rest\/v1\/rpc\/(bump_scholar_usage|bump_scholar_safety)$/.exec(url.pathname);
        if (counter) return bumpCounter(world, counter[1], recorded);
        if (url.pathname === "/rest/v1/rpc/spend_scholar_credits") return spendCreditsRpc(world, recorded);
        const free = /^\/rest\/v1\/rpc\/(use_scholar_free_message|claim_scholar_free_conversation)$/.exec(url.pathname);
        if (free) return freeRpc(world, free[1], recorded);
        const groupCall =
          /^\/rest\/v1\/rpc\/(create_reading_group|join_reading_group|leave_reading_group|release_reading_groups|bar_from_reading_groups)$/
            .exec(url.pathname);
        if (groupCall) return groupRpc(world, groupCall[1], recorded);
        if (url.pathname === "/rest/v1/rpc/send_group_encouragement") return encourageRpc(world, recorded);
        const discoverCall =
          /^\/rest\/v1\/rpc\/(reading_group_door|find_reading_groups|ask_reading_group|answer_reading_group_request|set_reading_group_listing)$/
            .exec(url.pathname);
        if (discoverCall) return discoverRpc(world, discoverCall[1], recorded);
        if (url.pathname === "/rest/v1/rpc/report_in_group") return reportRpc(world, recorded);
        if (url.pathname === "/rest/v1/rpc/answer_waiting_post") return waitingRpc(world, recorded);
        const friendCall =
          /^\/rest\/v1\/rpc\/(ask_friend|make_friend_link|answer_friend_request|report_friend|friends_home|friend_prayers|prayer_request_audience|share_prayer_request|pray_for_request|report_prayer_request|friend_feed|friend_inbox|share_with_friends|heart_share)$/
            .exec(url.pathname);
        if (friendCall) return friendRpc(world, friendCall[1], recorded);
        if (url.pathname.startsWith("/rest/v1/")) {
          const table = url.pathname.slice("/rest/v1/".length);
          const slow = world.slowInsert;
          if (slow !== null && slow.table === table && request.method === "POST") {
            await new Promise((resolve) => setTimeout(resolve, slow.ms));
          }
          if (world.slowMark > 0 && isEarlyMark(table, recorded)) {
            await new Promise((resolve) => setTimeout(resolve, world.slowMark));
          }
          const answered = rest(world, table, recorded);
          world.afterRest?.(table, recorded);
          return answered;
        }
        const removal = /^\/storage\/v1\/object\/(journal_media|exports|bible-audio)$/.exec(url.pathname);
        if (removal && request.method === "DELETE") return removeObjects(world, removal[1], recorded);
        const listing = /^\/storage\/v1\/object\/list\/(journal_media|exports|bible-audio)$/.exec(url.pathname);
        if (listing && request.method === "POST") return listObjects(world, listing[1], json);
        const signing = /^\/storage\/v1\/object\/sign\/(journal_media|exports|bible-audio)\/(.+)$/.exec(url.pathname);
        if (signing && request.method === "POST") {
          return signObject(world, signing[1], decodeURIComponent(signing[2]), json);
        }
        // The private bible-audio bucket (prompt 46): read-bible-audio stores a part it made, or a recording it copied, once.
        if (url.pathname.startsWith("/storage/v1/object/bible-audio/") && bytes !== null) {
          const path = decodeURIComponent(url.pathname.slice("/storage/v1/object/bible-audio/".length));
          return uploadBibleAudio(world, path, request.headers, bytes);
        }
        if (url.pathname.startsWith("/storage/v1/object/exports/") && bytes !== null) {
          const path = decodeURIComponent(url.pathname.slice("/storage/v1/object/exports/".length));
          return uploadExport(world, path, request.headers, bytes);
        }
        // The private reading-plans bucket (prompt 45): read-plan downloads a plan's file with the service role.
        if (url.pathname.startsWith("/storage/v1/object/reading-plans/") && request.method === "GET") {
          const path = decodeURIComponent(url.pathname.slice("/storage/v1/object/reading-plans/".length));
          world.planDownloads.push(path);
          if (world.planFailures > 0) {
            world.planFailures -= 1;
            return jsonResponse(500, { statusCode: "500", error: "internal", message: "Internal server error" });
          }
          const stored = world.plans.get(path);
          return stored
            ? new Response(new Uint8Array(stored), { status: 200, headers: { "Content-Type": "application/json" } })
            : jsonResponse(400, { statusCode: "404", error: "not_found", message: "Object not found" });
        }
        if (url.pathname.startsWith("/storage/v1/object/journal_media/")) {
          const path = decodeURIComponent(url.pathname.slice("/storage/v1/object/journal_media/".length));
          if (bytes !== null) return upload(world, path, request.headers, bytes);
          world.downloads.push(path);
          const stored = world.storage.get(path);
          return stored
            ? new Response(new Uint8Array(stored), { status: 200, headers: { "Content-Type": "audio/mp4" } })
            : jsonResponse(400, { statusCode: "404", error: "not_found", message: "Object not found" });
        }
      } catch (error) {
        if (error instanceof PgError) return jsonResponse(error.status, { code: error.code, message: error.message });
        throw error;
      }
    }
    throw new Error(`the test world has no route for ${url.origin}${url.pathname}`);
  };

  return world;
}

// Words that make a valid devotional (about 120 words): enough for the 80 to 260 word rule.
// Each paragraph opens with a short sentence: the hook guard (gen-v2.2) asks again for a first sentence over twenty words.
const DEVOTIONAL = Array.from(
  { length: 6 },
  (_, index) =>
    `Paragraph ${
      index + 1
    } holds a quiet thought. About rest and trust that lasts for a good number of gentle words, spoken slowly and kindly so that the person who hears it can breathe again.`,
).join("\n\n");

// The sample devotional with another first word. The hook guard (gen-v2.2) asks again for a devotional that begins the way
// one of the person's recent devotionals began, so a test that makes several for one person gives each its own first word.
export function devotionalStartingWith(word: string): string {
  return DEVOTIONAL.replace(/^Paragraph/, word);
}

// gen-v2.5 (step 37): a headline the person has already received is asked for again (tone.ts headlineProblems), so a test that
// makes several reflections for one person gives each a set of its own. Set 0 is readyOutput's. gen-v2.7: none names a part of
// the day (tone.ts timeOfDayProblem), so a reflection made from one is not asked for again for its time words.
const AFFIRMATION_SETS: readonly (readonly [string, string, string])[] = [
  ["You are held", "Rest is allowed", "It is enough"],
  ["New mercy meets you", "Your steps are kept today", "Quiet trust carries you"],
  ["Mercy walks beside you today", "Your needs are known to him", "Steady love keeps you"],
  ["Strength waits for you", "His hand steadies your day", "Your rest is his gift"],
  ["Grace greets you", "His peace guards your hours", "Faithful love holds you"],
  ["Light finds you early", "God goes ahead of you", "Calm settles over you"],
  ["Hope rises with the day", "Kindness surrounds your work", "Shelter is near you"],
  ["Each day is his gift", "Courage meets you", "Nothing is a stranger to him"],
  ["Today brings his care", "Your path is lit today", "He keeps watch over you"],
];

export function affirmationSet(index: number): Row[] {
  const [morning, afternoon, evening] = AFFIRMATION_SETS[index];
  return [
    { time_slot: "morning", headline: morning, text: "Know today that you are held." },
    { time_slot: "afternoon", headline: afternoon, text: "Pause and breathe; the work will wait." },
    { time_slot: "evening", headline: evening, text: "You did what you could today." },
  ];
}

// A reply that passes every check of gen-v2.3 for TEXT: a validation line and a prayer in the person's own words (the first person
// singular), which share "anxious", "work" and "week" with it.
export const VALIDATION_LINE = "Work has kept you anxious all week, and rest still won’t come.";

export function readyOutput(overrides: Row = {}): Row {
  return {
    is_crisis: false,
    dominant_emotion: "anxious",
    reflection_title: "Peace in the Waiting",
    validation_line: VALIDATION_LINE,
    scripture: { book_id: "PHP", chapter: 4, verse_start: 6, verse_end: 7 },
    devotional_text: DEVOTIONAL,
    closing_prayer:
      "Lord, I bring you this anxious week of work and ask for your quiet peace to settle on my heart. Amen.",
    prayer: {
      is_active_prayer: true,
      title: "Peace for the week",
      summary: "Peace and steadiness for a heavy week.",
      category: "INNER PEACE",
    },
    affirmations: [
      { time_slot: "morning", headline: "You are held", text: "Know today that you are held." },
      { time_slot: "afternoon", headline: "Rest is allowed", text: "Pause and breathe; the work will wait." },
      { time_slot: "evening", headline: "It is enough", text: "You did what you could today." },
    ],
    ...overrides,
  };
}

// What the fake recording "says" when a test does not queue a screening reply of its own.
export const SPOKEN = "I have been carrying a lot this week.";

// The crisis screening's reply (_shared/safety/screen.ts): by default a clear written entry. A recording's reply has
// `transcript` set.
export function screenOutput(overrides: Row = {}): Row {
  return { no_speech: false, transcript: "", risk: "none", categories: [], ...overrides };
}

// A reflection the model flags as a heavy moment (the last of the three layers): since gen-v2.4 still written in full, by
// "A heavy moment". It passes the heavy rules: no quotation and nothing a heavy moment never says. It sets a prayer, which the
// server never keeps for a heavy moment.
export const HEAVY_LINE = "Work has worn you down to nothing this week, and that is real.";

export function heavyOutput(overrides: Row = {}): Row {
  return readyOutput({
    is_crisis: true,
    dominant_emotion: "weary",
    reflection_title: "Held Through the Night",
    validation_line: HEAVY_LINE,
    scripture: { book_id: "PSA", chapter: 46, verse_start: 1, verse_end: 1 },
    closing_prayer:
      "Lord, I am worn down and I need you near me right now. Give me the courage to reach out to someone today, and hold me close.",
    ...overrides,
  });
}

// The old name, for the tests that only need a flagged reply.
export const crisisOutput = heavyOutput;

// Turns live talk on in the world's environment (step 39): the switch, the workspace's key, an agent for each voice (which the
// fake workspace then has), and the two secrets of a talk's session.
export function voiceOn(world: World): void {
  Deno.env.set("SCHOLAR_VOICE_ENABLED", "true");
  Deno.env.set("ELEVENLABS_API_KEY", VOICE_TEST.apiKey);
  Deno.env.set("ELEVENLABS_AGENTS", JSON.stringify(VOICE_TEST.agents));
  Deno.env.set("SCHOLAR_VOICE_SESSION_SECRET", VOICE_TEST.sessionSecret);
  Deno.env.set("ELEVENLABS_LLM_SECRET", VOICE_TEST.llmSecret);
  for (const agent of Object.values(VOICE_TEST.agents)) world.elevenAgents.add(agent);
}

// Turns Listen in the chosen voice on (2026-11-19): its switch and the workspace's key. world.restore() puts both back.
export function listenVoiceOn(): void {
  Deno.env.set("SCHOLAR_LISTEN_VOICE_ENABLED", "true");
  Deno.env.set("ELEVENLABS_API_KEY", VOICE_TEST.apiKey);
}

// Turns speech on in the world's environment: the test service account (a real RSA key) and a Chirp 3 HD voice.
// world.restore() puts the environment back. The Google counters start again from here.
export function speechOn(world: World): void {
  Deno.env.set("GOOGLE_TTS_CREDENTIALS_B64", SPEECH_ACCOUNT.encoded);
  Deno.env.set("TTS_VOICE_NAME", SPEECH_VOICE);
  Deno.env.delete("TTS_SPEAKING_RATE");
  world.tokenCalls.length = 0;
  world.ttsCalls.length = 0;
  clearTokenCache();
}

// Listening to a plan's readings (prompt 46): the server's switch on.
export function bibleAudioOn(): void {
  Deno.env.set("BIBLE_AUDIO_ENABLED", "true");
}

// The guided prayer of the day (prompt 58): the server's switch on.
export function guidedPrayerOn(): void {
  Deno.env.set("GUIDED_PRAYER_ENABLED", "true");
}

// The four translations (prompt 43b): the server's switch on.
export function bibleTranslationsOn(): void {
  Deno.env.set("BIBLE_TRANSLATIONS_ENABLED", "true");
}

// A finished reflection of this user, as process-entry leaves one: ready, with its devotional and no audio. Pass fields to
// change it (a created_at in another week, an audio path, an error code).
export function seedDevotional(world: World, userId: string, over: Row = {}): EntryRow {
  return world.seedEntry({
    user_id: userId,
    client_entry_id: crypto.randomUUID(),
    input_type: "text",
    transcript: TEXT,
    processing_status: "ready",
    dominant_emotion: "anxious",
    devotional_title: "Peace in the Waiting",
    // Not the reply's first word, so a seeded devotional never makes the hook guard ask again.
    devotional_script: devotionalStartingWith("Earlier"),
    closing_prayer: "Lord, we bring you the weight of this week and ask for your peace. Amen.",
    ...over,
  });
}

// A record that a devotional of this user's, made at this time, was deleted (step 29b). The free tier counts it with the
// reflections that exist.
export function seedDeletedDevotional(world: World, userId: string, madeAt: string): Record<string, unknown> {
  world.seedUser(userId);
  const row: Record<string, unknown> = {
    entry_id: crypto.randomUUID(),
    user_id: userId,
    made_at: madeAt,
    deleted_at: world.now(),
  };
  world.deletedDevotionals.push(row);
  return row;
}

// Every request the function sent about a user's own tables carried that user's id: a filter on reads, updates and
// deletes, a column on inserts. Returns the requests that did not. (A user's profile is filtered by its `id`; the
// profile's own insert is not checked, because ensureProfile also creates another user's row in some tests.)
export function unscopedRequests(world: World, userId: string): string[] {
  const offenders: string[] = [];
  for (const request of world.requests) {
    const table = request.url.pathname.startsWith("/rest/v1/") ? request.url.pathname.slice("/rest/v1/".length) : "";
    if (
      table === "users_profile" && request.method !== "POST" && request.url.searchParams.get("id") !== `eq.${userId}`
    ) {
      offenders.push(`${request.method} ${table}${request.url.search}`);
    }
    if (
      (table === "rpc/bump_scholar_usage" || table === "rpc/spend_scholar_credits" ||
        table === "rpc/use_scholar_free_message" || table === "rpc/claim_scholar_free_conversation" ||
        table === "rpc/release_reading_groups") &&
      (request.json as Row | null)?.p_user !== userId
    ) {
      offenders.push(`${request.method} ${table}`);
    }
    const scoped = [
      "journal_entries",
      "daily_affirmations",
      "deleted_devotionals",
      "scholar_conversations",
      "scholar_messages",
      "scholar_usage",
      "scholar_credits",
      "scholar_free_use",
      "scholar_voice_sessions",
      // Prompt 47: what is the person's own in reading groups (the export and the deletion read and delete only that).
      "reading_group_members",
      "reading_group_posts",
      "reading_group_hearts",
      // Prompt 50: the requests to join they sent.
      "reading_group_requests",
      // Prompt 50c: their posts that wait for a leader.
      "reading_group_waiting_posts",
      // Prompt 52: the verses they highlighted or saved.
      "bible_marks",
      // Prompt 59: their days with the Bible.
      "bible_days",
      // Prompt 55: their name for friends.
      "friend_profiles",
      // Prompt 56: what they asked friends to pray for.
      "prayer_requests",
      // Prompt 57: what they shared.
      "friend_shares",
    ];
    // Prompt 56: a prayer only as the person's own, or for a request of theirs.
    if (table === "prayer_responses") {
      const params = request.url.searchParams;
      const theirs = world.prayerRequests.filter((row) => row.user_id === userId).map((row) => String(row.id));
      const asked = (params.get("request_id") ?? "").match(/^in\.\((.+)\)$/)?.[1].replaceAll('"', "").split(",") ?? [];
      const own = params.get("user_id") === `eq.${userId}` ||
        (asked.length > 0 && asked.every((id) => theirs.includes(id)));
      if (!own) offenders.push(`${request.method} ${table}${request.url.search}`);
    }
    // Prompt 57: a heart only as the person's own, or on a share of theirs.
    if (table === "friend_share_hearts") {
      const params = request.url.searchParams;
      const theirs = world.friendShares.filter((row) => row.user_id === userId).map((row) => String(row.id));
      const asked = (params.get("share_id") ?? "").match(/^in\.\((.+)\)$/)?.[1].replaceAll('"', "").split(",") ?? [];
      const own = params.get("user_id") === `eq.${userId}` ||
        (asked.length > 0 && asked.every((id) => theirs.includes(id)));
      if (!own) offenders.push(`${request.method} ${table}${request.url.search}`);
    }
    // Prompt 55: a friendship, a request and a report only as the person's own, on either side of it.
    const sides = {
      friendships: ["user_low", "user_high"],
      friend_requests: ["from_id", "to_id"],
      friend_reports: ["reporter_id", "reported_user_id"],
    }[table];
    if (sides !== undefined && !sides.some((side) => request.url.searchParams.get(side) === `eq.${userId}`)) {
      offenders.push(`${request.method} ${table}${request.url.search}`);
    }
    // Prompt 48: an encouragement is read only as the person's own, sent or received.
    if (
      table === "group_encouragements" && request.url.searchParams.get("sender_id") !== `eq.${userId}` &&
      request.url.searchParams.get("recipient_id") !== `eq.${userId}`
    ) {
      offenders.push(`${request.method} ${table}${request.url.search}`);
    }
    if (!scoped.includes(table)) continue;
    if (request.method === "POST") {
      const rows = (Array.isArray(request.json) ? request.json : [request.json]) as Row[];
      if (!rows.every((row) => row.user_id === userId)) offenders.push(`${request.method} ${table}`);
    } else if (request.url.searchParams.get("user_id") !== `eq.${userId}`) {
      offenders.push(`${request.method} ${table}${request.url.search}`);
    }
  }
  return offenders;
}

// Every Storage request of step 31's kinds stayed inside this user's own folder: the listings, the signed links, the files read,
// the ZIPs written and every path removed in either bucket. Returns the requests that did not.
export function unscopedStorage(world: World, userId: string): string[] {
  const own = (path: string) => path.startsWith(`${userId}/`) && !path.includes("..");
  const offenders: string[] = [];
  for (const list of world.lists) {
    if (list.prefix !== userId && !own(list.prefix)) offenders.push(`list ${list.bucket}:${list.prefix}`);
  }
  for (const sign of world.signs) if (!own(sign.path)) offenders.push(`sign ${sign.bucket}:${sign.path}`);
  for (const path of world.downloads) if (!own(path)) offenders.push(`download journal_media:${path}`);
  for (const upload of world.exportUploads) if (!own(upload.path)) offenders.push(`upload exports:${upload.path}`);
  for (const batch of world.removals) {
    for (const path of batch) if (!own(path)) offenders.push(`remove journal_media:${path}`);
  }
  for (const batch of world.exportRemovals) {
    for (const path of batch) if (!own(path)) offenders.push(`remove exports:${path}`);
  }
  return offenders;
}

// A RevenueCat customer as GET /v1/subscribers/{id} answers it (the `subscriber` object), with a pro entitlement or none.
// `expires` null is a lifetime grant; `periodType` "trial" makes it a trial. The shape was confirmed against the real API on
// 2026-10-29 for an empty customer; the entitlement and subscription fields follow RevenueCat's v1 reference.
export function rcCustomer(
  pro: { expires: string | null; grace?: string | null; periodType?: string; product?: string } | null,
): Row {
  const product = pro?.product ?? "gracehush_pro_yearly";
  const purchased = "2026-10-29T11:00:00Z";
  return {
    entitlements: pro === null ? {} : {
      pro: {
        expires_date: pro.expires,
        grace_period_expires_date: pro.grace ?? null,
        product_identifier: product,
        purchase_date: purchased,
      },
    },
    first_seen: purchased,
    last_seen: purchased,
    management_url: null,
    non_subscriptions: {},
    original_app_user_id: "customer",
    original_application_version: null,
    original_purchase_date: null,
    other_purchases: {},
    subscriptions: pro === null ? {} : {
      [product]: {
        auto_resume_date: null,
        billing_issues_detected_at: null,
        expires_date: pro.expires,
        grace_period_expires_date: pro.grace ?? null,
        is_sandbox: true,
        original_purchase_date: purchased,
        period_type: pro.periodType ?? "normal",
        purchase_date: purchased,
        refunded_at: null,
        store: "test_store",
        unsubscribe_detected_at: null,
      },
    },
  };
}

// Turns Sign in with Apple's secrets on for one test, with a real ES256 key in the PEM form of Apple's .p8 file, and registers its
// public half with the world's token endpoint. Answers the base64 secret, for a test that must look for it in a log.
export async function appleOn(world: World): Promise<string> {
  const { publicKey, privateKey } = await generateKeyPair("ES256", { extractable: true });
  const encoded = btoa(await exportPKCS8(privateKey));
  Deno.env.set("APPLE_TEAM_ID", APPLE_TEST_TEAM_ID);
  Deno.env.set("APPLE_SIWA_KEY_ID", APPLE_TEST_KEY_ID);
  Deno.env.set("APPLE_SIWA_PRIVATE_KEY_B64", encoded);
  world.appleKey = publicKey;
  return encoded;
}

export const TEXT = "I have been so anxious about work this week and I can not seem to rest.";
export const ENTRY_ID = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";

export async function post(world: World, handle: (req: Request) => Promise<Response>, body: unknown, options: {
  token?: string | null;
  sub?: string;
  method?: string;
  headers?: Record<string, string>;
  raw?: string;
} = {}): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json", ...options.headers };
  const token = options.token === undefined ? await world.token({ sub: options.sub ?? "user_test" }) : options.token;
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  return await handle(
    new Request("https://project.supabase.test/functions/v1/process-entry", {
      method: options.method ?? "POST",
      headers,
      body: options.method === "GET" ? undefined : (options.raw ?? JSON.stringify(body)),
    }),
  );
}
