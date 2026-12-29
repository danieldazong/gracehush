// The five tabs (2026-12-28, the lead: one place for each thing). The Bible tab is the Bible itself, the Plans tab is what a person reads
// and could read, and the verse of the day is on Today alone. The app's real TypeScript in Node on the journal-data world, with the real
// screens and the real tab bar drawn into a plain tree by bible-marks/screens.cjs, pressing their own buttons. Every check ends by
// asserting that nothing refused was sent and that the development log names no plan, no passage and no account.
//
//   node --no-warnings supabase/tests/tabs/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/tabs/app.cjs
//
// A plan's own pages and the wizard are reading-plans/preview.cjs's, "Friends" friends/app.cjs's, the count of the year
// bible-days/app.cjs's, a tapped notification notifications/run.cjs's. What none of them can show is how it looks: that is the phone's.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either); FAILFAST=1; TIMINGS=1.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { drawWith, inside, labelsOf, makeRig, only, openScreen, openToday, textOf, until, versesOf } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");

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
const FORBIDDEN_IN_LOGS = /user_a|tokA|short-\d|traditional|chronological|balanced|Words of|JHN|John|Romans|Psalm/;
const NOW = "2026-12-28T12:00:00Z";
const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((name) => [name, name])) });
async function test(name, run, { groups = false, ios = "18.7" } = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = Date.parse(NOW);
  const rig = makeRig();
  Object.assign(rig.fakes, {
    "@/components/reading/ReadingPicture": { ...host("ReadingPicture"), pacePicture: (span) => span, planBanner: (plan) => plan.id },
    "@/components/reading/ReminderRow": host("ReminderRow"),
    "@/components/ReminderTimePicker": { ...host("ReminderTimePicker"), openAndroidTimeDialog: () => undefined },
    "@/components/GlassSurface": host("GlassSurface"),
    "@/components/FloatingInputDock": host("FloatingInputDock"),
    "@/hooks/useReadingGroups": { __esModule: true, useGroupsOpen: () => groups, useMyGroups: () => new Map() },
  });
  // Today's card of the plan is the real one here, and so are the icons, on an iPhone with this iOS.
  delete rig.fakes["@/components/today/ReadingCard"];
  delete rig.fakes["@/constants/icons"];
  rig.native.Platform = { OS: "ios", Version: ios };
  // The tab bar's motion, still.
  const motion = () => ({ start: () => undefined, stop: () => undefined });
  Object.assign(rig.native.Animated, { spring: motion, sequence: motion, parallel: motion });
  Object.assign(rig.native.Easing, { quad: null });
  rig.native.StyleSheet.flatten = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  // A dialog draws what it holds while it is open.
  rig.native.Modal = ({ visible, children }) => (visible ? { type: "Modal", props: { children } } : null);
  const w = W.makeLiveWorld({ fakes: rig.fakes });
  w.rig = rig;
  w.server.state.bibleBlocks = (chapter, translation, book) =>
    Array.from({ length: 40 }, (_, index) => ({ type: "verse", number: index + 1, text: `Words of ${book} ${chapter}:${index + 1}.`, poetic: false }));
  drawWith(w, rig);
  Object.assign(w.use("@react-navigation/native"), { CommonActions: { navigate: (...args) => ({ type: "NAVIGATE", args }) } });
  try {
    await w.signIn();
    await w.startEngine();
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(true, true);
    // Read from storage, as they are behind the splash screen before any page is drawn.
    await reading(w).persist.rehydrate();
    await bible(w).persist.rehydrate();
    await Promise.race([
      run(w),
      new Promise((_, reject) => {
        pendingLimit = realSetTimeout(() => reject(new Error("the check never finished: a promise was never settled")), CHECK_LIMIT_MS);
      }),
    ]);
    await W.settle(40);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the server or AGENTS.md refuses");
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
    if (process.env.TIMINGS) process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
  }
}

// ------------------------------------------------------------------ helpers
const reading = (w) => w.use("@/store/readingStore").useReadingStore;
const bible = (w) => w.use("@/store/bibleStore").useBibleStore;
const words = (w) => w.use("@/constants/copy").copy;
const went = (w) => w.rig.navigated.splice(0);
const place = (w) => {
  const { last } = bible(w).getState();
  return last === null ? null : `${last.bookId} ${last.chapter}`;
};
// The button over a chapter: its book as the fake server names it, and its number.
const titled = (code) => `Book ${code}`;
// The chapter whose verses are on the page.
const chapterOn = (nodes) => /^Verse 1\. Words of (\S+ \d+):/.exec(versesOf(nodes)[0]?.props.accessibilityLabel ?? "")?.[1] ?? null;
const reads = (code) => (nodes) => chapterOn(nodes) === code;
const setOnline = (w, online) => {
  w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
  w.server.state.offline = !online;
};
const openTab = (w) => openScreen(w, w.use("@/screens/bible/BibleScreen").BibleScreen);
// A chapter over the tabs, whose changed params come back to it as the navigator gives them.
async function openOver(w, params) {
  const { BibleChapterScreen } = w.use("@/screens/bible/BibleChapterScreen");
  const route = { params };
  const screen = openScreen(w, BibleChapterScreen, { route });
  screen.set({
    navigation: {
      ...w.rig.navigation,
      setParams: (next) => {
        w.rig.params.push(next);
        route.params = { ...route.params, ...next };
        screen.set({ route: { params: route.params } });
      },
    },
  });
  await screen.shown((nodes) => versesOf(nodes).length > 0, "the chapter");
  return screen;
}
const backOf = (nodes) => labelsOf(nodes, "Pressable").find((label) => /^Back/.test(label)) ?? null;
// The last word the Bible tab gave the tab bar: true while its place is the verses' actions'.
const barAway = (w) => w.rig.options.at(-1)?.tabBarStyle?.display === "none";

const openPlans = async (w) => {
  const screen = openScreen(w, w.use("@/screens/plans/PlansScreen").PlansScreen);
  await screen.still();
  return screen;
};
const chipsOf = (nodes) => labelsOf(nodes.filter((node) => node.at.includes("/ChoiceChip#")), "Pressable");
const pills = (nodes) => nodes.filter((node) => node.type === "HeroPill").map((node) => node.props.label);
// The headings of the page itself.
const headings = (nodes) => nodes.filter((node) => node.type === "Text" && node.props.accessibilityRole === "header" && node.at.includes("/ScrollView")).map((node) => node.props.children);
const rowsOf = (nodes) => nodes.filter((node) => node.type === "JourneyRow").map((node) => node.props.view.plan.id);
const pacesOf = (nodes) => labelsOf(nodes.filter((node) => node.at.includes("/PaceRow#")), "Pressable");
const cardsOf = (nodes) => nodes.filter((node) => node.type === "PlanCard").map((node) => node.props);
const finishOf = (nodes) => nodes.find((node) => node.type === "FinishCard")?.props;
async function pressPill(screen, label) {
  const found = screen.draw().filter((node) => node.type === "HeroPill" && node.props.label === label);
  assert.equal(found.length, 1, `"${label}" (there are: ${pills(screen.draw()).join(" | ")})`);
  found[0].props.onPress();
  return screen.still();
}
let clockTick = 0;
async function follow(w, planId) {
  clockTick += 1000;
  W.clock.now = Date.parse(NOW) + clockTick;
  const result = await w.use("@/data/readingRepository").startReadingJourney(planId, { year: 2026, month: 12, day: 28 });
  assert.equal(result.ok, true, `${planId} runs`);
  return result.data.id;
}
async function finish(w, planId, on) {
  const id = await follow(w, planId);
  await w.use("@/db/readingDb").setJourneyFinished(id, `${on}T09:00:00.000Z`);
  return id;
}
const FIVE = ["6_months", "1_year", "2_years", "3_years", "4_years"];

