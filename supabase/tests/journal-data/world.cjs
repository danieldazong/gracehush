// Fakes for the step 25 checks. The app's real Supabase client (supabase-js) runs against a fake server that answers what Supabase
// answers: PostgREST for journal_entries and daily_affirmations (filters, order, limit, the explicit column list, the count
// header, row level security by token, and the one column grant of the app), and the two Edge Functions with scripted answers.
// Under it are the fakes of step 24 (SQLite over node:sqlite, AES, the keychain, NetInfo, AppState, the recordings folder), the
// virtual clock, and a tiny React with the pieces zustand and the app's hooks use. The app's real api, data, db, services,
// stores and hooks run on top.
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

// The app reads these by their full names when its env module loads, so they come first.
process.env.EXPO_PUBLIC_SUPABASE_URL = "https://abcdefghij.supabase.co";
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_testkey";
const PUBLISHABLE_KEY = "sb_publishable_testkey";

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
process.env.GRACEHUSH_REPO = REPO;
const { makeEnv } = require("../profile-sync/loader.cjs");
const offline = require("../offline/world.cjs");
const recording = require("../recording/world.cjs");

const { installClock, uninstallClock, clock } = offline;
const realSetImmediate = setImmediate;

// The loader transpiles every module again for every world, and a run makes about a hundred worlds. The source does not change
// during a run, so the output is remembered (by file and by text, so an edited file is never served from here).
{
  const ts = require(path.join(REPO, "node_modules", "typescript"));
  const transpileModule = ts.transpileModule;
  const remembered = new Map();
  ts.transpileModule = (source, options) => {
    const key = `${options?.fileName ?? ""}\u0000${source}`;
    let result = remembered.get(key);
    if (result === undefined) {
      result = transpileModule(source, options);
      remembered.set(key, result);
    }
    return result;
  };
}

// ------------------------------------------------------------------ a fixed Date under the virtual clock
// installClock replaces Date.now only; `new Date()` would still read the real clock. This makes both agree.
const RealDate = Date;
class VirtualDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(clock.now);
    else super(...args);
  }
  static now() {
    return clock.now;
  }
}
function installVirtualDate() {
  globalThis.Date = VirtualDate;
}
function uninstallVirtualDate() {
  globalThis.Date = RealDate;
}

// ------------------------------------------------------------------ settling: promises, then the real event loop
// A Response body, a SQLite call and a fetch all finish on the real event loop as well as in microtasks, so a check that
// waits for the app to settle yields to setImmediate between rounds. Timers stay virtual.
async function flush() {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}
async function settle(rounds = 10) {
  for (let i = 0; i < rounds; i += 1) {
    await flush();
    await new Promise((resolve) => realSetImmediate(resolve));
  }
}
// Runs every virtual timer that falls due in the next `ms` milliseconds, in order, letting the app settle after each.
async function advance(ms) {
  await settle(2);
  const end = clock.now + ms;
  for (;;) {
    let next = null;
    for (const [id, timer] of clock.timers) {
      if (timer.at <= end && (next === null || timer.at < next.timer.at)) next = { id, timer };
    }
    if (next === null) break;
    clock.now = Math.max(clock.now, next.timer.at);
    if (next.timer.repeat) next.timer.at += next.timer.ms;
    else clock.timers.delete(next.id);
    next.timer.fn();
    await settle(3);
  }
  clock.now = end;
  await settle(3);
}

// ------------------------------------------------------------------ React: the hooks of makeReact, plus what zustand needs
// One instance for the whole run: zustand keeps the first React it loads, so a patch of the module loader gives it this one.
// Hooks called outside a render throw, as in React.
function makeHooks() {
  const { react, renderHook } = recording.makeReact();
  react.useSyncExternalStore = (subscribe, getSnapshot) => {
    const [, force] = react.useState(0);
    const latest = react.useRef(undefined);
    // The last drawing's reader, as React keeps it: what is read can depend on what the component was given (prompt 58).
    const reader = react.useRef(getSnapshot);
    reader.current = getSnapshot;
    const value = getSnapshot();
    latest.current = value;
    react.useEffect(
      () =>
        subscribe(() => {
          if (!Object.is(reader.current(), latest.current)) force((n) => n + 1);
        }),
      [subscribe],
    );
    return value;
  };
  react.useDebugValue = () => undefined;
  // Prompt 45: the reading plans' hooks derive their views with useMemo (the hooks before them did not use it).
  const sameDeps = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  react.useMemo = (factory, deps) => {
    const memo = react.useRef(null);
    if (memo.current === null || !sameDeps(memo.current.deps, deps)) memo.current = { deps, value: factory() };
    return memo.current.value;
  };
  return { react, renderHook };
}

const shared = makeHooks();
const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === "react") return shared.react;
  return originalLoad.call(this, request, parent, isMain);
};

// ------------------------------------------------------------------ rows and responses
const BASE = Date.parse("2026-10-25T12:00:00Z");
const pad = (n) => String(n).padStart(12, "0");
const SLOTS = ["morning", "afternoon", "evening"];
// PostgREST writes a timestamptz as ISO text with microseconds and +00:00.
const stamp = (ms) => new RealDate(ms).toISOString().replace(".000Z", ".123456+00:00").replace(/Z$/, "+00:00");

const fixtures = JSON.parse(
  fs.readFileSync(path.join(REPO, "supabase", "functions", "process-entry", "fixtures", "parity.json"), "utf8"),
);

// A row of journal_entries as the server stores it (every column). n = 1 is the newest, one minute before BASE.
function serverRow(n, extra = {}) {
  const created = stamp(BASE - n * 60_000);
  return {
    id: `00000000-0000-4000-8000-${pad(n)}`,
    user_id: "user_a",
    client_entry_id: `c0000000-0000-4000-8000-${pad(n)}`,
    created_at: created,
    updated_at: created,
    input_type: "text",
    transcript: `the words of entry ${n}`,
    audio_path: null,
    processing_status: "ready",
    error_code: null,
    is_crisis: false,
    dominant_emotion: "anxious",
    scripture_reference: "Psalm 23:1",
    scripture_text: "The LORD is my shepherd; I shall not want.",
    scripture_verified: true,
    devotional_title: `Title ${n}`,
    validation_line: `The first line of entry ${n}.`,
    devotional_script: `The devotional of entry ${n}.`,
    closing_prayer: "Lord, hear us",
    devotional_audio_path: null,
    devotional_duration_ms: null,
    is_active_prayer: false,
    is_answered: false,
    answered_at: null,
    answered_notes: null,
    prayer_title: null,
    prayer_category: null,
    prayer_summary: null,
    // Prompt 42: the day a prayer of the person's own was saved; null on every reflection.
    prayed_at: null,
    ...extra,
  };
}

function affirmationRows(entryId, userId = "user_a") {
  return SLOTS.map((slot, index) => ({
    id: `aff-${entryId.slice(-12)}-${slot}`,
    entry_id: entryId,
    user_id: userId,
    time_slot: slot,
    // 2026-11-09: its place among the reflection's affirmations.
    position: index + 1,
    headline: `Headline ${slot}`,
    affirmation_text: `Text ${slot}`,
    is_favorite: false,
    is_delivered: false,
    scheduled_for: null,
    created_at: "2026-10-25T00:00:00+00:00",
    // Step 37: an affirmation's verse, both or neither (none here; the checks that need one add it).
    verse_reference: null,
    verse_text: null,
  }));
}

// The response process-entry gives for a finished reflection (the app's own models), and the rows it saved.
function readyResult(request, userId = "user_a", n = 900) {
  const row = serverRow(n, {
    user_id: userId,
    client_entry_id: request.clientEntryId,
    input_type: request.inputType,
    transcript: request.inputType === "text" ? request.text : "what was said",
    created_at: stamp(clock.now),
    updated_at: stamp(clock.now),
  });
  const affirmations = affirmationRows(row.id, userId);
  const entry = {
    id: row.id,
    clientEntryId: row.client_entry_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    inputType: row.input_type,
    transcript: row.transcript,
    dominantEmotion: "anxious",
    status: "ready",
    isCrisis: false,
    scripture: { reference: row.scripture_reference, text: row.scripture_text, translation: "BSB", verified: true },
    devotional: {
      title: row.devotional_title,
      validation: row.validation_line,
      script: row.devotional_script,
      closingPrayer: row.closing_prayer,
      audioPath: null,
      durationMs: null,
    },
    prayer: null,
    failureCode: null,
    isLocalOnly: false,
  };
  const response = { entry, affirmations: affirmations.map(affirmationModel) };
  return { row, affirmations, response };
}

// An affirmation row as the functions answer it (the app's model), with its verse when the row has one.
function affirmationModel(a) {
  return {
    id: a.id,
    entryId: a.entry_id,
    slot: a.time_slot,
    position: a.position,
    headline: a.headline,
    text: a.affirmation_text,
    isFavorite: a.is_favorite === true,
    verse: a.verse_reference && a.verse_text ? { reference: a.verse_reference, text: a.verse_text } : null,
  };
}

// A heavy moment, as process-entry answers it since gen-v2.4 (2026-11-08): a whole reflection with its three affirmations, marked
// as one and never made a prayer.
function crisisResult(request, userId = "user_a", n = 901) {
  const ready = readyResult(request, userId, n);
  const row = { ...ready.row, is_crisis: true, is_active_prayer: false };
  return {
    row,
    affirmations: ready.affirmations,
    response: { ...ready.response, entry: { ...ready.response.entry, isCrisis: true, prayer: null } },
  };
}

