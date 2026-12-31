// The prompt 49 checks: a journey completed. They run the app's real TypeScript in Node, as app.cjs and listen.cjs do: the
// repository's finish and its answer, the events of the day's hook, the lead and Today's card, the store's closed finishes,
// the reminder, the numbers at a glance and the analytics policy. The data runs on the journal-data world (the real database,
// repository, engine and hooks against the fake Supabase); the reminder on the notifications world, on a virtual clock; the
// store, the numbers and the policy on the loader alone. The reading player's finish is checked in listen.cjs, beside its rig.
// The last checks read the shipped files. Every check ends by asserting that nothing refused was sent and that the development
// log holds no account, id, plan, date or place in the Bible.
//
//   node --no-warnings supabase/tests/reading-plans/finish.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/reading-plans/finish.cjs
//
// What it cannot show is the phone: the card's fade, the painting, a tap. Those are the walk-through's.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either);
//   FAILFAST=1 stops at the first failure; TIMINGS=1 prints how long each check took.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
// The journal-data world first: it hands zustand its small React when zustand first loads.
const W = require("../journal-data/world.cjs");
const N = require("../notifications/world.cjs");
const { makeEnv } = require("../profile-sync/loader.cjs");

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
const CHECK_LIMIT_MS = 30_000;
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
let pendingLimit;
const limitAfter = () =>
  new Promise((_, reject) => {
    pendingLimit = realSetTimeout(
      () => reject(new Error("the check never finished: a promise was never settled")),
      CHECK_LIMIT_MS,
    );
  });
