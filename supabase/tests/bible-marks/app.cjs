// The prompt 52 checks: highlights and saved verses on the phone. They run the app's real TypeScript in Node on the journal-data
// world: the real supabase-js client against a fake Supabase whose bible_marks has the migration's grants and checks, the real
// database, queue and sync engine, and the real screens (the chapter reader, a reading plan's day, the Bible home and the list),
// drawn into a plain tree of what they hold, each component with a frame of its own, so a check taps a verse and presses the bar's
// own buttons. Every check ends by asserting that nothing refused was sent, that no event but the translation's own was, that
// nothing buzzed for a mark, and that the development log holds no account, no place in the Bible and no color.
//
//   node --no-warnings supabase/tests/bible-marks/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/bible-marks/app.cjs
//
// What it cannot show is the phone: the colors, the bar over the page, the clipboard and the share menu. Those are the
// walk-through's. The words of a verse here are placeholders.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either);
//   FAILFAST=1 stops at the first failure; TIMINGS=1 prints how long each check took.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");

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

const FORBIDDEN_IN_LOGS = /user_a|tokA|JHN|John|PSA|Psalm|ROM|\b(rose|gold|sage|lavender)\b|Words of|2026-/;
const wanted = (name) => process.env.ONLY === undefined || process.env.ONLY.split("|").some((part) => name.includes(part));

// ------------------------------------------------------------------ the Bible of the checks
// The 22 places the four translations do not all print (counted over the 264 book files on 2026-12-23), as the translations that
// lack them.
const LEFT_OUT = [
  ...["ACT 8:37", "ACT 15:34", "ACT 24:7", "LUK 17:36"].map((place) => [place, ["BSB", "WEB", "ASV"]]),
  ...["ACT 28:29", "JHN 5:4", "LUK 23:17", "MAT 17:21", "MAT 18:11", "MAT 23:14", "MRK 7:16", "MRK 9:44", "MRK 9:46", "MRK 11:26", "MRK 15:28", "ROM 16:24"].map(
    (place) => [place, ["BSB", "ASV"]],
  ),
  ...["ROM 14:24", "ROM 14:25", "ROM 14:26"].map((place) => [place, ["BSB", "KJV", "ASV"]]),
  ...["ROM 16:25", "ROM 16:26", "ROM 16:27"].map((place) => [place, ["WEB"]]),
];
const leftOut = new Map(LEFT_OUT);
// A verse's words name its place, so a check can tell a verse, a chapter and a translation apart.
const wordsOf = (translation, book, chapter, verse) => `Words of ${translation} ${book} ${chapter} verse ${verse}.`;
const VERSES = 50;
const chapterBlocks = (chapter, translation = "BSB", book = "JHN") => [
  { type: "heading", text: "A heading" },
  ...Array.from({ length: VERSES }, (_, index) => index + 1)
    .filter((verse) => !(leftOut.get(`${book} ${chapter}:${verse}`) ?? []).includes(translation))
    .map((number) => ({ type: "verse", number, text: wordsOf(translation, book, chapter, number), poetic: book === "PSA" })),
];

// ------------------------------------------------------------------ the fakes of one check
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
};

function makeRig() {
  const jsx = (type, props, key) => ({ type, props, key });
  const rig = {
    window: { width: 390, height: 844, fontScale: 1 },
    barHeight: 180,
    reduceMotion: false,
    // The rows of the list that are on or near the screen, and its scrolling.
    rows: { from: 0, to: 12 },
    scrollTo: () => undefined,
    navigated: [],
    scrolls: [],
    said: [],
    // React Native's own clipboard module, or null in a build that has none any more.
    clipboard: { there: true, texts: [] },
    picture: { can: true, made: [], opened: [], making: null, menu: null },
    shared: [],
    entitlements: 0,
  };
  const host = (...names) => ({ __esModule: true, ...Object.fromEntries(names.map((name) => [name, name])) });
  class Value {
    setValue() {}
    interpolate() {
      return this;
    }
  }
  rig.native = {
    ...host("View", "Text", "Pressable", "ScrollView", "TextInput", "ActivityIndicator"),
    StyleSheet: { create: (styles) => styles },
    Platform: { OS: "ios" },
    useWindowDimensions: () => rig.window,
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => rig.reduceMotion,
      addEventListener: () => ({ remove: () => undefined }),
      announceForAccessibility: (message) => void rig.said.push(message),
    },
    Animated: {
      View: "Animated.View",
      Value,
      timing: () => ({ start: (done) => done?.({ finished: true }), stop: () => undefined }),
    },
    Easing: { out: () => null, cubic: null },
    TurboModuleRegistry: {
      get: (name) =>
        name === "Clipboard" && rig.clipboard.there ? { setString: (text) => void rig.clipboard.texts.push(text) } : null,
    },
  };
  rig.fakes = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView", useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) },
    "expo-image": { Image: "Image" },
    "@/constants/images": { images: {}, playerScenes: Array.from({ length: 20 }, (_, index) => 100 + index) },
    "@/constants/sounds": { sampleDevotional: 1 },
    "@/constants/icons": { penIcon: { android: "edit_note", ios: "square.and.pencil" } },
    "@/services/revenuecat": { __esModule: true, refreshEntitlement: async () => undefined },
    "@/services/externalLinks": {
      __esModule: true,
      canOpenWhatsApp: async () => false,
      openSystemShareFile: (uri) => {
        rig.picture.opened.push(uri);
        return rig.picture.menu?.promise ?? Promise.resolve();
      },
      openSystemShare: async (message) => void rig.shared.push(message),
      shareToApp: async () => undefined,
    },
    "@/services/wordCardShare": {
      __esModule: true,
      canShareWordPicture: () => rig.picture.can,
      makeWordPicture: async (card) => {
        rig.picture.made.push(card);
        await rig.picture.making?.promise;
        return "file:///cache/share/1/card.jpg";
      },
      deleteWordPictures: () => undefined,
    },
    // A sheet draws what it holds while it is open.
    "@/components/BottomSheet": { BottomSheet: ({ visible, children, onClose }) => (visible ? jsx("BottomSheet", { children, onClose }) : null) },
    "@/components/Icon": host("Icon"),
    "@/components/Skeleton": host("Skeleton"),
    "@/components/PrimaryButton": host("PrimaryButton"),
    // The Bible home's and the day's other parts: what they show is their own suites'.
    "@/components/NoticeBanner": host("NoticeBanner"),
    "@/components/ScreenHeader": host("ScreenHeader"),
    "@/components/reading/FinishCard": host("EarlierJourneysRow", "FinishCard"),
    "@/components/reading/JourneyRow": host("JourneyRow"),
    "@/components/reading/PlanCard": { __esModule: true, PlanCard: "PlanCard", SHELF_CARD_WIDTH: 150 },
    "@/components/reading/PlanShelf": host("PlanShelf"),
    "@/components/reading/ReadingHeroCard": host("ReadingHeroCard"),
    "@/components/reading/ReadingHeroFrame": host("HeroPill", "ReadingHeroFrame", "ReadingHeroLoading"),
    "@/components/reading/ReadingPlayerCard": host("ReadingPlayerCard"),
    "@/components/reading/ProgressBar": host("ProgressBar"),
    "@/hooks/useReadingGroups": { __esModule: true, useGroupsOpen: () => false, useMyGroups: () => new Map() },
    "@/hooks/useVerseListen": {
      __esModule: true,
      useVerseListen: () => ({ listening: "idle", toggle: () => undefined, notice: { message: "", visible: false } }),
    },
  };
  return rig;
}

async function test(name, run, options = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = options.now ?? Date.parse("2026-12-24T12:00:00Z");
  const rig = makeRig();
  Object.assign(rig, options.rig);
  const w = W.makeLiveWorld({ fakes: rig.fakes, ...options.world });
  w.rig = rig;
  w.server.state.bibleBlocks = chapterBlocks;
  rig.navigation = {
    navigate: (...args) => void rig.navigated.push(args),
    goBack: () => void rig.navigated.push(["back"]),
  };
  Object.assign(w.use("@react-navigation/native"), { useNavigation: () => rig.navigation, useScrollToTop: () => undefined });
  const react = w.use("react");
  Object.assign(w.use("react-native"), rig.native, {
    // The rows on or near the screen, each under its own key, as a FlatList draws them.
    FlatList: ({ data, renderItem, keyExtractor, ...props }) => {
      const [{ from, to }, setRows] = react.useState(rig.rows);
      rig.scrollTo = setRows;
      const children = data.slice(from, to).map((item, index) => ({ ...renderItem({ item, index: from + index }), key: keyExtractor(item) }));
      return { type: "FlatList", props: { ...props, children } };
    },
  });
  Object.assign(react, {
    Fragment: "Fragment",
    Children: { toArray: (children) => [children].flat(Infinity).filter((child) => child !== null && child !== undefined && typeof child !== "boolean") },
    isValidElement: (value) => typeof value === "object" && value !== null && "props" in value,
  });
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
    assert.deepEqual(w.analyticsCalls.filter(([event]) => event !== "bible_translation_changed"), [], "nothing about a mark is an event");
    assert.deepEqual(w.hapticsCalls.filter((tick) => tick !== "selection"), [], "nothing buzzes for a mark");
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
    if (process.env.TIMINGS) {
      process.stderr.write(`${Number((process.hrtime.bigint() - startedAt) / 1000000n)} ms  ${name.slice(0, 90)}\n`);
    }
  }
}

// ------------------------------------------------------------------ helpers
const setOnline = (w, online) => w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
const marksOf = (w) => w.use("@/data/marksRepository");
const words = (w) => w.use("@/constants/copy").copy.bible.marks;
const place = (book, chapter, first, last = first) => ({ book, chapter, first, last });
const asked = (w) => w.server.state.functionCalls.filter((call) => call.name === "read-bible").map(({ body }) => body);
const chaptersAsked = (w) => asked(w).map((body) => `${body.translation} ${body.bookId} ${body.chapter}`);
const requests = (w, method) => w.server.state.requests.filter((r) => r.path === "/rest/v1/bible_marks" && (method === undefined || r.method === method));
// A mark in one short line: "JHN 3:16 rose saved".
const short = ({ book, chapter, verse, color, savedAt, saved_at: savedOnServer }) =>
  [`${book} ${chapter}:${verse}`, ...(color ? [color] : []), ...((savedAt ?? savedOnServer ?? null) !== null ? ["saved"] : [])].join(" ");
