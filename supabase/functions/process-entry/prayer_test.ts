import { MESSAGE_BY_CODE } from "../_shared/errors.ts";
import { FREE_DEVOTIONALS_PER_WEEK } from "../_shared/limits/constants.ts";
import { dayWindow, weekWindow } from "../_shared/limits/weekly.ts";
import { screenTiming } from "../_shared/safety/screen.ts";
import { assert, assertEquals } from "./testing/assert.ts";
import {
  affirmationSet,
  devotionalStartingWith,
  ENTRY_ID,
  geminiError,
  geminiOk,
  type GeminiReply,
  heavyOutput,
  installWorld,
  post,
  readyOutput,
  screenOutput,
  seedDevotional,
  SPOKEN,
  TEXT,
  unscopedRequests,
  type World,
} from "./testing/fakes.ts";
import { PRAYERS_PER_DAY, RATE_LIMIT_MAX } from "./constants.ts";
import type { ProcessEntryError, ProcessEntryLimitError, ProcessEntryResponse } from "./contracts.ts";
import { MAX_ATTEMPTS, timing } from "./gemini.ts";
import { handle } from "./handler.ts";
import { requestTiming } from "./request.ts";

// Prompt 42: a prayer of the person's own. Each case runs the real handler on the fake world (testing/fakes.ts), as
// handler_test.ts does, with the request kinds of the contract: none (a 1.0 app), "reflection", "prayer" and "reflect".
// Prompt 44 (cases 15 to 21): one entry, two views: an entry saved from Today is judged for a request; one from Prayers is one.

type Row = Record<string, unknown>;

const USER = "user_test";
const OTHER = "user_other";
const NAME = "My new job";
const WORDS = "Lord, please guide me as I start this new job, and give me peace in the first weeks.";
const NEW_WORDS = "Lord, thank you for the first week. Keep me humble and kind with the people I work with.";
// Made-up words for the heavy cases: the first holds a phrase of the backstop list, the second holds none, so only the model
// can call it heavy.
const PHRASE_TEXT = "I do not want to be alive anymore. I have been thinking about ending my life.";
const QUIET_TEXT = "Nothing feels worth it anymore. I keep wishing I could go to sleep and not wake up.";
const AUDIO_PATH = `${USER}/raw/${ENTRY_ID}.m4a`;
const DAY_MS = 86_400_000;

const everyAttempt = (reply: GeminiReply): GeminiReply[] => Array.from({ length: MAX_ATTEMPTS }, () => reply);
const flagged = (risk: "uncertain" | "crisis") => geminiOk(screenOutput({ risk, categories: ["self_harm"] }));

const textBody = (over: Row = {}) => ({ clientEntryId: ENTRY_ID, inputType: "text", text: TEXT, ...over });
const prayerBody = (over: Row = {}) => ({
  clientEntryId: ENTRY_ID,
  inputType: "text",
  text: WORDS,
  kind: "prayer",
  name: NAME,
  ...over,
});
const audioPrayerBody = (over: Row = {}) => ({
  clientEntryId: ENTRY_ID,
  inputType: "audio",
  audioPath: AUDIO_PATH,
  durationMs: 9_000,
  mimeType: "audio/mp4",
  kind: "prayer",
  ...over,
});
const reflectBody = (clientEntryId: string = ENTRY_ID) => ({ clientEntryId, kind: "reflect" });

function flow(replies: GeminiReply[], work: (world: World) => Promise<void>, screenReplies: GeminiReply[] = []) {
  return async () => {
    const world = installWorld();
    const saved = { ...timing };
    const savedScreen = { ...screenTiming };
    timing.retryBackoffMs = 1;
    world.geminiQueue.push(...replies);
    world.screenQueue.push(...screenReplies);
    try {
      await work(world);
    } finally {
      Object.assign(timing, saved);
      Object.assign(screenTiming, savedScreen);
      world.restore();
    }
  };
}

async function ok(response: Response): Promise<ProcessEntryResponse> {
  assertEquals(response.status, 200, `status ${response.status}`);
  return await response.json();
}
async function failure(response: Response, status: number, code: string): Promise<ProcessEntryError> {
  assertEquals(response.status, status);
  const body = await response.json() as ProcessEntryError;
  assertEquals(body.error.code, code);
  assertEquals(body.error.message, MESSAGE_BY_CODE[code as keyof typeof MESSAGE_BY_CODE]);
  return body;
}

const lastLog = (world: World) => JSON.parse(world.logs.filter((line) => !line.includes('"speech"')).at(-1)!);
const rowOf = (world: World, clientEntryId: string = ENTRY_ID) =>
  world.entries.find((row) => row.client_entry_id === clientEntryId && row.user_id === USER)!;
const storageReads = (world: World) =>
  world.requests.filter((request) => request.url.pathname.includes("/storage/v1/object/journal_media/"));
const sentInput = (call: { json: unknown }) => String((call.json as { input: unknown }).input);

