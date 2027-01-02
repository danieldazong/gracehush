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
    // The navigator itself, for a page that opens over any screen (services/leftAnswers.ts): no check here leaves an answer behind.
    "@/navigation/navigationRef": { __esModule: true, navigationRef: { isReady: () => false } },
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
  // This suite is the short plans', which wait for a later version (2026-12-28).
  w.use("@/constants/app").SHORT_PLANS_OFFERED = true;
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
  ReadingGroup: null,
  ReadingGroupCreate: null,
  ReadingGroupJoin: null,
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

  await test("while the short plans are not offered, the page of one that was read before leads to no other", async (w) => {
    w.use("@/constants/app").SHORT_PLANS_OFFERED = false;
    const { page } = await openPage(w);
    const nodes = await page.still();
    assert.deepEqual([dayRows(nodes).length, nodes.filter((node) => ["PlanShelf", "PlanCard"].includes(node.type))], [12, []]);
    assert.ok(button(nodes, copyOf(w).reading.find.start), "it can still be read again");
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
    // The card is set in the page, in the theme's colours (2027-01-01): the same classes in both themes, which turn dark by themselves,
    // and what it colours by hand from the theme's list.
    const seen = (nodes) => ({
      card: nodes.find((node) => node.type === "View").props.className,
      words: [...new Set(nodes.filter((node) => node.type === "Text").map((node) => /\btext-(?:white(?:\/\d+)?|plum-deep|plum|mauve)(?= |$)/.exec(node.props.className)[0]))],
      icons: [...new Set(nodes.filter((node) => node.type === "Icon").map((node) => node.props.color))],
      line: nodes.filter((node) => node.type === "ProgressScrubber").map((node) => [node.props.color, node.props.trackColor]),
    });
    const LIGHT = { card: "card gap-3 p-4", words: ["text-plum-deep", "text-mauve", "text-plum"], icons: ["#5B3A5E", "#FFFFFF"], line: [["#5B3A5E", undefined]] };
    assert.deepEqual(seen(await card.still()), LIGHT);
    w.use("@/store/appearanceStore").useAppearanceStore.getState().setScheme("dark");
    assert.deepEqual(seen(await card.still()), { ...LIGHT, icons: ["#DDB9E0", "#FFFFFF"], line: [["#DDB9E0", undefined]] });
    card.close();
  }, { real: ["@/components/reading/ReadingPlayerCard"] });

  await test("a day's header has the Bible tab's own controls (2026-12-28): the search, the highlights, and the translation, whose change is the words', each passage read again, and is this day's listen's too, never another's (at its very start, the day's start); an answer in the old one that comes late is not shown", async (w) => {
    w.server.state.bibleBlocks = (chapter, translation, book) => [{ type: "verse", number: 1, text: `${translation} ${book} ${chapter}.`, poetic: false }];
    w.use("@/store/bibleStore").useBibleStore.getState().setOffered(["BSB", "KJV", "WEB", "ASV"]);
    const id = await follow(w, "traditional-order");
    const stack = makeStack(w);
    stack.begin("ReadingDay", { journeyId: id, day: 1 });
    const day = stack.show();
    const inside1 = (code) => (nodes) => versesOf(nodes).length > 0 && versesOf(nodes).every((node) => node.props.accessibilityLabel.includes(`${code} GEN`));
    let nodes = await day.shown(inside1("BSB"), "the day");
    const header = labelsOf(nodes, "Pressable").slice(0, 5);
    assert.deepEqual(header, ["Back", "Bible translation, Berean Standard Bible", "Search the Bible", "Highlights and saved verses", "Reading settings"]);
    // The day is a page of the Bible: it follows the reader's settings (2026-12-28) and the app's theme (2027-01-01), from its header
    // to its last link. Its classes are the theme's own, the same in both; what it colours by hand is the theme's.
    const reader = w.use("@/store/readerStore").useReaderStore;
    const theme = w.use("@/store/appearanceStore").useAppearanceStore;
    const flatStyle = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
    const classOf = (all, line) => all.find((node) => node.type === "Text" && inside(all, node).some((inner) => inner.type === "text" && inner.text === line))?.props.className ?? "";
    const pageOf = (all) => [all.find((node) => node.type === "View" && /^border-b /.test(node.props.className ?? "")).props.className, all.filter((node) => node.type === "StatusBar").length, /\btext-(white|plum-deep)\b/.exec(classOf(all, "Day 1 of 365"))[1], /\btext-(white|ink)\b/.exec(inside(all, versesOf(all)[0]).find((node) => node.type === "Text").props.className)[1], flatStyle(all.find((node) => node.type === "SafeAreaView").props.style).backgroundColor];
    assert.deepEqual(pageOf(nodes), ["border-b border-petal bg-linen", 0, "plum-deep", "ink", "#FBF7F2"]);
    const buttonsOf = (all) => all.filter((node) => node.type === "PrimaryButton").map((node) => [node.props.label, Object.hasOwn(node.props, "dark")]);
    assert.deepEqual(buttonsOf(nodes), [["Mark as complete", false], ["Speak your prayer", false]], "a button follows the theme by itself: nobody tells it");
    theme.getState().setScheme("dark");
    reader.getState().stepTextSize(1);
    nodes = await day.still();
    assert.deepEqual(pageOf(nodes), ["border-b border-petal bg-linen", 0, "plum-deep", "ink", "#000000"]);
    assert.equal(inside(nodes, versesOf(nodes)[0]).find((node) => node.type === "Text").props.style.flat(Infinity).find(Boolean).fontSize, 19);
    for (const line of ["Traditional order · 1 year", "Read the whole chapter", "Write about this instead"]) {
      const cls = classOf(nodes, line);
      if (cls !== "") assert.ok(!/text-(white|rose)\b|bg-night/.test(cls), `${line}: ${cls}`);
    }
    theme.getState().setScheme("light");
    reader.getState().stepTextSize(-1);
    nodes = await day.still();
    // With the gear the title has less room: on a narrow phone it may take a second line, so it is never cut.
    const titleOf = (all) => all.find((node) => node.type === "Text" && node.props.accessibilityRole === "header" && node.props.adjustsFontSizeToFit === true).props.numberOfLines;
    assert.equal(titleOf(nodes), 1);
    const wide = w.rig.window;
    // The screen is drawn again when something of its own changes: the theme, there and back.
    const redrawn = async () => {
      theme.getState().setScheme("dark");
      await day.still();
      theme.getState().setScheme("light");
      return day.still();
    };
    w.rig.window = { ...wide, width: 320 };
    assert.equal(titleOf(await redrawn()), 2, "two lines at 320");
    w.rig.window = wide;
    nodes = await redrawn();
    assert.equal(titleOf(nodes), 1);
    assert.ok(textOf(nodes).includes("Traditional order · 1 year") && textOf(nodes).includes("Day 1 of 365"));
    await day.press("Search the Bible");
    await day.press("Highlights and saved verses");
    assert.deepEqual(w.rig.navigated, [["BibleSearch"], ["BibleMarks"]]);
    const player = w.use("@/store/readingPlayerStore").useReadingPlayerStore;
    const choose = async (name) => {
      await day.press(labelsOf(day.draw(), "Pressable").find((label) => label.startsWith("Bible translation, ")));
      day.draw().find((node) => node.type === "Pressable" && node.props.accessibilityRole === "radio" && node.props.accessibilityLabel.startsWith(name)).props.onPress();
      return day.still();
    };
    player.setState({ planId: "traditional-order", journeyId: id, day: 2, status: "playing" });
    await choose("King James Version");
    assert.equal(w.readingAudio.stops, 0, "another day's listen goes on");
    nodes = await day.shown(inside1("KJV"), "the day in the KJV");
    assert.ok(textOf(nodes).includes("King James Version"));
    // This day's listen, in the KJV as the page is; nothing of it is in the player yet.
    w.readingAudio.translation = "KJV";
    player.setState({ planId: "traditional-order", journeyId: id, day: 1, position: 0, status: "playing" });
    // The WEB is slow: the person has gone on to the ASV, and reads it, by the time the WEB's answer comes.
    let answer;
    w.server.state.gate = new Promise((resolve) => (answer = resolve));
    await choose("World English Bible");
    assert.equal(w.readingAudio.stops, 0, "the voice reads on while the new words come");
    assert.ok(inside1("KJV")(day.draw()), "the words stay until the new ones come");
    w.server.state.gate = null;
    await choose("American Standard Version");
    await day.shown(inside1("ASV"), "the day in the ASV");
    await day.still();
    assert.deepEqual([w.readingAudio.stops, w.readingAudio.starts.length, w.readingAudio.starts.at(-1)?.from.part, w.readingAudio.starts.at(-1)?.from.before, w.readingAudio.starts.at(-1)?.from.translation], [0, 1, 1, 0, "ASV"], "a listen that had not begun begins the day in the new words");
    assert.deepEqual(w.readingAudio.brought, [["ASV", 0, 1]], "never a part in the WEB, whose words never came to the page");
    answer();
    await W.settle(30);
    assert.ok(inside1("ASV")(await day.still()), "the late answer in the WEB is not shown");
    assert.equal(w.use("@/data/journalRepository").getKnownBibleTranslation(), "ASV", "the person's setting, for the Bible tab too");
    day.close();
  });

  // 2026-12-29, the lead: a new translation goes on from the place the one before stopped at.
  await test("another translation takes a day's voice along: once the reading heard has its new words the listen begins again in them at the verse it was at, in the part of the new sound that holds it, playing or in silence as it was; and the page is put back as far down its words as it was while they come", async (w) => {
    const { readingParts, verseAt, placeOf } = w.use("@/utils/readingParts");
    const wordsOf = (translation, book, chapter) =>
      Array.from({ length: 40 }, (_, at) => ({ type: "verse", number: at + 1, text: `${translation} ${book} ${chapter}:${at + 1}, words that go on for a while so that a chapter is several parts${translation === "KJV" ? ", and longer still in this one, as an older tongue taketh more room" : ""}.`, poetic: false }));
    w.server.state.bibleBlocks = (chapter, translation, book) => wordsOf(translation, book, chapter);
    w.use("@/store/bibleStore").useBibleStore.getState().setOffered(["BSB", "KJV", "WEB", "ASV"]);
    const id = await follow(w, "traditional-order");
    const stack = makeStack(w);
    stack.begin("ReadingDay", { journeyId: id, day: 1 });
    const day = stack.show();
    const inWords = (code) => (nodes) => versesOf(nodes).length > 0 && versesOf(nodes).every((node) => node.props.accessibilityLabel.includes(`${code} GEN`));
    await day.shown(inWords("BSB"), "the day");
    const choose = async (name) => {
      await day.press(labelsOf(day.draw(), "Pressable").find((label) => label.startsWith("Bible translation, ")));
      day.draw().find((node) => node.type === "Pressable" && node.props.accessibilityRole === "radio" && node.props.accessibilityLabel.startsWith(name)).props.onPress();
      return day.still();
    };
    const page = () => day.draw().find((node) => node.type === "ScrollView" && node.props.horizontal !== true);
    // The day's one reading.
    const place = { book: "GEN", chapter: 1, verses: null };
    const [bsb, kjv] = ["BSB", "KJV"].map((code) => readingParts(wordsOf(code, "GEN", 1), place));
    assert.ok(bsb.length >= 3 && JSON.stringify(bsb) !== JSON.stringify(kjv));
    const player = w.use("@/store/readingPlayerStore").useReadingPlayerStore;
    const hears = { planId: "traditional-order", journeyId: id, day: 1, position: 0, label: "Genesis 1", readingIndex: 0, readingCount: 1, status: "playing", positionMs: 50_000, durationMs: 300_000 };
    w.readingAudio.translation = "BSB";
    player.setState(hears);
    w.readingAudio.point = { position: 0, part: 2, at: 0.4 };
    w.readingAudio.starts.length = 0;
    page().props.onContentSizeChange(390, 6000);
    page().props.onScroll({ nativeEvent: { contentOffset: { y: 1500 } } });
    await day.still();
    w.rig.scrolls.length = 0;
    await choose("King James Version");
    await day.shown(inWords("KJV"), "the day in the KJV");
    await day.still();
    const { starts } = w.readingAudio;
    assert.deepEqual(w.readingAudio.brought, [["KJV", 0, placeOf(kjv, verseAt(bsb, 2, 0.4)).part]], "its part was brought to the phone first");
    assert.deepEqual(starts.at(-1).from, { position: 0, ...placeOf(kjv, verseAt(bsb, 2, 0.4)), translation: "KJV", paused: false });
    assert.deepEqual([starts.length, starts.at(-1).planId, starts.at(-1).journeyId, starts.at(-1).day, w.readingAudio.stops], [1, "traditional-order", id, 1, 0]);
    page().props.onContentSizeChange(390, 6600);
    assert.deepEqual(w.rig.scrolls.at(-1), { y: 1650, animated: false }, "as far down its words as it was");
    // Paused: loaded at its place in silence.
    player.setState({ ...hears, status: "paused" });
    w.readingAudio.point = { position: 0, part: 1, at: 0.8 };
    await day.still();
    await choose("Berean Standard Bible");
    await day.shown(inWords("BSB"), "back in the BSB");
    assert.deepEqual(starts.at(-1).from, { position: 0, ...placeOf(bsb, verseAt(kjv, 1, 0.8)), translation: "BSB", paused: true });
    assert.deepEqual([starts.length, w.readingAudio.stops], [2, 0]);
    // A day that ended is nobody's to take along.
    player.setState({ ...hears, status: "done" });
    await day.still();
    await choose("World English Bible");
    await day.shown(inWords("WEB"), "the WEB");
    assert.deepEqual([starts.length, w.readingAudio.stops], [2, 0]);
    // The new words of the reading heard cannot be had: the voice, which read the old ones, stops.
    w.readingAudio.translation = "WEB";
    player.setState(hears);
    w.readingAudio.point = { position: 0, part: 1, at: 0.5 };
    await day.still();
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(false, false);
    await choose("American Standard Version");
    await day.shown((nodes) => textOf(nodes).includes(copyOf(w).reading.state.offlinePassage), "no connection");
    assert.deepEqual([starts.length, w.readingAudio.stops], [2, 1]);
  });

  // 2026-12-29, the lead: the page scrolls by itself as the voice reads.
  await test("a day's page moves with the voice that reads it: a verse stands where its reading, its passage and the verse itself say, and the page is moved to keep the line read a share of its window down; a finger on it stops the moving, and so does another day's listen", async (w) => {
    const { readingParts, spotAt } = w.use("@/utils/readingParts");
    const wordsOf = (translation, book, chapter) =>
      Array.from({ length: 40 }, (_, at) => ({ type: "verse", number: at + 1, text: `${translation} ${book} ${chapter}:${at + 1}, words that go on for a while so that a chapter is several parts.`, poetic: false }));
    w.server.state.bibleBlocks = (chapter, translation, book) => wordsOf(translation, book, chapter);
    // The rig lays a reading out 2,000 down the page, its passage 60 down the reading and verse 7 700 down the passage; every
    // view is 180 tall.
    w.rig.yOf = (node) => {
      const verse = /^Verse (\d+)[.,]/.exec(node.props?.accessibilityLabel ?? "");
      if (verse !== null) return Number(verse[1]) * 100;
      return node.props?.className === "mt-6" ? 2_000 : node.props?.className === "mt-2" ? 60 : 0;
    };
    const id = await follow(w, "traditional-order");
    const stack = makeStack(w);
    stack.begin("ReadingDay", { journeyId: id, day: 1 });
    const day = stack.show();
    await day.shown((nodes) => versesOf(nodes).length > 0, "the day");
    const page = () => day.draw().find((node) => node.type === "ScrollView" && node.props.horizontal !== true);
    page().props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 600 } } });
    page().props.onContentSizeChange(390, 9_000);
    const player = w.use("@/store/readingPlayerStore").useReadingPlayerStore;
    const hears = { planId: "traditional-order", journeyId: id, day: 1, position: 0, label: "Genesis 1", readingIndex: 0, readingCount: 1, status: "playing", isBuffering: false, positionMs: 50_000, durationMs: 300_000 };
    w.readingAudio.translation = "BSB";
    player.setState(hears);
    w.readingAudio.point = { position: 0, part: 3, at: 0.5 };
    await day.still();
    w.rig.scrolls.length = 0;
    await W.advance(100);
    const { verse, into } = spotAt(readingParts(wordsOf("BSB", "GEN", 1), { book: "GEN", chapter: 1, verses: null }), 3, 0.5);
    assert.deepEqual(w.rig.scrolls, [{ y: 2_000 + 60 + verse * 100 + into * 180 - 600 * 0.3, animated: true }]);
    // A finger on the page.
    page().props.onScrollBeginDrag();
    w.readingAudio.point = { position: 0, part: 3, at: 0.9 };
    await W.advance(3_000);
    assert.equal(w.rig.scrolls.length, 1);
    page().props.onScrollEndDrag();
    // Another day's listen is not this page's.
    player.setState({ ...hears, day: 2 });
    await day.still();
    await W.advance(8_000);
    assert.equal(w.rig.scrolls.length, 1);
  });

  await test("a day's player floats once its own card has scrolled away (2026-12-28): one play button that starts the day from anywhere on the page; while the day is heard, its capsule; back at the top, and while a verse is selected, it is gone; the page ends above it", async (w) => {
    const id = await follow(w, "traditional-order");
    const stack = makeStack(w);
    stack.begin("ReadingDay", { journeyId: id, day: 1 });
    const day = stack.show();
    await day.shown((nodes) => versesOf(nodes).length > 0, "the day");
    const controls = (nodes) => labelsOf(nodes.filter((node) => node.at.includes("/FloatingPlayer/")), "Pressable");
    const page = () => day.draw().find((node) => node.type === "ScrollView" && node.props.horizontal !== true);
    const scrolledTo = (y) => {
      page().props.onScroll({ nativeEvent: { contentOffset: { y } } });
      return day.still();
    };
    assert.deepEqual(controls(await day.still()), [], "at the top the card itself is there");
    assert.equal(page().props.contentContainerStyle.paddingBottom, 34 + 36 + 76);
    // The bench lays the card out from 900 to 1080.
    assert.deepEqual(controls(await scrolledTo(1080)), [], "its last line is still on the page");
    assert.deepEqual(controls(await scrolledTo(1081)), ["Play the day’s readings"]);
    await day.press("Play the day’s readings");
    assert.deepEqual(w.readingAudio.starts.map((heard) => [heard.planId, heard.journeyId, heard.day, heard.readings.length]), [["traditional-order", id, 1, 1]]);
    const player = w.use("@/store/readingPlayerStore").useReadingPlayerStore;
    const hears = { planId: "traditional-order", journeyId: id, day: 1, position: 0, label: "Genesis 1", readingIndex: 0, readingCount: 1, status: "playing", positionMs: 5_000, durationMs: 60_000 };
    player.setState(hears);
    assert.deepEqual(controls(await day.still()), ["Previous reading", "Pause", "Speed, 1×", "Next reading"]);
    // The day's own ends stop its two arrows (2026-12-30: the one back): a plan's day leads nowhere else.
    const dimmed = (nodes) => ["Previous reading", "Next reading"].map((label) => nodes.find((node) => node.at.includes("/FloatingPlayer/") && node.type === "Pressable" && node.props.accessibilityLabel === label).props.disabled);
    assert.deepEqual(dimmed(day.draw()), [true, true], "a day of one reading");
    player.setState({ ...hears, readingIndex: 1, readingCount: 3 });
    assert.deepEqual(dimmed(await day.still()), [false, false]);
    for (const label of ["Previous reading", "Next reading"]) day.draw().find((node) => node.at.includes("/FloatingPlayer/") && node.type === "Pressable" && node.props.accessibilityLabel === label).props.onPress();
    assert.deepEqual(w.readingAudio.pressed.splice(0).map(([name]) => name), ["previousReading", "nextReading"]);
    player.setState(hears);
    await day.still();
    for (const other of [{ day: 2 }, { journeyId: "another" }, { planId: "bible" }]) {
      player.setState({ ...hears, ...other });
      assert.deepEqual(controls(await day.still()), ["Play the day’s readings"], JSON.stringify(other));
    }
    player.setState(hears);
    assert.deepEqual(controls(await day.tap(1)), [], "the selection's bar has the foot");
    assert.deepEqual(controls(await day.press("Clear selection")), ["Previous reading", "Pause", "Speed, 1×", "Next reading"]);
    assert.deepEqual(controls(await scrolledTo(0)), [], "back at the card");
    day.close();
  });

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