const onPhone = async (w) => (await marksOf(w).readMarks()).map(short).sort();
const onServer = (w) => w.server.state.bibleMarks.filter((row) => row.user_id === "user_a").map(short).sort();
const serverMark = (book, chapter, verse, color, savedAt = null) => ({ user_id: "user_a", book, chapter, verse, color, saved_at: savedAt });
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
async function until(check, what, rounds = 250) {
  for (let i = 0; i < rounds; i += 1) {
    if (await check()) return;
    await W.settle(2);
  }
  throw new Error(`never happened: ${what}`);
}
async function drained(w) {
  const { countReadingChanges } = w.use("@/db/readingChanges");
  await until(async () => (await countReadingChanges()) === 0, "every change sent", 3000);
  await W.settle(3);
}
const query = (w, sql) => w.use("@/db/database").getDb().getAllAsync(sql);
// The marks leave this phone, as on a new one, and the server is asked.
async function asNewPhone(w) {
  await w.use("@/db/database").getDb().runAsync("DELETE FROM bible_marks");
  await marksOf(w).refreshMarks(true);
}

// A screen drawn into the flat list of what it holds. A component keeps its state by its place in the tree, as in React; one that is
// drawn no more is unmounted, and one whose parent gave it new props is drawn again.
function openScreen(w, component, props = {}) {
  const frames = new Map();
  const laidOut = new Set();
  let root = { type: component, props: { navigation: w.rig.navigation, ...props } };
  let seen;
  let out;
  function walk(element, at) {
    if (element === null || element === undefined || typeof element === "boolean") return;
    if (Array.isArray(element)) {
      element.forEach((child, index) => walk(child, `${at}.${child?.key ?? index}`));
      return;
    }
    if (typeof element !== "object") {
      out.push({ type: "text", text: String(element), at: `${at}/text` });
      return;
    }
    const { type, props: given, key } = element;
    const here = `${at}/${typeof type === "function" ? type.name : type}${key === undefined ? "" : `#${key}`}`;
    if (typeof type !== "function") {
      out.push({ type, props: given, at: here });
      if (given.ref && !laidOut.has(`ref ${here}`)) {
        laidOut.add(`ref ${here}`);
        given.ref.current = { scrollTo: (target) => void w.rig.scrolls.push(target) };
      }
      walk(given.children, here);
      return;
    }
    let frame = frames.get(here);
    if (frame === undefined) {
      frame = { props: given };
      frame.handle = w.renderHook(() => type(frame.props));
      frames.set(here, frame);
    } else if (frame.props !== given) {
      frame.props = given;
      frame.handle.rerender();
    }
    seen.add(here);
    walk(frame.handle.result.current, here);
  }
  function draw() {
    seen = new Set();
    out = [];
    walk(root, "");
    for (const [here, frame] of frames) {
      if (seen.has(here)) continue;
      frame.handle.unmount();
      frames.delete(here);
    }
    // What React Native does after a drawing: a view that is new tells its size, once.
    for (const node of out) {
      if (node.props?.onLayout === undefined || laidOut.has(node.at)) continue;
      laidOut.add(node.at);
      node.props.onLayout({ nativeEvent: { layout: { x: 0, y: 900, width: w.rig.window.width, height: w.rig.barHeight } } });
    }
    return out;
  }
  const screen = {
    draw,
    async shown(check, what) {
      let nodes;
      await until(() => check((nodes = draw())), what);
      // Once more: a drawing can have told a size, or made a state move on.
      await W.settle(3);
      nodes = draw();
      await W.settle(3);
      return draw();
    },
    async still() {
      for (let i = 0; i < 4; i += 1) {
        draw();
        await W.settle(4);
      }
      return draw();
    },
    async press(label, pageY = 300) {
      const { props: button } = only(draw(), label);
      assert.notEqual(button.disabled, true, `"${label}" is not ready`);
      button.onPress({ nativeEvent: { pageY } });
      return screen.still();
    },
    async tap(number, pageY = 300, among = () => true) {
      const [found] = versesOf(draw()).filter((node) => node.number === number && among(node));
      assert.ok(found, `verse ${number} is on the page`);
      found.props.onPress({ nativeEvent: { pageY } });
      return screen.still();
    },
    set: (next) => {
      root = { type: component, props: { ...root.props, ...next } };
    },
    close: () => frames.forEach((frame) => frame.handle.unmount()),
  };
  return screen;
}

const textOf = (nodes) => nodes.filter((node) => node.type === "text").map((node) => node.text);
const labelsOf = (nodes, type) => nodes.filter((node) => type === undefined || node.type === type).map((node) => node.props?.accessibilityLabel).filter(Boolean);
function only(nodes, label) {
  const found = nodes.filter((node) => node.type === "Pressable" && node.props.accessibilityLabel === label);
  assert.equal(found.length, 1, `${found.length} buttons say "${label}" (there are: ${labelsOf(nodes, "Pressable").filter((l) => !l.startsWith("Verse ")).join(" | ")})`);
  return found[0];
}
const versesOf = (nodes) =>
  nodes
    .filter((node) => node.type === "Pressable" && /^Verse \d+[.,]/.test(node.props.accessibilityLabel ?? ""))
    .map((node) => ({ ...node, number: Number(/^Verse (\d+)/.exec(node.props.accessibilityLabel)[1]) }));
const inside = (nodes, node) => nodes.filter((other) => other.at.startsWith(`${node.at}/`) || other.at.startsWith(`${node.at}.`));
// A verse as the page draws it: its background, its number's color, its bookmark, and its line: the kind under its words, and
// the number's.
function drawn(nodes, number) {
  const [verse] = versesOf(nodes).filter((node) => node.number === number);
  const held = inside(nodes, verse);
  const classes = held.filter((node) => node.type === "View").map((node) => node.props.className ?? "").join(" ");
  const texts = held.filter((node) => node.type === "Text");
  return {
    label: verse.props.accessibilityLabel,
    selected: verse.props.accessibilityState.selected,
    background: /\bbg-[a-z-]+/.exec(classes)?.[0] ?? null,
    number: /\btext-(rosewood|plum)\b/.exec(texts[1].props.className)[1],
    bookmark: held.some((node) => node.type === "Icon" && node.props.name.ios === "bookmark.fill"),
    line: texts[0].props.style ? `${texts[0].props.style.textDecorationStyle ?? "plain"} ${texts[0].props.style.textDecorationLine}, number ${texts[1].props.style?.textDecorationLine}` : null,
  };
}
const selectedOn = (nodes) => versesOf(nodes).filter((node) => node.props.accessibilityState.selected).map((node) => node.number);
// The bar, or null: everything inside the first bar's frame.
function barOf(nodes) {
  const [frame] = nodes.filter((node) => node.type === "View" && node.at.includes("/SelectionBar") && node.props.onLayout !== undefined);
  return frame === undefined ? null : inside(nodes, frame);
}
const COLORS = ["rose", "gold", "sage", "lavender"];
const colorLabel = (color) => `Highlight ${color}`;

async function openChapter(w, params = { bookId: "JHN", chapter: 3 }) {
  const { BibleChapterScreen } = w.use("@/screens/bible/BibleChapterScreen");
  const route = { params };
  const screen = openScreen(w, BibleChapterScreen, { route });
  screen.navigation = { ...w.rig.navigation, setParams: (next) => screen.set({ route: { params: { ...route.params, ...next } } }) };
  screen.set({ navigation: screen.navigation });
  if (params.reference !== undefined || params.bookId !== undefined) {
    await screen.shown((nodes) => versesOf(nodes).length > 0, "the chapter");
  }
  return screen;
}

// ================================================================== selecting, and the passages of what is marked (pure)
async function pureChecks() {
  await test("tapVerse: the verse after the last or before the first joins, the first or the last leaves, the only one ends it, any other starts it again there", async (w) => {
    const { tapVerse } = w.use("@/utils/marks");
    const john = { book: "JHN", chapter: 3 };
    const tapAll = (verses, from = null) => verses.reduce((selected, verse) => tapVerse(selected, john, verse), from);
    assert.deepEqual(tapAll([16]), place("JHN", 3, 16));
    assert.deepEqual(tapAll([16, 17]), place("JHN", 3, 16, 17));
    assert.deepEqual(tapAll([16, 15]), place("JHN", 3, 15, 16));
    assert.deepEqual(tapAll([16, 17, 18, 15]), place("JHN", 3, 15, 18));
    assert.deepEqual(tapAll([16, 17, 18, 16]), place("JHN", 3, 17, 18), "the first leaves");
    assert.deepEqual(tapAll([16, 17, 18, 18]), place("JHN", 3, 16, 17), "the last leaves");
    assert.equal(tapAll([16, 16]), null, "the only one ends it");
    assert.deepEqual(tapAll([16, 17, 18, 17]), place("JHN", 3, 17), "one in the middle starts again");
    assert.deepEqual(tapAll([16, 17, 20]), place("JHN", 3, 20), "one further on does not take in what lies between");
    assert.deepEqual(tapAll([16, 14]), place("JHN", 3, 14));
    assert.deepEqual(tapVerse(place("JHN", 3, 16), { book: "JHN", chapter: 4 }, 17), place("JHN", 4, 17), "another chapter");
    assert.deepEqual(tapVerse(place("JHN", 3, 16), { book: "LUK", chapter: 3 }, 17), place("LUK", 3, 17), "another book");
    // Whatever is tapped, the selection is verses in a row, and every one of them was tapped since it began.
    let seed = 52;
    const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
    let selected = null;
    let tapped = new Set();
    for (let i = 0; i < 5000; i += 1) {
      const verse = selected === null || next(4) === 0 ? 1 + next(30) : Math.max(1, selected.first - 1 + next(selected.last - selected.first + 3));
      const before = selected;
      selected = tapVerse(selected, john, verse);
      if (selected === null) {
        tapped = new Set();
        continue;
      }
      if (before === null || (selected.first === verse && selected.last === verse)) tapped = new Set();
      tapped.add(verse);
      for (let n = selected.first; n <= selected.last; n += 1) assert.ok(tapped.has(n) || (before !== null && n >= before.first && n <= before.last), `verse ${n} was never tapped`);
      assert.ok(selected.first >= 1 && selected.first <= selected.last);
    }
  });

  await test("the passages: verses saved together and in a row are one, the newest save first; a color's are in the Bible's order, whatever was saved when; what a whole passage has is what every verse has", async (w) => {
    const { savedPassages, highlightedPassages, passageMark } = w.use("@/utils/marks");
    const mark = (book, chapter, verse, color, savedAt = null) => ({ book, chapter, verse, color, savedAt });
    const early = "2026-12-20T08:00:00.000Z";
    const late = "2026-12-23T08:00:00.000Z";
    const marks = [
      mark("JHN", 3, 17, "rose", late),
      mark("JHN", 3, 16, null, late),
      mark("JHN", 3, 18, "rose", early),
      mark("GEN", 1, 31, "gold", early),
      mark("GEN", 2, 1, "gold", early),
      mark("PSA", 23, 1, "rose"),
      mark("PSA", 23, 3, "rose"),
      mark("1JN", 1, 9, "sage", "2026-12-24T08:00:00.000Z"),
      mark("JHN", 3, 19, "gold"),
    ];
    assert.deepEqual(savedPassages(marks), [place("1JN", 1, 9), place("JHN", 3, 16, 17), place("GEN", 1, 31), place("GEN", 2, 1), place("JHN", 3, 18)]);
    assert.deepEqual(highlightedPassages(marks), [
      { color: "rose", passages: [place("PSA", 23, 1), place("PSA", 23, 3), place("JHN", 3, 17, 18)] },
      { color: "gold", passages: [place("GEN", 1, 31), place("GEN", 2, 1), place("JHN", 3, 19)] },
      { color: "sage", passages: [place("1JN", 1, 9)] },
    ]);
    assert.deepEqual([savedPassages([]), highlightedPassages([])], [[], []]);
    const chapter = new Map(marks.filter((item) => item.book === "JHN").map((item) => [item.verse, item]));
    assert.deepEqual(passageMark(chapter, place("JHN", 3, 16, 17)), { color: null, saved: true }, "one of the two has no color");
    assert.deepEqual(passageMark(chapter, place("JHN", 3, 17, 18)), { color: "rose", saved: true });
    assert.deepEqual(passageMark(chapter, place("JHN", 3, 17, 19)), { color: null, saved: false });
    assert.deepEqual(passageMark(chapter, place("JHN", 3, 1)), { color: null, saved: false });
  });

  await test("the words: a mark is a place in all four translations; at each of the 22 places one of them leaves out the words are the verses it has, or none", async (w) => {
    const { markedText, tapVerse } = w.use("@/utils/marks");
    assert.equal(LEFT_OUT.length, 22);
    for (const [at, without] of LEFT_OUT) {
      const [, book, chapter, verse] = /^(\S+) (\d+):(\d+)$/.exec(at).map((part, index) => (index > 1 ? Number(part) : part));
      for (const translation of ["BSB", "KJV", "WEB", "ASV"]) {
        const blocks = chapterBlocks(chapter, translation, book);
        const alone = markedText(blocks, place(book, chapter, verse));
        const three = markedText(blocks, place(book, chapter, verse - 1, verse + 1));
        const there = [verse - 1, verse, verse + 1].filter((n) => !(leftOut.get(`${book} ${chapter}:${n}`) ?? []).includes(translation));
        assert.equal(alone, without.includes(translation) ? null : wordsOf(translation, book, chapter, verse), `${translation} ${at}`);
        assert.equal(three, there.length === 0 ? null : there.map((n) => wordsOf(translation, book, chapter, n)).join(" "), `${translation} around ${at}`);
      }
    }
    // The end of Romans, which the WEB prints as 14:24–26.
    const end = place("ROM", 16, 25, 27);
    assert.deepEqual(["BSB", "KJV", "WEB", "ASV"].map((code) => markedText(chapterBlocks(16, code, "ROM"), end) !== null), [true, true, false, true]);
    assert.ok(markedText(chapterBlocks(14, "WEB", "ROM"), place("ROM", 14, 24, 26)) !== null);
    // A psalm's lines keep their own line.
    assert.equal(markedText(chapterBlocks(23, "BSB", "PSA"), place("PSA", 23, 1, 2)), `${wordsOf("BSB", "PSA", 23, 1)}\n${wordsOf("BSB", "PSA", 23, 2)}`);
    // "In a row" is by number: at a number left out, a tap on the far side starts again.
    assert.deepEqual(tapVerse(place("JHN", 5, 3), { book: "JHN", chapter: 5 }, 5), place("JHN", 5, 5));
  });
}

