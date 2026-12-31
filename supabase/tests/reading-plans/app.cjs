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
  // Prompt 54: a short plan is private to the person: neither its id nor a word of it.
  "short-",
  "made-up title",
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
    // The answer just downloaded reads as the kept copy does, its ranges with a short hyphen (seen on the iPhone, 2026-12-28).
    assert.match(JSON.stringify(W.readPlanAnswer("balanced-1-year")), /\d–\d/, "the server's file has the long one");
    assert.deepEqual(first.data, again.data);
    assert.ok(!/\d–\d/.test(JSON.stringify(first.data)), "no long dash on the first day either");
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

  // 2026-12-28: "Start my plan" tapped twice asked twice at once, each found the plan free, and the phone held the plan twice;
  // stopped, the second copy stayed, so the plan was still "already followed".
  await test("start: two starts of one plan at once begin it once, and the second is told the plan already runs; four whole-Bible plans at once stop at the three there is room for; a plan stopped is gone whole, and begins again", async (w) => {
    const r = repo(w);
    const { READING_PLANS_MAX_OPEN } = w.use("@/constants/app");
    setOnline(w, false);
    const at = DAY(2026, 10, 25);
    const [first, second] = await Promise.all([r.startReadingJourney("chronological-6-month", at), r.startReadingJourney("chronological-6-month", at)]);
    assert.deepEqual([first.ok, second.ok], [true, false], "one start");
    assert.deepEqual([second.code, second.message], ["INVALID", copyOf(w).reading.notice.duplicate]);
    assert.deepEqual((await r.readJourneys()).map((j) => j.id), [first.data.id], "one plan on the phone");
    assert.equal(await r.countPendingReadingChanges(), 1, "one start waits");
    await r.stopReadingJourney(first.data.id);
    assert.deepEqual(await r.readJourneys(), [], "no second copy stays behind");
    setOnline(w, true);
    await w.startEngine();
    await drained(w);
    await r.refreshReading(true);
    assert.deepEqual([(await r.readJourneys()).length, w.server.state.readingJourneys.length], [0, 0], "nor comes back from the server");
    assert.equal(notices(w).getState().readingRefused, null, "and the server refused nothing");
    const again = await r.startReadingJourney("chronological-6-month", at);
    assert.equal(again.ok, true, "the plan begins again");
    await r.stopReadingJourney(again.data.id);
    // The other rule the phone checks first: room for one more plan through the whole Bible.
    const asked = ["traditional-order-6-month", "chronological-6-month", "balanced-6-month", "traditional-order"];
    assert.equal(READING_PLANS_MAX_OPEN, asked.length - 1);
    const answers = await Promise.all(asked.map((planId) => r.startReadingJourney(planId, at)));
    assert.deepEqual(answers.map((answer) => answer.ok), [true, true, true, false]);
    assert.deepEqual([answers[3].code, answers[3].message], ["INVALID", copyOf(w).reading.notice.limit]);
    assert.deepEqual((await r.readJourneys()).map((j) => j.planId).sort(), asked.slice(0, 3).sort());
    await drained(w);
    assert.deepEqual([w.server.state.readingJourneys.length, notices(w).getState().readingRefused], [3, null], "the server has the three and refused none");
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

  await test("rules: the server's two rules are checked on the phone first, with the notice the Bible tab shows and nothing sent: the same plan twice, and a fourth plan through the whole Bible; a finished plan does not count, and neither does a short one", async (w) => {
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
    // Short plans start beside the three, as many as the person wants, here and on the server, and never one twice at once
    // (2026-12-26); they open no place for a fourth of the others.
    for (const short of ["short-02", "short-07", "short-30", "short-34"]) {
      later();
      assert.equal((await r.startReadingJourney(short, DAY(2026, 10, 25))).ok, true, short);
    }
    assert.deepEqual(await r.startReadingJourney("short-07", DAY(2026, 10, 25)), { ok: false, code: "INVALID", message: copy.reading.notice.duplicate });
    assert.deepEqual(await r.startReadingJourney("balanced-2-year", DAY(2026, 1, 1)), fourth);
    await drained(w);
    assert.equal(w.server.state.readingJourneys.length, 7, "the server took the four short ones");
    assert.equal(notices(w).getState().readingRefused, null);
    for (const kept of (await r.readJourneys()).filter((one) => one.planId.startsWith("short-"))) await r.stopReadingJourney(kept.id);
    await drained(w);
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
    assert.equal(w.server.state.requests.length, before + 4, "a minute later the three tables are read: the journeys, the ticks in their two pages, and the saved plans (prompt 54)");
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
    assert.deepEqual([s.lead.daysRead, s.lead.percent, s.lead.todayComplete, s.lead.finished], [0, 0, false, false], "nothing read: no share to say");
    assert.deepEqual([s.lead.daysDue, s.lead.daysComplete], [undefined, undefined], "one count, of all the plan's days (2026-12-30)");
    assert.equal(s.canStartWhole, true);
    assert.deepEqual(s.today, DAY(2026, 10, 25));
    assert.equal(planCalls(w).length, 1, "the file once");
    assert.equal(readingStore(w).getState().leadJourneyId, j.id, "the newest plan leads when none was opened");
    assert.ok(rest(w, "reading_journeys", "GET").length >= 1, "the server was asked for the plans on focus");
    // Today's reading read: done.
    await r.setReadingRead(j.id, 298, 0, true);
    await until(() => h.result.current.lead?.todayComplete === true, "the tick reaches the hook");
    s = h.result.current;
    assert.deepEqual(hooks.heroStateOf(s.lead), { kind: "done", day: 298, next: null }, "a calendar plan names no next day");
    assert.deepEqual([s.lead.daysRead, s.lead.percent], [1, 1], "1 of the plan's 365 days: 1%, never 0 once a day is read");
    // A second plan: the one the store names stays the lead until the person opens the new one.
    later();
    const { data: k } = await r.startReadingJourney("balanced-6-month", DAY(2026, 7, 1));
    await until(() => h.result.current.journeys.length === 2 && h.result.current.journeys.every((v) => v.fileStatus === "ready"), "two plans with files");
    assert.equal(h.result.current.lead.journey.id, j.id);
    assert.equal(h.result.current.canStartWhole, true);
    h.result.current.setLead(k.id);
    await until(() => h.result.current.lead?.journey.id === k.id, "the opened plan leads");
    assert.deepEqual(hooks.heroStateOf(h.result.current.lead), { kind: "reading", day: 117, title: "Genesis 17 · Matthew 5" });
    assert.equal(planCalls(w).length, 2);
    // A short plan takes none of the three places (2026-12-26); three unfinished plans through the whole Bible leave none.
    later();
    const { data: short } = await r.startReadingJourney("short-02", DAY(2026, 10, 25));
    await until(() => h.result.current.journeys.length === 3, "a short plan beside them");
    assert.equal(h.result.current.canStartWhole, true);
    // A plan just started is named before this list holds it: the lead is not handed back to an older one meanwhile.
    later();
    const { data: third } = await r.startReadingJourney("chronological-2-year", DAY(2026, 1, 1));
    h.result.current.setLead(third.id);
    await until(() => h.result.current.journeys.length === 4, "four plans");
    await W.settle(6);
    assert.equal(h.result.current.canStartWhole, false);
    assert.equal(readingStore(w).getState().leadJourneyId, third.id, "the plan started last leads");
    // And a plan that leaves the phone gives the lead up, to the newest that runs.
    await r.stopReadingJourney(third.id);
    await until(() => readingStore(w).getState().leadJourneyId === short.id, "the newest running plan leads");
    h.unmount();
    assert.equal(h.renders() > 3, true);
  });

  await test("hooks: a plan read alone counts from its start (2026-12-28): day 1 on the day it begins, one that begins later says so, and both move on when the app returns on another day", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney("traditional-order", DAY(2026, 12, 28));
    later();
    const { data: k } = await r.startReadingJourney("balanced-6-month", DAY(2027, 1, 1));
    const h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.journeys.length === 2 && h.result.current.journeys.every((v) => v.fileStatus === "ready"), "two plans with files");
    const byId = (id) => h.result.current.journeys.find((v) => v.journey.id === id);
    assert.deepEqual(byId(j.id).today, { kind: "day", day: 1 }, "never day 362");
    assert.deepEqual(hooks.heroStateOf(byId(j.id)), { kind: "reading", day: 1, title: "Genesis 1" });
    assert.deepEqual(byId(k.id).today, { kind: "notYet", startsOn: DAY(2027, 1, 1) });
    assert.deepEqual(hooks.heroStateOf(byId(k.id)), { kind: "notYet", title: "Genesis 1 · Matthew 1" });
    assert.equal(h.result.current.lead.journey.id, k.id, "the newest unfinished plan leads");
    W.clock.now = Date.UTC(2027, 0, 1, 12);
    w.appState.emit("active");
    await until(() => byId(k.id)?.today.kind === "day", "the clock read again on return");
    assert.deepEqual([byId(j.id).today.day, byId(k.id).today.day], [5, 1]);
    assert.deepEqual([byId(j.id).daysRead, byId(j.id).percent], [0, 0]);
    assert.deepEqual(h.result.current.today, DAY(2027, 1, 1));
    h.unmount();
  }, { now: Date.UTC(2026, 11, 28, 12) });

  await test("hooks: a plan read with a group counts from the group's start (2026-12-30): a member who joined later is on the group's day, and no day rests, on February 29 or at the year's end (the clock read again when the app returns)", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    for (const planId of ["traditional-order", "chronological-6-month"]) assert.equal((await r.loadPlanFile(planId)).ok, true);
    setOnline(w, false);
    const inGroup = (id, planId, startsOn, dayOne) =>
      r.keepServerJourney({ id, planId, startsOn, createdAt: new Date(W.clock.now).toISOString(), finishedAt: null, groupId: "g1", yearOne: Number(dayOne.slice(0, 4)), dayOne });
    // The group began on 19 February 2028 and the member joined on the 27th: on the 29th it is the group's day 11, a day like any other.
    await inGroup("j-leap", "traditional-order", "2028-02-27", "2028-02-19");
    const h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.lead?.fileStatus === "ready", "the group's plan");
    assert.deepEqual(h.result.current.lead.today, { kind: "day", day: 11 }, "the group's day, not the member's third");
    assert.deepEqual(hooks.heroStateOf(h.result.current.lead), { kind: "reading", day: 11, title: h.result.current.lead.todayTitle });
    h.unmount();
    // A six-month plan whose group began on 1 July 2026: 28 December is its day 181, and on the 30th it has come round to day 2.
    W.clock.now = Date.UTC(2026, 11, 28, 12);
    await inGroup("j-six", "chronological-6-month", "2026-07-01", "2026-07-01");
    readingStore(w).getState().setLead("j-six");
    const h2 = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h2.result.current.lead?.journey.id === "j-six" && h2.result.current.lead.fileStatus === "ready", "the six-month plan");
    assert.deepEqual(hooks.heroStateOf(h2.result.current.lead), { kind: "reading", day: 181, title: "Genesis 31" });
    W.clock.now = Date.UTC(2026, 11, 30, 12);
    w.appState.emit("active");
    await until(() => h2.result.current.lead?.today.day === 2, "the clock read again on return");
    assert.equal(hooks.heroStateOf(h2.result.current.lead).kind, "reading", "a reading every day: nothing rests");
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

  await test("hooks: a plan started today counts its days read of all its days (1 of 365 is 1%, far from a full bar), a day read ahead of its date counts too, and listening from a card starts the day's readings with their ticks; a day the plan does not have starts nothing", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney("traditional-order", DAY(2026, 10, 25));
    const h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.lead?.fileStatus === "ready", "the plan and its file");
    let lead = h.result.current.lead;
    assert.deepEqual([lead.daysRead, lead.percent], [0, 0], "nothing read yet");
    await r.setReadingRead(j.id, 1, 0, true);
    await until(() => h.result.current.lead?.todayComplete === true, "today read");
    lead = h.result.current.lead;
    assert.deepEqual([lead.daysRead, lead.percent], [1, 1], "1 of 365 days read: 1%");
    await r.setReadingRead(j.id, 2, 0, true);
    await until(() => h.result.current.lead?.daysRead === 2, "tomorrow read ahead");
    lead = h.result.current.lead;
    assert.deepEqual([lead.daysRead, lead.percent], [2, 1], "a day read ahead of its date is a day read");
    hooks.listenToDay(lead, 1);
    assert.equal(w.readingAudio.starts.length, 1);
    assert.deepEqual(w.readingAudio.starts[0], {
      journeyId: j.id,
      planId: "traditional-order",
      planName: "Traditional order · 1 year",
      day: 1,
      finished: false,
      readings: [{ position: 0, label: "Genesis 1", read: true }],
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

// ================================================================== short plans (prompt 54)
const inZone = (iso) => Date.parse(iso);
// The ticks of whole days, each reading of a day at the same time.
const ticksOf = (file, days) =>
  Object.entries(days).flatMap(([day, readAt]) =>
    file.days[Number(day) - 1].readings.map((_, position) => ({ journeyId: "j1", day: Number(day), position, readAt })),
  );
const bookmarks = (w) => rest(w, "plan_bookmarks");
const savedIds = async (w) => (await repo(w).readBookmarks()).map((bookmark) => bookmark.planId);

async function shortChecks() {
  await test("short plan: its day for today is the first day not fully read, read in or out of order; a day finished today waits with the next one named, the highest of several; a tick taken back opens the day again; a new date moves on, and nothing is ever missed", async (w) => {
    const { shortPlanDay } = w.use("@/utils/planProgress");
    const file = W.readPlanAnswer("short-01");
    const day = (ticks, today, zone = "UTC") => shortPlanDay(file, ticks, today, zone);
    const TODAY = DAY(2026, 12, 23);
    const AT = "2026-12-23T07:00:00.000Z";
    const BEFORE = "2026-12-22T07:00:00.000Z";
    assert.deepEqual(day([], TODAY), { day: 1, done: false, next: 1 });
    assert.deepEqual(day(ticksOf(file, { 1: AT }).slice(0, 1), TODAY), { day: 1, done: false, next: 1 }, "one of its two readings");
    assert.deepEqual(day(ticksOf(file, { 1: AT }), TODAY), { day: 1, done: true, next: 2 }, "finished today");
    assert.deepEqual(day(ticksOf(file, { 1: AT }), DAY(2026, 12, 24)), { day: 2, done: false, next: 2 }, "the next date");
    assert.deepEqual(day(ticksOf(file, { 1: AT }), DAY(2027, 1, 30)), { day: 2, done: false, next: 2 }, "weeks later the same day waits");
    assert.deepEqual(day(ticksOf(file, { 1: AT, 2: AT }), TODAY), { day: 2, done: true, next: 3 }, "two on one date: the highest counts");
    assert.deepEqual(day(ticksOf(file, { 3: BEFORE }), TODAY), { day: 1, done: false, next: 1 }, "read out of order: the first not read");
    assert.deepEqual(day(ticksOf(file, { 1: BEFORE, 3: BEFORE }), TODAY), { day: 2, done: false, next: 2 });
    assert.deepEqual(day(ticksOf(file, { 3: AT }), TODAY), { day: 3, done: true, next: 1 }, "day 3 finished today, and day 1 is the next");
    assert.deepEqual(day(ticksOf(file, { 1: AT }).slice(1), TODAY), { day: 1, done: false, next: 1 }, "a tick taken back opens the day again");
    // The last tick decides the date: begun yesterday, finished today.
    const begun = [{ journeyId: "j1", day: 1, position: 0, readAt: BEFORE }, { journeyId: "j1", day: 1, position: 1, readAt: AT }];
    assert.deepEqual(day(begun, TODAY), { day: 1, done: true, next: 2 });
    const all = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [n, n === 7 ? AT : BEFORE]));
    assert.deepEqual(day(ticksOf(file, all), TODAY), { day: 7, done: true, next: null }, "every day read");
    assert.deepEqual(day(ticksOf(file, all), DAY(2026, 12, 24)), { day: 7, done: false, next: null });
  }, { signIn: false });

  await test("short plan: a day finished just before midnight belongs to that date on the phone's own clock, in any zone", async (w) => {
    const { shortPlanDay } = w.use("@/utils/planProgress");
    const file = W.readPlanAnswer("short-01");
    // 23:59 on December 22 in New York is already December 23 in UTC, and in Auckland.
    const late = ticksOf(file, { 1: "2026-12-23T04:59:00.000Z" });
    assert.deepEqual(shortPlanDay(file, late, DAY(2026, 12, 22), "America/New_York"), { day: 1, done: true, next: 2 });
    assert.deepEqual(shortPlanDay(file, late, DAY(2026, 12, 23), "America/New_York"), { day: 2, done: false, next: 2 });
    assert.deepEqual(shortPlanDay(file, late, DAY(2026, 12, 23), "UTC"), { day: 1, done: true, next: 2 });
    assert.deepEqual(shortPlanDay(file, late, DAY(2026, 12, 23), "Pacific/Auckland"), { day: 1, done: true, next: 2 });
  }, { signIn: false });

  await test("hooks: a short plan from its start to its finish: the hero reads its day, says the next is ready once the day is read, moves on the next date with nothing missed, and the finish is one event that never says which plan", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney("short-06", DAY(2026, 10, 25));
    const h = w.renderHook(() => hooks.useReadingPlans());
    const lead = () => h.result.current.lead;
    await until(() => lead()?.fileStatus === "ready", "the plan and its file");
    assert.equal(lead().name, "Tired and rest");
    assert.deepEqual(hooks.heroStateOf(lead()), { kind: "reading", day: 1, title: "A made-up title 1" });
    assert.deepEqual([lead().daysRead, lead().percent, lead().nextDay], [0, 0, null]);
    const day = w.renderHook(() => hooks.useReadingDay(j.id, 1));
    await until(() => day.result.current.status === "ready", "day 1");
    assert.equal(day.result.current.view.date, null, "a day has no date");
    assert.equal(day.result.current.view.title, "A made-up title 1");
    day.result.current.completeDay();
    await until(() => lead()?.todayComplete === true, "day 1 read");
    assert.deepEqual(hooks.heroStateOf(lead()), { kind: "done", day: 1, next: 2 });
    assert.deepEqual([lead().daysRead, lead().percent], [1, 20], "1 of its 5 days");
    // Day 2 on the same date: the same words, with day 3.
    await r.completeReadingDay(j.id, 2, [0]);
    await until(() => lead()?.daysRead === 2, "day 2 read");
    assert.deepEqual(hooks.heroStateOf(lead()), { kind: "done", day: 2, next: 3 });
    day.unmount();
    // Ten days later: day 3 waits, and nothing was missed.
    W.clock.now += 10 * 24 * 60 * 60_000;
    w.appState.emit("active");
    await until(() => lead()?.today.kind === "day" && lead().today.day === 3, "day 3 waits");
    assert.deepEqual(hooks.heroStateOf(lead()), { kind: "reading", day: 3, title: "A made-up title 3" });
    assert.deepEqual([lead().daysRead, lead().percent], [2, 40]);
    await r.completeReadingDay(j.id, 3, [0, 1]);
    await r.completeReadingDay(j.id, 4, [0]);
    const last = w.renderHook(() => hooks.useReadingDay(j.id, 5));
    await until(() => last.result.current.status === "ready" && lead()?.daysRead === 4, "the last day");
    last.result.current.completeDay();
    await until(() => lead()?.finished === true, "finished");
    assert.deepEqual(hooks.heroStateOf(lead()), { kind: "finished" });
    assert.deepEqual(w.analyticsCalls, [
      ["reading_day_completed", {}],
      ["reading_day_completed", {}],
      ["reading_plan_finished", { arrangement: "short", span: "days" }],
    ]);
    assert.deepEqual(hooks.nextJourneys(lead(), h.result.current), { again: true });
    last.unmount();
    h.unmount();
  });

  await test("hooks: a short plan whose file is not here yet has no day to name; its lock screen says the day of the plan alone, and a calendar plan's still says its name", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    setOnline(w, false);
    const { data: j } = await r.startReadingJourney("short-02", DAY(2026, 10, 25));
    const h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.lead?.fileStatus === "offline", "offline");
    assert.deepEqual(h.result.current.lead.today, { kind: "unknown" }, "no “Day 1 of 7” before the file is here");
    assert.deepEqual(hooks.heroStateOf(h.result.current.lead), { kind: "offline" });
    setOnline(w, true);
    await until(() => h.result.current.lead?.fileStatus === "ready", "loaded by itself");
    hooks.listenToDay(h.result.current.lead, 1);
    const started = w.readingAudio.starts[0];
    assert.deepEqual([started.journeyId, started.planId, started.day, started.planName], [j.id, "short-02", 1, "Day 1 of 7"]);
    assert.ok(!JSON.stringify(started).includes("Grief"), "nothing about what the plan is about");
    const { planOnLockScreen, planName } = w.use("@/utils/planName");
    const { planById, SHORT_PLANS } = w.use("@/constants/readingPlans");
    assert.equal(planOnLockScreen(planById("traditional-order"), 298), "Traditional order · 1 year");
    for (const plan of SHORT_PLANS) {
      assert.equal(planOnLockScreen(plan, 3), `Day 3 of ${plan.totalDays}`);
      assert.ok(!planOnLockScreen(plan, 3).includes(planName(plan)));
    }
    h.unmount();
  });

  await test("save for later: a plan saved offline is on the phone at once and sent when online, the plan's id alone; saved then taken off offline is one request; saved on two phones is one row and no error; a plan the catalog lacks is nothing", async (w) => {
    const r = repo(w);
    setOnline(w, false);
    await r.setBookmark("short-01", true);
    later();
    await r.setBookmark("short-09", true);
    assert.deepEqual(await savedIds(w), ["short-09", "short-01"], "the newest first");
    assert.equal(await r.countPendingReadingChanges(), 2);
    assert.equal(bookmarks(w).length, 0, "nothing sent offline");
    await r.setBookmark("short-09", false);
    assert.deepEqual(await savedIds(w), ["short-01"]);
    await r.setBookmark("no-such-plan", true);
    assert.equal(await r.countPendingReadingChanges(), 2, "one change a plan, and none for a plan that is not one");
    // The other phone saved the first plan already.
    w.server.state.planBookmarks.push({ user_id: "user_a", plan_id: "short-01", created_at: W.stamp(W.clock.now - 5_000) });
    setOnline(w, true);
    await w.startEngine();
    await drained(w);
    const sent = bookmarks(w).filter((request) => request.method !== "GET");
    assert.deepEqual(sent.map((request) => [request.method, request.body ?? null]), [["POST", { plan_id: "short-01" }], ["DELETE", null]]);
    assert.ok(sent[1].search.includes("plan_id=eq.short-09") && sent[1].search.includes("user_id=eq.user_a"), sent[1].search);
    assert.equal(w.server.state.planBookmarks.length, 1, "one row for the two phones");
    await r.refreshReading(true);
    assert.deepEqual(await savedIds(w), ["short-01"]);
    // Taken off on the other phone: the refresh takes it off here; saved there, it comes.
    w.server.state.planBookmarks = [{ user_id: "user_a", plan_id: "short-20", created_at: W.stamp(W.clock.now) }, { user_id: "user_b", plan_id: "short-21", created_at: W.stamp(W.clock.now) }];
    await r.refreshReading(true);
    assert.deepEqual(await savedIds(w), ["short-20"], "the server's, and never another account's");
  });

  await test("save for later: starting a plan takes it off, on the phone and on the server, and no other; a plan the server refuses to save leaves quietly", async (w) => {
    const r = repo(w);
    await w.startEngine();
    await r.setBookmark("short-01", true);
    later();
    await r.setBookmark("short-02", true);
    await drained(w);
    assert.equal(w.server.state.planBookmarks.length, 2);
    const started = await r.startReadingJourney("short-01", DAY(2026, 10, 25));
    assert.equal(started.ok, true);
    assert.deepEqual(await savedIds(w), ["short-02"]);
    await drained(w);
    assert.deepEqual(w.server.state.planBookmarks.map((row) => row.plan_id), ["short-02"]);
    assert.equal(w.server.state.readingJourneys.length, 1);
    // Refused for good (the server's catalog lacks it): nothing is said, and the next refresh takes it off the phone.
    w.server.state.rest.plan_bookmarks.push(() => W.json(409, { code: "23503", message: "plan_bookmarks_plan_id_fkey", details: null, hint: null }));
    await r.setBookmark("short-03", true);
    await drained(w);
    assert.equal(notices(w).getState().readingRefused, null, "no notice for a saved plan");
    await r.refreshReading(true);
    assert.deepEqual(await savedIds(w), ["short-02"]);
    // One started on another phone while saved here: it runs, and its bookmark goes with the refresh.
    w.server.state.readingJourneys.push(serverJourney(OTHER_PHONE, "short-02"));
    w.server.state.planBookmarks = [];
    await r.refreshReading(true);
    assert.deepEqual(await savedIds(w), []);
    assert.equal((await r.readJourneys()).length, 2);
  });

  await test("refresh: saved plans that cannot be read leave the phone's as they are, and the plans and the ticks are laid down all the same", async (w) => {
    const r = repo(w);
    await w.startEngine();
    await r.setBookmark("short-05", true);
    await drained(w);
    w.server.state.readingJourneys.push(serverJourney(OTHER_PHONE, "short-04"));
    w.server.state.readingProgress.push({ journey_id: OTHER_PHONE, user_id: "user_a", day: 1, position: 0, read_at: W.stamp(W.clock.now) });
    w.server.state.planBookmarks = [];
    w.server.state.rest.plan_bookmarks.push(() => W.json(404, { code: "42P01", message: "no such table", details: null, hint: null }));
    await r.refreshReading(true);
    assert.deepEqual((await r.readJourneys()).map((journey) => journey.id), [OTHER_PHONE]);
    assert.equal((await r.readTicks(OTHER_PHONE)).length, 1);
    assert.deepEqual(await savedIds(w), ["short-05"], "not taken off by an answer that never came");
  });

  await test("refresh: an answer that comes after a sign-out is never laid on the next account's phone, whose own plans come at its first look, whatever the minute; the same person signing in again finds theirs at once", async (w) => {
    const r = repo(w);
    const { state } = w.server;
    const { deleteUserDatabase } = w.use("@/db/database");
    const onPhone = async () => [...(await r.readJourneys()).map((journey) => journey.id), ...(await savedIds(w))];
    state.readingJourneys = [serverJourney(OTHER_PHONE, "traditional-order"), serverJourney(FOUR_YEARS, "short-04", { user: "user_b" })];
    state.planBookmarks = [{ user_id: "user_a", plan_id: "short-05", created_at: W.stamp(W.clock.now) }];
    setOnline(w, true);
    await r.refreshReading();
    assert.deepEqual(await onPhone(), [OTHER_PHONE, "short-05"]);
    // Out and in again within the minute: the phone keeps nothing at a sign-out, so it asks.
    await deleteUserDatabase("user_a");
    await w.signIn();
    assert.deepEqual(await onPhone(), []);
    await r.refreshReading();
    assert.deepEqual(await onPhone(), [OTHER_PHONE, "short-05"], "the same person's, at the first look");
    // The three answers are still on their way when another account has signed in.
    let open;
    state.gate = new Promise((resolve) => (open = resolve));
    const before = state.requests.length;
    const refreshing = r.refreshReading(true);
    await until(() => state.requests.length === before + 3, "the three requests");
    await deleteUserDatabase("user_a");
    await w.signIn({ id: "user_b", getToken: async () => "tokB" });
    state.gate = null;
    open();
    await refreshing;
    assert.deepEqual(await onPhone(), [], "the first account's plans on the second one's phone");
    await r.refreshReading();
    assert.deepEqual(await onPhone(), [FOUR_YEARS]);
  });

  // A change made and sent while a refresh's answer is on its way is in no list when the answer is laid down, and the answer is
  // older than it. Each kind of change keeps what the phone has.
  const race = (name, during, kept) =>
    test(`refresh: ${name} while the server's answer is on its way is kept`, async (w) => {
      const r = repo(w);
      const db = readingDb(w);
      const remote = w.use("@/data/readingRemote");
      await w.startEngine();
      const { data: j } = await r.startReadingJourney("traditional-order", DAY(2026, 10, 20));
      await r.setReadingRead(j.id, 1, 0, true);
      await r.setBookmark("short-08", true);
      await drained(w);
      await r.refreshReading(true);
      let open;
      const gate = new Promise((resolve) => (open = resolve));
      let answered = 0;
      const real = { ...remote };
      // The server answers now, and the answer arrives later.
      for (const ask of ["selectJourneys", "selectTicks", "selectBookmarks"]) {
        remote[ask] = async () => {
          const answer = await real[ask]();
          answered += 1;
          await gate;
          return answer;
        };
      }
      const refreshing = r.refreshReading(true);
      await until(() => answered === 3, "the server has answered");
      const made = await during({ w, r, db, id: j.id });
      await drained(w);
      open();
      await refreshing;
      Object.assign(remote, real);
      assert.equal(await kept({ r, db, id: j.id, made }), true, "the older answer undid it");
      // The next refresh agrees with the phone.
      await r.refreshReading(true);
      assert.equal(await kept({ r, db, id: j.id, made }), true, "and it is on the server");
    });
  await race("a reading ticked", ({ r, id }) => r.setReadingRead(id, 1, 1, true), async ({ r, id }) => (await r.readTicks(id)).some((tick) => tick.position === 1));
  await race("a tick taken back", ({ r, id }) => r.setReadingRead(id, 1, 0, false), async ({ r, id }) => (await r.readTicks(id)).length === 0);
  await race("a plan started", async ({ r }) => (await r.startReadingJourney("short-03", DAY(2026, 10, 25))).data.id, async ({ r, made }) => (await r.readJourney(made)) !== null);
  await race("a plan stopped", ({ r, id }) => r.stopReadingJourney(id), async ({ r, id }) => (await r.readJourney(id)) === null);
  await race(
    "a plan finished",
    async ({ r, db, id }) => {
      // A kept file of one day, so the tick that completes the day finishes the plan.
      await db.keepPlan({ ...W.readPlanAnswer("traditional-order"), totalDays: 1, days: W.readPlanAnswer("traditional-order").days.slice(0, 1) });
      await r.setReadingRead(id, 1, 0, false);
      return r.setReadingRead(id, 1, 0, true);
    },
    async ({ r, id, made }) => made === true && (await r.readJourney(id)).finishedAt !== null,
  );
  await race("a plan saved for later", ({ r }) => r.setBookmark("short-01", true), async ({ r }) => (await r.readBookmarks()).some((bookmark) => bookmark.planId === "short-01"));
  await race("a saved plan taken off", ({ r }) => r.setBookmark("short-08", false), async ({ r }) => !(await r.readBookmarks()).some((bookmark) => bookmark.planId === "short-08"));

  await test("reminder plan: a short plan's names the first day not fully read by its passages, every date ahead, never a title of a day or of the plan; none on a date a day was finished, and none once every day is read", async (w) => {
    const { planReadingReminders } = w.use("@/utils/readingReminder");
    const { planById, SHORT_PLANS } = w.use("@/constants/readingPlans");
    const { planName } = w.use("@/utils/planName");
    const { READING_REMINDER_DAYS } = w.use("@/constants/app");
    const file = W.readPlanAnswer("short-01");
    const journey = { id: "j1", planId: "short-01", startsOn: "2026-12-20", createdAt: "2026-12-20T00:00:00.000Z", finishedAt: null, groupId: null, yearOne: null, dayOne: null };
    const base = { journey, plan: planById("short-01"), file, ticks: [], accountId: "user_a", time: "07:00", timeZone: "UTC", hash: sha, nowMs: inZone("2026-12-23T06:00:00.000Z") };
    let items = await planReadingReminders(base);
    assert.equal(items.length, READING_REMINDER_DAYS, "one a date");
    assert.deepEqual(new Set(items.map((item) => item.body)), new Set(["Psalm 1 · Matthew 1:1–2"]), "day 1's passages, on every date");
    assert.deepEqual(items.map((item) => item.data.day), items.map(() => 1));
    assert.equal(new Set(items.map((item) => item.identifier)).size, items.length);
    // Day 1 finished this morning: nothing today, and day 2 from tomorrow.
    items = await planReadingReminders({ ...base, ticks: ticksOf(file, { 1: "2026-12-23T05:30:00.000Z" }) });
    assert.equal(items[0].fireAt.toISOString(), "2026-12-24T07:00:00.000Z");
    assert.equal(items.length, READING_REMINDER_DAYS - 1);
    assert.deepEqual(new Set(items.map((item) => [item.body, item.data.day].join("|"))), new Set(["Psalm 2|2"]));
    // Read yesterday: today's names day 2.
    items = await planReadingReminders({ ...base, ticks: ticksOf(file, { 1: "2026-12-22T05:30:00.000Z" }) });
    assert.equal(items[0].fireAt.toISOString(), "2026-12-23T07:00:00.000Z");
    assert.equal(items[0].data.day, 2);
    const all = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [n, "2026-12-22T05:30:00.000Z"]));
    assert.deepEqual(await planReadingReminders({ ...base, ticks: ticksOf(file, all) }), [], "every day read");
    // Whatever the plan and the day, the words are a place in the Bible: the day's title and the plan's never stand in them.
    for (const plan of SHORT_PLANS) {
      const answer = W.readPlanAnswer(plan.id);
      const [item] = await planReadingReminders({ ...base, plan, file: answer, journey: { ...journey, planId: plan.id } });
      assert.equal(item.title, "Today’s reading");
      for (const word of ["title", planName(plan), plan.id]) assert.ok(!`${item.title} ${item.body} ${item.identifier}`.includes(word), word);
    }
  }, { signIn: false });

  await test("shelf: the newest saved, the season's, then what people carry: at most twelve, each plan once, never a running one", async (w) => {
    const { planShelf } = w.use("@/utils/planShelf");
    const { PLAN_SHELF_MAX } = w.use("@/constants/app");
    const QUIET = DAY(2027, 7, 1);
    const shelf = (saved = [], running = [], today = QUIET) => planShelf({ saved, running: new Set(running), today });
    const ids = (cards) => cards.map((card) => card.plan.id);
    const FEELINGS = Array.from({ length: 10 }, (_, index) => `short-${String(index + 1).padStart(2, "0")}`);
    assert.deepEqual(ids(shelf()), FEELINGS, "nothing saved, no season");
    assert.ok(shelf().every((card) => card.saved === false));
    // Five saved: the newest four come first with their bookmark, each once; the fifth keeps its own place, saved too.
    const saved = ["short-22", "short-03", "short-11", "short-17", "short-05"];
    const cards = shelf(saved);
    assert.deepEqual(ids(cards).slice(0, 6), ["short-22", "short-03", "short-11", "short-17", "short-01", "short-02"], "four saved ones lead, never five");
    assert.equal(new Set(ids(cards)).size, cards.length, "no plan twice");
    assert.equal(cards.length, PLAN_SHELF_MAX);
    assert.deepEqual(ids(cards.filter((card) => card.saved)), saved, "a small bookmark on each saved one");
    // A season's comes after the saved ones and before what people carry; one saved is not shown again in its season.
    assert.deepEqual(ids(shelf(["short-22"], [], DAY(2026, 12, 28))).slice(0, 4), ["short-22", "short-30", "short-31", "short-01"]);
    assert.deepEqual(ids(shelf(["short-30"], [], DAY(2026, 12, 28))).slice(0, 3), ["short-30", "short-31", "short-01"]);
    // Running plans are not offered, saved or not; three running leave the shelf with what is left.
    const busy = shelf(["short-01", "short-22"], ["short-01", "short-30", "traditional-order"], DAY(2026, 12, 28));
    assert.deepEqual(ids(busy), ["short-22", "short-31", ...FEELINGS.slice(1)], "no running plan");
    // The most there can be, on the fullest day: never over the most.
    assert.equal(shelf(["short-22", "short-23", "short-24", "short-25", "short-26"], [], DAY(2026, 12, 28)).length, PLAN_SHELF_MAX);
    // A saved plan the catalog has no longer is not a card.
    assert.deepEqual(ids(shelf(["short-99", "short-22"])).slice(0, 2), ["short-22", "short-01"]);
  }, { signIn: false });

  await test("seasons: each is offered only while starting makes sense, from the date of Easter each year; never more than two at once", async (w) => {
    const { seasonsOn } = w.use("@/utils/planShelf");
    const { easterSunday } = w.use("@/utils/verseOfDay");
    const { addDays } = w.use("@/utils/zonedTime");
    const { parseIsoDate } = w.use("@/utils/planCalendar");
    const { SHORT_PLANS } = w.use("@/constants/readingPlans");
    const on = (...date) => seasonsOn(DAY(...date));
    assert.deepEqual(on(2026, 12, 28).sort(), ["christmas", "new_year"]);
    assert.deepEqual(on(2027, 2, 23), ["lent"], "13 days after Ash Wednesday, February 10");
    assert.deepEqual(on(2027, 2, 24), []);
    assert.deepEqual(on(2027, 3, 22), ["holy_week"]);
    assert.deepEqual(on(2027, 3, 28), ["easter"]);
    assert.deepEqual(on(2027, 7, 1), []);
    assert.deepEqual(on(2027, 12, 3), ["advent"]);
    // The edges of each window, both included.
    for (const [first, last, season] of [
      [DAY(2027, 11, 24), DAY(2027, 12, 10), "advent"],
      [DAY(2027, 12, 11), DAY(2027, 12, 30), "christmas"],
      [DAY(2027, 12, 26), DAY(2028, 1, 15), "new_year"],
      [DAY(2028, 2, 23), DAY(2028, 3, 14), "lent"],
      [DAY(2028, 4, 9), DAY(2028, 4, 15), "holy_week"],
      [DAY(2028, 4, 16), DAY(2028, 4, 23), "easter"],
    ]) {
      assert.ok(seasonsOn(first).includes(season) && seasonsOn(last).includes(season), `${season}: its first and last day`);
      assert.ok(!seasonsOn(addDays(first, -1)).includes(season) && !seasonsOn(addDays(last, 1)).includes(season), `${season}: not a day outside`);
    }
    // Every day of 2027 to 2030: two at most, and two only from December 26 to 30.
    for (let date = DAY(2027, 1, 1); date.year < 2031; date = addDays(date, 1)) {
      const seasons = seasonsOn(date);
      const both = date.month === 12 && date.day >= 26 && date.day <= 30;
      assert.equal(seasons.length > 1, both, JSON.stringify(date));
      assert.ok(seasons.length <= 2);
    }
    // Begun on their first day, Lent ends on Palm Sunday and Holy Week on Easter Sunday.
    const days = (season) => SHORT_PLANS.find((plan) => plan.season === season).totalDays;
    for (const year of [2027, 2028, 2029, 2030]) {
      const easter = parseIsoDate(easterSunday(year));
      assert.deepEqual(addDays(addDays(easter, -46), days("lent") - 1), addDays(easter, -7), "Ash Wednesday to Palm Sunday");
      assert.deepEqual(addDays(addDays(easter, -7), days("holy_week") - 1), easter, "Palm Sunday to Easter");
    }
  }, { signIn: false });

  await test("words: a short plan is its title, its sentence and its days inside the app; the finish and the hero say it in its own words, and every singular reads right", async (w) => {
    const copy = copyOf(w).reading;
    const { planName, planAbout, planLength } = w.use("@/utils/planName");
    const { planById } = w.use("@/constants/readingPlans");
    const worry = planById("short-01");
    assert.equal(planName(worry), "Worry and peace");
    assert.equal(planAbout(worry), "Seven days for a mind that will not settle.");
    assert.equal(planLength(worry), "7 days · about a minute a day");
    assert.equal(planLength(planById("short-24")), "5 days · about 3 minutes a day");
    assert.equal(planAbout(planById("short-05")), "Seven days for when you are hurt and angry. Forgiving someone never means staying where they hurt you.");
    assert.equal(copy.state.nextReady(2), "Day 2 is ready when you are.");
    assert.equal(copy.state.done, "You’ve read today’s passages.");
    assert.equal(copy.plan.allDays, "All the days");
    assert.equal(copy.finish.shortTitle(7), "All 7 days read.");
    assert.equal(copy.finish.shortAgain, "Read it again");
    assert.equal(copy.home.inviteTitle, "Begin with a few minutes a day");
    assert.equal(copy.home.inviteBody, "Read the whole Bible at your own pace, a little each day.", "no short plan is promised while none is offered");
    assert.equal(copy.home.findPlan, "Find a plan");
    assert.equal(copy.home.startPlan, undefined, "“Start a reading plan” is gone");
    const find = copy.find;
    assert.deepEqual([find.title, find.seeAll, find.start, find.save, find.saved, find.theDays, find.day(1)], ["Find a plan", "See all", "Start this plan", "Save for later", "Saved", "The days", "Day 1"]);
    assert.deepEqual(find.groups, { all: "All", saved: "Saved", feelings: "What you carry", life: "Your life", faith: "Faith", books: "Books of the Bible", seasons: "Seasons" });
    assert.deepEqual([find.wholeBible.title, find.wholeBible.body], ["The whole Bible", "Your pace, from 6 months to 4 years"]);
    assert.deepEqual([find.a11y.card("Worry and peace", "7 days", true), find.a11y.card("John", "Day 3 of 21", false), find.a11y.seeGroup("Faith")], ["Worry and peace, 7 days, saved", "John, Day 3 of 21", "See all, Faith"]);
  }, { signIn: false });

  await ntest("source: Find a plan and a plan's page before it starts: on the root stack and tracked by name alone, their chips silent, no haptic, no search field, no count of people, and one way to open any plan", async () => {
    const types = read("src/navigation/types.ts");
    has(types, "  ReadingPlanFind: { saved?: true; group?: PlanGroup } | undefined;", "Find");
    has(types, "  ReadingPlanPreview: { planId: string };", "a plan's page");
    const root = read("src/navigation/RootNavigator.tsx");
    for (const name of ["ReadingPlanFind", "ReadingPlanPreview"]) has(root, `name="${name}" component={${name}Screen}`, "on the root stack");
    const find = read("src/screens/reading/ReadingPlanFindScreen.tsx");
    const preview = read("src/screens/reading/ReadingPlanPreviewScreen.tsx");
    const shelf = read("src/components/reading/PlanShelf.tsx");
    const card = read("src/components/reading/PlanCard.tsx");
    const day = read("src/components/reading/PlanDayRow.tsx");
    for (const [name, text] of Object.entries({ find, preview, shelf, card, day })) {
      assert.ok(!/haptic/i.test(text), `${name}: no haptic`);
      assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(text), `${name}: no raw color`);
      assert.ok(!/TextInput|\bfetch\(|console\.|from "@\/api\//.test(text), `${name}: no field, no fetch, no log line`);
      assert.ok(!/popular|trending|rating|people (are )?reading/i.test(text), `${name}: nothing counts or ranks`);
    }
    has(find, "silent", "the chips are silent");
    // The covers lead (2026-12-23): the whole Bible first, then a shelf for each group; a chip or "See all" shows a group whole.
    assert.ok(find.indexOf('navigation.navigate("ReadingPlanStart")') > 0 && find.indexOf('navigation.navigate("ReadingPlanStart")') < find.indexOf("<PlanShelf"), "the whole Bible first");
    has(find, "{PLAN_GROUPS.map((group) => (", "a shelf for each group");
    has(find, "onSeeAll={() => choose(group)}", "its “See all” is its chip");
    has(find, "{cards(filter === \"saved\" ? saved : inGroup(filter), half)}", "two covers to a row");
    has(find, "scrollRef.current?.scrollTo({ y: 0, animated: false });", "what is chosen starts at its top");
    const hooks = read("src/hooks/useReadingPlans.ts");
    for (const text of [find, preview]) has(text, "planCardLine(", "a plan's card says one thing wherever it is");
    has(hooks, "copy.reading.numbers.dayOf(running.today.day, plan.totalDays)", "a running plan says its day");
    assert.ok(!shelf.includes("absolute"), "nothing over a cover: a saved plan's bookmark is in the line under it (2026-12-23; covers.cjs)");
    has(read("src/components/reading/ReadingHeroCard.tsx"), '.map((part) => part.replace(/\\.$/, ""))', "one full stop between what a screen reader hears");
    has(find, "useOpenPlan(", "Find opens a plan the one way");
    // Its page and its days begin it the one way (2026-12-26; preview.cjs presses both).
    for (const text of [preview, read("src/screens/reading/ReadingDayScreen.tsx")]) has(text, "useStartShortPlan(", "the one way a short plan starts");
    has(hooks, "startReadingJourney(plan.id, todayCalendar())", "it begins today");
    has(hooks, 'track("reading_plan_started", { ...planEventProps(plan), start: "today" })', "the event says it was a short one, and today");
    assert.ok(!preview.includes("ReadingGroup"), "never with a group");
    has(read("src/screens/reading/ReadingDayScreen.tsx"), "planName: planOnLockScreen(view.plan, day),", "a listen from the day itself says the day of the plan too");
    const events = read("src/services/analyticsPolicy.ts");
    has(events, 'return plan.kind === "short" ? { arrangement: "short", span: "days" }', "never which short plan");
    // Every group screen reads the fifteen alone.
    for (const file of ["GroupSharingScreen", "ReadingGroupCreateScreen", "ReadingGroupFindScreen", "ReadingGroupJoinScreen", "ReadingGroupScreen"]) {
      const text = read(`src/screens/reading/${file}.tsx`);
      has(text, "calendarPlanById(", file);
      assert.ok(!/[^r]planById\(/i.test(text.replaceAll("calendarPlanById(", "")), `${file}: never a short plan`);
    }
  });
}

// ================================================================== the pure pieces
async function pureChecks() {
  await test("progress: what a plan has read is its complete days of all its days, as a whole percent that is 1 from the first day read and 100 only when every day is; in words, nothing until a day is read, then the days read of the plan's, then Complete", async (w) => {
    const progress = w.use("@/utils/planProgress");
    const shares = (total, days) => days.map((read) => progress.percentRead(read, total));
    assert.deepEqual(shares(365, [0, 1, 3, 4, 182, 183, 361, 364, 365]), [0, 1, 1, 1, 49, 50, 98, 99, 100], "a year: rounded down, 1 from the first day, 99 until the last");
    assert.deepEqual(shares(730, [1, 7, 8, 729, 730]), [1, 1, 1, 99, 100], "two years: the first week is 1, not 0");
    assert.deepEqual(shares(5, [0, 1, 2, 3, 4, 5]), [0, 20, 40, 60, 80, 100], "a short plan");
    assert.deepEqual([progress.percentRead(9, 5), progress.percentRead(-1, 5), progress.percentRead(1, 0)], [100, 0, 0], "never past its ends");
    assert.equal(progress.daysRead, undefined, "the days that had come round are counted no more (2026-12-18 to 2026-12-30)");
    const names = w.use("@/utils/planName");
    const plan = { totalDays: 365 };
    assert.equal(names.planReadLine({ finished: false, daysRead: 0, plan }), null, "nothing read: no count of what is not");
    assert.equal(names.planReadLine({ finished: false, daysRead: 12, plan }), "12 of 365 days read");
    assert.equal(names.planReadLine({ finished: false, daysRead: 1, plan: { totalDays: 1 } }), "1 of 1 day read");
    assert.equal(names.planReadLine({ finished: true, daysRead: 0, plan }), "Complete");
    assert.equal(names.planReadSpoken({ finished: false, daysRead: 12, percent: 3, plan }), "12 of 365 days read, 3 percent", "what a card's one label says");
    assert.equal(names.planReadSpoken({ finished: false, daysRead: 0, percent: 0, plan }), null, "and nothing before a day is read");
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
    const shown = (verses) => passageBlocks(blocks, { book: "GEN", chapter: 1, verses });
    assert.deepEqual(shown([2, 3]), [{ type: "heading", text: "Before two" }, verse(2), { type: "paragraph" }, verse(3, true)]);
    assert.deepEqual(shown([4, 5]), [verse(4), verse(5)], "a break before the first verse is dropped");
    assert.deepEqual(shown([1, 1]), [{ type: "heading", text: "Before one" }, verse(1)]);
    assert.deepEqual(shown([6, 9]), [], "verses the chapter does not have are absent");
    assert.equal(shown(null).length, blocks.length);
    assert.notEqual(shown(null), blocks, "a copy");
  }, { signIn: false });

  await test("reminder plan: a week at the person's time, only days with a reading left: a group's days are its own, with no rest on February 29 or at the year's end, a day read skipped, a time within a minute left out, none for a finished plan or a time that is not one; identifiers hide the account and the plan", async (w) => {
    const { planReadingReminders, isReadingReminderId, readReadingTap } = w.use("@/utils/readingReminder");
    const { planById } = w.use("@/constants/readingPlans");
    const journey = { id: "j1", planId: "traditional-order", startsOn: "2028-01-01", createdAt: "2028-01-01T00:00:00.000Z", finishedAt: null, groupId: null, yearOne: null, dayOne: null };
    const base = { journey, plan: planById("traditional-order"), file: W.readPlanAnswer("traditional-order"), ticks: [], accountId: "user_a", time: "07:00", timeZone: "UTC", hash: sha };
    const nowMs = Date.UTC(2028, 1, 27, 6, 0);
    const items = await planReadingReminders({ ...base, nowMs });
    assert.deepEqual(items.map((i) => i.data.day), [58, 59, 60, 61, 62, 63, 64], "27 February to 4 March, the 29th too");
    // With a group that began on 19 February, joined on the 27th: the group's days, the 29th among them.
    const together = await planReadingReminders({ ...base, nowMs, journey: { ...journey, startsOn: "2028-02-27", groupId: "g1", yearOne: 2028, dayOne: "2028-02-19" } });
    assert.deepEqual(together.map((i) => i.data.day), [9, 10, 11, 12, 13, 14, 15], "with a group the days are counted from its start");
    assert.deepEqual(together.map((i) => i.identifier.slice(0, 19)), ["read-20280227-0700-", "read-20280228-0700-", "read-20280229-0700-", "read-20280301-0700-", "read-20280302-0700-", "read-20280303-0700-", "read-20280304-0700-"]);
    assert.ok(items.every((i) => /^read-\d{8}-0700-[0-9a-f]{8}$/.test(i.identifier)));
    assert.equal(items[0].fireAt.getTime(), Date.UTC(2028, 1, 27, 7, 0));
    assert.equal(items[0].title, "Today’s reading");
    assert.equal(items[0].body, "Genesis 8", "the day's title: a place in the Bible, never its words");
    assert.deepEqual(items[0].data, { kind: "reading_reminder", journeyId: "j1", day: 58 });
    assert.ok(!items.some((i) => /words|verse/i.test(i.body)));
    const read = await planReadingReminders({ ...base, nowMs, ticks: [{ journeyId: "j1", day: 58, position: 0, readAt: "x" }] });
    assert.deepEqual(read.map((i) => i.data.day), [59, 60, 61, 62, 63, 64], "a day read is not reminded");
    const late = await planReadingReminders({ ...base, nowMs: Date.UTC(2028, 1, 27, 6, 59, 30) });
    assert.deepEqual(late.map((i) => i.data.day), [59, 60, 61, 62, 63, 64], "a reminder due within a minute is left out");
    const six = await planReadingReminders({ ...base, journey: { ...journey, planId: "balanced-6-month", startsOn: "2026-07-01", groupId: "g1", yearOne: 2026, dayOne: "2026-07-01" }, plan: planById("balanced-6-month"), file: W.readPlanAnswer("balanced-6-month"), nowMs: Date.UTC(2026, 11, 27, 6) });
    assert.deepEqual(six.map((i) => i.data.day), [180, 181, 1, 2, 3, 4, 5], "nothing rests at the year's end: the plan comes round again the next day");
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
const J1 = { id: "j1", planId: "traditional-order", startsOn: "2026-01-01", createdAt: "2026-01-01T00:00:00.000Z", finishedAt: null, groupId: null, yearOne: null, dayOne: null };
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
    w.data.journeys.set("j2", { id: "j2", planId: "balanced-6-month", startsOn: "2026-07-01", createdAt: "2026-07-01T00:00:00.000Z", finishedAt: null, groupId: null, yearOne: null, dayOne: null });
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
  await ntest("tap: a tapped reading reminder waits for the signed-in screens and for the plans on this phone, then opens the day; a plan that is gone opens My plans; another kind of tap is not ours; after sign-out a tap waits for the next session", async () => {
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
    w.store.getState().setPlansChip("completed");
    w.notifications.tap("read-20261026-0700-abcdef01", { data: { kind: "reading_reminder", journeyId: "gone", day: 3 } });
    await N.advance(100);
    assert.deepEqual(w.navigation.navigations[1], { name: "MainTabs", params: { screen: "Plans" }, options: { pop: true } });
    assert.equal(w.store.getState().plansChip, "mine");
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

  await ntest("source: the tabs take no params, the chapter screen and the three reading screens are on the root stack, a reflection's passage opens its chapter, Today draws the reading card under the verse of the day, and the dock stays off the Bible and Plans tabs", async () => {
    const types = read("src/navigation/types.ts");
    has(types, "  Journal: undefined;\n  Bible: undefined;\n  Plans: undefined;\n  Scholar: undefined;\n  Prayers: undefined;\n", "the five tabs, in the bar's order");
    has(types, "  BibleChapter: { bookId?: string; chapter?: number; reference?: string };", "the chapter screen, always with what it opens");
    has(types, "  ReadingPlanStart: { planId?: string; span?: PlanSpan } | undefined;", "the wizard (a plan's id since prompt 49, a pace since 2026-12-28)");
    has(types, "  ReadingPlan: { journeyId: string };", "the plan screen");
    has(types, "  ReadingDay: { journeyId: string; day: number } | { planId: string; day: number; journeyId?: string };", "the day screen, of a plan not started too (2026-12-26)");
    const root = read("src/navigation/RootNavigator.tsx");
    for (const name of ["BibleChapter", "ReadingPlanStart", "ReadingPlan", "ReadingDay"]) has(root, `name="${name}"`, "on the root stack");
    has(read("src/screens/journal/ReflectionScreen.tsx"), 'navigation.navigate("BibleChapter", { reference })', "a passage opens its chapter");
    has(
      read("src/screens/journal/JournalFeedScreen.tsx"),
      "{/* The plan opened last (prompt 45), for a person who follows one; nothing otherwise. */}\n      <ReadingCard />\n      {listenEntry",
      "the reading card, before Listen again",
    );
    has(read("src/components/GracehushTabBar.tsx"), 'const TABS_WITHOUT_DOCK: readonly (keyof MainTabParamList)[] = ["Journal", "Bible", "Plans", "Scholar"];', "no dock on the Bible and Plans tabs");
    has(read("src/screens/reading/ReadingDayScreen.tsx"), 'navigation.navigate("NewEntry", { mode, origin: "today", title: shown.title, returnTo: "back" })', "a note about the reading, and since 2026-12-26 a spoken prayer, is a New Entry that comes back here (preview.cjs presses both)");
  });

  await ntest("source: the reminder service imports no expo-notifications and no analytics and logs only a step name in development; the new screens and components hold no raw color, call no fetch, and the pictures live in images.ts", async () => {
    const service = read("src/services/readingReminder.ts");
    assert.ok(!/from "expo-notifications"|require\("expo-notifications"\)/.test(service), "expo-notifications stays in services/notifications.ts");
    assert.ok(!/analytics|haptics/.test(service), "no event and no haptic");
    for (const line of service.split("\n").filter((l) => l.includes("console."))) assert.ok(line.includes("__DEV__"), line);
    assert.ok(!service.includes("cancelAllScheduledNotificationsAsync") && !service.includes("dismissAllNotificationsAsync"));
    const files = [
      "src/components/reading/ReadingPicture.tsx",
      "src/components/reading/PlanCover.tsx",
      "src/components/reading/ProgressBar.tsx",
      "src/components/reading/PlanProgress.tsx",
      "src/components/reading/ReminderRow.tsx",
      "src/components/reading/ReadingHeroCard.tsx",
      "src/components/reading/JourneyRow.tsx",
      "src/components/today/ReadingCard.tsx",
      "src/components/bible/ChapterBlocks.tsx",
      "src/components/bible/SelectionBar.tsx",
      "src/components/bible/VerseSheet.tsx",
      "src/components/reading/PaceRow.tsx",
      "src/hooks/useDayVerse.ts",
      "src/hooks/useKnownTranslation.ts",
      "src/screens/bible/BibleScreen.tsx",
      "src/screens/bible/BibleChapterScreen.tsx",
      "src/screens/bible/ChapterView.tsx",
      "src/screens/plans/PlansScreen.tsx",
      "src/screens/bible/BibleMarksScreen.tsx",
      "src/screens/reading/ReadingPlanStartScreen.tsx",
      "src/screens/reading/ReadingPlanScreen.tsx",
      "src/screens/reading/ReadingDayScreen.tsx",
      "src/hooks/useReadingPlans.ts",
      "src/hooks/useVerseSheet.ts",
      "src/hooks/useAskScholar.ts",
      "src/hooks/useChapterMarks.ts",
      "src/hooks/useMarkedWords.ts",
      "src/hooks/useVerseSelection.ts",
      "src/data/marksRepository.ts",
      "src/data/marksRemote.ts",
      "src/db/bibleMarks.ts",
      "src/utils/marks.ts",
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
    for (const table of ["reading_plans", "reading_journeys", "reading_progress", "reading_changes", "bible_marks"]) has(sql, `CREATE TABLE ${table} (`, "the phone's table");
  });

  await ntest("files: the reading plans' twelve pictures (and the finish's key, prompt 49) and the lock screen's square are in the app: each imported and set under its key in a whole map, a progressive JPEG with no metadata at its size (the hero the whole painting, a banner for each order, the three orders and five paces small squares, the hero's square for the lock screen)", async () => {
    const images = read("src/constants/images.ts");
    const map = images.match(/export const readingPictures: Record<ReadingPictureKey, number> = \{\n([\s\S]*?)\n\};/);
    assert.ok(map, "a whole Record: every key has its picture, and no gradient stands in");
    const keys = ["hero", "order-traditional", "order-chronological", "order-balanced", "pace-6-months", "pace-1-year", "pace-2-years", "pace-3-years", "pace-4-years", "banner-traditional", "banner-chronological", "banner-balanced"];
    assert.equal(map[1].split("\n").filter((line) => line.trim() !== "").length, keys.length + 1, "thirteen entries: the finish's too");
    const pictures = keys.map((key) => [key, `reading-${key}.jpg`, key === "hero" ? [1290, 726] : key.startsWith("banner-") ? [1290, 561] : [512, 512]]);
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

  await ntest("source: the plans' look (2026-12-18, on the Plans tab since 2026-12-28): no second title under the header, the hero a plum-deep card with the painting melting into it, the read pill and the listen disc; Today's card and the plan's today card listen too; a plan's screen opens on its order's banner and lists its readings; the rows say the days read; the books can be searched on the phone and continue at the open chapter", async () => {
    const home = read("src/screens/plans/PlansScreen.tsx");
    assert.ok(!home.includes("words.home.title") && !home.includes("words.home.subtitle"), "no second title under the header");
    has(home, "<ReadingHeroFrame>", "the invitation is the same plum-deep card");
    has(home, "<ReadingHeroLoading />", "and so is its loading state");
    has(home, "listenToDay(lead, day);", "the disc starts the day aloud");
    const frame = read("src/components/reading/ReadingHeroFrame.tsx");
    has(frame, "rounded-hero bg-plum-deep", "Scholar's hero card");
    has(frame, "const PICTURE_HEIGHT = 180;", "the painting 180 high");
    has(frame, '<ReadingPicture picture={picture} height={PICTURE_HEIGHT} shape="top" />', "across the card's top");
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
    has(row, "<PlanCover plan={view.plan} size={80} />", "the plan's cover, 80 (2026-12-23; 64 and no words until then)");
    has(row, "planReadLine(view)", "the days read");
    has(row, "<PlanProgress line={read} percent={view.percent} />", "with the share of the plan beside them, over the bar (2026-12-30)");
    assert.ok(!row.includes('" · "'), "the day stands on a line of its own");
    const plan = read("src/screens/reading/ReadingPlanScreen.tsx");
    has(plan, '<ReadingPicture picture={planBanner(view.plan)} height={160} shape="banner" />', "the plan's banner: a whole-Bible plan's order, a short plan's own (prompt 54)");
    has(plan, "{words.plan.readings}", "one list of readings");
    has(plan, 'variant="plan"', "today first");
    has(plan, "listenToDay(view, day);", "listening from the plan's today card");
    // The earlier readings are a part of their own since 2026-12-31: a plan's page and its group's Today draw the same list.
    has(plan, "<EarlierReadings view={view} today={today}", "the earlier readings under today's card");
    const earlier = read("src/components/reading/EarlierReadings.tsx");
    has(earlier, "words.numbers.partRead(", "a partly read day says how much");
    has(earlier, "thin />", "with a thin bar");
    has(earlier, "const EARLIER_SHOWN = 7;", "seven, then all");
    assert.ok(!earlier.includes("incomplete_circle") && !earlier.includes("partRead: {") && !plan.includes("incomplete_circle"), "no half-moon icon");
    has(read("src/screens/reading/ReadingGroupScreen.tsx"), "<EarlierReadings", "the group's Today lists them too");
    assert.equal(plan.split("<ReadingHeroCard").length - 1, 1, "the hero card once, not twice");
    const bar = read("src/components/reading/ProgressBar.tsx");
    has(bar, "accessibilityLabel={label}", "the bar says the days read");
    has(bar, "thin: { height: 4 }", "the rows' thin bar");
    const picker = read("src/screens/bible/BiblePicker.tsx");
    has(picker, "<TextInput", "a search field");
    has(picker, "findBooks(query)", "filtered on the phone");
    has(picker, 'keyboardShouldPersistTaps="handled"', "a book is chosen with one tap while the keyboard is up");
    has(picker, "words.continueAt(", "the continue row");
    assert.ok(!picker.includes("track(") && !picker.includes("analytics"), "no event about a search");
    has(read("src/screens/reading/ReadingDayScreen.tsx"), "planReadLine(view)", "the day's bar says the days read");
    has(read("src/constants/theme.ts"), "readingHeroFade: {", "the hero's fade");
    has(read("src/hooks/useReadingPlans.ts"), "readingsWithTicks(planDay.readings, view.ticks, day)", "listening starts from the first reading not read");
    const copy = N.world().use("@/constants/copy").copy;
    assert.equal(copy.reading.numbers.daysRead(2, 3), "2 of 3 days read");
    assert.equal(copy.reading.numbers.daysRead(1, 1), "1 of 1 day read");
    assert.deepEqual([copy.reading.numbers.percent(3), copy.reading.numbers.readSpoken("12 of 365 days read", 3)], ["3%", "12 of 365 days read, 3 percent"]);
    assert.equal(copy.reading.numbers.partRead(1, 2), "1 of 2 read");
    assert.equal(copy.reading.plan.readings, "Readings");
    assert.equal(copy.reading.plan.today, "Today");
    assert.equal(copy.bible.findBook, "Find a book");
    assert.equal(copy.bible.noBooks("xyz"), "No book matches “xyz”.");
    assert.equal(copy.bible.a11y.findBook, "Find a book by its name");
    const { home: tab, finish, ...reading } = copy.reading;
    const gone = [reading.listen.instead, reading.a11y.progress, reading.a11y.partRead, reading.plan.earlier, tab.subtitle, tab.browse, tab.showAll, tab.continueAt, finish.earlier, finish.earlierEmpty];
    assert.ok(gone.every((line) => line === undefined), "the copy of what was removed is gone");
  });

  await ntest("source: the copy says only what the app does, in a caring voice: the notices, the reminder's title, the honest pace lines, and never a word of pressure", async () => {
    const copy = N.world().use("@/constants/copy").copy;
    assert.equal(copy.reading.notice.duplicate, "You’re already following this plan.");
    assert.equal(copy.reading.notice.limit, "You can follow up to three plans through the whole Bible at a time. To start another, stop one first.");
    assert.equal(copy.groups.join.planLimit, "You can follow up to three plans through the whole Bible at a time. To join, stop one first.");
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
  await shortChecks();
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
