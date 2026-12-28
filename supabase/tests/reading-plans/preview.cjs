// A plan's page and its days before the plan starts (2026-12-26, when the owner found the page a dead end). They run the app's real
// TypeScript in Node on the journal-data world, with the real screens drawn into a plain tree by bible-marks/screens.cjs, on a stack
// kept by React Navigation's own router, so a page that asks to go, to turn into another or to come back lands where it would on a
// phone. Every check ends by asserting that nothing refused was sent and that the development log names no plan and no account.
//
//   node --no-warnings supabase/tests/reading-plans/preview.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/reading-plans/preview.cjs
//
// What a listen does when its plan starts is listen.cjs's, the rule of the three on the phone app.cjs's and in the database
// rls_selftest.sql's (247 and 248). What none of them shows is the phone.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either);
//   FAILFAST=1 stops at the first failure; TIMINGS=1 prints how long each check took.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { drawWith, inside, labelsOf, makeRig, only, openScreen, textOf, until, versesOf } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const { CommonActions, StackActions, StackRouter } = require(require.resolve("@react-navigation/routers", { paths: [REPO] }));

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
  require("node:fs").writeSync(1, `${passed} passed, stopped while running: ${running}\n`);
  process.exitCode = 1;
});
const wanted = (name) => process.env.ONLY === undefined || process.env.ONLY.split("|").some((part) => name.includes(part));

// ------------------------------------------------------------------ one check
const FORBIDDEN_IN_LOGS = /user_a|tokA|short-\d|Christmas|Grief|traditional|Words of|GEN|LUK/;
const NOW = "2026-12-26T12:00:00Z";
const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((name) => [name, name])) });
async function test(name, run, { real = [], fakes = {} } = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = Date.parse(NOW);
  const rig = makeRig();
  // The parts of the page and of the wizard whose look is not this suite's.
  Object.assign(rig.fakes, {
    "@/components/reading/ReadingPicture": {
      ...host("ReadingPicture"),
      planBanner: (plan) => plan.id,
      pacePicture: (span) => span,
      orderPicture: (order) => order,
    },
    "@/components/reading/ReminderRow": host("ReminderRow"),
    "@/components/ReminderTimePicker": { ...host("ReminderTimePicker"), openAndroidTimeDialog: () => undefined },
    "@/components/reading/StartDatePicker": { ...host("StartDatePicker"), openAndroidStartDate: () => undefined },
    "@/components/StepProgress": host("StepProgress"),
    "@/components/ChoiceChip": host("ChoiceChip"),
    "@/components/ProgressScrubber": host("ProgressScrubber"),
    ...fakes,
  });
  for (const component of real) delete rig.fakes[component];
  const w = W.makeLiveWorld({ fakes: rig.fakes });
  w.rig = rig;
  w.unhandledMoves = [];
  w.server.state.bibleBlocks = (chapter, translation, book) =>
    Array.from({ length: 60 }, (_, index) => ({ type: "verse", number: index + 1, text: `Words of ${book} ${chapter}:${index + 1}.`, poetic: false }));
  drawWith(w, rig);
  Object.assign(w.use("@react-navigation/native"), { StackActions });
  try {
    await w.signIn();
    await w.startEngine();
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(true, true);
    // Read from storage, as it is behind the splash screen before any page is drawn.
    await w.use("@/store/readingStore").useReadingStore.persist.rehydrate();
    await Promise.race([
      run(w),
      new Promise((_, reject) => {
        pendingLimit = realSetTimeout(() => reject(new Error("the check never finished: a promise was never settled")), CHECK_LIMIT_MS);
      }),
    ]);
    // What is still on its way (a plan’s file, a refresh) lands while this check’s server still answers.
    await W.settle(40);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the server or AGENTS.md refuses");
    assert.equal(unhandled, null, "an error nobody handled");
    assert.deepEqual(w.unhandledMoves, [], "a page asked the stack for a move it cannot make");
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
    if (process.env.TIMINGS) process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
  }
}