// ================================================================== the phone and the server
async function dataChecks() {
  await test("offline: a highlight and a save are on the phone at once, wait one a verse, and go once when the phone can send; the last state wins", async (w) => {
    const { highlightVerses, saveVerses } = marksOf(w);
    const john = place("JHN", 3, 16, 17);
    // Time passes between two verses' writing: one save is one moment all the same.
    const db = w.use("@/db/bibleMarks");
    const put = db.putMark;
    db.putMark = (mark) => {
      W.clock.now += 5;
      return put(mark);
    };
    assert.equal(await highlightVerses(john, "rose"), true);
    assert.equal(await saveVerses(john, true), true);
    db.putMark = put;
    assert.equal(await highlightVerses(place("JHN", 3, 17), "gold"), true, "changed a second time");
    assert.deepEqual(await onPhone(w), ["JHN 3:16 rose saved", "JHN 3:17 gold saved"]);
    assert.equal(requests(w).length, 0, "nothing was sent");
    const waiting = await w.use("@/db/readingChanges").listReadingChanges();
    assert.deepEqual(waiting.map(({ key, kind, journeyId }) => [key, kind, journeyId]), [["mark:JHN:3:16", "mark", null], ["mark:JHN:3:17", "mark", null]]);
    setOnline(w, true);
    await w.startEngine();
    await drained(w);
    assert.deepEqual(onServer(w), ["JHN 3:16 rose saved", "JHN 3:17 gold saved"]);
    assert.equal(requests(w, "POST").length, 2, "one request a verse");
    const [first, second] = w.server.state.markWrites;
    assert.deepEqual(first, { book: "JHN", chapter: 3, verse: 16, color: "rose", saved_at: first.saved_at });
    assert.equal(first.saved_at, second.saved_at, "one moment for the whole selection");
    // What the server answers is the same to the phone: nothing is laid down again.
    let told = 0;
    const stop = marksOf(w).subscribeMarks(() => void (told += 1));
    await marksOf(w).refreshMarks(true);
    assert.deepEqual([told, await onPhone(w)], [0, ["JHN 3:16 rose saved", "JHN 3:17 gold saved"]]);
    stop();
  }, { offline: true });

  await test("a row has a color, a save or both: a verse keeps its color when its save goes and its save when its color goes, and with neither it is one delete, here and on the server", async (w) => {
    const { highlightVerses, saveVerses } = marksOf(w);
    await w.startEngine();
    const verse = place("PSA", 23, 1);
    await highlightVerses(verse, "sage");
    await saveVerses(verse, true);
    await drained(w);
    await saveVerses(verse, false);
    assert.deepEqual(await onPhone(w), ["PSA 23:1 sage"]);
    await drained(w);
    assert.deepEqual(onServer(w), ["PSA 23:1 sage"]);
    await saveVerses(verse, true);
    await highlightVerses(verse, null);
    assert.deepEqual(await onPhone(w), ["PSA 23:1 saved"]);
    await drained(w);
    assert.deepEqual(onServer(w), ["PSA 23:1 saved"]);
    const before = w.server.state.markWrites.length;
    await saveVerses(verse, false);
    assert.deepEqual(await query(w, "SELECT * FROM bible_marks"), [], "no row with neither on the phone");
    await drained(w);
    assert.deepEqual(w.server.state.markWrites.slice(before), [{ book: "PSA", chapter: 23, verse: 1, gone: true }]);
    assert.deepEqual(onServer(w), []);
    // Made and taken off before anything was sent: one delete, of nothing.
    setOnline(w, false);
    await highlightVerses(verse, "rose");
    await highlightVerses(verse, null);
    setOnline(w, true);
    await w.use("@/services/syncEngine").syncNow("mutation");
    await drained(w);
    assert.equal(requests(w, "DELETE").length, 2);
    assert.deepEqual(onServer(w), []);
  });

  await test("a color and a save pressed together lose nothing, and the change made last to a verse is the one that stays", async (w) => {
    const { highlightVerses, saveVerses } = marksOf(w);
    await w.startEngine();
    const john = place("JHN", 3, 16, 18);
    const answers = await Promise.all([highlightVerses(john, "rose"), saveVerses(john, true), highlightVerses(john, "lavender")]);
    assert.deepEqual(answers, [true, true, true]);
    const all = [16, 17, 18].map((verse) => `JHN 3:${verse} lavender saved`);
    assert.deepEqual(await onPhone(w), all);
    await drained(w);
    assert.deepEqual(onServer(w), all);
  });

  // A change made and sent while a refresh's answer is on its way is in no list when the answer is laid down, and the answer is older.
  const race = (name, during, kept) =>
    test(`refresh: ${name} is kept, though the server's answer is older`, async (w) => {
      const marks = marksOf(w);
      const remote = w.use("@/data/marksRemote");
      await w.startEngine();
      await marks.highlightVerses(place("JHN", 3, 16), "rose");
      await drained(w);
      const gate = deferred();
      let answered = false;
      const real = remote.selectMarks;
      remote.selectMarks = async () => {
        const answer = await real();
        answered = true;
        await gate.promise;
        return answer;
      };
      const refreshing = marks.refreshMarks(true);
      await until(() => answered, "the server has answered");
      await during(marks);
      await drained(w);
      gate.resolve();
      await refreshing;
      remote.selectMarks = real;
      assert.deepEqual(await onPhone(w), kept, "the older answer undid it");
      await marks.refreshMarks(true);
      assert.deepEqual([await onPhone(w), onServer(w)], [kept, kept], "and the next one agrees");
    });
  await race("a verse highlighted and sent while the answer is on its way", (marks) => marks.highlightVerses(place("JHN", 3, 17), "gold"), ["JHN 3:16 rose", "JHN 3:17 gold"]);
  await race("a color changed meanwhile", (marks) => marks.highlightVerses(place("JHN", 3, 16), "sage"), ["JHN 3:16 sage"]);
  await race("a highlight taken off meanwhile", (marks) => marks.highlightVerses(place("JHN", 3, 16), null), []);
  await race("a verse saved meanwhile", (marks) => marks.saveVerses(place("JHN", 3, 16, 17), true), ["JHN 3:16 rose saved", "JHN 3:17 saved"]);

  await test("refresh: a change waiting when the server is asked, sent before the answer is laid down, is kept; and one made after the refresh is the server's to say again", async (w) => {
    const marks = marksOf(w);
    w.server.state.bibleMarks = [serverMark("JHN", 3, 16, "rose"), serverMark("JHN", 3, 17, "rose")];
    await marks.refreshMarks(true);
    // Made with the engine not running: it waits. The server's answer has verse 16 in rose still.
    await marks.highlightVerses(place("JHN", 3, 16), "gold");
    const remote = w.use("@/data/marksRemote");
    const real = remote.selectMarks;
    remote.selectMarks = async () => {
      const answer = await real();
      await w.startEngine();
      await drained(w);
      return answer;
    };
    await marks.refreshMarks(true);
    remote.selectMarks = real;
    assert.deepEqual(await onPhone(w), ["JHN 3:16 gold", "JHN 3:17 rose"], "read before the server was asked");
    // Another phone takes verse 16 off: nothing waits here, so it goes.
    w.server.state.bibleMarks = [serverMark("JHN", 3, 17, "rose")];
    await marks.refreshMarks(true);
    assert.deepEqual(await onPhone(w), ["JHN 3:17 rose"]);
  });

  await test("two phones: what another one marked comes, what it took off goes, and an empty phone has every mark again, in pages; a color this app does not know reads as none", async (w) => {
    const marks = marksOf(w);
    await w.startEngine();
    await marks.saveVerses(place("JHN", 3, 16, 17), true);
    await drained(w);
    const [mine] = w.server.state.bibleMarks;
    w.server.state.bibleMarks = [{ ...mine, color: "sage" }, serverMark("PSA", 23, 1, "gold"), serverMark("PSA", 23, 2, "teal"), serverMark("PSA", 23, 3, "teal", mine.saved_at)];
    let told = 0;
    const stop = marks.subscribeMarks(() => void (told += 1));
    await marks.refreshMarks(true);
    assert.deepEqual([told, await onPhone(w)], [1, ["JHN 3:16 sage saved", "PSA 23:1 gold", "PSA 23:3 saved"]]);
    stop();
    // One more than a page holds.
    w.server.state.bibleMarks = Array.from({ length: 1001 }, (_, index) => serverMark("PSA", 1 + Math.floor(index / 20), 1 + (index % 20), COLORS[index % 4]));
    const before = requests(w, "GET").length;
    await asNewPhone(w);
    assert.equal((await marks.readMarks()).length, 1001);
    const pages = requests(w, "GET").slice(before).map(({ search }) => new URLSearchParams(search));
    assert.deepEqual(pages.map((page) => [page.get("offset"), page.get("limit")]), [["0", "1000"], ["1000", "1000"]]);
    for (const page of pages) {
      assert.deepEqual([page.get("select"), page.get("user_id"), page.get("order")], ["book,chapter,verse,color,saved_at", "eq.user_a", "book.asc,chapter.asc,verse.asc"]);
    }
  });

  await test("refresh: at most once a minute, when a screen takes focus or the app comes to the front; not offline; a failed one changes nothing", async (w) => {
    const { useMarks } = w.use("@/hooks/useChapterMarks");
    w.server.state.bibleMarks = [serverMark("JHN", 3, 16, "rose")];
    const first = w.renderHook(() => useMarks());
    await until(() => first.result.current?.length === 1, "the server's mark");
    assert.equal(requests(w, "GET").length, 1);
    const second = w.renderHook(() => useMarks());
    w.appState.emit("active");
    await W.settle(10);
    assert.equal(requests(w, "GET").length, 1, "within the minute nothing is asked");
    second.unmount();
    W.clock.now += 61_000;
    w.server.state.bibleMarks = [];
    w.appState.emit("active");
    await until(() => first.result.current?.length === 0, "gone, a minute later");
    assert.equal(requests(w, "GET").length, 2);
    // A failure changes nothing on the phone, and is no reason to wait a minute.
    w.server.state.bibleMarks = [serverMark("JHN", 3, 17, "gold")];
    W.clock.now += 61_000;
    w.server.state.rest.bible_marks.push(() => W.json(500, { code: "XX000", message: "down", details: null, hint: null }));
    w.setFocused(false);
    await W.settle();
    w.setFocused(true);
    await until(() => requests(w, "GET").length === 3, "asked on focus");
    await W.settle(10);
    assert.deepEqual(await onPhone(w), []);
    setOnline(w, false);
    w.appState.emit("active");
    await W.settle(10);
    assert.equal(requests(w, "GET").length, 3, "not asked offline");
    setOnline(w, true);
    w.appState.emit("active");
    await until(() => first.result.current?.length === 1, "asked again at once");
    first.unmount();
  });

  await test("another account: an answer that comes after a sign-out is never laid on the next account's phone, and whoever signs in next asks at once, whatever the minute, the same person too", async (w) => {
    const marks = marksOf(w);
    const remote = w.use("@/data/marksRemote");
    w.server.state.bibleMarks = [serverMark("JHN", 3, 16, "rose"), { ...serverMark("PSA", 23, 1, "gold"), user_id: "user_b" }];
    await marks.refreshMarks();
    assert.deepEqual(await onPhone(w), ["JHN 3:16 rose"]);
    // Out and in again within the minute: the phone keeps nothing at a sign-out, so it asks.
    await w.use("@/db/database").deleteUserDatabase("user_a");
    await w.signIn();
    await marks.refreshMarks();
    assert.deepEqual(await onPhone(w), ["JHN 3:16 rose"], "the same person's, at the first look");
    // The first account asks once more.
    const gate = deferred();
    let answered = false;
    const real = remote.selectMarks;
    remote.selectMarks = async () => {
      const answer = await real();
      answered = true;
      await gate.promise;
      return answer;
    };
    const refreshing = marks.refreshMarks(true);
    await until(() => answered, "the first account's answer");
    await w.use("@/db/database").deleteUserDatabase("user_a");
    await w.signIn({ id: "user_b", getToken: async () => "tokB" });
    remote.selectMarks = real;
    gate.resolve();
    await refreshing;
    assert.deepEqual(await onPhone(w), [], "the first account's marks on the second one's phone");
    await marks.refreshMarks();
    assert.deepEqual(await onPhone(w), ["PSA 23:1 gold"]);
  });

  await test("another account: a change still on its way at the sign-out takes nothing out of the next account's queue, not even the same verse", async (w) => {
    const marks = marksOf(w);
    await w.startEngine();
    const gate = deferred();
    w.server.state.gate = gate.promise;
    await marks.highlightVerses(place("JHN", 3, 16), "rose");
    await until(() => requests(w, "POST").length === 1, "the first account's change is on its way");
    await w.use("@/services/offlineSession").endOfflineSession();
    await w.use("@/db/database").deleteUserDatabase("user_a");
    await w.signIn({ id: "user_b", getToken: async () => "tokB" });
    await marks.highlightVerses(place("JHN", 3, 16), "gold");
    w.server.state.gate = null;
    gate.resolve();
    await W.settle(20);
    assert.deepEqual((await w.use("@/db/readingChanges").listReadingChanges()).map((change) => change.value.mark.color), ["gold"], "the next account's change still waits");
    await w.startEngine("user_b");
    await drained(w);
    assert.deepEqual(w.server.state.bibleMarks.filter((row) => row.user_id === "user_b").map((row) => row.color), ["gold"]);
  });

  await test("the server's refusal: one for good takes the change out of the queue quietly and the next refresh shows what the server has; a server that is down is asked again", async (w) => {
    const marks = marksOf(w);
    await w.startEngine();
    w.server.state.rest.bible_marks.push(() => W.json(400, { code: "23514", message: "bible_marks_color_check", details: null, hint: null }));
    await marks.highlightVerses(place("JHN", 3, 16), "rose");
    await drained(w);
    assert.deepEqual([await onPhone(w), onServer(w)], [["JHN 3:16 rose"], []]);
    assert.equal(w.use("@/store/noticeStore").useNoticeStore.getState().readingRefused, null, "nobody is told");
    await marks.refreshMarks(true);
    assert.deepEqual(await onPhone(w), []);
    w.server.state.rest.bible_marks.push(() => W.json(503, { code: "PGRST000", message: "down", details: null, hint: null }));
    await marks.saveVerses(place("JHN", 3, 16), true);
    await until(() => requests(w, "POST").length === 2, "the first try");
    await W.settle(10);
    assert.deepEqual(onServer(w), []);
    await W.advance(120_000);
    await drained(w);
    assert.deepEqual(onServer(w), ["JHN 3:16 saved"]);
  });

  await test("a closed database (signing out) keeps nothing and says so, reads as no marks, and a refresh throws nothing", async (w) => {
    const marks = marksOf(w);
    await marks.highlightVerses(place("JHN", 3, 16), "rose");
    await w.use("@/db/database").closeUserDatabase();
    assert.deepEqual([await marks.highlightVerses(place("JHN", 3, 17), "rose"), await marks.saveVerses(place("JHN", 3, 17), true)], [false, false]);
    assert.deepEqual([await marks.readMarks(), await marks.readChapterMarks("JHN", 3)], [[], []]);
    await marks.refreshMarks(true);
    assert.equal(requests(w).length, 0);
  });

  await test("private: the phone's database holds places, colors and times, never a word of a verse, and what is sent is the five columns", async (w) => {
    const screen = await openChapter(w);
    await w.startEngine();
    await screen.tap(16);
    await screen.press(colorLabel("rose"));
    await screen.tap(16);
    setOnline(w, false);
    await screen.press("Save");
    const [mark] = await query(w, "SELECT * FROM bible_marks");
    assert.deepEqual(Object.keys(mark).sort(), ["book", "chapter", "color", "saved_at", "verse"]);
    const [waiting] = await query(w, "SELECT * FROM reading_changes");
    assert.deepEqual(JSON.parse(waiting.value_json), { mark: { book: "JHN", chapter: 3, verse: 16, color: "rose", savedAt: mark.saved_at } });
    const tables = await query(w, "SELECT name FROM sqlite_master WHERE type = 'table'");
    for (const { name } of tables) {
      // The kept chapters are the Bible itself, as the server read it.
      if (name === "bible_chapters") continue;
      assert.ok(!JSON.stringify(await query(w, `SELECT * FROM ${name}`)).includes("Words of"), `${name} holds a verse`);
    }
    for (const request of requests(w)) assert.ok(!JSON.stringify(request.body ?? "").includes("Words"), "sent with its words");
    screen.close();
  });
}