const json = (status, body, headers = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
const fnError = (status, code) => json(status, { error: { code, message: "A fixed message", requestId: "req-1" } });
const limitBody = (entryId, resetsAt) => ({
  error: { code: "LIMIT_REACHED", message: "A fixed message", requestId: "req-1" },
  entryId,
  usage: { used: 3, limit: 3, resetsAt },
});

// Prompt 43: read-bible's answer when a check queues none, shaped as the real function's: the chapter asked for by its book and
// number, or, for a reference, Philippians 4 with verses 6 and 7 marked. The words are placeholders: the app never checks them.
// Prompt 43b: the chapter is in the translation asked for while the server offers it (state.bibleTranslations, the four by
// default: the switch on), else in the BSB, and the answer says which it served and which it offers. A translation other than
// the BSB says its code in its placeholder words, so a check can tell them apart.
const BIBLE_TRANSLATIONS = ["BSB", "KJV", "WEB", "ASV"];
const bibleBlocks = (chapter, translation = "BSB") => {
  const of = translation === "BSB" ? "" : `the ${translation}, `;
  return [
    { type: "heading", text: "A heading" },
    { type: "verse", number: 1, text: `Placeholder words of ${of}chapter ${chapter}, verse 1.`, poetic: false },
    { type: "paragraph" },
    { type: "verse", number: 2, text: `Placeholder words of ${of}chapter ${chapter}, verse 2.`, poetic: true },
  ];
};
const servedTranslation = (state, asked) => (state.bibleTranslations.includes(asked) ? asked : "BSB");
function readBibleAnswer(state, body) {
  const { bibleBlocks } = state;
  const translation = servedTranslation(state, body?.translation);
  const served = { translation, translations: [...state.bibleTranslations] };
  if (typeof body?.reference === "string") {
    return { bookId: "PHP", bookName: "Philippians", chapter: 4, chapters: 4, blocks: bibleBlocks(4, translation), highlight: { start: 6, end: 7 }, ...served };
  }
  return { bookId: body.bookId, bookName: `Book ${body.bookId}`, chapter: body.chapter, chapters: 50, blocks: bibleBlocks(body.chapter, translation, body.bookId), highlight: null, ...served };
}

// Prompt 53: a link to each of the 66 books of the translation served, with the version of its words.
const BOOK_IDS = [...fs.readFileSync(path.join(REPO, "supabase/functions/_shared/bible/books.ts"), "utf8").matchAll(/id: "([1-3A-Z]{3})",\s*order:/g)].map(([, id]) => id);
function wholeBibleAnswer(state, body) {
  const translation = servedTranslation(state, body.translation);
  const books = BOOK_IDS.map((bookId) => ({
    bookId,
    version: state.bookVersion(translation, bookId),
    url: `https://project.supabase.co/storage/v1/object/sign/bible-text/${translation}-${bookId}.json?token=signed`,
  }));
  return { translation, translations: [...state.bibleTranslations], books };
}

// Prompt 46: read-bible-audio's answer when a check queues none, shaped as the real function's: every reading is read in two
// parts of thirty seconds by the devotional's voice, so a reading is a minute; a third part is NOT_FOUND. The link is a
// placeholder the fake download takes as it is.
const READING_PART_MS = 30_000;
const READING_PARTS = 2;
// Prompt 58: a guided prayer is { version, moments } under its passage's key in `state.guidedPrayers`, as its file in the bucket is; the
// words are answered as they are, each spoken part is ten seconds, and the verse is one file for the card's Listen and the prayer.
const PRAYER_PART_MS = 10_000;
const PRAYER_PARTS = 6;
function guidedPrayerAnswer(state, body) {
  const { book, chapter, first, last } = body.guidedPrayer;
  const key = [book, chapter, first, last].join("-");
  const prayer = state.guidedPrayers[key];
  if (state.guidedPrayerOff) return fnError(503, "AUDIO_OFF");
  if (prayer === undefined) return fnError(404, "NOT_FOUND");
  if (body.part === undefined) return json(200, prayer);
  if (body.version !== prayer.version || body.part > PRAYER_PARTS) return fnError(404, "NOT_FOUND");
  const translation = servedTranslation(state, body.translation);
  const file = body.part === 2 ? `verse/${translation}/${key}` : `prayer/${key}/${body.part}-${prayer.version}`;
  return json(200, {
    url: `https://project.example/storage/v1/object/sign/bible-audio/google/${file}.wav?token=t`,
    part: body.part,
    parts: PRAYER_PARTS,
    durationMs: PRAYER_PART_MS,
    readingMs: PRAYER_PART_MS * PRAYER_PARTS,
    voice: "google",
    translation,
  });
}
function readBibleAudioAnswer(state, body) {
  if (body.guidedPrayer !== undefined) return guidedPrayerAnswer(state, body);
  if (body.part > READING_PARTS) return fnError(404, "NOT_FOUND");
  const translation = servedTranslation(state, body.translation);
  // Prompt 51: the verse of the day is one part, named by its place.
  if (body.verseOfDay !== undefined) {
    const { book, chapter, first, last } = body.verseOfDay;
    return json(200, {
      part: 1,
      parts: 1,
      url: `https://project.example/storage/v1/object/sign/bible-audio/google/${translation}-${book}-${chapter}-${first}-${last}.wav?token=t`,
      durationMs: 20_000,
      readingMs: 20_000,
      voice: "google",
      translation,
    });
  }
  return json(200, {
    part: body.part,
    parts: READING_PARTS,
    url: `https://project.example/storage/v1/object/sign/bible-audio/google/${translation}-${body.chapter ? `${body.chapter.book}${body.chapter.chapter}` : `p${body.position}`}-${body.part}.wav?token=t`,
    durationMs: READING_PART_MS,
    readingMs: READING_PART_MS * READING_PARTS,
    voice: "google",
    translation,
  });
}

// Prompt 45: the fifteen plans of the catalog (src/constants/readingPlans.ts), and read-plan's answer when a check queues none:
// a file of the plan's length on the guide's calendar (no February 29; a year only in a plan of more than one), one chapter of
// Genesis a day (two readings on a Balanced plan, with Matthew; an era on a Chronological one), and on day 2 a verse range, so
// a check can see "Read the whole chapter". The words are placeholders: the app never reads a word of scripture from a plan.
// Prompt 54: a short plan's file has no date and no era, a title of its own for each day ("A made-up title 3") and two readings
// on its odd days, one on the others.
const READING_PLAN_DAYS = {
  "traditional-order-6-month": 181,
  "traditional-order": 365,
  "traditional-order-2-year": 730,
  "traditional-order-3-year": 1095,
  "traditional-order-4-year": 1460,
  "chronological-6-month": 181,
  "chronological-1-year": 365,
  "chronological-2-year": 730,
  "chronological-3-year": 1095,
  "chronological-4-year": 1460,
  "balanced-6-month": 181,
  "balanced-1-year": 365,
  "balanced-2-year": 730,
  "balanced-3-year": 1095,
  "balanced-4-year": 1460,
};
const SHORT_PLAN_DAYS = Object.fromEntries(
  [7, 7, 5, 7, 7, 5, 7, 7, 5, 7, 7, 7, 5, 5, 5, 5, 10, 7, 7, 5, 7, 21, 4, 5, 4, 6, 7, 14, 24, 12, 7, 40, 8, 7].map((days, index) => [
    `short-${String(index + 1).padStart(2, "0")}`,
    days,
  ]),
);
const READING_PLAN_IDS = [...Object.keys(READING_PLAN_DAYS), ...Object.keys(SHORT_PLAN_DAYS)];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function readShortPlanAnswer(planId) {
  const days = Array.from({ length: SHORT_PLAN_DAYS[planId] }, (_, index) => {
    const n = index + 1;
    const psalm = { slot: "old_testament", label: `Psalm ${n}`, book: "PSA", chapter: n, verses: null };
    const range = { slot: "new_testament", label: `Matthew ${((n - 1) % 28) + 1}:1–2`, book: "MAT", chapter: ((n - 1) % 28) + 1, verses: [1, 2] };
    return {
      day: n,
      year: null,
      month: null,
      dayOfMonth: null,
      summary: `A made-up title ${n}`,
      era: null,
      secondSlot: null,
      oldTestament: null,
      second: null,
      readings: n % 2 === 1 ? [psalm, range] : [psalm],
    };
  });
  return { planId, version: "0123456789abcdef", totalDays: days.length, eras: null, days };
}
function readPlanAnswer(planId) {
  if (SHORT_PLAN_DAYS[planId] !== undefined) return readShortPlanAnswer(planId);
  const totalDays = READING_PLAN_DAYS[planId];
  const balanced = planId.startsWith("balanced");
  const chronological = planId.startsWith("chronological");
  const days = [];
  for (let n = 1; n <= totalDays; n += 1) {
    let ordinal = ((n - 1) % 365) + 1;
    let month = 1;
    while (ordinal > MONTH_DAYS[month - 1]) {
      ordinal -= MONTH_DAYS[month - 1];
      month += 1;
    }
    const chapter = ((n - 1) % 50) + 1;
    const range = n === 2;
    const first = {
      slot: "old_testament",
      label: range ? `Genesis ${chapter}:1–2` : `Genesis ${chapter}`,
      book: "GEN",
      chapter,
      verses: range ? [1, 2] : null,
    };
    const second = balanced
      ? { slot: "new_testament", label: `Matthew ${((n - 1) % 28) + 1}`, book: "MAT", chapter: ((n - 1) % 28) + 1, verses: null }
      : null;
    days.push({
      day: n,
      year: totalDays <= 365 ? null : Math.floor((n - 1) / 365) + 1,
      month,
      dayOfMonth: ordinal,
      summary: balanced ? null : first.label,
      era: chronological ? "The Beginnings" : null,
      secondSlot: balanced ? "new_testament" : null,
      oldTestament: balanced ? first.label : null,
      second: balanced ? second.label : null,
      readings: second === null ? [first] : [first, second],
    });
  }
  return {
    planId,
    version: "0123456789abcdef",
    totalDays,
    eras: chronological ? [{ name: "The Beginnings", firstDay: 1 }] : null,
    days,
  };
}

// ------------------------------------------------------------------ the fake server
function withAbort(signal, promise) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

function makeServer() {
  const state = {
    entries: [],
    affirmations: [],
    requests: [],
    // Everything the app sent that the real database or the platform would refuse, or that breaks a rule of AGENTS.md.
    violations: [],
    // Prompt 43b: the translations read-bible and read-bible-audio serve: the four while the server's switch is on.
    bibleTranslations: [...BIBLE_TRANSLATIONS],
    // Prompt 58: the guided prayers the server has, by their passage ({ "PSA-46-10-10": { version, moments } }), and its own switch.
    guidedPrayers: {},
    guidedPrayerOff: false,
    // Prompt 53: the whole Bible. The version of a book's words in the bucket, its file as text (a check gives its own), and what was
    // asked of the signed files: "KJV-JHN", with how many were on their way at once at most.
    bookVersion: (translation, bookId) => `${translation}-${bookId}-1`,
    bookFile: () => null,
    bookRequests: [],
    booksAtOnce: { now: 0, most: 0 },
    // Prompt 51: a chapter's blocks, (chapter, translation, bookId): a check that needs more than two verses gives its own.
    bibleBlocks,
    tokens: { tokA: "user_a", tokB: "user_b" },
    offline: false,
    // A promise every request waits for: holds the network until a check releases it.
    gate: null,
    // Queues of answers for the functions: (call) => Response | Promise<Response>. An empty queue answers "finished" (and, for
    // delete-entry, deletes the caller's entry for real, as step 29b's function does).
    functions: {
      "process-entry": [],
      "confirm-scripture": [],
      "read-bible": [],
      "read-plan": [],
      "read-bible-audio": [],
      // Prompt 47: reading groups' two functions answer only what a check queues.
      "reading-group": [],
      "group-post": [],
      // Prompt 48: the push token's function answers only what a check queues (the services/pushRegistration stand-in calls none).
      "register-push": [],
      // Prompt 55: friends answers only what a check queues (supabase/tests/friends keeps a model of the real one).
      friends: [],
      "delete-entry": [],
      "sync-subscription": [],
      "export-data": [],
      "delete-account": [],
      "scholar-turn": [],
      "scholar-speak": [],
      "scholar-voice-start": [],
      "scholar-voice-end": [],
    },
    // Step 39: the live talks the fake started, the month's talk seconds left for every account (the server's number), what
    // each talk costs when it ends, and when the month's time returns.
    voiceTalks: [],
    talkMonthLeft: 3600,
    talkSecondsPerTalk: 60,
    talkResetsAt: "2026-12-01T00:00:00.000000+00:00",
    // Step 38: Scholar's two tables, in database shape (supabase/migrations/20261111120000_scholar_conversations.sql), and the
    // uploads the app made (the world links its upload calls here, so a spoken message's recording can be found).
    scholarConversations: [],
    scholarMessages: [],
    uploads: [],
    // Prompt 45: the reading plans' two tables, in database shape (supabase/migrations/20261217130000_reading_plans.sql). A
    // journey's user_id is the token's (the column's default): the app never sends it. The fake keeps the table's rules: one
    // unfinished journey per plan (the partial unique index), at most three unfinished (the trigger's 23514), a tick only on the
    // caller's own journey (the foreign key), and the app's grants (insert id, plan_id and starts_on; update finished_at alone).
    // Prompt 47 (supabase/migrations/20261218120000_reading_groups.sql): a journey also has group_id and year_one, which the app
    // may insert only together, for a group the caller is a current member of, on the journey's plan, with year_one the year of
    // the group's start (the insert policy); readingGroups holds the groups this check reads ({ id, plan_id, starts_on,
    // members: [user ids] }).
    readingJourneys: [],
    readingGroups: [],
    // Prompt 47: what the group tables hold, in database shape, for the app's reads under row level security (groupRest).
    // readingGroups' rows may also carry name, leader_id, invite_code and created_at; members is who is in the group now.
    groupMembers: [],
    groupPosts: [],
    groupHearts: [],
    userBlocks: [],
    // Prompt 48 (supabase/migrations/20261219120000_group_sharing.sql): who encouraged whom, in database shape; a member row may
    // also carry welcome_encouragement, finished_on and days_read (the three columns the app may read).
    groupEncouragements: [],
    // Prompt 50c (supabase/migrations/20261224180000_group_post_approval.sql): the posts that wait for a group's leader, in database
    // shape; readingGroups' rows may also carry approve_posts (false when a check does not say).
    groupWaiting: [],
    readingProgress: [],
    readingOpenLimit: 3,
    // Prompt 54 (supabase/migrations/20261223180000_short_plans.sql): the plans saved for later, in database shape. The app inserts
    // plan_id alone and deletes; the key is the person and the plan.
    planBookmarks: [],
    // Prompt 52 (supabase/migrations/20261224120000_bible_marks.sql): the highlighted and saved verses, in database shape. The app
    // writes the five columns with an upsert on the key (the person and the place) and deletes. `markWrites` keeps what was sent.
    bibleMarks: [],
    markWrites: [],
    // Prompt 59 (supabase/migrations/20261225210000_bible_days.sql): the days with the Bible, in database shape. The app inserts the date
    // alone, one or a list, and skips the ones that are there. `dayRequests` keeps the dates of each insert, and `serverNow` is the
    // server's own clock when a check sets the phone's wrong (null: the same).
    bibleDays: [],
    dayRequests: [],
    serverNow: null,
    // 2026-11-18: Scholar is for Pro alone. The free plan and a free trial are refused by their plan, a trial with the day its
    // plan begins (serverPlanEnds: the server's subscription_expires_at). A Pro account spends credits (scholar_credits in
    // database shape, supabase/migrations/20261118120000_scholar_credits.sql) from a window that renews scholarWindowMs after
    // its first spend: a message costs scholarMessageCost, an answer read aloud scholarListenCost on its part 0, and anything
    // may be sent while a credit is left. These are the server's numbers: the app holds none.
    scholarCreditRows: [],
    scholarAllowance: 400,
    scholarMessageCost: 4,
    scholarListenCost: 6,
    scholarWindowMs: 86_400_000,
    // 2026-11-20: an account that is not Pro has one free conversation (scholar_free_use in database shape,
    // supabase/migrations/20261120120000_scholar_free.sql): its first scholarFreeMessages messages answered, its answers read
    // aloud, and scholarFreeTalkSeconds of live talk, in the one conversation that claimed it. Deleting it gives nothing back.
    scholarFreeUse: [],
    scholarFreeMessages: 8,
    scholarFreeTalkSeconds: 180,
    serverPlanEnds: {},
    functionCalls: [],
    // The ids delete-entry deleted (step 29b), in order.
    deletedEntries: [],
    // 2026-11-09: for each add-affirmation call in turn, the lock-screen slot the new affirmation takes over, or null (the usual
    // answer). An empty queue is null.
    addFeatures: [],
    // Step 31: the accounts delete-account deleted, in order. An empty queue answers as the real function does: only the exact
    // confirm body deletes (since step 35 with or without a well-formed Apple code), and then everything of the caller goes.
    // appleCodesSent says, for each of them, whether an Apple code came.
    deletedAccounts: [],
    appleCodesSent: [],
    // Step 30: what RevenueCat says each user's plan is, and the plan the server wrote (users_profile.subscription_tier). An
    // empty sync-subscription queue answers as the real function does: it reads the first and writes it as the second.
    revenueCatPlans: {},
    serverPlans: {},
    // Answers for the REST tables: the next request of that table is answered with this instead (a Response, or a function).
    rest: {
      journal_entries: [],
      daily_affirmations: [],
      scholar_conversations: [],
      scholar_messages: [],
      scholar_credits: [],
      scholar_free_use: [],
      reading_journeys: [],
      reading_progress: [],
      plan_bookmarks: [],
      bible_marks: [],
      bible_days: [],
    },
    // What a process-entry call with no scripted answer makes of the entry.
    makeEntry: readyResult,
    // The prayer updates the server took (step 29): the body and the rows it changed.
    prayerUpdates: [],
    // Step 33: answers for /rest/v1/rpc/reflection_streak_days (a Response, or a function of the call). An empty queue counts the
    // caller's run of days in the zone as the real function does (supabase/migrations/20261031120000_realtime_broadcast.sql).
    streak: [],
    streakCalls: [],
  };

  // The run of consecutive local days in `tz`, ending today or yesterday, with a ready entry that has its devotional (a heavy
  // moment's included since 2026-11-08: supabase/migrations/20261108120000_heavy_moments.sql).
  function streakOf(sub, tz) {
    const day = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new RealDate(ms));
    const days = new Set(
      state.entries
        .filter((row) => row.user_id === sub && row.processing_status === "ready" && row.devotional_script !== null)
        .map((row) => day(Date.parse(row.created_at))),
    );
    let offset = days.has(day(clock.now)) ? 0 : 1;
    let count = 0;
    while (days.has(day(clock.now - offset * 86_400_000))) {
      count += 1;
      offset += 1;
    }
    return count;
  }

  function ilikeRegExp(pattern) {
    let source = "";
    for (let i = 0; i < pattern.length; i += 1) {
      const char = pattern[i];
      if (char === "\\" && i + 1 < pattern.length) {
        i += 1;
        source += pattern[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      } else if (char === "%") source += ".*";
      else if (char === "_") source += ".";
      else source += char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    return new RegExp(`^${source}$`, "is");
  }

  function applyFilters(rows, params) {
    let out = rows;
    for (const [key, value] of params) {
      if (["select", "order", "limit", "offset"].includes(key)) continue;
      // or=(a.eq.x,b.eq.y): any of them (step 29 asks for the tracked or answered prayers this way). Prompt 42: a part may be
      // a.is.null too (Today's rows are the ready ones and those with no prayer day), true for a null cell (or one a row seeded
      // without the column does not have).
      if (key === "or") {
        const parts = value.replace(/^\(|\)$/g, "").split(",").map((part) => /^([a-z_]+)\.(eq|is)\.(.*)$/.exec(part));
        if (parts.some((part) => part === null || (part[2] === "is" && part[3] !== "null"))) {
          throw new Error(`the fake server does not know the filter or=${value}`);
        }
        const isNull = (cell) => cell === null || cell === undefined;
        out = out.filter((row) =>
          parts.some(([, column, op, operand]) => (op === "is" ? isNull(row[column]) : String(row[column]) === operand))
        );
        continue;
      }
      const m = /^(eq|neq|lt|lte|gt|gte|in|ilike|is)\.(.*)$/s.exec(value);
      if (!m || (m[1] === "is" && m[2] !== "null")) throw new Error(`the fake server does not know the filter ${key}=${value}`);
      const [, op, operand] = m;
      // ilike (the Conversations screen's search, 2026-11-16): case-insensitive, % any run, _ any one character, and a
      // backslash makes the next character literal, as Postgres reads it; a null cell never matches.
      const ilike = op === "ilike" ? ilikeRegExp(operand) : null;
      out = out.filter((row) => {
        const cell = row[key];
        if (ilike !== null) return typeof cell === "string" && ilike.test(cell);
        if (op === "is") return cell === null || cell === undefined;
        if (op === "eq") return String(cell) === operand;
        if (op === "neq") return String(cell) !== operand;
        if (op === "in") return operand.replace(/^\(|\)$/g, "").split(",").includes(String(cell));
        if (op === "lt") return cell < operand;
        if (op === "lte") return cell <= operand;
        if (op === "gt") return cell > operand;
        return cell >= operand;
      });
    }
    return out;
  }

  function project(rows, selectParam, table) {
    if (selectParam === null) return rows;
    const columns = selectParam.split(",").map((c) => c.trim());
    if (columns.includes("*")) state.violations.push(`select * on ${table}`);
    if (table === "journal_entries" && columns.includes("audio_path")) state.violations.push("audio_path was selected");
    if (columns.includes("user_id")) state.violations.push(`user_id was selected on ${table}`);
    return rows.map((row) => Object.fromEntries(columns.map((c) => [c, row[c]])));
  }

  const TABLE_STATE = {
    journal_entries: "entries",
    daily_affirmations: "affirmations",
    scholar_conversations: "scholarConversations",
    scholar_messages: "scholarMessages",
    scholar_credits: "scholarCreditRows",
    scholar_free_use: "scholarFreeUse",
    reading_journeys: "readingJourneys",
    reading_progress: "readingProgress",
    plan_bookmarks: "planBookmarks",
    bible_marks: "bibleMarks",
    bible_days: "bibleDays",
  };

  // A PostgREST error body, as supabase-js hands it to the app (the status is the response's).
  const pgError = (status, code, message) => json(status, { code, message, details: null, hint: null });

  // Prompt 52: the app's one write of a mark, an upsert of all five columns, as the migration's grants and checks answer it.
  function upsertMark(url, body, headers, sub) {
    const refuse = (why) => {
      state.violations.push(`bible_marks: ${why}`);
      return pgError(403, "42501", "permission denied for table bible_marks");
    };
    if (body === null || typeof body !== "object" || Array.isArray(body)) return refuse("not one row");
    const granted = ["book", "chapter", "color", "saved_at", "verse"];
    if (JSON.stringify(Object.keys(body).sort()) !== JSON.stringify(granted)) return refuse(`the columns ${Object.keys(body).join(", ")}`);
    if (!(headers.prefer ?? "").includes("resolution=merge-duplicates")) return refuse("an insert that is no upsert");
    if (url.searchParams.get("on_conflict") !== "user_id,book,chapter,verse") return refuse("another key");
    const { book, chapter, verse, color, saved_at: savedAt } = body;
    const broken =
      !/^[1-3A-Z][A-Z]{2}$/.test(book) ? "book" : !(chapter >= 1 && chapter <= 150) ? "chapter" : !(verse >= 1 && verse <= 176) ? "verse"
        : color !== null && !["rose", "gold", "sage", "lavender"].includes(color) ? "color" : color === null && savedAt === null ? "not_empty" : null;
    if (broken !== null) return pgError(400, "23514", `new row for relation "bible_marks" violates check constraint "bible_marks_${broken}_check"`);
    state.markWrites.push({ ...body });
    // Postgres answers a time in its own form, with microseconds.
    const row = { user_id: sub, book, chapter, verse, color, saved_at: savedAt === null ? null : `${savedAt.slice(0, -1)}000+00:00` };
    const same = (kept) => kept.user_id === sub && kept.book === book && kept.chapter === chapter && kept.verse === verse;
    state.bibleMarks = [...state.bibleMarks.filter((kept) => !same(kept)), row];
    return new Response(null, { status: 201 });
  }

  // Prompt 59: the app's one write of its days with the Bible, as the migration's grant and check and the API answer it: a list is taken
  // whole or refused whole, and only an insert that ignores duplicates may hold a day that is there.
  function insertDays(url, body, headers, sub) {
    const rows = Array.isArray(body) ? body : [body];
    const prefer = headers.prefer ?? "";
    state.dayRequests.push(rows.map((row) => row?.day));
    if (rows.length === 0 || rows.some((row) => Object.keys(row ?? {}).join() !== "day") || prefer.includes("resolution=merge-duplicates")) {
      state.violations.push("bible_days: not the date alone");
      return pgError(403, "42501", "permission denied for table bible_days");
    }
    const limit = new RealDate((state.serverNow ?? clock.now) + 86_400_000).toISOString().slice(0, 10);
    if (rows.some(({ day }) => day < "2026-12-01" || day > limit)) {
      return pgError(400, "23514", 'new row for relation "bible_days" violates check constraint "bible_days_day_check"');
    }
    const kept = new Set(state.bibleDays.filter((row) => row.user_id === sub).map((row) => row.day));
    const skips = prefer.includes("resolution=ignore-duplicates") && [null, "user_id,day"].includes(url.searchParams.get("on_conflict"));
    if (!skips && rows.some(({ day }) => kept.has(day))) {
      return pgError(409, "23505", 'duplicate key value violates unique constraint "bible_days_pkey"');
    }
    for (const { day } of rows) {
      if (!kept.has(day)) state.bibleDays.push({ user_id: sub, day });
      kept.add(day);
    }
    return new Response(null, { status: 201 });
  }

  // Prompt 45: an insert into a reading table, as the migration's grants, defaults and constraints answer it.
  function insertReading(table, body, headers, sub) {
    const rows = Array.isArray(body) ? body : [body];
    if (rows.length !== 1 || rows[0] === null || typeof rows[0] !== "object") {
      state.violations.push(`insert ${table}: not one row`);
      return pgError(400, "PGRST102", "one row expected");
    }
    const row = rows[0];
    const granted = {
      reading_journeys: ["id", "plan_id", "starts_on", "group_id", "year_one"],
      reading_progress: ["journey_id", "day", "position", "read_at"],
      plan_bookmarks: ["plan_id"],
    }[table];
    const extra = Object.keys(row).filter((key) => !granted.includes(key));
    if (extra.length > 0) {
      state.violations.push(`grant: ${extra.join(", ")}`);
      return pgError(403, "42501", `permission denied for table ${table}`);
    }
    if (table === "plan_bookmarks") {
      if (!READING_PLAN_IDS.includes(row.plan_id)) {
        return pgError(409, "23503", 'insert or update on table "plan_bookmarks" violates foreign key constraint "plan_bookmarks_plan_id_fkey"');
      }
      if (state.planBookmarks.some((kept) => kept.user_id === sub && kept.plan_id === row.plan_id)) {
        return pgError(409, "23505", 'duplicate key value violates unique constraint "plan_bookmarks_pkey"');
      }
      state.planBookmarks.push({ user_id: sub, plan_id: row.plan_id, created_at: stamp(clock.now) });
    } else if (table === "reading_journeys") {
      if (typeof row.id !== "string" || typeof row.plan_id !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(String(row.starts_on))) {
        return pgError(400, "22P02", "invalid input syntax");
      }
      if (!READING_PLAN_IDS.includes(row.plan_id)) {
        return pgError(409, "23503", 'insert or update on table "reading_journeys" violates foreign key constraint "reading_journeys_plan_id_fkey"');
      }
      if (state.readingJourneys.some((kept) => kept.id === row.id)) {
        return pgError(409, "23505", 'duplicate key value violates unique constraint "reading_journeys_pkey"');
      }
      const open = state.readingJourneys.filter((kept) => kept.user_id === sub && kept.finished_at === null);
      if (open.some((kept) => kept.plan_id === row.plan_id)) {
        return pgError(409, "23505", 'duplicate key value violates unique constraint "reading_journeys_one_open_per_plan"');
      }
      const groupId = row.group_id ?? null;
      const yearOne = row.year_one ?? null;
      const group = state.readingGroups.find((kept) => kept.id === groupId);
      const allowed =
        (groupId === null && yearOne === null) ||
        (group !== undefined &&
          group.plan_id === row.plan_id &&
          Number(group.starts_on.slice(0, 4)) === yearOne &&
          group.members.includes(sub));
      if (!allowed) {
        return pgError(403, "42501", 'new row violates row-level security policy for table "reading_journeys"');
      }
      // Three at a time through the whole Bible; a short plan never counts (20261226190000_short_plans_not_counted.sql).
      const whole = (planId) => !planId.startsWith("short-");
      if (whole(row.plan_id) && open.filter((kept) => whole(kept.plan_id)).length >= state.readingOpenLimit) {
        return pgError(400, "23514", "reading_journeys_open_limit");
      }
      state.readingJourneys.push({
        id: row.id,
        user_id: sub,
        plan_id: row.plan_id,
        starts_on: row.starts_on,
        created_at: stamp(clock.now),
        finished_at: null,
        group_id: groupId,
        year_one: yearOne,
      });
    } else {
      const day = row.day;
      const position = row.position;
      if (!Number.isInteger(day) || day < 1 || day > 1460 || !Number.isInteger(position) || position < 0 || position > 31) {
        return pgError(400, "23514", 'new row for relation "reading_progress" violates check constraint "reading_progress_day_check"');
      }
      if (!state.readingJourneys.some((kept) => kept.id === row.journey_id && kept.user_id === sub)) {
        return pgError(409, "23503", 'insert or update on table "reading_progress" violates foreign key constraint "reading_progress_journey_id_user_id_fkey"');
      }
      if (state.readingProgress.some((kept) => kept.journey_id === row.journey_id && kept.day === day && kept.position === position)) {
        return pgError(409, "23505", 'duplicate key value violates unique constraint "reading_progress_pkey"');
      }
      state.readingProgress.push({
        journey_id: row.journey_id,
        user_id: sub,
        day,
        position,
        read_at: typeof row.read_at === "string" ? row.read_at : stamp(clock.now),
      });
    }
    if ((headers.prefer ?? "").includes("return=representation")) state.violations.push(`insert ${table} asked for the row back`);
    return new Response(null, { status: 201 });
  }

  // Prompt 47: the group tables as supabase/migrations/20261218120000_reading_groups.sql grants and guards them. The app reads a
  // group's content by the group, not by its own id, so these have no user filter rule; row level security decides instead:
  // a group and its members for its current members (blocked people's rows hidden both ways), a post for its group's members
  // unless hidden or blocked, a heart beside a post one can see, and one's own blocks. Columns outside the grants are refused.
  const GROUP_GRANTS = {
    // Prompt 50: the listing's three columns, read by the leader's listing sheet (47's grant covers the whole table). Prompt 50c: the
    // leader's switch, read with the group.
    reading_groups: [
      "id",
      "name",
      "plan_id",
      "starts_on",
      "leader_id",
      "invite_code",
      "created_at",
      "visibility",
      "join_rule",
      "description",
      "approve_posts",
    ],
    reading_group_members: [
      "group_id",
      "user_id",
      "display_name",
      "picture_url",
      "joined_at",
      "left_at",
      // Prompt 48: the welcome and the two facts are read as the name is; the three sharing switches are never granted.
      "welcome_encouragement",
      "finished_on",
      "days_read",
    ],
    reading_group_posts: ["id", "group_id", "user_id", "day", "parent_id", "body", "created_at"],
    reading_group_waiting_posts: ["id", "group_id", "user_id", "day", "parent_id", "body", "created_at", "declined_at"],
    reading_group_hearts: ["post_id", "user_id", "created_at"],
    user_blocks: ["blocker_id", "blocked_id", "blocked_name", "created_at"],
    group_encouragements: ["id", "group_id", "sender_id", "recipient_id", "line", "sent_at"],
  };
  const GROUP_TABLES = Object.keys(GROUP_GRANTS);
  function groupRest(table, method, url, headers, body, sub) {
    const params = [...url.searchParams.entries()];
    const inGroup = (groupId) => state.readingGroups.some((group) => group.id === groupId && group.members.includes(sub));
    const blocked = (other) =>
      state.userBlocks.some(
        (row) => (row.blocker_id === sub && row.blocked_id === other) || (row.blocker_id === other && row.blocked_id === sub),
      );
    const seenPost = (post) => post.hidden_at == null && inGroup(post.group_id) && !blocked(post.user_id);
    const visible = {
      reading_groups: () => state.readingGroups.filter((group) => inGroup(group.id)),
      reading_group_members: () =>
        state.groupMembers.filter((row) => row.user_id === sub || (inGroup(row.group_id) && !blocked(row.user_id))),
      reading_group_posts: () => state.groupPosts.filter(seenPost),
      // Prompt 50c: one's own always; the group's leader the ones not declined and not 7 days old, unless a block stands between.
      reading_group_waiting_posts: () =>
        state.groupWaiting.filter(
          (row) =>
            row.user_id === sub ||
            (row.declined_at == null &&
              RealDate.parse(row.created_at) > clock.now - 7 * 24 * 3600_000 &&
              state.readingGroups.some((group) => group.id === row.group_id && group.leader_id === sub) &&
              !blocked(row.user_id)),
        ),
      reading_group_hearts: () =>
        state.groupHearts.filter((heart) => state.groupPosts.some((post) => post.id === heart.post_id && seenPost(post))),
      user_blocks: () => state.userBlocks.filter((row) => row.blocker_id === sub),
      // Prompt 48: an encouragement one sent or received, in a group one is in now, unless the other person is blocked either way.
      group_encouragements: () =>
        state.groupEncouragements.filter(
          (row) =>
            inGroup(row.group_id) &&
            ((row.sender_id === sub && !blocked(row.recipient_id)) || (row.recipient_id === sub && !blocked(row.sender_id))),
        ),
    }[table]();
    if (method === "POST") {
      if (table !== "reading_group_hearts") {
        state.violations.push(`insert ${table}`);
        return pgError(403, "42501", `permission denied for table ${table}`);
      }
      const extra = Object.keys(body ?? {}).filter((key) => key !== "post_id");
      if (extra.length > 0) {
        state.violations.push(`grant: ${extra.join(", ")}`);
        return pgError(403, "42501", "permission denied for table reading_group_hearts");
      }
      const post = state.groupPosts.find((row) => row.id === body.post_id);
      if (post === undefined || !seenPost(post)) {
        return pgError(403, "42501", 'new row violates row-level security policy for table "reading_group_hearts"');
      }
      if (state.groupHearts.some((row) => row.post_id === body.post_id && row.user_id === sub)) {
        return pgError(409, "23505", 'duplicate key value violates unique constraint "reading_group_hearts_pkey"');
      }
      state.groupHearts.push({ post_id: body.post_id, user_id: sub, created_at: stamp(clock.now) });
      return new Response(null, { status: 201 });
    }
    const matched = applyFilters(visible, params);
    if (method === "DELETE") {
      if (table === "reading_group_hearts") {
        state.groupHearts = state.groupHearts.filter((row) => !(matched.includes(row) && row.user_id === sub));
      } else if (table === "user_blocks") {
        state.userBlocks = state.userBlocks.filter((row) => !(matched.includes(row) && row.blocker_id === sub));
      } else {
        state.violations.push(`delete ${table}`);
        return pgError(403, "42501", `permission denied for table ${table}`);
      }
      return new Response(null, { status: 204 });
    }
    if (method !== "GET" && method !== "HEAD") {
      state.violations.push(`${method} ${table}`);
      return pgError(403, "42501", `permission denied for table ${table}`);
    }
    const columns = (url.searchParams.get("select") ?? "").split(",").map((column) => column.trim());
    const filtered = params.filter(([key]) => !["select", "order", "limit", "offset"].includes(key)).map(([key]) => key);
    const refused = [...columns, ...filtered].filter((column) => column === "*" || !GROUP_GRANTS[table].includes(column));
    if (refused.length > 0) {
      state.violations.push(`${table}: not granted ${refused.join(", ")}`);
      return pgError(403, "42501", `permission denied for table ${table}`);
    }
    const rows = [...matched];
    const order = url.searchParams.get("order");
    if (order !== null) {
      const keys = order.split(",").map((part) => {
        const [column, direction = "asc"] = part.split(".");
        return { column, sign: direction === "desc" ? -1 : 1 };
      });
      rows.sort((a, b) => {
        for (const { column, sign } of keys) {
          if (a[column] < b[column]) return -sign;
          if (a[column] > b[column]) return sign;
        }
        return 0;
      });
    }
    const total = rows.length;
    const limit = url.searchParams.get("limit");
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const page = limit === null ? rows.slice(offset) : rows.slice(offset, offset + Number(limit));
    const range = total === 0 ? "*/0" : `0-${page.length - 1}/${total}`;
    const counted = (headers.prefer ?? "").includes("count=exact");
    if (method === "HEAD") return new Response(null, { status: 200, headers: counted ? { "content-range": range } : {} });
    const valueOf = (row, column) => row[column] ?? (column === "approve_posts" ? false : null);
    const result = page.map((row) => Object.fromEntries(columns.map((column) => [column, valueOf(row, column)])));
    return json(200, result, counted ? { "content-range": range } : {});
  }

  async function rest(table, method, url, headers, body, sub) {
    const params = [...url.searchParams.entries()];
    // An insert has no filter: its user_id is the token's, by the column's default, and row level security's WITH CHECK.
    if (method !== "POST" && !params.some(([k, v]) => k === "user_id" && v === `eq.${sub}`)) {
      state.violations.push(`no user filter on ${table}`);
    }
    if (method === "POST" && table === "bible_marks") return upsertMark(url, body, headers, sub);
    if (method === "POST" && table === "bible_days") return insertDays(url, body, headers, sub);
    if (method === "POST") {
      if (table !== "reading_journeys" && table !== "reading_progress" && table !== "plan_bookmarks") {
        state.violations.push(`${method} ${table}`);
        return json(405, { message: "the fake server does not answer this" });
      }
      return insertReading(table, body, headers, sub);
    }
    const visible = state[TABLE_STATE[table]].filter((row) => row.user_id === sub);
    const matched = applyFilters(visible, params);
    if (method === "GET") {
      const rows = [...matched];
      const order = url.searchParams.get("order");
      if (order === "created_at.desc" || order === "last_message_at.desc") {
        const column = order.slice(0, -".desc".length);
        rows.sort((a, b) => (a[column] < b[column] ? 1 : a[column] > b[column] ? -1 : a.id < b.id ? 1 : -1));
      } else if (order !== null) {
        // Prompt 45: "created_at.asc,id.asc" and "journey_id.asc,day.asc,position.asc", as supabase-js writes several orders.
        const keys = order.split(",").map((part) => {
          const [column, direction = "asc"] = part.split(".");
          return { column, sign: direction === "desc" ? -1 : 1 };
        });
        rows.sort((a, b) => {
          for (const { column, sign } of keys) {
            if (a[column] < b[column]) return -sign;
            if (a[column] > b[column]) return sign;
          }
          return 0;
        });
      }
      const total = rows.length;
      const limit = url.searchParams.get("limit");
      // .range(from, to) is offset and limit (prompt 45 reads the ticks in pages).
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const page = limit === null ? rows.slice(offset) : rows.slice(offset, offset + Number(limit));
      const result = project(page, url.searchParams.get("select"), table);
      const counted = (headers.prefer ?? "").includes("count=exact");
      const range = total === 0 ? "*/0" : `0-${page.length - 1}/${total}`;
      return json(200, result, counted ? { "content-range": range } : {});
    }
    if (method === "PATCH" && table === "daily_affirmations") {
      const extra = Object.keys(body ?? {}).filter((key) => key !== "is_favorite");
      if (extra.length > 0) {
        state.violations.push(`grant: ${extra.join(", ")}`);
        return json(403, { code: "42501", message: "permission denied for table daily_affirmations", details: null, hint: null });
      }
      matched.forEach((row) => Object.assign(row, body));
      if ((headers.prefer ?? "").includes("return=representation")) {
        return json(200, project(matched, url.searchParams.get("select"), table));
      }
      return new Response(null, { status: 204 });
    }
    if (method === "PATCH" && table === "journal_entries") {
      // The app's grant on journal_entries (step 18): the prayer columns and nothing else.
      const granted = ["is_active_prayer", "is_answered", "answered_at", "answered_notes", "prayer_category"];
      const extra = Object.keys(body ?? {}).filter((key) => !granted.includes(key));
      if (extra.length > 0) {
        state.violations.push(`grant: ${extra.join(", ")}`);
        return json(403, { code: "42501", message: "permission denied for table journal_entries", details: null, hint: null });
      }
      // The table's prayer rules (step 18), on each row as the update would leave it. A heavy moment may be a prayer since
      // 2026-11-08 (crisis_not_prayer was dropped).
      for (const row of matched) {
        const next = { ...row, ...body };
        const broken =
          next.is_answered !== (next.answered_at !== null)
            ? "answered_fields_match"
            : next.answered_notes !== null && next.answered_notes.length > 1000
              ? "answered_note_length"
              : null;
        if (broken !== null) {
          return json(400, { code: "23514", message: `violates check constraint "${broken}"`, details: null, hint: null });
        }
      }
      state.prayerUpdates.push({ body, ids: matched.map((row) => row.id) });
      matched.forEach((row) => Object.assign(row, body, { updated_at: stamp(clock.now) }));
      if ((headers.prefer ?? "").includes("return=representation")) {
        return json(200, project(matched, url.searchParams.get("select"), table));
      }
      return new Response(null, { status: 204 });
    }
    if (method === "DELETE" && table === "scholar_conversations") {
      // The app's one write on Scholar's tables (its delete policy): the conversation, and its messages on delete cascade.
      const ids = new Set(matched.map((row) => row.id));
      state.scholarConversations = state.scholarConversations.filter((row) => !ids.has(row.id));
      state.scholarMessages = state.scholarMessages.filter((row) => !ids.has(row.conversation_id));
      if ((headers.prefer ?? "").includes("return=representation")) {
        return json(200, project(matched, url.searchParams.get("select"), table));
      }
      return new Response(null, { status: 204 });
    }
    // Prompt 45: the reading plans' writes. A journey's update may set finished_at alone (the grant); a deleted journey takes
    // its ticks with it (the cascade); a tick is deleted by its key.
    if (method === "PATCH" && table === "reading_journeys") {
      const extra = Object.keys(body ?? {}).filter((key) => key !== "finished_at");
      if (extra.length > 0) {
        state.violations.push(`grant: ${extra.join(", ")}`);
        return pgError(403, "42501", "permission denied for table reading_journeys");
      }
      matched.forEach((row) => Object.assign(row, body));
      return new Response(null, { status: 204 });
    }
    if (method === "DELETE" && table === "reading_journeys") {
      const ids = new Set(matched.map((row) => row.id));
      state.readingJourneys = state.readingJourneys.filter((row) => !ids.has(row.id));
      state.readingProgress = state.readingProgress.filter((row) => !ids.has(row.journey_id));
      return new Response(null, { status: 204 });
    }
    if (method === "DELETE" && table === "reading_progress") {
      state.readingProgress = state.readingProgress.filter((row) => !matched.includes(row));
      return new Response(null, { status: 204 });
    }
    if (method === "DELETE" && table === "plan_bookmarks") {
      state.planBookmarks = state.planBookmarks.filter((row) => !matched.includes(row));
      return new Response(null, { status: 204 });
    }
    if (method === "DELETE" && table === "bible_marks") {
      const { book, chapter, verse } = Object.fromEntries(params.map(([key, value]) => [key, value.replace(/^eq\./, "")]));
      if (book === undefined || chapter === undefined || verse === undefined) state.violations.push("bible_marks: a delete of more than one verse");
      state.markWrites.push({ book, chapter: Number(chapter), verse: Number(verse), gone: true });
      state.bibleMarks = state.bibleMarks.filter((row) => !matched.includes(row));
      return new Response(null, { status: 204 });
    }
    state.violations.push(`${method} ${table}`);
    return json(405, { message: "the fake server does not answer this" });
  }

  // ---- Scholar (step 38): the two functions as the real ones answer, without a model. An answer is fixed text after a verified
  // passage; a message that holds the test word HEAVY is a heavy moment (ABUSE: one whose help line is the domestic violence
  // line), answered for every plan, never counted, with no usage; one that holds HELLO is a greeting, answered with a welcome
  // (scholar-v3: its words alone, no title), and only a welcome carries the welcome field, as a function from before scholar-v3
  // sends none on any answer. Outside a heavy conversation Scholar is for Pro alone (2026-11-18): any other plan is refused by
  // its plan, and a Pro account spends credits. A spoken message needs its recording uploaded (chat-{messageId}), and its words
  // are fixed.
  const SCHOLAR_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const SCHOLAR_KEYS = ["conversationId", "messageId", "input", "entryId", "region"];
  const SPOKEN_WORDS = "These are the words the recording held";
  const SCHOLAR_PASSAGE = {
    type: "passage",
    reference: "Philippians 4:6\u20137",
    text: "Be anxious for nothing, but in everything, by prayer and petition, with thanksgiving, present your requests to God.",
  };

  function scholarConversationModel(row) {
    return {
      id: row.id,
      entryId: row.entry_id,
      title: row.title,
      isHeavy: row.is_heavy,
      lastMessageAt: row.last_message_at,
      createdAt: row.created_at,
    };
  }

  function scholarMessageModel(row) {
    const blocks = row.content.blocks.map((block) =>
      block.type === "passage"
        ? { type: "passage", scripture: { reference: block.reference, text: block.text, translation: "BSB", verified: true } }
        : { type: block.type, text: block.text }
    );
    return {
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role,
      replyTo: row.reply_to,
      inputType: row.input_type,
      status: row.status,
      errorCode: row.error_code,
      blocks,
      isHeavy: row.is_heavy,
      helpLine: row.role === "scholar" && row.is_heavy ? (row.content.help ?? "crisis") : null,
      ...(row.role === "scholar" && !row.is_heavy && row.content.welcome === true ? { welcome: true } : {}),
      createdAt: row.created_at,
    };
  }

  // The plan as the server holds it, and when Scholar opens for a trial still running (its end), else null.
  function scholarTier(sub) {
    return state.serverPlans[sub] ?? "free";
  }

  function scholarOpensAt(sub) {
    if (scholarTier(sub) !== "trial") return null;
    const ends = Date.parse(state.serverPlanEnds[sub] ?? "");
    return Number.isFinite(ends) && ends > clock.now ? new RealDate(ends).toISOString() : null;
  }

  // The refusal for an account Scholar is not part of: no numbers, and the day it opens for a trial (usage.ts planUsage).
  function scholarPlanUsage(kind, sub) {
    return { kind, used: 0, limit: 0, remaining: 0, resetsAt: scholarOpensAt(sub) };
  }

  // A Pro account's credits as they stand (usage.ts creditsUsage): a window that has ended, or none, is a whole allowance with
  // no renewal yet.
  function scholarCreditsUsage(sub) {
    const limit = state.scholarAllowance;
    const row = state.scholarCreditRows.find((item) => item.user_id === sub);
    const ends = row === undefined ? NaN : Date.parse(row.renews_at);
    if (!Number.isFinite(ends) || ends <= clock.now) return { kind: "credits", used: 0, limit, remaining: limit, resetsAt: null };
    const used = Math.max(0, row.used);
    return { kind: "credits", used, limit, remaining: Math.max(0, limit - used), resetsAt: new RealDate(ends).toISOString() };
  }

  // The free conversation (2026-11-20): the person's row, or null while none is claimed; whether this conversation may be it; its
  // messages as the answer carries them (usage.ts freeUsage); and the claim, as the server's claim does it (the first conversation
  // claims it; another conversation changes nothing).
  function scholarFreeRow(sub) {
    return state.scholarFreeUse.find((row) => row.user_id === sub) ?? null;
  }

  function scholarFreeOpen(sub, conversationId) {
    const row = scholarFreeRow(sub);
    return row === null || row.conversation_id === conversationId;
  }

  function scholarFreeUsage(messages) {
    const limit = state.scholarFreeMessages;
    const used = Math.max(0, messages);
    return { kind: "free", used, limit, remaining: Math.max(0, limit - used), resetsAt: null };
  }

  function claimScholarFree(sub, conversationId, message) {
    let row = scholarFreeRow(sub);
    if (row === null) {
      row = { user_id: sub, conversation_id: conversationId, messages: 0, created_at: stamp(clock.now), updated_at: stamp(clock.now) };
      state.scholarFreeUse.push(row);
    }
    if (row.conversation_id === conversationId && message) {
      row.messages += 1;
      row.updated_at = stamp(clock.now);
    }
  }

  // The free conversation's talk seconds so far: the talks that have ended in it.
  function scholarFreeTalkUsed(sub, conversationId) {
    return state.voiceTalks
      .filter((row) => row.sub === sub && row.conversationId === conversationId && row.free && row.ended)
      .reduce((sum, row) => sum + row.seconds, 0);
  }

  function scholarFreeTalkLeft(sub, conversationId) {
    const left = Math.max(0, state.scholarFreeTalkSeconds - scholarFreeTalkUsed(sub, conversationId));
    return left >= 30 ? left : 0;
  }

  // A spend, as spend_scholar_credits does it: a new row, and a row whose window has ended, start a window of their own
  // (used = the cost, renews_at = now + the window); a window that still runs adds the cost.
  function spendScholarCredits(sub, cost) {
    const fresh = { used: cost, renews_at: stamp(clock.now + state.scholarWindowMs) };
    let row = state.scholarCreditRows.find((item) => item.user_id === sub);
    if (row === undefined) {
      row = { user_id: sub, ...fresh, allowance: state.scholarAllowance, updated_at: stamp(clock.now) };
      state.scholarCreditRows.push(row);
      return;
    }
    if (Date.parse(row.renews_at) > clock.now) row.used += cost;
    else Object.assign(row, fresh);
    row.allowance = state.scholarAllowance;
    row.updated_at = stamp(clock.now);
  }

  function scholarTurn(body, sub) {
    const object = body !== null && typeof body === "object" && !Array.isArray(body);
    if (!object || Object.keys(body).some((key) => !SCHOLAR_KEYS.includes(key))) return fnError(400, "INVALID_REQUEST");
    const { conversationId, messageId, input, entryId } = body;
    if (!SCHOLAR_UUID.test(conversationId ?? "") || !SCHOLAR_UUID.test(messageId ?? "")) return fnError(400, "INVALID_REQUEST");
    const text = input?.type === "text" && typeof input.text === "string" ? input.text.trim() : null;
    const spoken = input?.type === "audio" && Number.isFinite(input.durationMs) && input.durationMs >= 1000 && input.durationMs <= 125_000;
    if (!spoken && (text === null || text.length === 0 || text.length > 2000)) return fnError(400, "INVALID_REQUEST");
    // A replay: the person's message already has its answer.
    const answered = state.scholarMessages.find((row) => row.reply_to === messageId && row.user_id === sub);
    if (answered !== undefined) {
      const conversation = state.scholarConversations.find((row) => row.id === answered.conversation_id);
      const message = state.scholarMessages.find((row) => row.id === messageId);
      const free = scholarFreeRow(sub);
      return json(200, {
        conversation: scholarConversationModel(conversation),
        message: scholarMessageModel(message),
        answer: scholarMessageModel(answered),
        usage: conversation.is_heavy
          ? null
          : scholarTier(sub) === "pro"
          ? scholarCreditsUsage(sub)
          : free !== null && free.conversation_id === conversation.id
          ? scholarFreeUsage(free.messages)
          : null,
      });
    }
    let conversation = state.scholarConversations.find((row) => row.id === conversationId);
    if (conversation !== undefined && conversation.user_id !== sub) return fnError(404, "NOT_FOUND");
    if (conversation === undefined && typeof entryId === "string") {
      if (!state.entries.some((row) => row.id === entryId && row.user_id === sub)) return fnError(404, "NOT_FOUND");
      conversation = state.scholarConversations.find((row) => row.entry_id === entryId && row.user_id === sub);
    }
    const at = stamp(clock.now);
    if (conversation === undefined) {
      const fromEntry = typeof entryId === "string" ? state.entries.find((row) => row.id === entryId) : undefined;
      conversation = {
        id: conversationId,
        user_id: sub,
        entry_id: fromEntry?.id ?? null,
        title: null,
        is_heavy: fromEntry?.is_crisis === true,
        last_message_at: at,
        created_at: at,
      };
      state.scholarConversations.push(conversation);
    }
    let words = text;
    if (spoken) {
      const saved = state.scholarMessages.find((row) => row.id === messageId);
      const savedWords = saved?.content.blocks.find((block) => block.type === "text")?.text ?? null;
      if (savedWords !== null) words = savedWords;
      else if (!state.uploads.some((call) => call.id === `chat-${messageId}`)) return fnError(404, "AUDIO_NOT_FOUND");
      else words = SPOKEN_WORDS;
    }
    const heavyNow = /HEAVY|ABUSE/.test(words);
    const welcomeNow = !heavyNow && /HELLO/.test(words);
    const help = /ABUSE/.test(words) ? "abuse" : "crisis";
    const personRow = {
      id: messageId,
      conversation_id: conversation.id,
      user_id: sub,
      role: "user",
      reply_to: null,
      input_type: spoken ? "audio" : "text",
      status: "pending",
      error_code: null,
      content: { blocks: [{ type: "text", text: words }] },
      is_heavy: heavyNow,
      claimed_at: at,
      created_at: at,
    };
    state.scholarMessages = state.scholarMessages.filter((row) => row.id !== messageId);
    state.scholarMessages.push(personRow);
    if (heavyNow) conversation.is_heavy = true;
    // An account that is not Pro: answered in its free conversation while a free message is left (2026-11-20), and told by its
    // plan otherwise. A heavy conversation is never counted.
    let freeMessage = false;
    if (!conversation.is_heavy) {
      const pro = scholarTier(sub) === "pro";
      const freeRow = scholarFreeRow(sub);
      freeMessage = !pro && scholarFreeOpen(sub, conversation.id) && (freeRow?.messages ?? 0) < state.scholarFreeMessages;
      const usage = pro ? scholarCreditsUsage(sub) : scholarPlanUsage("scholar_plan", sub);
      if ((!pro && !freeMessage) || (pro && usage.remaining <= 0)) {
        personRow.status = "failed";
        personRow.error_code = "LIMIT_REACHED";
        return json(402, { error: { code: "LIMIT_REACHED", message: "A fixed message", requestId: "req-1" }, usage });
      }
    }
    const answer = {
      id: `${messageId.slice(0, 24)}${pad(state.scholarMessages.length)}`,
      conversation_id: conversation.id,
      user_id: sub,
      role: "scholar",
      reply_to: messageId,
      input_type: null,
      status: "ready",
      error_code: null,
      content: heavyNow
        ? { blocks: [{ type: "text", text: "You do not carry this by yourself." }], help }
        : welcomeNow
        ? { blocks: [{ type: "text", text: "Welcome. Bring whatever you are carrying today. What is on your heart?" }], welcome: true }
        : { blocks: [SCHOLAR_PASSAGE, { type: "text", text: "Paul wrote this from prison.\n\nGod stands guard over your heart." }] },
      is_heavy: heavyNow,
      claimed_at: null,
      created_at: stamp(clock.now + 1),
    };
    personRow.status = "ready";
    personRow.claimed_at = null;
    state.scholarMessages.push(answer);
    conversation.last_message_at = answer.created_at;
    if (!conversation.is_heavy && !welcomeNow && conversation.title === null && conversation.entry_id === null) {
      conversation.title = "A question about peace";
    }
    if (conversation.is_heavy) conversation.title = null;
    let usage = null;
    if (!conversation.is_heavy && freeMessage) {
      claimScholarFree(sub, conversation.id, true);
      usage = scholarFreeUsage(scholarFreeRow(sub).messages);
    } else if (!conversation.is_heavy) {
      spendScholarCredits(sub, state.scholarMessageCost);
      usage = scholarCreditsUsage(sub);
    }
    return json(200, {
      conversation: scholarConversationModel(conversation),
      message: scholarMessageModel(personRow),
      answer: scholarMessageModel(answer),
      usage,
    });
  }

  // One part of a saved answer read aloud: two parts per answer. Outside a heavy conversation only Pro hears it (a trial is told
  // the day it opens), and part 0 checks and spends the credits, so an answer already started is never cut off. Since 2026-11-19
  // a request may name the voice to read it in (one lowercase word, as the real function checks), and the part's bytes say which
  // voice read it, so a check can tell the parts apart; the credits are the same in every voice.
  function scholarSpeak(body, sub) {
    const object = body !== null && typeof body === "object" && !Array.isArray(body);
    if (!object || Object.keys(body).some((key) => !["messageId", "part", "region", "voice"].includes(key))) {
      return fnError(400, "INVALID_REQUEST");
    }
    if (body.voice !== undefined && (typeof body.voice !== "string" || !/^[a-z]{1,32}$/.test(body.voice))) {
      return fnError(400, "INVALID_REQUEST");
    }
    const answer = state.scholarMessages.find((row) => row.id === body.messageId && row.user_id === sub && row.role === "scholar");
    if (answer === undefined || answer.status !== "ready") return fnError(404, "NOT_FOUND");
    if (!Number.isInteger(body.part) || body.part < 0 || body.part > 1) return fnError(400, "INVALID_REQUEST");
    const conversation = state.scholarConversations.find((row) => row.id === answer.conversation_id);
    if (!conversation.is_heavy) {
      const refuse = (usage) =>
        json(402, { error: { code: "LIMIT_REACHED", message: "A fixed message", requestId: "req-1" }, usage });
      if (scholarTier(sub) !== "pro") {
        // The free conversation's answers are read aloud free (2026-11-20); any other conversation is told by its plan.
        const free = scholarFreeRow(sub);
        if (free === null || free.conversation_id !== conversation.id) return refuse(scholarPlanUsage("listen_plan", sub));
      } else if (body.part === 0) {
        const usage = scholarCreditsUsage(sub);
        if (usage.remaining <= 0) return refuse(usage);
        spendScholarCredits(sub, state.scholarListenCost);
      }
    }
    // The free plan hears the default voice whatever it asks for (2026-11-20); a trial and Pro hear the voice they asked for.
    const voice = body.voice === undefined ? "standard" : scholarTier(sub) === "free" ? "warm" : body.voice;
    const audio = Buffer.from(`RIFF-${voice}-part-${body.part}`).toString("base64");
    return json(200, { part: body.part, parts: 2, audioBase64: audio, durationMs: 1500 });
  }

  // Step 39: a live talk starts as scholar-voice-start does, without ElevenLabs: the plan, the conversation (made when it is new;
  // a reflection's existing one wins), the month's time, and a token and a session that only name the talk. A key the body does
  // not know is refused, so no voice id and no user id can travel.
  const VOICE_KEYS = ["warm", "bright", "clear", "soft", "storyteller", "deep", "steady", "wise"];
  function voiceStart(body, sub) {
    const object = body !== null && typeof body === "object" && !Array.isArray(body);
    if (!object || Object.keys(body).some((key) => !["conversationId", "voice", "entryId", "region"].includes(key))) {
      return fnError(400, "INVALID_REQUEST");
    }
    if (!SCHOLAR_UUID.test(body.conversationId ?? "")) return fnError(400, "INVALID_REQUEST");
    let conversation = state.scholarConversations.find((row) => row.id === body.conversationId);
    if (conversation !== undefined && conversation.user_id !== sub) return fnError(404, "NOT_FOUND");
    const fromEntry = typeof body.entryId === "string" ? state.entries.find((row) => row.id === body.entryId && row.user_id === sub) : undefined;
    if (conversation === undefined && fromEntry !== undefined) {
      conversation = state.scholarConversations.find((row) => row.entry_id === fromEntry.id && row.user_id === sub);
    }
    const heavy = conversation?.is_heavy === true || (conversation === undefined && fromEntry?.is_crisis === true);
    const limitError = (kind, resetsAt) =>
      json(402, {
        error: { code: "LIMIT_REACHED", message: "A fixed message", requestId: "req-1" },
        usage: { kind, used: 0, limit: 0, remaining: 0, resetsAt },
      });
    // A live talk is part of Pro (a trial is told the day its plan begins), with the free conversation's few minutes for an
    // account that is not Pro (2026-11-20): never in a heavy conversation, never in another conversation, and only while its
    // talk time lasts (under half a minute counts as used up).
    const tier = scholarTier(sub);
    const conversationKey = conversation?.id ?? body.conversationId;
    let freeLeft = 0;
    if (tier !== "pro") {
      freeLeft = !heavy && scholarFreeOpen(sub, conversationKey) ? scholarFreeTalkLeft(sub, conversationKey) : 0;
      if (freeLeft === 0) return limitError("talk_plan", scholarOpensAt(sub));
    }
    if (tier === "pro" && !heavy && state.talkMonthLeft < 30) return limitError("talk_month", state.talkResetsAt);
    if (conversation === undefined) {
      const at = stamp(clock.now);
      conversation = {
        id: body.conversationId,
        user_id: sub,
        entry_id: fromEntry?.id ?? null,
        title: null,
        is_heavy: heavy,
        last_message_at: at,
        created_at: at,
      };
      state.scholarConversations.push(conversation);
    }
    // The free conversation is claimed by a talk in it, and the free plan has the default voice whatever it asks for.
    const free = tier !== "pro";
    if (free) claimScholarFree(sub, conversation.id, false);
    const talkId = `talk-${state.voiceTalks.length + 1}`;
    const voice = tier === "free" ? "warm" : VOICE_KEYS.includes(body.voice) ? body.voice : "warm";
    state.voiceTalks.push({ id: talkId, sub, conversationId: conversation.id, voice, heavy, ended: false, free, seconds: 0 });
    return json(200, {
      talkId,
      conversationId: conversation.id,
      conversationToken: `token-${talkId}`,
      session: `session-${talkId}`,
      voice,
      heavy,
      limits: heavy
        ? { talkSeconds: null, monthSecondsLeft: null, resetsAt: state.talkResetsAt }
        : free
        ? { talkSeconds: freeLeft, monthSecondsLeft: null, resetsAt: state.talkResetsAt }
        : { talkSeconds: Math.min(600, state.talkMonthLeft), monthSecondsLeft: state.talkMonthLeft, resetsAt: state.talkResetsAt },
      // The hum's switch (2026-11-26), as the real function sends it: a server before it sends none, and a heavy conversation
      // is always "off".
      ...(state.talkHum === undefined ? {} : { hum: heavy ? "off" : state.talkHum }),
    });
  }

  // The talk is over: its time is counted (never in a heavy one), and what is left of the month is answered.
  function voiceEnd(body, sub) {
    const object = body !== null && typeof body === "object" && !Array.isArray(body);
    if (!object || Object.keys(body).some((key) => key !== "talkId")) return fnError(400, "INVALID_REQUEST");
    const talk = state.voiceTalks.find((row) => row.id === body.talkId && row.sub === sub);
    if (talk === undefined) return fnError(404, "NOT_FOUND");
    if (!talk.ended && !talk.heavy && talk.free) talk.seconds = state.talkSecondsPerTalk;
    else if (!talk.ended && !talk.heavy) state.talkMonthLeft = Math.max(0, state.talkMonthLeft - state.talkSecondsPerTalk);
    talk.ended = true;
    // An account that is not Pro has no month: what is left of its free conversation's talk time (2026-11-20).
    if (talk.free) {
      return json(200, {
        limits: { talkSeconds: scholarFreeTalkLeft(sub, talk.conversationId), monthSecondsLeft: null, resetsAt: state.talkResetsAt },
      });
    }
    return json(200, {
      limits: talk.heavy
        ? { talkSeconds: null, monthSecondsLeft: null, resetsAt: state.talkResetsAt }
        : { talkSeconds: Math.min(600, state.talkMonthLeft), monthSecondsLeft: state.talkMonthLeft, resetsAt: state.talkResetsAt },
    });
  }

  // A check can hold a Scholar call and then answer it as the fake would (a scripted function that calls these).
  state.scholarRoutes = { turn: scholarTurn, speak: scholarSpeak, voiceStart, voiceEnd };

  // One of the Bible's files by its signed link (prompt 53): public text, asked for with no key and no token of the person's.
  async function signedBook(url, init) {
    const name = url.pathname.split("/").pop().replace(/\.json$/, "");
    const headers = init.headers instanceof Headers ? [...init.headers.keys()] : Object.keys(init.headers ?? {});
    if (headers.length > 0) state.violations.push(`a Bible file was asked for with ${headers.join(", ")}`);
    state.bookRequests.push(name);
    state.booksAtOnce.now += 1;
    state.booksAtOnce.most = Math.max(state.booksAtOnce.most, state.booksAtOnce.now);
    try {
      if (state.offline) throw new TypeError("Network request failed");
      const file = await withAbort(init.signal, Promise.resolve(state.bookFile(...name.split("-"))));
      if (file instanceof Response) return file;
      return file === null ? new Response("expired", { status: 400 }) : new Response(file, { status: 200 });
    } finally {
      state.booksAtOnce.now -= 1;
    }
  }

  async function fake(input, init = {}) {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.pathname.startsWith("/storage/v1/object/sign/bible-text/")) return signedBook(url, init);
    const rawHeaders = init.headers instanceof Headers ? [...init.headers.entries()] : Object.entries(init.headers ?? {});
    const headers = Object.fromEntries(rawHeaders.map(([k, v]) => [k.toLowerCase(), v]));
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
    state.requests.push({ method, path: url.pathname, search: url.search, headers, body });
    if (state.offline) throw new TypeError("Network request failed");
    // A check's own answer for one request (prompt 47: a finish that fails once, to show the next group journey's start waits
    // behind it). It answers a Response, or nothing to let the request through.
    const forced = state.forceResponse?.({ method, path: url.pathname, search: url.search, body });
    if (forced) return forced;
    if (headers.apikey !== PUBLISHABLE_KEY) state.violations.push("the publishable key was not sent as apikey");
    const bearer = (headers.authorization ?? "").replace(/^Bearer /, "");
    if (bearer === PUBLISHABLE_KEY) state.violations.push("the publishable key was sent as the bearer token");
    await withAbort(init.signal, state.gate ?? Promise.resolve());
    const sub = state.tokens[bearer];
    if (url.pathname.startsWith("/functions/v1/")) {
      const name = url.pathname.slice("/functions/v1/".length);
      if (!sub) return fnError(401, "UNAUTHORIZED");
      const call = { name, headers, body, sub };
      state.functionCalls.push(call);
      const next = state.functions[name]?.shift();
      if (next !== undefined) return withAbort(init.signal, Promise.resolve(next(call)));
      if (name === "process-entry") {
        const made = state.makeEntry(body, sub);
        state.entries.push(made.row);
        state.affirmations.push(...made.affirmations);
        return json(200, made.response);
      }
      if (name === "sync-subscription") {
        const tier = state.revenueCatPlans[sub] ?? "free";
        state.serverPlans[sub] = tier;
        return json(200, { tier, expiresAt: null });
      }
      if (name === "delete-entry") {
        // Step 29b: the caller's own entry and its affirmations go; another person's entry and a missing one are the same 404.
        const index = state.entries.findIndex((row) => row.id === body?.entryId && row.user_id === sub);
        if (index < 0) return fnError(404, "NOT_FOUND");
        const [gone] = state.entries.splice(index, 1);
        for (let i = state.affirmations.length - 1; i >= 0; i -= 1) {
          if (state.affirmations[i].entry_id === gone.id) state.affirmations.splice(i, 1);
        }
        state.deletedEntries.push(gone.id);
        return json(200, { deleted: true });
      }
      if (name === "add-affirmation") {
        // 2026-11-09: one more affirmation for the caller's finished reflection, at the next position with no slot, and the whole
        // list in position order. A foreign or missing entry is 404; one with ten already is 409 AFFIRMATION_LIMIT. The real
        // function writes what the model gives; the fake gives a fixed one, and takes a lock-screen slot over when the test
        // asks it to (state.addFeatures).
        const entry = state.entries.find((row) => row.id === body?.entryId && row.user_id === sub && row.processing_status === "ready");
        if (!entry) return fnError(404, "NOT_FOUND");
        const own = state.affirmations.filter((row) => row.entry_id === entry.id);
        if (own.length >= 10) return fnError(409, "AFFIRMATION_LIMIT");
        const position = Math.max(own.length, ...own.map((row) => row.position ?? 0)) + 1;
        const feature = state.addFeatures.shift() ?? null;
        if (feature !== null) for (const row of own) if (row.time_slot === feature) row.time_slot = null;
        state.affirmations.push({
          ...affirmationRows(entry.id, sub)[0],
          id: `aff-${entry.id.slice(-12)}-p${position}`,
          time_slot: feature,
          position,
          headline: `Headline ${position}`,
          affirmation_text: `Text ${position}`,
          verse_reference: "Psalm 46:1",
          verse_text: "God is our refuge and strength,\nan ever-present help in times of trouble.",
        });
        const list = state.affirmations.filter((row) => row.entry_id === entry.id).sort((a, b) => a.position - b.position);
        return json(200, { affirmations: list.map(affirmationModel) });
      }
      if (name === "scholar-turn") return scholarTurn(body, sub);
      if (name === "scholar-speak") return scholarSpeak(body, sub);
      if (name === "scholar-voice-start") return voiceStart(body, sub);
      if (name === "scholar-voice-end") return voiceEnd(body, sub);
      if (name === "export-data") {
        // Step 31: a link to the caller's ZIP, valid for an hour, as the real function signs it.
        const expiresAt = new RealDate(clock.now + 3600_000).toISOString();
        const url = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/sign/exports/${sub}/export.zip?token=signed&download=gracehush-journal.zip`;
        return json(200, { url, expiresAt, partial: false, reused: false, sizeBytes: 2048 });
      }
      if (name === "delete-account") {
        const isObject = body !== null && typeof body === "object" && !Array.isArray(body);
        const { confirm, appleAuthorizationCode: code, ...others } = isObject ? body : {};
        const goodCode = code === undefined || (typeof code === "string" && code !== "" && code.length <= 4096);
        const exact = confirm === "DELETE" && Object.keys(others).length === 0 && goodCode;
        if (!exact) return fnError(400, "INVALID_REQUEST");
        for (const list of [state.entries, state.affirmations]) {
          for (let i = list.length - 1; i >= 0; i -= 1) if (list[i].user_id === sub) list.splice(i, 1);
        }
        state.deletedAccounts.push(sub);
        state.appleCodesSent.push(code !== undefined);
        return json(200, { deleted: true });
      }
      if (name === "read-plan") {
        // Prompt 45: the app sends a plan id and nothing else; a plan the catalog does not have is 404.
        const keys = body !== null && typeof body === "object" ? Object.keys(body).sort().join(",") : "";
        if (keys !== "planId") state.violations.push(`read-plan was sent "${keys}"`);
        if (!READING_PLAN_IDS.includes(body?.planId)) return fnError(404, "NOT_FOUND");
        return json(200, readPlanAnswer(body.planId));
      }
      if (name === "read-bible") {
        // Prompt 43: the app sends a book and a chapter, or a reference, and nothing else; since prompt 43b always with the
        // translation to read it in, one of the four.
        const keys = body !== null && typeof body === "object" ? Object.keys(body).sort().join(",") : "";
        const whole = keys === "translation,whole" && body.whole === true;
        if (!whole && keys !== "bookId,chapter,translation" && keys !== "reference,translation") state.violations.push(`read-bible was sent "${keys}"`);
        if (!BIBLE_TRANSLATIONS.includes(body?.translation)) state.violations.push("read-bible was sent an unknown translation");
        if (whole) return json(200, wholeBibleAnswer(state, body));
        return json(200, readBibleAnswer(state, body));
      }
      if (name === "read-bible-audio") {
        // Prompt 46: the app names a part of a reading by its place in the plan (the plan, the day, the position and the part),
        // never by a range, and nothing else.
        // Since prompt 43b always with the translation to read it in, one of the four. Prompt 51: or the verse of the day by its
        // place alone, never a date.
        // Prompt 58: a guided prayer's words, asked by the passage alone, or one of its parts, with the version of the words shown.
        const keys = body !== null && typeof body === "object" ? Object.keys(body).sort().join(",") : "";
        const placeKeys = Object.keys(body?.verseOfDay ?? body?.guidedPrayer ?? {}).sort().join(",");
        const asksPlace = ["translation,verseOfDay", "guidedPrayer", "guidedPrayer,part,translation,version"].includes(keys) && placeKeys === "book,chapter,first,last";
        // 2026-12-28: or a whole chapter by its book and number, for the Bible tab's Listen: never a range.
        const asksChapter = keys === "chapter,part,translation" && Object.keys(body.chapter ?? {}).sort().join(",") === "book,chapter";
        if (keys !== "day,part,planId,position,translation" && !asksPlace && !asksChapter) state.violations.push(`read-bible-audio was sent "${keys}" "${placeKeys}"`);
        if (keys !== "guidedPrayer" && !BIBLE_TRANSLATIONS.includes(body?.translation)) state.violations.push("read-bible-audio was sent an unknown translation");
        return readBibleAudioAnswer(state, body);
      }
      return json(200, { scripture: null });
    }
    if (!sub) return json(401, { code: "PGRST301", message: "JWT invalid", details: null, hint: null });
    if (url.pathname === "/rest/v1/rpc/reflection_streak_days") {
      const call = { method, body, sub };
      state.streakCalls.push(call);
      const scripted = state.streak.shift();
      if (scripted !== undefined) return withAbort(init.signal, Promise.resolve(typeof scripted === "function" ? scripted(call) : scripted));
      if (typeof body?.tz !== "string") return json(400, { code: "PGRST202", message: "no such function", details: null, hint: null });
      return json(200, streakOf(sub, body.tz));
    }
    const tables = [
      "journal_entries",
      "daily_affirmations",
      "scholar_conversations",
      "scholar_messages",
      "scholar_credits",
      "scholar_free_use",
      "reading_journeys",
      "reading_progress",
      "plan_bookmarks",
      "bible_marks",
      "bible_days",
    ];
    for (const table of GROUP_TABLES) {
      if (url.pathname === `/rest/v1/${table}`) return groupRest(table, method, url, headers, body, sub);
    }
    for (const table of tables) {
      if (url.pathname === `/rest/v1/${table}`) {
        const scripted = state.rest[table].shift();
        if (scripted !== undefined) return withAbort(init.signal, Promise.resolve(typeof scripted === "function" ? scripted() : scripted));
        return rest(table, method, url, headers, body, sub);
      }
    }
    return json(404, { message: "the fake server has no such route" });
  }

  return { fake, state };
}

// ------------------------------------------------------------------ the upload (services/mediaUpload)
function makeUpload() {
  const upload = { calls: [], script: [] };
  upload.module = {
    __esModule: true,
    rawRecordingPath: (userId, clientEntryId) => `${userId}/raw/${clientEntryId}.m4a`,
    uploadRawRecording: async (audio, userId) => {
      upload.calls.push({ id: audio.clientEntryId, uri: audio.uri, userId });
      const next = upload.script.shift();
      if (next === undefined) return { ok: true, path: `${userId}/raw/${audio.clientEntryId}.m4a` };
      return typeof next === "function" ? next(audio) : next;
    },
  };
  return upload;
}

// ------------------------------------------------------------------ Realtime (step 33)
// A stand-in for src/services/realtime.ts that never connects. Every suite but supabase/tests/realtime uses it: the real service
// would open a WebSocket to the fake project's address from inside a check. `calls` records starts and stops.
function makeRealtimeFake() {
  const calls = [];
  return {
    calls,
    module: {
      __esModule: true,
      startRealtime: () => void calls.push("start"),
      stopRealtime: async () => void calls.push("stop"),
      subscribeRealtime: () => () => undefined,
      isRealtimeLive: () => false,
    },
  };
}

// ------------------------------------------------------------------ one world per check
// `realtime: "real"` loads the real Realtime service (supabase/tests/realtime fakes the channel on the real client instead).
function makeLiveWorld({
  userId = "user_a",
  token = "tokA",
  tier = "free",
  fakes: extraFakes = {},
  realtime = "fake",
  aiPermission = "fake",
  scholarPlayer = "fake",
  readingPlayer = "fake",
  verseAudio = "fake",
  // The real reading player names its files and lets go of a prayer through the real service.
  guidedPrayer = readingPlayer,
  pushRegistration = "fake",
  groupFacts = "fake",
  wholeBible = "fake",
} = {}) {
  const sqlite = offline.makeSqlite();
  const secure = offline.makeSecureStore();
  const net = offline.makeNetInfo();
  const appState = recording.makeAppState();
  const recordings = offline.makeRecordings();
  recordings.module.recordingUri = (clientEntryId) => `file:///recordings/${clientEntryId}.m4a`;
  const server = makeServer();
  const upload = makeUpload();
  // Scholar's fake finds a spoken message's recording among the uploads the app made (step 38).
  server.state.uploads = upload.calls;
  // How many rows of the read cache were opened (decrypted): a screen must not open the whole cache to show one page.
  const counts = { decrypts: 0 };
  const crypto = offline.makeCrypto();
  const decrypt = crypto.aesDecryptAsync;
  crypto.aesDecryptAsync = async (...args) => {
    counts.decrypts += 1;
    return decrypt(...args);
  };
  const { react, renderHook } = shared;
  const realFetch = globalThis.fetch;
  globalThis.fetch = server.fake;
  // The screen's focus (2026-11-18). By default the screen is in front; a check covers it with `world.setFocused(false)` and shows
  // it again with `true`. Like the real useFocusEffect, the effect runs while the screen is focused, its cleanup runs when the
  // screen is covered or unmounted, and it runs again when the screen is shown.
  let focused = true;
  const focusListeners = new Set();
  const useFocusEffectFake = (effect) => {
    const [isFocused, setIsFocused] = react.useState(focused);
    react.useEffect(() => {
      focusListeners.add(setIsFocused);
      return () => void focusListeners.delete(setIsFocused);
    }, []);
    react.useEffect(() => (isFocused ? effect() : undefined), [effect, isFocused]);
  };
  const fakes = {
    "expo-sqlite": sqlite.module,
    "expo-crypto": crypto,
    "expo-secure-store": secure.module,
    "@react-native-community/netinfo": net.module,
    "react-native": appState.module,
    "@/services/recordingFiles": recordings.module,
    "@/services/mediaUpload": upload.module,
    "@react-navigation/native": { useFocusEffect: useFocusEffectFake },
    react,
  };
  // Step 28: Journal asks the affirmation notifications to be planned again after its first page. The scheduler needs
  // expo-notifications, which plain Node cannot load, so it is counted here (supabase/tests/notifications checks it).
  // 2026-11-17: the screen also follows the scheduler's word calendar; here a check fires it by hand (`world.calendarChanged()`).
  let affirmationRequests = 0;
  const calendarListeners = new Set();
  fakes["@/services/affirmationScheduler"] = {
    requestAffirmationReschedule: () => {
      affirmationRequests += 1;
    },
    subscribeWordCalendar: (listener) => {
      calendarListeners.add(listener);
      return () => void calendarListeners.delete(listener);
    },
  };
  // Prompt 44: Today deletes an entry through services/entryDeletion (as Prayers has since prompt 42), which loads the player
  // store and the downloaded audio: plain Node cannot load expo-audio or expo-file-system, so they are faked unless a check
  // brings its own (supabase/tests/deletion checks the service against its own stand-ins, supabase/tests/playback the real ones).
  fakes["@/store/playerStore"] = { __esModule: true, usePlayerStore: { getState: () => ({ entryId: null, stop: () => {} }) } };
  fakes["@/services/devotionalAudio"] = { __esModule: true, forgetDevotionalFile: () => {} };
  // Prompt 53: the whole Bible kept on the phone needs expo-file-system, which plain Node cannot load. A stand-in keeps nothing, so
  // a chapter comes from the phone's kept chapters and the server, as before (supabase/tests/bible-search runs the real one).
  if (wholeBible === "fake") {
    fakes["@/db/bibleText"] = {
      __esModule: true,
      readBookChapter: async () => null,
      keptBooks: async () => new Map(),
      keepBook: async () => undefined,
      searchVerses: async () => null,
      clearBibleText: async () => undefined,
    };
    // And nothing is brought: the Bible home begins it as it opens.
    fakes["@/services/wholeBible"] = {
      __esModule: true,
      openWholeBible: async () => undefined,
      getWholeBible: async () => undefined,
      stopWholeBible: () => undefined,
    };
  } else fakes["expo-file-system"] = sqlite.fileSystem;
  // Step 34: the analytics service imports PostHog and expo-constants, which plain Node cannot load. A stand-in records
  // every event the app would send (supabase/tests/analytics checks the real service).
  const analyticsCalls = [];
  fakes["@/services/analytics"] = {
    __esModule: true,
    track: (...args) => void analyticsCalls.push(args),
    trackCurrentScreen: () => undefined,
    startAnalytics: () => undefined,
    resetAnalytics: async () => undefined,
    flushAnalytics: async () => undefined,
  };
  // 2026-11-09: Journal gives the success tap when a reflection finishes (New Entry used to). expo-haptics cannot load in
  // plain Node, so a stand-in records which tap was asked for.
  const hapticsCalls = [];
  fakes["@/services/haptics"] = {
    __esModule: true,
    haptics: Object.fromEntries(["selection", "light", "medium", "success"].map((name) => [name, () => void hapticsCalls.push(name)])),
  };
  const realtimeFake = makeRealtimeFake();
  if (realtime === "fake") fakes["@/services/realtime"] = realtimeFake.module;
  // Step 38: Scholar's voice needs expo-audio, which plain Node cannot load. A stand-in counts the stops and the clears
  // (supabase/tests/scholar runs the real player with scholarPlayer: "real" and fakes of its own).
  const scholarAudio = { stops: 0, clears: 0 };
  if (scholarPlayer === "fake") {
    fakes["@/services/scholarPlayer"] = {
      __esModule: true,
      stopScholarAudio: () => void (scholarAudio.stops += 1),
      clearScholarAudio: () => void (scholarAudio.clears += 1),
      playScholarAnswer: async () => undefined,
      getScholarListenState: () => ({ phase: "idle" }),
      subscribeScholarListen: () => () => undefined,
    };
  }
  // Prompt 46: the day's readings' player needs expo-audio's playlist and expo-file-system, which plain Node cannot load. A
  // stand-in counts what recorder.ts, talkAudio.ts and account.ts ask of it, and keeps each day a card asks it to start
  // (useReadingPlans' listenToDay; supabase/tests/reading-plans/listen.cjs runs the
  // real player with readingPlayer: "real" and fakes of its own).
  // `point`: where a check says the voice is (listenPoint); a listen that begins has none until a check gives it one, as the real
  // player has none until a part is loaded. A listen told where to begin is kept with its `from`.
  // `translation`: what a check says the voice reads in (listenTranslation), null for none; a listen told where to begin reads in the
  // translation it is told, unless a check makes the player `deaf` to it. `brought`: the parts asked to the phone ahead of a listen
  // (bringPart); each is here at once, or when the promise a check left in `coming` is kept.
  const readingAudio = { pauses: 0, stops: 0, clears: 0, starts: [], handovers: [], pressed: [], point: null, translation: null, deaf: false, brought: [], coming: null };
  if (readingPlayer === "fake") {
    fakes["@/services/readingPlayer"] = {
      __esModule: true,
      startReadings: async (input, from) => {
        readingAudio.point = null;
        if (from !== undefined && !readingAudio.deaf) readingAudio.translation = from.translation;
        readingAudio.starts.push(from === undefined ? input : { ...input, from });
      },
      listenPoint: () => readingAudio.point,
      listenTranslation: () => readingAudio.translation,
      bringPart: async (input, translation, part) => {
        readingAudio.brought.push([translation, part.position, part.part]);
        await readingAudio.coming;
        return true;
      },
      pauseReadings: () => void (readingAudio.pauses += 1),
      stopReadings: () => void (readingAudio.stops += 1),
      // The controls a drawn player presses, by name.
      ...Object.fromEntries(
        ["toggleReadings", "retryReadings", "nextReading", "previousReading", "seekReadingTo", "setReadingRate", "previewReadingMusic", "stopReadingMusicPreview"].map((name) => [
          name,
          (...args) => void readingAudio.pressed.push([name, ...args]),
        ]),
      ),
      hearAsJourney: (planId, journeyId) => void readingAudio.handovers.push([planId, journeyId]),
      clearReadingAudio: async () => void (readingAudio.clears += 1),
    };
  }
  // Prompt 51: the verse of the day's voice needs expo-audio and expo-file-system too. Sign-out clears its file: a stand-in counts
  // that (supabase/tests/verse-of-day/app.cjs runs the real service with verseAudio: "real" and fakes of its own).
  const verseAudioCalls = { clears: 0 };
  if (verseAudio === "fake") {
    fakes["@/services/verseAudio"] = { __esModule: true, clearVerseAudio: () => void (verseAudioCalls.clears += 1) };
  }
  // Prompt 58: the guided prayer's words live in a folder of the phone's cache (expo-file-system again). A stand-in knows of no prayer, so
  // no row is drawn, and counts what sign-out asks of it (supabase/tests/guided-prayer/app.cjs runs the real service with guidedPrayer:
  // "real" and fakes of its own).
  const guidedPrayerCalls = { looks: 0, forgets: 0 };
  if (guidedPrayer === "fake") {
    fakes["@/services/guidedPrayer"] = {
      __esModule: true,
      lookForPrayer: async () => void (guidedPrayerCalls.looks += 1),
      knownPrayer: () => null,
      subscribeGuidedPrayer: () => () => undefined,
      forgetGuidedPrayer: () => void (guidedPrayerCalls.forgets += 1),
    };
  }
  // Step 39: the live talk's own sound (the players, the keep-awake tag and the playback mode) needs expo-audio and
  // expo-keep-awake. A stand-in records the calls in order; the talk service itself is real.
  const talkAudio = { calls: [] };
  fakes["@/services/talkAudio"] = {
    __esModule: true,
    quietBeforeTalk: () => void talkAudio.calls.push("quiet"),
    holdAwake: (on) => void talkAudio.calls.push(on ? "awake" : "asleep"),
    restorePlaybackMode: async () => void talkAudio.calls.push("playback mode"),
  };
  // 2026-11-26: Scholar's wordless "mm" plays bundled takes (the native mixer on an iPhone, expo-audio elsewhere), and since
  // 2026-11-27 a spoken presence line takes turns with it ("line"). A stand-in records its calls in the same list, so the order against the talk's own sound shows (supabase/tests/scholar checks the real
  // player with fakes of its own). `talkAudio.noHum` is a phone that cannot play one: an iPhone build without the mixer.
  fakes["@/services/talkHum"] = {
    __esModule: true,
    prepareTalkHum: (voice) => {
      if (talkAudio.noHum) return false;
      talkAudio.calls.push(`hum takes ${voice}`);
      return true;
    },
    playTalkHum: async (sound) => {
      talkAudio.calls.push(sound === "line" ? "line" : "hum");
      return true;
    },
    releaseTalkHum: () => void talkAudio.calls.push("hum takes released"),
  };
  // 2026-11-18: the trial-end reminder needs expo-notifications behind services/notifications.ts, which plain Node cannot load
  // (supabase/tests/trial-reminder checks the real service). The paywall hook, sign-out and the plan watch only call these, so a
  // stand-in records what they asked for. By default the phone offers no reminder, so no other suite sees a switch.
  const trialReminderCalls = { cleared: 0, reconciled: [], scheduled: [], tests: 0 };
  fakes["@/services/trialReminder"] = {
    __esModule: true,
    canOfferTrialReminder: async () => false,
    scheduleTrialReminder: async (endsAtMs) => {
      trialReminderCalls.scheduled.push(endsAtMs);
      return { status: "skipped" };
    },
    clearTrialReminder: async () => void (trialReminderCalls.cleared += 1),
    reconcileTrialReminder: async (trial) => void trialReminderCalls.reconciled.push(trial),
    scheduleTestTrialReminder: async () => void (trialReminderCalls.tests += 1),
  };
  // Prompt 45: the reading plans' daily reminder needs expo-notifications too (supabase/tests/reading-plans/app.cjs checks the
  // real service on the notifications world). Sign-out clears it and the screens switch it: a stand-in records both.
  const readingReminderCalls = { cleared: 0, enabled: 0, replanned: 0 };
  fakes["@/services/readingReminder"] = {
    __esModule: true,
    enableReadingReminder: async () => {
      readingReminderCalls.enabled += 1;
      return "on";
    },
    replanReadingReminder: async () => void (readingReminderCalls.replanned += 1),
    clearReadingReminder: async () => void (readingReminderCalls.cleared += 1),
    startReadingReminder: () => () => undefined,
  };
  // Prompt 48: the push token needs expo-notifications and expo-constants behind services/notifications.ts, which plain Node
  // cannot load (supabase/tests/notifications checks the real service with pushRegistration: "real"). A stand-in records what
  // the groups, sign-out and the session ask of it, in order.
  const pushCalls = [];
  if (pushRegistration === "fake") {
    fakes["@/services/pushRegistration"] = {
      __esModule: true,
      startPushRegistration: () => {
        pushCalls.push("start");
        return () => void pushCalls.push("stop");
      },
      // `world.neverAnswered` is a phone that never answered the notification question: the screen is told to ask it.
      pushAfterJoin: async (ask) => {
        pushCalls.push("after join");
        if (world.neverAnswered) ask();
      },
      allowPushNotifications: async () => void pushCalls.push("allow"),
      pushGroupsRead: (count) => void pushCalls.push(`groups read ${count}`),
      pushFriendsRead: () => void pushCalls.push("friends read"),
      removePushTokenAtSignOut: async () => void pushCalls.push("sign out"),
    };
  }
  // Prompt 48: a member's two facts are worked out from the reading plans and sent by services/groupFacts. A stand-in records
  // when they are asked to go and which group's are forgotten (supabase/tests/reading-groups checks the real service with
  // groupFacts: "real").
  const factsCalls = [];
  if (groupFacts === "fake") {
    fakes["@/services/groupFacts"] = {
      __esModule: true,
      shareGroupFacts: async () => void factsCalls.push("share"),
      forgetSentFacts: (groupId) => void factsCalls.push(`forget ${groupId}`),
      startGroupFacts: () => {
        factsCalls.push("start");
        return () => void factsCalls.push("stop");
      },
    };
  }
  // 2026-11-20: the picture of the Today tab's word card needs expo-file-system and react-native, which plain Node cannot load
  // (supabase/tests/share-card checks the real service). Sign-out only deletes the pictures, so a stand-in counts that, and no
  // picture can be made here, as in Expo Go.
  const wordPictures = { deleted: 0 };
  fakes["@/services/wordCardShare"] = {
    __esModule: true,
    canShareWordPicture: () => false,
    makeWordPicture: async () => null,
    deleteWordPictures: () => void (wordPictures.deleted += 1),
  };
  // The account has allowed Google's AI in every suite but supabase/tests/ai-permission, which checks the real answer.
  // Step 39: and its voice to ElevenLabs, in the default voice.
  if (aiPermission === "fake") {
    fakes["@/services/aiPermission"] = {
      __esModule: true,
      hasAiPermission: () => true,
      hasVoicePermission: () => true,
      getScholarVoice: () => "warm",
    };
  }
  // A suite can fake more modules that plain Node cannot load (step 29b: the player store and the devotional files).
  Object.assign(fakes, extraFakes);
  const env = makeEnv({ fakes });
  const logs = [];
  const real = { log: console.log, info: console.info, warn: console.warn };
  console.log = console.info = console.warn = (...args) => void logs.push(args.map(String).join(" "));
  const world = {
    env,
    use: (spec) => env.use(spec),
    sqlite,
    secure,
    net,
    appState,
    recordings,
    server,
    upload,
    counts,
    realtimeCalls: realtimeFake.calls,
    analyticsCalls,
    hapticsCalls,
    scholarAudio,
    readingAudio,
    verseAudioCalls,
    guidedPrayerCalls,
    talkAudio,
    trialReminderCalls,
    readingReminderCalls,
    pushCalls,
    factsCalls,
    wordPictures,
    affirmationRequests: () => affirmationRequests,
    calendarChanged: () => [...calendarListeners].forEach((listener) => listener()),
    calendarListeners: () => calendarListeners.size,
    setFocused: (value) => {
      focused = value;
      [...focusListeners].forEach((setIsFocused) => setIsFocused(value));
    },
    renderHook,
    logs,
    userId,
    // The signed-in session and the user's own database, as the auth bridge sets them up, with the profile the first sync
    // would have saved (so Profile data opens at once, as it does after the first launch).
    async signIn({ id = userId, getToken = async () => token, plan = tier } = {}) {
      const prefs = env.use("@/store/profilePrefsStore").useProfilePrefsStore;
      await prefs.persist.rehydrate();
      await env.use("@/store/onboardingStore").useOnboardingStore.persist.rehydrate();
      prefs.getState().saveSnapshot(id, {
        createdAt: "2026-10-01T12:00:00.000Z",
        subscriptionTier: plan,
        syncedAt: new RealDate(clock.now).toISOString(),
        affirmationsEnabled: true,
        ambientSound: "off",
        ambientVolume: 0.5,
      });
      env.use("@/services/supabaseClient").setSupabaseSession({ userId: id, getToken });
      await env.use("@/db/database").openUserDatabase(id);
      env.use("@/store/offlineStore").useOfflineStore.getState().setDatabase("ready");
    },
    // The sync engine, started the way the auth bridge starts it.
    async startEngine(id = userId) {
      await env.use("@/services/offlineSession").startOfflineSession(id);
      await settle();
    },
    close() {
      try {
        env.use("@/services/syncEngine").stopSyncEngine();
      } catch {
        // The module was never loaded in this world.
      }
      globalThis.fetch = realFetch;
      console.log = real.log;
      console.info = real.info;
      console.warn = real.warn;
      sqlite.cleanup();
    },
  };
  return world;
}

module.exports = {
  makeLiveWorld,
  makeServer,
  bibleBlocks,
  readPlanAnswer,
  readBibleAudioAnswer,
  READING_PART_MS,
  PRAYER_PART_MS,
  READING_PARTS,
  READING_PLAN_IDS,
  serverRow,
  affirmationRows,
  readyResult,
  crisisResult,
  fnError,
  limitBody,
  json,
  stamp,
  fixtures,
  shared,
  installVirtualDate,
  uninstallVirtualDate,
  installClock,
  uninstallClock,
  clock,
  advance,
  flush,
  settle,
  makeEnv,
  BASE,
  PUBLISHABLE_KEY,
};