// ------------------------------------------------------------------ the stack
const SCREENS = {
  MainTabs: null,
  ReadingPlanPreview: "@/screens/reading/ReadingPlanPreviewScreen",
  ReadingDay: "@/screens/reading/ReadingDayScreen",
  ReadingPlanFind: "@/screens/reading/ReadingPlanFindScreen",
  ReadingPlanStart: "@/screens/reading/ReadingPlanStartScreen",
  ReadingPlan: null,
  NewEntry: null,
  BibleChapter: null,
};
// The root stack as React Navigation keeps it: its router answers every move. A move is sent as the library's own helpers send it, with
// the screen that asked as its source.
function makeStack(w) {
  const options = { routeNames: Object.keys(SCREENS), routeParamList: {}, routeGetIdList: {} };
  const router = StackRouter({ initialRouteName: "MainTabs" });
  let state = router.getInitialState(options);
  const open = new Map();
  function move(source, action) {
    const next = router.getStateForAction(state, { source, ...action }, options);
    // The library only warns of a move no navigator takes; here it fails the check.
    if (next === null) return void w.unhandledMoves.push(action.type);
    state = next;
    // A page whose params changed is given its new route, as the navigator gives it.
    for (const route of state.routes) open.get(route.key)?.set({ route });
  }
  const navigationOf = (key) => ({
    navigate: (name, params) => move(key, CommonActions.navigate(name, params)),
    push: (name, params) => move(key, StackActions.push(name, params)),
    replace: (name, params) => move(key, StackActions.replace(name, params)),
    setParams: (params) => move(key, CommonActions.setParams(params)),
    goBack: () => move(key, CommonActions.goBack()),
    dispatch: (action) => move(key, action),
    getState: () => state,
    isFocused: () => state.routes[state.index].key === key,
    addListener: () => () => undefined,
  });
  const top = () => state.routes[state.index];
  return {
    top,
    // Each page by its name and what it was opened with, from the bottom, without the tabs.
    pages: () => state.routes.slice(1).map(({ name, params }) => [name, params ?? null]),
    navigationOf,
    // The page on top, drawn. A page keeps its drawing until it is closed, as a screen under another stays mounted.
    show() {
      const route = top();
      const spec = SCREENS[route.name];
      assert.ok(spec, `${route.name} is not drawn here`);
      const component = Object.values(w.use(spec)).find((value) => typeof value === "function");
      const screen = openScreen(w, component, { navigation: navigationOf(route.key), route });
      open.set(route.key, screen);
      return screen;
    },
    // What the tabs would do.
    begin: (name, params) => move(state.routes[0].key, StackActions.push(name, params)),
  };
}

// ------------------------------------------------------------------ helpers
const DAY = (year, month, day) => ({ year, month, day });
const repo = (w) => w.use("@/data/readingRepository");
const copyOf = (w) => w.use("@/constants/copy").copy;
const lead = (w) => w.use("@/store/readingStore").useReadingStore.getState().leadJourneyId;
const asks = (w, name) => w.server.state.requests.filter((r) => r.path === `/functions/v1/${name}`).length;
const button = (nodes, label) => {
  const found = nodes.filter((node) => node.type === "PrimaryButton" && node.props.label === label);
  assert.ok(found.length <= 1, `${found.length} buttons say "${label}"`);
  return found[0] ?? null;
};
const buttons = (nodes) => nodes.filter((node) => node.type === "PrimaryButton").map((node) => node.props.label);
async function pressButton(screen, label) {
  const found = button(screen.draw(), label);
  assert.ok(found, `"${label}" is on the page (there are: ${buttons(screen.draw()).join(" | ")})`);
  assert.ok(!found.props.disabled && !found.props.loading, `"${label}" is not ready`);
  found.props.onPress();
  return screen.still();
}
const ticksOn = (nodes) => nodes.filter((node) => node.props?.accessibilityRole === "checkbox");
const dayRows = (nodes) => labelsOf(nodes, "Pressable").filter((label) => /^Day \d+, /.test(label));
const inScroll = (nodes, node) => {
  const page = nodes.find((other) => other.type === "ScrollView" && other.props.horizontal !== true);
  return inside(nodes, page).includes(node);
};
let clockTick = 0;
async function follow(w, planId) {
  clockTick += 1000;
  W.clock.now = Date.parse(NOW) + clockTick;
  const result = await repo(w).startReadingJourney(planId, DAY(2026, 12, 26));
  assert.equal(result.ok, true, `${planId} runs`);
  return result.data.id;
}
const THREE = ["traditional-order", "chronological-1-year", "balanced-1-year"];
async function drained(w) {
  await until(async () => (await repo(w).countPendingReadingChanges()) === 0, "every change sent", 4000);
  await W.settle(4);
}
// Christmas (12 days) opened from the tabs, its days there.
async function openPage(w, planId = "short-30") {
  const stack = makeStack(w);
  stack.begin("ReadingPlanPreview", { planId });
  const page = stack.show();
  await page.shown((nodes) => dayRows(nodes).length > 0, "the plan's days");
  return { stack, page };
}
async function openDay(w, planId = "short-30", number = 3) {
  const { stack, page } = await openPage(w, planId);
  const label = dayRows(page.draw()).find((row) => row.startsWith(`Day ${number}, `));
  await page.press(label);
  const day = stack.show();
  await day.shown((nodes) => versesOf(nodes).length > 0, "the day's passages");
  return { stack, page, day };
}