// ================================================================== selecting on the page
async function selectionChecks() {
  await test("a tap on a verse selects it and shows the bar, with no sheet; the next verse joins; the bar is over the page, which gains its room, and the selection is said aloud", async (w) => {
    const screen = await openChapter(w);
    assert.equal(barOf(screen.draw()), null, "no bar before a tap");
    let nodes = await screen.tap(16);
    assert.deepEqual([selectedOn(nodes), drawn(nodes, 16).line, drawn(nodes, 17).line], [[16], "plain underline, number none", null]);
    assert.ok(!nodes.some((node) => node.type === "BottomSheet"), "a tap opens no sheet");
    assert.ok(textOf(barOf(nodes)).includes("John 3:16"));
    const [page] = nodes.filter((node) => node.type === "ScrollView");
    assert.equal(page.props.contentContainerStyle.paddingBottom, 34 + 36 + 180, "the page gains the bar's height at its end");
    nodes = await screen.tap(17);
    assert.deepEqual([selectedOn(nodes), textOf(barOf(nodes))[0]], [[16, 17], "John 3:16–17"]);
    assert.deepEqual(w.rig.said, [
      "John 3:16 selected. The actions are at the bottom of the screen.",
      "John 3:16–17 selected. The actions are at the bottom of the screen.",
    ]);
    const [bar] = nodes.filter((node) => node.type === "View" && node.at.includes("/SelectionBar") && node.props.onLayout !== undefined);
    assert.deepEqual(bar.props.style, { position: "absolute", bottom: 0, left: 0, right: 0 });
    // The whole bar fades in and rises, its white with it.
    const [moving, white] = inside(nodes, bar);
    assert.deepEqual([moving.type, moving.props.style.transform.length, white.props.style[0].backgroundColor], ["Animated.View", 1, "#FFFFFF"]);
    assert.ok(nodes.findIndex((node) => node === bar) > nodes.findIndex((node) => node === page), "after the page, so it is the last thing a screen reader comes to");
    nodes = await screen.tap(20);
    assert.deepEqual(selectedOn(nodes), [20], "a far verse starts it again");
    assert.equal(w.rig.navigated.length, 0);
    screen.close();
  });

  await test("the end of a selection: its close, its only verse tapped again, another chapter, another translation, the books and a lost focus; scrolling keeps it", async (w) => {
    let screen = await openChapter(w);
    await screen.tap(16);
    const page = () => screen.draw().find((node) => node.type === "ScrollView");
    page().props.onScroll({ nativeEvent: { contentOffset: { y: 640 } } });
    assert.deepEqual(selectedOn(await screen.still()), [16], "kept while scrolling");
    const none = (nodes, why) => assert.deepEqual([selectedOn(nodes), barOf(nodes)], [[], null], why);
    none(await screen.press("Clear selection"), "its close");
    assert.equal(page().props.contentContainerStyle.paddingBottom, 34 + 36, "and the room at the end goes");
    await screen.tap(16);
    none(await screen.tap(16), "its only verse, tapped again");
    await screen.tap(16);
    await screen.press("Next chapter, John 4");
    let nodes = await screen.shown((all) => versesOf(all)[0]?.props.accessibilityLabel.includes("JHN 4"), "John 4");
    none(nodes, "another chapter");
    await screen.tap(16);
    await screen.press("Bible translation, Berean Standard Bible");
    const sheet = screen.draw().filter((node) => node.type === "Pressable" && node.props.accessibilityRole === "radio");
    sheet.find((node) => node.props.accessibilityLabel.startsWith("World English Bible")).props.onPress();
    nodes = await screen.shown((all) => versesOf(all)[0]?.props.accessibilityLabel.includes("WEB JHN 4"), "John 4 in the WEB");
    none(nodes, "another translation");
    await screen.tap(16);
    const [title] = screen.draw().filter((node) => node.type === "Pressable" && node.props.accessibilityHint === "Opens the books and chapters");
    title.props.onPress();
    nodes = await screen.still();
    assert.equal(barOf(nodes), null, "the books");
    screen.close();
    screen = await openChapter(w);
    await screen.tap(16);
    w.setFocused(false);
    none(await screen.still(), "leaving the screen");
    w.setFocused(true);
    none(await screen.still(), "and coming back");
    screen.close();
  });

  await test("the tapped line is brought clear of the bar, just enough, once, and with no animation under Reduce Motion; a line above the bar moves nothing", async (w) => {
    const screen = await openChapter(w);
    const page = () => screen.draw().find((node) => node.type === "ScrollView");
    page().props.onScroll({ nativeEvent: { contentOffset: { y: 500 } } });
    await screen.tap(3, 400);
    assert.deepEqual(w.rig.scrolls, [], "above the bar");
    // The bar's top is at 844 - 180 = 664, and the line is 32 with its air.
    await screen.tap(4, 700);
    assert.deepEqual(w.rig.scrolls, [{ y: 500 + 700 + 32 - 664, animated: true }]);
    await screen.still();
    assert.equal(w.rig.scrolls.length, 1, "once");
    await screen.tap(5, 632);
    assert.equal(w.rig.scrolls.length, 1, "exactly above it");
    await screen.press("Clear selection");
    await screen.tap(9, 840);
    assert.equal(w.rig.scrolls.length, 2, "a new selection's first line too");
    screen.close();
  });

  await test("the tapped line, under Reduce Motion: the page moves at once", async (w) => {
    const screen = await openChapter(w);
    await screen.tap(4, 700);
    assert.deepEqual(w.rig.scrolls, [{ y: 68, animated: false }]);
    screen.close();
  }, { rig: { reduceMotion: true } });

  await test("a plan's day: the same bar over the day's readings; a verse of another reading of the same chapter, or of another chapter, starts the selection again; the marks are the chapter's", async (w) => {
    const file = W.readPlanAnswer("traditional-order");
    const reading = (label, book, chapter, verses) => ({ slot: "old_testament", label, book, chapter, verses });
    file.days[0].readings = [reading("John 3:1–5", "JHN", 3, [1, 5]), reading("John 3:6–9", "JHN", 3, [6, 9]), reading("Psalm 23", "PSA", 23, null)];
    w.server.state.functions["read-plan"].push(() => W.json(200, file));
    const { data: journey } = await w.use("@/data/readingRepository").startReadingJourney("traditional-order", { year: 2026, month: 12, day: 24 });
    await marksOf(w).highlightVerses(place("JHN", 3, 4, 7), "gold");
    const { ReadingDayScreen } = w.use("@/screens/reading/ReadingDayScreen");
    const screen = openScreen(w, ReadingDayScreen, { route: { params: { journeyId: journey.id, day: 1 } } });
    let nodes = await screen.shown((all) => versesOf(all).length === 9 + VERSES, "the day's three readings");
    assert.deepEqual([4, 5, 6, 7, 8].map((verse) => drawn(nodes, verse).background), ["bg-mark-gold", "bg-mark-gold", "bg-mark-gold", "bg-mark-gold", null]);
    const ofJohn = (node) => node.props.accessibilityLabel.includes("JHN");
    const ofPsalm = (node) => node.props.accessibilityLabel.includes("PSA");
    await screen.tap(4, 300, ofJohn);
    nodes = await screen.tap(5, 300, ofJohn);
    assert.deepEqual(textOf(barOf(nodes))[0], "John 3:4–5");
    assert.deepEqual(labelsOf(barOf(nodes), "Pressable"), ["Clear selection", "Highlight rose", "Gold, chosen", "Highlight sage", "Highlight lavender", "Save", "Ask Scholar about this", "Write about this verse", "Share", "Copy"]);
    nodes = await screen.tap(6, 300, ofJohn);
    assert.deepEqual([textOf(barOf(nodes))[0], selectedOn(nodes)], ["John 3:6", [6]], "the next number, but in the other reading");
    nodes = await screen.tap(7, 300, ofPsalm);
    assert.deepEqual([textOf(barOf(nodes))[0], selectedOn(nodes)], ["Psalm 23:7", [7]], "one chapter at a time");
    await screen.press("Copy");
    assert.deepEqual(w.rig.clipboard.texts, [`“${wordsOf("BSB", "PSA", 23, 7)}”\nPsalm 23:7 (BSB)`]);
    screen.close();
  });
}