// ================================================================== the Bible tab
async function bibleChecks() {
  await test("the Bible tab opens at John 1 the first time and at the person's place ever after; the next chapter, the one before and one of the picker's move it, and it has no way out but its own", async (w) => {
    let tab = openTab(w);
    let nodes = await tab.shown(reads("JHN 1"), "John 1");
    assert.equal(place(w), null, "opening it is not reading on");
    assert.equal(backOf(nodes), null, "a tab has nothing to go back to");
    only(nodes, titled("JHN 1"));
    await tab.press("Next chapter, John 2");
    await tab.shown(reads("JHN 2"), "John 2");
    assert.equal(place(w), "JHN 2");
    // The books, and back to the chapter; then a book, its chapters, back to the books.
    nodes = await tab.press(titled("JHN 2"));
    assert.equal(backOf(nodes), `Back to ${titled("JHN 2")}`);
    nodes = await tab.press(backOf(nodes));
    assert.deepEqual([chapterOn(nodes), backOf(nodes), place(w)], ["JHN 2", null, "JHN 2"]);
    await tab.press(titled("JHN 2"));
    nodes = await tab.press("Romans, 16 chapters");
    assert.equal(backOf(nodes), "Back to the books");
    assert.equal(backOf(await tab.press("Back to the books")), `Back to ${titled("JHN 2")}`);
    await tab.press("Romans, 16 chapters");
    await tab.press("Chapter 8");
    nodes = await tab.shown(reads("ROM 8"), "Romans 8");
    assert.deepEqual([place(w), backOf(nodes)], ["ROM 8", null]);
    await tab.press("Previous chapter, Romans 7");
    await tab.shown(reads("ROM 7"), "Romans 7");
    tab.close();
    tab = openTab(w);
    await tab.shown(reads("ROM 7"), "the person's place");
    assert.deepEqual(went(w), [], "none of it leaves the tab");
    // The next account's first chapter is John 1 again.
    bible(w).getState().forget();
    await tab.shown(reads("JHN 1"), "John 1 again");
    tab.close();
  });

  await test("offline the tab opens the chapter the person stopped at, from this phone; one that is not on it says so with a way to try again, and the books are still there", async (w) => {
    let tab = openTab(w);
    await tab.shown(reads("JHN 1"), "John 1");
    await tab.press("Next chapter, John 2");
    await tab.shown(reads("JHN 2"), "John 2");
    tab.close();
    setOnline(w, false);
    tab = openTab(w);
    await tab.shown(reads("JHN 2"), "John 2, from the phone");
    await tab.press("Next chapter, John 3");
    const nodes = await tab.shown((all) => all.some((node) => node.type === "PrimaryButton"), "not on this phone");
    assert.ok(textOf(nodes).includes(words(w).bible.offline));
    only(nodes, "John 3");
    setOnline(w, true);
    nodes.find((node) => node.type === "PrimaryButton").props.onPress();
    await tab.shown(reads("JHN 3"), "John 3");
    tab.close();
  });

  await test("its header: the chapter, the translation while there is a choice, then the search and the highlights; a long book name gives way and its chapter's number still shows; nothing of the plans or of the verse of the day is on the tab", async (w) => {
    bible(w).getState().setLast({ bookId: "1TH", chapter: 5 });
    const tab = openTab(w);
    let nodes = await tab.shown(reads("1TH 5"), "1 Thessalonians 5");
    assert.deepEqual(labelsOf(nodes, "Pressable").slice(0, 5), [titled("1TH 5"), "Reading settings", "Bible translation, Berean Standard Bible", "Search the Bible", "Highlights and saved verses"]);
    const [name, number] = inside(nodes, only(nodes, titled("1TH 5"))).filter((node) => node.type === "Text");
    assert.deepEqual([name.props.children, name.props.numberOfLines, /\bshrink\b/.test(name.props.className)], ["Book 1TH", 1, true]);
    assert.deepEqual([number.props.children, number.props.numberOfLines, /\bshrink\b/.test(number.props.className)], [5, undefined, false]);
    bible(w).getState().setOffered(["BSB"]);
    nodes = await tab.still();
    assert.ok(!labelsOf(nodes, "Pressable").some((label) => /translation/.test(label)), "one translation is no choice");
    await tab.press("Search the Bible");
    await tab.press("Highlights and saved verses");
    assert.deepEqual(went(w), [["BibleSearch"], ["BibleMarks"]]);
    const said = JSON.stringify(textOf(nodes));
    for (const word of ["Verse of the day", "Find a plan", "My plans", "with the Bible this year"]) assert.ok(!said.includes(word), word);
    // In the picker the two buttons and the chip give the title their place.
    nodes = await tab.press(titled("1TH 5"));
    assert.ok(!labelsOf(nodes, "Pressable").includes("Search the Bible"));
    tab.close();
  });

  await test("a chapter opened over the tabs, for one passage, leaves the person's place where it was; turning from it to another is reading on and moves it; its chevron goes back", async (w) => {
    bible(w).getState().setLast({ bookId: "JHN", chapter: 2 });
    const over = await openOver(w, { reference: "Romans 8:28" });
    let nodes = over.draw();
    assert.equal(chapterOn(nodes), "ROM 8");
    assert.equal(place(w), "JHN 2", "a look at one passage");
    assert.equal(backOf(nodes), "Back");
    assert.ok(!labelsOf(nodes, "Pressable").includes("Search the Bible"), "the tab's own buttons are the tab's");
    await over.press("Next chapter, Romans 9");
    nodes = await over.shown(reads("ROM 9"), "Romans 9");
    assert.deepEqual([place(w), w.rig.params], ["ROM 9", [{ bookId: "ROM", chapter: 9, reference: undefined }]]);
    await over.press("Back");
    assert.deepEqual(went(w), [["back"]]);
    over.close();
    // The tab under it shows where the person read on to.
    const tab = openTab(w);
    await tab.shown(reads("ROM 9"), "Romans 9, on the tab");
    tab.close();
  });

  await test("while verses are selected on the tab their actions take the tab bar's place; it comes back when the selection ends, and when another tab is opened; a chapter over the tabs asks nothing of the bar", async (w) => {
    const tab = openTab(w);
    await tab.shown(reads("JHN 1"), "John 1");
    assert.equal(barAway(w), false);
    let nodes = await tab.tap(3);
    assert.equal(barAway(w), true);
    assert.ok(nodes.some((node) => node.at.includes("/SelectionBar") && node.type === "Pressable"), "the actions");
    await tab.tap(4);
    assert.equal(barAway(w), true, "two verses");
    await tab.press("Clear selection");
    assert.equal(barAway(w), false);
    await tab.tap(3);
    w.setFocused(false);
    await tab.still();
    assert.equal(barAway(w), false, "another tab, or a screen over it");
    w.setFocused(true);
    await tab.still();
    tab.close();
    const told = w.rig.options.length;
    const over = await openOver(w, { bookId: "JHN", chapter: 3 });
    await over.tap(3);
    assert.equal(w.rig.options.length, told);
    over.close();
  });
}

// ================================================================== the Bible read aloud
const heardBy = (w) => w.use("@/store/readingPlayerStore").useReadingPlayerStore;
// What the reading player says while the voice reads a chapter of John in a listen begun at `from`.
const hears = (w, chapter, { from = 1, ...extra } = {}) =>
  heardBy(w).setState({ prayer: null, planId: "bible", journeyId: null, day: 43000 + from, position: chapter, label: `John ${chapter}`, readingIndex: chapter - from, readingCount: 10, status: "playing", isBuffering: false, positionMs: 30_000, durationMs: 60_000, ...extra });
const floating = (nodes) => nodes.filter((node) => node.at.includes("/FloatingPlayer/"));
const controls = (nodes) => labelsOf(floating(nodes), "Pressable");
const pressedOf = (w) => w.readingAudio.pressed.splice(0).map(([name]) => name);