// ================================================================== the plan's page
async function pageChecks() {
  await test("the page: every day opens before the plan starts, and Start stands at the foot of the page, over nothing else, whatever the person follows", async (w) => {
    for (const planId of [...THREE, "short-01", "short-02"]) await follow(w, planId);
    const { stack, page } = await openPage(w);
    const nodes = page.draw();
    const words = copyOf(w).reading;
    assert.equal(dayRows(nodes).length, 12, "twelve days, each a button");
    const start = button(nodes, words.find.start);
    assert.ok(start && !start.props.disabled, "Start is there and ready, with five plans running");
    assert.equal(inScroll(nodes, start), false, "it stays while the page scrolls");
    assert.equal(inScroll(nodes, button(nodes, words.find.save)), true);
    assert.ok(!textOf(nodes).some((line) => /up to three|at a time/.test(line)), "and nothing says how many plans one may follow");
    await page.press(dayRows(nodes)[11]);
    assert.deepEqual(stack.pages(), [["ReadingPlanPreview", { planId: "short-30" }], ["ReadingDay", { planId: "short-30", day: 12 }]]);
    page.close();
  });

  await test("start: the button starts the plan today, once, and the plan's own page takes this one's place; the server takes it beside three whole-Bible plans", async (w) => {
    for (const planId of THREE) await follow(w, planId);
    const { stack, page } = await openPage(w);
    const before = w.analyticsCalls.length;
    await pressButton(page, copyOf(w).reading.find.start);
    await until(() => stack.top().name === "ReadingPlan", "the plan's own page");
    const journey = (await repo(w).readJourneys()).find((one) => one.planId === "short-30");
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: journey.id }]]);
    assert.equal(lead(w), journey.id, "it leads");
    assert.deepEqual(w.analyticsCalls.slice(before).map(([event, props]) => [event, props.start]), [["reading_plan_started", "today"]]);
    page.close();
    await drained(w);
    assert.deepEqual(w.server.state.readingJourneys.map((row) => row.plan_id).sort(), [...THREE, "short-30"].sort());
    assert.equal(w.use("@/store/noticeStore").useNoticeStore.getState().readingRefused, null);
  });

  await test("start: one that cannot be made says why beside the button, on the page's foot, and the page stays", async (w) => {
    const { stack, page } = await openPage(w);
    const db = w.use("@/db/readingDb");
    const real = db.listJourneys;
    db.listJourneys = async () => {
      throw new Error("the phone's database is busy");
    };
    await pressButton(page, copyOf(w).reading.find.start);
    db.listJourneys = real;
    const nodes = page.draw();
    const notice = nodes.find((node) => node.type === "NoticeBanner");
    assert.ok(notice, "a notice");
    assert.equal(inScroll(nodes, notice), false, "in sight wherever the page is");
    assert.deepEqual(stack.pages().map(([name]) => name), ["ReadingPlanPreview"]);
    notice.props.onDismiss();
    assert.equal((await page.still()).some((node) => node.type === "NoticeBanner"), false);
    assert.ok(!button(page.draw(), copyOf(w).reading.find.start).props.loading, "it can be pressed again");
    page.close();
  });

  await test("more like this: the other plans of the shelf, once each and never this one; one that runs says its day and opens its own page; another opens over this one, once for two quick taps; See all opens the shelf", async (w) => {
    const runs = await follow(w, "short-29");
    const { stack, page } = await openPage(w);
    const words = copyOf(w).reading;
    const nodes = await page.shown((drawn) => drawn.some((node) => node.type === "PlanCard" && /^Day 1 of/.test(node.props.line)), "the plan that runs");
    const shelf = nodes.filter((node) => node.type === "PlanShelf");
    assert.deepEqual(shelf.map((node) => [node.props.title, node.props.seeAllLabel]), [["More like this", "See all, Seasons"]]);
    const cards = nodes.filter((node) => node.type === "PlanCard");
    assert.deepEqual(cards.map((node) => node.props.plan.id), ["short-29", "short-31", "short-32", "short-33", "short-34"]);
    assert.deepEqual(cards.map((node) => node.props.line), ["Day 1 of 24", "7 days", "40 days", "8 days", "7 days"]);
    const [advent, newYear] = cards;
    newYear.props.onPress();
    newYear.props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingPlanPreview", { planId: "short-30" }], ["ReadingPlanPreview", { planId: "short-31" }]], "one page over this one");
    stack.navigationOf(stack.top().key).goBack();
    advent.props.onPress();
    assert.deepEqual(stack.pages().at(-1), ["ReadingPlan", { journeyId: runs }]);
    stack.navigationOf(stack.top().key).goBack();
    shelf[0].props.onSeeAll();
    assert.deepEqual(stack.pages().at(-1), ["ReadingPlanFind", { group: "seasons" }]);
    const find = stack.show();
    const chosen = (await find.shown((drawn) => drawn.some((node) => node.type === "PlanCard"), "the shelf's plans")).filter((node) => node.type === "ChoiceChip" && node.props.selected);
    assert.deepEqual(chosen.map((node) => node.props.label), [words.find.groups.seasons]);
    assert.equal(find.draw().filter((node) => node.type === "PlanCard").length, 6, "the shelf whole, this plan too");
    find.close();
    page.close();
  });

  await test("every shelf has more like this: no plan stands alone, and no plan is its own neighbour", async (w) => {
    const { SHORT_PLANS } = w.use("@/constants/readingPlans");
    for (const plan of SHORT_PLANS) {
      const others = SHORT_PLANS.filter((other) => other.group === plan.group && other.id !== plan.id);
      assert.ok(others.length >= 4, `${plan.id}: ${others.length} others`);
    }
  });
}

