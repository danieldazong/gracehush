// The prompt 58 checks: the guided prayer of the day on the phone, but for its sound (reading-plans/listen.cjs plays it, on the fake
// playlist). They run the app's real TypeScript in Node on the journal-data world: the real gateway against a fake read-bible-audio, the
// service that keeps the words, the Bible home's row and the prayer's screen, drawn into a plain tree by bible-marks/screens.cjs. The
// reading player is a stand-in that writes what a check says into the real store. The prayers here are made up. Every check ends by
// asserting that nothing refused was sent, that nothing here was an event or a haptic, and that the development log says nothing of it.
//
//   node --no-warnings supabase/tests/guided-prayer/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/guided-prayer/app.cjs
//
// What it cannot show is the phone: the look, the ring's movement and the sound. Those are the walk-through's.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either);
//   FAILFAST=1 stops at the first failure; TIMINGS=1 prints how long each check took.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const P = require("../playback/world.cjs");
const { drawWith, labelsOf, makeRig, only, openScreen, textOf, until } = require("../bible-marks/screens.cjs");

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

// ------------------------------------------------------------------ the prayers of the checks
const DATE = "2026-12-24";
const NEXT = "2026-12-25";
const [OLD, NEW] = ["aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"];
const say = (part, version) => ({ kind: "words", part, text: `Made-up words ${part}${version === NEW ? ", corrected" : ""}.` });
const quiet = (ms) => ({ kind: "quiet", ms });
const momentsOf = (version) => [
  say(1, version), quiet(1_000), { kind: "verse", part: 2 }, quiet(1_500), say(3, version), quiet(20_000),
  say(4, version), quiet(20_000), say(5, version), quiet(30_000), say(6, version), quiet(2_000),
];
const prayerAs = (version) => ({ version, moments: momentsOf(version) });
const FOLDER = "file:///cache/prayer/";