async function listenChecks() {
  await test("a chapter can be heard: one round button floats at its foot and starts the open chapter with the ones after it in its book, ten at most, in the translation read; the page ends above it; it is gone in the books and while verses are selected", async (w) => {
    const tab = openTab(w);
    let nodes = await tab.shown(reads("JHN 1"), "John 1");
    assert.deepEqual(controls(nodes), ["Listen to this chapter"]);
    assert.equal(nodes.find((node) => node.type === "ScrollView").props.contentContainerStyle.paddingBottom, 34 + 12 + 64 + 36 + 76, "the tab bar, the air and the control's room");
    await tab.press("Listen to this chapter");
    const [listen] = w.readingAudio.starts;
    assert.deepEqual([listen.planId, listen.journeyId, listen.day, listen.finished, listen.planName], ["bible", null, 43001, false, "Berean Standard Bible"]);
    assert.deepEqual(listen.readings, Array.from({ length: 10 }, (_, index) => ({ position: index + 1, label: `Book JHN ${index + 1}`, read: false })));
    nodes = await tab.tap(3);
    assert.deepEqual(controls(nodes), [], "the selection's bar has the foot");
    nodes = await tab.press("Clear selection");
    assert.deepEqual(controls(nodes), ["Listen to this chapter"]);
    nodes = await tab.press(titled("JHN 1"));
    assert.deepEqual(controls(nodes), [], "the books");
    tab.close();
    // A chapter opened over the tabs has it too, above the home indicator, and begins at its own chapter.
    const over = await openOver(w, { reference: "Romans 8:28" });
    assert.deepEqual(controls(over.draw()), ["Listen to this chapter"]);
    await over.press("Listen to this chapter");
    assert.deepEqual([w.readingAudio.starts[1].day, w.readingAudio.starts[1].readings.map((reading) => reading.position)], [45008, [8, 9, 10, 11, 12, 13, 14, 15, 16]]);
    over.close();
    assert.deepEqual(w.analyticsCalls, []);
  });

  await test("while the voice reads the open chapter the button is a capsule: pause or play, the chapter with its time, the speed and the next; a part that could not be had says why and the same button tries again; what another page, a plan's day or a prayer plays is not this page's", async (w) => {
    const tab = openTab(w);
    await tab.shown(reads("JHN 1"), "John 1");
    hears(w, 1);
    let nodes = await tab.still();
    assert.deepEqual(controls(nodes), ["Pause", "Speed, 1×", "Next reading"]);
    assert.deepEqual(textOf(floating(nodes)), ["John 1", "0:30", " / ", "1:00", "1×"]);
    assert.equal(floating(nodes).find((node) => node.props?.accessibilityLabel === "30 seconds of 1 minute") !== undefined, true, "the time is said in words");
    const heard = floating(nodes).find((node) => node.type === "View" && node.props.accessibilityElementsHidden === true);
    assert.equal(Object.assign({}, ...heard.props.style).width, "50%", "the line fills as the chapter goes");
    for (const label of ["Pause", "Speed, 1×", "Next reading"]) await tab.press(label);
    assert.deepEqual(pressedOf(w), ["toggleReadings", "setReadingRate", "nextReading"]);
    hears(w, 1, { status: "paused" });
    assert.deepEqual(controls(await tab.still()), ["Listen to this chapter", "Speed, 1×", "Next reading"], "paused: its play says what it plays");
    hears(w, 10, { readingIndex: 9 });
    await tab.shown(reads("JHN 10"), "the tenth chapter");
    assert.equal(only(tab.draw(), "Next reading").props.disabled, true, "the last of the listen");
    for (const [status, line] of [["loading", "Preparing the audio…"], ["offline", "Connect to the internet to listen."], ["failed", "We couldn’t play this reading."], ["unavailable", "Listening isn’t available right now."]]) {
      hears(w, 10, { status });
      nodes = await tab.still();
      assert.ok(textOf(floating(nodes)).includes(line), status);
      await tab.press("Listen to this chapter");
      assert.deepEqual(pressedOf(w), [status === "loading" ? "toggleReadings" : "retryReadings"], status);
    }
    // A listen begun on another page, in another book: this page stays where it is, with its own button.
    for (const other of [{ day: 45001, position: 1 }, { planId: "traditional-order", journeyId: "a-journey", day: 10, position: 10 }, { planId: null, day: null, prayer: "PSA-46-10-10", position: 10 }, { status: "done" }, { status: "idle" }]) {
      hears(w, 10, { status: "playing", ...other });
      assert.deepEqual(controls(await tab.still()), ["Listen to this chapter"], JSON.stringify(other));
      assert.equal(chapterOn(tab.draw()), "JHN 10", JSON.stringify(other));
    }
    assert.deepEqual([w.readingAudio.starts, w.readingAudio.stops], [[], 0]);
    tab.close();
  });

  await test("the page and the voice stay together: the page follows the voice to the next chapter, starting nothing; a page the person turns takes the voice along while it speaks, and lets a paused one go; another translation ends it; a page that was never heard does none of it", async (w) => {
    const tab = openTab(w);
    await tab.shown(reads("JHN 1"), "John 1");
    hears(w, 1);
    await tab.still();
    hears(w, 2);
    let nodes = await tab.shown(reads("JHN 2"), "the page follows the voice");
    assert.deepEqual([place(w), controls(nodes)[0], w.readingAudio.starts.length, w.readingAudio.stops], ["JHN 2", "Pause", 0, 0]);
    // The person turns the page while it speaks: the voice begins there.
    await tab.press("Next chapter, John 3");
    await tab.shown(reads("JHN 3"), "John 3");
    assert.deepEqual(w.readingAudio.starts.map((listen) => [listen.day, listen.readings[0].position]), [[43003, 3]]);
    assert.equal(w.readingAudio.stops, 0);
    hears(w, 3, { from: 3, status: "paused" });
    await tab.still();
    await tab.press("Next chapter, John 4");
    nodes = await tab.shown(reads("JHN 4"), "John 4");
    assert.deepEqual([w.readingAudio.starts.length, w.readingAudio.stops, controls(nodes)], [1, 1, ["Listen to this chapter"]], "a paused voice is let go");
    // Another translation: the voice read the old one.
    hears(w, 4, { from: 4 });
    await tab.still();
    await tab.press("Bible translation, Berean Standard Bible");
    tab.draw().find((node) => node.type === "Pressable" && node.props.accessibilityRole === "radio" && node.props.accessibilityLabel.startsWith("King James Version")).props.onPress();
    await tab.shown((all) => labelsOf(all, "Pressable").includes("Bible translation, King James Version"), "John 4 in the KJV");
    assert.deepEqual([w.readingAudio.starts.length, w.readingAudio.stops], [1, 2]);
    // The voice reads another chapter than the page's: turning pages changes nothing of it.
    hears(w, 9, { from: 9 });
    await tab.still();
    await tab.press("Next chapter, John 5");
    await tab.shown((all) => versesOf(all)[0]?.props.accessibilityLabel.includes("JHN 5") ?? false, "John 5");
    hears(w, 10, { from: 9 });
    await tab.still();
    assert.deepEqual([place(w), w.readingAudio.starts.length, w.readingAudio.stops], ["JHN 5", 1, 2]);
    // A listen that ended is nobody's any more: turning the page from its last chapter stops nothing.
    hears(w, 5, { from: 5 });
    await tab.still();
    hears(w, 5, { from: 5, status: "done" });
    await tab.still();
    await tab.press("Next chapter, John 6");
    await tab.shown((all) => versesOf(all)[0]?.props.accessibilityLabel.includes("JHN 6") ?? false, "John 6");
    assert.deepEqual([w.readingAudio.starts.length, w.readingAudio.stops], [1, 2]);
    tab.close();
  });
}

// ================================================================== the bar
function drawBar(w, index, options = {}) {
  const { GracehushTabBar } = w.use("@/components/GracehushTabBar");
  const names = ["Journal", "Bible", "Plans", "Scholar", "Prayers"];
  const routes = names.map((name) => ({ key: `${name}-key`, name }));
  const events = [];
  const bar = openScreen(w, GracehushTabBar, {
    state: { key: "tabs", index, routes },
    descriptors: Object.fromEntries(routes.map(({ key, name }) => [key, { options: options[name] ?? {} }])),
    navigation: { emit: (event) => (events.push(event), { defaultPrevented: false }), dispatch: (action) => void events.push(action) },
    insets: { bottom: 34 },
  });
  return { bar, events };
}