// ================================================================== a day before its plan starts
async function dayChecks() {
  await test("a day before its plan starts: its title, its passages whole and its voice, with nothing to tick, nothing counted and nothing sent", async (w) => {
    const { day } = await openDay(w);
    const words = copyOf(w).reading;
    const nodes = await day.still();
    assert.ok(textOf(nodes).includes(words.numbers.dayOf(3, 12)));
    assert.ok(textOf(nodes).includes("Christmas"), "the plan's name over the day");
    assert.equal(ticksOn(nodes).length, 0, "no tick");
    assert.deepEqual(buttons(nodes), [words.find.start, words.day.speakPrayer], "Start stands where Mark as complete will");
    assert.equal(nodes.some((node) => node.type === "ProgressBar"), false);
    assert.equal(textOf(nodes).includes(words.listen.ticks), false, "nothing promises a tick");
    const player = nodes.find((node) => node.type === "ReadingPlayerCard").props.day;
    assert.deepEqual([player.journeyId, player.planId, player.day, player.finished], [null, "short-30", 3, false]);
    assert.ok(player.readings.length > 0 && player.readings.every((reading) => !reading.read));
    assert.deepEqual(await repo(w).readJourneys(), []);
    assert.equal(lead(w), null, "a day looked at leads nothing");
    assert.equal(w.server.state.requests.filter((r) => r.path.startsWith("/rest/v1/reading_") && r.method !== "GET").length, 0);
    assert.deepEqual(w.analyticsCalls, []);
    assert.deepEqual(w.hapticsCalls, []);
    day.close();
  });

  await test("a minute with a day not started yet is a minute with the Bible (prompt 59)", async (w) => {
    const { day } = await openDay(w);
    const days = () => w.use("@/db/bibleDays").listBibleDays();
    await day.still();
    assert.deepEqual(await days(), []);
    await W.advance(60_000);
    await day.still();
    assert.deepEqual(await days(), ["2026-12-26"]);
    day.close();
  });

  await test("started from a day: the page stays where it is and turns into the journey's day, with its ticks, nothing asked again; the page under it is the plan's own; a listen goes on as the journey's", async (w) => {
    for (const planId of THREE) await follow(w, planId);
    const { stack, page, day } = await openDay(w);
    const words = copyOf(w).reading;
    const [bible, plan] = [asks(w, "read-bible"), asks(w, "read-plan")];
    const at = stack.top().key;
    const seen = [];
    button(day.draw(), words.find.start).props.onPress();
    for (let i = 0; i < 60; i += 1) {
      const nodes = day.draw();
      seen.push(versesOf(nodes).length > 0 && !nodes.some((node) => node.type === "Skeleton"));
      if (ticksOn(nodes).length > 0) break;
      page.draw();
      await W.settle(1);
    }
    assert.ok(seen.every(Boolean), "the words never leave the page");
    const journey = (await repo(w).readJourneys()).find((one) => one.planId === "short-30");
    await page.still();
    const nodes = await day.still();
    assert.equal(stack.top().key, at, "the same page, not another one");
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: journey.id }], ["ReadingDay", { planId: "short-30", day: 3, journeyId: journey.id }]]);
    assert.equal(ticksOn(nodes).length, nodes.find((node) => node.type === "ReadingPlayerCard").props.day.readings.length);
    assert.deepEqual(buttons(nodes), [words.day.markComplete, words.day.speakPrayer]);
    assert.equal(nodes.find((node) => node.type === "ReadingPlayerCard").props.day.journeyId, journey.id);
    assert.deepEqual([asks(w, "read-bible"), asks(w, "read-plan") - plan <= 1], [bible, true], "no passage is asked for again");
    assert.deepEqual(w.readingAudio.handovers, [["short-30", journey.id]]);
    assert.equal(lead(w), journey.id);
    // And it is that journey's day: a reading marked here is kept on it.
    await pressButton(day, words.day.markComplete);
    await until(async () => (await repo(w).readTicks(journey.id)).length > 0, "its ticks");
    assert.ok((await repo(w).readTicks(journey.id)).every((tick) => tick.day === 3));
    assert.ok(textOf(await day.still()).includes(words.day.complete));
    page.close();
    day.close();
    await drained(w);
    assert.equal(w.server.state.readingJourneys.length, 4);
  });

  await test("started on another phone while a day is open: this one becomes its journey's day too, once the server says so", async (w) => {
    const { stack, page, day } = await openDay(w);
    const id = "11111111-1111-4111-8111-111111111111";
    w.server.state.readingJourneys.push({ id, user_id: "user_a", plan_id: "short-30", starts_on: "2026-12-26", created_at: W.stamp(W.clock.now), finished_at: null, group_id: null, year_one: null });
    W.clock.now += 120_000;
    await repo(w).refreshReading({ force: true });
    await until(() => {
      page.draw();
      return ticksOn(day.draw()).length > 0;
    }, "the ticks");
    await page.still();
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: id }], ["ReadingDay", { planId: "short-30", day: 3, journeyId: id }]]);
    page.close();
    day.close();
  });

  await test("the player's card is the page's own: another plan's listen on the same day, or this plan's as a journey, is not taken for it", async (w) => {
    const { ReadingPlayerCard } = w.use("@/components/reading/ReadingPlayerCard");
    const player = w.use("@/store/readingPlayerStore").useReadingPlayerStore;
    const label = "Matthew 2:1–12";
    const day = { journeyId: null, planId: "short-30", planName: "Day 3 of 12", day: 3, finished: false, readings: [{ position: 0, label, read: false }] };
    const first = copyOf(w).reading.listen.title;
    const card = openScreen(w, ReadingPlayerCard, { day, onTouchingChange: () => undefined });
    const says = async (state) => {
      player.setState(state);
      return textOf(await card.still())[0];
    };
    assert.equal(await says({ planId: "short-02", journeyId: null, day: 3, status: "playing", label: "Psalm 56:8–13" }), first);
    assert.equal(await says({ planId: "short-30", journeyId: "a journey", label }), first);
    assert.equal(await says({ journeyId: null }), label);
    card.close();
  }, { real: ["@/components/reading/ReadingPlayerCard"] });

  await test("a plan read to its end opens as new: its days are there with nothing ticked, and Start begins it again", async (w) => {
    const first = await follow(w, "short-25");
    await w.use("@/db/readingDb").setJourneyFinished(first, new Date(W.clock.now).toISOString());
    const { day, page } = await openDay(w, "short-25", 1);
    assert.equal(ticksOn(day.draw()).length, 0);
    assert.ok(button(day.draw(), copyOf(w).reading.find.start));
    day.close();
    page.close();
  });

  await test("a day no short plan has, a plan the catalog lacks and a whole-Bible plan named alone close the page", async (w) => {
    for (const params of [{ planId: "short-30", day: 13 }, { planId: "short-99", day: 1 }, { planId: "traditional-order", day: 1 }]) {
      const stack = makeStack(w);
      stack.begin("ReadingDay", params);
      const day = stack.show();
      await until(() => {
        day.draw();
        return stack.pages().length === 0;
      }, `${params.planId} day ${params.day} closes`);
      day.close();
    }
  });
}

