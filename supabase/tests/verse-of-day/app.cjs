// The prompt 51 checks: the verse of the day on the phone. They run the app's real TypeScript (the three hooks of the Bible
// home's card, the verse sheet's hook, the card and the sheet themselves, the verse's audio, the sample player and Scholar's
// Listen) in Node, on the journal-data world: the real supabase-js client against a fake Supabase whose read-bible answers a
// chapter in the translation asked for and whose read-bible-audio takes the verse by its place alone, with fakes of expo-audio's
// player and of the file system's download (the playback world's), on a virtual clock. The devotional's store is a small real
// zustand store, so a start is told from a report as the app tells it. The card and the sheet are drawn into a plain tree of
// what they hold. Every check ends by asserting that nothing refused was sent, that no event was, and that the development log
// holds no account, no place in the Bible and no translation.
//
//   node --no-warnings supabase/tests/verse-of-day/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/verse-of-day/app.cjs
//
// What it cannot show is the phone: the look, the sound and the share menu. Those are the walk-through's.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either);
//   FAILFAST=1 stops at the first failure; TIMINGS=1 prints how long each check took.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
// The journal-data world first: it hands zustand its small React when zustand first loads.
const W = require("../journal-data/world.cjs");
const P = require("../playback/world.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const { create } = require(path.join(REPO, "node_modules", "zustand"));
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
// An error nobody handled belongs to the check that was running.
let unhandled = null;
process.on("unhandledRejection", (error) => {
  unhandled = error;
});
process.on("exit", () => {
  if (finished) return;
  fs.writeSync(1, `${passed} passed, stopped while running: ${running}\n`);
  process.exitCode = 1;
});

const FORBIDDEN_IN_LOGS = ["user_a", "tokA", "John", "JHN", "Psalm", "PSA", "KJV", "BSB", "Words of", "file:///", "2026-", "2027-"];
const wanted = (name) => process.env.ONLY === undefined || process.env.ONLY.split("|").some((part) => name.includes(part));

// ------------------------------------------------------------------ the fakes of one check
function makePlayers() {
  const players = [];
  const modes = [];
  return {
    players,
    modes,
    live: () => players.filter((player) => !player.released).at(-1) ?? null,
    module: {
      setAudioModeAsync: async (mode) => void modes.push(mode),
      // constants/audio.ts names the recorder's format at load.
      AudioQuality: { HIGH: 96 },
      IOSOutputFormat: { MPEG4AAC: "aac " },
      createAudioPlayer: (source, options) => {
        const listeners = new Set();
        const player = {
          source,
          options,
          plays: 0,
          pauses: 0,
          released: false,
          addListener: (_event, fn) => {
            listeners.add(fn);
            return { remove: () => listeners.delete(fn) };
          },
          play: () => void (player.plays += 1),
          pause: () => void (player.pauses += 1),
          release: () => void (player.released = true),
          emit: (status) => [...listeners].forEach((fn) => fn(status)),
        };
        players.push(player);
        return player;
      },
    },
  };
}

function makeRig() {
  const { fs: files, script, calls: fsCalls } = P.makePlaybackFs();
  const audio = makePlayers();
  const bed = { ambientStops: 0, previewStops: 0 };
  // The devotional, as the player store shows it: `pause()` is the store's own, `report()` one of the player's reports.
  const devotional = create((set) => ({
    entryId: "entry-1",
    status: "paused",
    positionMs: 0,
    pauses: 0,
    pause: () => set((state) => ({ status: "paused", pauses: state.pauses + 1 })),
    stop: () => set({ status: "idle" }),
  }));
  const picture = { can: true, made: [], opened: [] };
  const jsx = (type, props, key) => ({ type, props, key });
  return {
    files,
    script,
    fsCalls,
    audio,
    bed,
    devotional,
    picture,
    navigated: [],
    fakes: {
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
      "expo-audio": audio.module,
      "expo-file-system": { File: files.File, Directory: files.Directory, Paths: files.Paths },
      "@/constants/images": { images: {}, playerScenes: Array.from({ length: 20 }, (_, index) => 100 + index) },
      "@/constants/sounds": { sampleDevotional: 1 },
      "@/constants/icons": { penIcon: { android: "edit_note", ios: "square.and.pencil" } },
      "@/store/playerStore": { __esModule: true, usePlayerStore: devotional },
      "@/services/ambientPlayer": {
        __esModule: true,
        stopAmbient: () => void (bed.ambientStops += 1),
        stopPreview: () => void (bed.previewStops += 1),
      },
      "@/services/revenuecat": { __esModule: true, refreshEntitlement: async () => undefined },
      "@/services/externalLinks": {
        __esModule: true,
        canOpenWhatsApp: async () => false,
        openSystemShareFile: async (uri) => void picture.opened.push(uri),
      },
      "@/services/wordCardShare": {
        __esModule: true,
        canShareWordPicture: () => picture.can,
        makeWordPicture: async (card) => {
          picture.made.push(card);
          return "file:///cache/share/1/card.jpg";
        },
        deleteWordPictures: () => undefined,
      },
      "@/components/Icon": { Icon: "Icon" },
      "@/components/Skeleton": { Skeleton: "Skeleton" },
      "@/components/PrimaryButton": { PrimaryButton: "PrimaryButton" },
      "@/components/BottomSheet": { BottomSheet: "BottomSheet" },
    },
  };
}

// A chapter's words name their own place, so a check can tell a verse, a chapter and a translation apart.
const wordsOf = (translation, book, chapter, verse) => `Words of ${translation} ${book} ${chapter} verse ${verse}.`;
const chapterBlocks = (chapter, translation, book) => [
  { type: "heading", text: "A heading" },
  ...Array.from({ length: 60 }, (_, index) => ({
    type: "verse",
    number: index + 1,
    text: wordsOf(translation, book, chapter, index + 1),
    poetic: false,
  })),
];

async function test(name, run, options = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  process.env.TZ = options.zone ?? "UTC";
  W.installClock();
  W.installVirtualDate();
  W.clock.now = options.now ?? Date.parse("2027-02-03T12:00:00Z");
  const rig = makeRig();
  const w = W.makeLiveWorld({ scholarPlayer: "real", verseAudio: "real", fakes: rig.fakes });
  w.rig = rig;
  w.server.state.bibleBlocks = chapterBlocks;
  Object.assign(w.use("@react-navigation/native"), {
    useNavigation: () => ({ navigate: (...args) => void rig.navigated.push(args) }),
  });
  Object.assign(w.use("react-native"), {
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    ActivityIndicator: "ActivityIndicator",
    StyleSheet: { create: (styles) => styles },
    useWindowDimensions: () => ({ width: 390, fontScale: 1.2 }),
  });
  try {
    await w.signIn();
    w.use("@/store/offlineStore").useOfflineStore.getState().setNet(true, true);
    await Promise.race([
      run(w),
      new Promise((_, reject) => {
        pendingLimit = realSetTimeout(() => reject(new Error("the check never finished: a promise was never settled")), CHECK_LIMIT_MS);
      }),
    ]);
    assert.deepEqual(w.server.state.violations, [], "the app sent something the server or AGENTS.md refuses");
    assert.deepEqual(w.analyticsCalls, [], "nothing about the verse of the day is an event");
    assert.equal(unhandled, null, "an error nobody handled");
    for (const line of w.logs) {
      for (const word of FORBIDDEN_IN_LOGS) {
        assert.ok(!line.includes(word), `the development log holds "${word}": ${line.slice(0, 120)}`);
      }
    }
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 7).join("\n    ")}`);
    if (process.env.FAILFAST) stopped = true;
  } finally {
    realClearTimeout(pendingLimit);
    w.close();
    W.uninstallVirtualDate();
    W.uninstallClock();
    process.env.TZ = "UTC";
    if (process.env.TIMINGS) {
      process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
    }
  }
}

// ------------------------------------------------------------------ helpers
const at = (iso) => ({ now: Date.parse(iso) });
const goTo = (iso) => void (W.clock.now = Date.parse(iso));
const setOnline = (w, online) => w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
const bodies = (w, name) => w.server.state.functionCalls.filter((call) => call.name === name).map((call) => call.body);
const kept = (w) => [...w.rig.files.files.keys()].filter((uri) => uri.startsWith("file:///cache/verse/")).map((uri) => uri.slice(20));
const verseOn = (w, date) => w.use("@/utils/verseOfDay").verseOfDayFor(date);
const sample = (w) => w.use("@/services/samplePlayer").getPlayingSample();
const chooseTranslation = (w, bibleTranslation) =>
  w.use("@/store/profilePrefsStore").useProfilePrefsStore.getState().saveSnapshot("user_a", {
    createdAt: "2026-10-01T12:00:00.000Z",
    subscriptionTier: "free",
    syncedAt: "2026-10-01T12:00:00.000Z",
    affirmationsEnabled: true,
    ambientSound: "off",
    ambientVolume: 0.5,
    bibleTranslation,
  });

async function until(check, what, rounds = 200) {
  for (let i = 0; i < rounds; i += 1) {
    if (check()) return;
    await W.settle(2);
  }
  throw new Error(`never happened: ${what}`);
}

// The verse of the day's own hooks in one component, as useDayVerse puts them together for Today (tabs/app.cjs draws that screen).
async function leaveHome(w) {
  w.setFocused(false);
  await W.settle();
}
function openHome(w) {
  const { useVerseOfDay } = w.use("@/hooks/useVerseOfDay");
  const { useVerseListen } = w.use("@/hooks/useVerseListen");
  const { useVerseShare } = w.use("@/hooks/useVerseShare");
  const { useVerseSheet } = w.use("@/hooks/useVerseSheet");
  const handle = w.renderHook(() => {
    const { state, retry } = useVerseOfDay();
    const verse = state.status === "ready" ? state.verse : null;
    return { state, retry, verse, listen: useVerseListen(verse), share: useVerseShare(), sheet: useVerseSheet() };
  });
  return { get now() { return handle.result.current; }, unmount: handle.unmount };
}
async function openReady(w) {
  const home = openHome(w);
  await until(() => home.now.state.status === "ready", "the verse read");
  await W.settle();
  return home;
}
async function openPlaying(w) {
  const home = await openReady(w);
  home.now.listen.toggle();
  await until(() => home.now.listen.listening === "playing" && w.rig.audio.live()?.plays === 1, "the verse playing");
  return home;
}

// A component drawn into the flat list of what it holds (its own small components drawn too).
function draw(element, out = []) {
  if (element === null || element === undefined || typeof element === "boolean") return out;
  if (Array.isArray(element)) element.forEach((child) => draw(child, out));
  else if (typeof element !== "object") out.push({ type: "text", text: String(element) });
  else if (typeof element.type === "function") draw(element.type(element.props), out);
  else {
    out.push({ type: element.type, props: element.props });
    draw(element.props.children, out);
  }
  return out;
}
const textOf = (nodes) => nodes.filter((node) => node.type === "text").map((node) => node.text);
const labels = (nodes) => nodes.map((node) => node.props?.accessibilityLabel).filter(Boolean);
const countOf = (nodes, type) => nodes.filter((node) => node.type === type).length;
function drawCard(w, home, extra = {}) {
  const { VerseOfDayCard } = w.use("@/components/bible/VerseOfDayCard");
  const { state, retry, listen, share } = home.now;
  // The card reads the theme's colours (2027-01-01), so it is drawn as React draws a component, where a hook has a place.
  const drawn = w.renderHook(() =>
    draw(
      VerseOfDayCard({
        state,
        onRetry: retry,
        listening: listen.listening,
        onListen: listen.toggle,
        saved: false,
        onSave: () => undefined,
        onShare: () => undefined,
        sharing: share.preparing,
        onMore: () => undefined,
        ...extra,
      }),
    ),
  );
  drawn.unmount();
  return drawn.result.current;
}
const words = (w) => w.use("@/constants/copy").copy.bible.verseOfDay;

// ================================================================== the words
async function textChecks() {
  await test("words: the card shows the verse as the server read it, in curly quotes as one paragraph, with its reference and translation, and reads as one element; the calendar's place is asked for by its chapter alone", async (w) => {
    const home = await openReady(w);
    const place = verseOn(w, "2027-02-03");
    assert.deepEqual(place, { book: "JHN", chapter: 3, first: 16, last: 16 });
    const spoken = wordsOf("BSB", "JHN", 3, 16);
    assert.deepEqual(home.now.verse, { date: "2027-02-03", place, reference: "John 3:16", text: spoken, translation: "BSB" });
    const card = drawCard(w, home);
    assert.deepEqual(textOf(card), ["Verse of the day", `“${spoken}”`, "John 3:16 · BSB"]);
    assert.equal(labels(card)[0], `Verse of the day. “${spoken}” John 3:16, Berean Standard Bible.`);
    assert.deepEqual(labels(card).slice(1), ["Listen to the verse of the day", "Save the verse of the day", "Share the verse of the day", "More for this verse"]);
    assert.equal(labels(drawCard(w, home, { saved: true }))[2], "Saved, the verse of the day");
    assert.deepEqual(bodies(w, "read-bible")[0], { bookId: "JHN", chapter: 3, translation: "BSB" });
  });

  await test("words: a range shows every verse of it, a psalm's lines flowing into the paragraph; its reference has a short hyphen", async (w) => {
    w.server.state.bibleBlocks = (chapter, translation, book) =>
      chapterBlocks(chapter, translation, book).map((block) =>
        block.type === "verse" ? { ...block, poetic: true, text: `${block.text}\nIts second line.` } : block,
      );
    const home = await openReady(w);
    const { book, chapter, first, last } = home.now.verse.place;
    assert.ok(last > first, "January 3 is a range");
    assert.equal(home.now.verse.reference, `Lamentations 3:${first}-${last}`);
    const shown = textOf(drawCard(w, home))[1];
    for (let verse = first; verse <= last; verse += 1) assert.ok(shown.includes(wordsOf("BSB", book, chapter, verse)), `verse ${verse}`);
    assert.ok(!shown.includes("\n") && !shown.includes(wordsOf("BSB", book, chapter, last + 1)), shown);
  }, at("2027-01-03T12:00:00Z"));

  await test("date: the card has the phone's own day: at 23:30 on December 31 in New York it is still December 31's verse, and in Auckland January 1's is there while London has December 31's", async (w) => {
    const home = await openReady(w);
    assert.equal(home.now.verse.date, "2026-12-31");
    assert.deepEqual(home.now.verse.place, verseOn(w, "2026-12-31"));
    assert.notDeepEqual(home.now.verse.place, verseOn(w, "2027-01-01"));
    home.unmount();
    process.env.TZ = "Pacific/Auckland";
    goTo("2026-12-31T12:00:00Z");
    assert.equal((await openReady(w)).now.verse.date, "2027-01-01");
  }, { ...at("2027-01-01T04:30:00Z"), zone: "America/New_York" });

  await test("date: the card turns over with the day, when the app returns to the front and when the home takes focus; Easter's verse is there on Easter alone", async (w) => {
    const home = await openReady(w);
    assert.deepEqual(home.now.verse.place, verseOn(w, "2027-03-27"));
    goTo("2027-03-28T06:00:00Z");
    await W.settle();
    assert.equal(home.now.verse.date, "2027-03-27", "nothing turns over by itself");
    w.appState.emit("active");
    await until(() => home.now.verse?.date === "2027-03-28", "the new day's verse");
    assert.deepEqual(home.now.verse.place, { book: "MAT", chapter: 28, first: 5, last: 6 });
    await leaveHome(w);
    goTo("2027-03-29T06:00:00Z");
    w.setFocused(true);
    await until(() => home.now.verse?.date === "2027-03-29", "the day after's");
    assert.deepEqual(home.now.verse.place, { book: "ROM", chapter: 8, first: 1, last: 2 });
  }, at("2027-03-27T21:00:00Z"));

  await test("translation: the card is in the person's translation, its foot and its spoken name too, and follows a new choice when the home takes focus", async (w) => {
    chooseTranslation(w, "KJV");
    const home = await openReady(w);
    assert.equal(home.now.verse.text, wordsOf("KJV", "JHN", 3, 16));
    const card = drawCard(w, home);
    assert.equal(textOf(card)[2], "John 3:16 · KJV");
    assert.ok(labels(card)[0].endsWith("John 3:16, King James Version."), labels(card)[0]);
    assert.deepEqual(bodies(w, "read-bible").map((body) => body.translation), ["KJV", "KJV"], "today's and tomorrow's");
    await leaveHome(w);
    chooseTranslation(w, "WEB");
    w.setFocused(true);
    await until(() => home.now.verse?.translation === "WEB", "the new choice");
    assert.equal(home.now.verse.text, wordsOf("WEB", "JHN", 3, 16));
  });

  await test("translation: while the server offers the BSB alone the card is the BSB's and says so, and Listen asks in it", async (w) => {
    w.server.state.bibleTranslations = ["BSB"];
    chooseTranslation(w, "KJV");
    const home = await openPlaying(w);
    assert.equal(home.now.verse.text, wordsOf("BSB", "JHN", 3, 16));
    assert.equal(textOf(drawCard(w, home))[2], "John 3:16 · BSB");
    assert.deepEqual(bodies(w, "read-bible-audio").map((body) => body.translation), ["BSB"]);
  });

  await test("tomorrow: while online the phone also reads tomorrow's chapter in the same translation, so tomorrow's card opens offline; offline it asks for nothing", async (w) => {
    chooseTranslation(w, "ASV");
    const home = await openReady(w);
    const tomorrow = verseOn(w, "2027-02-04");
    await until(() => bodies(w, "read-bible").length === 2, "tomorrow's chapter");
    assert.deepEqual(bodies(w, "read-bible")[1], { bookId: tomorrow.book, chapter: tomorrow.chapter, translation: "ASV" });
    setOnline(w, false);
    goTo("2027-02-04T08:00:00Z");
    w.appState.emit("active");
    await until(() => home.now.verse?.date === "2027-02-04", "tomorrow's card, offline");
    assert.equal(home.now.verse.text, wordsOf("ASV", tomorrow.book, tomorrow.chapter, tomorrow.first));
    await W.settle();
    assert.equal(bodies(w, "read-bible").length, 2, "nothing was asked for offline");
  });

  await test("offline: with nothing kept the card shows the reference alone and asks to connect, never a word of Scripture; the connection back, the verse comes", async (w) => {
    setOnline(w, false);
    const home = openHome(w);
    await until(() => home.now.state.status === "offline", "offline");
    const card = drawCard(w, home);
    assert.deepEqual(textOf(card), ["Verse of the day", "John 3:16", words(w).offline]);
    assert.equal(words(w).offline, "Connect to the internet to read today’s verse.");
    assert.equal(countOf(card, "Pressable") + countOf(card, "PrimaryButton"), 0, "nothing to listen to, share or open");
    home.now.listen.toggle();
    await W.settle();
    assert.deepEqual([w.rig.audio.players.length, w.rig.picture.made.length], [0, 0]);
    setOnline(w, true);
    await until(() => home.now.state.status === "ready", "the verse, once connected");
  });

  await test("error: a chapter the server cannot read, or one that lacks a verse of the passage, shows no Scripture and a way to try again, which reads it", async (w) => {
    w.server.state.functions["read-bible"].push(() => W.fnError(503, "BIBLE_UNAVAILABLE"), () => W.fnError(503, "BIBLE_UNAVAILABLE"));
    const home = openHome(w);
    await until(() => home.now.state.status === "error", "the error");
    const card = drawCard(w, home);
    assert.deepEqual(textOf(card), ["Verse of the day", "John 3:16", "We couldn’t open today’s verse."]);
    const [button] = card.filter((node) => node.type === "PrimaryButton");
    assert.equal(button.props.label, "Try again");
    button.props.onPress();
    await W.settle(1);
    await until(() => home.now.state.status === "ready", "the verse, tried again");
    home.unmount();
    // A chapter without verse 17: the passage is shown whole or not at all.
    const { passageText } = w.use("@/utils/bible");
    const blocks = chapterBlocks(3, "BSB", "JHN").filter((block) => block.number !== 17);
    assert.equal(passageText(blocks, 16, 18), null);
    assert.equal(passageText(blocks, 16, 16), wordsOf("BSB", "JHN", 3, 16));
  });

  await test("loading: until the chapter comes the card is two lines waiting, with no control", async (w) => {
    let release;
    w.server.state.gate = new Promise((resolve) => (release = resolve));
    const home = openHome(w);
    await W.settle();
    const card = drawCard(w, home);
    assert.deepEqual([home.now.state.status, countOf(card, "Skeleton"), countOf(card, "Pressable")], ["loading", 2, 0]);
    release();
    await until(() => home.now.state.status === "ready", "the verse");
  });
}

// ================================================================== the voice
async function voiceChecks() {
  await test("listen: the verse is asked for by its place and the card's translation, never by a date, downloaded once and played with no lock screen; the disc spins, then pauses, goes on from there, and plays again without asking", async (w) => {
    chooseTranslation(w, "KJV");
    const home = await openReady(w);
    w.rig.script.downloads.push({ ms: 800 });
    home.now.listen.toggle();
    await W.settle();
    assert.equal(home.now.listen.listening, "loading");
    let card = drawCard(w, home);
    assert.equal(countOf(card, "ActivityIndicator"), 1, "a spinner while the file comes");
    home.now.listen.toggle();
    await W.advance(800);
    await until(() => home.now.listen.listening === "playing", "the voice");
    assert.deepEqual(bodies(w, "read-bible-audio"), [
      { verseOfDay: { book: "JHN", chapter: 3, first: 16, last: 16 }, translation: "KJV" },
    ]);
    assert.deepEqual(kept(w), ["KJV-JHN-3-16-16.wav"]);
    const [player] = w.rig.audio.players;
    assert.deepEqual([player.source, player.options, player.plays], [{ uri: "file:///cache/verse/KJV-JHN-3-16-16.wav" }, { keepAudioSessionActive: false }, 1]);
    assert.equal(sample(w), "KJV-JHN-3-16-16", "the sample player says it plays the verse");
    assert.ok(labels(drawCard(w, home)).includes("Pause the verse of the day"));
    home.now.listen.toggle();
    await until(() => home.now.listen.listening === "idle", "paused");
    assert.deepEqual([player.pauses, player.released, sample(w)], [1, false, null]);
    home.now.listen.toggle();
    await until(() => home.now.listen.listening === "playing", "on again");
    assert.deepEqual([w.rig.audio.players.length, player.plays], [1, 2], "it goes on where it was");
    player.emit({ didJustFinish: true });
    await until(() => home.now.listen.listening === "idle", "the end");
    assert.equal(player.released, true);
    home.now.listen.toggle();
    await until(() => home.now.listen.listening === "playing", "heard again");
    assert.deepEqual([w.rig.audio.players.length, bodies(w, "read-bible-audio").length, w.rig.fsCalls.downloads.length], [2, 1, 1]);
    card = drawCard(w, home);
    assert.equal(countOf(card, "ActivityIndicator"), 0);
  });

  await test("listen: before the verse plays the others are quiet: the devotional pauses, the readings pause, the ambient bed, Profile's preview and Scholar's Listen stop", async (w) => {
    const home = await openReady(w);
    const scholar = w.use("@/services/scholarPlayer");
    w.server.state.functions["scholar-speak"].push(() => new Promise(() => undefined));
    void scholar.playScholarAnswer("message-1");
    await W.settle();
    assert.equal(scholar.getScholarListenState().phase, "preparing");
    w.rig.devotional.setState({ status: "playing" });
    home.now.listen.toggle();
    await until(() => home.now.listen.listening === "playing" && w.rig.audio.live()?.plays === 1, "the verse");
    assert.equal(w.rig.devotional.getState().status, "paused");
    assert.equal(w.readingAudio.pauses, 1);
    assert.deepEqual(w.rig.bed, { ambientStops: 1, previewStops: 1 });
    assert.equal(scholar.getScholarListenState().phase, "idle");
  });

  await test("the day with the Bible (prompt 59): the verse heard to its own end makes it, after a pause too; paused, cut by another voice, failed, left behind or stopped half way it does not", async (w) => {
    const days = () => w.use("@/db/bibleDays").listBibleDays();
    const again = async (home) => {
      home.now.listen.toggle();
      await until(() => home.now.listen.listening === "playing" && sample(w) !== null, "the verse again");
    };
    const home = await openPlaying(w);
    home.now.listen.toggle();
    await until(() => home.now.listen.listening === "idle", "paused");
    await again(home);
    w.rig.devotional.setState({ status: "playing" });
    await until(() => home.now.listen.listening === "idle", "cut by the devotional");
    w.rig.devotional.setState({ status: "paused" });
    await again(home);
    w.rig.audio.live().emit({ error: "broken" });
    await until(() => home.now.listen.listening === "idle", "failed");
    await again(home);
    w.setFocused(false);
    await until(() => sample(w) === null, "left behind");
    w.setFocused(true);
    await W.settle();
    await again(home);
    w.rig.audio.live().emit({ error: "broken", didJustFinish: true });
    await until(() => home.now.listen.listening === "idle", "failed at its end");
    await W.settle(20);
    assert.deepEqual(await days(), []);
    await again(home);
    home.now.listen.toggle();
    await until(() => home.now.listen.listening === "idle", "paused");
    await again(home);
    w.rig.audio.live().emit({ didJustFinish: true });
    await until(() => home.now.listen.listening === "idle", "heard");
    await W.settle(40);
    assert.deepEqual(await days(), ["2027-02-03"]);
    home.unmount();
  });

  await test("the day with the Bible: a voice's preview heard to its end makes none", async (w) => {
    await w.use("@/services/samplePlayer").playSample(7);
    w.rig.audio.live().emit({ didJustFinish: true });
    await W.settle(40);
    assert.deepEqual([sample(w), await w.use("@/db/bibleDays").listBibleDays()], [null, []]);
  });

  await test("one voice: the verse stops when a devotional starts to play and when Scholar's Listen starts", async (w) => {
    const home = await openPlaying(w);
    const first = w.rig.audio.live();
    w.rig.devotional.setState({ status: "playing" });
    await until(() => home.now.listen.listening === "idle", "the devotional took over");
    assert.deepEqual([first.released, sample(w)], [true, null]);
    w.rig.devotional.setState({ status: "paused" });
    home.now.listen.toggle();
    await until(() => w.rig.audio.live()?.plays === 1, "the verse again");
    w.server.state.functions["scholar-speak"].push(() => new Promise(() => undefined));
    void w.use("@/services/scholarPlayer").playScholarAnswer("message-1");
    assert.equal(sample(w), null, "Scholar's Listen took over");
    await until(() => home.now.listen.listening === "idle", "the card says so");
  });

  await test("one voice: only a start counts: a voice preview heard beside a devotional already playing is not cut by the devotional's next report", async (w) => {
    const player = w.use("@/services/samplePlayer");
    w.rig.devotional.setState({ status: "playing" });
    await player.playSample(7);
    w.rig.devotional.setState({ positionMs: 250 });
    w.rig.devotional.setState({ positionMs: 500 });
    assert.equal(player.getPlayingSample(), 7);
    await player.playSample(8);
    assert.equal(player.getPlayingSample(), 8, "another sound takes its place");
    assert.deepEqual(w.rig.audio.players.map((made) => [made.source, made.released]), [[7, true], [8, false]]);
    player.stopSample();
    assert.equal(player.getPlayingSample(), null);
  });

  await test("listen: the voice belongs to the home: it stops when the home loses focus and when the app leaves the front, does not start again by itself, and a file that comes after the person has gone does not play", async (w) => {
    const home = await openPlaying(w);
    w.setFocused(false);
    await until(() => sample(w) === null, "stopped with the focus");
    assert.equal(w.rig.audio.live(), null);
    w.setFocused(true);
    await W.settle();
    assert.equal(sample(w), null);
    home.now.listen.toggle();
    await until(() => w.rig.audio.live()?.plays === 1, "the verse again");
    w.appState.emit("background");
    assert.equal(sample(w), null, "stopped with the app");
    w.appState.emit("active");
    await W.settle();
    assert.equal(sample(w), null);
    w.use("@/services/verseAudio").clearVerseAudio();
    w.rig.script.downloads.push({ ms: 900 });
    const made = w.rig.audio.players.length;
    home.now.listen.toggle();
    await W.settle();
    w.setFocused(false);
    await W.advance(900);
    await W.settle();
    assert.deepEqual([w.rig.audio.players.length, sample(w), home.now.listen.notice.visible], [made, null, false]);
    w.setFocused(true);
    await W.settle();
    w.use("@/services/verseAudio").clearVerseAudio();
    w.rig.script.downloads.push({ ms: 900 });
    home.now.listen.toggle();
    await W.settle();
    w.appState.emit("background");
    await W.advance(900);
    await W.settle();
    assert.deepEqual([w.rig.audio.players.length, sample(w), home.now.listen.listening], [made, null, "idle"], "nor after the app has left the front");
  });

  await test("listen: when it cannot be heard a short line says why and goes: the server's switch off or a passage it does not have, no connection, a download that fails; nothing plays, and the devotional goes on", async (w) => {
    const home = await openReady(w);
    w.rig.devotional.setState({ status: "playing" });
    const said = async (what) => {
      home.now.listen.toggle();
      await until(() => home.now.listen.notice.visible, what);
      const { message } = home.now.listen.notice;
      assert.equal(home.now.listen.listening, "idle", what);
      await W.advance(2600);
      assert.equal(home.now.listen.notice.visible, false, "it goes by itself");
      return message;
    };
    const answers = w.server.state.functions["read-bible-audio"];
    const { audioUnavailable, audioOffline } = words(w);
    assert.deepEqual([audioUnavailable, audioOffline], ["This verse can’t be read aloud right now.", "Connect to the internet to hear this verse."]);
    for (const [status, code] of [[503, "AUDIO_OFF"], [404, "NOT_FOUND"], [503, "SPEECH_UNAVAILABLE"]]) {
      answers.push(() => W.fnError(status, code));
      assert.equal(await said(code), audioUnavailable, code);
    }
    answers.push(() => Promise.reject(new TypeError("Network request failed")));
    assert.equal(await said("no answer"), audioOffline);
    w.rig.script.downloads.push({ error: "the connection was lost" });
    assert.equal(await said("the download"), audioUnavailable);
    setOnline(w, false);
    const asked = bodies(w, "read-bible-audio").length;
    assert.equal(await said("offline"), audioOffline);
    assert.equal(bodies(w, "read-bible-audio").length, asked, "offline nothing is asked for");
    assert.deepEqual([w.rig.audio.players.length, w.rig.devotional.getState().status, kept(w)], [0, "playing", []]);
  });

  await test("files: a cache that cannot be read is asked past: the verse is fetched again, and the disc never hangs", async (w) => {
    const home = await openReady(w);
    const { File } = w.rig.files;
    const size = Object.getOwnPropertyDescriptor(File.prototype, "exists");
    let broken = true;
    Object.defineProperty(File.prototype, "exists", {
      configurable: true,
      get() {
        if (broken) {
          broken = false;
          throw new Error("the cache cannot be read");
        }
        return size.get.call(this);
      },
    });
    home.now.listen.toggle();
    await until(() => home.now.listen.listening === "playing", "the verse all the same");
    assert.equal(bodies(w, "read-bible-audio").length, 1);
  });

  await test("files: the phone keeps today's verse in the translation shown and no other, plays it offline, and sign-out deletes it", async (w) => {
    const home = await openPlaying(w);
    assert.deepEqual(kept(w), ["BSB-JHN-3-16-16.wav"]);
    await leaveHome(w);
    setOnline(w, false);
    w.setFocused(true);
    await W.settle();
    home.now.listen.toggle();
    await until(() => w.rig.audio.live()?.plays === 1, "the kept file, offline");
    setOnline(w, true);
    await leaveHome(w);
    chooseTranslation(w, "KJV");
    w.setFocused(true);
    await until(() => home.now.verse?.translation === "KJV", "another translation");
    home.now.listen.toggle();
    await until(() => sample(w) === "KJV-JHN-3-16-16" && w.rig.audio.live()?.plays === 1, "the KJV's voice");
    assert.deepEqual(kept(w), ["KJV-JHN-3-16-16.wav"]);
    goTo("2027-02-04T08:00:00Z");
    w.appState.emit("active");
    await until(() => home.now.verse?.date === "2027-02-04", "the next day");
    home.now.listen.toggle();
    const next = verseOn(w, "2027-02-04");
    const name = `KJV-${next.book}-${next.chapter}-${next.first}-${next.last}`;
    await until(() => sample(w) === name, "the next day's voice");
    assert.deepEqual(kept(w), [`${name}.wav`]);
    w.use("@/services/verseAudio").clearVerseAudio();
    assert.deepEqual([sample(w), kept(w)], [null, []]);
    has(read("src/services/account.ts"), "clearVerseAudio();", "sign-out");
  });
}

// ================================================================== Share and More
async function actionChecks() {
  await test("share: the picture is the word card's, with the verse, its reference and translation at the foot, and the scene of the day of the year; where none can be made the text says the same", async (w) => {
    chooseTranslation(w, "KJV");
    const home = await openReady(w);
    const quoted = `“${wordsOf("KJV", "JHN", 3, 16)}”`;
    // What useDayVerse hands over: the verse as it is, its own headline and its date's scene.
    const share = () => {
      const { text, reference, translation, date } = home.now.verse;
      const scene = w.use("@/utils/verseOfDay").dayOfYear(date) % 20;
      return home.now.share.share({ headline: "Verse of the day", text, reference, translation, scene });
    };
    assert.equal(await share(), true, "the share menu has closed");
    assert.equal(w.rig.picture.opened.length, 1);
    // February 3 is the year's 34th day: scene 34 - 20.
    assert.deepEqual(w.rig.picture.made, [
      { headline: "Verse of the day", detail: quoted, reference: "John 3:16 · KJV", scene: 14, width: 350, fontScale: 1.2 },
    ]);
    w.rig.picture.can = false;
    assert.equal(await share(), false, "the panel is open");
    await until(() => home.now.share.panel.text !== null, "the panel");
    const { message } = w.use("@/constants/copy").copy.reflection.share;
    assert.equal(home.now.share.panel.text, message(quoted, "John 3:16", "KJV"));
    assert.ok(home.now.share.panel.text.includes(quoted) && home.now.share.panel.text.includes("John 3:16 (KJV)"), home.now.share.panel.text);
  });

  await test("more: the sheet names the passage and its three actions lead to the chapter by the reference, to Scholar with the question, and to an entry of the person's own named by it", async (w) => {
    const home = await openReady(w);
    const { sheet } = home.now;
    sheet.openPassage({ book: "PHP", chapter: 4, first: 6, last: 7 });
    await until(() => home.now.sheet.visible, "the sheet");
    assert.equal(home.now.sheet.content.reference, "Philippians 4:6-7");
    const { VerseSheet } = w.use("@/components/bible/VerseSheet");
    // Drawn where a hook has a place: its rows read the theme's colours (2027-01-01).
    const drawSheet = (props) => {
      const drawn = w.renderHook(() => draw(VerseSheet({ visible: true, content: { reference: "John 3:16", showPro: false }, onClose() {}, onAskScholar() {}, ...props })));
      drawn.unmount();
      return drawn.result.current;
    };
    const actions = drawSheet({ onReadChapter() {}, onWrite() {} });
    assert.deepEqual(textOf(actions), ["John 3:16", "Read the whole chapter", "Ask Scholar about this", "Write about this verse"]);
    assert.deepEqual(labels(drawSheet({ content: { reference: "John 3:16", showPro: true } })), ["Ask Scholar about this, Pro"]);
    for (const [action, expected] of [
      ["readChapter", ["BibleChapter", { reference: "Philippians 4:6-7" }]],
      ["askScholar", ["Conversation", { compose: "type", prefill: "What does Philippians 4:6-7 mean?" }]],
      ["writeAbout", ["NewEntry", { mode: "write", origin: "today", title: "Philippians 4:6-7", returnTo: "back" }]],
    ]) {
      home.now.sheet.openPassage({ book: "PHP", chapter: 4, first: 6, last: 7 });
      await until(() => home.now.sheet.visible, action);
      home.now.sheet[action]();
      await until(() => !home.now.sheet.visible, `${action} closes the sheet`);
      assert.deepEqual(w.rig.navigated.at(-1), expected, action);
    }
    assert.equal(home.now.sheet.openVerse, undefined, "a tapped verse opens no sheet (prompt 52)");
  });

  await test("write: an entry opened with the passage as its name has nothing to lose until the person writes, records or changes the name, so leaving it asks nothing before that", async () => {
    const screen = read("src/screens/journal/NewEntryScreen.tsx");
    // The screen's own two lines, run as they are written.
    const line = (name) => {
      const found = new RegExp(`^  const ${name} = ([^;]+);$`, "m").exec(screen);
      assert.ok(found, `${name} is one line`);
      return found[1];
    };
    const values = ["isPrayer", "name", "text", "hasAudio", "editId", "changed", "route"];
    const keeps = new Function(...values, `const named = ${line("named")}; return ${line("hasContent")};`);
    const open = (title, { name = title ?? "", text = "", hasAudio = false } = {}) =>
      keeps(true, name, text, hasAudio, undefined, false, { params: { title } });
    for (const title of ["Isaiah 9:6", "2 Peter 1-3"]) {
      assert.equal(open(title), false, `${title}: the name the app filled in`);
      assert.equal(open(title, { name: `${title} ` }), false, "a space is not a change");
      assert.equal(open(title, { name: "" }), false, "a name taken away leaves nothing");
      assert.equal(open(title, { name: "For my sister" }), true, "a name of the person's own");
      assert.equal(open(title, { text: "Thank You." }), true, "words");
      assert.equal(open(title, { hasAudio: true }), true, "a recording");
    }
    assert.equal(open(undefined), false, "a blank entry");
    assert.equal(open(undefined, { name: "My new job" }), true, "a name alone, on an entry opened without one");
    assert.equal(keeps(false, "", "", false, undefined, false, { params: {} }), false, "a blank reflection");
    assert.equal(keeps(true, "My new job", "Words.", false, "an-entry", false, { params: {} }), false, "an edit with nothing changed");
    assert.equal(keeps(true, "My new job", "Words.", false, "an-entry", true, { params: {} }), true, "an edit with something changed");
    has(screen, 'usePreventRemove((allowed || isPrayer) && !asking && (phase !== "editing" || hasContent), ', "what leaving asks by");
  });

  await test("reference: a passage is written as reflections write one: one verse, a range with a short hyphen, a psalm in the singular", async (w) => {
    const { passageReference } = w.use("@/utils/bible");
    assert.equal(passageReference("PSA", 46, 10, 10), "Psalm 46:10");
    assert.equal(passageReference("PHP", 4, 6, 7), "Philippians 4:6-7");
    assert.equal(passageReference("1JN", 4, 19, 19), "1 John 4:19");
  });
}

// ================================================================== the shipped files
async function sourceChecks() {
  await test("source: the card stands on Today alone (2026-12-28), in every state it has, under the way in and before the plan's card; the sheet is the card's More alone; nothing holds a color, a call or a log of its own", async (w) => {
    const today = read("src/screens/journal/JournalFeedScreen.tsx");
    has(today, "\n      <VerseOfDayCard {...day.card} />\n", "drawn whatever Today shows");
    const order = ["{wordStack}", "{wayIn}", "<VerseOfDayCard", "<GuidedPrayerRow", "<ReadingCard />", "<ListenAgainCard"].map((part) => today.indexOf(`      ${part}`));
    assert.ok(order.every((at, index) => at > 0 && (index === 0 || at > order[index - 1])), `the order of Today: ${order}`);
    const day = read("src/hooks/useDayVerse.ts");
    has(day, "sheet.openPassage(verse.place)", "More");
    has(day, "scene = dayOfYear(date) % playerScenes.length", "its date's scene");
    has(day, "headline: copy.bible.verseOfDay.pictureHeadline", "its own headline");
    has(today, '<Toast message={day.notice.message} visible={day.notice.visible} tone="note" />', "a toast that does not say done");
    const drawnIn = (element, dir = "src") =>
      fs.readdirSync(path.join(REPO, dir), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? drawnIn(element, `${dir}/${entry.name}`)
          : /\.tsx$/.test(entry.name) && read(`${dir}/${entry.name}`).includes(element) ? [entry.name] : [],
      );
    assert.deepEqual(drawnIn("<VerseOfDayCard"), ["JournalFeedScreen.tsx"]);
    assert.deepEqual(drawnIn("<VerseSheet"), ["JournalFeedScreen.tsx"], "a tapped verse opens no sheet since prompt 52");
    for (const file of [
      "src/components/bible/VerseOfDayCard.tsx",
      "src/components/bible/VerseSheet.tsx",
      "src/hooks/useDayVerse.ts",
      "src/hooks/useVerseOfDay.ts",
      "src/hooks/useVerseListen.ts",
      "src/hooks/useVerseShare.ts",
      "src/hooks/useVerseSheet.ts",
      "src/services/verseAudio.ts",
      "src/utils/verseOfDay.ts",
    ]) {
      const text = read(file);
      assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(text), `${file}: a raw color`);
      assert.ok(!/\bfetch\(|console\.|analytics|haptics/.test(text), `${file}: no call, log, event or haptic of its own`);
    }
    assert.ok(!/verse_of_day/i.test(read("src/services/analyticsPolicy.ts")), "no event about the verse");
    assert.deepEqual(Object.keys(words(w)).sort(), [
      "audioOffline", "audioUnavailable", "eyebrow", "listen", "more", "offline", "pause", "pictureHeadline", "retry", "share", "unavailable",
    ]);
  });

  await test("source: the privacy policy says the voice also reads the verse of the day, in its three places", async () => {
    const policy = read("docs/privacy-policy.md");
    assert.equal(policy.split("the verse of the day").length - 1, 3);
  });
}

async function main() {
  await textChecks();
  await voiceChecks();
  await actionChecks();
  await sourceChecks();
  finished = true;
  console.log(`verse of the day app: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) {
    console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
    process.exit(1);
  }
  process.exit(0);
}
void main();