async function barChecks() {
  await test("the bar: Today, Bible, Plans, Scholar, Prayers, each said with its place; a tap opens the tab, once; the dock stands on Prayers alone", async (w) => {
    const { bar, events } = drawBar(w, 0);
    let nodes = await bar.still();
    assert.deepEqual(labelsOf(nodes, "Pressable"), ["Today, tab, 1 of 5", "Bible, tab, 2 of 5", "Plans, tab, 3 of 5", "Scholar, tab, 4 of 5", "Prayers, tab, 5 of 5"]);
    assert.deepEqual(nodes.filter((node) => node.type === "Pressable").map((node) => node.props.accessibilityState.selected), [true, false, false, false, false]);
    // Five share the capsule's width evenly, inside its padding.
    const widths = nodes.filter((node) => node.type === "Pressable").map((node) => Object.assign({}, ...[node.props.style({ pressed: false })].flat(Infinity).filter(Boolean)).width);
    assert.ok(widths.every((width) => width === widths[0]) && widths[0] * 5 < 350 && widths[0] > 60, `each ${widths[0]} wide`);
    await bar.press("Plans, tab, 3 of 5");
    assert.deepEqual(events.map((event) => event.type), ["tabPress", "NAVIGATE"]);
    assert.deepEqual(events[1].args, ["Plans", undefined]);
    bar.close();
    for (const [index, name] of ["Journal", "Bible", "Plans", "Scholar", "Prayers"].entries()) {
      const { bar: other } = drawBar(w, index);
      nodes = await other.still();
      assert.equal(nodes.some((node) => node.type === "FloatingInputDock"), name === "Prayers", name);
      other.close();
    }
    const order = [...fs.readFileSync(path.join(REPO, "src/navigation/MainTabs.tsx"), "utf8").matchAll(/<Tab\.Screen name="(\w+)"/g)].map(([, name]) => name);
    assert.deepEqual(order, ["Journal", "Bible", "Plans", "Scholar", "Prayers"], "as the navigator has them");
  });

  await test("the bar is gone while the tab in front asks for its place, and there whatever a tab behind asked", async (w) => {
    const away = { Bible: { tabBarStyle: { display: "none" } } };
    const { bar: hidden } = drawBar(w, 1, away);
    assert.deepEqual(labelsOf(await hidden.still()), []);
    hidden.close();
    const { bar: shown } = drawBar(w, 2, away);
    assert.equal(labelsOf(await shown.still(), "Pressable").length, 5);
    shown.close();
    const { bar: back } = drawBar(w, 1, { Bible: { tabBarStyle: undefined } });
    assert.equal(labelsOf(await back.still(), "Pressable").length, 5);
    back.close();
  });

  // 2026-12-28, the owner: over the reader's black page the light glass was a grey smear with words nobody could read.
  await test("over a black page the bar is dark glass with white icons and words, while that tab is in front; over any other it is as it was", async (w) => {
    const night = { Bible: { tabBarStyle: { backgroundColor: "#000000" } } };
    const seen = (nodes) => ({
      glass: nodes.filter((node) => node.type === "GlassSurface").map((node) => `${node.props.material} ${node.props.tone}`),
      icons: [...new Set(nodes.filter((node) => node.type === "Icon").map((node) => node.props.color))],
      words: [...new Set(nodes.filter((node) => node.type === "Text").map((node) => /\btext-(?:white\/\d+|[a-z]+)(?= |$)/.exec(node.props.className)[0]))],
      rims: nodes.filter((node) => node.type === "View" && /\bborder-white\/\d+/.test(node.props.className ?? "")).map((node) => /border-white\/\d+/.exec(node.props.className)[0]),
    });
    const { bar: dark } = drawBar(w, 1, night);
    assert.deepEqual(seen(await dark.still()), { glass: ["bar dark", "lens dark"], icons: ["#FFFFFFB3", "#FFFFFF"], words: ["text-white/70"], rims: ["border-white/15", "border-white/25"] });
    dark.close();
    const { bar: light } = drawBar(w, 0, night);
    assert.deepEqual(seen(await light.still()), { glass: ["bar light", "lens light"], icons: ["#6E636D", "#5B3A5E"], words: ["text-mauve"], rims: ["border-white/80", "border-white/90"] });
    light.close();
    // The material itself: a dark blur, a dark tint where nothing blurs, dark glass where the system has it.
    const glass = fs.readFileSync(path.join(REPO, "src", "components", "GlassSurface.tsx"), "utf8");
    for (const needle of ['tint={dark ? "dark" : "light"}', 'colorScheme={dark ? "dark" : "light"}', "bg-night-raised/90"]) assert.ok(glass.includes(needle), needle);
  });
}