// ================================================================== the end of every day
async function endChecks() {
  await test("every day ends in the person's own prayer: Speak your prayer opens an entry with the microphone, Write about this reading one to write, each with the day's title and the way back; on a running, a complete and a finished plan's day too", async (w) => {
    const words = copyOf(w).reading;
    const own = (mode, title) => ["NewEntry", { mode, origin: "today", title, returnTo: "back" }];
    const { stack, page, day } = await openDay(w);
    const title = w.use("@/utils/planCalendar").dayTitle((await repo(w).loadPlanFile("short-30")).data.days[2]);
    await pressButton(day, words.day.speakPrayer);
    assert.deepEqual(stack.pages().at(-1), own("speak", title));
    stack.navigationOf(stack.top().key).goBack();
    await day.press(words.day.writeAbout);
    assert.deepEqual(stack.pages().at(-1), own("write", title));
    page.close();
    day.close();

    const running = await follow(w, "balanced-1-year");
    const open = async (journeyId, number, what) => {
      const other = makeStack(w);
      other.begin("ReadingDay", { journeyId, day: number });
      const screen = other.show();
      await screen.shown((nodes) => versesOf(nodes).length > 0, what);
      return screen;
    };
    const calendar = await open(running, 360, "a whole-Bible plan's day");
    assert.deepEqual(buttons(calendar.draw()), [words.day.markComplete, words.day.speakPrayer]);
    const drawn = calendar.draw();
    const speak = button(drawn, words.day.speakPrayer);
    assert.equal(speak.props.tone, "ghost", "one filled button at a time");
    assert.ok(drawn.indexOf(speak) < drawn.indexOf(only(drawn, words.day.writeAbout)), "speaking first");
    await pressButton(calendar, words.day.markComplete);
    await until(() => buttons(calendar.draw()).join() === words.day.speakPrayer, "the day complete");
    calendar.close();
    await w.use("@/db/readingDb").setJourneyFinished(running, new Date(W.clock.now).toISOString());
    const past = await open(running, 361, "a finished plan's day");
    assert.deepEqual(buttons(await past.still()), [words.day.speakPrayer]);
    past.close();
  });
}