// ================================================================== the bar and its actions
async function barChecks() {
  await test("the bar: the reference and its close, four colors, five actions in their order, each one word over an icon, said in full to a screen reader; nothing buzzes", async (w) => {
    const screen = await openChapter(w);
    const nodes = await screen.tap(16);
    const bar = barOf(nodes);
    assert.deepEqual(textOf(bar), ["John 3:16", "Save", "Scholar", "Write", "Share", "Copy"]);
    assert.deepEqual(labelsOf(bar, "Pressable"), [
      "Clear selection",
      ...COLORS.map(colorLabel),
      "Save",
      "Ask Scholar about this",
      "Write about this verse",
      "Share",
      "Copy",
    ]);
    const header = bar.find((node) => node.type === "Text" && node.props.accessibilityRole === "header");
    assert.equal(header.props.className.includes("text-scripture-ref"), true);
    const swatches = bar.filter((node) => node.type === "View" && /\bbg-mark-/.test(node.props.className ?? ""));
    assert.deepEqual(swatches.map((node) => /bg-mark-[a-z]+/.exec(node.props.className)[0]), COLORS.map((color) => `bg-mark-${color}`));
    for (const swatch of swatches) for (const part of ["size-7", "border-mauve", "rounded-full"]) has(swatch.props.className, part, "a circle of 28 with a mauve ring");
    assert.equal(bar.filter((node) => node.type === "View" && (node.props.className ?? "").includes("size-11")).length, 10, "ten targets of 44");
    assert.deepEqual(w.hapticsCalls, []);
    screen.close();
  });

  await test("the bar's cells: five or six in one row while each has 48 points for a unit of text size, else rows of three; every width from 320 to 430 holds them", async (w) => {
    const { actionsPerRow } = w.use("@/components/bible/SelectionBar");
    const inner = (width) => width - 2 * (width < 360 ? 16 : 20);
    for (const cells of [5, 6]) {
      for (let width = 320; width <= 430; width += 1) {
        for (const scale of [1, 1.15, 1.3, 2]) {
          const perRow = actionsPerRow(cells, inner(width), scale);
          assert.ok(perRow === cells || perRow === 3);
          assert.ok(inner(width) / perRow >= 48 * Math.min(scale, 1.3), `${cells} cells at ${width} and ${scale}`);
        }
      }
      assert.equal(actionsPerRow(cells, inner(390), 1), cells, "one row on a usual phone");
    }
    assert.deepEqual([actionsPerRow(5, inner(320), 1), actionsPerRow(5, inner(320), 1.3)], [5, 3]);
    w.rig.window = { width: 320, height: 568, fontScale: 1.3 };
    const screen = await openChapter(w);
    const nodes = await screen.tap(16);
    const share = only(nodes, "Share");
    assert.equal(share.props.style({ pressed: false })[0].width, (320 - 32) / 3);
    screen.close();
  });

  await test("a color: it shows in the chapter at once and the selection ends; the color every verse has carries a check and a tap on it takes it off; over two colors a tap makes them one", async (w) => {
    const screen = await openChapter(w);
    await screen.tap(16);
    let nodes = await screen.press(colorLabel("rose"));
    assert.deepEqual([barOf(nodes), drawn(nodes, 16).background, await onPhone(w)], [null, "bg-mark-rose", ["JHN 3:16 rose"]]);
    await screen.tap(17);
    await screen.press(colorLabel("gold"));
    await screen.tap(16);
    nodes = await screen.tap(17);
    assert.deepEqual(COLORS.map((color) => labelsOf(barOf(nodes)).includes(colorLabel(color))), [true, true, true, true], "two colors: none is chosen");
    await screen.press(colorLabel("sage"));
    await screen.tap(16);
    nodes = await screen.tap(17);
    const chosen = only(nodes, "Sage, chosen");
    assert.equal(chosen.props.accessibilityState.selected, true);
    assert.equal(inside(nodes, chosen).filter((node) => node.type === "Icon" && node.props.name.ios === "checkmark").length, 1);
    nodes = await screen.press("Sage, chosen");
    assert.deepEqual([barOf(nodes), await onPhone(w)], [null, []]);
    assert.deepEqual([drawn(nodes, 16).background, drawn(nodes, 17).background], [null, null]);
    screen.close();
  });

  await test("Save: the bookmark, the toast and the selection's end; saved verses offer Saved, which takes the save off and says so; a verse of the two not saved offers Save", async (w) => {
    const screen = await openChapter(w);
    await screen.tap(16);
    let nodes = await screen.press("Save");
    assert.deepEqual([barOf(nodes), drawn(nodes, 16).bookmark, await onPhone(w)], [null, true, ["JHN 3:16 saved"]]);
    const toast = () => {
      const [shown] = screen.draw().filter((node) => node.type === "Animated.View" && node.props.accessibilityLiveRegion === "polite");
      return shown === undefined ? null : shown.props.accessibilityLabel;
    };
    assert.equal(toast(), "Saved");
    // Just above the foot of the screen: there is no tab bar and no dock here.
    const [anchor] = nodes.filter((node) => node.type === "View" && node.at.includes("/Toast") && Array.isArray(node.props.style));
    assert.equal(anchor.props.style[1].bottom, 34 + 12);
    await W.advance(2600);
    await screen.still();
    assert.equal(toast(), null, "it goes by itself");
    await screen.tap(16);
    nodes = await screen.tap(17);
    assert.ok(labelsOf(barOf(nodes)).includes("Save"), "one of the two is not saved");
    await screen.tap(17);
    nodes = screen.draw();
    const saved = only(barOf(nodes), "Saved");
    assert.equal(inside(nodes, saved).some((node) => node.type === "Icon" && node.props.name.ios === "bookmark.fill"), true);
    await screen.press("Saved");
    assert.deepEqual([toast(), await onPhone(w)], ["Removed from saved", []]);
    screen.close();
  });

  await test("a mark the phone could not keep is said plainly, and the selection stays to be tried again", async (w) => {
    const screen = await openChapter(w);
    await screen.tap(16);
    const db = w.use("@/db/bibleMarks");
    const real = db.putMark;
    db.putMark = async () => {
      throw new Error("the disk is full");
    };
    for (const label of [colorLabel("rose"), "Save"]) {
      const nodes = await screen.press(label);
      assert.deepEqual([selectedOn(nodes), drawn(nodes, 16).background, await onPhone(w)], [[16], null, []]);
      const [toast] = nodes.filter((node) => node.type === "Animated.View" && node.props.accessibilityLiveRegion === "polite");
      assert.equal(toast.props.accessibilityLabel, "We couldn’t save that. Please try again.");
      assert.ok(!inside(nodes, toast).some((node) => node.type === "Icon"), "no check, which would read as done");
      const [anchor] = nodes.filter((node) => node.type === "View" && node.at.includes("/Toast") && Array.isArray(node.props.style));
      assert.equal(anchor.props.style[1].bottom, 180 + 12, "above the bar");
    }
    db.putMark = real;
    await screen.press("Save");
    assert.deepEqual(await onPhone(w), ["JHN 3:16 saved"]);
    screen.close();
  });

  await test("Scholar and Write: a new conversation with the question typed and not sent, and New Entry named by the reference, as the sheet did; the selection ends", async (w) => {
    const screen = await openChapter(w);
    await screen.tap(16);
    await screen.tap(17);
    let nodes = await screen.press("Ask Scholar about this");
    assert.equal(barOf(nodes), null);
    await screen.tap(16);
    nodes = await screen.press("Write about this verse");
    assert.equal(barOf(nodes), null);
    assert.deepEqual(w.rig.navigated, [
      ["Conversation", { compose: "type", prefill: "What does John 3:16–17 mean?" }],
      ["NewEntry", { mode: "write", origin: "today", title: "John 3:16", returnTo: "back" }],
    ]);
    assert.equal(w.server.state.functionCalls.filter((call) => call.name !== "read-bible").length, 0, "nothing was sent");
    screen.close();
  });

  await test("Pro on Scholar's cell: only when the plan is known and is not Pro and the free conversation is used up or cannot be read; it does the same thing", async (w) => {
    const store = w.use("@/store/entitlementStore").useEntitlementStore;
    const cell = async (tier) => {
      store.getState().start("user_a", "test");
      if (tier !== null) store.getState().setEntitlement("user_a", tier, null);
      const screen = await openChapter(w);
      const nodes = await screen.tap(16);
      const pro = textOf(barOf(nodes)).includes("Pro");
      assert.ok(labelsOf(barOf(nodes)).includes(pro ? "Ask Scholar about this, Pro" : "Ask Scholar about this"));
      if (pro) await screen.press("Ask Scholar about this, Pro");
      screen.close();
      store.getState().clear();
      return pro;
    };
    assert.deepEqual([await cell(null), await cell("free"), await cell("trial")], [false, false, false], "the free conversation is not had yet");
    w.server.state.scholarFreeUse = [{ user_id: "user_a", conversation_id: "c1", messages: 8, talk_ms: 0, created_at: "2026-12-01T00:00:00Z" }];
    assert.deepEqual([await cell("free"), await cell("trial"), await cell("pro"), await cell(null)], [true, true, false, false]);
    assert.equal(w.rig.navigated.length, 2);
    w.server.state.scholarFreeUse = [];
    w.server.state.rest.scholar_free_use.push(() => W.json(500, { code: "XX000", message: "down", details: null, hint: null }));
    assert.equal(await cell("free"), true, "a use that cannot be read");
  });

  await test("Copy: the quoted words, then the reference and the translation on their own line, in one tap; with no clipboard module the iPhone's share menu opens with the same words", async (w) => {
    chooseTranslation(w, "KJV");
    const screen = await openChapter(w);
    await screen.tap(16);
    await screen.tap(17);
    let nodes = await screen.press("Copy");
    const copied = `“${wordsOf("KJV", "JHN", 3, 16)} ${wordsOf("KJV", "JHN", 3, 17)}”\nJohn 3:16–17 (KJV)`;
    assert.deepEqual([w.rig.clipboard.texts, w.rig.shared, barOf(nodes)], [[copied], [], null]);
    assert.ok(textOf(nodes).includes("Copied"));
    await W.advance(2600);
    w.rig.clipboard.there = false;
    await screen.tap(16);
    nodes = await screen.press("Copy");
    assert.deepEqual([w.rig.clipboard.texts.length, w.rig.shared, barOf(nodes)], [1, [`“${wordsOf("KJV", "JHN", 3, 16)}”\nJohn 3:16 (KJV)`], null]);
    assert.ok(!textOf(nodes).includes("Copied"), "it was not copied");
    screen.close();
  });

  await test("Share: one picture with its headline, the words, the reference with the translation and the scene of the chapter's book; a spinner while it is made, and the selection ends when the share menu closes", async (w) => {
    const screen = await openChapter(w);
    await screen.tap(16);
    await screen.tap(17);
    w.rig.picture.making = deferred();
    w.rig.picture.menu = deferred();
    let nodes = await screen.press("Share");
    const cell = only(nodes, "Share");
    assert.deepEqual([cell.props.disabled, cell.props.accessibilityState.busy, inside(nodes, cell).some((node) => node.type === "ActivityIndicator")], [true, true, true]);
    w.rig.picture.making.resolve();
    nodes = await screen.still();
    assert.deepEqual([w.rig.picture.opened, selectedOn(nodes)], [["file:///cache/share/1/card.jpg"], [16, 17]], "kept while the menu is open");
    w.rig.picture.menu.resolve();
    assert.equal(barOf(await screen.still()), null);
    assert.deepEqual(w.rig.picture.made, [
      {
        headline: "A verse for you",
        detail: `“${wordsOf("BSB", "JHN", 3, 16)} ${wordsOf("BSB", "JHN", 3, 17)}”`,
        reference: "John 3:16–17 · BSB",
        scene: 42 % 20,
        width: 390 - 40,
        fontScale: 1,
      },
    ]);
    assert.deepEqual(w.rig.shared, []);
    screen.close();
  });

  await test("Share: up to 500 characters are a picture, past 320 at text size 1 at most; 501 go as text in GraceHush's panel, and so does everything where no picture can be made; closing the panel ends the selection", async (w) => {
    w.rig.window = { width: 390, height: 844, fontScale: 1.3 };
    const verse = (length) => "a".repeat(length);
    w.server.state.bibleBlocks = () => [320, 321, 500, 501, 40].map((length, index) => ({ type: "verse", number: index + 1, text: verse(length), poetic: false }));
    const screen = await openChapter(w);
    for (const number of [1, 2, 3]) {
      await screen.tap(number);
      await screen.press("Share");
    }
    assert.deepEqual(w.rig.picture.made.map((card) => [card.detail.length - 2, card.fontScale]), [[320, 1.3], [321, 1], [500, 1]]);
    await screen.tap(4);
    let nodes = await screen.press("Share");
    assert.equal(w.rig.picture.made.length, 3, "501 characters are no picture");
    assert.ok(nodes.some((node) => node.type === "BottomSheet") && selectedOn(nodes).includes(4), "the panel, over the selection");
    const more = only(nodes, w.use("@/constants/copy").copy.share.moreLabel);
    more.props.onPress();
    await W.advance(2000);
    nodes = await screen.still();
    assert.deepEqual([w.rig.shared.length, barOf(nodes), nodes.some((node) => node.type === "BottomSheet")], [1, null, false]);
    has(w.rig.shared[0], "John 3:4 (BSB)", "the text names the reference and the translation");
    has(w.rig.shared[0], `“${verse(501)}”`, "with the words");
    w.rig.picture.can = false;
    await screen.tap(5);
    nodes = await screen.press("Share");
    assert.ok(nodes.some((node) => node.type === "BottomSheet"), "no picture can be made here");
    screen.close();
  });
}