// iOS draws nothing for a symbol it lacks.
async function iconChecks() {
  for (const [ios, outline, filled] of [
    ["16.4", "checkmark.square", "checkmark.square.fill"],
    ["17.0", "checkmark.rectangle.stack", "checkmark.rectangle.stack.fill"],
  ]) {
    await test(`the Plans tab has a picture on iOS ${ios} too`, async (w) => {
      const { bar } = drawBar(w, 0);
      const nodes = await bar.still();
      const icons = inside(nodes, only(nodes, "Plans, tab, 3 of 5")).filter((node) => node.type === "Icon");
      assert.deepEqual(icons.map((node) => node.props.name.ios), [outline, filled]);
      bar.close();
    }, { ios });
  }

  await test("every icon the app names is in the oldest iOS it runs on (16.4, SF Symbols 4.2); a newer one stands in constants/icons.ts beside what older iPhones get", async () => {
    const types = fs.readFileSync(path.join(REPO, "node_modules/sf-symbols-typescript/dist/index.d.ts"), "utf8");
    const since = new Map();
    const parts = types.split(/type SFSymbols(\d+)_(\d+)\b/);
    for (let i = 1; i < parts.length; i += 3) {
      for (const [, name] of parts[i + 2].matchAll(/["']([a-z0-9.]+)["']/g)) if (!since.has(name)) since.set(name, Number(parts[i]) * 10 + Number(parts[i + 1]));
    }
    const named = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(path.join(REPO, dir), { withFileTypes: true })) {
        const file = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(file);
        else if (/\.tsx?$/.test(file) && file !== "src/constants/icons.ts") {
          for (const [, name] of fs.readFileSync(path.join(REPO, file), "utf8").matchAll(/\bios: "([a-z0-9.]+)"/g)) named.push([name, file]);
        }
      }
    };
    walk("src");
    assert.ok(since.size > 4000 && named.length > 100, `${since.size} symbols, ${named.length} icons`);
    assert.deepEqual(named.filter(([name]) => !(since.get(name) <= 42)), []);
  });
}

// ================================================================== the Plans tab
async function plansChecks() {
  await test("Plans opens on My plans; a chip shows its part alone, from its top, and stays chosen when the person comes back to the tab; Friends is not there while it is closed", async (w) => {
    const tab = await openPlans(w);
    const { home, wizard } = words(w).reading;
    let nodes = tab.draw();
    assert.deepEqual(chipsOf(nodes), ["My plans, chosen", "Find plans", "Completed"]);
    assert.deepEqual([textOf(nodes).includes(home.inviteTitle), pills(nodes)], [true, ["Find a plan"]]);
    const page = (all) => all.find((node) => node.type === "ScrollView").at;
    const mine = page(nodes);
    nodes = await tab.press("Find plans");
    assert.deepEqual(chipsOf(nodes), ["My plans", "Find plans, chosen", "Completed"]);
    assert.deepEqual([textOf(nodes).includes(home.inviteTitle), headings(nodes), textOf(nodes).includes(home.newYearBody)], [false, ["A Bible plan for 2027"], true]);
    assert.notEqual(page(nodes), mine, "a page of its own, so it starts at its top");
    nodes = await tab.press("Completed");
    assert.deepEqual([chipsOf(nodes), headings(nodes)], [["My plans", "Find plans", "Completed, chosen"], ["Nothing completed yet"]]);
    w.setFocused(false);
    await tab.still();
    w.setFocused(true);
    assert.deepEqual(chipsOf(await tab.still())[2], "Completed, chosen");
    // "Friends" asked for, as a notification does, while it is closed.
    reading(w).getState().setPlansChip("friends");
    nodes = await tab.still();
    assert.deepEqual([chipsOf(nodes), pills(nodes)], [["My plans, chosen", "Find plans", "Completed"], ["Find a plan"]]);
    assert.deepEqual([went(w), w.analyticsCalls, w.hapticsCalls], [[], [], []], "no event and no haptic for a chip");
    tab.close();
  });

  await test("My plans with no plan: an invitation whose button leads to Find plans; no way into a group while they are closed", async (w) => {
    const tab = await openPlans(w);
    assert.ok(!labelsOf(tab.draw(), "Pressable").includes("Join a group"));
    const nodes = await pressPill(tab, "Find a plan");
    assert.equal(pacesOf(nodes).length, 5);
    assert.deepEqual(went(w), [], "the same tab");
    tab.close();
  });

  await test("while reading groups are open “Join a group” stands under the invitation, and under the plans of someone who has some", async (w) => {
    let tab = await openPlans(w);
    await tab.press("Join a group");
    assert.deepEqual(went(w), [["ReadingGroupJoin"]]);
    tab.close();
    await follow(w, "traditional-order");
    tab = await openPlans(w);
    await tab.shown((nodes) => nodes.some((node) => node.type === "ReadingHeroCard"), "the plan");
    await tab.press("Join a group");
    assert.deepEqual(went(w), [["ReadingGroupJoin"]]);
    tab.close();
  }, { groups: true });

  await test("My plans: the hero's three ways on, the plans under it opening their own pages, and a start the server refused said until it is closed", async (w) => {
    const [first, second] = [await follow(w, "balanced-2-year"), await follow(w, "traditional-order")];
    reading(w).getState().setLead(second);
    const tab = await openPlans(w);
    let nodes = await tab.shown((all) => all.some((node) => node.type === "ReadingHeroCard"), "the plan");
    const hero = nodes.find((node) => node.type === "ReadingHeroCard").props;
    assert.deepEqual([hero.view.plan.id, hero.variant, rowsOf(nodes), headings(nodes)], ["traditional-order", "home", ["balanced-2-year"], ["Your other plans"]]);
    hero.onOpenDay(1);
    hero.onOpenPlan();
    nodes.find((node) => node.type === "JourneyRow").props.onOpen();
    assert.deepEqual(went(w), [["ReadingDay", { journeyId: second, day: 1 }], ["ReadingPlan", { journeyId: second }], ["ReadingPlan", { journeyId: first }]]);
    w.use("@/store/noticeStore").useNoticeStore.getState().setReadingRefused("limit");
    nodes = await tab.still();
    const notice = nodes.find((node) => node.type === "NoticeBanner").props;
    assert.equal(notice.message, words(w).reading.notice.limit);
    notice.onDismiss();
    assert.ok(!(await tab.still()).some((node) => node.type === "NoticeBanner"));
    tab.close();
  });

  await test("Find plans: the whole Bible at five paces and nothing else in this version; each says its pace and its honest line, and opens the wizard after the pace", async (w) => {
    const { SHORT_PLANS_OFFERED } = w.use("@/constants/app");
    assert.equal(SHORT_PLANS_OFFERED, false, "the short plans wait for a later version (the lead, 2026-12-28)");
    reading(w).getState().setPlansChip("find");
    const tab = await openPlans(w);
    const nodes = await tab.still();
    const { pace } = words(w).reading.wizard;
    assert.deepEqual(w.use("@/constants/readingPlans").PLAN_SPANS, FIVE);
    assert.deepEqual(pacesOf(nodes), FIVE.map((span) => `${pace[span].title}. ${pace[span].body}`));
    assert.deepEqual(nodes.filter((node) => node.type === "ReadingPicture").map((node) => node.props.picture), FIVE, "each its own painting");
    assert.deepEqual([cardsOf(nodes), nodes.some((node) => node.type === "PlanShelf")], [[], false]);
    const buttons = labelsOf(nodes, "Pressable");
    assert.deepEqual(buttons.slice(-5), pacesOf(nodes), "the last things on the page");
    for (const label of pacesOf(nodes)) await tab.press(label);
    assert.deepEqual(went(w), FIVE.map((span) => ["ReadingPlanStart", { span }]));
    tab.close();
  });

  await test("Find plans is headed by the year people look for a plan for, from December 15 to January 31, and says “Read the whole Bible” on every other day; it turns with the phone's date", async (w) => {
    const { wizard, home } = words(w).reading;
    reading(w).getState().setPlansChip("find");
    const tab = await openPlans(w);
    for (const [day, title, body] of [
      ["2026-12-14", "Read the whole Bible", wizard.paceBody],
      ["2026-12-15", "A Bible plan for 2027", home.newYearBody],
      ["2026-12-31", "A Bible plan for 2027", home.newYearBody],
      ["2027-01-01", "A Bible plan for 2027", home.newYearBody],
      ["2027-01-31", "A Bible plan for 2027", home.newYearBody],
      ["2027-02-01", "Read the whole Bible", wizard.paceBody],
      ["2027-07-01", "Read the whole Bible", wizard.paceBody],
      ["2027-12-20", "A Bible plan for 2028", home.newYearBody],
    ]) {
      W.clock.now = Date.parse(`${day}T12:00:00Z`);
      w.appState.emit("active");
      const nodes = await tab.still();
      assert.deepEqual([headings(nodes), textOf(nodes).includes(body)], [[title], true], day);
    }
    tab.close();
  });

  await test("Find plans once the short plans are offered: their one shelf under the paces, a plan that runs left out, one tap to each and to all of them", async (w) => {
    w.use("@/constants/app").SHORT_PLANS_OFFERED = true;
    await follow(w, "short-01");
    reading(w).getState().setPlansChip("find");
    const tab = await openPlans(w);
    const nodes = await tab.shown((all) => cardsOf(all).length > 0, "the shelf");
    const cards = cardsOf(nodes);
    assert.ok(cards.length > 5 && cards.every((card) => card.plan.kind === "short" && card.plan.id !== "short-01"));
    assert.ok(nodes.findIndex((node) => node.type === "PlanShelf") > nodes.findLastIndex((node) => node.at.includes("/PaceRow#")));
    cards[0].onPress();
    nodes.find((node) => node.type === "PlanShelf").props.onSeeAll();
    assert.deepEqual(went(w), [["ReadingPlanPreview", { planId: cards[0].plan.id }], ["ReadingPlanFind"]]);
    tab.close();
  });

  await test("Completed: every finished plan, the latest finish first, each opening its page; a running one is not there; with none it says so, with a way on to the plans or to one's own", async (w) => {
    reading(w).getState().setPlansChip("completed");
    let tab = await openPlans(w);
    assert.deepEqual([textOf(tab.draw()).includes(words(w).reading.home.noneCompletedBody), pills(tab.draw())], [true, ["Find a plan"]]);
    assert.equal(pacesOf(await pressPill(tab, "Find a plan")).length, 5);
    tab.close();
    await follow(w, "traditional-order");
    reading(w).getState().setPlansChip("completed");
    tab = await openPlans(w);
    await tab.shown((nodes) => pills(nodes)[0] === "My plans", "the way back to one's own");
    assert.equal(chipsOf(await pressPill(tab, "My plans"))[0], "My plans, chosen");
    tab.close();
    const older = await finish(w, "balanced-6-month", "2026-06-30");
    const newer = await finish(w, "short-13", "2026-12-20");
    reading(w).getState().setPlansChip("completed");
    tab = await openPlans(w);
    const nodes = await tab.shown((all) => rowsOf(all).length === 2, "the finished plans");
    assert.deepEqual(rowsOf(nodes), ["short-13", "balanced-6-month"]);
    for (const node of nodes.filter((one) => one.type === "JourneyRow")) node.props.onOpen();
    assert.deepEqual(went(w), [["ReadingPlan", { journeyId: newer }], ["ReadingPlan", { journeyId: older }]]);
    tab.close();
  });

  await test("a plan just finished is celebrated in the hero's place: “Choose another plan” shows Find plans, “View earlier journeys” Completed, on the tab, from Today's card and from the plan's own page", async (w) => {
    await finish(w, "balanced-6-month", "2026-06-30");
    const id = await finish(w, "traditional-order", "2026-12-28");
    reading(w).getState().setLead(id);
    const tab = await openPlans(w);
    await tab.shown((nodes) => finishOf(nodes) !== undefined, "the finish");
    assert.deepEqual(rowsOf(tab.draw()), [], "a finished plan is not among the ones that run");
    finishOf(tab.draw()).onAnother();
    assert.equal(chipsOf(await tab.still())[1], "Find plans, chosen");
    await tab.press("My plans");
    finishOf(tab.draw()).onEarlier();
    assert.deepEqual(rowsOf(await tab.still()), ["traditional-order", "balanced-6-month"]);
    tab.close();
    const today = await openToday(w);
    await today.shown((nodes) => finishOf(nodes) !== undefined, "the finish on Today");
    finishOf(today.draw()).onAnother();
    assert.deepEqual([went(w), reading(w).getState().plansChip], [[["Plans"]], "find"]);
    finishOf(today.draw()).onEarlier();
    assert.deepEqual([went(w), reading(w).getState().plansChip], [[["Plans"]], "completed"]);
    today.close();
    const { ReadingPlanScreen } = w.use("@/screens/reading/ReadingPlanScreen");
    const page = openScreen(w, ReadingPlanScreen, {
      navigation: { ...w.rig.navigation, popTo: (...args) => void w.rig.navigated.push(["popTo", ...args]) },
      route: { params: { journeyId: id } },
    });
    await page.shown((nodes) => finishOf(nodes) !== undefined, "the finish on the plan's page");
    finishOf(page.draw()).onAnother();
    assert.deepEqual([went(w), reading(w).getState().plansChip], [[["popTo", "MainTabs", { screen: "Plans" }]], "find"]);
    page.close();
  });
}

// ================================================================== Today
// Today's parts in the order they are drawn.
const PARTS = ["WordStack", "TodayHero", "CaptureBar", "VerseOfDayCard", "GuidedPrayerRow", "ReadingHeroCard", "ListenAgainCard", "EntryCard"];
const partsOf = (nodes) => {
  const found = nodes.flatMap((node) => PARTS.filter((part) => node.type === part || node.at.includes(`/${part}/`) || node.at.includes(`/${part}#`)).slice(0, 1));
  return found.filter((part, index) => found.indexOf(part) === index);
};
async function todayChecks() {
  await test("Today for a new person: the hero, then the verse of the day; with a plan, its card under the verse", async (w) => {
    let today = await openToday(w);
    let nodes = await today.shown((all) => all.some((node) => node.type === "TodayHero"), "the hero");
    assert.deepEqual(partsOf(nodes), ["TodayHero", "VerseOfDayCard"]);
    assert.ok(textOf(nodes).includes("Verse of the day"));
    today.close();
    const id = await follow(w, "traditional-order");
    today = await openToday(w);
    nodes = await today.shown((all) => all.some((node) => node.type === "ReadingHeroCard"), "the plan's card");
    assert.deepEqual(partsOf(nodes), ["TodayHero", "VerseOfDayCard", "ReadingHeroCard"]);
    const card = nodes.find((node) => node.type === "ReadingHeroCard").props;
    assert.equal(card.variant, "today");
    card.onOpenPlan();
    assert.deepEqual(went(w), [["ReadingPlan", { journeyId: id }]]);
    today.close();
  });

  await test("Today with entries: the deck of words and the way in first, the verse under them, then the plan, then what they wrote; the verse is there while the entries cannot be read too", async (w) => {
    for (let n = 1; n <= 2; n += 1) w.server.state.entries.push(W.serverRow(n, { processing_status: "ready" }));
    await follow(w, "traditional-order");
    const today = await openToday(w);
    const nodes = await today.shown((all) => ["EntryCard", "ReadingHeroCard"].every((type) => all.some((node) => node.type === type)), "the entries and the plan");
    assert.deepEqual(partsOf(nodes).filter((part) => !["WordStack", "ListenAgainCard"].includes(part)), ["CaptureBar", "VerseOfDayCard", "ReadingHeroCard", "EntryCard"]);
    today.close();
    // The person's own entries cannot be read: the way in and the verse stay.
    w.use("@/store/devStore").useDevStore.getState().setNextHomeLoadFails(true);
    await w.use("@/db/cache").clearCache?.();
    const failing = await openToday(w);
    assert.ok(partsOf(failing.draw()).includes("VerseOfDayCard"));
    failing.close();
  });

  await test("the verse's own buttons work on Today: Save marks the whole passage, Share opens the picture, or the panel with the words where none can be made, “⋯” the sheet with its ways on, each leading where it says", async (w) => {
    const today = await openToday(w);
    await today.press("Save the verse of the day");
    only(await today.still(), "Saved, the verse of the day");
    await today.press("Share the verse of the day");
    assert.equal(w.rig.picture.made.length, 1);
    assert.ok(!today.draw().some((node) => node.type === "BottomSheet"), "the phone's own menu, and nothing of ours");
    w.rig.picture.can = false;
    await today.press("Share the verse of the day");
    const panel = (await today.shown((nodes) => nodes.some((node) => node.type === "BottomSheet"), "the panel")).find((node) => node.type === "BottomSheet");
    panel.props.onClose();
    assert.ok(!(await today.still()).some((node) => node.type === "BottomSheet"));
    const { passageReference } = w.use("@/utils/bible");
    const day = w.use("@/utils/verseOfDay").verseOfDayFor("2026-12-28");
    const reference = passageReference(day.book, day.chapter, day.first, day.last);
    await today.press("More for this verse");
    const sheet = () => inside(today.draw(), today.draw().find((node) => node.type === "BottomSheet"));
    const chapter = sheet().find((node) => node.type === "Pressable");
    assert.ok(textOf(sheet()).includes(reference));
    chapter.props.onPress();
    await today.still();
    await until(() => w.rig.navigated.length > 0, "the chapter");
    assert.deepEqual(went(w), [["BibleChapter", { reference }]]);
    today.close();
  });
}

// ================================================================== the reader's settings (2026-12-28, the lead)
const reader = (w) => w.use("@/store/readerStore").useReaderStore;
const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
// A verse's words: the text that holds its number and its parts.
const wordsOfVerse = (nodes, number) => inside(nodes, versesOf(nodes).find((verse) => verse.number === number)).find((node) => node.type === "Text");
const barOf = (nodes) => nodes.find((node) => node.type === "View" && /^border-b /.test(node.props.className ?? ""))?.props.className;
const clockOf = (nodes) => nodes.filter((node) => node.type === "StatusBar").map((node) => node.props.style);
const JESUS = (code) => JSON.parse(fs.readFileSync(path.join(REPO, "src", "constants", "wordsOfJesus", `${code}.json`), "utf8")).books;

async function readerChecks() {
  await test("a gear before the translation opens the reader's settings; the page follows each at once and keeps it: dark is a black page with white words from the header down, a size and a spacing are the words' own, and the books to choose from stay light", async (w) => {
    bible(w).getState().setLast({ bookId: "JHN", chapter: 3 });
    const tab = openTab(w);
    let nodes = await tab.shown(reads("JHN 3"), "John 3");
    assert.deepEqual(labelsOf(nodes, "Pressable").slice(0, 5), [titled("JHN 3"), "Reading settings", "Bible translation, Berean Standard Bible", "Search the Bible", "Highlights and saved verses"]);
    // As the page was before there were settings.
    assert.deepEqual([flat(wordsOfVerse(nodes, 1).props.style), barOf(nodes), clockOf(nodes)], [{ fontSize: 17, lineHeight: 26 }, "border-b border-petal bg-linen", []]);
    assert.equal(inside(nodes, only(nodes, "Next chapter, John 4")).find((node) => node.type === "View").props.className, "min-h-14 justify-center px-4 py-3 rounded-card border border-petal bg-card");
    assert.match(wordsOfVerse(nodes, 1).props.className, /\btext-ink\b/);
    nodes = await tab.press("Reading settings");
    const sheet = () => inside(tab.draw(), tab.draw().find((node) => node.type === "BottomSheet"));
    // The page stays in view behind the sheet, undimmed: it is the preview of what is chosen.
    assert.equal(nodes.find((node) => node.type === "BottomSheet").props.scrim, false);
    for (const line of ["Reading settings", "Light", "Dark", "Compact", "Normal", "Relaxed", "Jesus’ words in red"]) assert.ok(textOf(sheet()).includes(line), line);
    // Two pages to choose between, and three spacings: each one choice among its own.
    const groups = () => sheet().filter((node) => node.props?.accessibilityRole === "radiogroup").map((group) => [group.props.accessibilityLabel, inside(tab.draw(), group).filter((node) => node.props?.accessibilityRole === "radio").map((node) => `${node.props.accessibilityLabel}${node.props.accessibilityState.checked ? " ✓" : ""}`)]);
    assert.deepEqual(groups(), [["Theme", ["Light ✓", "Dark"]], ["Line spacing", ["Compact", "Normal ✓", "Relaxed"]], ["Background music", ["Background music, Gentle Piano ✓", "Background music, Soft Rain", "Background music, Morning Birds", "Background music, Off"]]]);
    const size = () => [only(tab.draw(), "Smaller text"), only(tab.draw(), "Larger text")].map((node) => node.props.accessibilityValue.text);
    assert.deepEqual(size(), ["17 pt", "17 pt"]);
    // The steps of the size, drawn: seven, the third reached.
    const steps = () => sheet().filter((node) => node.type === "View" && /\bsize-(1\.5|2\.5) rounded-full\b/.test(node.props.className ?? "")).map((node) => (/\bsize-2\.5\b/.test(node.props.className) ? "●" : /\bbg-plum\b/.test(node.props.className) ? "•" : "·")).join("");
    assert.equal(steps(), "••●····");
    // Dark.
    nodes = await tab.press("Dark");
    assert.equal(reader(w).getState().theme, "dark");
    assert.deepEqual([barOf(nodes), clockOf(nodes)], ["border-b border-white/15 bg-night", ["light"]]);
    assert.match(wordsOfVerse(nodes, 1).props.className, /\btext-white\b/);
    assert.deepEqual(groups()[0], ["Theme", ["Light", "Dark ✓"]]);
    // What stands on the black page is of it: the tab bar is told, the translation's chip is glass, the play button rose.
    const nightBar = () => w.rig.options.at(-1)?.tabBarStyle?.backgroundColor === "#000000";
    assert.equal(nightBar(), true, "the tab bar is told the page is black");
    assert.match(inside(nodes, only(nodes, "Bible translation, Berean Standard Bible")).find((node) => node.type === "View").props.className, /border-white\/25 bg-white\/10/);
    assert.match(inside(nodes, only(nodes, "Listen to this chapter")).find((node) => node.type === "View").props.className, /\bbg-rose\b/);
    // And what is set in it: the chapters before and after are dark panes, never white cards.
    const move = (all, label) => inside(all, only(all, label));
    assert.deepEqual(
      ["Previous chapter, John 2", "Next chapter, John 4"].map((label) => [move(nodes, label).find((node) => node.type === "View").props.className, ...move(nodes, label).filter((node) => node.type === "Text").map((node) => /\btext-(?:white\/70|rose|mauve|plum)\b/.exec(node.props.className)[0])]),
      [0, 1].map(() => ["min-h-14 justify-center px-4 py-3 rounded-card border border-white/15 bg-night-raised", "text-white/70", "text-rose"]),
    );
    const screen = nodes.find((node) => node.type === "SafeAreaView");
    assert.equal(flat(screen.props.style).backgroundColor, "#000000", "a black page");
    const tools = nodes.filter((node) => node.type === "Icon" && ["gearshape", "magnifyingglass", "bookmark"].includes(node.props.name.ios)).map((node) => node.props.color);
    assert.deepEqual(tools, ["#D4A5A5", "#D4A5A5", "#D4A5A5"], "the header's tools are seen on black");
    // The size: one step at a time, to the largest and no further.
    nodes = await tab.press("Larger text");
    assert.deepEqual([reader(w).getState().textSize, flat(wordsOfVerse(nodes, 1).props.style), size(), steps()], [19, { fontSize: 19, lineHeight: 29 }, ["19 pt", "19 pt"], "•••●···"]);
    for (let n = 0; n < 6; n += 1) only(tab.draw(), "Larger text").props.onPress();
    nodes = await tab.still();
    assert.deepEqual([reader(w).getState().textSize, only(nodes, "Larger text").props.disabled, only(nodes, "Smaller text").props.disabled], [27, true, false]);
    for (let n = 0; n < 9; n += 1) only(tab.draw(), "Smaller text").props.onPress();
    nodes = await tab.still();
    assert.deepEqual([reader(w).getState().textSize, only(nodes, "Smaller text").props.disabled, size()[0], steps()], [13, true, "13 pt", "●······"]);
    // The spacing.
    nodes = await tab.press("Relaxed");
    assert.deepEqual([reader(w).getState().spacing, flat(wordsOfVerse(nodes, 1).props.style), groups()[1][1]], ["relaxed", { fontSize: 13, lineHeight: 23 }, ["Compact", "Normal", "Relaxed ✓"]]);
    nodes = await tab.press("Compact");
    assert.deepEqual(flat(wordsOfVerse(nodes, 1).props.style), { fontSize: 13, lineHeight: 18 });
    // Jesus' words.
    const toggle = () => sheet().find((node) => node.props?.accessibilityRole === "switch");
    assert.deepEqual([toggle().props.accessibilityLabel, toggle().props.accessibilityState.checked], ["Jesus’ words in red", false]);
    toggle().props.onPress();
    await tab.still();
    assert.deepEqual([reader(w).getState().wordsOfJesus, toggle().props.accessibilityState.checked], [true, true]);
    tab.draw().find((node) => node.type === "BottomSheet").props.onClose();
    nodes = await tab.still();
    assert.equal(nodes.some((node) => node.type === "BottomSheet"), false);
    // The books are no page of the Bible: light, with a dark clock, under a light tab bar.
    nodes = await tab.press(titled("JHN 3"));
    assert.deepEqual([barOf(nodes), clockOf(nodes), nightBar()], ["border-b border-petal bg-linen", [], false]);
    tab.close();
    // Kept: another screen of the reader opens as it was left.
    const over = await openOver(w, { bookId: "JHN", chapter: 4 });
    nodes = await over.still();
    assert.deepEqual([barOf(nodes), clockOf(nodes), flat(wordsOfVerse(nodes, 1).props.style)], ["border-b border-white/15 bg-night", ["light"], { fontSize: 13, lineHeight: 18 }]);
    over.close();
  });

  // 2026-12-29, the lead: the reflection's music under the Bible read aloud, chosen from the gear.

  await test("the reader's settings choose the music under the voice: Gentle Piano, Soft Rain, Morning Birds or none, each a picture with one word and its whole name for a screen reader, Gentle Piano until a person chooses; a choice is kept at once and handed to the player to be heard, and closing the settings ends what was heard", async (w) => {
    bible(w).getState().setLast({ bookId: "JHN", chapter: 3 });
    const tab = openTab(w);
    await tab.shown(reads("JHN 3"), "John 3");
    await tab.press("Reading settings");
    const sheet = () => inside(tab.draw(), tab.draw().find((node) => node.type === "BottomSheet"));
    const choices = () => inside(tab.draw(), sheet().find((node) => node.props?.accessibilityRole === "radiogroup" && node.props.accessibilityLabel === "Background music")).filter((node) => node.props?.accessibilityRole === "radio");
    const said = () => choices().map((node) => `${node.props.accessibilityLabel}${node.props.accessibilityState.checked ? " ✓" : ""}`);
    assert.deepEqual(said(), ["Background music, Gentle Piano ✓", "Background music, Soft Rain", "Background music, Morning Birds", "Background music, Off"]);
    // What is drawn: a picture and one word each, the chosen one plum.
    const drawn = () => choices().map((choice) => { const mine = inside(tab.draw(), choice); const picture = mine.find((node) => node.type === "Icon"); return [picture.props.name.ios, picture.props.color, textOf(mine).join("")]; });
    assert.deepEqual(drawn(), [["pianokeys", "#5B3A5E", "Piano"], ["cloud.rain", "#6E636D", "Rain"], ["bird", "#6E636D", "Birds"], ["speaker.slash", "#6E636D", "Off"]]);
    for (const line of ["Background music", "Plays softly under the voice."]) assert.ok(textOf(sheet()).includes(line), line);
    assert.equal(reader(w).getState().music, "gentle-piano");
    const asked = () => w.readingAudio.pressed.splice(0);
    asked();
    await tab.press("Background music, Soft Rain");
    assert.deepEqual([reader(w).getState().music, asked(), said()[1]], ["soft-rain", [["previewReadingMusic", "soft-rain"]], "Background music, Soft Rain ✓"]);
    assert.equal(drawn()[1][1], "#5B3A5E");
    await tab.press("Background music, Off");
    assert.deepEqual([reader(w).getState().music, asked(), said()[3]], ["off", [["previewReadingMusic", "off"]], "Background music, Off ✓"]);
    tab.draw().find((node) => node.type === "BottomSheet").props.onClose();
    await tab.still();
    assert.deepEqual(asked(), [["stopReadingMusicPreview"]], "closing ends a preview");
    tab.close();
  });

  // 2026-12-28, the owner: what floats on the black page is of it. A white capsule there was a lamp in a dark room.
  await test("while the voice reads on a black page its capsule is dark with white words and rose buttons; on the light page it is as it was", async (w) => {
    const tab = openTab(w);
    await tab.shown(reads("JHN 1"), "John 1");
    hears(w, 1);
    const seen = (nodes) => {
      const mine = floating(nodes);
      return {
        capsule: mine.find((node) => node.type === "View" && /\boverflow-hidden rounded-full\b/.test(node.props.className ?? "")).props.className.replace("overflow-hidden rounded-full ", ""),
        words: [...new Set(mine.filter((node) => node.type === "Text").map((node) => /\btext-(?:white(?:\/\d+)?|plum-deep|plum|mauve)(?= |$)/.exec(node.props.className)[0]))],
        icons: [...new Set(mine.filter((node) => node.type === "Icon").map((node) => node.props.color))],
        discs: mine.filter((node) => node.type === "View" && /\bbg-(?:plum|rose|blush|white\/10)\b/.test(node.props.className ?? "")).map((node) => /\bbg-(?:plum|rose|blush|white\/10)\b/.exec(node.props.className)[0]),
      };
    };
    assert.deepEqual(seen(await tab.still()), { capsule: "border border-petal bg-card", words: ["text-plum-deep", "text-mauve", "text-plum"], icons: ["white", "#5B3A5E"], discs: ["bg-plum", "bg-blush", "bg-plum"] });
    reader(w).getState().setTheme("dark");
    assert.deepEqual(seen(await tab.still()), { capsule: "border border-white/15 bg-night-raised", words: ["text-white", "text-white/70"], icons: ["#3E2741", "#FFFFFF"], discs: ["bg-rose", "bg-white/10", "bg-rose"] });
    tab.close();
  });

  await test("Jesus' words are red where the index has them and the words are the ones it was made from: plain when the setting is off, when a verse's text is another, and in a translation whose publisher marks none, which the sheet says; on a pale colour the words stay ink and the red is the light page's", async (w) => {
    const index = JESUS("BSB").JHN["3"];
    // John 3 with words of the index's own lengths, but for verse 5, whose text is not the one the index knows.
    w.server.state.bibleBlocks = (chapter, translation, book) =>
      Array.from({ length: 12 }, (_, at) => {
        const places = book === "JHN" && chapter === 3 && at + 1 !== 5 ? index[at + 1] : undefined;
        const text = `Words of ${book} ${chapter}:${at + 1}.`;
        return { type: "verse", number: at + 1, text: places === undefined ? text : text.padEnd(places[0], "x"), poetic: false };
      });
    assert.ok(index["3"] !== undefined && index["5"] !== undefined && index["1"] === undefined, "the index has verses 3 and 5 and not verse 1");
    bible(w).getState().setLast({ bookId: "JHN", chapter: 3 });
    const tab = openTab(w);
    let nodes = await tab.shown(reads("JHN 3"), "John 3");
    // What is red in a verse: the words and their colour.
    const redIn = (all, number) => inside(all, wordsOfVerse(all, number)).filter((node) => node.type === "Text" && node.props.style?.color !== undefined).map((node) => [textOf(inside(all, node)).join(""), node.props.style.color]);
    assert.deepEqual([redIn(nodes, 1), redIn(nodes, 3), redIn(nodes, 5)], [[], [], []], "off until a person chooses it");
    reader(w).getState().setWordsOfJesus(true);
    nodes = await tab.still();
    const [length, start, end] = index["3"];
    const whole = "Words of JHN 3:3.".padEnd(length, "x");
    assert.deepEqual(redIn(nodes, 3), [[whole.slice(start, end), "#A8281F"]]);
    assert.deepEqual([redIn(nodes, 1), redIn(nodes, 5)], [[], []], "a verse with none, and a verse whose words are not the index's");
    // A verse that is Jesus' words from its first letter to its last.
    const [all] = Object.entries(index).find(([number, places]) => Number(number) <= 12 && number !== "5" && places.length === 3 && places[1] === 0 && places[2] === places[0]);
    assert.deepEqual(redIn(nodes, Number(all)), [[`Words of JHN 3:${all}.`.padEnd(index[all][0], "x"), "#A8281F"]]);
    assert.equal(textOf(inside(nodes, wordsOfVerse(nodes, 3))).join(""), `3 ${whole}`, "every word of the verse is there, once");
    assert.equal(versesOf(nodes).find((verse) => verse.number === 3).props.accessibilityLabel, `Verse 3. ${whole}`, "a screen reader hears the verse as before");
    reader(w).getState().setTheme("dark");
    nodes = await tab.still();
    assert.deepEqual(redIn(nodes, 3), [[whole.slice(start, end), "#FF8A7A"]], "a lighter red on the black page");
    // The ASV: no marks, and the sheet says so.
    await tab.press("Bible translation, Berean Standard Bible");
    tab.draw().find((node) => node.type === "Pressable" && node.props.accessibilityRole === "radio" && node.props.accessibilityLabel.startsWith("American Standard Version")).props.onPress();
    nodes = await tab.shown((all) => labelsOf(all, "Pressable").includes("Bible translation, American Standard Version"), "the ASV");
    assert.deepEqual(redIn(nodes, 3), []);
    nodes = await tab.press("Reading settings");
    assert.ok(textOf(nodes).includes("The American Standard Version doesn’t mark Jesus’ words."));
    tab.close();
    // A reflection's passage stands on blush in both themes: its words are ink.
    const over = await openOver(w, { reference: "Philippians 4:6-7" });
    nodes = await over.still();
    assert.match(wordsOfVerse(nodes, 6).props.className, /\btext-ink\b/);
    assert.match(wordsOfVerse(nodes, 5).props.className, /\btext-white\b/);
    over.close();
  });

  await test("the reader's settings on the phone: what is kept is read back, and a damaged save changes nothing it cannot read", async (w) => {
    const store = reader(w);
    const { READER_TEXT_SIZES } = w.use("@/constants/app");
    assert.deepEqual([store.getState().theme, store.getState().textSize, store.getState().spacing, store.getState().wordsOfJesus, store.getState().music], ["light", 17, "normal", false, "gentle-piano"]);
    assert.ok(READER_TEXT_SIZES.includes(17) && [...READER_TEXT_SIZES].every((size, at, all) => at === 0 || size > all[at - 1]));
    const { merge } = store.persist.getOptions();
    const kept = (saved) => { const { theme, textSize, spacing, wordsOfJesus, music } = merge(saved, store.getState()); return [theme, textSize, spacing, wordsOfJesus, music]; };
    assert.deepEqual(kept({ theme: "dark", textSize: 21, spacing: "relaxed", wordsOfJesus: true, music: "off" }), ["dark", 21, "relaxed", true, "off"]);
    assert.deepEqual(kept({ theme: "sepia", textSize: 18, spacing: "wide", wordsOfJesus: "yes", music: "jazz" }), ["light", 17, "normal", false, "gentle-piano"]);
    assert.deepEqual(kept(null), ["light", 17, "normal", false, "gentle-piano"]);
    // A save from before there was music keeps its page, and has the music every reader starts with.
    assert.deepEqual(kept({ theme: "dark", textSize: 21, spacing: "relaxed", wordsOfJesus: true }), ["dark", 21, "relaxed", true, "gentle-piano"]);
    assert.deepEqual(Object.keys(store.persist.getOptions().partialize(store.getState())).sort(), ["music", "spacing", "textSize", "theme", "wordsOfJesus"]);
    // It is how a phone shows a page, nothing of a person: a sign-out leaves it.
    assert.ok(!fs.readFileSync(path.join(REPO, "src", "services", "account.ts"), "utf8").includes("readerStore"));
  });

  await test("the index of Jesus' words holds places and never a word; every place lies inside its verse, in order; where the Bible's own files are on this machine every verse is of the length the index says and no place begins or ends on a space; the two reds can be read on every colour they stand on", async (w) => {
    const NEW_TESTAMENT = ["MAT", "MRK", "LUK", "JHN", "ACT", "ROM", "1CO", "2CO", "GAL", "EPH", "PHP", "COL", "1TH", "2TH", "1TI", "2TI", "TIT", "PHM", "HEB", "JAS", "1PE", "2PE", "1JN", "2JN", "3JN", "JUD", "REV"];
    const text = path.join(REPO, "bible-text");
    let verses = 0;
    for (const code of ["BSB", "KJV", "WEB"]) {
      const raw = fs.readFileSync(path.join(REPO, "src", "constants", "wordsOfJesus", `${code}.json`), "utf8");
      assert.ok(!/[a-z]{4}/.test(raw.replace(/"translation"|"books"/g, "")), `${code}: no word in the index`);
      const books = JESUS(code);
      for (const [book, chapters] of Object.entries(books)) {
        assert.ok(NEW_TESTAMENT.includes(book), `${code} ${book}`);
        const kept = fs.existsSync(text) ? JSON.parse(fs.readFileSync(path.join(text, `${code}-${book}.json`), "utf8")).chapters : null;
        for (const [chapter, list] of Object.entries(chapters)) {
          for (const [verse, places] of Object.entries(list)) {
            verses += 1;
            const where = `${code} ${book} ${chapter}:${verse}`;
            assert.ok(places.length >= 3 && places.length % 2 === 1 && places.every(Number.isInteger), where);
            let last = 0;
            for (let at = 1; at < places.length; at += 2) {
              assert.ok(places[at] >= last && places[at + 1] > places[at] && places[at + 1] <= places[0], where);
              last = places[at + 1];
            }
            if (kept === null) continue;
            const words = kept[chapter - 1].blocks.find((block) => block.type === "verse" && block.number === Number(verse)).text;
            assert.equal(words.length, places[0], where);
            for (let at = 1; at < places.length; at += 2) assert.ok(!/\s/.test(words[places[at]]) && !/\s/.test(words[places[at + 1] - 1]), where);
          }
        }
      }
    }
    assert.ok(verses > 6000, `${verses} verses`);
    const { marksWordsOfJesus, verseParts, wordsOfJesusIn } = w.use("@/utils/wordsOfJesus");
    assert.deepEqual(["BSB", "KJV", "WEB", "ASV"].map(marksWordsOfJesus), [true, true, true, false]);
    assert.deepEqual([wordsOfJesusIn("ASV", "JHN", 3), wordsOfJesusIn("BSB", "GEN", 1), wordsOfJesusIn("BSB", "JHN", 99)], [null, null, null]);
    assert.deepEqual(verseParts("He said, Come. And they came.", [29, 9, 14]), [{ text: "He said, ", ofJesus: false }, { text: "Come.", ofJesus: true }, { text: " And they came.", ofJesus: false }]);
    assert.deepEqual(verseParts("Come.", [5, 0, 5]), [{ text: "Come.", ofJesus: true }], "a whole verse");
    for (const places of [undefined, [30, 9, 14], [29, 9, 40], [29, 14, 9], [29, 9, 14, 12, 20]]) assert.deepEqual(verseParts("He said, Come. And they came.", places), [{ text: "He said, Come. And they came.", ofJesus: false }]);
    // The colours.
    const { colors } = w.use("@/constants/theme");
    const css = fs.readFileSync(path.join(REPO, "global.css"), "utf8");
    const token = (name) => new RegExp(`--color-${name}: (#[0-9A-Fa-f]{6});`).exec(css)[1];
    const light = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, at) => sum + c * [0.2126, 0.7152, 0.0722][at], 0);
    const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    assert.deepEqual([token("words-of-jesus"), token("words-of-jesus-night"), token("night")], [colors.wordsOfJesus, colors.wordsOfJesusNight, colors.night]);
    for (const under of ["linen", "blush", "mark-rose", "mark-gold", "mark-sage", "mark-lavender"]) assert.ok(contrast(colors.wordsOfJesus, token(under)) >= 4.5, under);
    assert.ok(contrast(colors.wordsOfJesusNight, colors.night) >= 7 && contrast(colors.rose, colors.night) >= 7);
  });
}

(async () => {
  await bibleChecks();
  await readerChecks();
  await listenChecks();
  await barChecks();
  await iconChecks();
  await plansChecks();
  await todayChecks();
  finished = true;
  for (const failure of failures) console.log(`  FAIL ${failure}`);
  console.log(`the five tabs: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) process.exit(1);
})();