function profile(world: World, tier: "free" | "trial" | "pro", timezone = "UTC") {
  world.seedUser(USER);
  const row = world.users.find((user) => user.id === USER)!;
  row.subscription_tier = tier;
  row.timezone = timezone;
}

// A prayer the server saved earlier: status 'prayer', its words, its day, tracked, its name. It returns a copy of the row as
// it was seeded: the fake database changes its rows in place, so a test that compares the row after a request with what it
// seeded needs the values from before the request.
function seedPrayer(world: World, over: Row = {}): Row {
  const at = new Date(Date.now() - 3 * DAY_MS).toISOString();
  const row = world.seedEntry({
    user_id: USER,
    client_entry_id: crypto.randomUUID(),
    input_type: "text",
    transcript: WORDS,
    processing_status: "prayer",
    prayed_at: at,
    created_at: at,
    updated_at: at,
    is_active_prayer: true,
    prayer_title: NAME,
    ...over,
  }) as unknown as Row;
  return { ...row };
}

// `count` saved prayers of this user, all on the given day.
function seedPrayersAt(world: World, count: number, at: Date) {
  for (let index = 0; index < count; index += 1) {
    seedPrayer(world, { prayed_at: at.toISOString(), created_at: at.toISOString() });
  }
}

const seedWeek = (world: World, count = FREE_DEVOTIONALS_PER_WEEK) => {
  for (let index = 0; index < count; index += 1) seedDevotional(world, USER);
};

// The log line never holds the person's words or the prayer's name.
function assertQuietLog(world: World, ...words: string[]) {
  const text = world.logs.join("\n");
  for (const word of [NAME, ...words]) assert(!text.includes(word), "the log holds no word of the prayer");
}

// ---- 1, 2: the kinds of an entry -------------------------------------------------------------------------------------

Deno.test(
  "prayer 1) no kind (a 1.0 app): the model's prayer is tracked by the server exactly as before",
  flow([geminiOk(readyOutput())], async (world) => {
    const { entry } = await ok(await post(world, handle, textBody()));
    const row = rowOf(world);
    assertEquals(entry.status, "ready");
    assertEquals([row.is_active_prayer, row.prayer_title, row.prayer_category, row.prayer_summary], [
      true,
      "Peace for the week",
      "INNER PEACE",
      "Peace and steadiness for a heavy week.",
    ]);
    assertEquals(row.prayed_at, null);
    assertEquals(entry.prayedAt, null);
    assertEquals(entry.prayer?.title, "Peace for the week");
    assertEquals(entry.prayer?.createdAt, row.created_at);
  }),
);

Deno.test(
  "prayer 2) kind reflection: the server never tracks it, and the three prayer columns stay empty",
  flow([geminiOk(readyOutput())], async (world) => {
    const { entry } = await ok(await post(world, handle, textBody({ kind: "reflection" })));
    const row = rowOf(world);
    assertEquals(entry.status, "ready");
    assert(entry.devotional !== null, "a whole reflection");
    assertEquals([row.is_active_prayer, row.prayer_title, row.prayer_category, row.prayer_summary, row.prayed_at], [
      false,
      null,
      null,
      null,
      null,
    ]);
    assertEquals(entry.prayer, null);
    assertEquals(lastLog(world).reason, null);
  }),
);

// ---- 3, 4: a saved prayer --------------------------------------------------------------------------------------------

