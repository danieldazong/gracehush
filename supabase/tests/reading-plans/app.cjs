// The prompt 45 checks: the reading plans on the phone. They run the app's real TypeScript (the read-plan gateway, the plans'
// tables and change queue in the phone's database, the repository, the sync engine, the two hooks, the reminder's planner and
// service, and the tap routing) in Node. The data runs on the journal-data world: the real supabase-js client against a fake
// Supabase whose two reading tables keep the migration's grants and rules (one unfinished journey per plan, at most three, a
// tick only on the caller's own journey) and record everything the database or AGENTS.md would refuse. The reminder runs on
// the notifications world, a fake of expo-notifications 58 shaped like iOS and Android, on a virtual clock. The last checks
// read the shipped files. Every check ends by asserting that nothing refused was sent and that the development log holds no
// account, id, plan, date or place in the Bible.
//
//   node --no-warnings supabase/tests/reading-plans/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/reading-plans/app.cjs
//
// What it cannot show is the phone: the screens, the lock screen and a tap in Expo Go. Those are the walk-through's.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either);
//   FAILFAST=1 stops at the first failure; TIMINGS=1 prints how long each check took.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
// The journal-data world first: it hands zustand its small React when zustand first loads.
const W = require("../journal-data/world.cjs");
const N = require("../notifications/world.cjs");

const REPO = process.env.GRACEHUSH_REPO;
let passed = 0;
const failures = [];
// What the app wrote to the console outside a journal-data world (which keeps a log of its own).
const output = [];
for (const level of ["log", "info", "warn", "error"]) {
  console[level] = (...args) => void output.push(args.map(String).join(" "));
}
let running = null;
let finished = false;
let stopped = false;
const realSetTimeout = setTimeout;
const realClearTimeout = clearTimeout;
const CHECK_LIMIT_MS = 20_000;
process.on("exit", () => {
  if (finished) return;
  fs.writeSync(1, `${passed} passed, stopped while running: ${running}\n`);
  process.exitCode = 1;
});

// What must never reach the development log: an account, a token, a plan, a journey, a date, an identifier or a place in
// the Bible.
const FORBIDDEN_IN_LOGS = [
  "user_a",
  "user_b",
  "tokA",
  "Genesis",
  "Matthew",
  "Psalm",
  "traditional-order",
  "chronological-",
  "balanced-",
  "read-20",
  "2026-",
  "2027-",
  "2028-",
  "2029-",
  "one_open_per_plan",
];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
function assertQuiet(lines) {
  for (const line of lines) {
    for (const word of FORBIDDEN_IN_LOGS) {
      assert.ok(!line.includes(word), `the development log holds "${word}": ${line.slice(0, 120)}`);
    }
    assert.ok(!UUID.test(line), `the development log holds an id: ${line.slice(0, 120)}`);
  }
}

const wanted = (name) =>
  process.env.ONLY === undefined || process.env.ONLY.split("|").some((part) => name.includes(part));
const limitAfter = () =>
  new Promise((_, reject) => {
    pendingLimit = realSetTimeout(
      () => reject(new Error("the check never finished: a promise was never settled")),
      CHECK_LIMIT_MS,
    );
  });