// ================================================================== My plans, and the wizard's word on the three
async function homeChecks() {
  const plansOn = (nodes) => ["ReadingHeroCard", "JourneyRow"].map((type) => nodes.filter((node) => node.type === type).map((node) => node.props.view.plan.id));
  const openMyPlans = async (w) => {
    const tab = openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen);
    await tab.shown((nodes) => plansOn(nodes)[0].length > 0, "the person's plans");
    return tab;
  };

  await test("My plans: the plan that leads is the hero, every other one stands under it, the one read or started last first, and nothing says how many one may follow", async (w) => {
    const words = copyOf(w).reading.home;
    const ids = {};
    for (const planId of ["traditional-order", "short-01", "short-02", "short-03", "short-04"]) ids[planId] = await follow(w, planId);
    W.clock.now += 60_000;
    await repo(w).setReadingRead(ids["short-01"], 1, 0, true);
    w.use("@/store/readingStore").useReadingStore.getState().setLead(ids["traditional-order"]);
    const tab = await openMyPlans(w);
    const nodes = await tab.still();
    assert.deepEqual(plansOn(nodes), [["traditional-order"], ["short-01", "short-04", "short-03", "short-02"]], "the lead; then the one read last, and the ones started last");
    assert.ok(textOf(nodes).includes(words.otherPlans));
    assert.ok(!textOf(nodes).some((line) => /up to three|at a time/.test(line)));
    tab.close();
  });

  await test("My plans: one plan alone is the hero, with no list and no heading under it", async (w) => {
    await follow(w, THREE[0]);
    const tab = await openMyPlans(w);
    const nodes = await tab.still();
    assert.deepEqual(plansOn(nodes), [[THREE[0]], []]);
    const { otherPlans, yourPlans } = copyOf(w).reading.home;
    assert.ok(!textOf(nodes).some((line) => [otherPlans, yourPlans].includes(line)));
    tab.close();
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

  // 2026-12-28, the owner: a plan that ran could not be stopped. Since the five tabs the plan that leads stands in no list under its
  // card, and nothing on the card opened the plan's own page while today's reading waited. The card is drawn for real here.
  await test("My plans' card is the plan: its own painting, “Your plan”, its name, its pace with today's day, and today's reading; its painting and its words open the plan's own page, where a plan is stopped; the pill opens today's reading and the round button reads it aloud", async (w) => {
    const words = copyOf(w).reading;
    const id = await follow(w, "chronological-6-month");
    const tab = openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen);
    const nodes = await tab.shown((drawn) => drawn.some((node) => node.type === "HeroPill"), "the plan's card with today's reading");
    const went = () => w.rig.navigated.splice(0);
    went();
    const hero = nodes.filter((node) => /\/ReadingHeroCard[/#]/.test(node.at));
    // What it says, the plan before the day: the owner had not seen their plan in a card headed "Genesis 1-7".
    assert.equal(hero.find((node) => node.type === "ReadingHeroFrame").props.picture, "chronological-6-month", "the painting on the plan's own page");
    const said = textOf(hero);
    assert.deepEqual(said.slice(0, 3), ["Your plan", "Chronological order", "6 months · Day 1 of 181"]);
    assert.match(said[3], /^Today: Genesis \d+/);
    assert.equal(said.length, 4, "and nothing else before a day is read");
    const pressables = hero.filter((node) => node.type === "Pressable");
    // The words: one button for a screen reader, which says where it leads.
    const spoken = pressables.filter((node) => node.props.accessibilityHint === words.a11y.planHint);
    assert.deepEqual(spoken.map((node) => node.props.accessibilityRole), ["button"], "the words are a button");
    assert.match(spoken[0].props.accessibilityLabel, /^Your plan\. Chronological order · 6 months\. Day 1 of 181\. Today: Genesis \d+$/);
    spoken[0].props.onPress();
    assert.deepEqual(went(), [["ReadingPlan", { journeyId: id }]], "the words open the plan's own page");
    // The painting, for a finger: never a second element for a screen reader.
    const whole = pressables.filter((node) => node.props.accessible === false);
    assert.equal(whole.length, 1, "the card itself");
    whole[0].props.onPress();
    assert.deepEqual(went(), [["ReadingPlan", { journeyId: id }]], "the painting opens it too");
    const pill = hero.find((node) => node.type === "HeroPill").props;
    assert.deepEqual([pill.label, pill.hint], [words.home.readToday, words.a11y.heroHint]);
    pill.onPress();
    assert.deepEqual(went(), [["ReadingDay", { journeyId: id, day: 1 }]], "the pill opens today's reading");
    pressables.find((node) => node.props.accessibilityLabel === words.listen.title).props.onPress();
    assert.deepEqual(went(), [["ReadingDay", { journeyId: id, day: 1 }]], "the round button opens the day it reads");
    tab.close();
  }, { real: ["@/components/reading/ReadingHeroCard"] });

  await test("My plans' card names the plan and opens its page whatever today is: today's passages read, a plan that begins later, a plan whose file cannot be loaded, where the pill tries again", async (w) => {
    const words = copyOf(w).reading;
    const { calendarPlanById } = w.use("@/constants/readingPlans");
    const went = () => w.rig.navigated.splice(0);
    const NAMED = /^Your plan\. (?:Chronological|Traditional|Balanced) \S+ · 6 months\./;
    // Draws My plans until the card says `line`, and hands over what the card holds.
    const shown = async (line) => {
      const tab = openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen);
      const nodes = await tab.shown((drawn) => textOf(drawn).some((text) => line.test(text)), String(line));
      const hero = nodes.filter((node) => /\/ReadingHeroCard[/#]/.test(node.at));
      return { tab, said: textOf(hero), pressables: hero.filter((node) => node.type === "Pressable"), pills: hero.filter((node) => node.type === "HeroPill").map((node) => node.props) };
    };
    const stop = async (id) => {
      await repo(w).stopReadingJourney(id);
      await drained(w);
    };
    // One button, the whole card, which opens the plan.
    const wholeOpens = ({ pressables, pills }, id) => {
      assert.deepEqual(pressables.map((node) => node.props.accessibilityHint), [words.a11y.planHint], "one button");
      assert.match(pressables[0].props.accessibilityLabel, NAMED);
      assert.deepEqual(pills.map((pill) => [pill.label, pill.onPress]), [[words.state.openPlan, undefined]], "the pill is its picture");
      went();
      pressables[0].props.onPress();
      assert.deepEqual(went(), [["ReadingPlan", { journeyId: id }]]);
    };

    const read = await follow(w, "chronological-6-month");
    const { data: file } = await repo(w).loadPlanFile("chronological-6-month");
    for (const [position] of file.days[0].readings.entries()) await repo(w).setReadingRead(read, 1, position, true);
    let card = await shown(/^You’ve read today’s passages\.$/);
    assert.deepEqual(card.said, ["Your plan", "Chronological order", "6 months · Day 1 of 181", "1 of 181 days read", "1%", "You’ve read today’s passages."]);
    wholeOpens(card, read);
    card.tab.close();
    await stop(read);

    clockTick += 1000;
    W.clock.now = Date.parse(NOW) + clockTick;
    const later = await repo(w).startReadingJourney("traditional-order-6-month", DAY(2027, 1, 1));
    card = await shown(/^Your plan begins on January 1, 2027 with Genesis/);
    assert.deepEqual(card.said.slice(0, 3), ["Your plan", "Traditional order", "6 months"], "no day before the first");
    wholeOpens(card, later.data.id);
    card.tab.close();
    await stop(later.data.id);

    // No file on the phone and no connection: the plan can still be opened, so it can still be stopped.
    assert.ok(calendarPlanById("balanced-6-month"));
    const away = await follow(w, "balanced-6-month");
    await drained(w);
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(false, false);
    card = await shown(/^Connect to the internet to load this plan\.$/);
    assert.deepEqual(card.said, ["Your plan", "Balanced reading", "6 months · Day 1 of 181", "Connect to the internet to load this plan."]);
    const opens = card.pressables.filter((node) => node.props.accessibilityHint === words.a11y.planHint);
    assert.equal(opens.length, 1, "the words are the way to the plan");
    went();
    opens[0].props.onPress();
    card.pressables.find((node) => node.props.accessible === false).props.onPress();
    assert.deepEqual(went(), [["ReadingPlan", { journeyId: away }], ["ReadingPlan", { journeyId: away }]]);
    assert.deepEqual(card.pills.map((pill) => [pill.label, pill.hint]), [[words.state.tryAgain, undefined]]);
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(true, true);
    const before = asks(w, "read-plan");
    card.pills[0].onPress();
    await until(() => asks(w, "read-plan") === before + 1, "asked for again");
    assert.deepEqual(went(), [], "trying again goes nowhere");
    card.tab.close();
  }, { real: ["@/components/reading/ReadingHeroCard"] });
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
    const { dayOn, dayOneOf, parseIsoDate } = w.use("@/utils/planCalendar");
    const { calendarPlanById } = w.use("@/constants/readingPlans");
    assert.deepEqual(dayOn(calendarPlanById(journey.planId), parseIsoDate(journey.startsOn), DAY(2026, 12, 26), dayOneOf(journey)), { kind: "day", day: 1 });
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

  await test("“Start my plan” tapped twice before the screen can answer begins the plan once: one plan on the phone and on the server, one event, the plan's own page, and nothing said", async (w) => {
    const { stack, wizard } = await lastStep(w);
    const start = button(await wizard.still(), words(w).startPlan).props.onPress;
    start();
    start();
    await started(w, stack);
    await W.settle(20);
    assert.deepEqual([(await repo(w).readJourneys()).length, w.server.state.readingJourneys.length], [1, 1], "one plan");
    assert.equal(w.analyticsCalls.filter(([event]) => event === "reading_plan_started").length, 1);
    assert.equal(stack.pages().length, 1, "one page");
    assert.deepEqual((await wizard.still()).filter((node) => node.type === "NoticeBanner").map((node) => node.props.message), [], "no notice on the screen that is leaving");
    wizard.close();
  });

  // A pace pressed under Find plans (2026-12-28).
  const ORDERS = ["Traditional order", "Chronological order", "Balanced reading"];
  async function afterPace(w, span) {
    const stack = makeStack(w);
    stack.begin("ReadingPlanStart", { span });
    const wizard = stack.show();
    await wizard.shown((drawn) => ORDERS.every((title) => textOf(drawn).includes(title)), "the orders");
    return { stack, wizard };
  }
  // The orders whose plan runs at this pace: no choices, but ways to the plan.
  const followed = (nodes) => nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityLabel?.endsWith("You’re following this plan."));
  const followedNames = (nodes) => followed(nodes).map((node) => node.props.accessibilityLabel.split(".")[0]);
  const progress = (nodes) => nodes.find((node) => node.type === "StepProgress").props;
  const goBack = (w, wizard) => wizard.draw().find((node) => node.type === "Pressable" && node.props.accessibilityLabel === copyOf(w).reading.a11y.back).props.onPress();

  await test("a pace chosen under Find plans: the wizard opens at the order, its first of two steps, whose chevron closes it; the plan of that pace begins, and My plans is what the person goes back to", async (w) => {
    const chip = () => w.use("@/store/readingStore").useReadingStore.getState().plansChip;
    w.use("@/store/readingStore").useReadingStore.getState().setPlansChip("find");
    let { stack, wizard } = await afterPace(w, "3_years");
    let nodes = wizard.draw();
    assert.deepEqual(cards(nodes).map((node) => node.props.accessibilityLabel), ORDERS);
    assert.deepEqual([progress(nodes).step, progress(nodes).total, progress(nodes).label], [0, 2, "Step 1 of 2"]);
    assert.equal(button(nodes, words(w).continue).props.disabled, true, "an order is needed");
    goBack(w, wizard);
    assert.deepEqual([stack.pages(), chip()], [[], "find"], "closed, where the person was");
    wizard.close();
    ({ stack, wizard } = await afterPace(w, "3_years"));
    await wizard.press("Chronological order");
    nodes = await pressButton(wizard, words(w).continue);
    assert.equal(progress(nodes).label, "Step 2 of 2");
    goBack(w, wizard);
    nodes = await wizard.still();
    assert.deepEqual([progress(nodes).label, card(nodes, "Chronological order").props.accessibilityState.checked], ["Step 1 of 2", true], "a step back keeps the choice");
    await pressButton(wizard, words(w).continue);
    await wizard.shown((drawn) => card(drawn, words(w).startToday) !== undefined, "the last step");
    await pressButton(wizard, words(w).startPlan);
    const journey = await started(w, stack);
    assert.deepEqual([journey.planId, journey.startsOn, chip()], ["chronological-3-year", "2026-12-26", "mine"]);
    wizard.close();
  });

  await test("a pace whose order the person already follows offers the other two, one of them read to its end before, and the third says so and opens that plan; the wizard opened on no pace still begins with the pace", async (w) => {
    await w.use("@/db/readingDb").setJourneyFinished(await follow(w, "traditional-order"), "2026-12-26T09:00:00.000Z");
    const running = await follow(w, "balanced-1-year");
    const { stack: over, wizard } = await afterPace(w, "1_year");
    const taken = await wizard.shown((drawn) => followed(drawn).length > 0, "the one that runs");
    assert.deepEqual([cards(taken).map((node) => node.props.accessibilityLabel), followedNames(taken)], [["Traditional order", "Chronological order"], ["Balanced reading"]], "two choices, and one that is none");
    const [plan] = followed(taken);
    assert.deepEqual([plan.props.accessibilityRole, plan.props.accessibilityHint, plan.props.disabled], ["button", copyOf(w).reading.a11y.planHint, undefined], "never grayed");
    assert.ok(textOf(inside(taken, plan)).includes("You’re following this plan. Tap to open it."));
    plan.props.onPress();
    assert.deepEqual(over.pages(), [["ReadingPlanStart", { span: "1_year" }], ["ReadingPlan", { journeyId: running }]], "the plan's own page, over the wizard");
    wizard.close();
    const stack = makeStack(w);
    stack.begin("ReadingPlanStart", undefined);
    const whole = stack.show();
    const nodes = await whole.shown((drawn) => cards(drawn).length === 5, "the paces");
    assert.equal(progress(nodes).label, "Step 1 of 3");
    whole.close();
  });

  // 2026-12-28, the owner: a plan they had stopped was still "already followed" in the wizard.
  await test("a plan stopped on its own page, opened from the wizard, is gone at once: the sheet asks first and “Keep reading” stops nothing; after “Stop plan” the person is back in the wizard, where the order is a choice again; My plans leads with the other plan alone, and the server has let it go", async (w) => {
    const copy = copyOf(w).reading;
    await follow(w, "traditional-order-6-month");
    const stopped = await follow(w, "chronological-6-month");
    const { stack, wizard } = await afterPace(w, "6_months");
    const both = await wizard.shown((drawn) => followed(drawn).length === 2, "both run");
    assert.deepEqual(followedNames(both), ["Traditional order", "Chronological order"]);
    followed(both)[1].props.onPress();
    const { ReadingPlanScreen } = w.use("@/screens/reading/ReadingPlanScreen");
    assert.deepEqual([stack.top().name, stack.top().params], ["ReadingPlan", { journeyId: stopped }]);
    const page = openScreen(w, ReadingPlanScreen, { navigation: stack.navigationOf(stack.top().key), route: stack.top() });
    await page.shown((drawn) => labelsOf(drawn, "Pressable").includes(copy.plan.stop), "the plan's page");
    const sheet = (drawn) => drawn.find((node) => node.type === "BottomSheet");
    let nodes = await page.press(copy.plan.stop);
    assert.deepEqual(inside(nodes, sheet(nodes)).filter((node) => node.type === "PrimaryButton").map((node) => node.props.label), [copy.plan.stopConfirm, copy.plan.keepReading]);
    nodes = await pressButton(page, copy.plan.keepReading);
    assert.deepEqual([sheet(nodes), (await repo(w).readJourneys()).length], [undefined, 2], "nothing stopped");
    await page.press(copy.plan.stop);
    await pressButton(page, copy.plan.stopConfirm);
    await until(() => stack.top().name === "ReadingPlanStart", "back in the wizard");
    page.close();
    const after = await wizard.shown((drawn) => followed(drawn).length === 1, "the stopped plan can be chosen again");
    assert.deepEqual([followedNames(after), cards(after).map((node) => node.props.accessibilityLabel)], [["Traditional order"], ["Chronological order", "Balanced reading"]]);
    wizard.close();
    assert.deepEqual((await repo(w).readJourneys()).map((journey) => journey.planId), ["traditional-order-6-month"], "gone from the phone");
    const tab = openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen);
    nodes = await tab.shown((drawn) => drawn.some((node) => node.type === "ReadingHeroCard"), "the plan that is left");
    assert.deepEqual(["ReadingHeroCard", "JourneyRow"].map((type) => nodes.filter((node) => node.type === type).map((node) => node.props.view.plan.id)), [["traditional-order-6-month"], []]);
    tab.close();
    await drained(w);
    await repo(w).refreshReading(true);
    assert.deepEqual([w.server.state.readingJourneys.map((row) => row.plan_id), (await repo(w).readJourneys()).length], [["traditional-order-6-month"], 1], "and the server has let it go");
  });

  await test("an order chosen for one pace is chosen no more at a pace where that plan runs: Continue waits for another", async (w) => {
    await follow(w, "chronological-6-month");
    const stack = makeStack(w);
    stack.begin("ReadingPlanStart", undefined);
    const wizard = stack.show();
    await wizard.shown((drawn) => cards(drawn).length === 5, "the paces");
    await wizard.press("Bible in 1 year");
    await pressButton(wizard, words(w).continue);
    await wizard.press("Chronological order");
    assert.equal(button(wizard.draw(), words(w).continue).props.disabled, false);
    goBack(w, wizard);
    await wizard.shown((drawn) => cards(drawn).length === 5, "back at the paces");
    await wizard.press("Bible in 6 months");
    const nodes = await pressButton(wizard, words(w).continue);
    assert.deepEqual([followedNames(nodes), cards(nodes).map((node) => node.props.accessibilityState.checked)], [["Chronological order"], [false, false]]);
    assert.equal(button(nodes, words(w).continue).props.disabled, true, "nothing is chosen");
    wizard.close();
  });

  await test("read together: a group's plan begins as any plan does (2026-12-30), with day 1 today or on a date the person picks, and Continue takes that day to the group that is made", async (w) => {
    const { stack, wizard } = await lastStep(w);
    // A step back, to how to read.
    const back = wizard.draw().find((node) => node.type === "Pressable" && node.props.accessibilityLabel === copyOf(w).reading.a11y.back);
    back.props.onPress();
    await wizard.shown((nodes) => card(nodes, words(w).together) !== undefined, "how to read");
    await wizard.press(words(w).together);
    await pressButton(wizard, words(w).continue);
    let nodes = await wizard.shown((drawn) => card(drawn, words(w).startToday) !== undefined, "the last step");
    assert.deepEqual(cards(nodes).map((node) => node.props.accessibilityLabel), ["Start today, chosen", "Choose a date"]);
    assert.equal(lines(nodes, "Start today")[1], "Begin today with Genesis 1.", "day 1, never the calendar's day 360");
    assert.ok(!textOf(nodes).some((line) => /beginning|today’s reading/.test(line)), "the calendar's own starts are offered no more");
    assert.equal(button(nodes, words(w).continue) !== null && button(nodes, words(w).startPlan) === null, true, "Continue: the group is made on the next page");
    await pressButton(wizard, words(w).continue);
    assert.deepEqual(stack.pages().at(-1), ["ReadingGroupCreate", { planId: "traditional-order", startsOn: "2026-12-26" }]);
    assert.deepEqual(await repo(w).readJourneys(), [], "nothing starts before the group is made");
    // A date picked: the group begins on it.
    stack.navigationOf(stack.top().key).goBack();
    nodes = await wizard.press("Choose a date");
    wheel(nodes).onChange("2027-01-10");
    nodes = await wizard.still();
    assert.equal(lines(nodes, "Choose a date")[1], "Begin on January 10, 2027 with Genesis 1.");
    await pressButton(wizard, words(w).continue);
    assert.deepEqual(stack.pages().at(-1), ["ReadingGroupCreate", { planId: "traditional-order", startsOn: "2027-01-10" }]);
    wizard.close();
  }, { fakes: { "@/hooks/useReadingGroups": { __esModule: true, useGroupsOpen: () => true, useMyGroups: () => new Map(), useDayComments: () => null } } });
}

// ================================================================== a day's comments (2026-12-30)
async function commentChecks() {
  const GROUP = "a1b2c3d4-0000-4000-8000-00000000c0de";
  const REAL = { real: ["@/hooks/useReadingGroups"] };
  const groupsOpen = (w) => w.use("@/store/groupStore").useGroupStore.getState().setStatus(true, W.clock.now);
  const own = (mode, title) => ["NewEntry", { mode, origin: "today", title, returnTo: "back" }];
  async function openJourneyDay(w, journeyId, number) {
    const stack = makeStack(w);
    stack.begin("ReadingDay", { journeyId, day: number });
    const day = stack.show();
    await day.shown((nodes) => versesOf(nodes).length > 0, "the day's passages");
    return { stack, day };
  }
  // The person's plan is read with a group that began six days ago: on the server, and on the phone as reading-group answers it.
  async function readWithGroup(w, journeyId) {
    await drained(w);
    w.server.state.readingGroups.push({ id: GROUP, name: "Sunday Readers", plan_id: "traditional-order", starts_on: "2026-12-20", leader_id: "user_b", invite_code: "K7M2P9QX", created_at: "2026-12-20T09:00:00.000Z", members: ["user_b", "user_a"] });
    for (const [index, userId] of ["user_b", "user_a"].entries()) {
      w.server.state.groupMembers.push({ group_id: GROUP, user_id: userId, display_name: userId === "user_a" ? "Ada L." : "Ben K.", picture_url: null, joined_at: `2026-12-2${index}T09:00:00.000Z`, left_at: null, welcome_encouragement: true, finished_on: null, days_read: null });
    }
    Object.assign(w.server.state.readingJourneys.find((row) => row.id === journeyId), { group_id: GROUP, year_one: 2026, day_one: "2026-12-20" });
    const journey = await repo(w).readJourney(journeyId);
    await repo(w).keepServerJourney({ ...journey, groupId: GROUP, yearOne: 2026, dayOne: "2026-12-20" });
    const groups = w.use("@/data/groupRepository");
    await groups.refreshMyGroups(true);
    assert.deepEqual((await groups.readMyGroups()).map((group) => group.name), ["Sunday Readers"], "the group is kept on the phone");
  }
  let postNumber = 0;
  const post = (w, fields = {}) => {
    postNumber += 1;
    w.server.state.groupPosts.push({ id: `b0b0b0b0-0000-4000-8000-${String(postNumber).padStart(12, "0")}`, group_id: GROUP, user_id: "user_b", day: 7, parent_id: null, body: "A thought on the reading", created_at: `2026-12-26T0${postNumber}:00:00.000Z`, hidden_at: null, ...fields });
    return w.server.state.groupPosts.at(-1);
  };
  const sheetOf = (nodes) => nodes.find((node) => node.type === "BottomSheet");

  await test("read alone, with reading groups open: the day ends in Comment, which says the plan has no group yet and leads to one; Write about this reading stays, and nothing asks to speak", async (w) => {
    const words = copyOf(w).reading;
    groupsOpen(w);
    const id = await follow(w, "traditional-order");
    const { stack, day } = await openJourneyDay(w, id, 1);
    let nodes = await day.still();
    assert.deepEqual(buttons(nodes), [words.day.markComplete, words.day.comment], "Comment where Speak your prayer stood");
    const comment = button(nodes, words.day.comment);
    assert.deepEqual([comment.props.tone, comment.props.accessibilityHint], ["ghost", undefined], "no promise of a discussion that is not there");
    assert.ok(!textOf(nodes).some((line) => /^Shared with/.test(line)));
    assert.ok(nodes.indexOf(comment) < nodes.indexOf(only(nodes, words.day.writeAbout)), "Write about this reading under it");
    assert.equal(sheetOf(nodes), undefined);
    // The card: what a comment is, and the two ways to a group.
    nodes = await pressButton(day, words.day.comment);
    const inSheet = () => inside(day.draw(), sheetOf(day.draw()));
    assert.deepEqual(textOf(inSheet()).filter((line) => line !== "Not now"), [words.day.noGroup.title, words.day.noGroup.body]);
    assert.equal(words.day.noGroup.title, "No group for this plan yet");
    assert.deepEqual(inSheet().filter((node) => node.type === "PrimaryButton").map((node) => [node.props.label, node.props.tone ?? "default"]), [[words.day.noGroup.start, "default"], [words.day.noGroup.join, "ghost"]]);
    assert.deepEqual(labelsOf(inSheet(), "Pressable"), ["Not now"]);
    // Not now closes it; so does the veil.
    only(inSheet(), "Not now").props.onPress();
    assert.equal(sheetOf(await day.still()), undefined);
    await pressButton(day, words.day.comment);
    sheetOf(day.draw()).props.onClose();
    assert.equal(sheetOf(await day.still()), undefined);
    // Start a group: the plan's own journey goes to "Create a reading group".
    await pressButton(day, words.day.comment);
    await pressButton(day, words.day.noGroup.start);
    assert.deepEqual([stack.pages().at(-1), sheetOf(day.draw())], [["ReadingGroupCreate", { journeyId: id }], undefined]);
    stack.navigationOf(stack.top().key).goBack();
    await pressButton(day, words.day.comment);
    await pressButton(day, words.day.noGroup.join);
    assert.deepEqual([stack.pages().at(-1), sheetOf(day.draw())], [["ReadingGroupJoin", null], undefined]);
    stack.navigationOf(stack.top().key).goBack();
    // The person's own words are still one tap away, and that page can speak.
    await day.press(words.day.writeAbout);
    assert.deepEqual(stack.pages().at(-1), own("write", "Genesis 1"));
    assert.equal(w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_group_posts").length, 0, "no count is asked for a plan with no group");
    day.close();
  }, REAL);

  await test("read with a group: Comment says how many comments the day has and whom a comment is shared with, and opens the group's discussion of that very day, one read ahead too", async (w) => {
    const words = copyOf(w).reading;
    groupsOpen(w);
    const id = await follow(w, "traditional-order");
    await readWithGroup(w, id);
    // Day 7 is the group's day: two posts and a reply; a hidden post, another day's and another group's are not its comments.
    const first = post(w);
    post(w, { user_id: "user_a", parent_id: first.id });
    post(w);
    post(w, { hidden_at: "2026-12-26T09:00:00.000Z" });
    post(w, { day: 6 });
    post(w, { group_id: "a1b2c3d4-0000-4000-8000-0000000000ff" });
    // Nor those of another group the person is in, on the same day.
    w.server.state.readingGroups.push({ id: "a1b2c3d4-0000-4000-8000-0000000000aa", name: "Family", plan_id: "balanced-1-year", starts_on: "2026-12-20", leader_id: "user_b", invite_code: "M3M3M3M3", created_at: "2026-12-20T09:00:00.000Z", members: ["user_b", "user_a"] });
    post(w, { group_id: "a1b2c3d4-0000-4000-8000-0000000000aa" });
    const { stack, day } = await openJourneyDay(w, id, 7);
    let nodes = await day.shown((drawn) => button(drawn, words.day.comments(3)) !== null, "the day's three comments");
    assert.deepEqual(buttons(nodes), [words.day.markComplete, "Comments · 3"]);
    const comment = button(nodes, "Comments · 3");
    assert.deepEqual([comment.props.tone, comment.props.accessibilityHint], ["ghost", "Opens your group’s discussion of this day"]);
    assert.ok(textOf(nodes).includes("Shared with Sunday Readers"), "whom a comment is shared with, before a word is written");
    await pressButton(day, "Comments · 3");
    assert.deepEqual(stack.pages().at(-1), ["ReadingGroup", { groupId: GROUP, section: "discussion", day: 7 }]);
    assert.equal(sheetOf(day.draw()), undefined, "no card: the plan has its group");
    // Back on the page after a comment was written there: the count is asked again.
    post(w, { user_id: "user_a" });
    stack.navigationOf(stack.top().key).goBack();
    day.close();
    const again = await openJourneyDay(w, id, 7);
    await again.day.shown((drawn) => button(drawn, words.day.comments(4)) !== null, "four now");
    again.day.close();
    // A day read ahead of the group has its own thread: no comment yet, and the button opens that day.
    const ahead = await openJourneyDay(w, id, 9);
    nodes = await ahead.day.still();
    assert.deepEqual(buttons(nodes), [words.day.markComplete, words.day.comment], "no count while there is none: never “Comments · 0”");
    await pressButton(ahead.day, words.day.comment);
    assert.deepEqual(ahead.stack.pages().at(-1), ["ReadingGroup", { groupId: GROUP, section: "discussion", day: 9 }]);
    ahead.day.close();
    // Only the count was read: no post's words, and never who wrote it.
    const reads = w.server.state.requests.filter((request) => request.path === "/rest/v1/reading_group_posts");
    assert.ok(reads.length >= 3 && reads.every((request) => request.method === "HEAD" && new URLSearchParams(request.search).get("select") === "id"), "a count, by the server");
  }, REAL);

  await test("the day's page counts by itself: a comment shared after the person came back to the reading is counted without leaving it, and one deleted is taken off; a comment that was not shared says why under the button until its words are taken back", async (w) => {
    const words = copyOf(w).reading;
    groupsOpen(w);
    const id = await follow(w, "traditional-order");
    await readWithGroup(w, id);
    const { day } = await openJourneyDay(w, id, 7);
    assert.deepEqual(buttons(await day.still()), [words.day.markComplete, words.day.comment]);
    // The server shares it a few seconds after the person is back here.
    const shared = post(w, { user_id: "user_a" });
    w.server.state.functions["group-post"] = { shift: () => async (call) => (call.body.action === "delete" ? W.json(200, { ok: true }) : W.json(200, { post: { id: shared.id, groupId: GROUP, userId: "user_a", day: 7, parentId: null, body: shared.body, createdAt: shared.created_at } })) };
    const groups = w.use("@/data/groupRepository");
    assert.equal((await groups.sendPost(GROUP, 7, shared.body, null)).kind, "ok");
    await day.shown((nodes) => button(nodes, words.day.comments(1)) !== null, "counted, with the page still in front");
    w.server.state.groupPosts = w.server.state.groupPosts.filter((row) => row !== shared);
    assert.equal((await groups.deletePost(shared.id)).kind, "ok");
    await day.shown((nodes) => button(nodes, words.day.comment) !== null, "and taken off");
    // One that was not shared: its line stands where "Shared with" stood, on its own day alone.
    const { useLeftAnswerStore } = w.use("@/store/leftAnswerStore");
    const refused = copyOf(w).groups.post.refused;
    const waits = { groupId: GROUP, day: 7, words: "Words", replyTo: null, line: refused };
    useLeftAnswerStore.getState().leavePost(waits);
    let nodes = await day.still();
    assert.deepEqual([textOf(nodes).includes(refused), textOf(nodes).includes("Shared with Sunday Readers")], [true, false]);
    const other = await openJourneyDay(w, id, 6);
    assert.deepEqual([textOf(await other.day.still()).includes(refused), textOf(other.day.draw()).includes("Shared with Sunday Readers")], [false, true]);
    other.day.close();
    useLeftAnswerStore.getState().dropPost(waits);
    nodes = await day.still();
    assert.deepEqual([textOf(nodes).includes(refused), textOf(nodes).includes("Shared with Sunday Readers")], [false, true]);
    // After a heavy moment nothing is said here.
    useLeftAnswerStore.getState().leavePost({ ...waits, line: null });
    assert.ok(textOf(await day.still()).includes("Shared with Sunday Readers"));
    day.close();
  }, REAL);

  // 2026-12-31 (the lead): a plan read with a group has no page of its own any more. Its group's Today is that page, with the
  // group's day and the earlier readings from the day the member joined (supabase/tests/reading-groups/page.cjs), and every way to
  // the plan opens the group: here the wizard's.
  await test("an order whose plan is read with a group opens the group over the wizard, with no part of it named; one whose plan is read alone opens the plan's own page", async (w) => {
    groupsOpen(w);
    const id = await follow(w, "traditional-order");
    const alone = await follow(w, "chronological-1-year");
    await readWithGroup(w, id);
    const stack = makeStack(w);
    stack.begin("ReadingPlanStart", { span: "1_year" });
    const wizard = stack.show();
    const followed = (nodes) => nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityLabel?.endsWith("You’re following this plan."));
    const both = await wizard.shown((drawn) => followed(drawn).length === 2, "both run");
    assert.deepEqual(followed(both).map((node) => node.props.accessibilityLabel.split(".")[0]), ["Traditional order", "Chronological order"]);
    followed(both)[0].props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingPlanStart", { span: "1_year" }], ["ReadingGroup", { groupId: GROUP }]], "the group, over the wizard");
    stack.navigationOf(stack.top().key).goBack();
    followed(both)[1].props.onPress();
    assert.deepEqual(stack.pages(), [["ReadingPlanStart", { span: "1_year" }], ["ReadingPlan", { journeyId: alone }]], "read alone: its own page");
    wizard.close();
  }, REAL);

  await test("before joining a group, someone who reads its plan on their own is told that the plan will follow the group's days and that what they read stays read; nobody else is told anything of the kind", async (w) => {
    const c = copyOf(w);
    const group = { name: "Sunday Readers", planId: "traditional-order", members: 3, groupId: null, leaderName: null, description: null, joinRule: "invite", request: null };
    w.server.state.functions["reading-group"] = { shift: () => async (call) => (call.body.action === "preview" ? W.json(200, group) : W.json(200, { enabled: true, discoverable: false })) };
    groupsOpen(w);
    const { ReadingGroupJoinScreen } = w.use("@/screens/reading/ReadingGroupJoinScreen");
    const open = async () => {
      const screen = openScreen(w, ReadingGroupJoinScreen, { route: { params: { code: "K7M2P9QX" } } });
      await screen.shown((nodes) => textOf(nodes).includes("Sunday Readers"), "the invitation");
      return screen;
    };
    let screen = await open();
    assert.equal(textOf(screen.draw()).includes(c.groups.join.ownPlan), false, "not to someone who follows no plan");
    screen.close();
    await follow(w, "balanced-1-year");
    screen = await open();
    assert.equal(textOf(screen.draw()).includes(c.groups.join.ownPlan), false, "another plan is no matter of this group's");
    screen.close();
    const own = await follow(w, "traditional-order");
    screen = await open();
    const said = textOf(await screen.still());
    assert.equal(c.groups.join.ownPlan, "You already read this plan on your own. When you join, your plan follows the group’s days. What you’ve read stays read.");
    assert.equal(said.indexOf(c.groups.join.ownPlan), said.indexOf(c.groups.join.sharing) + 1, "right under what members will see, over the name and the button");
    assert.deepEqual(screen.draw().filter((node) => node.type === "PrimaryButton").map((node) => node.props.label), [c.groups.join.joinGroup, c.common.notNow], "and the same one button");
    screen.close();
    // Read with another group already: the server will say so, and this line is not for them.
    const journey = await repo(w).readJourney(own);
    await repo(w).keepServerJourney({ ...journey, groupId: GROUP, yearOne: 2026, dayOne: "2026-12-20" });
    screen = await open();
    assert.equal(textOf(await screen.still()).includes(c.groups.join.ownPlan), false, "a plan read with a group is not one read alone");
    screen.close();
    await repo(w).keepServerJourney(journey);
    // A plan read to its end is no plan that runs.
    await w.use("@/db/readingDb").setJourneyFinished(own, new Date(W.clock.now).toISOString());
    screen = await open();
    assert.equal(textOf(await screen.still()).includes(c.groups.join.ownPlan), false);
    screen.close();
  }, REAL);

  await test("offline the button says Comment alone and still opens the group; with groups closed, on a short plan's day and on a finished plan's day the day ends as before, in Speak your prayer", async (w) => {
    const words = copyOf(w).reading;
    groupsOpen(w);
    const id = await follow(w, "traditional-order");
    await readWithGroup(w, id);
    post(w);
    // The day was read before, so its passages are on the phone.
    (await openJourneyDay(w, id, 7)).day.close();
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(false, false);
    const offline = await openJourneyDay(w, id, 7);
    let nodes = await offline.day.still();
    assert.deepEqual(buttons(nodes), [words.day.markComplete, words.day.comment]);
    assert.ok(textOf(nodes).includes("Shared with Sunday Readers"), "the group's name is kept on the phone");
    await pressButton(offline.day, words.day.comment);
    assert.deepEqual(offline.stack.pages().at(-1), ["ReadingGroup", { groupId: GROUP, section: "discussion", day: 7 }]);
    offline.day.close();
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(true, true);
    // A short plan has no group: its day ends in the person's own prayer.
    const short = await follow(w, "short-30");
    const shortDay = await openJourneyDay(w, short, 1);
    assert.deepEqual(buttons(await shortDay.day.still()), [words.day.markComplete, words.day.speakPrayer]);
    shortDay.day.close();
    // A finished plan's day, read with a group or not.
    await w.use("@/db/readingDb").setJourneyFinished(id, new Date(W.clock.now).toISOString());
    const past = await openJourneyDay(w, id, 7);
    assert.deepEqual(buttons(await past.day.still()), [words.day.speakPrayer]);
    past.day.close();
    // Reading groups closed (the App Store's version until its readers say yes): nothing of a group shows.
    w.use("@/store/groupStore").useGroupStore.getState().setStatus(false, W.clock.now);
    const alone = await follow(w, "balanced-1-year");
    const closed = await openJourneyDay(w, alone, 1);
    nodes = await closed.day.still();
    assert.deepEqual(buttons(nodes), [words.day.markComplete, words.day.speakPrayer]);
    assert.ok(!textOf(nodes).some((line) => /Comment|Shared with/.test(line)));
    closed.day.close();
  }, REAL);
}

// ================================================================== what a plan has read
async function progressChecks() {
  const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  // The words' colours and the bar's, on a light card or page and on a dark one.
  const LIGHT = { ink: ["text-mauve", "text-plum-deep"], bar: "plum" };
  const DARK = { ink: ["text-white/80", "text-white"], bar: "rose" };
  // What a plan has read, as one place draws it: its two lines and their colours, what a screen reader hears, and the bar's fill.
  const progressIn = (w, nodes) => {
    const part = nodes.filter((node) => /\/PlanProgress[/#]/.test(node.at));
    if (part.length === 0) return null;
    const bars = part.filter((node) => node.props?.accessibilityRole === "progressbar");
    assert.equal(bars.length, 1, "one bar");
    const fill = flat(inside(part, bars[0])[0].props.style);
    const { colors, darkColors } = w.use("@/constants/theme");
    // A fill by its name in the theme's list: the light one's, or "dark" and the dark one's.
    const named = (list) => Object.keys(list).find((name) => list[name] === fill.backgroundColor);
    const quiet = part.filter((node) => node.props?.accessibilityElementsHidden === true && node.props.importantForAccessibility === "no-hide-descendants");
    return {
      said: textOf(part),
      ink: part.filter((node) => node.type === "Text").map((node) => node.props.className.split(" ").filter((name) => /^text-(?!label|body)/.test(name)).join(" ")),
      // The bar says the count and holds the share; the two lines over it are for the eye, and are heard once, not twice.
      heard: [bars[0].props.accessibilityLabel, bars[0].props.accessibilityValue],
      once: quiet.length === 1 && textOf(inside(part, quiet[0])).length === 2,
      bar: named(colors) ?? `dark ${named(darkColors)}`,
      fill: [fill.width, fill.minWidth],
    };
  };
  const shows = (line, percent, tone) => ({
    said: [line, `${percent}%`],
    ink: tone.ink,
    bar: tone.bar,
    heard: [line, { min: 0, max: 100, now: percent }],
    once: true,
    fill: [`${percent}%`, 6],
  });
  const REAL = ["@/components/reading/ReadingHeroCard", "@/components/reading/JourneyRow", "@/components/reading/ProgressBar", "@/components/today/ReadingCard"];
  const COVER = { "@/components/reading/PlanCover": host("PlanCover") };

  await test("what a plan has read is said the same on every card and page: the days read of all the plan's days with the share of the plan beside them, over the bar; nothing before the first day is read, 1% from the first, and a day read ahead of its date counts", async (w) => {
    const words = copyOf(w).reading;
    const year = await follow(w, "traditional-order");
    const half = await follow(w, "chronological-6-month");
    w.use("@/store/readingStore").useReadingStore.getState().setLead(year);
    const files = {
      [year]: (await repo(w).loadPlanFile("traditional-order")).data,
      [half]: (await repo(w).loadPlanFile("chronological-6-month")).data,
    };
    const readDay = async (id, day) => {
      for (const [position] of files[id].days[day - 1].readings.entries()) await repo(w).setReadingRead(id, day, position, true);
    };
    const hero = (nodes) => nodes.filter((node) => /\/ReadingHeroCard[/#]/.test(node.at));
    const row = (nodes) => nodes.filter((node) => /\/JourneyRow[/#]/.test(node.at));
    const all = (nodes) => nodes;
    const { ReadingPlanScreen } = w.use("@/screens/reading/ReadingPlanScreen");
    const { ReadingDayScreen } = w.use("@/screens/reading/ReadingDayScreen");
    // The year's plan in its five places (My plans' row is the other plan's, below): the screen, the part of it that is the plan's,
    // the colours of its words there, and how the place looks once it is drawn.
    const places = {
      "My plans' card": [openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen), hero, DARK, (nodes) => textOf(hero(nodes)).includes("1 year · Day 1 of 365")],
      "Home's card": [openScreen(w, w.use("@/components/today/ReadingCard").ReadingCard), all, LIGHT, (nodes) => textOf(nodes).includes("Traditional order · 1 year · Day 1 of 365")],
      "the plan's page": [openScreen(w, ReadingPlanScreen, { route: { params: { journeyId: year } } }), all, LIGHT, (nodes) => textOf(nodes).includes("Day 1 of 365")],
      "the day's page": [openScreen(w, ReadingDayScreen, { route: { params: { journeyId: year, day: 1 } } }), all, LIGHT, (nodes) => versesOf(nodes).length > 0],
    };
    // Before a day is read: the day of the plan, and no count, no share and no bar. Never "0%".
    for (const [name, [screen, part, , drawn]] of Object.entries(places)) {
      const nodes = await screen.shown(drawn, name);
      assert.equal(progressIn(w, part(nodes)), null, `${name}: nothing before a day is read`);
      assert.ok(!textOf(nodes).some((line) => /\d%|days? read/.test(line)), `${name}: no count of what is not read`);
      assert.ok(!nodes.some((node) => node.props?.accessibilityRole === "progressbar"), `${name}: no empty bar`);
    }
    const says = async (line, percent, what) => {
      for (const [name, [screen, part, tone]] of Object.entries(places)) {
        const nodes = await screen.shown((drawn) => progressIn(w, part(drawn))?.said[0] === line, `${name}: ${what}`);
        assert.deepEqual(progressIn(w, part(nodes)), shows(line, percent, tone), name);
      }
    };
    await readDay(year, 1);
    await says("1 of 365 days read", 1, "the first day read: 1%, though it is less than one in a hundred");
    await readDay(year, 2);
    await says("2 of 365 days read", 1, "a day read ahead of its date is a day read");
    // The day stays on a line of its own, and names today's reading.
    assert.ok(textOf(places["the plan's page"][0].draw()).includes("Day 1 of 365"));
    assert.ok(textOf(hero(places["My plans' card"][0].draw())).includes("1 year · Day 1 of 365"));
    // A card that is one element for a screen reader says the count and its share in its own label.
    const spoken = (nodes) => labelsOf(nodes, "Pressable").filter((label) => label.includes("days read"));
    assert.deepEqual(spoken(hero(places["My plans' card"][0].draw())), ["Your plan. Traditional order · 1 year. Day 1 of 365. 2 of 365 days read, 1 percent. You’ve read today’s passages. Open your plan"]);
    const home = spoken(places["Home's card"][0].draw());
    assert.equal(home.length, 1);
    assert.match(home[0], /Traditional order · 1 year, Day 1 of 365\. 2 of 365 days read, 1 percent\. Open your plan$/);
    // A row of My plans: the plan's name, its day on a line of its own, then the same count, share and bar.
    const rowSays = () => {
      const drawn = row(places["My plans' card"][0].draw());
      return { said: textOf(drawn), heard: labelsOf(drawn, "Pressable"), progress: progressIn(w, drawn) };
    };
    assert.deepEqual(rowSays(), { said: ["Chronological order · 6 months", "Day 1 of 181"], heard: ["Chronological order · 6 months, Day 1 of 181"], progress: null });
    await readDay(half, 1);
    await places["My plans' card"][0].shown((drawn) => progressIn(w, row(drawn)) !== null, "the row's first day read");
    assert.deepEqual(rowSays(), {
      said: ["Chronological order · 6 months", "Day 1 of 181", "1 of 181 days read", "1%"],
      heard: ["Chronological order · 6 months, Day 1 of 181, 1 of 181 days read, 1 percent"],
      progress: shows("1 of 181 days read", 1, LIGHT),
    });
    // In the dark theme the day's page keeps its classes, and its bar is filled with the theme's own plum.
    w.use("@/store/appearanceStore").useAppearanceStore.getState().setScheme("dark");
    assert.deepEqual(progressIn(w, await places["the day's page"][0].still()), { ...shows("2 of 365 days read", 1, LIGHT), bar: "dark plumFill" });
    for (const [screen] of Object.values(places)) screen.close();
  }, { real: REAL, fakes: COVER });

  await test("a short plan's share is of all its days too, and a plan read to its end says Complete over a full bar", async (w) => {
    const id = await follow(w, "short-30");
    const { data: plan } = await repo(w).loadPlanFile("short-30");
    const { ReadingPlanScreen } = w.use("@/screens/reading/ReadingPlanScreen");
    const page = openScreen(w, ReadingPlanScreen, { route: { params: { journeyId: id } } });
    const after = async (line) => progressIn(w, await page.shown((drawn) => progressIn(w, drawn)?.said[0] === line, line));
    const readTo = async (last) => {
      for (const day of plan.days.filter((one) => one.day <= last)) await repo(w).completeReadingDay(id, day.day, day.readings.map((_, position) => position));
    };
    await readTo(1);
    assert.deepEqual(await after("1 of 12 days read"), shows("1 of 12 days read", 8, LIGHT), "rounded down: 8, not 8.3");
    await readTo(6);
    assert.deepEqual(await after("6 of 12 days read"), shows("6 of 12 days read", 50, LIGHT));
    await readTo(11);
    assert.deepEqual(await after("11 of 12 days read"), shows("11 of 12 days read", 91, LIGHT), "not 100 before the last day");
    await readTo(12);
    assert.deepEqual(await after("Complete"), shows("Complete", 100, LIGHT));
    page.close();
  }, { real: REAL, fakes: COVER });

  await test("the bar: empty before anything is read, a round dot as soon as something is, never past its ends; a day's thin bar the same", async (w) => {
    const { ProgressBar } = w.use("@/components/reading/ProgressBar");
    const bar = (props) => {
      const screen = openScreen(w, ProgressBar, { label: "A day’s readings", ...props });
      const [track, fill] = screen.draw();
      screen.close();
      return [track.props.accessibilityValue.now, flat(fill.props.style).width, flat(fill.props.style).minWidth];
    };
    assert.deepEqual(bar({ percent: 0 }), [0, "0%", 0], "nothing read: an empty track");
    assert.deepEqual(bar({ percent: 1 }), [1, "1%", 6], "as wide as it is high: a dot, not a sliver nobody sees");
    assert.deepEqual(bar({ percent: 50, thin: true }), [50, "50%", 4], "the thin bar of a day's readings");
    assert.deepEqual([bar({ percent: 140 }), bar({ percent: -3 })], [[100, "100%", 6], [0, "0%", 0]]);
  }, { real: REAL });
}

(async () => {
  await pageChecks();
  await dayChecks();
  await endChecks();
  await homeChecks();
  await progressChecks();
  await beginChecks();
  await commentChecks();
  finished = true;
  for (const failure of failures) console.log(`  FAIL ${failure}`);
  console.log(`a plan's page and its days: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) process.exit(1);
})();