// ================================================================== the plans on the Bible home, and the wizard's word on the three
async function homeChecks() {
  const plansOn = (nodes) => nodes.filter((node) => node.type === "JourneyRow").map((node) => node.props.view.plan.id);
  const openHome = async (w) => {
    const home = openScreen(w, w.use("@/screens/bible/BibleScreen").BibleScreen);
    await home.shown((nodes) => plansOn(nodes).length > 0, "the person's plans");
    return home;
  };

  await test("the home: the plan that leads, then the ones read or started last, three of them; Show all brings the rest, and nothing says how many one may follow", async (w) => {
    const words = copyOf(w).reading.home;
    const ids = {};
    for (const planId of ["traditional-order", "short-01", "short-02", "short-03", "short-04"]) ids[planId] = await follow(w, planId);
    W.clock.now += 60_000;
    await repo(w).setReadingRead(ids["short-01"], 1, 0, true);
    w.use("@/store/readingStore").useReadingStore.getState().setLead(ids["traditional-order"]);
    const home = await openHome(w);
    let nodes = await home.still();
    assert.deepEqual(plansOn(nodes), ["traditional-order", "short-01", "short-04"], "the lead, the one read last, the one started last");
    assert.ok(!textOf(nodes).some((line) => /up to three|at a time/.test(line)));
    nodes = await pressButton(home, words.showAll(5));
    assert.deepEqual(plansOn(nodes), ["traditional-order", "short-01", "short-04", "short-03", "short-02"]);
    assert.equal(button(nodes, words.showAll(5)), null);
    home.close();
  });

  await test("the home: with three plans or fewer every one is there, and there is nothing to show", async (w) => {
    for (const planId of THREE) await follow(w, planId);
    const home = await openHome(w);
    const nodes = await home.still();
    assert.equal(plansOn(nodes).length, 3);
    assert.deepEqual(buttons(nodes).filter((label) => /^Show all/.test(label)), []);
    home.close();
  });

  await test("the wizard says from its first step that three whole-Bible plans run, until it is closed; short plans running it never does", async (w) => {
    const { limit } = copyOf(w).reading.notice;
    assert.equal(limit, "You can follow up to three plans through the whole Bible at a time. To start another, stop one first.");
    const notices = (nodes) => nodes.filter((node) => node.type === "NoticeBanner").map((node) => node.props.message);
    for (const planId of ["traditional-order", "balanced-1-year", "short-01", "short-02", "short-03"]) await follow(w, planId);
    const open = async () => {
      const stack = makeStack(w);
      stack.begin("ReadingPlanStart", undefined);
      const wizard = stack.show();
      await wizard.shown((nodes) => buttons(nodes).includes(copyOf(w).reading.wizard.continue), "the first step");
      return wizard;
    };
    const free = await open();
    assert.deepEqual(notices(await free.still()), [], "two of the three, and three short ones");
    free.close();
    await follow(w, "chronological-1-year");
    const full = await open();
    const nodes = await full.shown((drawn) => notices(drawn).length > 0, "the word on the three");
    assert.deepEqual(notices(nodes), [limit]);
    nodes.find((node) => node.type === "NoticeBanner").props.onDismiss();
    assert.deepEqual(notices(await full.still()), []);
    full.close();
  });
}