let pendingLimit;
function record(name, error) {
  failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 7).join("\n    ")}`);
  if (process.env.FAILFAST) stopped = true;
}
function timing(name, startedAt) {
  if (process.env.TIMINGS) {
    process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
  }
}

// A check on the journal-data world: the real database, repository, engine and hooks against the fake server. `options.now`
// sets the clock (the fake's BASE, Sunday 25 October 2026 12:00 UTC, otherwise); `options.signIn === false` leaves the
// account signed out.
async function test(name, run, options = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = options.now ?? W.BASE;
  const w = W.makeLiveWorld(options);
  try {
    if (options.signIn !== false) await w.signIn();
    await Promise.race([run(w), limitAfter()]);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the database or AGENTS.md refuses");
    assertQuiet(w.logs);
    passed += 1;
  } catch (error) {
    record(name, error);
  } finally {
    realClearTimeout(pendingLimit);
    w.close();
    W.uninstallVirtualDate();
    W.uninstallClock();
    timing(name, startedAt);
  }
}

// A check on the notifications world (the reminder service and the tap routing), or on the shipped files alone.
async function ntest(name, run) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  output.length = 0;
  try {
    await Promise.race([run(), limitAfter()]);
    assertQuiet(output);
    passed += 1;
  } catch (error) {
    record(name, error);
  } finally {
    realClearTimeout(pendingLimit);
    N.uninstallClock();
    timing(name, startedAt);
  }
}

// ------------------------------------------------------------------ helpers
const read = (relative) => fs.readFileSync(path.join(REPO, relative), "utf8").replace(/\r\n/g, "\n");
const has = (text, needle, why) => assert.ok(text.includes(needle), `${why}: ${needle}`);
// Height and width of a JPEG from its frame header, and whether it is progressive and carries an Exif block.
function jpegInfo(bytes) {
  assert.ok(bytes[0] === 0xff && bytes[1] === 0xd8, "a JPEG");
  let offset = 2;
  let exif = false;
  while (offset < bytes.length) {
    assert.equal(bytes[offset], 0xff, "a marker");
    const marker = bytes[offset + 1];
    const length = bytes.readUInt16BE(offset + 2);
    if (marker === 0xe1) exif = true;
    if (marker === 0xc0 || marker === 0xc2) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7), progressive: marker === 0xc2, exif };
    }
    offset += 2 + length;
  }
  throw new Error("no frame header");
}
const sha = async (text) => crypto.createHash("sha256").update(text).digest("hex");
const DAY = (year, month, day) => ({ year, month, day });
const repo = (w) => w.use("@/data/readingRepository");
const readingDb = (w) => w.use("@/db/readingDb");
const changes = (w) => w.use("@/db/readingChanges");
const notices = (w) => w.use("@/store/noticeStore").useNoticeStore;
const readingStore = (w) => w.use("@/store/readingStore").useReadingStore;
const offlineStore = (w) => w.use("@/store/offlineStore").useOfflineStore;
const copyOf = (w) => w.use("@/constants/copy").copy;
const hooksOf = (w) => w.use("@/hooks/useReadingPlans");
// The requests the fake server saw: a table's, a method's, or a function's.
const rest = (w, table, method) =>
  w.server.state.requests.filter((r) => r.path === `/rest/v1/${table}` && (method === undefined || r.method === method));
const writes = (w) =>
  w.server.state.requests.filter((r) => r.path.startsWith("/rest/v1/reading_") && r.method !== "GET");
const fnRequests = (w, name) => w.server.state.requests.filter((r) => r.path === `/functions/v1/${name}`);
const planCalls = (w) => w.server.state.functionCalls.filter((c) => c.name === "read-plan");
const setOnline = (w, online) => offlineStore(w).getState().setNet(online, online);
// A row of the server's reading_journeys, in database shape.
const serverJourney = (id, planId, { startsOn = "2026-01-01", user = "user_a", finished = null } = {}) => ({
  id,
  user_id: user,
  plan_id: planId,
  starts_on: startsOn,
  created_at: W.stamp(W.clock.now - 60_000),
  finished_at: finished,
  group_id: null,
  year_one: null,
});
const OTHER_PHONE = "11111111-1111-4111-8111-111111111111";
const FOUR_YEARS = "22222222-2222-4222-8222-222222222222";
const UNKNOWN = "9f9f9f9f-9f9f-4f9f-8f9f-9f9f9f9f9f9f";

// Lets the app settle until a condition holds (a few hundred rounds of the event loop at most).
async function until(check, what, rounds = 400) {
  for (let i = 0; i < rounds; i += 1) {
    if (check()) return;
    await W.settle(2);
  }
  throw new Error(`never happened: ${what}`);
}
// The engine has sent every reading change (each one is a request through supabase-js and a few turns of the event loop).
async function drained(w, rounds = 6000) {
  const r = repo(w);
  for (let i = 0; i < rounds; i += 1) {
    if ((await r.countPendingReadingChanges()) === 0) {
      await W.settle(3);
      return;
    }
    await W.settle(2);
  }
  throw new Error("the reading changes were never all sent");
}
// The reading store has loaded from storage, as it has behind the splash screen before any screen renders.
const hydrated = (w) => readingStore(w).persist.rehydrate();

// A journey's createdAt moves with the clock, so two started in one check have an order.
function later(ms = 1000) {
  W.clock.now += ms;
}

// ================================================================== the gateway
async function gatewayChecks() {
  await test("gateway: readPlan sends the plan id alone and takes a file of the contract's shape; a malformed answer is refused, a plan the server does not have is NOT_FOUND", async (w) => {
    const api = w.use("@/api/journalApi");
    const ok = await api.readPlan({ planId: "traditional-order" });
    assert.equal(ok.ok, true);
    assert.equal(ok.data.totalDays, 365);
    assert.equal(ok.data.days.length, 365);
    assert.deepEqual(ok.data.days[1].readings[0].verses, [1, 2], "day 2 of the fake file is a verse range");
    assert.deepEqual(planCalls(w).map((c) => c.body), [{ planId: "traditional-order" }]);
    w.server.state.functions["read-plan"].push(() =>
      W.json(200, { planId: "traditional-order", version: "v", totalDays: 2, eras: null, days: [] }),
    );
    const malformed = await api.readPlan({ planId: "traditional-order" });
    assert.deepEqual([malformed.ok, malformed.code], [false, "UNKNOWN"], "200 with the wrong shape is no file");
    const missing = await api.readPlan({ planId: "not-a-plan" });
    assert.deepEqual([missing.ok, missing.code], [false, "NOT_FOUND"]);
    w.server.state.functions["read-plan"].push(() => W.fnError(500, "INTERNAL"));
    const broken = await api.readPlan({ planId: "traditional-order" });
    assert.equal(broken.ok, false);
    assert.equal(planCalls(w).length, 4);
  });
}

// ================================================================== the repository: the plan file
async function fileChecks() {
  await test("file: a plan's file is asked for once and kept; the kept copy is served with no call, offline too, and a plan not kept is offline until the connection returns", async (w) => {
    const r = repo(w);
    const copy = copyOf(w);
    const first = await r.loadPlanFile("balanced-1-year");
    assert.equal(first.ok, true);
    assert.equal(first.data.days[0].readings.length, 2, "a Balanced day has two readings");
    const again = await r.loadPlanFile("balanced-1-year");
    assert.equal(again.ok, true);
    assert.equal(planCalls(w).length, 1, "the kept copy serves the second ask");
    const kept = await readingDb(w).getKeptPlan("balanced-1-year");
    assert.equal(kept.fetchedAt, W.clock.now);
    assert.equal(kept.file.version, "0123456789abcdef");
    setOnline(w, false);
    const offline = await r.loadPlanFile("balanced-1-year");
    assert.equal(offline.ok, true, "the kept copy serves offline");
    const none = await r.loadPlanFile("traditional-order");
    assert.deepEqual(none, { ok: false, code: "NETWORK", message: copy.reading.state.offlinePlan });
    assert.equal(planCalls(w).length, 1, "nothing is asked offline");
    setOnline(w, true);
    const online = await r.loadPlanFile("traditional-order");
    assert.equal(online.ok, true);
    assert.equal(planCalls(w).length, 2);
    const unknown = await r.loadPlanFile("no-such-plan");
    assert.deepEqual([unknown.ok, unknown.code], [false, "NOT_FOUND"], "a plan the catalog does not have is never asked for");
    assert.equal(planCalls(w).length, 2);
  });

  await test("file: a kept copy a week old is asked for again online; a changed file replaces it, a failed ask leaves it, and two asks at once are one call", async (w) => {
    const r = repo(w);
    const { READING_PLAN_FILE_MAX_AGE_MS } = w.use("@/constants/app");
    await r.loadPlanFile("traditional-order");
    W.clock.now += READING_PLAN_FILE_MAX_AGE_MS - 1;
    await r.loadPlanFile("traditional-order");
    assert.equal(planCalls(w).length, 1, "a copy younger than a week is not asked for again");
    W.clock.now += 2;
    w.server.state.functions["read-plan"].push((call) =>
      W.json(200, { ...W.readPlanAnswer(call.body.planId), version: "a-newer-version" }),
    );
    const second = await r.loadPlanFile("traditional-order");
    assert.equal(second.data.version, "a-newer-version", "a changed file replaces the kept one");
    assert.equal(planCalls(w).length, 2);
    assert.equal((await readingDb(w).getKeptPlan("traditional-order")).file.version, "a-newer-version");
    W.clock.now += READING_PLAN_FILE_MAX_AGE_MS + 1;
    w.server.state.functions["read-plan"].push(() => W.fnError(500, "INTERNAL"));
    const third = await r.loadPlanFile("traditional-order");
    assert.equal(third.ok, true);
    assert.equal(third.data.version, "a-newer-version", "a failed ask leaves the kept copy");
    assert.equal(planCalls(w).length, 3);
    W.clock.now += READING_PLAN_FILE_MAX_AGE_MS + 1;
    const [a, b] = await Promise.all([r.loadPlanFile("traditional-order"), r.loadPlanFile("traditional-order")]);
    assert.equal(a.ok && b.ok, true);
    assert.equal(planCalls(w).length, 4, "two asks at once are one call");
  });
}

// ================================================================== the repository and the engine: the changes
async function changeChecks() {
  await test("start: a plan started offline is on the phone at once with its start queued and nothing sent; online the engine sends the granted columns alone and the server has it", async (w) => {
    const r = repo(w);
    setOnline(w, false);
    const started = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    assert.equal(started.ok, true);
    const journey = started.data;
    assert.match(journey.id, UUID);
    assert.equal(journey.planId, "traditional-order");
    assert.equal(journey.startsOn, "2026-01-01");
    assert.equal(journey.createdAt, new Date(W.clock.now).toISOString());
    assert.equal(journey.finishedAt, null);
    assert.deepEqual((await r.readJourneys()).map((j) => j.id), [journey.id]);
    assert.deepEqual(await r.readJourney(journey.id), journey);
    assert.equal(await r.countPendingReadingChanges(), 1);
    assert.equal(rest(w, "reading_journeys").length, 0);
    setOnline(w, true);
    await w.startEngine();
    await drained(w);
    const posts = rest(w, "reading_journeys", "POST");
    assert.equal(posts.length, 1);
    assert.deepEqual(posts[0].body, { id: journey.id, plan_id: "traditional-order", starts_on: "2026-01-01" });
    assert.ok(!posts[0].headers.prefer?.includes("return=representation"), "the row is not asked back");
    assert.equal(w.server.state.readingJourneys.length, 1);
    assert.equal(w.server.state.readingJourneys[0].user_id, "user_a", "the account is the token's, never sent");
    assert.equal(w.server.state.readingJourneys[0].finished_at, null);
    assert.deepEqual((await r.readJourneys()).map((j) => j.id), [journey.id], "the phone keeps it");
  });

  await test("tick: a reading marked as read is on the phone at once; the engine sends it after the journey's start, in order, with the granted columns; taking it back deletes it by its key", async (w) => {
    const r = repo(w);
    await w.startEngine();
    const t0 = W.clock.now;
    const { data: journey } = await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    await r.setReadingRead(journey.id, 298, 0, true);
    await r.setReadingRead(journey.id, 298, 1, true);
    assert.deepEqual((await r.readTicks(journey.id)).map((t) => `${t.day}:${t.position}`), ["298:0", "298:1"]);
    await drained(w);
    assert.deepEqual(
      writes(w).map((x) => [x.method, x.path.slice("/rest/v1/".length)]),
      [["POST", "reading_journeys"], ["POST", "reading_progress"], ["POST", "reading_progress"]],
      "the start first, then the ticks in the order they were made",
    );
    assert.deepEqual(writes(w)[1].body, { journey_id: journey.id, day: 298, position: 0, read_at: new Date(t0).toISOString() });
    assert.equal(w.server.state.readingProgress.length, 2);
    assert.ok(w.server.state.readingProgress.every((row) => row.user_id === "user_a"));
    await r.setReadingRead(journey.id, 298, 1, false);
    assert.deepEqual((await r.readTicks(journey.id)).map((t) => t.position), [0], "gone from the phone at once");
    await drained(w);
    const deletes = rest(w, "reading_progress", "DELETE");
    assert.equal(deletes.length, 1);
    for (const part of [`journey_id=eq.${journey.id}`, "day=eq.298", "position=eq.1", "user_id=eq.user_a"]) {
      assert.ok(deletes[0].search.includes(part), `the delete names ${part}`);
    }
    assert.deepEqual(w.server.state.readingProgress.map((row) => row.position), [0]);
  });

  await test("tick: a tick taken back while its tick is on its way goes next as an untick, and the row leaves the queue only when nothing was merged into it", async (w) => {
    const r = repo(w);
    const q = changes(w);
    await w.startEngine();
    const { data: journey } = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    await drained(w);
    // Hold the server: the tick is sent and waits for its answer; meanwhile the person takes it back.
    let release;
    w.server.state.gate = new Promise((resolve) => (release = resolve));
    await r.setReadingRead(journey.id, 10, 0, true);
    await until(() => rest(w, "reading_progress", "POST").length === 1, "the tick on its way");
    await r.setReadingRead(journey.id, 10, 0, false);
    const [row] = await q.listReadingChanges();
    assert.deepEqual([row.kind, row.revision], ["untick", 2], "the same row, now an untick, one revision on");
    release();
    w.server.state.gate = null;
    await drained(w);
    assert.deepEqual(
      rest(w, "reading_progress").map((x) => x.method),
      ["POST", "DELETE"],
      "the untick went after the tick's answer",
    );
    assert.equal(w.server.state.readingProgress.length, 0);
    assert.deepEqual(await r.readTicks(journey.id), []);
  });

  await test("stop: a stop before the start was sent takes the start and the ticks with it, so no row ever reaches the server; a stop of a sent plan deletes it and its ticks there", async (w) => {
    const r = repo(w);
    setOnline(w, false);
    const { data: first } = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    await r.setReadingRead(first.id, 298, 0, true);
    assert.equal(await r.countPendingReadingChanges(), 2);
    await r.stopReadingJourney(first.id);
    assert.deepEqual(await r.readJourneys(), []);
    assert.deepEqual(await r.readTicks(first.id), []);
    assert.deepEqual((await changes(w).listReadingChanges()).map((c) => c.kind), ["stop"], "the stop stands in for the start and the tick");
    setOnline(w, true);
    await w.startEngine();
    await drained(w);
    assert.equal(rest(w, "reading_journeys", "POST").length, 0, "the server never hears of a plan stopped before it was sent");
    assert.equal(rest(w, "reading_progress").length, 0);
    assert.equal(rest(w, "reading_journeys", "DELETE").length, 1, "a delete that matches nothing");
    assert.equal(w.server.state.readingJourneys.length, 0);
    later();
    const { data: second } = await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    await r.setReadingRead(second.id, 298, 0, true);
    await drained(w);
    assert.equal(w.server.state.readingJourneys.length, 1);
    assert.equal(w.server.state.readingProgress.length, 1);
    await r.stopReadingJourney(second.id);
    assert.deepEqual(await r.readJourneys(), []);
    await drained(w);
    const deletes = rest(w, "reading_journeys", "DELETE");
    assert.equal(deletes.length, 2);
    assert.ok(deletes[1].search.includes(`id=eq.${second.id}`) && deletes[1].search.includes("user_id=eq.user_a"));
    assert.equal(w.server.state.readingJourneys.length, 0);
    assert.equal(w.server.state.readingProgress.length, 0, "the ticks go with the journey (the cascade)");
    assert.equal(rest(w, "reading_progress", "DELETE").length, 0, "no delete of a tick: the journey's own takes them");
  });

  await test("rules: the server's two rules are checked on the phone first, with the notice the Bible tab shows and nothing sent: the same plan twice, and a fourth plan; a finished plan does not count", async (w) => {
    const r = repo(w);
    const copy = copyOf(w);
    await w.startEngine();
    const a = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    const duplicate = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    assert.deepEqual(duplicate, { ok: false, code: "INVALID", message: copy.reading.notice.duplicate });
    later();
    await r.startReadingJourney("chronological-1-year", DAY(2026, 1, 1));
    later();
    await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    const fourth = await r.startReadingJourney("balanced-2-year", DAY(2026, 1, 1));
    assert.deepEqual(fourth, { ok: false, code: "INVALID", message: copy.reading.notice.limit });
    await drained(w);
    assert.equal(rest(w, "reading_journeys", "POST").length, 3, "only the three starts were sent");
    assert.equal(w.server.state.readingJourneys.length, 3);
    // The first plan is finished (here and on the server): a fourth may start.
    const finishedAt = new Date(W.clock.now).toISOString();
    await readingDb(w).setJourneyFinished(a.data.id, finishedAt);
    w.server.state.readingJourneys.find((row) => row.id === a.data.id).finished_at = finishedAt;
    later();
    const after = await r.startReadingJourney("balanced-2-year", DAY(2026, 1, 1));
    assert.equal(after.ok, true);
    await drained(w);
    assert.equal(w.server.state.readingJourneys.length, 4);
    assert.equal(notices(w).getState().readingRefused, null);
  });

  await test("refusal: a start the server refuses for good leaves the phone with its ticks and changes, and the Bible tab is told why: the open limit, the same plan running elsewhere, or another reason; the notice goes with the session", async (w) => {
    const r = repo(w);
    await w.startEngine();
    // The limit: the server allows one unfinished plan here, so the phone's own check (three) lets a second through.
    w.server.state.readingOpenLimit = 1;
    const a = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    await drained(w);
    later();
    const b = await r.startReadingJourney("chronological-1-year", DAY(2026, 1, 1));
    await r.setReadingRead(b.data.id, 298, 0, true);
    await drained(w);
    assert.deepEqual((await r.readJourneys()).map((j) => j.id), [a.data.id], "the refused plan left the phone");
    assert.deepEqual(await r.readTicks(b.data.id), [], "with its ticks");
    assert.equal(notices(w).getState().readingRefused, "limit");
    assert.equal(rest(w, "reading_progress", "POST").length, 0, "its tick was never sent");
    assert.equal(w.server.state.readingJourneys.length, 1);
    // The same plan running on another phone, which this phone has not heard of yet.
    notices(w).getState().setReadingRefused(null);
    w.server.state.readingOpenLimit = 3;
    w.server.state.readingJourneys.push(serverJourney(OTHER_PHONE, "balanced-1-year"));
    later();
    const c = await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    assert.equal(c.ok, true, "the phone does not know the other phone's plan yet");
    await drained(w);
    assert.equal(notices(w).getState().readingRefused, "duplicate");
    assert.deepEqual((await r.readJourneys()).map((j) => j.id), [a.data.id]);
    // Another reason: the database refuses the row itself.
    notices(w).getState().setReadingRefused(null);
    w.server.state.rest.reading_journeys.push(() =>
      W.json(400, { code: "22P02", message: "invalid input syntax", details: null, hint: null }),
    );
    later();
    await r.startReadingJourney("traditional-order-2-year", DAY(2026, 1, 1));
    await drained(w);
    assert.equal(notices(w).getState().readingRefused, "failed");
    assert.deepEqual((await r.readJourneys()).map((j) => j.id), [a.data.id]);
    assert.equal(w.server.state.readingJourneys.length, 2, "the server has the first plan and the other phone's");
    w.use("@/services/syncEngine").stopSyncEngine();
    assert.equal(notices(w).getState().readingRefused, null, "the notice never reaches another account");
  });

  await test("lost answer: a start the server already has is saved by its own duplicate; a tick of a plan the server no longer has is dropped quietly, and the next refresh takes the plan off the phone", async (w) => {
    const r = repo(w);
    setOnline(w, false);
    const { data: journey } = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    // The first send reached the server, and its answer was lost.
    w.server.state.readingJourneys.push(serverJourney(journey.id, journey.planId));
    setOnline(w, true);
    await w.startEngine();
    await drained(w);
    assert.equal(notices(w).getState().readingRefused, null);
    assert.deepEqual((await r.readJourneys()).map((j) => j.id), [journey.id]);
    assert.equal(w.server.state.readingJourneys.length, 1);
    // Stopped on another phone.
    w.server.state.readingJourneys = [];
    await r.setReadingRead(journey.id, 298, 0, true);
    await drained(w);
    assert.equal(notices(w).getState().readingRefused, null, "a tick refused says nothing");
    assert.equal((await r.readJourneys()).length, 1, "the phone keeps the plan until it looks");
    await r.refreshReading(true);
    assert.deepEqual(await r.readJourneys(), []);
    assert.deepEqual(await r.readTicks(journey.id), []);
  });

  await test("refresh: the server's plans and ticks are read in pages of a thousand, only the account's own, at most once a minute unless forced, and laid under the phone's unsent changes", async (w) => {
    const r = repo(w);
    w.server.state.readingJourneys.push(serverJourney(FOUR_YEARS, "traditional-order-4-year"));
    for (let n = 1; n <= 1001; n += 1) {
      w.server.state.readingProgress.push({ journey_id: FOUR_YEARS, user_id: "user_a", day: n, position: 0, read_at: W.stamp(W.clock.now - 60_000) });
    }
    w.server.state.readingJourneys.push(serverJourney(OTHER_PHONE, "balanced-1-year", { user: "user_b" }));
    w.server.state.readingProgress.push({ journey_id: OTHER_PHONE, user_id: "user_b", day: 1, position: 0, read_at: W.stamp(W.clock.now) });
    await r.refreshReading(true);
    assert.deepEqual((await r.readJourneys()).map((j) => j.id), [FOUR_YEARS], "another account's plan is never seen");
    const ticks = await r.readTicks(FOUR_YEARS);
    assert.equal(ticks.length, 1001);
    assert.equal(ticks[0].readAt, new Date(W.clock.now - 60_000).toISOString().replace(".000Z", ".123Z"), "the server's timestamp (the fake writes microseconds), normalised to milliseconds");
    const pages = rest(w, "reading_progress", "GET");
    assert.equal(pages.length, 2);
    assert.ok(pages[0].search.includes("offset=0") && pages[0].search.includes("limit=1000"), pages[0].search);
    assert.ok(pages[1].search.includes("offset=1000") && pages[1].search.includes("limit=1000"), pages[1].search);
    for (const request of [...pages, ...rest(w, "reading_journeys", "GET")]) {
      assert.ok(request.search.includes("user_id=eq.user_a"), "every read filters by the account");
      assert.ok(!request.search.includes("select=*"), "never select *");
    }
    const before = w.server.state.requests.length;
    await r.refreshReading();
    assert.equal(w.server.state.requests.length, before, "within a minute nothing is asked");
    W.clock.now += 60_001;
    await r.refreshReading();
    assert.equal(w.server.state.requests.length, before + 3, "a minute later the two tables are read: the journeys, and the ticks in their two pages");
    // Unsent changes stand: an untick and a tick made offline survive a forced refresh.
    setOnline(w, false);
    await r.setReadingRead(FOUR_YEARS, 1, 0, false);
    await r.setReadingRead(FOUR_YEARS, 1002, 0, true);
    setOnline(w, true);
    await r.refreshReading(true);
    const after = await r.readTicks(FOUR_YEARS);
    assert.equal(after.some((t) => t.day === 1), false, "the untick waiting here stands");
    assert.equal(after.some((t) => t.day === 1002), true, "the tick waiting here stands");
    assert.equal(after.length, 1001);
    // A tick the server has that the phone lacks comes; one the phone has and the server lacks (not waiting here) goes.
    w.server.state.readingProgress.push({ journey_id: FOUR_YEARS, user_id: "user_a", day: 1003, position: 0, read_at: W.stamp(W.clock.now) });
    w.server.state.readingProgress = w.server.state.readingProgress.filter((row) => row.day !== 500);
    await r.refreshReading(true);
    const settled = await r.readTicks(FOUR_YEARS);
    assert.equal(settled.some((t) => t.day === 1003), true);
    assert.equal(settled.some((t) => t.day === 500), false);
    // A stop waiting here keeps the server's journey out; a start waiting here keeps the phone's in.
    setOnline(w, false);
    const { data: local } = await r.startReadingJourney("balanced-6-month", DAY(2026, 7, 1));
    await r.stopReadingJourney(FOUR_YEARS);
    setOnline(w, true);
    await r.refreshReading(true);
    assert.deepEqual((await r.readJourneys()).map((j) => j.id), [local.id]);
  });

  await test("finish: 'Mark as complete' ticks what is left of the day; a plan whose every day is complete is finished once, on the phone and then on the server, after its ticks", async (w) => {
    const r = repo(w);
    await r.loadPlanFile("balanced-6-month");
    const { data: journey } = await r.startReadingJourney("balanced-6-month", DAY(2026, 7, 1));
    await r.setReadingRead(journey.id, 1, 0, true);
    await r.completeReadingDay(journey.id, 1, [0, 1]);
    assert.deepEqual((await r.readTicks(journey.id)).map((t) => `${t.day}:${t.position}`), ["1:0", "1:1"]);
    assert.equal(await r.countPendingReadingChanges(), 3, "the start and two ticks: a reading already read is not ticked again");
    for (let day = 2; day <= 181; day += 1) await r.completeReadingDay(journey.id, day, [0, 1]);
    const finished = await r.readJourney(journey.id);
    assert.notEqual(finished.finishedAt, null, "every day complete: the plan is finished");
    assert.equal(finished.finishedAt, new Date(W.clock.now).toISOString());
    const pending = await changes(w).listReadingChanges();
    assert.equal(pending.length, 1 + 362 + 1);
    assert.equal(pending.at(-1).kind, "finish");
    // Finished stays finished: a reading taken back and read again changes nothing about it.
    await r.setReadingRead(journey.id, 1, 0, false);
    await r.setReadingRead(journey.id, 1, 0, true);
    assert.equal((await r.readJourney(journey.id)).finishedAt, finished.finishedAt);
    assert.equal(await r.countPendingReadingChanges(), 364, "the tick's row was rewritten, not added to");
    await w.startEngine();
    await drained(w);
    const sent = writes(w);
    assert.equal(sent.length, 364);
    assert.equal(sent[0].method, "POST");
    assert.equal(sent.at(-1).method, "PATCH", "the finish goes last, after every tick");
    assert.deepEqual(sent.at(-1).body, { finished_at: finished.finishedAt });
    assert.ok(sent.at(-1).search.includes(`id=eq.${journey.id}`) && sent.at(-1).search.includes("user_id=eq.user_a"));
    const server = w.server.state.readingJourneys.find((row) => row.id === journey.id);
    assert.equal(server.finished_at, finished.finishedAt);
    assert.equal(w.server.state.readingProgress.filter((row) => row.journey_id === journey.id).length, 362);
  });

  await test("engine: reading changes go before the prayer changes and the outbox, and never wait for the AI permission", async (w) => {
    const prefs = w.use("@/store/profilePrefsStore").useProfilePrefsStore;
    prefs.getState().setAiPermission("user_a", null);
    assert.equal(w.use("@/services/aiPermission").hasAiPermission(), false);
    await w.startEngine();
    await repo(w).startReadingJourney("traditional-order", DAY(2026, 1, 1));
    await drained(w);
    assert.equal(w.server.state.readingJourneys.length, 1, "sent with no AI permission: it goes to no AI");
    const engine = read("src/services/syncEngine.ts");
    const first = engine.indexOf("reading = await readingChanges.nextDueReadingChange(Date.now());");
    const second = engine.indexOf("if (reading === null) change = await mutations.nextDueMutation(Date.now());");
    const third = engine.indexOf("if (reading === null && change === null && hasAiPermission()) item = await outbox.nextDue(Date.now());");
    assert.ok(first > 0 && first < second && second < third, "the order of the drain");
  }, { aiPermission: "real" });
}

// ================================================================== the hooks
async function hookChecks() {
  await test("hooks: useReadingPlans reads the phone's plans, loads each plan's file once, names the newest plan the lead until one is opened, and shows the hero's state: reading, then done", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    const h = w.renderHook(() => hooks.useReadingPlans());
    assert.equal(h.result.current.loading, true);
    await until(() => h.result.current.lead?.fileStatus === "ready", "the plan and its file");
    let s = h.result.current;
    assert.equal(s.loading, false);
    assert.equal(s.journeys.length, 1);
    assert.equal(s.lead.journey.id, j.id);
    assert.equal(s.lead.name, "Traditional order · 1 year");
    assert.deepEqual(s.lead.today, { kind: "day", day: 298 }, "25 October is day 298");
    assert.deepEqual(hooks.heroStateOf(s.lead), { kind: "reading", day: 298, title: "Genesis 48" });
    assert.deepEqual([s.lead.daysComplete, s.lead.percent, s.lead.todayComplete, s.lead.finished], [0, 0, false, false]);
    assert.deepEqual([s.lead.daysRead, s.lead.daysDue], [0, 298], "nothing read of the 298 days that have come round since 1 January, today included");
    assert.equal(s.canStart, true);
    assert.deepEqual(s.today, DAY(2026, 10, 25));
    assert.equal(planCalls(w).length, 1, "the file once");
    assert.equal(readingStore(w).getState().leadJourneyId, j.id, "the newest plan leads when none was opened");
    assert.ok(rest(w, "reading_journeys", "GET").length >= 1, "the server was asked for the plans on focus");
    // Today's reading read: done.
    await r.setReadingRead(j.id, 298, 0, true);
    await until(() => h.result.current.lead?.todayComplete === true, "the tick reaches the hook");
    s = h.result.current;
    assert.deepEqual(hooks.heroStateOf(s.lead), { kind: "done", day: 298 });
    assert.deepEqual([s.lead.daysComplete, s.lead.daysRead, s.lead.daysDue, s.lead.percent], [1, 1, 298, 0], "1 of the 298 days that came round: the share rounds down");
    // A second plan: the one the store names stays the lead until the person opens the new one.
    later();
    const { data: k } = await r.startReadingJourney("balanced-6-month", DAY(2026, 7, 1));
    await until(() => h.result.current.journeys.length === 2 && h.result.current.journeys.every((v) => v.fileStatus === "ready"), "two plans with files");
    assert.equal(h.result.current.lead.journey.id, j.id);
    assert.equal(h.result.current.canStart, true);
    h.result.current.setLead(k.id);
    await until(() => h.result.current.lead?.journey.id === k.id, "the opened plan leads");
    assert.deepEqual(hooks.heroStateOf(h.result.current.lead), { kind: "reading", day: 117, title: "Genesis 17 · Matthew 5" });
    assert.equal(planCalls(w).length, 2);
    // Three unfinished plans: no more may start.
    later();
    await r.startReadingJourney("chronological-2-year", DAY(2026, 1, 1));
    await until(() => h.result.current.journeys.length === 3, "three plans");
    assert.equal(h.result.current.canStart, false);
    h.unmount();
    assert.equal(h.renders() > 3, true);
  });

  await test("hooks: the calendar's rests and a plan that has not begun: February 29 is a rest, a six-month plan rests from December 29 (the clock read again when the app returns), and a plan that begins next January says so", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney("traditional-order", DAY(2028, 1, 1));
    later();
    const { data: k } = await r.startReadingJourney("balanced-6-month", DAY(2029, 1, 1));
    const h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.journeys.length === 2 && h.result.current.journeys.every((v) => v.fileStatus === "ready"), "two plans with files");
    const byId = (id) => h.result.current.journeys.find((v) => v.journey.id === id);
    assert.deepEqual(byId(j.id).today, { kind: "rest" });
    assert.deepEqual(hooks.heroStateOf(byId(j.id)), { kind: "rest" });
    assert.deepEqual(byId(k.id).today, { kind: "notYet", startsOn: DAY(2029, 1, 1) });
    assert.deepEqual(hooks.heroStateOf(byId(k.id)), { kind: "notYet", title: "Genesis 1 · Matthew 1" });
    assert.equal(h.result.current.lead.journey.id, k.id, "the newest unfinished plan leads");
    h.unmount();
    // A six-month plan on 28 December 2026 (its day 181), then the app returns on 30 December: a rest.
    W.clock.now = Date.UTC(2026, 11, 28, 12);
    later();
    const { data: six } = await r.startReadingJourney("balanced-1-year", DAY(2026, 7, 1));
    await r.stopReadingJourney(six.id);
    const { data: m } = await r.startReadingJourney("chronological-6-month", DAY(2026, 7, 1));
    readingStore(w).getState().setLead(m.id);
    const h2 = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h2.result.current.lead?.journey.id === m.id && h2.result.current.lead.fileStatus === "ready", "the six-month plan");
    assert.deepEqual(hooks.heroStateOf(h2.result.current.lead), { kind: "reading", day: 181, title: "Genesis 31" });
    W.clock.now = Date.UTC(2026, 11, 30, 12);
    w.appState.emit("active");
    await until(() => h2.result.current.lead?.today.kind === "rest", "the clock read again on return");
    assert.deepEqual(hooks.heroStateOf(h2.result.current.lead), { kind: "rest" });
    assert.deepEqual(h2.result.current.today, DAY(2026, 12, 30));
    h2.unmount();
  }, { now: Date.UTC(2028, 1, 29, 12) });

  await test("hooks: a plan's file that cannot be had shows offline or unavailable with a way to try again, and a plan that was offline loads by itself when the connection returns", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    setOnline(w, false);
    await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    const h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.lead?.fileStatus === "offline", "offline");
    assert.deepEqual(hooks.heroStateOf(h.result.current.lead), { kind: "offline" });
    assert.equal(h.result.current.lead.file, null);
    assert.equal(planCalls(w).length, 0);
    setOnline(w, true);
    await until(() => h.result.current.lead?.fileStatus === "ready", "loaded by itself once online");
    assert.equal(planCalls(w).length, 1);
    h.unmount();
    // The server answers, and not with the plan: unavailable until "Try again".
    w.server.state.functions["read-plan"].push(() => W.fnError(500, "INTERNAL"));
    later();
    await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    const h2 = w.renderHook(() => hooks.useReadingPlans());
    const balanced = () => h2.result.current.journeys.find((v) => v.plan.id === "balanced-1-year");
    await until(() => balanced()?.fileStatus === "unavailable", "unavailable");
    assert.deepEqual(hooks.heroStateOf(balanced()), { kind: "unavailable" });
    assert.equal(h2.result.current.journeys.find((v) => v.plan.id === "traditional-order").fileStatus, "ready", "the kept file serves at once");
    assert.equal(planCalls(w).length, 2);
    await W.settle(4);
    assert.equal(planCalls(w).length, 2, "not asked again by itself");
    h2.result.current.retryFile("balanced-1-year");
    await until(() => balanced()?.fileStatus === "ready", "ready after try again");
    assert.equal(planCalls(w).length, 3);
    h2.unmount();
  });

  await test("hooks: useReadingDay shows the day's readings with their passages two at a time (kept chapters open with no call), ticks at once with one haptic, counts the day complete once, and 'Mark as complete' ticks the rest", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    // A Balanced day with three readings, so two at a time shows.
    const file = W.readPlanAnswer("balanced-1-year");
    file.days[297].readings.push({ slot: "psalms", label: "Psalm 1", book: "PSA", chapter: 1, verses: null });
    w.server.state.functions["read-plan"].push(() => W.json(200, file));
    const kept = await r.loadPlanFile("balanced-1-year");
    assert.equal(kept.data.days[297].readings.length, 3);
    const { data: j } = await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    let release;
    w.server.state.gate = new Promise((resolve) => (release = resolve));
    const h = w.renderHook(() => hooks.useReadingDay(j.id, 298));
    await until(() => h.result.current.status === "ready", "the day");
    await W.settle(4);
    assert.equal(fnRequests(w, "read-bible").length, 2, "two passages at a time");
    assert.deepEqual(h.result.current.view.readings.map((x) => x.passage.status), ["loading", "loading", "loading"]);
    release();
    w.server.state.gate = null;
    await until(() => h.result.current.view.readings.every((x) => x.passage.status === "ready"), "every passage");
    assert.equal(fnRequests(w, "read-bible").length, 3);
    // Prompt 43b: each passage is asked for in the person's translation (the BSB before any setting) and the day names it.
    assert.deepEqual(fnRequests(w, "read-bible").map((x) => x.body), [
      { bookId: "GEN", chapter: 48, translation: "BSB" },
      { bookId: "MAT", chapter: 18, translation: "BSB" },
      { bookId: "PSA", chapter: 1, translation: "BSB" },
    ]);
    const view = h.result.current.view;
    assert.equal(view.translation, "BSB");
    assert.equal(view.title, "Genesis 48 · Matthew 18");
    assert.equal(view.name, "Balanced reading · 1 year");
    assert.deepEqual(view.date, DAY(2026, 10, 25));
    assert.deepEqual([view.complete, view.finished, view.percent], [false, false, 0]);
    assert.equal(view.readings[0].passage.blocks.length, 4, "the whole chapter");
    assert.equal(view.readings[0].passage.bookName, "Book GEN");
    assert.deepEqual(view.readings.map((x) => x.read), [false, false, false]);
    // One tick: shown at once, one haptic, no event yet.
    h.result.current.setRead(0, true);
    await W.settle(1);
    assert.equal(h.result.current.view.readings[0].read, true);
    assert.deepEqual(w.hapticsCalls, ["selection"]);
    assert.deepEqual(w.analyticsCalls, []);
    await until(async () => (await r.readTicks(j.id)).length === 1, "on the phone");
    h.result.current.setRead(0, true);
    await W.settle(2);
    assert.equal(w.hapticsCalls.length, 1, "the same value again is nothing");
    // Mark as complete: the other two, one haptic, one event with nothing in it.
    h.result.current.completeDay();
    await W.settle(1);
    assert.equal(h.result.current.view.complete, true);
    assert.deepEqual(w.hapticsCalls, ["selection", "selection"]);
    assert.deepEqual(w.analyticsCalls, [["reading_day_completed", {}]]);
    await until(() => h.result.current.view.readings.every((x) => x.read), "all three shown read");
    assert.deepEqual((await r.readTicks(j.id)).map((t) => t.position), [0, 1, 2]);
    h.result.current.completeDay();
    await W.settle(2);
    assert.equal(w.analyticsCalls.length, 1, "a complete day cannot be completed again");
    // Taken back and read again: complete again, so one more event.
    h.result.current.setRead(2, false);
    await until(() => h.result.current.view.complete === false, "no longer complete");
    h.result.current.setRead(2, true);
    await until(() => h.result.current.view.complete === true, "complete again");
    assert.equal(w.analyticsCalls.length, 2);
    assert.equal(w.hapticsCalls.length, 4);
    h.unmount();
    // Opened again: the chapters are kept, so no call.
    const h2 = w.renderHook(() => hooks.useReadingDay(j.id, 298));
    await until(() => h2.result.current.status === "ready" && h2.result.current.view.readings.every((x) => x.passage.status === "ready"), "ready again");
    assert.equal(fnRequests(w, "read-bible").length, 3, "kept chapters open with no call");
    assert.deepEqual(h2.result.current.view.readings.map((x) => x.read), [true, true, true]);
    h2.unmount();
  });

  await test("hooks (prompt 43b): a day's passages are read in the person's translation, the day names the one served, and the chapters kept in it open with no call", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    w.use("@/store/profilePrefsStore").useProfilePrefsStore.getState().saveSnapshot("user_a", {
      createdAt: "2026-10-01T12:00:00.000Z",
      subscriptionTier: "free",
      syncedAt: "2026-10-01T12:00:00.000Z",
      affirmationsEnabled: true,
      ambientSound: "off",
      ambientVolume: 0.5,
      bibleTranslation: "KJV",
    });
    const { data: j } = await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    const h = w.renderHook(() => hooks.useReadingDay(j.id, 298));
    await until(() => h.result.current.status === "ready" && h.result.current.view.readings.every((x) => x.passage.status === "ready"), "every passage");
    assert.deepEqual(fnRequests(w, "read-bible").map((x) => x.body.translation), ["KJV", "KJV"]);
    assert.equal(h.result.current.view.translation, "KJV");
    assert.ok(h.result.current.view.readings.every((x) => x.passage.translation === "KJV"));
    assert.ok(h.result.current.view.readings[0].passage.blocks.some((block) => block.type === "verse" && block.text.includes("the KJV")));
    h.unmount();
    const again = w.renderHook(() => hooks.useReadingDay(j.id, 298));
    await until(() => again.result.current.status === "ready" && again.result.current.view.readings.every((x) => x.passage.status === "ready"), "ready again");
    assert.equal(fnRequests(w, "read-bible").length, 2, "the KJV chapters kept open with no call");
    assert.equal(again.result.current.view.translation, "KJV");
    again.unmount();
  });

  await test("hooks: useReadingDay is missing for a plan not on this phone or a day the plan does not have, offline until the connection returns, and a passage that fails can be tried again", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const gone = w.renderHook(() => hooks.useReadingDay(UNKNOWN, 1));
    await until(() => gone.result.current.status === "missing", "no such plan");
    gone.unmount();
    const { data: j } = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    const beyond = w.renderHook(() => hooks.useReadingDay(j.id, 366));
    await until(() => beyond.result.current.status === "missing", "no such day");
    beyond.unmount();
    setOnline(w, false);
    later();
    const { data: k } = await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    const h = w.renderHook(() => hooks.useReadingDay(k.id, 298));
    await until(() => h.result.current.status === "offline", "offline");
    assert.equal(typeof h.result.current.retry, "function");
    setOnline(w, true);
    await until(() => h.result.current.status === "ready", "ready once online");
    await until(() => h.result.current.view.readings.every((x) => x.passage.status === "ready"), "passages");
    h.unmount();
    // A passage the server cannot read: unavailable, then ready on "Try again".
    w.server.state.functions["read-bible"].push(() => W.fnError(503, "BIBLE_UNAVAILABLE"));
    const h2 = w.renderHook(() => hooks.useReadingDay(j.id, 299));
    await until(() => h2.result.current.status === "ready" && h2.result.current.view.readings[0].passage.status === "unavailable", "unavailable passage");
    assert.equal(fnRequests(w, "read-bible").at(-1).body.chapter, 49, "a chapter not kept yet was asked for");
    h2.result.current.retryPassage(0);
    await until(() => h2.result.current.view.readings[0].passage.status === "ready", "ready after try again");
    h2.unmount();
  });

  await test("hooks: a plan started today counts only the days that have come round since its start (1 of 1, a full bar), a day ticked ahead counts for nothing, and listening from a card starts the day's readings with their ticks; a day the plan does not have starts nothing", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney("traditional-order", DAY(2026, 10, 25));
    const h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.lead?.fileStatus === "ready", "the plan and its file");
    let lead = h.result.current.lead;
    assert.deepEqual([lead.daysRead, lead.daysDue, lead.percent], [0, 1, 0], "only today has come round");
    await r.setReadingRead(j.id, 298, 0, true);
    await until(() => h.result.current.lead?.todayComplete === true, "today read");
    lead = h.result.current.lead;
    assert.deepEqual([lead.daysRead, lead.daysDue, lead.percent], [1, 1, 100], "1 of 1 day read: a full bar");
    await r.setReadingRead(j.id, 299, 0, true);
    await until(() => h.result.current.lead?.daysComplete === 2, "tomorrow ticked ahead");
    lead = h.result.current.lead;
    assert.deepEqual([lead.daysRead, lead.daysDue, lead.percent], [1, 1, 100], "a day that has not come round is not counted");
    hooks.listenToDay(lead, 298);
    assert.equal(w.readingAudio.starts.length, 1);
    assert.deepEqual(w.readingAudio.starts[0], {
      journeyId: j.id,
      planId: "traditional-order",
      planName: "Traditional order · 1 year",
      day: 298,
      finished: false,
      readings: [{ position: 0, label: "Genesis 48", read: true }],
    });
    hooks.listenToDay(lead, 366);
    assert.equal(w.readingAudio.starts.length, 1, "a day the plan does not have starts nothing");
    h.unmount();
  });

  await test("hooks: a finished plan takes no tick and no completion", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney("traditional-order", DAY(2026, 1, 1));
    await readingDb(w).setJourneyFinished(j.id, new Date(W.clock.now).toISOString());
    const h = w.renderHook(() => hooks.useReadingDay(j.id, 298));
    await until(() => h.result.current.status === "ready", "the day");
    assert.equal(h.result.current.view.finished, true);
    assert.deepEqual([h.result.current.view.percent, h.result.current.view.daysRead], [100, 0], "a finished plan's bar is full");
    h.result.current.setRead(0, true);
    h.result.current.completeDay();
    await W.settle(2);
    assert.deepEqual(w.hapticsCalls, []);
    assert.deepEqual(w.analyticsCalls, []);
    assert.deepEqual(await r.readTicks(j.id), []);
    h.unmount();
  });
}

// ================================================================== the pure pieces
async function pureChecks() {
  await test("progress: the days read are the complete days among those that have come round, over those days, as a share rounded down and full only when every one is read; in words, nothing until a day is read, then the days read, then Complete", async (w) => {
    const progress = w.use("@/utils/planProgress");
    assert.deepEqual(progress.daysRead(new Set([1, 2, 3]), new Set([1, 3, 9])), { read: 2, due: 3, percent: 66 });
    assert.deepEqual(progress.daysRead(new Set([5]), new Set([5])), { read: 1, due: 1, percent: 100 });
    assert.deepEqual(progress.daysRead(new Set([1, 2, 3]), new Set()), { read: 0, due: 3, percent: 0 });
    assert.deepEqual(progress.daysRead(new Set(), new Set([1])), { read: 0, due: 0, percent: 0 }, "nothing has come round before the start");
    assert.equal(progress.percentRead, undefined, "the share of the whole plan is gone (Decision 7's bar, revised 2026-12-18)");
    const names = w.use("@/utils/planName");
    assert.equal(names.planReadLine({ finished: false, daysRead: 0, daysDue: 3 }), null, "nothing read: no count of what is not");
    assert.equal(names.planReadLine({ finished: false, daysRead: 2, daysDue: 3 }), "2 of 3 days read");
    assert.equal(names.planReadLine({ finished: false, daysRead: 1, daysDue: 1 }), "1 of 1 day read");
    assert.equal(names.planReadLine({ finished: true, daysRead: 0, daysDue: 0 }), "Complete");
  });

  await test("passage: a verse range shows exactly its verses, a heading before its first verse, a break only between two of its verses; a whole chapter is the chapter", async (w) => {
    const { passageBlocks } = w.use("@/utils/planPassage");
    const verse = (number, poetic = false) => ({ type: "verse", number, text: `words ${number}`, poetic });
    const blocks = [
      { type: "heading", text: "Before one" },
      verse(1),
      { type: "paragraph" },
      { type: "heading", text: "Before two" },
      verse(2),
      { type: "paragraph" },
      verse(3, true),
      { type: "paragraph" },
      verse(4),
      verse(5),
    ];
    assert.deepEqual(passageBlocks(blocks, [2, 3]), [{ type: "heading", text: "Before two" }, verse(2), { type: "paragraph" }, verse(3, true)]);
    assert.deepEqual(passageBlocks(blocks, [4, 5]), [verse(4), verse(5)], "a break before the first verse is dropped");
    assert.deepEqual(passageBlocks(blocks, [1, 1]), [{ type: "heading", text: "Before one" }, verse(1)]);
    assert.deepEqual(passageBlocks(blocks, [6, 9]), [], "verses the chapter does not have are absent");
    assert.equal(passageBlocks(blocks, null).length, blocks.length);
    assert.notEqual(passageBlocks(blocks, null), blocks, "a copy");
  }, { signIn: false });

  await test("reminder plan: a week at the person's time, only days with a reading left: February 29 and a six-month plan's rests skipped, a day read skipped, a time within a minute left out, none for a finished plan or a time that is not one; identifiers hide the account and the plan", async (w) => {
    const { planReadingReminders, isReadingReminderId, readReadingTap } = w.use("@/utils/readingReminder");
    const { planById } = w.use("@/constants/readingPlans");
    const journey = { id: "j1", planId: "traditional-order", startsOn: "2028-01-01", createdAt: "2028-01-01T00:00:00.000Z", finishedAt: null };
    const base = { journey, plan: planById("traditional-order"), file: W.readPlanAnswer("traditional-order"), ticks: [], accountId: "user_a", time: "07:00", timeZone: "UTC", hash: sha };
    const nowMs = Date.UTC(2028, 1, 27, 6, 0);
    const items = await planReadingReminders({ ...base, nowMs });
    assert.deepEqual(items.map((i) => i.data.day), [58, 59, 60, 61, 62, 63], "27 February to 4 March, without the 29th");
    assert.deepEqual(items.map((i) => i.identifier.slice(0, 19)), ["read-20280227-0700-", "read-20280228-0700-", "read-20280301-0700-", "read-20280302-0700-", "read-20280303-0700-", "read-20280304-0700-"]);
    assert.ok(items.every((i) => /^read-\d{8}-0700-[0-9a-f]{8}$/.test(i.identifier)));
    assert.equal(items[0].fireAt.getTime(), Date.UTC(2028, 1, 27, 7, 0));
    assert.equal(items[0].title, "Today’s reading");
    assert.equal(items[0].body, "Genesis 8", "the day's title: a place in the Bible, never its words");
    assert.deepEqual(items[0].data, { kind: "reading_reminder", journeyId: "j1", day: 58 });
    assert.ok(!items.some((i) => /words|verse/i.test(i.body)));
    const read = await planReadingReminders({ ...base, nowMs, ticks: [{ journeyId: "j1", day: 58, position: 0, readAt: "x" }] });
    assert.deepEqual(read.map((i) => i.data.day), [59, 60, 61, 62, 63], "a day read is not reminded");
    const late = await planReadingReminders({ ...base, nowMs: Date.UTC(2028, 1, 27, 6, 59, 30) });
    assert.deepEqual(late.map((i) => i.data.day), [59, 60, 61, 62, 63], "a reminder due within a minute is left out");
    const six = await planReadingReminders({ ...base, journey: { ...journey, planId: "balanced-6-month", startsOn: "2026-07-01" }, plan: planById("balanced-6-month"), file: W.readPlanAnswer("balanced-6-month"), nowMs: Date.UTC(2026, 11, 27, 6) });
    assert.deepEqual(six.map((i) => i.data.day), [180, 181, 1, 2], "29 to 31 December rest, and the plan comes round again");
    assert.equal(six[0].body, "Genesis 30 · Matthew 12");
    const notYet = await planReadingReminders({ ...base, journey: { ...journey, startsOn: "2029-01-01" }, nowMs: Date.UTC(2028, 11, 28, 6) });
    assert.deepEqual(notYet.map((i) => i.data.day), [1, 2, 3], "nothing before the plan begins");
    assert.deepEqual(await planReadingReminders({ ...base, nowMs, journey: { ...journey, finishedAt: "2028-01-02T00:00:00.000Z" } }), []);
    assert.deepEqual(await planReadingReminders({ ...base, nowMs, time: "7:00" }), []);
    assert.deepEqual(await planReadingReminders({ ...base, nowMs: Number.NaN }), []);
    const other = await planReadingReminders({ ...base, nowMs, accountId: "user_b" });
    assert.notEqual(other[0].identifier, items[0].identifier, "another account's reminder is never taken for this one's");
    const moved = await planReadingReminders({ ...base, nowMs, time: "20:00" });
    assert.ok(moved[0].identifier.startsWith("read-20280227-2000-") && moved[0].identifier.slice(-8) !== items[0].identifier.slice(-8));
    assert.ok(!JSON.stringify(items.map((i) => i.identifier)).match(/user_a|j1/));
    const newYork = await planReadingReminders({ ...base, nowMs, timeZone: "America/New_York" });
    assert.equal(newYork[0].fireAt.getTime(), Date.UTC(2028, 1, 27, 12, 0), "07:00 in New York, in winter");
    const unknownZone = await planReadingReminders({ ...base, nowMs, timeZone: "Mars/Olympus" });
    assert.equal(unknownZone[0].fireAt.getTime(), Date.UTC(2028, 1, 27, 7, 0), "a zone Intl does not know reads as UTC");
    assert.equal(isReadingReminderId(items[0].identifier), true);
    assert.equal(isReadingReminderId("aff-morning-abc"), false);
    assert.equal(isReadingReminderId("trial-ending"), false);
    assert.deepEqual(readReadingTap(items[0].data), { journeyId: "j1", day: 58 });
    assert.deepEqual(readReadingTap({ ...items[0].data, expo: "adds keys of its own" }), { journeyId: "j1", day: 58 });
    for (const bad of [null, "x", { kind: "trial_reminder" }, { kind: "reading_reminder", journeyId: "", day: 1 }, { kind: "reading_reminder", journeyId: "j", day: 0 }, { kind: "reading_reminder", journeyId: "j", day: 1.5 }, { kind: "reading_reminder", journeyId: 3, day: 1 }]) {
      assert.equal(readReadingTap(bad), null);
    }
  }, { signIn: false });
}

// ================================================================== the reminder service (the notifications world)
const J1 = { id: "j1", planId: "traditional-order", startsOn: "2026-01-01", createdAt: "2026-01-01T00:00:00.000Z", finishedAt: null };
const keptFile = (planId, now) => ({ file: W.readPlanAnswer(planId), fetchedAt: now });
const MORNING = Date.UTC(2026, 9, 25, 6, 0); // Sunday 25 October 2026, 06:00 UTC: today's 07:00 is ahead
const LATER = Date.UTC(2026, 9, 25, 10, 0); // 10:00: today's 07:00 has passed
const GRANTED = { granted: true, status: "granted", canAskAgain: true, ios: { status: 2 } };
const UNDETERMINED = { granted: false, status: "undetermined", canAskAgain: true, ios: { status: 0 } };
const DENIED = { granted: false, status: "denied", canAskAgain: false, ios: { status: 1 } };

// A notifications world with the reading repository and the kept plan files standing in: a check sets what the phone holds.
async function reminderWorld({ now = MORNING, platform = "ios", expoGo = false, permission = GRANTED, requestAnswer = null, plan = true } = {}) {
  const data = { journeys: new Map(), ticks: [], kept: new Map(), listeners: new Set() };
  const w = N.world({
    platform,
    expoGo,
    zone: "UTC",
    extraFakes: {
      "@/data/readingRepository": {
        __esModule: true,
        readJourney: async (id) => data.journeys.get(id) ?? null,
        readJourneys: async () => [...data.journeys.values()],
        readTicks: async (id) => data.ticks.filter((tick) => tick.journeyId === id),
        subscribeReading: (listener) => {
          data.listeners.add(listener);
          return () => data.listeners.delete(listener);
        },
        refreshReading: async () => undefined,
      },
      "@/db/readingDb": { __esModule: true, getKeptPlan: async (planId) => data.kept.get(planId) ?? null },
    },
  });
  N.clock.now = now;
  w.notifications.state.permission = { ...permission };
  w.notifications.state.requestAnswer = requestAnswer === null ? null : { ...requestAnswer };
  if (plan) {
    data.journeys.set("j1", { ...J1 });
    data.kept.set("traditional-order", keptFile("traditional-order", now));
  }
  const store = w.use("@/store/readingStore").useReadingStore;
  await store.persist.rehydrate();
  return Object.assign(w, {
    data,
    store,
    changed: () => [...data.listeners].forEach((listener) => listener()),
    reading: () => w.use("@/services/readingReminder"),
    readIds: () => [...w.notifications.scheduled.keys()].filter((id) => id.startsWith("read-")),
    // An affirmation of ours beside the reminders, which a clean-up must never touch.
    affirmation(identifier = "aff-morning-abcdef0123456789") {
      w.notifications.scheduled.set(identifier, { content: { title: "x", body: "y", data: {} }, trigger: {}, at: N.clock.now + 3_600_000 });
      return identifier;
    },
    // The switch on and the lead plan named, then the service following the account.
    start(userId = "user_a") {
      store.getState().setLead("j1");
      store.getState().setReminderOn(true);
      return w.reading().startReadingReminder(userId);
    },
  });
}

async function serviceChecks() {
  await ntest("service: with the switch on and a lead plan the week's notifications are scheduled with our prefix, the words, the tap data and a sound; planning again leaves the ones there alone; the switch off cancels ours and no affirmation", async () => {
    const w = await reminderWorld({ now: LATER });
    const affirmation = w.affirmation();
    const stop = w.start();
    await N.advance(1000);
    const ids = w.readIds();
    assert.equal(ids.length, 6, "today's 07:00 has passed at 10:00: the next six days");
    assert.ok(ids.every((id) => /^read-202610(2[6-9]|3[01])-0700-[0-9a-f]{8}$/.test(id)), ids.join(" "));
    const [first] = w.notifications.calls.schedule;
    assert.equal(first.identifier, ids[0]);
    assert.equal(first.content.title, "Today’s reading");
    assert.equal(first.content.body, "Genesis 49", "26 October is day 299");
    assert.deepEqual(first.content.data, { kind: "reading_reminder", journeyId: "j1", day: 299 });
    assert.equal(first.content.sound, "default");
    assert.equal(first.trigger.type, "date");
    assert.equal(first.trigger.date.getTime(), Date.UTC(2026, 9, 26, 7));
    assert.equal(w.notifications.calls.requests.length, 0, "a permission already given is not asked again");
    assert.ok(!JSON.stringify(w.notifications.calls.schedule).includes("user_"), "nothing of the person");
    const scheduled = w.notifications.calls.schedule.length;
    await w.reading().replanReadingReminder();
    await N.advance(100);
    assert.equal(w.notifications.calls.schedule.length, scheduled, "nothing scheduled twice");
    assert.equal(w.notifications.calls.cancel.length, 0);
    w.store.getState().setReminderOn(false);
    await N.advance(1000);
    assert.deepEqual(w.readIds(), []);
    assert.ok(w.notifications.scheduled.has(affirmation), "an affirmation is not ours to cancel");
    assert.equal(w.notifications.calls.cancel.length, 6);
    stop();
  });

  await ntest("service: today's readings marked as read take today's reminder away and leave the rest; a new time replaces every one; a new lead plan plans its own; the app's return plans again", async () => {
    const w = await reminderWorld();
    const stop = w.start();
    await N.advance(1000);
    assert.equal(w.readIds().length, 7);
    const today = w.readIds().find((id) => id.startsWith("read-20261025-"));
    assert.ok(today !== undefined);
    w.data.ticks.push({ journeyId: "j1", day: 298, position: 0, readAt: "2026-10-25T06:30:00.000Z" });
    w.changed();
    await N.advance(1000);
    assert.equal(w.readIds().length, 6);
    assert.ok(!w.readIds().includes(today));
    assert.equal(w.notifications.calls.schedule.length, 7, "the other six were left alone");
    w.store.getState().setReminderTime("20:30");
    await N.advance(1000);
    assert.equal(w.readIds().length, 6, "today's reading is read: six at the new time");
    assert.ok(w.readIds().every((id) => id.includes("-2030-")));
    assert.equal(w.notifications.calls.schedule.at(-1).trigger.date.getUTCHours(), 20);
    w.data.journeys.set("j2", { id: "j2", planId: "balanced-6-month", startsOn: "2026-07-01", createdAt: "2026-07-01T00:00:00.000Z", finishedAt: null });
    w.data.kept.set("balanced-6-month", keptFile("balanced-6-month", N.clock.now));
    w.store.getState().setLead("j2");
    await N.advance(1000);
    assert.equal(w.readIds().length, 7, "today's 20:30 is ahead and the new plan's day is not read");
    const latest = w.notifications.calls.schedule.slice(-7);
    assert.ok(latest.every((call) => call.content.data.journeyId === "j2"));
    assert.equal(latest[0].content.body, "Genesis 17 · Matthew 5", "25 October is the six-month plan's day 117");
    // A day passes while the app sleeps; on its return the week is planned again from the new today.
    N.clock.now = Date.UTC(2026, 9, 26, 9, 0);
    w.appState.emit("active");
    await N.advance(1000);
    assert.equal(w.readIds().length, 7);
    assert.ok(w.readIds().every((id) => !id.startsWith("read-20261025-")), "yesterday's is gone");
    assert.ok(w.readIds().some((id) => id.startsWith("read-20261101-")));
    stop();
  });

  await ntest("service: a finished plan and a plan whose file is not kept have no reminder; with no plan named, the newest running plan has it (prompt 49); clearReadingReminder removes ours alone, waiting or shown; after the session ends nothing listens", async () => {
    const w = await reminderWorld();
    const affirmation = w.affirmation();
    const stop = w.start();
    await N.advance(1000);
    assert.equal(w.readIds().length, 7);
    w.data.journeys.set("j1", { ...J1, finishedAt: "2026-10-25T05:00:00.000Z" });
    w.changed();
    await N.advance(1000);
    assert.deepEqual(w.readIds(), [], "a finished plan has none");
    w.data.journeys.set("j1", { ...J1 });
    w.data.kept.delete("traditional-order");
    w.changed();
    await N.advance(1000);
    assert.deepEqual(w.readIds(), [], "nothing to plan from until the file is kept");
    w.data.kept.set("traditional-order", keptFile("traditional-order", N.clock.now));
    w.changed();
    await N.advance(1000);
    assert.equal(w.readIds().length, 7);
    w.store.getState().setLead(null);
    await N.advance(1000);
    assert.equal(w.readIds().length, 7, "none named: the newest running plan's (prompt 49)");
    w.store.getState().setLead("j1");
    await N.advance(1000);
    assert.equal(w.readIds().length, 7);
    w.notifications.presented.push(
      { request: { identifier: "read-20261024-0700-deadbeef", content: { title: "t", body: "b", data: {} } }, date: N.clock.now - 86_400_000 },
      { request: { identifier: "aff-evening-0123456789abcdef", content: { title: "t", body: "b", data: {} } }, date: N.clock.now - 3_600_000 },
    );
    await w.reading().clearReadingReminder();
    assert.deepEqual(w.readIds(), []);
    assert.deepEqual(w.notifications.calls.dismiss, ["read-20261024-0700-deadbeef"]);
    assert.equal(w.notifications.presented.length, 1, "the shown affirmation stays");
    assert.ok(w.notifications.scheduled.has(affirmation));
    stop();
    const cancels = w.notifications.calls.cancel.length;
    w.store.getState().setLead(null);
    w.changed();
    w.appState.emit("active");
    await N.advance(1000);
    assert.equal(w.notifications.calls.cancel.length, cancels, "nothing listens after the session ends");
    // The week was planned twice: at the start and once the file was kept again. Since prompt 49 naming no plan keeps the same
    // running plan's week, so it is not planned again.
    assert.equal(w.notifications.calls.schedule.length, 14, "and nothing is planned");
  });

  await ntest("service: 'Remind me each day' asks the permission once, in context: granted turns the switch on and plans the week; denied leaves it off; Expo Go on Android has no notifications; Android plans on the affirmation channel, created first", async () => {
    const w = await reminderWorld({ permission: UNDETERMINED, requestAnswer: GRANTED });
    w.store.getState().setLead("j1");
    const stop = w.reading().startReadingReminder("user_a");
    await N.advance(100);
    assert.deepEqual(w.readIds(), [], "the switch is off");
    const result = await w.reading().enableReadingReminder();
    await N.advance(1000);
    assert.equal(result, "on");
    assert.equal(w.store.getState().reminderOn, true);
    assert.equal(w.notifications.calls.requests.length, 1);
    assert.equal(w.readIds().length, 7);
    stop();
    const denied = await reminderWorld({ permission: DENIED });
    denied.store.getState().setLead("j1");
    const stopDenied = denied.reading().startReadingReminder("user_a");
    assert.equal(await denied.reading().enableReadingReminder(), "denied");
    await N.advance(1000);
    assert.equal(denied.store.getState().reminderOn, false);
    assert.deepEqual(denied.readIds(), []);
    assert.equal(denied.notifications.calls.requests.length, 0, "a refusal is not asked again");
    stopDenied();
    const expoGo = await reminderWorld({ platform: "android", expoGo: true });
    assert.equal(await expoGo.reading().enableReadingReminder(), "unavailable");
    const stopExpoGo = expoGo.start();
    await N.advance(1000);
    assert.equal(expoGo.notifications.calls.schedule.length, 0);
    stopExpoGo();
    const android = await reminderWorld({ platform: "android" });
    const stopAndroid = android.start();
    await N.advance(1000);
    assert.equal(android.readIds().length, 7);
    assert.ok(android.notifications.calls.channels.length >= 1);
    assert.equal(android.notifications.calls.channels[0].id, "affirmations");
    assert.ok(android.notifications.calls.schedule.every((call) => call.trigger.channelId === "affirmations"));
    stopAndroid();
  });

  await ntest("service: a schedule that fails leaves the others and says only a step name in the log; a time that has passed on iOS is not asked for", async () => {
    const w = await reminderWorld();
    w.notifications.state.failSchedule.add("will-not-be-this-one");
    const stop = w.start();
    await N.advance(1000);
    const [second] = w.readIds().slice(1);
    w.notifications.state.failScheduleAll = true;
    w.store.getState().setReminderTime("08:00");
    await N.advance(1000);
    assert.deepEqual(w.readIds(), [], "the old ones were cancelled and none of the new could be scheduled");
    assert.ok(output.some((line) => line.includes("[reading reminder] schedule_failed")));
    assert.ok(output.every((line) => !line.includes(second) && !line.includes("08:00")));
    w.notifications.state.failScheduleAll = false;
    w.store.getState().setReminderTime("09:00");
    await N.advance(1000);
    assert.equal(w.readIds().length, 7);
    assert.ok(w.notifications.calls.schedule.every((call) => call.trigger.date.getTime() > call.now), "never a time that has passed");
    stop();
  });
}

// ================================================================== the tap
async function tapChecks() {
  await ntest("tap: a tapped reading reminder waits for the signed-in screens and for the plans on this phone, then opens the day; a plan that is gone opens the Bible tab; another kind of tap is not ours; after sign-out a tap waits for the next session", async () => {
    const w = await reminderWorld();
    const routing = w.routing();
    w.notifications.coldTap("read-20261025-0700-abcdef01", { kind: "reading_reminder", journeyId: "j1", day: 298 });
    routing.startNotificationRouting();
    await N.advance(100);
    assert.deepEqual(w.navigation.navigations, [], "nothing before the screens are up");
    w.navigation.signedIn();
    routing.openPendingTap();
    await N.advance(100);
    assert.deepEqual(w.navigation.navigations, [], "nothing before the plans on this phone can be asked");
    const stop = w.reading().startReadingReminder("user_a");
    await N.advance(100);
    assert.deepEqual(w.navigation.navigations, [{ name: "ReadingDay", params: { journeyId: "j1", day: 298 } }]);
    w.notifications.tap("read-20261026-0700-abcdef01", { data: { kind: "reading_reminder", journeyId: "gone", day: 3 } });
    await N.advance(100);
    assert.deepEqual(w.navigation.navigations[1], { name: "MainTabs", params: { screen: "Bible" }, options: { pop: true } });
    w.notifications.tap("something-else", { data: { kind: "something_else", journeyId: "j1", day: 1 } });
    await N.advance(100);
    assert.equal(w.navigation.navigations.length, 2);
    stop();
    w.notifications.tap("read-20261027-0700-abcdef01", { data: { kind: "reading_reminder", journeyId: "j1", day: 300 } });
    await N.advance(100);
    assert.equal(w.navigation.navigations.length, 2, "signed out: the tap waits");
    const again = w.reading().startReadingReminder("user_a");
    await N.advance(100);
    assert.deepEqual(w.navigation.navigations[2], { name: "ReadingDay", params: { journeyId: "j1", day: 300 } });
    again();
    assert.equal(w.analyticsCalls.length, 0, "no event about a reading reminder");
  });
}

// ================================================================== the shipped files
async function sourceChecks() {
  await ntest("source: sign-out forgets the lead plan and the reminder's switch and clears the reminder after the trial reminder's, before the plan watch stops; the plan files are never committed", async () => {
    const account = read("src/services/account.ts");
    has(account, "useReadingStore.getState().forget();", "the reading store is forgotten");
    const trial = account.indexOf("await clearTrialReminder();");
    const reading = account.indexOf("await clearReadingReminder();");
    const watch = account.lastIndexOf("stopPlanWatch();");
    assert.ok(trial > 0 && trial < reading && reading < watch, "the order of the clean-up");
    has(read(".gitignore"), "/reading-plans/", "the lead's plan files stay out of the repository");
  });

  await ntest("source: the Bible tab takes no params, the chapter screen and the three reading screens are on the root stack, a reflection's passage opens its chapter, Today draws the reading card between the deck and the capture bar, and the dock stays off the Bible tab", async () => {
    const types = read("src/navigation/types.ts");
    has(types, "  Bible: undefined;", "the tab");
    has(types, "  BibleChapter: { bookId?: string; chapter?: number; reference?: string } | undefined;", "the chapter screen");
    has(types, "  ReadingPlanStart: { planId?: string } | undefined;", "the wizard (a plan's id since prompt 49)");
    has(types, "  ReadingPlan: { journeyId: string };", "the plan screen");
    has(types, "  ReadingDay: { journeyId: string; day: number };", "the day screen");
    const root = read("src/navigation/RootNavigator.tsx");
    for (const name of ["BibleChapter", "ReadingPlanStart", "ReadingPlan", "ReadingDay"]) has(root, `name="${name}"`, "on the root stack");
    has(read("src/screens/journal/ReflectionScreen.tsx"), 'navigation.navigate("BibleChapter", { reference })', "a passage opens its chapter");
    has(
      read("src/screens/journal/JournalFeedScreen.tsx"),
      "{wordStack}\n      {/* The plan opened last (prompt 45), for a person who follows one; nothing otherwise. */}\n      <ReadingCard />\n      {wayIn}",
      "the reading card between the deck and the capture bar",
    );
    has(read("src/components/GracehushTabBar.tsx"), 'const TABS_WITHOUT_DOCK: readonly (keyof MainTabParamList)[] = ["Journal", "Bible", "Scholar"];', "no dock on the Bible tab");
    has(read("src/screens/reading/ReadingDayScreen.tsx"), 'navigation.navigate("NewEntry", { mode: "write", origin: "today", title: shown.title, returnTo: "back" })', "a note about the reading is a New Entry that comes back here");
  });

  await ntest("source: the reminder service imports no expo-notifications and no analytics and logs only a step name in development; the new screens and components hold no raw color, call no fetch, and the pictures live in images.ts", async () => {
    const service = read("src/services/readingReminder.ts");
    assert.ok(!/from "expo-notifications"|require\("expo-notifications"\)/.test(service), "expo-notifications stays in services/notifications.ts");
    assert.ok(!/analytics|haptics/.test(service), "no event and no haptic");
    for (const line of service.split("\n").filter((l) => l.includes("console."))) assert.ok(line.includes("__DEV__"), line);
    assert.ok(!service.includes("cancelAllScheduledNotificationsAsync") && !service.includes("dismissAllNotificationsAsync"));
    const files = [
      "src/components/reading/ReadingPicture.tsx",
      "src/components/reading/ProgressBar.tsx",
      "src/components/reading/ReminderRow.tsx",
      "src/components/reading/ReadingHeroCard.tsx",
      "src/components/reading/JourneyRow.tsx",
      "src/components/today/ReadingCard.tsx",
      "src/components/bible/ChapterBlocks.tsx",
      "src/components/bible/VerseSheet.tsx",
      "src/screens/bible/BibleScreen.tsx",
      "src/screens/bible/BibleChapterScreen.tsx",
      "src/screens/reading/ReadingPlanStartScreen.tsx",
      "src/screens/reading/ReadingPlanScreen.tsx",
      "src/screens/reading/ReadingDayScreen.tsx",
      "src/hooks/useReadingPlans.ts",
      "src/hooks/useVerseSheet.ts",
      "src/data/readingRepository.ts",
      "src/data/readingRemote.ts",
      "src/db/readingDb.ts",
      "src/db/readingChanges.ts",
    ];
    for (const file of files) {
      const text = read(file);
      assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(text), `${file}: a raw color`);
      assert.ok(!/\bfetch\(/.test(text), `${file}: never fetch`);
      assert.ok(!/console\.(log|info)\(/.test(text), `${file}: no log line`);
    }
    for (const screen of files.filter((file) => file.startsWith("src/screens/"))) {
      assert.ok(!/from "@\/api\//.test(read(screen)), `${screen}: a screen never calls the gateway itself`);
    }
    const images = read("src/constants/images.ts");
    has(images, "export const readingPictures", "the pictures");
    has(images, 'export type ReadingPictureKey =', "their keys");
    const sql = read("src/db/schema.ts");
    for (const table of ["reading_plans", "reading_journeys", "reading_progress", "reading_changes"]) has(sql, `CREATE TABLE ${table} (`, "the phone's table");
  });

  await ntest("files: the reading plans' twelve pictures (and the finish's key, prompt 49) and the lock screen's square are in the app: each imported and set under its key in a whole map, a progressive JPEG with no metadata at its size (the hero the whole painting, a banner for each order, the three orders and five paces small squares, the hero's square for the lock screen)", async () => {
    const images = read("src/constants/images.ts");
    const map = images.match(/export const readingPictures: Record<ReadingPictureKey, number> = \{\n([\s\S]*?)\n\};/);
    assert.ok(map, "a whole Record: every key has its picture, and no gradient stands in");
    const keys = ["hero", "order-traditional", "order-chronological", "order-balanced", "pace-6-months", "pace-1-year", "pace-2-years", "pace-3-years", "pace-4-years", "banner-traditional", "banner-chronological", "banner-balanced"];
    assert.equal(map[1].split("\n").filter((line) => line.trim() !== "").length, keys.length + 1, "thirteen entries: the finish's too");
    const pictures = keys.map((key) => [key, `reading-${key}.jpg`, key === "hero" ? [1290, 726] : key.startsWith("banner-") ? [1290, 561] : [384, 384]]);
    pictures.push(["the lock screen", "reading-hero-square.jpg", [1024, 1024]]);
    for (const [key, file, size] of pictures) {
      const name = file
        .replace(/\.jpg$/, "")
        .split("-")
        .map((part, i) => (i === 0 ? part : part[0].toUpperCase() + part.slice(1)))
        .join("");
      has(images, `import ${name} from "@/assets/images/${file}";`, `${key}: imported`);
      if (keys.includes(key)) has(map[1], `${key.includes("-") ? `"${key}"` : key}: ${name},`, `${key}: set under its key`);
      const info = jpegInfo(fs.readFileSync(path.join(REPO, "assets/images", file)));
      assert.deepEqual([info.width, info.height], size, file);
      assert.ok(info.progressive, `${file}: progressive, as every picture of the app`);
      assert.ok(!info.exif, `${file}: no metadata`);
    }
    has(images, "export const readingLockScreenPicture = readingHeroSquare;", "the lock screen's picture");
    assert.ok(!read("src/components/reading/ReadingPicture.tsx").includes("LinearGradient"), "no gradient left in the pictures' place");
  });

  await ntest("source: the Bible tab's redesign (2026-12-18): no second title on the home, the hero a plum-deep card with the painting melting into it, the read pill and the listen disc; Today's card and the plan's today card listen too; a plan's screen opens on its order's banner and lists its readings; the rows say the days read; the books can be searched on the phone and continue at the open chapter", async () => {
    const home = read("src/screens/bible/BibleScreen.tsx");
    assert.ok(!home.includes("words.home.title") && !home.includes("words.home.subtitle"), "no second title under the header");
    has(home, "<ReadingHeroFrame>", "the invitation is the same plum-deep card");
    has(home, "<ReadingHeroLoading />", "and so is its loading state");
    has(home, "listenToDay(lead, day);", "the disc starts the day aloud");
    const frame = read("src/components/reading/ReadingHeroFrame.tsx");
    has(frame, "rounded-hero bg-plum-deep", "Scholar's hero card");
    has(frame, '<ReadingPicture picture={picture} height={180} shape="top" />', "the painting 180 high");
    has(frame, 'picture = "hero"', "the hero's by default (the finish card draws its own, prompt 49)");
    has(frame, "gradients.readingHeroFade", "melting into the plum");
    const hero = read("src/components/reading/ReadingHeroCard.tsx");
    has(hero, "accessibilityLabel={words.listen.title}", "the disc says what it does");
    has(hero, "size-12 items-center justify-center rounded-full bg-rose", "a 48 rose disc on the hero and Today's card");
    has(hero, "size-11 items-center justify-center rounded-full bg-plum", "a 44 plum disc on the plan's today card");
    has(hero, "rounded-card bg-blush", "the plan's today card");
    has(hero, "words.plan.today", "its eyebrow");
    assert.ok(!hero.includes("headphones") && !hero.includes("listen.instead"), "no Listen instead button");
    has(read("src/components/today/ReadingCard.tsx"), "listenToDay(lead, day);", "Today's card listens too");
    const row = read("src/components/reading/JourneyRow.tsx");
    has(row, 'height={64} shape="square"', "the picture grows to 64");
    has(row, "planReadLine(view)", "the days read");
    assert.ok(!row.includes("numbers.percent"), "no percent");
    const plan = read("src/screens/reading/ReadingPlanScreen.tsx");
    has(plan, '<ReadingPicture picture={orderBanner(view.plan.arrangement)} height={160} shape="banner" />', "the order's banner");
    has(plan, "{words.plan.readings}", "one list of readings");
    has(plan, 'variant="plan"', "today first");
    has(plan, "listenToDay(view, day);", "listening from the plan's today card");
    has(plan, "words.numbers.partRead(", "a partly read day says how much");
    has(plan, "thin />", "with a thin bar");
    assert.ok(!plan.includes("incomplete_circle") && !plan.includes("partRead: {"), "no half-moon icon");
    assert.equal(plan.split("<ReadingHeroCard").length - 1, 1, "the hero card once, not twice");
    const bar = read("src/components/reading/ProgressBar.tsx");
    has(bar, "accessibilityLabel={label}", "the bar says the days read");
    has(bar, "thin: { height: 4 }", "the rows' thin bar");
    const picker = read("src/screens/bible/BiblePicker.tsx");
    has(picker, "<TextInput", "a search field");
    has(picker, "findBooks(query)", "filtered on the phone");
    has(picker, 'keyboardShouldPersistTaps="handled"', "a book is chosen with one tap while the keyboard is up");
    has(picker, "copy.reading.home.continueAt(", "the continue row");
    assert.ok(!picker.includes("track(") && !picker.includes("analytics"), "no event about a search");
    has(read("src/screens/reading/ReadingDayScreen.tsx"), "planReadLine(view)", "the day's bar says the days read");
    has(read("src/constants/theme.ts"), "readingHeroFade: {", "the hero's fade");
    has(read("src/hooks/useReadingPlans.ts"), "readingsWithTicks(planDay.readings, view.ticks, day)", "listening starts from the first reading not read");
    const copy = N.world().use("@/constants/copy").copy;
    assert.equal(copy.reading.numbers.daysRead(2, 3), "2 of 3 days read");
    assert.equal(copy.reading.numbers.daysRead(1, 1), "1 of 1 day read");
    assert.equal(copy.reading.numbers.partRead(1, 2), "1 of 2 read");
    assert.equal(copy.reading.plan.readings, "Readings");
    assert.equal(copy.reading.plan.today, "Today");
    assert.equal(copy.bible.findBook, "Find a book");
    assert.equal(copy.bible.noBooks("xyz"), "No book matches “xyz”.");
    assert.equal(copy.bible.a11y.findBook, "Find a book by its name");
    const gone = [copy.reading.numbers.percent, copy.reading.home.subtitle, copy.reading.listen.instead, copy.reading.a11y.progress, copy.reading.a11y.partRead, copy.reading.plan.earlier];
    assert.deepEqual(gone, [undefined, undefined, undefined, undefined, undefined, undefined], "the copy of what was removed is gone");
  });

  await ntest("source: the copy says only what the app does, in a caring voice: the notices, the reminder's title, the honest pace lines, and never a word of pressure", async () => {
    const copy = N.world().use("@/constants/copy").copy;
    assert.equal(copy.reading.notice.duplicate, "You’re already following this plan.");
    assert.equal(copy.reading.notice.limit, "You can follow up to three plans at a time.");
    assert.equal(copy.notifications.readingReminder.title, "Today’s reading");
    assert.equal(copy.reading.wizard.pace["1_year"].title, "Bible in 1 year");
    assert.equal(copy.reading.wizard.remind, "Remind me each day");
    assert.equal(copy.reading.plan.stopBody, "Your ticks for this plan will be removed. You can start it again at any time.");
    assert.equal(copy.reading.names.plan(copy.reading.names.arrangement.balanced, copy.reading.names.span["6_months"]), "Balanced reading · 6 months");
    assert.equal(copy.reading.numbers.dayOf(298, 365), "Day 298 of 365");
    assert.equal(copy.reading.a11y.tick("Genesis 24", true), "Genesis 24, read");
    const words = JSON.stringify(copy.reading);
    assert.ok(!/streak|behind|catch up|hurry|don’t miss|missed/i.test(words), "no pressure about a missed day");
    assert.ok(!/cancel|unsubscribe/i.test(words), "nothing about leaving");
    assert.ok(!words.includes("Gracehush"), "the product name as a person reads it");
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(words), "no emoji");
  });
}

(async () => {
  await gatewayChecks();
  await fileChecks();
  await changeChecks();
  await hookChecks();
  await pureChecks();
  await serviceChecks();
  await tapChecks();
  await sourceChecks();
  finished = true;
  const total = passed + failures.length;
  if (failures.length === 0) {
    fs.writeSync(1, `reading plans app: ${passed} of ${total} checks passed\n`);
  } else {
    fs.writeSync(1, `reading plans app: ${passed} of ${total} checks passed, ${failures.length} FAILED:\n\n - ${failures.join("\n - ")}\n`);
    process.exitCode = 1;
  }
})();
