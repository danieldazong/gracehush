// The prompt 59 checks: the days with the Bible on the phone. They run the app's real TypeScript in Node on the journal-data world: the
// real supabase-js client against a fake Supabase whose bible_days has the migration's grant and check, the real database, queue and
// sync engine, and the real screens (the chapter, a plan's day, the Bible home with its row and the sheet), drawn into a plain tree by
// bible-marks/screens.cjs. Every check ends by asserting that nothing refused was sent, that only the milestone's event was, with
// nothing in it, and that the development log holds no date, no account and no place in the Bible.
//
//   node --no-warnings supabase/tests/bible-days/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/bible-days/app.cjs
//
// The ends of the verse of the day, a reading and the guided prayer are heard in verse-of-day/app.cjs and reading-plans/listen.cjs, which
// hold the sounds' fakes, and the rules of the count itself are run.cjs's. What none of them shows is the phone.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either);
//   FAILFAST=1 stops at the first failure; TIMINGS=1 prints how long each check took.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { drawWith, inside, labelsOf, makeRig, only, openScreen, textOf, until, versesOf } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8").replace(/\r\n/g, "\n");
const has = (text, part, why) => assert.ok(text.includes(part), `${why}: "${part.slice(0, 90)}" is not there`);

let passed = 0;
const failures = [];
let running = null;
let finished = false;
let stopped = false;
let pendingLimit;
const realSetTimeout = setTimeout;
const realClearTimeout = clearTimeout;
const CHECK_LIMIT_MS = 20_000;
let unhandled = null;
process.on("unhandledRejection", (error) => {
  unhandled = error;
});
process.on("exit", () => {
  if (finished) return;
  fs.writeSync(1, `${passed} passed, stopped while running: ${running}\n`);
  process.exitCode = 1;
});
const wanted = (name) => process.env.ONLY === undefined || process.env.ONLY.split("|").some((part) => name.includes(part));