// ================================================================== when a plan begins (2026-12-28, the lead): day 1, today or on a date
async function beginChecks() {
  const words = (w) => copyOf(w).reading.wizard;
  const cards = (nodes) => nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityRole === "radio");
  const card = (nodes, title) => cards(nodes).find((node) => node.props.accessibilityLabel.startsWith(title));
  const lines = (nodes, title) => textOf(inside(nodes, card(nodes, title)));
  const wheel = (nodes) => nodes.find((node) => node.type === "StartDatePicker").props;
  // The last step, with a plan chosen: how "Begin the next journey" opens it.
  async function lastStep(w, planId = "traditional-order", file = true) {
    const stack = makeStack(w);
    stack.begin("ReadingPlanStart", { planId });
    const wizard = stack.show();
    await wizard.shown((nodes) => cards(nodes).length > 0 && (!file || textOf(nodes).some((line) => /^Begin today with /.test(line))), "the last step");
    return { stack, wizard };
  }
  const started = async (w, stack) => {
    await until(() => stack.top().name === "ReadingPlan", "the plan's own page");
    const [journey] = await repo(w).readJourneys();
    assert.deepEqual(stack.pages(), [["ReadingPlan", { journeyId: journey.id }]]);
    await drained(w);
    return journey;
  };

  await test("the last step: “Start today” is chosen and begins with the plan's first day, late in December too, and “Choose a date” stands under it; nothing begins mid-way", async (w) => {
    const { stack, wizard } = await lastStep(w);
    const nodes = await wizard.still();
    assert.deepEqual(cards(nodes).map((node) => [node.props.accessibilityLabel, node.props.accessibilityState.checked]), [["Start today, chosen", true], ["Choose a date", false]]);
    assert.deepEqual(lines(nodes, "Start today"), ["Start today", "Begin today with Genesis 1."]);
    assert.deepEqual(lines(nodes, "Choose a date"), ["Choose a date", "Pick the day you’d like to begin."]);
    assert.equal(wheel(nodes).visible, false);
    await pressButton(wizard, words(w).startPlan);
    const journey = await started(w, stack);
    assert.equal(journey.startsOn, "2026-12-26");
    const { dayOn, parseIsoDate } = w.use("@/utils/planCalendar");
    const { calendarPlanById } = w.use("@/constants/readingPlans");
    assert.deepEqual(dayOn(calendarPlanById(journey.planId), parseIsoDate(journey.startsOn), DAY(2026, 12, 26), journey.yearOne), { kind: "day", day: 1 });
    assert.deepEqual(w.analyticsCalls.filter(([event]) => event === "reading_plan_started").map(([, props]) => props), [{ arrangement: "traditional", span: "1_year", start: "today" }]);
    wizard.close();
  });

  await test("“Choose a date”: the wheel opens on tomorrow with a year ahead of it; the card says the day at once and a screen reader hears it; the plan begins on that day, here and on the server", async (w) => {
    const { stack, wizard } = await lastStep(w);
    let nodes = await wizard.press("Choose a date");
    const { visible, value, first, last } = wheel(nodes);
    assert.deepEqual({ visible, value, first, last }, { visible: true, value: "2026-12-27", first: "2026-12-27", last: "2027-12-26" });
    assert.equal(lines(nodes, "Choose a date")[1], "Begin on December 27, 2026 with Genesis 1.");
    wheel(nodes).onChange("2027-01-01");
    nodes = await wizard.still();
    assert.equal(wheel(nodes).value, "2027-01-01");
    assert.equal(lines(nodes, "Choose a date")[1], "Begin on January 1, 2027 with Genesis 1.");
    assert.deepEqual([card(nodes, "Choose a date").props.accessibilityLabel, card(nodes, "Choose a date").props.accessibilityValue], ["Choose a date, chosen", { text: "January 1, 2027" }]);
    assert.deepEqual([card(nodes, "Start today").props.accessibilityState.checked, card(nodes, "Start today").props.accessibilityValue], [false, undefined]);
    wheel(nodes).onClose();
    assert.equal(wheel(await wizard.still()).visible, false);
    await pressButton(wizard, words(w).startPlan);
    const journey = await started(w, stack);
    assert.equal(journey.startsOn, "2027-01-01");
    assert.deepEqual(w.server.state.readingJourneys.map((row) => row.starts_on), ["2027-01-01"]);
    assert.deepEqual(w.analyticsCalls.filter(([event]) => event === "reading_plan_started").map(([, props]) => props.start), ["date"], "never which date");
    wizard.close();
  });

  await test("a change of mind: back to “Start today” begins today, and the day picked is there again after; a day that passed while the screen stood open is tomorrow again", async (w) => {
    const { stack, wizard } = await lastStep(w);
    let nodes = await wizard.press("Choose a date");
    wheel(nodes).onChange("2027-02-10");
    wheel(nodes).onClose();
    nodes = await wizard.press("Start today");
    assert.equal(lines(nodes, "Choose a date")[1], "Pick the day you’d like to begin.");
    nodes = await wizard.press("Choose a date");
    assert.equal(wheel(nodes).value, "2027-02-10");
    wheel(nodes).onChange("2026-12-27");
    await wizard.still();
    W.clock.now = Date.parse("2026-12-28T12:00:00Z");
    w.appState.emit("active");
    nodes = await wizard.shown((drawn) => wheel(drawn).first === "2026-12-29", "the new day");
    assert.deepEqual([wheel(nodes).value, lines(nodes, "Choose a date")[1]], ["2026-12-29", "Begin on December 29, 2026 with Genesis 1."]);
    await wizard.press("Start today");
    await pressButton(wizard, words(w).startPlan);
    assert.equal((await started(w, stack)).startsOn, "2026-12-28");
    wizard.close();
  });

  await test("without the plan's file both choices are there and say the day alone, and the plan can be started", async (w) => {
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(false, false);
    const { stack, wizard } = await lastStep(w, "balanced-2-year", false);
    let nodes = await wizard.still();
    assert.deepEqual([lines(nodes, "Start today"), lines(nodes, "Choose a date")], [["Start today"], ["Choose a date", "Pick the day you’d like to begin."]]);
    nodes = await wizard.press("Choose a date");
    wheel(nodes).onChange("2027-01-01");
    assert.equal(lines(await wizard.still(), "Choose a date")[1], "Begin on January 1, 2027.");
    await pressButton(wizard, words(w).startPlan);
    await until(() => stack.top().name === "ReadingPlan", "the plan's own page, offline too");
    assert.equal((await repo(w).readJourneys())[0].startsOn, "2027-01-01");
    wizard.close();
  });

  await test("read together: a group's plan still follows the calendar, with its own two starts and no date to pick", async (w) => {
    const { wizard } = await lastStep(w);
    await wizard.press("Choose a date");
    // A step back, to how to read; the plan's choice of a day does not go with it.
    const back = wizard.draw().find((node) => node.type === "Pressable" && node.props.accessibilityLabel === copyOf(w).reading.a11y.back);
    back.props.onPress();
    await wizard.shown((nodes) => card(nodes, words(w).together) !== undefined, "how to read");
    await wizard.press(words(w).together);
    await pressButton(wizard, words(w).continue);
    const nodes = await wizard.shown((drawn) => card(drawn, words(w).startToday) !== undefined, "the last step");
    assert.deepEqual(cards(nodes).map((node) => node.props.accessibilityLabel), ["Start today, chosen", "Start at the beginning"]);
    assert.match(lines(nodes, "Start today")[1], /^Begin with today’s reading: Genesis \d+\.$/);
    assert.equal(lines(nodes, "Start at the beginning")[1], "Begin on January 1, 2027 with Genesis 1.");
    wizard.close();
  }, { fakes: { "@/hooks/useReadingGroups": { __esModule: true, useGroupsOpen: () => true, useMyGroups: () => new Map() } } });
}

(async () => {
  await pageChecks();
  await dayChecks();
  await endChecks();
  await homeChecks();
  await beginChecks();
  finished = true;
  for (const failure of failures) console.log(`  FAIL ${failure}`);
  console.log(`a plan's page and its days: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) process.exit(1);
})();