// ================================================================== the marks on the page
async function drawingChecks() {
  await test("the page: a highlight's color behind the verse with a plum number, a saved verse's bookmark, both said before the words; a mark made on another phone shows when it comes", async (w) => {
    await marksOf(w).highlightVerses(place("JHN", 3, 16), "rose");
    await marksOf(w).saveVerses(place("JHN", 3, 16, 17), true);
    const screen = await openChapter(w);
    let nodes = await screen.still();
    const words16 = wordsOf("BSB", "JHN", 3, 16);
    assert.deepEqual(drawn(nodes, 16), { label: `Verse 16, highlighted rose, saved. ${words16}`, selected: false, background: "bg-mark-rose", number: "plum", bookmark: true, line: null });
    assert.deepEqual(drawn(nodes, 17), { label: `Verse 17, saved. ${wordsOf("BSB", "JHN", 3, 17)}`, selected: false, background: null, number: "rosewood", bookmark: true, line: null });
    assert.deepEqual(drawn(nodes, 18), { label: `Verse 18. ${wordsOf("BSB", "JHN", 3, 18)}`, selected: false, background: null, number: "rosewood", bookmark: false, line: null });
    assert.equal(versesOf(nodes)[0].props.accessibilityHint, "Selects this verse");
    // In the page's margin, whole on the screen at every width, and a tap goes through it.
    const bookmarkAt = (all) => inside(all, versesOf(all)[15]).find((node) => node.type === "View" && node.props.pointerEvents === "none").props.style[1].left;
    assert.equal(20 + bookmarkAt(nodes), 1);
    w.rig.window = { ...w.rig.window, width: 320 };
    const narrow = await openChapter(w);
    assert.equal(16 + bookmarkAt(await narrow.still()), 1);
    narrow.close();
    w.server.state.bibleMarks = [serverMark("JHN", 3, 18, "lavender")];
    // The two made here were never sent (no engine): they wait, and stay.
    await marksOf(w).refreshMarks(true);
    nodes = await screen.still();
    assert.deepEqual([16, 17, 18].map((verse) => drawn(nodes, verse).background), ["bg-mark-rose", null, "bg-mark-lavender"]);
    screen.close();
  });

  await test("source: no text of the app has a dotted, dashed or wavy line: on the iPhone React Native draws those itself, and through the words when they have a line height", async () => {
    const files = fs.readdirSync(path.join(REPO, "src"), { recursive: true }).map(String).filter((file) => /\.tsx?$/.test(file));
    assert.ok(files.length > 200, "the app's files were read");
    for (const file of files) {
      assert.doesNotMatch(fs.readFileSync(path.join(REPO, "src", file), "utf8"), /textDecorationStyle|decoration-(dotted|dashed|wavy)/, file);
    }
  });

  await test("a reflection's passage: marked in blush as before and scrolled to; where the person's own color meets it their color is drawn, and it is still read as marked", async (w) => {
    await marksOf(w).highlightVerses(place("PHP", 4, 7, 8), "gold");
    const screen = await openChapter(w, { reference: "Philippians 4:6–7" });
    const nodes = await screen.still();
    assert.deepEqual([5, 6, 7, 8].map((verse) => drawn(nodes, verse).background), [null, "bg-blush", "bg-mark-gold", "bg-mark-gold"]);
    assert.ok(drawn(nodes, 6).label.startsWith("Verse 6, marked. "));
    assert.ok(drawn(nodes, 7).label.startsWith("Verse 7, marked, highlighted gold. "));
    assert.ok(drawn(nodes, 8).label.startsWith("Verse 8, highlighted gold. "));
    assert.deepEqual(w.rig.scrolls, [{ y: 900 - 24, animated: true }], "to the passage, once");
    screen.close();
  });

  await test("the four colors: ink and the plum number read on each at 4.5:1 or better and the ring on white at 3:1, each has a class written whole, and no color is written in a component", async (w) => {
    const css = read("global.css");
    const token = (name) => new RegExp(`--color-${name}: (#[0-9A-F]{6});`, "i").exec(css)[1];
    const channel = (hex, at) => {
      const value = parseInt(hex.slice(at, at + 2), 16) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    const light = (hex) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
    const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    const { markClasses } = w.use("@/constants/theme");
    const { MARK_COLORS } = w.use("@/constants/app");
    assert.deepEqual(MARK_COLORS, COLORS);
    for (const color of COLORS) {
      const hex = token(`mark-${color}`);
      assert.ok(contrast(token("ink"), hex) >= 9.4, `ink on ${color}: ${contrast(token("ink"), hex).toFixed(2)}`);
      assert.ok(contrast(token("plum"), hex) >= 4.5, `plum on ${color}: ${contrast(token("plum"), hex).toFixed(2)}`);
      assert.equal(markClasses[color], `bg-mark-${color}`);
      has(read("src/constants/theme.ts"), `"bg-mark-${color}"`, "written whole, or Tailwind does not see it");
    }
    assert.ok(contrast(token("mauve"), "#FFFFFF") >= 3);
    for (const file of NEW_SCREEN_FILES) assert.equal(/#[0-9A-Fa-f]{3,8}\b/.test(read(file).replace(/\/\/.*$/gm, "")), false, `${file} writes a color`);
  });
}

// ================================================================== the list, the home and the card
async function openMarks(w) {
  const { BibleMarksScreen } = w.use("@/screens/bible/BibleMarksScreen");
  const screen = openScreen(w, BibleMarksScreen);
  await screen.still();
  return screen;
}
// The list as it is read: a color's heading as "[Rose]", and a row as its reference and the words under it.
function listOf(nodes) {
  const list = nodes.find((node) => node.type === "FlatList");
  if (list === undefined) return [];
  return inside(nodes, list)
    .filter((node) => node.type === "Pressable" || (node.type === "Text" && node.props.accessibilityRole === "header"))
    .filter((node) => !node.props.accessibilityLabel?.startsWith("More for"))
    .map((node) => (node.type === "Text" ? `[${textOf(inside(nodes, node)).join("")}]` : node.props.accessibilityLabel));
}
const chip = (nodes, label) => nodes.find((node) => node.type === "Pressable" && node.props.accessibilityRole === "tab" && node.props.accessibilityLabel === label);

async function listChecks() {
  await test("the list: the saved passages with the newest save first, each its reference and its words; the highlights under each color's name, in the Bible's order; a tap opens the chapter at the passage", async (w) => {
    const marks = marksOf(w);
    await marks.saveVerses(place("PSA", 23, 1, 2), true);
    W.clock.now += 60_000;
    await marks.saveVerses(place("JHN", 3, 16), true);
    await marks.highlightVerses(place("JHN", 3, 16, 17), "rose");
    await marks.highlightVerses(place("GEN", 1, 1), "rose");
    await marks.highlightVerses(place("ROM", 8, 28), "sage");
    const screen = await openMarks(w);
    let nodes = await screen.shown((all) => listOf(all).every((row) => row.includes(". ")), "the words");
    assert.ok(textOf(nodes).includes("Highlights and saved verses"));
    assert.deepEqual([chip(nodes, "Saved").props.accessibilityState.selected, chip(nodes, "Highlights").props.accessibilityState.selected], [true, false]);
    const said = (book, chapter, ...verses) => verses.map((verse) => wordsOf("BSB", book, chapter, verse)).join(" ");
    assert.deepEqual(listOf(nodes), [`John 3:16. ${said("JHN", 3, 16)}`, `Psalm 23:1–2. ${said("PSA", 23, 1, 2)}`]);
    const [quote] = nodes.filter((node) => node.type === "Text" && node.props.numberOfLines === 4);
    assert.equal(quote.props.className, "text-body text-ink");
    chip(nodes, "Highlights").props.onPress();
    nodes = await screen.shown((all) => listOf(all).filter((row) => row.includes(". ")).length === 3, "the highlights' words");
    assert.deepEqual(listOf(nodes), ["[Rose]", `Genesis 1:1. ${said("GEN", 1, 1)}`, `John 3:16–17. ${said("JHN", 3, 16, 17)}`, "[Sage]", `Romans 8:28. ${said("ROM", 8, 28)}`]);
    assert.deepEqual(nodes.find((node) => node.type === "FlatList").props.stickyHeaderIndices, [0, 3], "each color's name stays at the top over its passages");
    await screen.press(`John 3:16–17. ${said("JHN", 3, 16, 17)}`);
    assert.deepEqual(w.rig.navigated, [["BibleChapter", { reference: "John 3:16–17" }]]);
    screen.close();
  });

  await test("the list: it opens on Highlights when nothing is saved, says what will be here when nothing is, and a passage of more than six verses opens by its first", async (w) => {
    let screen = await openMarks(w);
    let nodes = screen.draw();
    assert.ok(textOf(nodes).includes("Verses you highlight or save will be here."));
    chip(nodes, "Highlights").props.onPress();
    assert.ok(textOf(await screen.still()).includes("Verses you highlight or save will be here."));
    screen.close();
    await marksOf(w).highlightVerses(place("PSA", 119, 1, 7), "gold");
    screen = await openMarks(w);
    nodes = await screen.shown((all) => listOf(all).length === 2, "the highlight");
    assert.equal(chip(nodes, "Highlights").props.accessibilityState.selected, true);
    const row = listOf(await screen.shown((all) => listOf(all)[1].includes(". "), "its words"))[1];
    assert.ok(row.startsWith("Psalm 119:1–7. "));
    await screen.press(row);
    assert.deepEqual(w.rig.navigated, [["BibleChapter", { reference: "Psalm 119:1" }]]);
    chip(screen.draw(), "Saved").props.onPress();
    assert.ok(textOf(await screen.still()).includes("Verses you save will be here."));
    await marksOf(w).highlightVerses(place("PSA", 119, 1, 7), null);
    await marksOf(w).saveVerses(place("PSA", 119, 1), true);
    chip(screen.draw(), "Highlights").props.onPress();
    assert.ok(textOf(await screen.still()).includes("Verses you highlight will be here."));
    screen.close();
  });

  await test("the list's words are the person's translation's: at a place it leaves out the row says so, and a new choice is read again when the list is shown", async (w) => {
    chooseTranslation(w, "WEB");
    await marksOf(w).saveVerses(place("ROM", 16, 25, 27), true);
    await marksOf(w).saveVerses(place("JHN", 5, 3, 5), true);
    const screen = await openMarks(w);
    let nodes = await screen.shown((all) => listOf(all).every((row) => row.includes(". ")), "the words");
    assert.deepEqual(listOf(nodes).sort(), [
      `John 5:3–5. ${[3, 4, 5].map((verse) => wordsOf("WEB", "JHN", 5, verse)).join(" ")}`,
      "Romans 16:25–27. Not in the World English Bible.",
    ]);
    w.setFocused(false);
    chooseTranslation(w, "BSB");
    await screen.still();
    w.setFocused(true);
    nodes = await screen.shown((all) => listOf(all).every((row) => row.includes("BSB")), "the words in the BSB");
    assert.deepEqual(listOf(nodes).sort(), [
      `John 5:3–5. ${[3, 5].map((verse) => wordsOf("BSB", "JHN", 5, verse)).join(" ")}`,
      `Romans 16:25–27. ${[25, 26, 27].map((verse) => wordsOf("BSB", "ROM", 16, verse)).join(" ")}`,
    ]);
    assert.deepEqual(chaptersAsked(w).sort(), ["BSB JHN 5", "BSB ROM 16", "WEB JHN 5", "WEB ROM 16"]);
    screen.close();
  });

  await test("the list never floods the server: one ask a chapter, two at a time, only for the rows on or near the screen, and a row scrolled past before its turn is not asked for", async (w) => {
    const marks = marksOf(w);
    // Sixty chapters, two passages in each.
    for (let chapter = 1; chapter <= 60; chapter += 1) {
      await marks.highlightVerses(place("PSA", chapter, 1), "rose");
      await marks.highlightVerses(place("PSA", chapter, 5), "rose");
    }
    const held = [];
    let most = 0;
    let open = 0;
    const answer = (call) => {
      const wait = deferred();
      open += 1;
      most = Math.max(most, open);
      held.push({ chapter: call.body.chapter, go: () => { open -= 1; wait.resolve(); } });
      return wait.promise.then(() => W.json(200, {
        bookId: "PSA", bookName: "Psalms", chapter: call.body.chapter, chapters: 150, blocks: chapterBlocks(call.body.chapter, "BSB", "PSA"),
        highlight: null, translation: "BSB", translations: ["BSB", "KJV", "WEB", "ASV"],
      }));
    };
    w.server.state.functions["read-bible"].push(...Array.from({ length: 60 }, () => answer));
    w.rig.rows = { from: 0, to: 9 };
    const screen = await openMarks(w);
    await until(() => held.length === 2, "the first two chapters asked for");
    let nodes = await screen.still();
    assert.deepEqual([held.map((ask) => ask.chapter), nodes.find((node) => node.type === "FlatList").props.windowSize], [[1, 2], 3]);
    assert.equal(listOf(nodes).length, 9, "every reference is there at once");
    assert.equal(nodes.filter((node) => node.type === "Skeleton").length, 8, "with two lines waiting for each row's words");
    // Rows 0 to 8 are the heading and Psalms 1 to 4. Scrolled far down before Psalms 3 and 4 had their turn.
    w.rig.scrollTo({ from: 81, to: 89 });
    await screen.still();
    held[0].go();
    await until(() => held.length === 3, "the next");
    held[1].go();
    await until(() => held.length === 4, "and the next");
    await screen.still();
    assert.deepEqual(held.map((ask) => ask.chapter), [1, 2, 41, 42], "Psalms 3 and 4 were scrolled past");
    held.slice(2).forEach((ask) => ask.go());
    await until(() => held.length === 6, "the last two on the screen");
    held.slice(4).forEach((ask) => ask.go());
    nodes = await screen.shown((all) => listOf(all).every((row) => row.includes(". ")), "all their words");
    // Back at the top: Psalms 1 and 2 are known, 3 and 4 are asked for now.
    w.rig.scrollTo({ from: 0, to: 9 });
    await screen.still();
    await until(() => held.length === 8, "the two that were passed");
    held.slice(6).forEach((ask) => ask.go());
    await screen.shown((all) => listOf(all).slice(1).every((row) => row.includes(". ")), "the first rows' words");
    assert.deepEqual([held.map((ask) => ask.chapter).sort((a, b) => a - b), most], [[1, 2, 3, 4, 41, 42, 43, 44], 2]);
    screen.close();
  });

  await test("the list offline: the references, the words of the chapters on this phone, and one line at the top for the rest; the connection back, they come by themselves", async (w) => {
    await marksOf(w).saveVerses(place("JHN", 3, 16), true);
    await marksOf(w).saveVerses(place("ROM", 8, 28), true);
    await w.use("@/data/bibleRepository").readChapter("JHN", 3);
    setOnline(w, false);
    const screen = await openMarks(w);
    let nodes = await screen.shown((all) => textOf(all).includes(words(w).offline), "the line");
    assert.equal(words(w).offline, "Connect to the internet to read the verses that aren’t on this phone yet.");
    assert.deepEqual(listOf(nodes).sort(), [`John 3:16. ${wordsOf("BSB", "JHN", 3, 16)}`, "Romans 8:28"]);
    assert.equal(nodes.filter((node) => node.type === "Skeleton").length, 0, "nothing waits for what will not come");
    assert.equal(asked(w).length, 1);
    setOnline(w, true);
    nodes = await screen.shown((all) => listOf(all).every((row) => row.includes(". ")), "the words");
    assert.ok(!textOf(nodes).includes(words(w).offline));
    assert.deepEqual(chaptersAsked(w), ["BSB JHN 3", "BSB ROM 8"], "the kept chapter was not asked for");
    screen.close();
  });

  await test("the list's “⋯”: a sheet with the reference and one button, which takes off what the chip shows and leaves the other half", async (w) => {
    await marksOf(w).saveVerses(place("JHN", 3, 16, 17), true);
    await marksOf(w).highlightVerses(place("JHN", 3, 16, 17), "rose");
    const screen = await openMarks(w);
    await screen.shown((all) => listOf(all).length === 1, "the saved passage");
    let nodes = await screen.press("More for John 3:16–17");
    const sheet = () => screen.draw().find((node) => node.type === "BottomSheet");
    assert.deepEqual(textOf(inside(nodes, sheet())), ["John 3:16–17", "Remove from saved"]);
    nodes = await screen.press("Remove from saved");
    assert.deepEqual([sheet(), await onPhone(w), listOf(nodes)], [undefined, ["JHN 3:16 rose", "JHN 3:17 rose"], []]);
    chip(nodes, "Highlights").props.onPress();
    await screen.still();
    nodes = await screen.press("More for John 3:16–17");
    assert.deepEqual(textOf(inside(nodes, sheet())), ["John 3:16–17", "Remove highlight"]);
    await screen.press("Remove highlight");
    assert.deepEqual(await onPhone(w), []);
    screen.close();
  });

  await test("the Bible home: one row above “Browse the Bible”, there only while something is marked, opens the list; the verse of the day's card saves its whole passage and takes it off, and shares it as before", async (w) => {
    const { BibleScreen } = w.use("@/screens/bible/BibleScreen");
    const screen = openScreen(w, BibleScreen);
    let nodes = await screen.shown((all) => labelsOf(all).includes("Save the verse of the day"), "the verse of the day");
    assert.ok(!labelsOf(nodes).includes("Highlights and saved verses"), "nothing is marked");
    const { verseOfDayFor } = w.use("@/utils/verseOfDay");
    const day = verseOfDayFor("2027-01-03");
    assert.ok(day.last > day.first, "January 3 is a range");
    nodes = await screen.press("Save the verse of the day");
    const saved = Array.from({ length: day.last - day.first + 1 }, (_, index) => `${day.book} ${day.chapter}:${day.first + index} saved`);
    assert.deepEqual(await onPhone(w), saved.sort());
    const button = only(nodes, "Saved, the verse of the day");
    assert.equal(inside(nodes, button).some((node) => node.type === "Icon" && node.props.name.ios === "bookmark.fill"), true);
    const at = (label) => nodes.findIndex((node) => node.props?.accessibilityLabel === label);
    assert.ok(at("Saved, the verse of the day") < at("Share the verse of the day"), "before Share");
    const browse = nodes.findIndex((node) => node.type === "text" && node.text === "Browse the Bible");
    assert.ok(at("Highlights and saved verses") > 0 && at("Highlights and saved verses") < browse, "above Browse the Bible");
    nodes = await screen.press("Highlights and saved verses");
    assert.deepEqual(w.rig.navigated, [["BibleMarks"]]);
    nodes = await screen.press("Saved, the verse of the day");
    assert.deepEqual(await onPhone(w), []);
    assert.ok(!labelsOf(nodes).includes("Highlights and saved verses"), "and the row goes");
    await screen.press("Share the verse of the day");
    const [{ headline, reference, scene }] = w.rig.picture.made;
    assert.deepEqual([headline, reference, scene], ["Verse of the day", `Lamentations 3:${day.first}–${day.last} · BSB`, 3]);
    screen.close();
  }, { now: Date.parse("2027-01-03T12:00:00Z") });
}

// ================================================================== the shipped files
const NEW_SCREEN_FILES = ["src/components/bible/SelectionBar.tsx", "src/components/bible/ChapterBlocks.tsx", "src/screens/bible/BibleMarksScreen.tsx"];
const NEW_FILES = [
  ...NEW_SCREEN_FILES,
  "src/data/marksRemote.ts",
  "src/data/marksRepository.ts",
  "src/db/bibleMarks.ts",
  "src/hooks/useAskScholar.ts",
  "src/hooks/useChapterMarks.ts",
  "src/hooks/useMarkedWords.ts",
  "src/hooks/useVerseSelection.ts",
  "src/services/clipboard.ts",
  "src/utils/marks.ts",
];

async function fileChecks() {
  await test("never counted: the list is no tracked screen, no new file asks for an event or logs, only marksRemote.ts names the table on the server, with its columns", async (w) => {
    const { TRACKED_SCREENS } = w.use("@/services/analyticsPolicy");
    assert.ok(!TRACKED_SCREENS.includes("BibleMarks"));
    for (const file of NEW_FILES) {
      const text = read(file).replace(/^\s*\/\/.*$/gm, "");
      assert.equal(/\btrack\(|analytics|console\.|\bfetch\(/.test(text), false, `${file} counts, logs or calls`);
      if (file !== "src/data/marksRemote.ts") assert.equal(/\.from\("bible_marks"\)/.test(text), false, file);
    }
    const remote = read("src/data/marksRemote.ts");
    assert.ok(!remote.includes('select("*")') && !remote.includes(".select()"));
    assert.equal(w.use("@/data/columns").MARK_COLUMNS, "book, chapter, verse, color, saved_at");
    has(read("src/navigation/RootNavigator.tsx"), '<Stack.Screen name="BibleMarks" component={BibleMarksScreen} />', "the screen is registered");
    // React Native's own module, looked for by its name: importing it warns.
    assert.ok(!/import \{[^}]*\bClipboard\b[^}]*\} from "react-native"/.test(NEW_FILES.map(read).join("\n")));
  });

  await test("the privacy policy says it wherever it speaks of the reading plans: what is kept and that nobody else sees it, on the phone, for whom, how long, in the export and in the deletion", async () => {
    const policy = read("docs/privacy-policy.md");
    for (const words of [
      "- **Your highlights and saved verses.** Which Bible verses you highlight or save: the verse’s place, the color, and when you saved it. No one else sees them.",
      "When you share your word for today or a Bible verse as a picture, the app draws that picture on your phone",
      "So are your highlights and saved verses, so they show offline; signing out removes them too.",
      "- To keep your journal, prayers, reading plans, highlights and saved verses, and settings,",
      "generated content, reading plans, highlights and saved verses, reading groups and what you post",
      "We keep your highlights and saved verses until you remove them or delete your account.",
      "your highlights and saved verses (each by its place in the Bible) and your reading plans",
      "the records of your live talks, your highlights and saved verses, your reading plans,",
    ]) {
      has(policy, words, "the policy");
    }
  });

  await test("the words: the owner's copy, with nothing counted and nothing asked of anyone", async (w) => {
    const text = words(w);
    assert.deepEqual(text.colors, { rose: "Rose", gold: "Gold", sage: "Sage", lavender: "Lavender" });
    assert.deepEqual([text.title, text.views.saved, text.views.highlights], ["Highlights and saved verses", "Saved", "Highlights"]);
    assert.equal(text.clipboard("“Words.”", "John 3:16–17", "BSB"), "“Words.”\nJohn 3:16–17 (BSB)");
    assert.equal(text.notIn("World English Bible"), "Not in the World English Bible.");
    const lines = (value) => (typeof value === "string" ? [value] : typeof value === "object" ? Object.values(value).flatMap(lines) : []);
    assert.equal(lines(text).length, 26, "every fixed word of it");
    for (const line of lines(text)) assert.ok(!/[0-9]|'|Pro\b|streak/.test(line), line);
  });
}

(async () => {
  await pureChecks();
  await dataChecks();
  await selectionChecks();
  await barChecks();
  await drawingChecks();
  await listChecks();
  await fileChecks();
  finished = true;
  console.log(`bible marks app: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
  process.exit(failures.length === 0 ? 0 : 1);
})();