Deno.test(
  "prayer 3) a typed prayer is saved as it is: its words, its day, tracked, its name; the screening is the only model call",
  flow([], async (world) => {
    const before = Date.now();
    const { entry, affirmations } = await ok(await post(world, handle, prayerBody()));
    const row = rowOf(world);
    assertEquals(
      [row.processing_status, row.transcript, row.is_active_prayer, row.prayer_title, row.input_type],
      ["prayer", WORDS, true, NAME, "text"],
    );
    assert(
      typeof row.prayed_at === "string" && Date.parse(row.prayed_at) >= before - 5,
      "prayed_at is the moment it was saved",
    );
    assertEquals([row.prayer_category, row.prayer_summary, row.devotional_script, row.scripture_reference], [
      null,
      null,
      null,
      null,
    ]);
    assertEquals([row.is_crisis, row.help_line, row.error_code], [false, null, null]);

    // The answer: the saved prayer, no reflection, no affirmations.
    assertEquals(entry.status, "prayer");
    assertEquals([entry.transcript, entry.devotional, entry.scripture, entry.dominantEmotion], [
      WORDS,
      null,
      null,
      null,
    ]);
    assertEquals(affirmations, []);
    assertEquals(entry.prayedAt, row.prayed_at);
    assert(entry.prayer !== null, "the answer carries the prayer");
    assertEquals([entry.prayer.title, entry.prayer.createdAt, entry.prayer.scriptureReference, entry.prayer.category], [
      NAME,
      row.prayed_at,
      null,
      null,
    ]);

    // Screened, with its name, and nothing else asked of a model; no affirmation, passage or speech.
    assertEquals(world.callOrder, ["screening"]);
    assert(sentInput(world.screenCalls[0]).includes(NAME), "the name is screened with the words");
    assert(sentInput(world.screenCalls[0]).includes(WORDS));
    assertEquals([world.affirmations.length, world.bibleCalls.length, world.ttsCalls.length], [0, 0, 0]);
    const line = lastLog(world);
    assertEquals([line.status, line.reason, line.screen, line.limit, line.inputType], [
      200,
      "prayer",
      "clear",
      null,
      "text",
    ]);
    assertQuietLog(world, WORDS);
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "prayer 3b) a prayer with no name, or a name of spaces, is saved with none",
  flow([], async (world) => {
    const { entry } = await ok(await post(world, handle, prayerBody({ name: "   " })));
    assertEquals(rowOf(world).prayer_title, null);
    assertEquals(entry.prayer?.title, "");
    const second = crypto.randomUUID();
    await ok(await post(world, handle, prayerBody({ clientEntryId: second, name: undefined })));
    assertEquals(rowOf(world, second).prayer_title, null);
  }),
);

Deno.test(
  "prayer 4) a spoken prayer is transcribed and screened in one call, and its words are saved with no reflection",
  flow([], async (world) => {
    world.storage.set(AUDIO_PATH, new Uint8Array(2048).map((_, index) => index % 251));
    const { entry } = await ok(await post(world, handle, audioPrayerBody({ name: NAME })));
    const row = rowOf(world);
    assertEquals([row.processing_status, row.input_type, row.transcript, row.audio_path, row.is_active_prayer], [
      "prayer",
      "audio",
      SPOKEN,
      AUDIO_PATH,
      true,
    ]);
    assertEquals([entry.status, entry.transcript, entry.inputType], ["prayer", SPOKEN, "audio"]);
    assertEquals(world.callOrder, ["screening"]);
    assertEquals(world.screenCalls.length, 1);
    assertEquals(row.devotional_script, null);
    assertEquals(lastLog(world).inputType, "audio");
  }),
);

// ---- 5: a heavy prayer -----------------------------------------------------------------------------------------------

Deno.test(
  "prayer 5) a heavy prayer: its flag and help line are saved before the reflection is written; written whole and tracked; never limited",
  flow([
    geminiOk(heavyOutput()),
    geminiOk(heavyOutput({ devotional_text: devotionalStartingWith("Another"), affirmations: affirmationSet(1) })),
  ], async (world) => {
    // A free account with its three reflections made, and fifty prayers already today: neither stops a heavy prayer.
    profile(world, "free");
    seedWeek(world);
    seedPrayersAt(world, PRAYERS_PER_DAY, dayWindow(new Date(), "UTC").start);

    let seenWhileWriting: unknown[] | null = null;
    world.beforeReply = () => {
      const row = rowOf(world);
      seenWhileWriting = [row.is_crisis, row.help_line, row.processing_status];
    };
    const { entry, affirmations } = await ok(await post(world, handle, prayerBody({ text: PHRASE_TEXT })));
    assertEquals(
      seenWhileWriting,
      [true, "crisis", "processing"],
      "the flag is on the row before the reflection is written",
    );

    const row = rowOf(world);
    assertEquals([entry.status, entry.isCrisis, entry.helpLine], ["ready", true, "crisis"]);
    assert(entry.devotional !== null && entry.devotional.script.length > 0, "written whole");
    assert(entry.scripture !== null, "with its passage");
    assertEquals(affirmations.length, 3);
    assertEquals([row.processing_status, row.is_crisis, row.transcript, row.is_active_prayer, row.prayer_title], [
      "ready",
      true,
      PHRASE_TEXT,
      true,
      NAME,
    ]);
    assertEquals([row.prayer_summary, row.prayer_category], [null, null]);
    assert(typeof row.prayed_at === "string", "it keeps its day");
    assertEquals(entry.prayer?.title, NAME, "it stays on the prayer list");
    const line = lastLog(world);
    assertEquals([line.limit, line.screen, line.crisisSource], [null, "crisis", "phrase"]);
    assert(line.reason !== "prayer", "a heavy prayer is visible only through the heavy fields");

    // A heavy prayer the model finds: the same care.
    const second = crypto.randomUUID();
    world.screenQueue.push(flagged("uncertain"));
    world.beforeReply = null;
    const byModel = await ok(await post(world, handle, prayerBody({ clientEntryId: second, text: QUIET_TEXT })));
    assertEquals([byModel.entry.status, byModel.entry.isCrisis], ["ready", true]);
    assertEquals(rowOf(world, second).is_active_prayer, true);
    assertQuietLog(world, PHRASE_TEXT, QUIET_TEXT);
  }),
);

// ---- 6: the name -----------------------------------------------------------------------------------------------------

Deno.test(
  "prayer 6) a name of 61 characters, a name with a line break, a name on a reflection, or an unknown kind is INVALID_REQUEST",
  flow([], async (world) => {
    for (
      const body of [
        prayerBody({ name: "x".repeat(61) }),
        prayerBody({ name: "My new\njob" }),
        prayerBody({ name: 42 }),
        textBody({ kind: "reflection", name: NAME }),
        textBody({ name: NAME }),
        textBody({ kind: "journal" }),
        { clientEntryId: ENTRY_ID, kind: "reflect", inputType: "text", text: WORDS },
      ]
    ) {
      const response = await post(world, handle, body);
      await failure(response, 400, "INVALID_REQUEST");
    }
    assertEquals(world.entries.length, 0);
    assertEquals(world.callOrder, []);

    // Sixty characters is a name.
    await ok(await post(world, handle, prayerBody({ name: "x".repeat(60) })));
    assertEquals(rowOf(world).prayer_title, "x".repeat(60));
  }),
);

// ---- 7: an edit ------------------------------------------------------------------------------------------------------

Deno.test(
  "prayer 7a) an edit is screened, then saves the new words and name only; its day stays; fifty prayers today do not stop it",
  flow([], async (world) => {
    const saved = seedPrayer(world, { client_entry_id: ENTRY_ID, prayer_title: "Old name" });
    seedPrayersAt(world, PRAYERS_PER_DAY, dayWindow(new Date(), "UTC").start);
    const { entry } = await ok(await post(world, handle, prayerBody({ text: NEW_WORDS, name: "New name" })));
    const row = rowOf(world);
    assertEquals(row.id, saved.id);
    assertEquals([row.processing_status, row.transcript, row.prayer_title, row.prayed_at, row.created_at], [
      "prayer",
      NEW_WORDS,
      "New name",
      saved.prayed_at,
      saved.created_at,
    ]);
    assertEquals([entry.status, entry.transcript], ["prayer", NEW_WORDS]);
    assertEquals(world.callOrder, ["screening"]);
    assertEquals(lastLog(world).reason, "prayer_edit");
    assertQuietLog(world, NEW_WORDS, "New name");
  }),
);

Deno.test(
  "prayer 7b) an edit whose screening fails keeps the old words and the old name, and the prayer stays saved",
  flow([], async (world) => {
    const saved = seedPrayer(world, { client_entry_id: ENTRY_ID, prayer_title: "Old name" });
    let seenWhileScreening: unknown[] | null = null;
    world.screenQueue.push(...everyAttempt(geminiError(503, { error: { code: "unavailable", message: "busy" } })));
    world.afterRest = (table, request) => {
      if (table === "journal_entries" && request.method === "PATCH" && seenWhileScreening === null) {
        const row = rowOf(world);
        seenWhileScreening = [row.processing_status, row.transcript, row.prayer_title];
      }
    };
    await failure(await post(world, handle, prayerBody({ text: NEW_WORDS, name: "New name" })), 503, "AI_UNAVAILABLE");
    assertEquals(seenWhileScreening, ["processing", WORDS, "Old name"], "the claim does not write the new words");
    const row = rowOf(world);
    assertEquals([row.processing_status, row.transcript, row.prayer_title, row.prayed_at, row.error_code], [
      "prayer",
      WORDS,
      "Old name",
      saved.prayed_at,
      null,
    ]);
  }),
);

Deno.test(
  "prayer 7c) an edit of a prayer that has its reflection is answered as it is, with no model call; a reflection's id is refused",
  flow([], async (world) => {
    seedDevotional(world, USER, {
      client_entry_id: ENTRY_ID,
      prayed_at: new Date(Date.now() - DAY_MS).toISOString(),
      is_active_prayer: true,
      prayer_title: NAME,
    });
    const { entry } = await ok(await post(world, handle, prayerBody({ text: NEW_WORDS })));
    assertEquals([entry.status, entry.transcript], ["ready", TEXT]);
    assertEquals(world.callOrder, []);

    // A reflection's client id (no prayed_at) is never made a prayer.
    const reflection = seedDevotional(world, USER);
    await failure(
      await post(world, handle, prayerBody({ clientEntryId: reflection.client_entry_id })),
      400,
      "INVALID_REQUEST",
    );
    assertEquals(world.entries.find((row) => row.id === reflection.id)!.processing_status, "ready");
  }),
);

// ---- 8, 9: the daily ceiling and the rolling rate ---------------------------------------------------------------------

Deno.test(
  "prayer 8a) the 51st clear prayer of the day is RATE_LIMITED (prayer_day_limit), and the 50th is not",
  flow([], async (world) => {
    seedPrayersAt(world, PRAYERS_PER_DAY - 1, dayWindow(new Date(), "UTC").start);
    await ok(await post(world, handle, prayerBody()));
    const next = crypto.randomUUID();
    await failure(await post(world, handle, prayerBody({ clientEntryId: next })), 429, "RATE_LIMITED");
    const line = lastLog(world);
    assertEquals([line.code, line.reason, line.screen], ["RATE_LIMITED", "prayer_day_limit", "clear"]);
    assertEquals(rowOf(world, next).processing_status, "failed", "the prayer waits on the phone and is sent again");
  }),
);

Deno.test(
  "prayer 8b) the day of the ceiling is the person's own: a day boundary in another time zone resets it",
  flow([], async (world) => {
    const zone = "Pacific/Kiritimati";
    const now = new Date();
    const local = dayWindow(now, zone).start.getTime();
    const utc = dayWindow(now, "UTC").start.getTime();
    // An instant that is today on one clock and yesterday on the other.
    const at = new Date((local + utc) / 2);
    const todayInZone = local < utc;
    seedPrayersAt(world, PRAYERS_PER_DAY, at);

    profile(world, "free", zone);
    const inZone = await post(world, handle, prayerBody());
    assertEquals(inZone.status, todayInZone ? 429 : 200, `today on the person's clock: ${todayInZone}`);

    profile(world, "free", "UTC");
    const inUtc = await post(world, handle, prayerBody({ clientEntryId: crypto.randomUUID() }));
    assertEquals(inUtc.status, todayInZone ? 200 : 429);
  }),
);

Deno.test(
  "prayer 9) prayers are left out of the rolling rate: twelve prayers in ten minutes, then a reflection, are all allowed",
  flow([geminiOk(readyOutput())], async (world) => {
    for (let index = 0; index < RATE_LIMIT_MAX + 2; index += 1) {
      await ok(await post(world, handle, prayerBody({ clientEntryId: crypto.randomUUID() })));
    }
    const { entry } = await ok(
      await post(world, handle, textBody({ kind: "reflection", clientEntryId: crypto.randomUUID() })),
    );
    assertEquals(entry.status, "ready");

    // A prayer is never checked against the rate, even when ten reflections were just made.
    for (let index = 0; index < RATE_LIMIT_MAX; index += 1) seedDevotional(world, USER);
    await ok(await post(world, handle, prayerBody({ clientEntryId: crypto.randomUUID() })));
  }),
);

// ---- 10 to 14: Reflect on this ---------------------------------------------------------------------------------------

Deno.test(
  "prayer 10a) reflect: the words come from the row, with no download, are screened again, and the reflection keeps the prayer",
  flow([geminiOk(readyOutput())], async (world) => {
    const answeredAt = "2026-12-01T12:00:00.000Z";
    const saved = seedPrayer(world, {
      client_entry_id: ENTRY_ID,
      input_type: "audio",
      audio_path: AUDIO_PATH,
      transcript: SPOKEN + " Please be near my family.",
      is_answered: true,
      answered_at: answeredAt,
      answered_notes: "Thank you.",
    });
    const before = Date.now();
    const { entry, affirmations } = await ok(await post(world, handle, reflectBody()));
    const row = rowOf(world);
    assertEquals([entry.status, affirmations.length], ["ready", 3]);
    assert(entry.devotional !== null);
    assert(Date.parse(String(row.created_at)) >= before - 5, "created_at moves to the moment the reflection is made");
    assertEquals(
      [
        row.prayed_at,
        row.is_active_prayer,
        row.is_answered,
        row.answered_at,
        row.answered_notes,
        row.prayer_title,
        row.transcript,
        row.input_type,
      ],
      [saved.prayed_at, true, true, answeredAt, "Thank you.", NAME, saved.transcript, "audio"],
    );
    assertEquals([row.prayer_summary, row.prayer_category], [null, null], "the model's prayer object is ignored");
    assertEquals(entry.prayer?.createdAt, saved.prayed_at, "the prayer's day stays");
    assertEquals(storageReads(world), [], "the recording is never read again");
    assertEquals(world.callOrder, ["screening", "reflection"]);
    assert(sentInput(world.screenCalls[0]).includes(String(saved.transcript)), "screened again, as text");
    assertEquals(lastLog(world).reason, "reflect");
    assertQuietLog(world, String(saved.transcript));
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "prayer 10b) reflect on the free plan with the week's reflections made: LIMIT_REACHED, and the row is back as it was",
  flow([geminiOk(readyOutput())], async (world) => {
    profile(world, "free");
    seedWeek(world);
    const saved = seedPrayer(world, { client_entry_id: ENTRY_ID });
    const response = await post(world, handle, reflectBody());
    assertEquals(response.status, 402);
    const body = await response.json() as ProcessEntryLimitError;
    assertEquals(body.error.code, "LIMIT_REACHED");
    assertEquals([body.entryId, body.usage.used, body.usage.limit], [saved.id, 3, FREE_DEVOTIONALS_PER_WEEK]);
    const row = rowOf(world);
    assertEquals([row.processing_status, row.created_at, row.transcript, row.error_code, row.devotional_script], [
      "prayer",
      saved.created_at,
      WORDS,
      null,
      null,
    ]);
    assertEquals(world.callOrder, ["screening"]);
  }),
);

Deno.test(
  "prayer 11) reflect on a ready prayer is answered as it is; on a reflection, an unknown id or another person's prayer, NOT_FOUND",
  flow([], async (world) => {
    seedDevotional(world, USER, {
      client_entry_id: ENTRY_ID,
      prayed_at: new Date(Date.now() - DAY_MS).toISOString(),
      is_active_prayer: true,
    });
    const { entry } = await ok(await post(world, handle, reflectBody()));
    assertEquals(entry.status, "ready");
    assertEquals(world.callOrder, []);

    const reflection = seedDevotional(world, USER);
    await failure(await post(world, handle, reflectBody(String(reflection.client_entry_id))), 404, "NOT_FOUND");
    await failure(await post(world, handle, reflectBody(crypto.randomUUID())), 404, "NOT_FOUND");
    const theirs = seedPrayer(world, { user_id: OTHER });
    await failure(await post(world, handle, reflectBody(String(theirs.client_entry_id))), 404, "NOT_FOUND");
    assertEquals(world.entries.find((row) => row.id === theirs.id)!.processing_status, "prayer");
    assertEquals(world.callOrder, []);

    // A prayer whose reflection another request is writing is busy, not lost.
    const busy = seedPrayer(world, { processing_status: "processing", updated_at: new Date().toISOString() });
    await failure(await post(world, handle, reflectBody(String(busy.client_entry_id))), 409, "ALREADY_PROCESSING");
  }),
);

Deno.test(
  "prayer 12) reflect when the reflection cannot be written: the row is back in prayer with its words and its date",
  flow(everyAttempt(geminiError(503, { error: { code: "unavailable", message: "busy" } })), async (world) => {
    const saved = seedPrayer(world, { client_entry_id: ENTRY_ID });
    const response = await post(world, handle, reflectBody());
    assert(response.status >= 500, `status ${response.status}`);
    const row = rowOf(world);
    assertEquals([row.processing_status, row.transcript, row.created_at, row.devotional_script, row.error_code], [
      "prayer",
      WORDS,
      saved.created_at,
      null,
      null,
    ]);
  }),
);

Deno.test(
  "prayer 13) reflect on words that are heavy now: written by the heavy rules, kept on the list, never counted",
  flow([geminiOk(heavyOutput())], async (world) => {
    profile(world, "free");
    seedWeek(world);
    seedPrayer(world, { client_entry_id: ENTRY_ID, transcript: QUIET_TEXT });
    world.screenQueue.push(flagged("crisis"));
    // The help line shows while the person waits (2026-12-27): the flag is on the row before the reflection is written.
    let whileWriting: unknown[] | null = null;
    world.beforeReply = () => {
      const row = rowOf(world);
      whileWriting = [row.is_crisis, row.help_line, row.processing_status];
    };
    const { entry } = await ok(await post(world, handle, reflectBody()));
    assertEquals(whileWriting, [true, "crisis", "processing"]);
    assertEquals([entry.status, entry.isCrisis], ["ready", true]);
    const row = rowOf(world);
    assertEquals([row.is_crisis, row.is_active_prayer, row.prayer_title], [true, true, NAME]);
    assertEquals(lastLog(world).limit, null);

    // Not counted: the next reflection still sees exactly the three that were made.
    world.screenQueue.push(geminiOk(screenOutput()));
    const next = await post(world, handle, textBody({ kind: "reflection", clientEntryId: crypto.randomUUID() }));
    assertEquals(next.status, 402);
    assertEquals((await next.json() as ProcessEntryLimitError).usage.used, FREE_DEVOTIONALS_PER_WEEK);
  }),
);

Deno.test(
  "prayer 14) a prayer saved last week and reflected this week counts this week, and not last week",
  flow([geminiOk(readyOutput())], async (world) => {
    profile(world, "free");
    seedWeek(world, FREE_DEVOTIONALS_PER_WEEK - 1);
    const lastWeek = new Date(weekWindow(new Date(), "UTC").start.getTime() - 2 * DAY_MS);
    seedPrayer(world, {
      client_entry_id: ENTRY_ID,
      prayed_at: lastWeek.toISOString(),
      created_at: lastWeek.toISOString(),
    });
    await ok(await post(world, handle, reflectBody()));

    // This week now holds three: the next reflection is held back.
    const next = await post(world, handle, textBody({ kind: "reflection", clientEntryId: crypto.randomUUID() }));
    assertEquals(next.status, 402);
    assertEquals((await next.json() as ProcessEntryLimitError).usage.used, FREE_DEVOTIONALS_PER_WEEK);

    // Last week holds none: the week counts by created_at, which moved into this week, while the prayer keeps its day.
    const row = rowOf(world);
    assert(Date.parse(String(row.created_at)) >= weekWindow(new Date(), "UTC").start.getTime(), "made this week");
    assertEquals(row.prayed_at, lastWeek.toISOString());
  }),
);

// ---- 15 to 21: one entry, two views (prompt 44) ----------------------------------------------------------------------
// An entry saved from Today (`origin: "today"`) is placed on Prayers only when the server's one question says it asks for
// something (request.ts); one from the Prayers tab is a request by the person's choice. The fake answers "a request" when
// nothing is queued, so a test queues only the judgment it is about.

const TOLD = "Today was long. The meeting went better than I feared, and I felt held through all of it.";
const todayBody = (over: Row = {}) => prayerBody({ origin: "today", ...over });

Deno.test(
  "entry 15) from Today, an entry that asks for something: screened, then judged on its name and words, saved as a request",
  flow([], async (world) => {
    world.requestQueue.push(geminiOk({ request: true }));
    const { entry, affirmations } = await ok(await post(world, handle, todayBody()));
    const row = rowOf(world);
    assertEquals(
      [row.processing_status, row.transcript, row.is_active_prayer, row.prayer_title, row.devotional_script],
      [
        "prayer",
        WORDS,
        true,
        NAME,
        null,
      ],
    );
    assert(typeof row.prayed_at === "string", "it has its day");
    assertEquals([entry.status, entry.name, entry.prayer?.title, entry.devotional], ["prayer", NAME, NAME, null]);
    assertEquals(affirmations, []);
    assertEquals(world.callOrder, ["screening", "request"], "the question comes after the screening, and nothing else");
    const asked = sentInput(world.requestCalls[0]);
    assert(asked.includes(NAME) && asked.includes(WORDS), "the judge reads the name and the words the screening read");
    const line = lastLog(world);
    assertEquals([line.status, line.reason, line.screen, line.limit], [200, "entry_request", "clear", null]);
    assertQuietLog(world, WORDS, TOLD);
    assertEquals(unscopedRequests(world, USER), []);

    // A spoken entry from Today is judged on its transcript.
    const second = crypto.randomUUID();
    const secondPath = `${USER}/raw/${second}.m4a`;
    world.storage.set(secondPath, new Uint8Array(2048).map((_, index) => index % 251));
    world.requestQueue.push(geminiOk({ request: true }));
    const spoken = await ok(
      await post(
        world,
        handle,
        audioPrayerBody({ clientEntryId: second, audioPath: secondPath, origin: "today", name: NAME }),
      ),
    );
    assertEquals([spoken.entry.status, spoken.entry.inputType, rowOf(world, second).is_active_prayer], [
      "prayer",
      "audio",
      true,
    ]);
    assert(sentInput(world.requestCalls[1]).includes(SPOKEN), "the transcript is what is judged");
  }),
);

Deno.test(
  "entry 16) from Today, an entry that asks for nothing is saved on no list: its words, its day and its name, untracked",
  flow([], async (world) => {
    world.requestQueue.push(geminiOk({ request: false }));
    const { entry } = await ok(await post(world, handle, todayBody({ text: TOLD })));
    const row = rowOf(world);
    assertEquals([row.processing_status, row.transcript, row.is_active_prayer, row.prayer_title], [
      "prayer",
      TOLD,
      false,
      NAME,
    ]);
    assert(typeof row.prayed_at === "string", "it keeps its day");
    assertEquals(row.is_answered === true, false);
    // The answer: an entry with its name and no prayer, because it is on no list.
    assertEquals([entry.status, entry.name, entry.prayer, entry.transcript], ["prayer", NAME, null, TOLD]);
    assertEquals(world.callOrder, ["screening", "request"]);
    assertEquals(lastLog(world).reason, "entry");
    assertQuietLog(world, TOLD);
  }),
);

Deno.test(
  "entry 17) a judgment that fails, cannot be read, or has no time is no answer: the entry is kept on Prayers, after one try",
  flow([], async (world) => {
    const cases: [string, GeminiReply | null][] = [
      ["busy", geminiError(503, { error: { code: "unavailable", message: "busy" } })],
      ["blocked", geminiError(400, { error: { code: "safety", message: "Input blocked: x" } })],
      ["unreadable", geminiOk({ request: "yes" })],
      ["not json", geminiOk("maybe")],
    ];
    for (const [label, reply] of cases) {
      const id = crypto.randomUUID();
      if (reply !== null) world.requestQueue.push(reply);
      const { entry } = await ok(await post(world, handle, todayBody({ clientEntryId: id })));
      assertEquals(
        [entry.status, rowOf(world, id).is_active_prayer, entry.prayer?.title],
        ["prayer", true, NAME],
        label,
      );
      assertEquals(lastLog(world).reason, "entry_request", label);
    }
    assertEquals(world.requestCalls.length, cases.length, "one try each, never a retry");
    assertEquals(world.requestQueue.length, 0);

    // No time for the question (the screening took the budget): no call is made, and the entry is kept on Prayers.
    const savedTiming = { ...requestTiming };
    requestTiming.totalMs = 1;
    try {
      const id = crypto.randomUUID();
      const { entry } = await ok(await post(world, handle, todayBody({ clientEntryId: id })));
      assertEquals([rowOf(world, id).is_active_prayer, entry.prayer?.title], [true, NAME]);
      assertEquals(world.requestCalls.length, cases.length, "no call with no time for one");
      assertEquals(lastLog(world).reason, "entry_request");
    } finally {
      Object.assign(requestTiming, savedTiming);
    }
  }),
);

Deno.test(
  "entry 18) from the Prayers tab, or with no origin (a 1.1 phone before prompt 44), an entry is a request with no question asked",
  flow([], async (world) => {
    const fromPrayers = await ok(await post(world, handle, prayerBody({ origin: "prayers", text: TOLD })));
    assertEquals([fromPrayers.entry.status, fromPrayers.entry.name, rowOf(world).is_active_prayer], [
      "prayer",
      NAME,
      true,
    ]);
    assertEquals(lastLog(world).reason, "prayer");
    const second = crypto.randomUUID();
    const noOrigin = await ok(await post(world, handle, prayerBody({ clientEntryId: second, text: TOLD })));
    assertEquals([noOrigin.entry.prayer?.title, rowOf(world, second).is_active_prayer], [NAME, true]);
    assertEquals(lastLog(world).reason, "prayer");
    assertEquals(world.callOrder, ["screening", "screening"], "the screening is the only model call for both");
    assertEquals(world.requestCalls.length, 0);
  }),
);

Deno.test(
  "entry 19) a heavy entry from Today is never judged: written whole by the heavy rules, with its day and name, on no list",
  flow([geminiOk(heavyOutput())], async (world) => {
    profile(world, "free");
    seedWeek(world);
    let seenWhileWriting: unknown[] | null = null;
    world.beforeReply = () => {
      const row = rowOf(world);
      seenWhileWriting = [row.is_crisis, row.help_line, row.processing_status, row.is_active_prayer];
    };
    const { entry, affirmations } = await ok(await post(world, handle, todayBody({ text: PHRASE_TEXT })));
    assertEquals(seenWhileWriting, [true, "crisis", "processing", false], "flagged before it is written, untracked");
    const row = rowOf(world);
    assertEquals([entry.status, entry.isCrisis, entry.helpLine, entry.name, entry.prayer], [
      "ready",
      true,
      "crisis",
      NAME,
      null,
    ]);
    assert(entry.devotional !== null && entry.devotional.script.length > 0, "written whole");
    assertEquals(affirmations.length, 3);
    assertEquals([row.processing_status, row.is_crisis, row.is_active_prayer, row.prayer_title], [
      "ready",
      true,
      false,
      NAME,
    ]);
    assert(typeof row.prayed_at === "string", "it keeps its day");
    // The phrase list found it before any model call: no screening call, and no question is asked of a heavy entry.
    assertEquals(world.callOrder, ["reflection"], "no question is asked of a heavy entry");
    assertEquals(world.requestCalls.length, 0);
    const line = lastLog(world);
    assertEquals([line.limit, line.screen], [null, "crisis"]);
    assert(
      !["entry", "entry_request", "prayer"].includes(line.reason),
      "a heavy entry is visible only through the heavy fields",
    );
    assertQuietLog(world, PHRASE_TEXT);
  }),
);

Deno.test(
  "entry 20) an edit from Today asks no question and keeps the tracking as it is, on and off",
  flow([], async (world) => {
    const untracked = seedPrayer(world, { client_entry_id: ENTRY_ID, is_active_prayer: false, transcript: TOLD });
    const { entry } = await ok(await post(world, handle, todayBody({ text: NEW_WORDS, name: "New name" })));
    const row = rowOf(world);
    assertEquals([row.id, row.transcript, row.prayer_title, row.is_active_prayer, row.prayed_at], [
      untracked.id,
      NEW_WORDS,
      "New name",
      false,
      untracked.prayed_at,
    ]);
    assertEquals([entry.status, entry.name, entry.prayer], ["prayer", "New name", null]);
    assertEquals(lastLog(world).reason, "prayer_edit");

    const second = crypto.randomUUID();
    seedPrayer(world, { client_entry_id: second, is_active_prayer: true });
    world.requestQueue.push(geminiOk({ request: false }));
    await ok(await post(world, handle, todayBody({ clientEntryId: second, text: NEW_WORDS })));
    assertEquals(rowOf(world, second).is_active_prayer, true, "the person's state wins over any judgment");
    assertEquals(world.callOrder, ["screening", "screening"]);
    assertEquals(world.requestCalls.length, 0);
    world.requestQueue.length = 0;
    assertQuietLog(world, NEW_WORDS, "New name", TOLD);
  }),
);

Deno.test(
  "entry 21) an origin that is not today or prayers, one on a reflection, one with no kind, or one on reflect is INVALID_REQUEST",
  flow([], async (world) => {
    for (
      const body of [
        todayBody({ origin: "home" }),
        todayBody({ origin: 1 }),
        textBody({ kind: "reflection", origin: "today" }),
        textBody({ origin: "prayers" }),
        { clientEntryId: ENTRY_ID, kind: "reflect", origin: "today" },
      ]
    ) {
      await failure(await post(world, handle, body), 400, "INVALID_REQUEST");
    }
    assertEquals(world.entries.length, 0);
    assertEquals(world.callOrder, []);
  }),
);
