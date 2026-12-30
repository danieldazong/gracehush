// Onboarding's own screen (2026-12-30): the question "How did you hear about GraceHush?" with the one switch that asks for usage data, which
// left the Home tab that day. The app's real TypeScript in Node on the journal-data world, the real screen drawn into a plain tree by
// bible-marks/screens.cjs, pressing its own buttons. What a yes sends, and that a no sends nothing, is ../analytics/run.cjs's, with the
// real service; the store's saved form is ../profile-sync/run.cjs's. What none of them can show is how it looks: that is the phone's.
//
//   node --no-warnings supabase/tests/onboarding/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/onboarding/app.cjs
//   ONLY=<text> runs the checks whose name holds that text; FAILFAST=1 stops at the first failure.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { drawWith, labelsOf, makeRig, openScreen, textOf } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
let passed = 0;
const failures = [];
let running = null;
let finished = false;
let stopped = false;
process.on("exit", () => {
  if (finished) return;
  fs.writeSync(1, `${passed} passed, stopped while running: ${running}\n`);
  process.exitCode = 1;
});
const wanted = (name) => process.env.ONLY === undefined || process.env.ONLY.split("|").some((part) => name.includes(part));
const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((name) => [name, name])) });

// `token`: a build that has a PostHog token, as every shipped one has.
async function test(name, run, { token = true } = {}) {
  if (!wanted(name) || stopped) return;
  running = name;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = Date.parse("2026-12-30T12:00:00Z");
  const rig = makeRig();
  Object.assign(rig.fakes, {
    "@/components/BenefitList": host("BenefitList"),
    "@/components/StepProgress": { __esModule: true, ONBOARDING_STEPS: 4, StepProgress: "StepProgress", TOTAL_STEPS: 5 },
    "@/components/WelcomeScenes": host("WelcomeScenes"),
    "@/components/Wordmark": host("Wordmark"),
    "@/components/ReminderTimePicker": { ...host("ReminderTimePicker"), openAndroidTimeDialog: () => undefined },
    "@/constants/images": { images: {}, onboardingScenes: [], playerScenes: [] },
    "@/services/notifications": { __esModule: true, getNotificationPermission: async () => "granted", requestNotificationPermission: async () => "granted" },
    "@/services/recorder": { __esModule: true, getMicPermission: async () => "granted", requestMicPermission: async () => "granted" },
    "@/services/samplePlayer": { __esModule: true, isSamplePlaying: () => false, playSample: () => undefined, stopSample: () => undefined, subscribeSample: () => () => undefined },
  });
  rig.native.BackHandler = { addEventListener: () => ({ remove: () => undefined }) };
  const w = W.makeLiveWorld({ fakes: rig.fakes });
  w.rig = rig;
  drawWith(w, rig);
  w.use("@/constants/env").analyticsEnv = token ? { status: "ok", token: "phc_test", host: "https://example.org" } : { status: "off" };
  try {
    const store = w.use("@/store/onboardingStore").useOnboardingStore;
    await store.persist.rehydrate();
    const screen = openScreen(w, w.use("@/screens/onboarding/OnboardingScreen").OnboardingScreen);
    await screen.still();
    await run({ w, store, screen, words: w.use("@/constants/copy").copy.onboarding });
    screen.close();
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 9).join("\n    ")}`);
    if (process.env.FAILFAST) stopped = true;
  } finally {
    w.close();
    W.uninstallVirtualDate();
    W.uninstallClock();
  }
}

// ------------------------------------------------------------------ helpers
const primary = (nodes) => {
  const found = nodes.filter((node) => node.type === "PrimaryButton");
  assert.equal(found.length, 1);
  return found[0].props;
};
async function next(screen) {
  const button = primary(screen.draw());
  assert.ok(!button.disabled, `"${button.label}" waits`);
  button.onPress();
  return screen.still();
}
const switches = (nodes) => nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityRole === "switch");
const isOn = (nodes) => {
  const [found, ...more] = switches(nodes);
  assert.ok(found && more.length === 0, "one switch");
  const drawn = nodes.find((node) => node.type === "Switch");
  assert.equal(drawn.props.value, found.props.accessibilityState.checked, "what is drawn is what is said");
  return found.props.accessibilityState.checked;
};
const consentOf = (store) => store.getState().analyticsConsent;
const sent = (w) => w.analyticsCalls.map(([name, props]) => [name, props]);

(async () => {
  await test("the question holds the one switch for usage data, right over Continue, off; it says what is shared and what never is; the other steps have none", async ({ store, screen, words }) => {
    assert.deepEqual(switches(screen.draw()), [], "the Welcome");
    const nodes = await next(screen);
    assert.ok(textOf(nodes).includes(words.source.title));
    assert.equal(isOn(nodes), false, "off until the person turns it on");
    assert.deepEqual([words.source.share.title, words.source.share.body], ["Share my answer and anonymous usage data", "Never your words, prayers or recordings."]);
    for (const line of [words.source.share.title, words.source.share.body]) assert.ok(textOf(nodes).includes(line), line);
    assert.deepEqual([switches(nodes)[0].props.accessibilityLabel, switches(nodes)[0].props.accessibilityHint], [words.source.share.title, words.source.share.body]);
    const at = (type) => nodes.findIndex((node) => node.type === type);
    const lastTile = nodes.findLastIndex((node) => node.type === "Pressable" && node.props.accessibilityRole === "radio");
    assert.ok(lastTile < at("Switch") && at("Switch") < at("PrimaryButton"), "the answers, the switch, Continue");
    await screen.press(words.source.options.church);
    assert.deepEqual(switches(await next(screen)), [], "Rhythm");
    assert.deepEqual(switches(await next(screen)), [], "Permissions");
    assert.equal(consentOf(store), "unset", "left alone it is no yes and no no");
  });

  await test("a yes counts when Continue takes it, with the answer the person ended on; nothing is said before; the last step then reports the end of onboarding", async ({ w, store, screen, words }) => {
    await next(screen);
    await screen.press(words.source.share.title);
    assert.deepEqual([isOn(screen.draw()), consentOf(store)], [true, "unset"], "turned on, and not yet taken");
    await screen.press(words.source.options.tiktok);
    await screen.press(words.source.options.church);
    assert.equal(consentOf(store), "unset", "a tile takes nothing either");
    await next(screen);
    assert.deepEqual([consentOf(store), store.getState().acquisitionSource], ["granted", "church"]);
    assert.deepEqual(sent(w), []);
    await next(screen);
    await next(screen);
    assert.equal(store.getState().hasCompletedOnboarding, true);
    assert.deepEqual(sent(w), [["onboarding_completed", { permissions_prompted: true }]], "once, as onboarding ends (the service sends nothing without a yes)");
    assert.deepEqual([...new Set(w.hapticsCalls.map((call) => [call].flat()[0]))], ["selection"], "a changed choice ticks, as Profile's switch does");
  });

  await test("Skip shares nothing, whatever the switch says, and Continue waits for an answer; gone back to, a yes already given shows, and turned off it is a no", async ({ store, screen, words }) => {
    await next(screen);
    await screen.press(words.source.share.title);
    assert.equal(primary(screen.draw()).disabled, true, "a switch is no answer");
    await screen.press(words.source.skip);
    assert.deepEqual([consentOf(store), store.getState().acquisitionSource], ["unset", "skipped"]);
    await screen.press(words.rhythm.back);
    assert.equal(isOn(screen.draw()), false, "and it is off again");
    await screen.press(words.source.options.google);
    await screen.press(words.source.share.title);
    await next(screen);
    assert.equal(consentOf(store), "granted");
    await screen.press(words.rhythm.back);
    assert.equal(isOn(screen.draw()), true);
    await screen.press(words.source.share.title);
    assert.equal(consentOf(store), "granted", "until Continue");
    await next(screen);
    assert.equal(consentOf(store), "declined");
  });

  await test("a build with no PostHog token asks nothing: no switch, and the answer goes nowhere", async ({ store, screen, words }) => {
    const nodes = await next(screen);
    assert.deepEqual([switches(nodes), labelsOf(nodes, "Pressable").includes(words.source.share.title)], [[], false]);
    await screen.press(words.source.options.youtube);
    await next(screen);
    assert.equal(consentOf(store), "unset");
  }, { token: false });

  await test("nothing else asks for it: the Home tab's card is gone, and Profile's switch stays", async ({ w }) => {
    const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");
    assert.equal(fs.existsSync(path.join(REPO, "src/components/AnalyticsConsentCard.tsx")), false);
    assert.doesNotMatch(read("src/screens/journal/JournalFeedScreen.tsx"), /onsent|analytics/i);
    assert.equal("consent" in w.use("@/constants/copy").copy.journal, false);
    assert.match(read("src/screens/profile/ProfileScreen.tsx"), /setAnalyticsConsent\(sharing \? "declined" : "granted"\)/);
  });

  finished = true;
  for (const failure of failures) console.log(`  FAIL ${failure}`);
  console.log(`onboarding: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) process.exit(1);
})();