function record(name, error) {
  failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 7).join("\n    ")}`);
  if (process.env.FAILFAST) stopped = true;
}
function timing(name, startedAt) {
  if (process.env.TIMINGS) {
    process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
  }
}

// A check on the journal-data world: the real database, repository, engine and hooks against the fake server, on the fake's
// clock (Sunday 25 October 2026 12:00 UTC unless `options.now` says otherwise).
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

// A check on the notifications world (the reminder), on the loader alone, or on the shipped files.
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
const DAY = (year, month, day) => ({ year, month, day });
const repo = (w) => w.use("@/data/readingRepository");
const readingDb = (w) => w.use("@/db/readingDb");
const readingStore = (w) => w.use("@/store/readingStore").useReadingStore;
const hooksOf = (w) => w.use("@/hooks/useReadingPlans");
const hydrated = (w) => readingStore(w).persist.rehydrate();
const finishEvents = (w) => w.analyticsCalls.filter(([name]) => name === "reading_plan_finished");
const tick = () => new Promise((resolve) => setImmediate(resolve));
// The six-month plan the walk-through uses: one reading a day in the fake's files (a Balanced plan has two).
const SIX = "traditional-order-6-month";

// A journey's createdAt moves with the clock, so two started in one check have an order.
function later(ms = 1000) {
  W.clock.now += ms;
}
// Lets the app settle until a condition holds (a few hundred rounds of the event loop at most).
async function until(check, what, rounds = 400) {
  for (let i = 0; i < rounds; i += 1) {
    if (await check()) return;
    await W.settle(2);
  }
  throw new Error(`never happened: ${what}`);
}
// The engine has sent every reading change.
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
// Every reading of the days from `first` to `last` ticked on the phone's database, as the walk-through's test data is laid
// down quickly: nothing is queued and no event is sent.
async function tickDays(w, journeyId, first, last, positions = [0]) {
  for (let day = first; day <= last; day += 1) {
    for (const position of positions) {
      await readingDb(w).putTick({ journeyId, day, position, readAt: "2026-06-29T12:00:00.000Z" });
    }
  }
}

// ================================================================== the finish's answer (Verification 1)
async function dataChecks() {
  await test("finish: the tick that completes a plan's last day answers true, once; an earlier day, a second tick on the finished plan, a reading taken back and read again, and Mark as complete on it answer false, and the finish stands", async (w) => {
    const r = repo(w);
    await r.loadPlanFile(SIX);
    const { data: j } = await r.startReadingJourney(SIX, DAY(2026, 1, 1));
    await tickDays(w, j.id, 1, 179);
    assert.equal(await r.setReadingRead(j.id, 180, 0, true), false, "an earlier day completes the day, not the plan");
    assert.equal((await r.readJourney(j.id)).finishedAt, null);
    assert.equal(await r.setReadingRead(j.id, 181, 0, true), true, "the last day finishes the plan");
    const finishedAt = (await r.readJourney(j.id)).finishedAt;
    assert.equal(finishedAt, new Date(W.clock.now).toISOString());
    assert.equal(await r.setReadingRead(j.id, 181, 0, true), false, "a second tick on the finished plan");
    assert.equal(await r.setReadingRead(j.id, 5, 0, false), false, "a reading taken back");
    assert.equal(await r.setReadingRead(j.id, 5, 0, true), false, "and read again");
    assert.equal(await r.completeReadingDay(j.id, 181, [0]), false, "Mark as complete on a finished plan");
    assert.equal((await r.readJourney(j.id)).finishedAt, finishedAt, "finished stays finished");
    const pending = await w.use("@/db/readingChanges").listReadingChanges();
    assert.equal(pending.filter((change) => change.kind === "finish").length, 1, "one finish queued");
  });

  await test("finish: Mark as complete that completes the last day answers true; a plan whose file is not kept is never finished and answers false; with the database closed both answer false", async (w) => {
    const r = repo(w);
    await r.loadPlanFile("balanced-6-month");
    const { data: b } = await r.startReadingJourney("balanced-6-month", DAY(2026, 1, 1));
    await tickDays(w, b.id, 1, 180, [0, 1]);
    assert.equal(await r.completeReadingDay(b.id, 181, [0, 1]), true, "Mark as complete on the last day");
    assert.notEqual((await r.readJourney(b.id)).finishedAt, null);
    later();
    const { data: c } = await r.startReadingJourney("chronological-6-month", DAY(2026, 1, 1));
    assert.equal(await readingDb(w).getKeptPlan("chronological-6-month"), null, "its file was never loaded");
    await tickDays(w, c.id, 1, 180);
    assert.equal(await r.completeReadingDay(c.id, 181, [0]), false, "no kept file: the plan cannot be judged");
    assert.equal(await r.setReadingRead(c.id, 181, 0, true), false);
    assert.equal((await r.readJourney(c.id)).finishedAt, null);
    await w.use("@/db/database").closeUserDatabase();
    assert.equal(await r.setReadingRead(c.id, 1, 0, true), false, "the database closed (sign-out)");
    assert.equal(await r.completeReadingDay(c.id, 1, [0]), false);
  });

  await test("remove: Remove this journey takes a finished journey and its ticks off the phone, then the server, as a stop does, and Earlier journeys no longer lists it", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    await r.loadPlanFile(SIX);
    const { data: j } = await r.startReadingJourney(SIX, DAY(2026, 1, 1));
    await tickDays(w, j.id, 1, 180);
    assert.equal(await r.setReadingRead(j.id, 181, 0, true), true);
    await w.startEngine();
    await drained(w);
    assert.notEqual(w.server.state.readingJourneys.find((row) => row.id === j.id).finished_at, null, "the finish reached the server");
    const h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => hooks.finishedViews(h.result.current.journeys).length === 1, "listed among the earlier journeys");
    await r.stopReadingJourney(j.id);
    await until(() => h.result.current.journeys.length === 0, "gone from the phone");
    assert.deepEqual(await r.readTicks(j.id), []);
    await drained(w);
    assert.equal(w.server.state.readingJourneys.some((row) => row.id === j.id), false, "and from the server");
    assert.equal(w.server.state.readingProgress.some((row) => row.journey_id === j.id), false);
    h.unmount();
  });
}

// ================================================================== a group journey's next journey (prompt 47, Decision 21)
const GROUP = "a1b2c3d4-0000-4000-8000-000000000047";
// The phone's connection and the fake's together.
function setOnline(w, online) {
  w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
  w.server.state.offline = !online;
}
// A journey read with a group, on the server and on the phone as reading-group answers it: the group began on January 1, 2026,
// on the six-month plan, and the person (user_a) is a member.
async function groupJourney(w, id = "f0e1d2c3-0000-4000-8000-000000000047") {
  w.server.state.readingGroups.push({ id: GROUP, plan_id: SIX, starts_on: "2026-01-01", members: ["user_a"] });
  const createdAt = "2026-01-01T09:00:00.000Z";
  w.server.state.readingJourneys.push({
    id,
    user_id: "user_a",
    plan_id: SIX,
    starts_on: "2026-01-01",
    created_at: createdAt,
    finished_at: null,
    group_id: GROUP,
    year_one: 2026,
    day_one: "2026-01-01",
  });
  const journey = { id, planId: SIX, startsOn: "2026-01-01", createdAt, finishedAt: null, groupId: GROUP, yearOne: 2026, dayOne: "2026-01-01" };
  await repo(w).keepServerJourney(journey);
  return journey;
}
const journeyWrites = (w) =>
  w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_journeys" && request.method !== "GET");

async function groupChecks() {
  await test("group: finishing a journey read with a group starts the next one at once, offline: from today, with the group and its day one, with today's readings ticked; its start is queued once, and goes after the finish", async (w) => {
    const r = repo(w);
    await r.loadPlanFile(SIX);
    const j = await groupJourney(w);
    await tickDays(w, j.id, 1, 180);
    setOnline(w, false);
    assert.equal(await r.setReadingRead(j.id, 181, 0, true), true, "the last day finishes the plan");
    assert.equal(await r.setReadingRead(j.id, 181, 0, true), false, "a second tick finishes nothing");
    assert.equal(await r.completeReadingDay(j.id, 181, [0]), false, "nor does Mark as complete");
    const open = (await r.readJourneys()).filter((item) => item.planId === SIX && item.finishedAt === null);
    assert.equal(open.length, 1, "one next journey");
    const next = open[0];
    assert.notEqual(next.id, j.id);
    assert.deepEqual(
      { planId: next.planId, startsOn: next.startsOn, finishedAt: next.finishedAt, groupId: next.groupId, yearOne: next.yearOne, dayOne: next.dayOne },
      { planId: SIX, startsOn: "2026-10-25", finishedAt: null, groupId: GROUP, yearOne: 2026, dayOne: "2026-01-01" },
      "from today, with the group and its day one: the group's start",
    );
    // October 25 is the group's day 117, the second time round its six-month plan; it was read on the finished journey, so it is
    // read here.
    assert.deepEqual((await r.readTicks(next.id)).map((item) => [item.day, item.position]), [[117, 0]]);
    const changes = await w.use("@/db/readingChanges").listReadingChanges();
    const starts = changes.filter((change) => change.kind === "start");
    assert.equal(starts.length, 1, "its start queued once");
    assert.equal(starts[0].journeyId, next.id);
    assert.deepEqual([starts[0].value.groupId, starts[0].value.yearOne], [GROUP, 2026]);
    assert.equal("dayOne" in starts[0].value, false, "the app sends no day one: the server takes it from the group");
    assert.equal(changes.filter((change) => change.kind === "finish" && change.journeyId === j.id).length, 1);
    assert.equal(journeyWrites(w).length, 0, "nothing sent offline");
    setOnline(w, true);
    await w.startEngine();
    await drained(w);
    const rows = w.server.state.readingJourneys;
    assert.notEqual(rows.find((row) => row.id === j.id).finished_at, null, "the finish reached the server");
    const sent = rows.find((row) => row.id === next.id);
    assert.deepEqual(
      { starts_on: sent.starts_on, group_id: sent.group_id, year_one: sent.year_one, day_one: sent.day_one },
      { starts_on: "2026-10-25", group_id: GROUP, year_one: 2026, day_one: "2026-01-01" },
    );
    assert.deepEqual(Object.keys(journeyWrites(w).find((request) => request.method === "POST").body).sort(), ["group_id", "id", "plan_id", "starts_on", "year_one"]);
    assert.ok(w.server.state.readingProgress.some((row) => row.journey_id === next.id && row.day === 117), "today's tick too");
    const writes = journeyWrites(w);
    const finishAt = writes.findIndex((request) => request.method === "PATCH");
    const startAt = writes.findIndex((request) => request.method === "POST" && request.body?.id === next.id);
    assert.ok(finishAt !== -1 && startAt > finishAt, "the start after the finish");
  });

  await test("group: the next journey's start waits behind the finish: while the server fails the finish, the start is never sent; once the finish goes, the start follows", async (w) => {
    const r = repo(w);
    await r.loadPlanFile(SIX);
    const j = await groupJourney(w);
    await tickDays(w, j.id, 1, 180);
    let failing = true;
    w.server.state.forceResponse = ({ method, path }) =>
      failing && method === "PATCH" && path === "/rest/v1/reading_journeys"
        ? W.json(503, { code: "XX000", message: "busy", details: null, hint: null })
        : null;
    await w.startEngine();
    assert.equal(await r.setReadingRead(j.id, 181, 0, true), true);
    const next = (await r.readJourneys()).find((item) => item.finishedAt === null);
    await until(() => journeyWrites(w).some((request) => request.method === "PATCH"), "the finish tried");
    await W.advance(5_000);
    await W.settle(20);
    assert.equal(journeyWrites(w).some((request) => request.method === "POST"), false, "no start while the finish waits");
    assert.notEqual(await r.readJourney(next.id), null, "the next journey stays on the phone");
    failing = false;
    await W.advance(30 * 60_000);
    await drained(w);
    assert.notEqual(w.server.state.readingJourneys.find((row) => row.id === j.id).finished_at, null);
    assert.equal(w.server.state.readingJourneys.find((row) => row.id === next.id)?.group_id, GROUP, "the start went after it");
  });

  await test("group: a journey read alone that finishes starts no next journey", async (w) => {
    const r = repo(w);
    await r.loadPlanFile(SIX);
    const { data: j } = await r.startReadingJourney(SIX, DAY(2026, 1, 1));
    await tickDays(w, j.id, 1, 180);
    assert.equal(await r.setReadingRead(j.id, 181, 0, true), true);
    const journeys = await r.readJourneys();
    assert.deepEqual(journeys.map((item) => item.id), [j.id], "the finished journey alone");
    assert.deepEqual([journeys[0].groupId, journeys[0].yearOne, journeys[0].dayOne], [null, null, null]);
    const starts = (await w.use("@/db/readingChanges").listReadingChanges()).filter((change) => change.kind === "start");
    assert.deepEqual(starts.map((change) => change.journeyId), [j.id], "only its own start");
  });
}

// ================================================================== the event (Verification 2)
async function eventChecks() {
  await test("event: a tick in useReadingDay that completes the plan's last day sends reading_day_completed, then reading_plan_finished with the plan's order and pace, once; a tick that completes an earlier day sends the day's event alone; no haptic beyond the ticks'", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney(SIX, DAY(2026, 1, 1));
    await tickDays(w, j.id, 1, 179);
    const earlier = w.renderHook(() => hooks.useReadingDay(j.id, 180));
    await until(() => earlier.result.current.status === "ready", "day 180");
    earlier.result.current.setRead(0, true);
    await until(async () => (await r.readTicks(j.id)).length === 180, "day 180 on the phone");
    await W.settle(6);
    assert.deepEqual(w.analyticsCalls, [["reading_day_completed", {}]], "an earlier day: the day's event alone");
    earlier.unmount();
    const last = w.renderHook(() => hooks.useReadingDay(j.id, 181));
    await until(() => last.result.current.status === "ready", "the last day");
    last.result.current.setRead(0, true);
    await until(() => w.analyticsCalls.length === 3, "the day, then the plan");
    assert.deepEqual(w.analyticsCalls.slice(1), [
      ["reading_day_completed", {}],
      ["reading_plan_finished", { arrangement: "traditional", span: "6_months" }],
    ]);
    await until(() => last.result.current.view?.finished === true, "the day shows its plan finished");
    last.result.current.setRead(0, false);
    last.result.current.completeDay();
    await W.settle(10);
    assert.equal(w.analyticsCalls.length, 3, "once: a finished plan takes no tick and sends nothing more");
    assert.deepEqual(w.hapticsCalls, ["selection", "selection"], "the tick's own haptic and nothing more");
    last.unmount();
  });

  await test("event: Mark as complete on the last day of a Balanced six-month plan sends the day's event, then the finish with balanced and 6_months", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney("balanced-6-month", DAY(2026, 1, 1));
    await tickDays(w, j.id, 1, 180, [0, 1]);
    const h = w.renderHook(() => hooks.useReadingDay(j.id, 181));
    await until(() => h.result.current.status === "ready", "the last day");
    h.result.current.completeDay();
    await until(() => w.analyticsCalls.length === 2, "the day, then the plan");
    assert.deepEqual(w.analyticsCalls, [
      ["reading_day_completed", {}],
      ["reading_plan_finished", { arrangement: "balanced", span: "6_months" }],
    ]);
    await W.settle(10);
    assert.equal(finishEvents(w).length, 1, "once");
    assert.notEqual((await r.readJourney(j.id)).finishedAt, null);
    h.unmount();
  });

  await test("event: a finish the refresh brings from another phone of the account sends nothing; the plan stays the lead and Today shows its finish", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: j } = await r.startReadingJourney(SIX, DAY(2026, 1, 1));
    await w.startEngine();
    await drained(w);
    const h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.lead?.journey.id === j.id && h.result.current.lead.fileStatus === "ready", "the plan leads");
    assert.deepEqual([h.result.current.todayPlan.view.journey.id, h.result.current.todayPlan.finish], [j.id, false]);
    // The other phone finished it: the server's row has its finish.
    w.server.state.readingJourneys.find((row) => row.id === j.id).finished_at = W.stamp(W.clock.now - 60_000);
    await r.refreshReading(true);
    await until(() => h.result.current.lead?.finished === true, "the refresh brought the finish");
    assert.deepEqual([h.result.current.todayPlan.view.journey.id, h.result.current.todayPlan.finish], [j.id, true]);
    await W.settle(10);
    assert.deepEqual(finishEvents(w), [], "a refresh never sends the finish");
    assert.equal(readingStore(w).getState().leadJourneyId, j.id, "it stays the lead");
    h.unmount();
  });
}

// ================================================================== the lead and Today (Verification 4 and 5)
async function leadChecks() {
  await test("lead: with none named the lead is the newest running plan, never a finished one, and none while nothing runs; a named plan stays the lead finished or not; once it is removed, the newest running plan leads, or none", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: a } = await r.startReadingJourney(SIX, DAY(2026, 1, 1));
    await readingDb(w).setJourneyFinished(a.id, new Date(W.clock.now).toISOString());
    let h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.loading === false && h.result.current.journeys.length === 1, "the finished plan");
    await W.settle(6);
    assert.equal(h.result.current.lead, null, "a finished plan never leads by default: the invitation");
    assert.equal(h.result.current.todayPlan, null, "and Today has no reading card");
    assert.equal(readingStore(w).getState().leadJourneyId, null, "nothing named");
    // Both plans start while nothing watches: a screen that saw the first alone would name it (the lead it shows is kept).
    h.unmount();
    later();
    const { data: b } = await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    later();
    const { data: c } = await r.startReadingJourney("chronological-1-year", DAY(2026, 1, 1));
    h = w.renderHook(() => hooks.useReadingPlans());
    await until(() => h.result.current.lead?.journey.id === c.id, "the newest running plan leads");
    await until(() => readingStore(w).getState().leadJourneyId === c.id, "and is named");
    h.result.current.setLead(a.id);
    await until(() => h.result.current.lead?.journey.id === a.id, "the named plan leads, finished");
    await W.settle(6);
    assert.equal(h.result.current.lead.journey.id, a.id, "it stays");
    await r.stopReadingJourney(a.id);
    await until(() => h.result.current.lead?.journey.id === c.id, "removed: the newest running plan");
    await r.stopReadingJourney(c.id);
    await until(() => h.result.current.lead?.journey.id === b.id, "then the next newest");
    await r.stopReadingJourney(b.id);
    await until(() => h.result.current.journeys.length === 0, "nothing left");
    assert.equal(h.result.current.lead, null);
    h.unmount();
    // The rule itself, pure: the named plan while it runs, else the newest running one, else none.
    const { runningLead } = w.use("@/utils/planProgress");
    const journey = (id, createdAt, finishedAt = null) => ({ id, planId: SIX, startsOn: "2026-01-01", createdAt, finishedAt });
    const list = [
      journey("old", "2026-01-01T00:00:00.000Z"),
      journey("done", "2026-03-01T00:00:00.000Z", "2026-06-30T00:00:00.000Z"),
      journey("new", "2026-02-01T00:00:00.000Z"),
    ];
    assert.equal(runningLead(list, "old").id, "old", "a running plan named");
    assert.equal(runningLead(list, "done").id, "new", "a finished plan named gives way to the newest running one");
    assert.equal(runningLead(list, null).id, "new");
    assert.equal(runningLead(list, "gone").id, "new");
    assert.equal(runningLead([list[1]], null), null, "nothing running: none");
    assert.equal(runningLead([], "old"), null);
  });

  await test("today: todayPlan is the lead while it runs, its finish while the finished lead's card is open, then the newest running plan, then nothing; a closed finish never comes back", async (w) => {
    const r = repo(w);
    const hooks = hooksOf(w);
    await hydrated(w);
    const { data: other } = await r.startReadingJourney("balanced-1-year", DAY(2026, 1, 1));
    later();
    await r.loadPlanFile(SIX);
    const { data: j } = await r.startReadingJourney(SIX, DAY(2026, 1, 1));
    readingStore(w).getState().setLead(j.id);
    const h = w.renderHook(() => hooks.useReadingPlans());
    const shown = (hook) => [hook.result.current.todayPlan.view.journey.id, hook.result.current.todayPlan.finish];
    await until(() => h.result.current.journeys.length === 2, "two plans");
    assert.deepEqual(shown(h), [j.id, false], "the running lead");
    await tickDays(w, j.id, 1, 180);
    assert.equal(await r.setReadingRead(j.id, 181, 0, true), true);
    await until(() => h.result.current.lead?.finished === true, "finished");
    assert.deepEqual(shown(h), [j.id, true], "the finish, while its card is open");
    readingStore(w).getState().closeFinish(j.id);
    await until(() => h.result.current.todayPlan?.finish === false, "closed");
    assert.deepEqual(shown(h), [other.id, false], "then the newest running plan");
    assert.equal(h.result.current.lead.journey.id, j.id, "the Bible home keeps the finish while it leads");
    h.unmount();
    const again = w.renderHook(() => hooks.useReadingPlans());
    await until(() => again.result.current.journeys.length === 2, "opened again");
    await W.settle(6);
    assert.deepEqual(shown(again), [other.id, false], "a closed finish never comes back");
    await r.stopReadingJourney(other.id);
    await until(() => again.result.current.journeys.length === 1, "the running plan stopped");
    assert.equal(again.result.current.todayPlan, null, "nothing running and the finish closed: no reading card");
    again.unmount();
  });

  await test("next: startablePlan names a catalog plan none of whose journeys runs (a finished one does not count) and nothing for a running or unknown plan; the card offers the same plan again only while it is free and, for one through the whole Bible, while fewer than three of those run; Earlier journeys lists the finished ones, the latest finish first", async (w) => {
    const { startablePlan } = w.use("@/utils/planProgress");
    const runningOne = { planId: SIX, finishedAt: null };
    const finishedOne = { planId: SIX, finishedAt: "2026-06-30T00:00:00.000Z" };
    assert.equal(startablePlan(SIX, []).id, SIX);
    assert.equal(startablePlan(SIX, [finishedOne]).id, SIX, "a finished journey of it does not count");
    assert.equal(startablePlan(SIX, [finishedOne, runningOne]), null, "a running journey of it does");
    assert.equal(startablePlan("not-a-plan", []), null, "an unknown plan");
    assert.equal(startablePlan(undefined, []), null, "no plan named");
    const { nextJourneys, finishedViews } = hooksOf(w);
    const view = (id, planId, finishedAt = null) => ({
      journey: { id, planId, startsOn: "2026-01-01", createdAt: "2026-01-01T00:00:00.000Z", finishedAt },
      plan: { id: planId, kind: planId.startsWith("short-") ? "short" : "calendar" },
      finished: finishedAt !== null,
    });
    const done = view("f", SIX, "2026-06-30T10:00:00.000Z");
    assert.deepEqual(nextJourneys(done, { journeys: [done], canStartWhole: true }), { again: true });
    assert.deepEqual(nextJourneys(done, { journeys: [done, view("n", SIX)], canStartWhole: true }), { again: false }, "the plan runs again already");
    assert.deepEqual(nextJourneys(done, { journeys: [done], canStartWhole: false }), { again: false }, "three plans through the whole Bible run");
    const short = view("s", "short-02", "2026-06-30T10:00:00.000Z");
    assert.deepEqual(nextJourneys(short, { journeys: [short], canStartWhole: false }), { again: true }, "a short plan never counts (2026-12-26)");
    assert.deepEqual(nextJourneys(short, { journeys: [short, view("t", "short-02")], canStartWhole: true }), { again: false });
    const older = view("o", "balanced-6-month", "2026-06-29T10:00:00.000Z");
    const newer = view("n2", "chronological-6-month", "2026-07-01T10:00:00.000Z");
    assert.deepEqual(finishedViews([older, view("r", "balanced-1-year"), newer, done]).map((item) => item.journey.id), ["n2", "f", "o"]);
  }, { signIn: false });
}

// ================================================================== the store, the numbers and the policy (the loader)
async function loaderChecks() {
  await ntest("store: closedFinishes keeps each closed finish once and the latest 50, is saved with the rest, reads a damaged save as strings only or as empty, and forget() clears it at sign-out", async () => {
    const envOf = (saved) =>
      makeEnv({ stored: saved === undefined ? {} : { "gracehush.reading": JSON.stringify({ state: saved, version: 1 }) } });
    const loaded = async (env) => {
      const store = env.use("@/store/readingStore").useReadingStore;
      await store.persist.rehydrate();
      return store;
    };
    const env = envOf();
    const store = await loaded(env);
    assert.deepEqual(store.getState().closedFinishes, []);
    for (let i = 0; i < 55; i += 1) store.getState().closeFinish(`j${i}`);
    const kept = store.getState().closedFinishes;
    assert.equal(kept.length, 50, "the latest 50");
    assert.deepEqual([kept[0], kept.at(-1)], ["j5", "j54"]);
    store.getState().closeFinish("j54");
    assert.equal(store.getState().closedFinishes, kept, "closed twice is closed once");
    await tick();
    const saved = JSON.parse(env.storage.get("gracehush.reading"));
    assert.equal(saved.state.closedFinishes.length, 50, "saved with the rest");
    store.getState().setLead("j54");
    // Which of the Plans tab's chips shows (2026-12-28) is this session's alone.
    assert.equal(store.getState().plansChip, "mine");
    store.getState().setPlansChip("find");
    await tick();
    assert.equal(env.storage.get("gracehush.reading").includes("plansChip"), false, "never saved: the tab opens on My plans");
    store.getState().forget();
    const { closedFinishes, leadJourneyId, plansChip } = store.getState();
    assert.deepEqual([closedFinishes, leadJourneyId, plansChip], [[], null, "mine"], "sign-out clears it");
    const mixed = await loaded(envOf({ leadJourneyId: "a", reminderOn: true, reminderTime: "07:00", closedFinishes: ["x", 3, null, "y", { id: "z" }] }));
    assert.deepEqual(mixed.getState().closedFinishes, ["x", "y"], "strings only");
    assert.equal(mixed.getState().leadJourneyId, "a", "the rest as before");
    const many = await loaded(envOf({ closedFinishes: Array.from({ length: 60 }, (_, i) => `k${i}`) }));
    assert.deepEqual([many.getState().closedFinishes.length, many.getState().closedFinishes[0]], [50, "k10"], "at most 50, the latest");
    assert.deepEqual((await loaded(envOf({ closedFinishes: "j1" }))).getState().closedFinishes, [], "not a list: empty");
    assert.deepEqual((await loaded(envOf({ leadJourneyId: "a" }))).getState().closedFinishes, [], "a save from before: empty");
  });

  await ntest("glance: journeyGlance gives the plan's days and the Bible's books and chapters, every number read from the data: 181, 66 and 1,189 for six months, 365 for a year, 1,460 for four", async () => {
    const env = makeEnv();
    const { journeyGlance } = env.use("@/utils/planProgress");
    const { planById } = env.use("@/constants/readingPlans");
    assert.deepEqual(journeyGlance(planById(SIX)), { days: 181, books: 66, chapters: 1189 });
    assert.equal(journeyGlance(planById("balanced-1-year")).days, 365);
    assert.equal(journeyGlance(planById("chronological-4-year")).days, 1460);
    assert.equal(journeyGlance(planById("chronological-4-year")).days.toLocaleString("en-US"), "1,460", "the card's thousands comma");
    assert.equal(journeyGlance(planById(SIX)).chapters.toLocaleString("en-US"), "1,189");
    // A shorter book list and a shorter plan: the numbers follow them, so none of them is typed.
    const small = makeEnv({
      fakes: {
        "@/constants/bibleBooks": {
          __esModule: true,
          BIBLE_BOOKS: [
            { id: "GEN", name: "Genesis", chapters: 50, testament: "old" },
            { id: "JUD", name: "Jude", chapters: 1, testament: "new" },
          ],
        },
      },
    });
    assert.deepEqual(small.use("@/utils/planProgress").journeyGlance({ totalDays: 7 }), { days: 7, books: 2, chapters: 51 });
  });

  await ntest("policy: reading_plan_finished carries its order and pace and nothing else: an unknown value drops it, a third property is stripped, and the policy holds 43 events (prompt 47 added the groups' three, prompt 48 encouragement, prompt 50 a request to join, prompt 43b the translation chosen, prompt 55 two people who became friends, prompt 56 the prayer requests' three, prompt 57 a share and a heart, prompt 58 a guided prayer begun and heard to its end, prompt 59 a milestone of the year)", async () => {
    const policy = makeEnv().use("@/services/analyticsPolicy");
    const message = (properties) => ({ uuid: "u-1", event: "reading_plan_finished", properties, timestamp: new Date(0) });
    const out = policy.sanitizeEvent(message({ arrangement: "chronological", span: "4_years" }));
    assert.ok(out !== null, "the finish is an event of the policy");
    assert.deepEqual([out.properties.arrangement, out.properties.span], ["chronological", "4_years"]);
    const extra = policy.sanitizeEvent(message({ arrangement: "balanced", span: "6_months", day: 181, planId: SIX, finishedAt: "2026-06-30" }));
    assert.ok(extra !== null);
    for (const key of ["day", "planId", "finishedAt"]) assert.equal(key in extra.properties, false, `${key} is stripped`);
    assert.equal(policy.sanitizeEvent(message({ arrangement: "classic", span: "6_months" })), null, "an unknown order");
    assert.equal(policy.sanitizeEvent(message({ arrangement: "balanced", span: "5_years" })), null, "an unknown pace");
    assert.equal(policy.sanitizeEvent(message({ arrangement: "balanced" })), null, "both are needed");
    const names = [...read("src/services/analyticsPolicy.ts").matchAll(/name: "([a-z_]+)"/g)].map((match) => match[1]);
    assert.equal(names.length, 43, names.join(","));
    assert.ok(names.includes("reading_plan_finished"));
  });
}

// ================================================================== the reminder (Verification 6)
const J1 = { id: "j1", planId: "traditional-order", startsOn: "2026-01-01", createdAt: "2026-01-01T00:00:00.000Z", finishedAt: null, groupId: null, yearOne: null, dayOne: null };
const J2 = { id: "j2", planId: "balanced-6-month", startsOn: "2026-07-01", createdAt: "2026-07-01T00:00:00.000Z", finishedAt: null, groupId: null, yearOne: null, dayOne: null };
const J3 = { id: "j3", planId: "chronological-1-year", startsOn: "2026-01-01", createdAt: "2026-08-01T00:00:00.000Z", finishedAt: null, groupId: null, yearOne: null, dayOne: null };
const keptFile = (planId, now) => ({ file: W.readPlanAnswer(planId), fetchedAt: now });
const MORNING = Date.UTC(2026, 9, 25, 6, 0); // Sunday 25 October 2026, 06:00 UTC: today's 07:00 is ahead
const GRANTED = { granted: true, status: "granted", canAskAgain: true, ios: { status: 2 } };

// A notifications world with the reading repository and the kept plan files standing in, as app.cjs has it.
async function reminderWorld() {
  const data = { journeys: new Map(), ticks: [], kept: new Map(), listeners: new Set() };
  const w = N.world({
    platform: "ios",
    expoGo: false,
    zone: "UTC",
    extraFakes: {
      "@/data/readingRepository": {
        __esModule: true,
        readJourney: async (id) => data.journeys.get(id) ?? null,
        readJourneys: async () => [...data.journeys.values()],
        readTicks: async (id) => data.ticks.filter((item) => item.journeyId === id),
        subscribeReading: (listener) => {
          data.listeners.add(listener);
          return () => data.listeners.delete(listener);
        },
        refreshReading: async () => undefined,
      },
      "@/db/readingDb": { __esModule: true, getKeptPlan: async (planId) => data.kept.get(planId) ?? null },
    },
  });
  N.clock.now = MORNING;
  w.notifications.state.permission = { ...GRANTED };
  data.journeys.set("j1", { ...J1 });
  data.kept.set("traditional-order", keptFile("traditional-order", MORNING));
  const store = w.use("@/store/readingStore").useReadingStore;
  await store.persist.rehydrate();
  return Object.assign(w, {
    data,
    store,
    changed: () => [...data.listeners].forEach((listener) => listener()),
    readIds: () => [...w.notifications.scheduled.keys()].filter((id) => id.startsWith("read-")),
    // The plans the waiting reminders are about.
    following: () => [
      ...new Set(
        [...w.notifications.scheduled.entries()]
          .filter(([id]) => id.startsWith("read-"))
          .map(([, item]) => item.content.data.journeyId),
      ),
    ],
    start() {
      store.getState().setLead("j1");
      store.getState().setReminderOn(true);
      return w.use("@/services/readingReminder").startReadingReminder("user_a");
    },
  });
}

async function reminderChecks() {
  await ntest("reminder: a running lead has its own; a finished lead with another plan running gives way to that plan's; with nothing running there is none; a lead that is gone or not named follows the newest running plan; none ever names a finished plan", async () => {
    const w = await reminderWorld();
    const stop = w.start();
    await N.advance(1000);
    assert.equal(w.readIds().length, 7, "the running lead's week");
    w.data.journeys.set("j2", { ...J2 });
    w.data.kept.set("balanced-6-month", keptFile("balanced-6-month", N.clock.now));
    w.changed();
    await N.advance(1000);
    assert.deepEqual(w.following(), ["j1"], "the lead runs: its reminders, though a newer plan runs");
    w.data.journeys.set("j1", { ...J1, finishedAt: "2026-10-25T05:00:00.000Z" });
    const afterFinish = w.notifications.calls.schedule.length;
    w.changed();
    await N.advance(1000);
    assert.equal(w.readIds().length, 7);
    assert.deepEqual(w.following(), ["j2"], "the lead finished: the newest running plan's");
    assert.ok(w.notifications.calls.schedule.slice(afterFinish).every((call) => call.content.data.journeyId !== "j1"), "never the finished plan");
    w.data.journeys.set("j2", { ...J2, finishedAt: "2026-10-25T05:30:00.000Z" });
    w.changed();
    await N.advance(1000);
    assert.deepEqual(w.readIds(), [], "nothing running: no reminder");
    w.data.journeys.set("j2", { ...J2 });
    w.data.journeys.delete("j1");
    w.changed();
    await N.advance(1000);
    assert.deepEqual(w.following(), ["j2"], "the named lead gone: the newest running plan");
    w.store.getState().setLead(null);
    await N.advance(1000);
    assert.deepEqual(w.following(), ["j2"], "none named: the newest running plan");
    w.data.journeys.set("j3", { ...J3 });
    w.data.kept.set("chronological-1-year", keptFile("chronological-1-year", N.clock.now));
    w.changed();
    await N.advance(1000);
    assert.deepEqual(w.following(), ["j3"], "the newest of the running plans");
    w.store.getState().setLead("j2");
    await N.advance(1000);
    assert.deepEqual(w.following(), ["j2"], "a running plan named leads");
    stop();
  });
}

// ================================================================== the shipped files (Verification 3, 7, 8 and 9)
const SCREENS = [
  "src/screens/plans/PlansScreen.tsx",
  "src/components/today/ReadingCard.tsx",
  "src/components/reading/FinishCard.tsx",
  "src/screens/reading/ReadingPlanScreen.tsx",
];

async function sourceChecks() {
  await ntest("source: the Plans tab: the finish card is the hero while the finished plan leads, its ways on open the wizard (the same plan by its id), Find plans and Completed, the plans under it are the running ones alone, and the invitation shows when nothing leads (tabs/app.cjs presses them)", async () => {
    const home = read("src/screens/plans/PlansScreen.tsx");
    has(home, "} else if (lead !== null && lead.finished) {", "the finished lead");
    assert.match(home, /<FinishCard\s+view=\{lead\}\s+variant="home"/, "the home look");
    has(home, "onAgain={() => openPlan(lead.plan.id)}", "the same plan: the wizard with it chosen, or a short plan's own page (prompt 54)");
    has(home, 'onAnother={() => onChip("find")}', "another plan: Find plans");
    has(home, 'onEarlier={() => onChip("completed")}', "the earlier journeys: Completed");
    has(home, "{...nextJourneys(lead, plans)}", "only the ways on that are open");
    has(home, "{others.map((view) => (", "the running plans alone, the one read last first (2026-12-26)");
    has(home, "lastReadFirst(journeys.filter((view) => !view.finished), lead?.journey.id ?? null)", "never a finished one");
    assert.ok(!home.includes("{journeys.map((view) => ("), "never every journey");
    has(home, "{words.home.inviteTitle}", "the invitation when nothing leads");
    for (const file of SCREENS) {
      assert.ok(!read(file).includes("startReadingJourney"), `${file}: no journey starts here, only on a plan's own page or in the wizard`);
    }
    const hero = read("src/components/reading/ReadingHeroCard.tsx");
    assert.ok(!hero.includes("onStartAnother") && !hero.includes("startAnother") && !hero.includes("words.state.finished"), "the hero's finished face is gone");
    has(hero, 'if (state.kind === "finished") return null;', "a finished plan's card is the finish card");
  });

  await ntest("source: Today's card reads todayPlan: the finish card while it is open, closed for good with closeFinish; otherwise the plan's card; otherwise nothing", async () => {
    const card = read("src/components/today/ReadingCard.tsx");
    has(card, "if (plans.todayPlan === null) return null;", "nothing while no plan runs and no finish is open");
    has(card, "if (plans.todayPlan.finish) {", "the finish while it is open");
    assert.match(card, /<FinishCard\s+view=\{lead\}\s+variant="today"/, "the today look");
    has(card, "onClose={() => closeFinish(lead.journey.id)}", "Close closes it for good");
    has(card, "onAgain={() => openPlan(lead.plan.id)}", "the same plan, the one way any plan is opened");
    has(card, 'onAnother={() => openPlans("find")}', "another plan: Find plans");
    has(card, 'onEarlier={() => openPlans("completed")}', "the earlier journeys: Completed");
    has(card, '    setPlansChip(chip);\n    navigation.navigate("Plans");\n', "each on its chip of the Plans tab");
    assert.ok(!card.includes("useReadingPlans().lead") && !card.includes("const { lead"), "Today follows todayPlan, not the lead");
  });

  await ntest("source: a plan's screen and a day's set the lead only for a running journey; a finished plan's screen shows the finish card in place of its readings, no reminder row, and Remove this journey with its own sheet, removing through stopReadingJourney", async () => {
    // Since 2026-12-26 a day opens before its plan starts: with no journey it leads nothing (preview.cjs opens one).
    const runs = {
      "src/screens/reading/ReadingPlanScreen.tsx": ["const running = view !== null && !view.finished;", "if (running) setLead(journeyId);"],
      "src/screens/reading/ReadingDayScreen.tsx": ["const running = view !== null && view.journey !== null && !view.finished;", "if (running && journeyId !== null) setLead(journeyId);"],
    };
    for (const [file, [known, leads]] of Object.entries(runs)) {
      const text = read(file);
      has(text, known, `${file}: known to run`);
      has(text, leads, `${file}: only a running journey leads by being opened`);
      assert.equal(text.split("setLead(").length - 1, 1, `${file}: the lead is set in one place`);
    }
    const plan = read("src/screens/reading/ReadingPlanScreen.tsx");
    assert.match(plan, /<FinishCard\s+view=\{view\}\s+variant="plan"/, "the plan look");
    has(plan, "{view.finished ? (", "the finish in place of the readings");
    assert.match(plan, /\{!view\.finished \? <PlanReminder \/> : null\}/, "no reminder row for a finished plan");
    assert.equal(plan.split("<PlanReminder").length - 1, 1);
    has(read("src/components/reading/PlanReminder.tsx"), "<ReminderRow", "the row, with its switch's rule and its time's picker (2026-12-31)");
    has(plan, 'openSheet(view.finished ? "remove" : "stop")', "Remove this journey for a finished plan, Stop this plan for a running one");
    has(plan, "{view.finished ? words.finish.remove : words.plan.stop}", "the row's words");
    has(plan, "words.finish.removeTitle(", "its own sheet");
    has(plan, "await stopReadingJourney(view.journey.id);", "removed as a stop removes");
  });

  await ntest("source: the finish card: three looks, the finish painting in the hero frame and on Today, a 500 ms fade with no rise, the numbers from journeyGlance with a thousands comma on one line, the words one element, every action a button with a hint, a 44 close button saying Close, the earlier journeys row; it starts, sends and buzzes nothing itself", async () => {
    const card = read("src/components/reading/FinishCard.tsx");
    has(card, "<FadeIn duration={500}>", "a 500 ms fade");
    assert.ok(!card.includes("rise="), "no rise");
    has(card, '<ReadingHeroFrame picture="finish">', "the home look's painting");
    has(card, '<ReadingPicture picture="finish" height={132} shape="top" />', "Today's painting, 132 high");
    has(card, "rounded-card bg-blush p-4", "the plan look");
    has(card, 'view.plan.kind === "calendar" ? journeyGlance(view.plan) : null', "the numbers from the data, and a whole-Bible plan's alone");
    has(card, "const title = short ? words.shortTitle(view.plan.totalDays) : words.title;", "a short plan's quiet title (prompt 54)");
    has(card, "const body = short ? view.name : words.body;", "a short plan never says the whole Bible was read");
    has(card, "label={short ? words.shortAgain : words.again}", "read again, not a next journey");
    has(card, 'toLocaleString("en-US")', "a thousands comma");
    has(card, "numberOfLines={1} adjustsFontSizeToFit", "a number on one line, shrinking to fit");
    has(card, "accessibilityLabel={words.close}", "the close button says Close");
    has(card, "accessibilityHint={words.closeHint}", "and what it does");
    has(card, "size-11", "a 44 target");
    has(card, "size-8 items-center justify-center rounded-full bg-plum-deep/60", "drawn as a 32 circle");
    has(card, "hint={short ? words.shortAgainHint : words.againHint}", "Begin the next journey says where it goes");
    has(card, "<TextAction label={words.another} hint={words.anotherHint} dark={dark} onPress={onAnother} />", "Choose another plan too");
    has(card, "accessibilityHint={hint}", "as its hint");
    has(card, "onShare === undefined ? null : <TextAction label={copy.friends.feed.share} dark={dark} onPress={onShare} />", "a way to share with friends only when the screen gives one (prompt 57)");
    has(card, "hint = words.earlierHint", "and View earlier journeys");
    assert.ok(!card.includes("another:") && !card.includes("{another ?"), "Choose another plan is always there (2026-12-26)");
    has(card, "accessibilityLabel={spoken}", "the words one element");
    for (const icon of ['ios: "calendar"', 'android: "calendar_today"', 'ios: "books.vertical"', 'android: "library_books"', 'ios: "book"', 'android: "menu_book"', 'ios: "clock.arrow.circlepath"', 'android: "history"', 'ios: "xmark"', 'android: "close"']) {
      has(card, icon, "the icons");
    }
    for (const word of ["startReadingJourney", "track(", "haptics", "console."]) assert.ok(!card.includes(word), `the card itself never uses ${word}`);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(card), "no raw color");
  });

  await ntest("source: navigation: ReadingPlanStart takes a plan's id and opens on its last step for a free plan; the finished journeys have no screen of their own any more: Completed lists them, the latest finish first, each opening its plan, from the phone alone", async () => {
    const types = read("src/navigation/types.ts");
    has(types, "ReadingPlanStart: { planId?: string; span?: PlanSpan } | undefined;", "the wizard's params");
    for (const file of ["src/navigation/types.ts", "src/navigation/RootNavigator.tsx"]) assert.ok(!read(file).includes("ReadingHistory"), `${file}: Earlier journeys is gone (2026-12-28)`);
    const wizard = read("src/screens/reading/ReadingPlanStartScreen.tsx");
    has(wizard, "const preset = startablePlan(route.params?.planId, journeys.map((view) => view.journey));", "a free plan named");
    has(wizard, "setStep(stepCount - 1);", "opens on the last step");
    has(wizard, 'setHow("alone");', "reading alone (prompt 47)");
    has(wizard, "if (presetting && !loading) {", "once the plans are read");
    const plans = read("src/screens/plans/PlansScreen.tsx");
    const completed = plans.slice(plans.indexOf("function Completed("));
    has(completed, "finishedViews(journeys)", "the finished journeys, the latest finish first");
    has(completed, 'navigation.navigate("ReadingPlan", { journeyId: view.journey.id })', "each opens its plan");
    has(completed, "{words.home.noneCompleted}", "when there is none");
    assert.ok(!/from "@\/api\//.test(plans) && !plans.includes("fetch("), "from the phone alone");
    const row = read("src/components/reading/JourneyRow.tsx");
    has(row, "journeyDates(view)", "a finished journey's row says when it ran");
    has(row, "words.finish.daysRead(", "and its days read");
  });

  await ntest("files: the finish painting's key resolves: thirteen keys, finish the hero's painting until the owner's comes (or reading-finish.jpg at 1290 by 726, progressive, with no metadata), and the hero frame draws the hero's by default", async () => {
    const images = read("src/constants/images.ts");
    const union = images.match(/export type ReadingPictureKey =([\s\S]*?);/);
    assert.ok(union, "the keys");
    assert.equal((union[1].match(/\| "/g) ?? []).length, 13, "thirteen keys");
    has(union[1], '| "finish"', "the finish's key");
    const map = images.match(/export const readingPictures: Record<ReadingPictureKey, number> = \{\n([\s\S]*?)\n\};/);
    assert.ok(map, "a whole map");
    const line = map[1].split("\n").find((entry) => entry.trim().startsWith("finish:"));
    assert.ok(line === "  finish: readingHero," || line === "  finish: readingFinish,", `the finish's line: ${line}`);
    const name = line.includes("readingFinish") ? "readingFinish" : "readingHero";
    const file = name === "readingFinish" ? "reading-finish.jpg" : "reading-hero.jpg";
    has(images, `import ${name} from "@/assets/images/${file}";`, "imported");
    const bytes = fs.readFileSync(path.join(REPO, "assets/images", file));
    assert.ok(bytes[0] === 0xff && bytes[1] === 0xd8, "a JPEG");
    if (name === "readingFinish") {
      let offset = 2;
      let size = null;
      let exif = false;
      let progressive = false;
      while (offset < bytes.length && size === null) {
        const marker = bytes[offset + 1];
        if (marker === 0xe1) exif = true;
        if (marker === 0xc0 || marker === 0xc2) {
          size = [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
          progressive = marker === 0xc2;
        }
        offset += 2 + bytes.readUInt16BE(offset + 2);
      }
      assert.deepEqual(size, [1290, 726], "16:9 at 1290 by 726");
      assert.ok(progressive && !exif, "progressive, with no metadata");
    }
    const frame = read("src/components/reading/ReadingHeroFrame.tsx");
    has(frame, 'picture = "hero"', "the hero's painting unless a card names another");
    has(frame, "const PICTURE_HEIGHT = 180;", "180 high");
    has(frame, "<ReadingPicture picture={picture} height={PICTURE_HEIGHT} shape=\"top\" />", "across the card's top");
  });

  await ntest("copy: the finish's words as the prompt gives them, the old whole-plan words gone, no group word, no pressure, no emoji, and the privacy policy says what is sent and how a finished plan is removed", async () => {
    const copy = N.world().use("@/constants/copy").copy;
    const f = copy.reading.finish;
    assert.ok(f, "copy.reading.finish");
    assert.equal(f.title, "What a beautiful journey.");
    assert.equal(f.body, "You’ve read the whole Bible.");
    assert.equal(f.dates("January 1, 2026", "June 30, 2026"), "From January 1, 2026 to June 30, 2026.");
    assert.equal(f.again, "Begin the next journey");
    assert.equal(f.againHint, "Opens the start of a new journey on this plan");
    assert.equal(f.another, "Choose another plan");
    assert.equal(f.anotherHint, "Opens Find plans");
    // Prompt 54: a short plan's finish.
    assert.deepEqual([f.shortTitle(5), f.shortAgain, f.shortAgainHint], ["All 5 days read.", "Read it again", "Opens the plan"]);
    assert.equal(f.glance, "Your journey at a glance");
    assert.deepEqual(f.labels, { days: "days read", books: "books", chapters: "chapters" });
    assert.equal(f.tile("1,189", f.labels.chapters), "1,189 chapters");
    assert.equal(f.viewEarlier, "View earlier journeys");
    assert.equal(f.earlierHint, "Opens the plans you have finished");
    assert.equal(f.daysRead("181"), "181 days read");
    assert.equal(f.close, "Close");
    assert.equal(f.closeHint, "Takes this card off Home");
    assert.equal(f.remove, "Remove this journey");
    assert.equal(f.removeTitle("Traditional order · 6 months"), "Remove Traditional order · 6 months?");
    assert.equal(f.removeBody, "It leaves your completed plans, with the readings you marked. You can read the plan again at any time.");
    assert.equal(f.removeConfirm, "Remove");
    assert.equal(f.keep, "Keep it");
    assert.deepEqual([copy.reading.state.finished, copy.reading.state.startAnother], [undefined, undefined], "the old words are gone");
    const source = read("src/constants/copy.ts");
    const start = source.indexOf("    finish: {");
    const block = source.slice(start, source.indexOf("\n    },", start));
    assert.ok(start > 0 && block.length > 0, "the finish's block");
    assert.ok(!/streak|behind|catch up|hurry|missed|badge|certificate|congratulations/i.test(block), "no pressure and no prize");
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(block), "no emoji");
    // Prompt 47 (Decision 21) gives a group journey's finish its words; the draft's others are still never used.
    assert.equal(f.groupLine, "The reading cycle is complete, but your group reads on.");
    assert.equal(f.partOf, "You’re already part of it.");
    assert.equal(f.openGroup, "Open the group");
    assert.equal(f.thoughts, "thoughts shared");
    for (const file of [...SCREENS, "src/constants/copy.ts"]) {
      const text = read(file);
      for (const word of ["Pause my participation", "Reflections shared", "group_id"]) {
        assert.ok(!text.includes(word), `${file}: no such group word (${word})`);
      }
    }
    has(read("src/components/reading/FinishCard.tsx"), "const groupId = groupsOpen && onOpenGroup !== undefined ? view.journey.groupId : null;", "the group's look only for a journey read with a group, while groups are open");
    const privacy = read("docs/privacy-policy.md");
    has(privacy, "that you started a reading plan (its order, its pace and whether you began today or on a day you picked, never the day), that you completed a day of one (nothing more: not which plan, not which day) and that you finished one (its order and its pace, nothing more)", "the finish among the events");
    // Prompt 54: short plans, and the plans saved for later.
    has(privacy, "and when it is a short plan, only that it is a short one, never which one or what it is about", "a short plan among the events");
    has(privacy, "the six reading plan screens,", "the screens counted, the Plans tab with them");
    for (const words of [
      "and the plans you save for later (which plan, and when you saved it)",
      "and a plan you saved for later until you start it, take it off your saved plans or delete your account",
      "The reading plans you follow or save for later can reveal such things too",
      "and the plans you saved for later) as data and as readable text",
      "the readings you marked as read and the plans you saved for later, everything you wrote",
      "comes off your saved plans when you press Saved on its page, or when you start it",
    ]) {
      has(privacy, words, "the saved plans, wherever the policy speaks of the plans");
    }
    has(privacy, "A plan you finished is removed the same way, with Remove this journey, then Remove.", "how a finished plan is removed");
  });
}

(async () => {
  await dataChecks();
  await groupChecks();
  await eventChecks();
  await leadChecks();
  await loaderChecks();
  await reminderChecks();
  await sourceChecks();
  finished = true;
  const total = passed + failures.length;
  if (failures.length === 0) {
    fs.writeSync(1, `reading plans finish: ${passed} of ${total} checks passed\n`);
  } else {
    fs.writeSync(1, `reading plans finish: ${passed} of ${total} checks passed, ${failures.length} FAILED:\n\n - ${failures.join("\n - ")}\n`);
    process.exitCode = 1;
  }
})();