// ------------------------------------------------------------------ one check
const FORBIDDEN_IN_LOGS = /user_a|tokA|bible_day:|20\d\d-\d\d|JHN|John|ROM|Romans|GEN|Genesis|Words of/;
const TODAY = "2027-03-14";
async function test(name, run, options = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  process.env.TZ = options.zone ?? "UTC";
  W.installClock();
  W.installVirtualDate();
  setClock(options.now ?? `${TODAY}T12:00:00Z`);
  const rig = makeRig();
  const w = W.makeLiveWorld({ fakes: rig.fakes, ...options.world });
  w.rig = rig;
  w.server.state.bibleBlocks = (chapter, translation, book) =>
    Array.from({ length: 40 }, (_, index) => ({ type: "verse", number: index + 1, text: `Words of ${book} ${chapter}:${index + 1}.`, poetic: false }));
  drawWith(w, rig);
  try {
    await w.signIn();
    await w.startEngine();
    setOnline(w, options.offline !== true);
    await Promise.race([
      run(w),
      new Promise((_, reject) => {
        pendingLimit = realSetTimeout(() => reject(new Error("the check never finished: a promise was never settled")), CHECK_LIMIT_MS);
      }),
    ]);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the server or AGENTS.md refuses");
    const others = w.analyticsCalls.filter(([event, props]) => event !== "bible_milestone_reached" || JSON.stringify(props) !== "{}");
    assert.deepEqual(others.filter(([event]) => !/^reading_(plan_started|day_completed)$/.test(event)), [], "an event says more than that a milestone was reached");
    assert.deepEqual(w.hapticsCalls.filter((tick) => tick !== "selection"), [], "nothing buzzes for a day");
    assert.equal(unhandled, null, "an error nobody handled");
    for (const line of w.logs) assert.ok(!FORBIDDEN_IN_LOGS.test(line), `the development log says too much: ${line.slice(0, 120)}`);
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 9).join("\n    ")}`);
    if (process.env.FAILFAST) stopped = true;
  } finally {
    realClearTimeout(pendingLimit);
    w.close();
    W.uninstallVirtualDate();
    W.uninstallClock();
    process.env.TZ = "UTC";
    if (process.env.TIMINGS) process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
  }
}

// ------------------------------------------------------------------ helpers
const setClock = (iso) => void (W.clock.now = Date.parse(iso));
const setOnline = (w, online) => w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
const repo = (w) => w.use("@/data/bibleDaysRepository");
const plans = (w) => w.use("@/data/readingRepository");
const queue = (w) => w.use("@/db/readingChanges");
const mark = (w) => repo(w).markBibleDay();
const onPhone = (w) => w.use("@/db/bibleDays").listBibleDays();
const onServer = (w) => w.server.state.bibleDays.filter((row) => row.user_id === "user_a").map((row) => row.day).sort();
const asked = (w) => w.server.state.requests.filter((r) => r.path === "/rest/v1/bible_days" && r.method === "GET").length;
const inserts = (w) => w.server.state.dayRequests;
const milestones = (w) => w.analyticsCalls.filter(([name]) => name === "bible_milestone_reached").length;
const waiting = async (w) => (await queue(w).listReadingChanges()).filter((change) => change.kind === "bible_day").map((change) => [change.key, change.journeyId, change.value.days]);
const serverHas = (w, ...days) => void w.server.state.bibleDays.push(...days.map((day) => ({ user_id: "user_a", day })));
const phoneHas = (w, ...days) => w.use("@/db/bibleDays").addBibleDays(days);
async function drained(w) {
  await until(async () => (await queue(w).countReadingChanges()) === 0, "every change sent", 4000);
  await W.settle(4);
}
// What waits for a later try is sent: the clock moves on until nothing waits.
async function sentLater(w) {
  for (let i = 0; i < 80 && (await queue(w).countReadingChanges()) > 0; i += 1) {
    await W.advance(60_000);
    await W.settle(6);
  }
  assert.equal(await queue(w).countReadingChanges(), 0, "every change sent");
}
const appIs = (w, status) => {
  w.appState.module.AppState.currentState = status;
  w.appState.emit(status);
};
async function startPlan(w, planId = "traditional-order", startsOn = { year: 2027, month: 3, day: 1 }) {
  const result = await plans(w).startReadingJourney(planId, startsOn);
  assert.ok(result.ok);
  return result.data.id;
}
const ID = (n) => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
// A plan and its ticks as a version of the app from before the count left them: on the server, and on this phone unless it is a new one.
async function earlierTicks(w, times, { phone = true } = {}) {
  const journey = { id: ID(1), planId: "traditional-order", startsOn: "2027-01-01", createdAt: "2027-01-01T08:00:00.000Z", finishedAt: null, groupId: null, yearOne: null, dayOne: null };
  w.server.state.readingJourneys.push({ id: journey.id, user_id: "user_a", plan_id: journey.planId, starts_on: journey.startsOn, created_at: "2027-01-01T08:00:00+00:00", finished_at: null, group_id: null, year_one: null });
  const db = w.use("@/db/readingDb");
  if (phone) await db.putJourney(journey);
  for (const [index, readAt] of times.entries()) {
    w.server.state.readingProgress.push({ journey_id: journey.id, user_id: "user_a", day: index + 1, position: 0, read_at: readAt.replace("Z", "+00:00") });
    if (phone) await db.putTick({ journeyId: journey.id, day: index + 1, position: 0, readAt });
  }
  return journey.id;
}
const noon = (...days) => days.map((day) => `${day}T12:00:00.000Z`);
const dates = (month, from, howMany) => Array.from({ length: howMany }, (_, index) => `2027-${month}-${String(from + index).padStart(2, "0")}`);
const words = (w) => w.use("@/constants/copy").copy.bible.year;

// ================================================================== the days, on the phone and on the server
async function dataChecks() {
  await test("version 13: a phone with changes waiting and verses marked keeps them, and gains an empty list of days that holds a date and nothing else", async (w) => {
    const { MIGRATIONS } = w.use("@/db/schema");
    const { migrate } = w.use("@/db/database");
    assert.equal(MIGRATIONS.length, 14);
    const db = await w.sqlite.module.openDatabaseAsync("before.db");
    await migrate(db, MIGRATIONS.slice(0, 12));
    await db.runAsync("INSERT INTO bible_marks (book, chapter, verse, color, saved_at) VALUES ('PSA', 23, 1, 'gold', NULL)");
    await db.runAsync("INSERT INTO reading_changes (key, kind, value_json, next_attempt_at, updated_at) VALUES ('mark:PSA:23:1', 'mark', '{}', 0, 0)");
    await migrate(db);
    assert.deepEqual(await db.getFirstAsync("PRAGMA user_version"), { user_version: 14 });
    assert.deepEqual(await db.getAllAsync("SELECT (SELECT COUNT(*) FROM bible_marks) AS marks, (SELECT COUNT(*) FROM reading_changes) AS changes, (SELECT COUNT(*) FROM bible_days) AS days"), [{ marks: 1, changes: 1, days: 0 }]);
    assert.deepEqual((await db.getAllAsync("PRAGMA table_info(bible_days)")).map((column) => [column.name, column.type]), [["day", "TEXT"]]);
    await db.closeAsync();
  });

  await test("a day is marked once, on the phone and on the server; the same day again writes and sends nothing; the next one is one more", async (w) => {
    await mark(w);
    await drained(w);
    assert.deepEqual([await onPhone(w), onServer(w), inserts(w)], [[TODAY], [TODAY], [[TODAY]]]);
    await Promise.all([mark(w), mark(w), mark(w)]);
    await drained(w);
    assert.equal(inserts(w).length, 1);
    setClock("2027-03-15T06:00:00Z");
    await mark(w);
    await drained(w);
    assert.deepEqual([onServer(w), inserts(w)], [[TODAY, "2027-03-15"], [[TODAY], ["2027-03-15"]]]);
  });

  await test("a reading marked as read and a day marked complete make the day; a tick taken back and a stopped plan leave it, so the number never goes down", async (w) => {
    const id = await startPlan(w);
    const { useReadingDay } = w.use("@/hooks/useReadingPlans");
    const day = w.renderHook(() => useReadingDay(id, 60));
    await until(() => day.result.current.status === "ready", "the plan's day");
    day.result.current.setRead(0, true);
    await until(async () => (await onPhone(w)).length === 1, "the day");
    await drained(w);
    assert.deepEqual([await onPhone(w), onServer(w)], [[TODAY], [TODAY]]);
    day.result.current.setRead(0, false);
    await W.settle(20);
    await drained(w);
    await plans(w).stopReadingJourney(id);
    await drained(w);
    assert.deepEqual([await onPhone(w), onServer(w), inserts(w).length], [[TODAY], [TODAY], 1]);
    day.unmount();
    // A tick taken back on another day makes none.
    const second = await startPlan(w, "balanced-1-year");
    const other = w.renderHook(() => useReadingDay(second, 60));
    await until(() => other.result.current.status === "ready", "the second plan's day");
    await plans(w).setReadingRead(second, 60, 0, true);
    await until(() => other.result.current.view.readings[0].read, "ticked");
    setClock("2027-03-15T12:00:00Z");
    other.result.current.setRead(0, false);
    await W.settle(20);
    await drained(w);
    assert.deepEqual(await onPhone(w), [TODAY]);
    other.result.current.completeDay();
    await until(async () => (await onPhone(w)).length === 2, "the day marked complete");
    await drained(w);
    assert.deepEqual(onServer(w), [TODAY, "2027-03-15"]);
    other.unmount();
  });

  await test("the next journey of a group journey's finish copies its ticks and makes no day", async (w) => {
    const code = read("src/data/readingRepository.ts");
    assert.ok(!code.includes("markBibleDay"), "the plans' own changes know nothing of the days");
    await earlierTicks(w, noon("2027-03-01"));
    await plans(w).setReadingRead(ID(1), 2, 0, true);
    await W.settle(20);
    assert.deepEqual(await onPhone(w), []);
  });

  await test("the start, from the home: the dates of the plan ticks go in with one request, none after today, each once, and no event; the next look sends nothing", async (w) => {
    await earlierTicks(w, ["2026-12-18T10:00:00.000Z", "2026-12-18T20:00:00.000Z", "2026-12-20T10:00:00.000Z", "2001-01-01T00:10:00.000Z", "2031-05-05T10:00:00.000Z", "2027-03-10T10:00:00.000Z", ...noon(...dates("03", 1, 5))]);
    await repo(w).refreshBibleDays();
    await drained(w);
    const days = ["2026-12-18", "2026-12-20", ...dates("03", 1, 5), "2027-03-10"];
    assert.deepEqual([await onPhone(w), onServer(w), inserts(w)], [days, days, [days]]);
    await repo(w).refreshBibleDays(true);
    await drained(w);
    assert.deepEqual([inserts(w).length, milestones(w)], [1, 0], "eight days, seven of one year, and nothing said");
    // The start is made once: a tick that comes later from another phone brings no day, because that phone marks its own.
    await w.use("@/db/readingDb").putTick({ journeyId: ID(1), day: 90, position: 0, readAt: "2027-02-20T12:00:00.000Z" });
    await repo(w).refreshBibleDays(true);
    await drained(w);
    assert.deepEqual([await onPhone(w), inserts(w).length], [days, 1]);
  });

  await test("the start, from a mark, the home never opened: the past goes in first, in one request, and then the day itself, which is the seventh and says so", async (w) => {
    await earlierTicks(w, noon(...dates("03", 1, 6)));
    await mark(w);
    await drained(w);
    assert.deepEqual([onServer(w), inserts(w), milestones(w)], [[...dates("03", 1, 6), TODAY], [dates("03", 1, 6), [TODAY]], 1]);
  });

  await test("the start when the server cannot answer: the past and the day go in together, and a milestone they reach is not told of", async (w) => {
    await earlierTicks(w, noon(...dates("03", 1, 6)));
    w.server.state.rest.bible_days.push(W.json(500, {}));
    await mark(w);
    await drained(w);
    assert.deepEqual([onServer(w), inserts(w).length, milestones(w)], [[...dates("03", 1, 6), TODAY], 1, 0]);
  });

  await test("the start waits for the plans: on a phone that has just signed in their ticks arrive one by one, and a part of them is never taken for all, by the home or by a mark", async (w) => {
    for (const from of ["home", "mark"]) {
      await earlierTicks(w, noon(...dates("02", 1, 20)), { phone: false });
      const db = w.use("@/db/readingDb");
      const real = db.putTick;
      let open;
      const gate = new Promise((resolve) => (open = resolve));
      let laid = 0;
      db.putTick = async (tick) => {
        laid += 1;
        if (laid === 8) await gate;
        return real(tick);
      };
      const reading = plans(w).refreshReading(true);
      await until(() => laid === 8, "a part of the ticks is here");
      const counting = from === "home" ? repo(w).refreshBibleDays(true) : mark(w);
      await until(() => asked(w) > 0, "the days are asked for");
      await W.settle(30);
      assert.deepEqual(await onPhone(w), [], `${from}: nothing is counted from a part`);
      open();
      await Promise.all([reading, counting]);
      db.putTick = real;
      await drained(w);
      const expected = from === "home" ? dates("02", 1, 20) : [...dates("02", 1, 20), TODAY];
      assert.deepEqual([await onPhone(w), onServer(w)], [expected, expected], from);
      // A new phone of a new account for the second way.
      await w.use("@/db/database").deleteUserDatabase("user_a");
      Object.assign(w.server.state, { bibleDays: [], readingJourneys: [], readingProgress: [], dayRequests: [] });
      w.server.state.requests.length = 0;
      await w.signIn();
    }
  });

  await test("the start with nothing read yet looks again later, and takes the ticks that have come meanwhile", async (w) => {
    await repo(w).refreshBibleDays();
    assert.deepEqual([asked(w), await onPhone(w), inserts(w)], [1, [], []]);
    await earlierTicks(w, noon("2027-03-02"));
    await repo(w).refreshBibleDays();
    assert.equal(asked(w), 1, "at most once a minute");
    W.clock.now += 61_000;
    await repo(w).refreshBibleDays();
    await drained(w);
    assert.deepEqual([asked(w), onServer(w)], [2, ["2027-03-02"]]);
  });

  await test("the start offline, then a second day offline: both changes wait, neither takes the other's place, and both go when the phone is online", async (w) => {
    await earlierTicks(w, ["2027-03-01T12:00:00.000Z", `${TODAY}T08:00:00.000Z`]);
    await mark(w);
    assert.equal(asked(w), 0);
    setClock("2027-03-15T12:00:00Z");
    await mark(w);
    assert.deepEqual(await waiting(w), [["bible_day:2027-03-01", null, ["2027-03-01", TODAY]], ["bible_day:2027-03-15", null, ["2027-03-15"]]]);
    setOnline(w, true);
    void w.use("@/services/syncEngine").syncNow("online");
    await drained(w);
    assert.deepEqual(onServer(w), ["2027-03-01", TODAY, "2027-03-15"]);
  }, { offline: true });

  await test("a start whose sending fails waits whole while today and tomorrow come: no date is in two changes, and no list is lost", async (w) => {
    await earlierTicks(w, noon("2027-03-01", "2027-03-02"));
    let down = true;
    w.server.state.rest.bible_days = { shift: () => (down && w.server.state.requests.at(-1).method === "POST" ? W.json(503, {}) : undefined) };
    await repo(w).refreshBibleDays(true);
    await W.settle(20);
    await mark(w);
    setClock("2027-03-15T12:00:00Z");
    await mark(w);
    await mark(w);
    const rows = await waiting(w);
    assert.deepEqual(rows.map(([key, , days]) => [key, days]), [["bible_day:2027-03-01", ["2027-03-01", "2027-03-02"]], [`bible_day:${TODAY}`, [TODAY]], ["bible_day:2027-03-15", ["2027-03-15"]]]);
    // A look at the home meanwhile finds that they wait, and queues none of them again.
    await repo(w).refreshBibleDays(true);
    assert.deepEqual(await waiting(w), rows);
    down = false;
    await sentLater(w);
    assert.deepEqual(onServer(w), ["2027-03-01", "2027-03-02", TODAY, "2027-03-15"]);
  });

  await test("a second phone finds the server's days and adds none of its own old ticks, in another time zone too; only its own marks are new", async (w) => {
    await earlierTicks(w, ["2027-03-01T23:30:00.000Z", "2027-03-05T23:30:00.000Z"]);
    serverHas(w, "2027-03-01", "2027-03-05");
    await mark(w);
    await drained(w);
    assert.deepEqual([await onPhone(w), inserts(w)], [["2027-03-01", "2027-03-05", TODAY], [[TODAY]]]);
  }, { zone: "Europe/Athens" });

  await test("the day is the phone's own: half past eleven on New Year's Eve in New York is the old year's last day, half an hour later the new year's first", async (w) => {
    await mark(w);
    setClock("2028-01-01T05:01:00Z");
    await mark(w);
    await drained(w);
    assert.deepEqual(onServer(w), ["2027-12-31", "2028-01-01"]);
  }, { now: "2028-01-01T04:30:00Z", zone: "America/New_York" });

  await test("the date is taken when the thing happens, not when its turn comes: a mark that waits for the server over midnight keeps its day", async (w) => {
    let open;
    w.server.state.gate = new Promise((resolve) => (open = resolve));
    const marking = mark(w);
    await until(() => asked(w) === 1, "the server is asked");
    // One more while the first waits: its turn comes after midnight.
    const second = mark(w);
    setClock("2027-03-15T00:00:02Z");
    w.server.state.gate = null;
    open();
    await Promise.all([marking, second]);
    await drained(w);
    assert.deepEqual(onServer(w), [TODAY]);
  }, { now: "2027-03-14T23:59:58Z" });

  await test("a phone fourteen hours ahead of the server is a day ahead, and is taken", async (w) => {
    await mark(w);
    await drained(w);
    assert.deepEqual(onServer(w), ["2027-03-15"]);
  }, { now: "2027-03-14T10:30:00Z", zone: "Pacific/Kiritimati" });

  await test("a clock set wrong: the server refuses the date and it leaves the queue silently; the phone does not count it before it comes, and then it goes; one from before the plans is never written", async (w) => {
    serverHas(w, ...dates("03", 1, 7));
    await repo(w).refreshBibleDays(true);
    w.server.state.serverNow = Date.parse(`${TODAY}T12:00:00Z`);
    setClock("2027-05-02T12:00:00Z");
    await mark(w);
    await drained(w);
    assert.deepEqual([onServer(w), (await onPhone(w)).at(-1)], [dates("03", 1, 7), "2027-05-02"]);
    // The clock is right again.
    setClock(`${TODAY}T12:05:00Z`);
    w.server.state.serverNow = null;
    const { bibleYear } = w.use("@/utils/bibleYear");
    const count = async (year, month, day) => bibleYear(await onPhone(w), [], { year, month, day }, "UTC", false).count;
    assert.equal(await count(2027, 3, 14), 7);
    await repo(w).refreshBibleDays(true);
    await drained(w);
    assert.deepEqual([onServer(w).length, inserts(w).length], [7, 1], "it waits for its date, and is not sent before it");
    setClock("2027-05-02T12:00:00Z");
    await repo(w).refreshBibleDays(true);
    await drained(w);
    assert.deepEqual([await count(2027, 5, 2), onServer(w).at(-1)], [8, "2027-05-02"]);
    setClock("2001-01-01T00:10:00Z");
    await mark(w);
    await drained(w);
    assert.equal((await onPhone(w)).length, 8);
  });

  await test("a day that never reached the server goes again at a later look: the app closed between the two writes, the table not there yet; one that waits, or that the server has, does not", async (w) => {
    serverHas(w, "2027-03-01");
    await repo(w).refreshBibleDays(true);
    await phoneHas(w, "2027-03-05", "2027-03-06");
    // A database without the table refuses the change for good.
    w.server.state.rest.bible_days.push(W.json(404, { code: "PGRST205", message: "no such table", details: null, hint: null }));
    await mark(w);
    await drained(w);
    assert.deepEqual(onServer(w), ["2027-03-01"]);
    w.server.state.dayRequests.length = 0;
    await repo(w).refreshBibleDays(true);
    await drained(w);
    assert.deepEqual([onServer(w), inserts(w)], [["2027-03-01", "2027-03-05", "2027-03-06", TODAY], [["2027-03-05", "2027-03-06", TODAY]]]);
    await repo(w).refreshBibleDays(true);
    await drained(w);
    assert.equal(inserts(w).length, 1);
  });

  await test("an answer as long as was asked for says nothing of the days before it: more than a year of days is never sent again", async (w) => {
    const all = Array.from({ length: 450 }, (_, index) => new Date(Date.UTC(2026, 11, 1 + index)).toISOString().slice(0, 10));
    setClock("2028-02-24T12:00:00Z");
    serverHas(w, ...all);
    await phoneHas(w, ...all);
    await repo(w).refreshBibleDays(true);
    await drained(w);
    assert.deepEqual([(await onPhone(w)).length, inserts(w)], [450, []]);
  });

  await test("a day marked and sent while a refresh's older answer is on its way stays, and is sent once", async (w) => {
    serverHas(w, "2027-03-01");
    await repo(w).refreshBibleDays(true);
    const remote = w.use("@/data/bibleDaysRemote");
    const real = remote.selectBibleDays;
    let open;
    const gate = new Promise((resolve) => (open = resolve));
    let answered = false;
    remote.selectBibleDays = async () => {
      const answer = await real();
      answered = true;
      await gate;
      return answer;
    };
    const refreshing = repo(w).refreshBibleDays(true);
    await until(() => answered, "the server has answered");
    await mark(w);
    await drained(w);
    open();
    await refreshing;
    remote.selectBibleDays = real;
    await drained(w);
    assert.deepEqual([await onPhone(w), onServer(w), inserts(w)], [["2027-03-01", TODAY], ["2027-03-01", TODAY], [[TODAY]]]);
  });

  await test("after a sign-out neither an answer nor a mark made before it is written on the next account's phone; the days of the first are the first's alone", async (w) => {
    serverHas(w, "2027-03-01", "2027-03-02");
    w.server.state.bibleDays.push({ user_id: "user_b", day: "2027-03-09" });
    let open;
    w.server.state.gate = new Promise((resolve) => (open = resolve));
    const marking = mark(w);
    const refreshing = repo(w).refreshBibleDays(true);
    await until(() => asked(w) === 1, "the server is asked");
    await w.use("@/db/database").deleteUserDatabase("user_a");
    await w.signIn({ id: "user_b", getToken: async () => "tokB" });
    w.server.state.gate = null;
    open();
    await Promise.all([marking, refreshing]);
    await W.settle(20);
    assert.deepEqual([await onPhone(w), await waiting(w)], [[], []]);
    await repo(w).refreshBibleDays();
    assert.deepEqual(await onPhone(w), ["2027-03-09"], "the second account asks at once, whatever the minute");
    assert.deepEqual(onServer(w), ["2027-03-01", "2027-03-02"]);
    // The first signs in again within the minute, and is asked for at once too.
    const database = w.use("@/db/database");
    await database.deleteUserDatabase("user_b");
    await w.signIn();
    await repo(w).refreshBibleDays();
    assert.deepEqual(await onPhone(w), ["2027-03-01", "2027-03-02"]);
    // An answer that the network layer let through is still not laid in the next account's list.
    const remote = w.use("@/data/bibleDaysRemote");
    const real = remote.selectBibleDays;
    let arrive;
    const late = new Promise((resolve) => (arrive = resolve));
    remote.selectBibleDays = async () => {
      await late;
      return { ok: true, data: ["2027-03-05"] };
    };
    const older = repo(w).refreshBibleDays(true);
    await W.settle(10);
    await database.deleteUserDatabase("user_a");
    await w.signIn({ id: "user_b", getToken: async () => "tokB" });
    arrive();
    await older;
    remote.selectBibleDays = real;
    assert.deepEqual([await onPhone(w), await waiting(w)], [[], []]);
    await database.deleteUserDatabase("user_b");
    await mark(w);
    assert.deepEqual(await repo(w).readBibleDays(), [], "nobody is signed in");
  });

  await test("the event: once, by the phone whose own mark made it the seventh day of the year; never on the eighth, for a refresh, or when the days of another year make up the number", async (w) => {
    serverHas(w, "2026-12-30", "2026-12-31", ...dates("03", 1, 4));
    await repo(w).refreshBibleDays(true);
    await mark(w);
    assert.equal(milestones(w), 0, "the seventh in all, the fifth of the year");
    setClock("2027-03-15T12:00:00Z");
    await mark(w);
    setClock("2027-03-16T12:00:00Z");
    await Promise.all([mark(w), mark(w), mark(w)]);
    assert.equal(milestones(w), 1);
    setClock("2027-03-17T12:00:00Z");
    await mark(w);
    await drained(w);
    serverHas(w, ...dates("02", 1, 22));
    await repo(w).refreshBibleDays(true);
    assert.deepEqual([(await onPhone(w)).filter((day) => day > "2027").length, milestones(w)], [30, 1], "the thirtieth came from another phone");
  });

  await test("on the mock data a day is kept on the phone, and nothing is asked or sent", async (w) => {
    const { setDataSource } = w.use("@/store/devStore").useDevStore.getState();
    setDataSource("mock");
    await mark(w);
    await repo(w).refreshBibleDays(true);
    assert.deepEqual([await onPhone(w), asked(w), await waiting(w)], [[TODAY], 0, []]);
    setDataSource("supabase");
  });

  await test("a change with no days in it is refused by the phone itself and leaves the queue", async (w) => {
    await w.use("@/db/database").getDb().runAsync("INSERT INTO reading_changes (key, kind, value_json, next_attempt_at, updated_at) VALUES ('bible_day:x', 'bible_day', '{}', 0, 0), ('bible_day:y', 'bible_day', '{\"days\":[]}', 0, 0)");
    void w.use("@/services/syncEngine").syncNow("manual");
    await drained(w);
    assert.deepEqual(inserts(w), []);
  });
}

// ================================================================== a minute with the words
async function minuteChecks() {
  await test("a minute: 59 seconds are nothing and 60 are the day; the screen covered, the app away or the words gone begin it again", async (w) => {
    const { useBibleMinute } = w.use("@/hooks/useBibleMinute");
    let showing = true;
    const handle = w.renderHook(() => useBibleMinute(showing));
    const show = async (next) => {
      showing = next;
      handle.rerender();
      await W.settle(4);
    };
    const after = async (ms) => {
      await W.advance(ms);
      await W.settle(8);
      return onPhone(w);
    };
    assert.deepEqual(await after(59_000), []);
    w.setFocused(false);
    await W.settle(4);
    assert.deepEqual(await after(90_000), [], "covered");
    w.setFocused(true);
    await W.settle(4);
    assert.deepEqual(await after(59_000), [], "and begun again");
    appIs(w, "inactive");
    assert.deepEqual(await after(120_000), [], "away");
    w.setFocused(false);
    await W.settle(4);
    w.setFocused(true);
    assert.deepEqual(await after(90_000), [], "shown again while the app is away");
    appIs(w, "active");
    appIs(w, "active");
    assert.deepEqual(await after(59_000), []);
    await show(false);
    assert.deepEqual(await after(90_000), [], "the words gone");
    await show(true);
    assert.deepEqual(await after(59_000), []);
    assert.deepEqual(await after(1_000), [TODAY]);
    handle.unmount();
    setClock("2027-03-15T12:00:00Z");
    assert.deepEqual(await after(300_000), [TODAY], "closed");
  });

  await test("whoever reads on past midnight has read on both days", async (w) => {
    const { useBibleMinute } = w.use("@/hooks/useBibleMinute");
    const handle = w.renderHook(() => useBibleMinute(true));
    await W.advance(60_000);
    await W.settle(10);
    assert.deepEqual(await onPhone(w), [TODAY]);
    await W.advance(120_000);
    await W.settle(10);
    assert.deepEqual(await onPhone(w), [TODAY, "2027-03-15"]);
    await drained(w);
    assert.deepEqual(inserts(w), [[TODAY], ["2027-03-15"]]);
    handle.unmount();
  }, { now: "2027-03-14T23:58:30Z" });

  const openChapter = async (w, params) => {
    const { BibleChapterScreen } = w.use("@/screens/bible/BibleChapterScreen");
    const route = { params };
    const screen = openScreen(w, BibleChapterScreen, { route });
    screen.set({ navigation: { ...w.rig.navigation, setParams: (next) => screen.set({ route: { params: { ...route.params, ...next } } }) } });
    await screen.still();
    return screen;
  };
  const wait = async (w, screen, ms) => {
    await W.advance(ms);
    await screen.still();
    return onPhone(w);
  };

  await test("the chapter: the minute goes on over the next chapters and a verse selected, and the books begin it again", async (w) => {
    const screen = await openChapter(w, { bookId: "PSA", chapter: 1 });
    await screen.shown((nodes) => versesOf(nodes).length > 0, "the chapter");
    assert.deepEqual(await wait(w, screen, 40_000), []);
    await screen.press("Book PSA 1");
    assert.deepEqual(await wait(w, screen, 40_000), [], "the books are open");
    await screen.press("Back to Book PSA 1");
    assert.deepEqual(await wait(w, screen, 40_000), [], "begun again");
    await screen.press("Next chapter, Psalms 2");
    await screen.tap(3);
    assert.deepEqual(await wait(w, screen, 10_000), []);
    await screen.press("Next chapter, Psalms 3");
    assert.deepEqual(await wait(w, screen, 10_000), [TODAY], "three short psalms are a minute");
    screen.close();
  });

  await test("the chapter: the next one on its way does not begin the minute again; one that cannot be loaded does, and is no minute of its own", async (w) => {
    const screen = await openChapter(w, { bookId: "PSA", chapter: 1 });
    await screen.shown((nodes) => versesOf(nodes).length > 0, "the chapter");
    await wait(w, screen, 30_000);
    let open;
    w.server.state.gate = new Promise((resolve) => (open = resolve));
    await screen.press("Next chapter, Psalms 2");
    assert.deepEqual(await wait(w, screen, 5_000), []);
    w.server.state.gate = null;
    open();
    await screen.shown((nodes) => versesOf(nodes).length > 0, "the next chapter");
    assert.deepEqual(await wait(w, screen, 26_000), [TODAY], "five seconds on its way are in the minute");
    setClock("2027-03-15T12:00:00Z");
    setOnline(w, false);
    await screen.press("Next chapter, Psalms 3");
    assert.ok(screen.draw().some((node) => node.type === "PrimaryButton"), "it cannot be loaded");
    assert.deepEqual(await wait(w, screen, 300_000), [TODAY]);
    screen.close();
  });

  await test("a plan's day: a minute with its passages, for the person who forgets to tick; not while none of them can be loaded", async (w) => {
    const id = await startPlan(w);
    await plans(w).loadPlanFile("traditional-order");
    const { ReadingDayScreen } = w.use("@/screens/reading/ReadingDayScreen");
    const open = () => openScreen(w, ReadingDayScreen, { route: { params: { journeyId: id, day: 60 } } });
    setOnline(w, false);
    const offline = open();
    await offline.shown((nodes) => nodes.some((node) => node.type === "PrimaryButton"), "the day, with nothing to read");
    assert.equal(versesOf(offline.draw()).length, 0);
    assert.deepEqual(await wait(w, offline, 120_000), []);
    offline.close();
    setOnline(w, true);
    const screen = open();
    await screen.shown((nodes) => versesOf(nodes).length > 0, "the day's passages");
    assert.deepEqual(await wait(w, screen, 59_000), []);
    assert.deepEqual(await wait(w, screen, 1_000), [TODAY]);
    assert.deepEqual(await plans(w).readTicks(id), [], "nothing is ticked by it");
    await drained(w);
    assert.deepEqual(onServer(w), [TODAY]);
    screen.close();
  });
}

// One of the lead's fifteen files as read-plan answers it (the fake server's own plans are made up).
function realPlan(id) {
  const raw = JSON.parse(read(`reading-plans/${id}.json`));
  const days = raw.days.map(({ day, month, day_of_month: dayOfMonth, summary, readings }) => ({
    day, year: null, month, dayOfMonth, summary, era: null, secondSlot: null, oldTestament: null, second: null,
    readings: readings.map(({ slot, label, book, chapter, verses = null }) => ({ slot, label, book, chapter, verses })),
  }));
  return { planId: id, version: "0123456789abcdef", totalDays: days.length, eras: null, days };
}

// ================================================================== the row and the sheet
// It stands on the Plans tab, under "Completed" (since 2026-12-28; at the foot of the Bible tab's home until then).
const openCompleted = async (w) => {
  w.use("@/store/readingStore").useReadingStore.getState().setPlansChip("completed");
  const screen = openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen);
  await screen.shown((nodes) => textOf(nodes).includes("Nothing completed yet"), "the completed plans");
  return screen;
};
const rowIn = (nodes) => {
  const found = nodes.filter((node) => node.type === "Pressable" && node.at.includes("/YearRow/") && !node.at.includes("/YearSheet"));
  assert.ok(found.length <= 1);
  if (found.length === 0) return null;
  const held = inside(nodes, found[0]);
  const views = held.filter((node) => node.type === "View").map((node) => node.props.className);
  return {
    label: found[0].props.accessibilityLabel,
    hint: found[0].props.accessibilityHint,
    lines: textOf(held),
    blush: [/card--blush/.test(views[0]), /bg-card/.test(views[1])],
    icon: held.find((node) => node.type === "Icon").props.name.ios,
    at: nodes.indexOf(found[0]),
  };
};
const sheetIn = (nodes) => {
  const sheet = nodes.find((node) => node.type === "BottomSheet");
  return sheet === undefined ? null : { lines: textOf(inside(nodes, sheet)), labels: labelsOf(inside(nodes, sheet)), close: sheet.props.onClose };
};

async function rowChecks() {
  await test("the row: nothing on the sixth day; on the seventh one row, the first thing there, blush for a week with one kind line; then white, with the number alone", async (w) => {
    serverHas(w, ...dates("03", 1, 6));
    const screen = await openCompleted(w);
    await until(async () => (await onPhone(w)).length === 6, "the server's days");
    assert.equal(rowIn(await screen.still()), null);
    await mark(w);
    let nodes = await screen.shown((drawn) => rowIn(drawn) !== null, "the row");
    let row = rowIn(nodes);
    assert.deepEqual(row.lines, ["7 days with the Bible this year", "Each one was time with God."]);
    assert.equal(row.label, "7 days with the Bible this year. Each one was time with God.");
    assert.deepEqual([row.hint, row.blush, row.icon], ["Shows which days count", [true, true], "leaf"]);
    const scroll = nodes.find((node) => node.type === "ScrollView");
    const buttons = inside(nodes, scroll).filter((node) => node.type === "Pressable");
    assert.equal(nodes.indexOf(buttons[0]), row.at, "the first thing there");
    assert.ok(row.at < nodes.findIndex((node) => node.text === "Nothing completed yet"), "over the finished plans");
    // Six days later it still says so, with that day's number; on the next it is white.
    setClock("2027-03-20T12:00:00Z");
    await mark(w);
    nodes = await screen.shown((drawn) => rowIn(drawn)?.lines[0].startsWith("8 "), "the eighth");
    assert.deepEqual(rowIn(nodes).lines, ["8 days with the Bible this year", "Each one was time with God."]);
    setClock("2027-03-21T12:00:00Z");
    appIs(w, "active");
    nodes = await screen.shown((drawn) => rowIn(drawn)?.lines.length === 1, "a week later");
    row = rowIn(nodes);
    assert.deepEqual([row.lines, row.label, row.blush], [["8 days with the Bible this year"], "8 days with the Bible this year", [false, false]]);
    screen.close();
  });

  await test("the sheet: what counts, that it only goes up and that nobody sees it, then the milestones with their dates, the newest first, and none still to come; it closes", async (w) => {
    serverHas(w, "2026-12-30", ...dates("01", 1, 20), ...dates("02", 1, 20), TODAY);
    const screen = await openCompleted(w);
    await screen.shown((nodes) => rowIn(nodes) !== null, "the row");
    assert.equal(sheetIn(screen.draw()), null);
    let nodes = await screen.press("41 days with the Bible this year");
    const { sheet } = words(w);
    assert.deepEqual(sheetIn(nodes).lines, ["Your days with the Bible", "41 days this year", sheet.what, sheet.up, sheet.private, "30 days", "February 10", "7 days", "January 7"]);
    assert.deepEqual(sheetIn(nodes).labels, ["30 days, February 10", "7 days, January 7"]);
    assert.ok(nodes.some((node) => node.props?.accessibilityRole === "header" && node.props.children === sheet.title));
    sheetIn(nodes).close();
    nodes = await screen.still();
    assert.equal(sheetIn(nodes), null);
    assert.deepEqual(w.rig.navigated, [], "nothing else opens");
    screen.close();
  });

  await test("January: a testament read on New Year's Eve stands alone, blush, before there is a number, and the sheet has it with its year and no number", async (w) => {
    // The lead's own plan, and one journey whose every New Testament reading is ticked, the last of them on December 31.
    const id = ID(1);
    const file = realPlan("traditional-order");
    await w.use("@/db/readingDb").keepPlan(file);
    const at = file.days.flatMap(({ day, readings }) => readings.flatMap(({ slot }, position) => (slot === "new_testament" ? [{ day, position }] : [])));
    assert.equal(at.length, 260);
    w.server.state.readingJourneys.push({ id, user_id: "user_a", plan_id: "traditional-order", starts_on: "2027-03-14", created_at: "2027-03-14T08:00:00+00:00", finished_at: null, group_id: null, year_one: null });
    for (const [index, place] of at.entries()) {
      const time = new Date(Date.UTC(2027, 11, 31, 18) - (at.length - 1 - index) * 1000).toISOString();
      w.server.state.readingProgress.push({ journey_id: id, user_id: "user_a", ...place, read_at: time.replace("Z", "+00:00") });
    }
    serverHas(w, "2027-12-31", "2028-01-01", "2028-01-02");
    const screen = await openCompleted(w);
    const nodes = await screen.shown((drawn) => rowIn(drawn) !== null, "the row");
    const row = rowIn(nodes);
    assert.deepEqual([row.lines, row.label, row.blush], [["You’ve read the whole New Testament."], "You’ve read the whole New Testament.", [true, true]]);
    const opened = sheetIn(await screen.press(row.label));
    const { sheet } = words(w);
    assert.deepEqual(opened.lines, [sheet.title, sheet.what, sheet.up, sheet.private, "The whole New Testament", "December 31, 2027"]);
    screen.close();
  }, { now: "2028-01-03T12:00:00Z" });

  await test("for seven days after a heavy moment the number stands alone and white, and the sheet is as always; nothing about it is sent", async (w) => {
    serverHas(w, ...dates("03", 1, 6), TODAY);
    const { toJournalEntry } = w.use("@/data/mappers");
    const heavyOn = (iso) => w.use("@/db/cache").upsertEntry({ ...toJournalEntry(W.serverRow(1, { is_crisis: true })), createdAt: iso });
    await heavyOn("2027-03-07T12:00:01.000Z");
    const screen = await openCompleted(w);
    let nodes = await screen.shown((drawn) => rowIn(drawn) !== null, "the row");
    assert.deepEqual([rowIn(nodes).lines, rowIn(nodes).blush], [["7 days with the Bible this year"], [false, false]]);
    assert.ok(sheetIn(await screen.press("7 days with the Bible this year")).lines.includes("March 14"));
    W.clock.now += 2_000;
    appIs(w, "active");
    nodes = await screen.shown((drawn) => rowIn(drawn)?.lines.length === 2, "seven days later the week's line is there");
    assert.deepEqual(rowIn(nodes).blush, [true, true]);
    const entries = w.server.state.requests.filter((r) => r.path === "/rest/v1/journal_entries");
    assert.deepEqual(entries, [], "it is read from this phone alone");
    screen.close();
  });

  await test("any other reflection of the week changes nothing: the row says its line", async (w) => {
    serverHas(w, ...dates("03", 1, 6), TODAY);
    await w.use("@/db/cache").upsertEntry({ ...w.use("@/data/mappers").toJournalEntry(W.serverRow(1)), createdAt: "2027-03-13T12:00:00.000Z" });
    const screen = await openCompleted(w);
    const nodes = await screen.shown((drawn) => rowIn(drawn) !== null, "the row");
    assert.deepEqual([rowIn(nodes).lines.length, rowIn(nodes).blush], [2, [true, true]]);
    screen.close();
  });

  await test("the row asks when the screen takes focus and when the app returns, at most once a minute; a mark made elsewhere shows at once", async (w) => {
    serverHas(w, ...dates("03", 1, 6));
    const screen = await openCompleted(w);
    await until(async () => (await onPhone(w)).length === 6, "the server's days");
    assert.equal(asked(w), 1);
    w.setFocused(false);
    await screen.still();
    w.setFocused(true);
    await screen.still();
    appIs(w, "active");
    await screen.still();
    assert.equal(asked(w), 1);
    W.clock.now += 61_000;
    serverHas(w, "2027-03-09");
    appIs(w, "active");
    await screen.shown((drawn) => rowIn(drawn)?.lines[0].startsWith("7 "), "a day of another phone");
    assert.equal(asked(w), 2);
    await mark(w);
    await screen.shown((drawn) => rowIn(drawn)?.lines[0].startsWith("8 "), "the mark");
    assert.equal(asked(w), 2);
    screen.close();
  });

  await test("the Friends chip and the rest of the app show nothing of it: the row is under Completed alone", () => {
    const users = [];
    const walk = (dir) => {
      for (const file of fs.readdirSync(path.join(REPO, dir), { withFileTypes: true })) {
        if (file.isDirectory()) walk(`${dir}/${file.name}`);
        else if (/bible\.year\b|bibleYear\b|YearRow|useBibleYear/.test(read(`${dir}/${file.name}`))) users.push(`${dir}/${file.name}`);
      }
    };
    walk("src");
    assert.deepEqual(users.sort(), ["src/components/bible/YearRow.tsx", "src/components/bible/YearSheet.tsx", "src/hooks/useBibleYear.ts", "src/screens/plans/PlansScreen.tsx", "src/utils/bibleYear.ts"]);
  });
}

// ================================================================== the shipped files
async function fileChecks() {
  await test("the privacy policy names the days wherever it speaks of what is kept: the date alone, for whom, on the phone, how long, in the export and in the deletion, and that stopping a plan leaves them", () => {
    const policy = read("docs/privacy-policy.md");
    for (const line of [
      "- **Your days with the Bible.** The dates on which you spent time with the Bible in GraceHush: you kept a chapter open for a minute, marked a reading as read, or listened to a passage to the end. We keep the date and nothing else: not what you read, not for how long, not which of these it was. No one else sees them.",
      "that you reached a milestone in your days with the Bible (nothing more: not the number, not the date);",
      "Your days with the Bible (their dates alone) are kept there as well, so the count shows offline; signing out removes them from the phone.",
      "- To keep your journal, prayers, reading plans, days with the Bible, highlights and saved verses, and settings,",
      "generated content, reading plans, days with the Bible, highlights and saved verses,",
      "The dates on which you spent time with the Bible can say something about your faith too, and we treat them with the same care.",
      "We keep your days with the Bible until you delete your account.",
      "your days with the Bible (their dates) and your reading plans",
      "or when you start it. Your days with the Bible stay.",
      "your highlights and saved verses, your days with the Bible, your reading plans,",
      "our servers keep no record of which passages you listened to.",
    ]) has(policy, line, "the policy");
  });

  await test("only one file asks the server for the days, no file of theirs writes a log line, and nothing of them reaches a friend, a group or a notification", () => {
    const own = ["src/data/bibleDaysRemote.ts", "src/data/bibleDaysRepository.ts", "src/db/bibleDays.ts", "src/hooks/useBibleMinute.ts", "src/hooks/useBibleYear.ts", "src/utils/bibleYear.ts", "src/components/bible/YearRow.tsx", "src/components/bible/YearSheet.tsx"];
    for (const file of own) assert.ok(!/console\./.test(read(file)), file);
    const naming = [];
    const marking = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(path.join(REPO, dir), { withFileTypes: true })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(rel);
        else {
          const text = read(rel);
          if (/from\("bible_days"\)/.test(text)) naming.push(rel);
          if (/from "@\/(data\/bibleDaysRepository|data\/bibleDaysRemote|db\/bibleDays)"/.test(text)) marking.push(rel);
        }
      }
    };
    walk("src");
    assert.deepEqual(naming, ["src/data/bibleDaysRemote.ts"]);
    assert.deepEqual(marking.sort(), ["src/data/bibleDaysRepository.ts", "src/data/readingSync.ts", "src/hooks/useBibleMinute.ts", "src/hooks/useBibleYear.ts", "src/hooks/useReadingPlans.ts", "src/services/readingPlayer.ts", "src/services/verseAudio.ts"]);
    for (const dir of ["friends", "group-post", "reading-group", "register-push", "_shared/push"]) {
      for (const name of fs.readdirSync(path.join(REPO, "supabase/functions", dir))) if (name.endsWith(".ts")) assert.ok(!read(`supabase/functions/${dir}/${name}`).includes("bible_days"), `${dir}/${name}`);
    }
  });
}

(async () => {
  await dataChecks();
  await minuteChecks();
  await rowChecks();
  await fileChecks();
  finished = true;
  console.log(`bible days app: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
  process.exit(failures.length === 0 ? 0 : 1);
})();