// ------------------------------------------------------------------ one check
const FORBIDDEN_IN_LOGS = /user_a|tokA|Psalm|John|Luke|Isaiah|Made-up|Words of|file:|2026-|2027-|[1-3A-Z][A-Z]{2}-\d+-\d+-\d+/;
async function test(name, run, options = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = Date.parse(`${DATE}T12:00:00Z`);
  const rig = makeRig();
  Object.assign(rig, options.rig);
  const { fs: files } = P.makePlaybackFs();
  // The reading player, as the screen sees it: what was asked of it, and a listen that begins as the real one does.
  const player = { asked: [], prayers: [] };
  const ask = (what) => () => void player.asked.push(what);
  Object.assign(rig, { files, player });
  const w = W.makeLiveWorld({
    guidedPrayer: "real",
    fakes: {
      ...rig.fakes,
      "expo-file-system": { File: files.File, Directory: files.Directory, Paths: files.Paths },
      // constants/audio.ts names the recorder's format at load.
      "expo-audio": { AudioQuality: { HIGH: 96 }, IOSOutputFormat: { MPEG4AAC: "aac " } },
      "@/services/readingPlayer": {
        __esModule: true,
        startReadings: async () => undefined,
        startPrayer: async (input) => {
          player.prayers.push(input);
          heard(w, { prayer: keyOf(input.prayer), position: 0, status: "loading", isBuffering: true });
        },
        stopReadings: () => {
          player.asked.push("stop");
          heard(w, {});
        },
        retryReadings: ask("retry"),
        toggleReadings: ask("toggle"),
        nextInPrayer: ask("next"),
        previousInPrayer: ask("previous"),
        pauseReadings: ask("pause"),
        clearReadingAudio: async () => undefined,
      },
    },
  });
  w.rig = rig;
  w.server.state.bibleBlocks = (chapter, translation, book) =>
    Array.from({ length: 60 }, (_, index) => ({ type: "verse", number: index + 1, text: `Words of ${translation} ${book} ${chapter}:${index + 1}.`, poetic: false }));
  drawWith(w, rig);
  try {
    await w.signIn();
    setOnline(w, options.offline !== true);
    await Promise.race([
      run(w),
      new Promise((_, reject) => {
        pendingLimit = realSetTimeout(() => reject(new Error("the check never finished: a promise was never settled")), CHECK_LIMIT_MS);
      }),
    ]);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the server or AGENTS.md refuses");
    assert.deepEqual(w.analyticsCalls, [], "the row and the screen send no event");
    assert.deepEqual(w.hapticsCalls, [], "nothing here buzzes");
    assert.equal(unhandled, null, "an error nobody handled");
    for (const line of w.logs) assert.ok(!FORBIDDEN_IN_LOGS.test(line), `the development log says too much: ${line.slice(0, 80)}`);
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 9).join("\n    ")}`);
    if (process.env.FAILFAST) stopped = true;
  } finally {
    realClearTimeout(pendingLimit);
    w.close();
    W.uninstallVirtualDate();
    W.uninstallClock();
    if (process.env.TIMINGS) {
      process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
    }
  }
}

// ------------------------------------------------------------------ helpers
const setOnline = (w, online) => {
  w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
  w.server.state.offline = !online;
};
const keyOf = ({ book, chapter, first, last }) => `${book}-${chapter}-${first}-${last}`;
const placeOn = (w, date) => w.use("@/utils/verseOfDay").verseOfDayFor(date);
const referenceOn = (w, date) => {
  const { book, chapter, first, last } = placeOn(w, date);
  return w.use("@/utils/bible").passageReference(book, chapter, first, last);
};
// The prayer of a date's verse, as its file in the bucket is.
const putPrayer = (w, date = DATE, version = OLD) => void (w.server.state.guidedPrayers[keyOf(placeOn(w, date))] = prayerAs(version));
const questions = (w) => w.server.state.functionCalls.filter((call) => call.name === "read-bible-audio").map((call) => call.body);
const service = (w) => w.use("@/services/guidedPrayer");
const words = (w) => w.use("@/constants/copy").copy.bible.prayer;
const onPhone = (w) => [...w.rig.files.files.keys()].filter((uri) => uri.startsWith(FOLDER)).map((uri) => uri.slice(FOLDER.length)).sort();
// Files an earlier use of the app left in the prayer's folder.
async function leave(w, ...given) {
  const { File, Directory } = w.rig.files;
  const folder = new Directory("file:///cache/prayer");
  folder.create({ idempotent: true });
  for (const [name, content] of given) await new File(folder, name).write(content);
}
// What the reading player's store says, as the real player writes it.
const heard = (w, given) => {
  const { READING_PLAYER_IDLE, useReadingPlayerStore } = w.use("@/store/readingPlayerStore");
  useReadingPlayerStore.setState({ ...READING_PLAYER_IDLE, ...given });
};
const goOnTo = (w, given) => w.use("@/store/readingPlayerStore").useReadingPlayerStore.setState({ status: "playing", isBuffering: false, ...given });
const chooseTranslation = (w, bibleTranslation) => {
  const prefs = w.use("@/store/profilePrefsStore").useProfilePrefsStore;
  prefs.getState().saveSnapshot("user_a", { ...prefs.getState().byUser.user_a.server, bibleTranslation });
};
// The app comes back to the front.
const toFront = async (w) => {
  w.appState.emit("background");
  w.appState.emit("active");
  await W.settle(10);
};
const comeAndGo = async (w) => {
  w.setFocused(false);
  await W.settle(4);
  w.setFocused(true);
  await W.settle(10);
};

const rowLabel = (w) => `${words(w).row}. ${words(w).minutes}`;
const hasRow = (w, nodes) => labelsOf(nodes, "Pressable").includes(rowLabel(w));
// The Bible home, drawn once its verse of the day is there.
async function openHome(w) {
  const home = openScreen(w, w.use("@/screens/bible/BibleScreen").BibleScreen);
  await home.shown((nodes) => labelsOf(nodes, "Pressable").includes("Share the verse of the day"), "the verse of the day");
  return home;
}
// The prayer's screen, as the row opens it.
const openPrayer = (w, date = DATE) => openScreen(w, w.use("@/screens/bible/GuidedPrayerScreen").GuidedPrayerScreen, { route: { params: { date } } });
async function openStarted(w) {
  const screen = openPrayer(w);
  await screen.shown(() => w.rig.player.prayers.length === 1, "the prayer started");
  return screen;
}
// The wide buttons under the words ("Try again", and the two at the end).
const wide = (nodes) => nodes.filter((node) => node.type === "PrimaryButton").map((node) => node.props);
const tryAgain = async (w, screen) => {
  const [retry, ...others] = wide(screen.draw());
  assert.deepEqual([retry.label, others], [words(w).retry, []]);
  retry.onPress();
  await screen.still();
};
// The words of the screen by their color: what is heard now is in ink.
const inInk = (nodes) => nodes.filter((node) => node.type === "Text" && /text-ink\b/.test(node.props.className ?? "")).map((node) => String(node.props.children));

// ================================================================== the row and what the phone knows
async function rowChecks() {
  await test("row: on a day with a prayer the home asks once, by the passage alone, and shows it right under the verse's card; opened again, back in the front or looked at anew it asks nothing more", async (w) => {
    putPrayer(w);
    const home = await openHome(w);
    const nodes = await home.shown((drawn) => hasRow(w, drawn), "the row");
    assert.deepEqual(questions(w), [{ guidedPrayer: placeOn(w, DATE) }], "one question, with no version, no part and no date");
    const buttons = labelsOf(nodes, "Pressable");
    assert.equal(buttons[buttons.indexOf("More for this verse") + 1], rowLabel(w), "right after the verse of the day's own buttons");
    const row = only(nodes, rowLabel(w));
    assert.equal(row.props.accessibilityHint, "Opens the guided prayer and reads it aloud");
    assert.deepEqual([textOf(nodes).includes("Pray with today’s verse"), textOf(nodes).includes("About 3 minutes")], [true, true]);
    await comeAndGo(w);
    await toFront(w);
    setOnline(w, false);
    setOnline(w, true);
    await home.still();
    const second = await openHome(w);
    await second.shown((drawn) => hasRow(w, drawn), "the row of another home");
    assert.equal(questions(w).length, 1);
    assert.deepEqual(onPhone(w), [`${keyOf(placeOn(w, DATE))}.json`], "and the words are kept on the phone");
    await home.press(rowLabel(w));
    assert.deepEqual(w.rig.navigated.at(-1), ["GuidedPrayer", { date: DATE }]);
  });

  for (const [what, change] of [
    ["no prayer that day", () => undefined],
    ["the prayers switched off", (w) => { putPrayer(w); w.server.state.guidedPrayerOff = true; }],
    ["a function from before them", (w) => { w.server.state.forceResponse = ({ body }) => (body?.guidedPrayer === undefined ? undefined : W.fnError(400, "INVALID_REQUEST")); }],
  ]) {
    await test(`row: ${what}: nothing is shown, it is asked once a session however often the tab opens, and nothing is kept on the phone, so one uploaded today shows at the next start`, async (w) => {
      change(w);
      const home = await openHome(w);
      const asked = () => w.server.state.requests.filter((request) => request.body?.guidedPrayer !== undefined).length;
      await until(() => asked() === 1, "the question");
      await comeAndGo(w);
      await toFront(w);
      assert.equal(hasRow(w, await home.still()), false);
      assert.equal(asked(), 1);
      assert.deepEqual(onPhone(w), []);
    });
  }

  await test("row: no answer keeps nothing: it is asked again when the tab is opened, when the app returns to the front and when the connection returns, and shows once it is had", async (w) => {
    putPrayer(w);
    let failing = true;
    const asked = () => w.server.state.requests.filter((request) => request.body?.guidedPrayer !== undefined).length;
    w.server.state.forceResponse = ({ body }) => (failing && body?.guidedPrayer !== undefined ? W.fnError(500, "INTERNAL") : undefined);
    const home = await openHome(w);
    await until(() => asked() === 1, "the first question");
    assert.equal(hasRow(w, await home.still()), false);
    await comeAndGo(w);
    assert.equal(asked(), 2, "the tab opened again");
    await toFront(w);
    assert.equal(asked(), 3, "back in the front");
    setOnline(w, false);
    await W.settle(10);
    await comeAndGo(w);
    assert.equal(asked(), 3, "offline nothing is asked");
    failing = false;
    setOnline(w, true);
    await home.shown((nodes) => hasRow(w, nodes), "the row, once the connection is back");
    assert.equal(asked(), 4);
  });

  await test("row: the connection's return is enough by itself, though nothing on the card changed", async (w) => {
    putPrayer(w);
    let failing = true;
    w.server.state.forceResponse = ({ body }) => (failing && body?.guidedPrayer !== undefined ? W.fnError(500, "INTERNAL") : undefined);
    const verse = { date: DATE, place: placeOn(w, DATE), reference: referenceOn(w, DATE), text: "Words.", translation: "BSB" };
    const row = w.renderHook(() => w.use("@/hooks/useGuidedPrayer").useHasPrayer(verse));
    await until(() => w.server.state.requests.some((request) => request.body?.guidedPrayer !== undefined), "the first question");
    await W.settle(10);
    assert.equal(row.result.current, false);
    setOnline(w, false);
    await W.settle(10);
    failing = false;
    setOnline(w, true);
    await until(() => row.result.current === true, "asked again, and there");
    row.unmount();
  });

  await test("row: the words kept from earlier today show it offline with no question, and online too; a copy that is not a prayer is asked for anew and written again", async (w) => {
    const key = keyOf(placeOn(w, DATE));
    putPrayer(w, DATE, NEW);
    await leave(w, [`${key}.json`, JSON.stringify(prayerAs(OLD))]);
    // The verse's own words came from the server earlier today too.
    const { book, chapter } = placeOn(w, DATE);
    setOnline(w, true);
    await w.use("@/data/bibleRepository").readChapter(book, chapter, "BSB");
    setOnline(w, false);
    const home = await openHome(w);
    await home.shown((nodes) => hasRow(w, nodes), "the row, offline");
    setOnline(w, true);
    await comeAndGo(w);
    assert.deepEqual(questions(w), [], "the day's words are known: the first part of a listen says whether they changed");
    assert.equal(service(w).knownPrayer(placeOn(w, DATE)).version, OLD);
    for (const broken of ["{", JSON.stringify({ version: "../../x", moments: momentsOf(OLD) }), JSON.stringify({ version: OLD, moments: [quiet(1_000)] })]) {
      service(w).forgetGuidedPrayer();
      await leave(w, [`${key}.json`, broken]);
      const before = questions(w).length;
      await service(w).lookForPrayer(placeOn(w, DATE));
      assert.equal(questions(w).length, before + 1, broken.slice(0, 30));
      assert.deepEqual(JSON.parse(await new w.rig.files.File(`${FOLDER}${key}.json`).text()), prayerAs(NEW));
    }
  }, { offline: true });

  await test("row: the next day's verse asks for its own prayer, and the day before's words and parts go; the silences stay, and so does all of a prayer that is still playing", async (w) => {
    putPrayer(w);
    putPrayer(w, NEXT, NEW);
    const [today, next] = [DATE, NEXT].map((date) => keyOf(placeOn(w, date)));
    const home = await openHome(w);
    await home.shown((nodes) => hasRow(w, nodes), "the row");
    await until(() => onPhone(w).length === 1, "the words kept");
    const ofToday = [`${today}-${OLD}-1.wav`, `KJV-${today}.wav`, `${today}.json`];
    await leave(w, [ofToday[0], "sound"], [ofToday[1], "sound"], ["quiet-20000.wav", "silence"], ["PSA-1-1-1-cccccccccccccccc-1.wav", "older"]);
    heard(w, { prayer: today, position: 7, status: "playing" });
    W.clock.now = Date.parse(`${NEXT}T00:01:00Z`);
    await toFront(w);
    await home.shown(() => questions(w).length === 2, "the next day's question");
    assert.deepEqual(questions(w)[1], { guidedPrayer: placeOn(w, NEXT) });
    await until(() => onPhone(w).includes(`${next}.json`), "its words kept");
    assert.deepEqual(onPhone(w), [...ofToday, `${next}.json`, "quiet-20000.wav"].sort(), "a prayer that runs over midnight keeps its parts");
    await home.press(rowLabel(w));
    assert.deepEqual(w.rig.navigated.at(-1), ["GuidedPrayer", { date: NEXT }]);
    // Heard to its end: at the next day's look only the next day's is left.
    heard(w, {});
    service(w).forgetGuidedPrayer();
    await leave(w, [ofToday[0], "sound"], [ofToday[1], "sound"], [ofToday[2], "words"], ["quiet-20000.wav", "silence"]);
    await service(w).lookForPrayer(placeOn(w, NEXT));
    assert.deepEqual(onPhone(w), [`${next}.json`, "quiet-20000.wav"].sort());
  });

  await test("service: two looks at once are one question; an answer that comes after everything was let go of is dropped, and nothing stays on the phone", async (w) => {
    putPrayer(w);
    const place = placeOn(w, DATE);
    let answer;
    w.server.state.gate = new Promise((resolve) => (answer = resolve));
    const looks = [service(w).lookForPrayer(place), service(w).lookForPrayer({ ...place })];
    await until(() => w.server.state.requests.some((request) => request.body?.guidedPrayer !== undefined), "the question");
    // Sign-out, while the answer is on its way.
    service(w).forgetGuidedPrayer();
    answer();
    w.server.state.gate = null;
    await Promise.all(looks);
    await W.settle(10);
    assert.equal(questions(w).length, 1);
    assert.equal(service(w).knownPrayer(place), null);
    assert.deepEqual(onPhone(w), []);
    await service(w).lookForPrayer(place);
    assert.equal(questions(w).length, 2, "the next account asks for itself");
    assert.equal(service(w).knownPrayer(place).version, OLD);
    service(w).forgetGuidedPrayer();
    assert.deepEqual([service(w).knownPrayer(place), onPhone(w), w.rig.files.dirs.has("file:///cache/prayer")], [null, [], false]);
  });

  await test("service: an answer that is not a prayer is no answer: nothing is shown or kept, and it is asked again", async (w) => {
    const place = placeOn(w, DATE);
    const good = prayerAs(OLD);
    const wrong = [
      { ...good, version: "a/../../b" },
      { ...good, moments: [] },
      { ...good, moments: [quiet(20_000)] },
      { ...good, moments: [{ kind: "words", part: 1, text: "" }] },
      { ...good, moments: [{ kind: "words", part: 0, text: "Made-up words." }] },
      { ...good, moments: [...good.moments, { kind: "quiet", ms: 3_600_000 }] },
      { ...good, moments: [...good.moments, { kind: "picture" }] },
      { moments: good.moments },
    ];
    for (const [index, answer] of wrong.entries()) {
      w.server.state.guidedPrayers[keyOf(place)] = answer;
      await service(w).lookForPrayer(place);
      assert.equal(service(w).knownPrayer(place), null, `answer ${index}`);
      assert.equal(questions(w).length, index + 1);
      assert.deepEqual(onPhone(w), []);
    }
  });
}

// ================================================================== the prayer's screen
async function screenChecks() {
  await test("screen: it opens the prayer of its date and starts it by itself, with the verse in the person's translation; leaving it ends the listen, unless something else has the player by then", async (w) => {
    putPrayer(w);
    chooseTranslation(w, "KJV");
    const screen = await openStarted(w);
    const place = placeOn(w, DATE);
    const reference = referenceOn(w, DATE);
    assert.deepEqual(w.rig.player.prayers, [{ prayer: place, date: DATE, reference, ...prayerAs(OLD) }]);
    const nodes = await screen.shown((drawn) => labelsOf(drawn, "View").length === 1, "the verse");
    const verse = `“Words of KJV ${place.book} ${place.chapter}:${place.first}.`;
    assert.ok(labelsOf(nodes, "View")[0].startsWith(verse), "read as one element, as on the home");
    assert.ok(labelsOf(nodes, "View")[0].endsWith(`${reference}, King James Version.`));
    assert.ok(textOf(nodes).includes(`${reference} · KJV`));
    screen.close();
    assert.deepEqual(w.rig.player.asked, ["stop"]);
    const again = openPrayer(w);
    await again.shown(() => w.rig.player.prayers.length === 2, "started again");
    heard(w, { journeyId: "journey", day: 3, status: "playing" });
    again.close();
    assert.deepEqual(w.rig.player.asked, ["stop"], "the day's readings are not stopped");
  });

  await test("screen: a prayer that runs over midnight stays itself, words and verse, while the home goes on to the next day's", async (w) => {
    putPrayer(w);
    putPrayer(w, NEXT, NEW);
    const home = await openHome(w);
    await home.shown((nodes) => hasRow(w, nodes), "the row");
    const screen = await openStarted(w);
    goOnTo(w, { position: 6 });
    W.clock.now = Date.parse(`${NEXT}T00:00:30Z`);
    await toFront(w);
    await home.shown(() => service(w).knownPrayer(placeOn(w, NEXT)) !== null, "the home has the next day's");
    const nodes = await screen.still();
    assert.deepEqual(textOf(nodes).filter((text) => text.startsWith("Made-up")), [1, 3, 4, 5, 6].map((part) => `Made-up words ${part}.`));
    assert.ok(textOf(nodes).includes(`${referenceOn(w, DATE)} · BSB`));
    assert.deepEqual(inInk(nodes), ["Made-up words 4."]);
    assert.equal(w.rig.player.prayers.length, 1);
    // The row tapped just before midnight, and its screen opened just after it.
    screen.close();
    const late = openPrayer(w, DATE);
    await late.shown(() => w.rig.player.prayers.length === 2, "the day before's prayer");
    assert.deepEqual([w.rig.player.prayers[1].prayer, w.rig.player.prayers[1].date], [placeOn(w, DATE), DATE]);
  });

  await test("screen: left before its words came, nothing starts behind the person's back; the same after “Try again”", async (w) => {
    putPrayer(w);
    let answer;
    w.server.state.gate = new Promise((resolve) => (answer = resolve));
    const screen = openPrayer(w);
    await screen.still();
    screen.close();
    answer();
    w.server.state.gate = null;
    await until(() => service(w).knownPrayer(placeOn(w, DATE)) !== null, "the words came");
    await W.settle(10);
    assert.deepEqual(w.rig.player.prayers, []);
    service(w).forgetGuidedPrayer();
    w.server.state.guidedPrayers = {};
    const again = openPrayer(w);
    await again.shown((nodes) => textOf(nodes).includes(words(w).unavailable), "no prayer any more");
    putPrayer(w);
    service(w).forgetGuidedPrayer();
    w.server.state.gate = new Promise((resolve) => (answer = resolve));
    await tryAgain(w, again);
    again.close();
    answer();
    w.server.state.gate = null;
    await W.settle(20);
    assert.deepEqual(w.rig.player.prayers, []);
  });

  await test("screen: the words stand in the order they are heard, the verse among them, “Take a moment” in each silence; what is heard now is in ink, the rest in mauve, and a screen reader is told nothing meanwhile", async (w) => {
    putPrayer(w);
    const screen = await openStarted(w);
    goOnTo(w, { position: 0 });
    const pause = "Take a moment";
    const verse = `“Words of BSB ${placeOn(w, DATE).book} `;
    let nodes = await screen.shown((drawn) => textOf(drawn).some((text) => text.startsWith(verse)), "the verse");
    const column = textOf(nodes).filter((text) => text.startsWith("Made-up") || text.startsWith(verse) || text === pause);
    const spoken = [1, 3, 4, 5, 6].map((part) => `Made-up words ${part}.`);
    assert.deepEqual(column, [spoken[0], column[1], spoken[1], pause, spoken[2], pause, spoken[3], pause, spoken[4]]);
    assert.ok(column[1].startsWith(verse), "the verse after the opening");
    for (const [position, now] of [[0, "Made-up words 1."], [4, "Made-up words 3."], [5, pause], [10, "Made-up words 6."]]) {
      goOnTo(w, { position, positionMs: 100 });
      nodes = await screen.still();
      assert.deepEqual(inInk(nodes), [now], `moment ${position}`);
      assert.equal(labelsOf(nodes, "Pressable").includes(position === 5 ? "Go on" : "Next part"), true, "the last button in a silence");
      assert.equal(nodes.filter((node) => node.type === "Animated.View").length, position === 5 ? 2 : 0, "the ring fills in its own silence alone");
    }
    assert.ok(nodes.filter((node) => node.props?.accessibilityElementsHidden === true).length === 3, "the rings say nothing to a screen reader");
    assert.deepEqual(w.rig.said, []);
  });

  await test("screen: each state says its one line and offers what can be done: preparing, playing, a part that is late, paused, offline, failed, taken away, over", async (w) => {
    putPrayer(w);
    const screen = await openStarted(w);
    const lines = words(w);
    const all = [lines.preparing, lines.private, lines.offline, lines.failed, lines.unavailable];
    const shown = async (given) => {
      heard(w, { prayer: keyOf(placeOn(w, DATE)), position: 0, ...given });
      const nodes = await screen.still();
      return {
        line: textOf(nodes).filter((text) => all.includes(text)),
        buttons: [...labelsOf(nodes, "Pressable").slice(1), ...wide(nodes).map(({ label }) => label)],
        spins: nodes.some((node) => node.type === "ActivityIndicator"),
        words: textOf(nodes).filter((text) => text.startsWith("Made-up")).length,
        nodes,
      };
    };
    const { nodes: first, ...preparing } = await shown({ status: "loading", isBuffering: true });
    assert.deepEqual(preparing, { line: [lines.preparing], buttons: ["Go back", "Play the prayer", "Next part"], spins: true, words: 5 });
    assert.equal(only(first, "Play the prayer").props.disabled, true, "nothing to play yet");
    assert.equal(only(first, "Go back").props.disabled, true, "nothing before the opening");
    const steps = [
      [{ status: "playing", isBuffering: false, positionMs: 500 }, [lines.private], ["Go back", "Pause the prayer", "Next part"], false],
      [{ status: "loading", isBuffering: true, position: 5, positionMs: 20_000 }, [lines.private], ["Go back", "Pause the prayer", "Go on"], true],
      [{ status: "playing", isBuffering: true, position: 6, positionMs: 0 }, [lines.private], ["Go back", "Pause the prayer", "Next part"], true],
      [{ status: "paused", position: 7, positionMs: 4_000 }, [lines.private], ["Go back", "Play the prayer", "Go on"], false],
      [{ status: "offline", position: 5 }, [lines.offline], [lines.retry], false],
      [{ status: "failed", position: 5 }, [lines.failed], [lines.retry], false],
      [{ status: "done", position: 11 }, [], [lines.speak, lines.done], false],
    ];
    for (const [given, line, buttons, spins] of steps) {
      const { nodes, ...now } = await shown(given);
      assert.deepEqual(now, { line, buttons, spins, words: 5 }, JSON.stringify(given));
      if (given.status === "done") assert.deepEqual(inInk(nodes), [], "nothing is heard any more");
    }
    assert.equal(only((await shown({ status: "playing", position: 10, positionMs: 1 })).nodes, "Next part").props.disabled, true, "nothing after the closing");
    // Its buttons are the player's own.
    await shown({ status: "playing", position: 5, positionMs: 1 });
    for (const label of ["Go back", "Pause the prayer", "Go on"]) await screen.press(label);
    assert.deepEqual(w.rig.player.asked, ["previous", "toggle", "next"]);
    await shown({ status: "failed", position: 5 });
    await tryAgain(w, screen);
    assert.equal(w.rig.player.asked.at(-1), "retry", "a part that could not be had is asked for again");
  });

  await test("screen: words that cannot be had: offline it says so over the verse, with no prayer it says that; “Try again” asks anew and begins; a prayer taken away since leaves the verse alone", async (w) => {
    putPrayer(w);
    const screen = openPrayer(w);
    await screen.shown((nodes) => textOf(nodes).includes(words(w).offline), "offline");
    setOnline(w, true);
    await tryAgain(w, screen);
    await screen.shown(() => w.rig.player.prayers.length === 1, "begun");
    // The player found that the server has other words now: it let go of these.
    putPrayer(w, DATE, NEW);
    service(w).forgetGuidedPrayer();
    heard(w, { prayer: keyOf(placeOn(w, DATE)), position: 0, status: "unavailable" });
    const nodes = await screen.shown((drawn) => textOf(drawn).includes(words(w).unavailable), "taken away");
    assert.equal(textOf(nodes).some((text) => text.startsWith("Made-up")), false, "the old words leave");
    assert.ok(textOf(nodes).includes(`${referenceOn(w, DATE)} · BSB`), "the verse stays");
    await tryAgain(w, screen);
    await screen.shown((drawn) => textOf(drawn).includes("Made-up words 1, corrected."), "the new words");
    assert.equal(w.rig.player.prayers.at(-1).version, NEW);
  }, { offline: true });

  await test("screen: at the end “Speak your prayer” opens an entry of the person's own, named by the reference, with the microphone waiting and the way back here; “Done” goes back; the end is said once", async (w) => {
    putPrayer(w);
    const screen = await openStarted(w);
    heard(w, { prayer: keyOf(placeOn(w, DATE)), position: 11, status: "done" });
    const [speak, done] = wide(await screen.shown((drawn) => wide(drawn).length === 2, "the end"));
    speak.onPress();
    assert.deepEqual(w.rig.navigated.at(-1), ["NewEntry", { mode: "speak", origin: "today", title: referenceOn(w, DATE), returnTo: "back" }]);
    done.onPress();
    assert.deepEqual(w.rig.navigated.at(-1), ["back"]);
    await screen.still();
    assert.deepEqual(w.rig.said, ["The prayer has ended."]);
    const beside = (drawn) => drawn.some((node) => node.type === "View" && node.props.className === "flex-row-reverse gap-3");
    assert.equal(beside(screen.draw()), true);
    for (const size of [{ width: 320, height: 568, fontScale: 1 }, { width: 390, height: 844, fontScale: 1.3 }]) {
      w.rig.window = size;
      screen.close();
      const small = openPrayer(w);
      await small.shown(() => true, "drawn");
      heard(w, { prayer: keyOf(placeOn(w, DATE)), position: 11, status: "done" });
      const drawn = await small.shown((found) => wide(found).length === 2, "the end");
      assert.equal(beside(drawn), false, `one above the other at ${size.width} and ${size.fontScale}`);
      small.close();
    }
  });

  for (const reduceMotion of [false, true]) {
    await test(`screen: the column follows the voice until it is scrolled by hand, and again once a control is pressed${reduceMotion ? "; it jumps under Reduce Motion, and the ring is whole and still" : ""}`, async (w) => {
      putPrayer(w);
      // Each moment stands 200 under the one before it.
      let row = 0;
      w.rig.yOf = () => 200 * row++;
      const screen = await openStarted(w);
      await screen.still();
      w.rig.scrolls.length = 0;
      goOnTo(w, { position: 4 });
      await screen.still();
      assert.deepEqual(w.rig.scrolls.at(-1), { y: 400 - 72, animated: !reduceMotion });
      const at = w.rig.scrolls.length;
      screen.draw().find((node) => node.type === "ScrollView").props.onScrollBeginDrag();
      goOnTo(w, { position: 5 });
      await screen.still();
      assert.equal(w.rig.scrolls.length, at, "it stays where the person put it");
      await screen.press("Go on");
      goOnTo(w, { position: 6 });
      await screen.still();
      assert.deepEqual(w.rig.scrolls.at(-1), { y: 800 - 72, animated: !reduceMotion }, "back with the voice");
    }, { rig: { reduceMotion } });
  }
}

// ================================================================== the pure rules and the shipped files
async function sourceChecks() {
  await test("pure: next goes to what the screen shows and previous to the last words; a silence is a whole WAV of zeros in the voice's format; a prayer's key names its files", async (w) => {
    const { closingMoment, isShown, nextMoment, prayerKey, previousMoment, quietWav, readPrayer } = w.use("@/utils/guidedPrayer");
    const moments = momentsOf(OLD);
    const every = [...moments.keys()];
    assert.deepEqual(every.filter((index) => isShown(moments[index])), [0, 2, 4, 5, 6, 7, 8, 9, 10], "a breath is not drawn");
    assert.deepEqual(every.map((index) => nextMoment(moments, index)), [2, 2, 4, 4, 5, 6, 7, 8, 9, 10, null, null]);
    assert.deepEqual(every.map((index) => previousMoment(moments, index)), [null, 0, 0, 2, 2, 4, 4, 6, 6, 8, 8, 10]);
    assert.equal(closingMoment(moments), 10);
    assert.equal(prayerKey({ book: "PSA", chapter: 46, first: 10, last: 10 }), "PSA-46-10-10");
    for (const ms of [1_000, 1_500, 2_000, 20_000, 30_000]) assert.equal(quietWav(ms).length, 44 + (ms * 48_000) / 1_000);
    assert.ok(quietWav(1_000).subarray(44).every((byte) => byte === 0));
    assert.deepEqual(readPrayer({ ...prayerAs(OLD), more: 1 }), prayerAs(OLD), "nothing but what is known is kept");
  });

  await test("source: the screen and the row record nothing, log nothing, send no event and hold no color; the words are copy.ts's; the row stands after the verse's card; sign-out lets go of the words after the player", async () => {
    const files = ["src/screens/bible/GuidedPrayerScreen.tsx", "src/components/bible/GuidedPrayerRow.tsx", "src/components/bible/QuietRing.tsx", "src/hooks/useGuidedPrayer.ts", "src/services/guidedPrayer.ts", "src/utils/guidedPrayer.ts"];
    for (const file of files) {
      const code = read(file);
      for (const word of [/recorder|useRecorder|AudioRecorder/i, /console\./, /\btrack\(/, /#[0-9a-f]{3,8}\b/i, /rgba?\(/, /haptic/i, /fetch\(/]) {
        assert.ok(!word.test(code), `${file} holds ${word}`);
      }
    }
    const home = read("src/screens/bible/BibleScreen.tsx");
    assert.ok(home.indexOf("<VerseOfDayCard") < home.indexOf("<GuidedPrayerRow"), "after the verse's card");
    assert.ok(home.indexOf("<GuidedPrayerRow") < home.indexOf("{journeys.length > 0 ? ("), "and before the plans");
    const account = read("src/services/account.ts");
    assert.ok(account.indexOf("await clearReadingAudio();") < account.indexOf("forgetGuidedPrayer();"));
    has(read("src/navigation/RootNavigator.tsx"), '<Stack.Screen name="GuidedPrayer" component={GuidedPrayerScreen} />', "its route");
    has(read("src/navigation/types.ts"), "GuidedPrayer: { date: string };", "its params");
    const screen = read("src/screens/bible/GuidedPrayerScreen.tsx");
    has(screen, 'mode: "speak", origin: "today"', "an entry of the person's own, never a whole reflection");
    assert.ok(!/useNavigation\(|HelpLine|Paywall/.test(screen));
    // One place says a prayer was heard.
    const player = read("src/services/readingPlayer.ts");
    assert.equal(player.split('track("guided_prayer_finished", {})').length, 2);
    assert.equal(player.split('track("guided_prayer_started", {})').length, 2);
  });

  await test("source: the copy says what the app does, in the product's voice, and never hurries or counts", async (w) => {
    const lines = words(w);
    assert.deepEqual(Object.keys(lines).length, 19);
    for (const [name, line] of Object.entries(lines)) {
      assert.ok(typeof line === "string" && line.length > 0, name);
      assert.ok(!/['"]|\p{Extended_Pictographic}/u.test(line), `${name}: typographic marks and no emoji`);
      assert.ok(!/streak|missed|behind|must|should|hurry|Gracehush/.test(line), name);
    }
  });
}

(async () => {
  await rowChecks();
  await screenChecks();
  await sourceChecks();
  finished = true;
  const total = passed + failures.length;
  if (failures.length === 0) {
    fs.writeSync(1, `guided prayer app: ${passed} of ${total} checks passed\n`);
  } else {
    fs.writeSync(1, `guided prayer app: ${passed} of ${total} checks passed, ${failures.length} FAILED:\n\n - ${failures.join("\n - ")}\n`);
    process.exitCode = 1;
  }
})();
