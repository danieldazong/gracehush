// The prompt 53 checks: the whole Bible kept on the phone, and its search. They run the app's real TypeScript in Node on the
// journal-data world: the real gateway and service against a fake Supabase that signs links and serves small book files, the real
// SQLite files with their word index (Node's own SQLite), the real reading order, and the real screens (the search, the books and the
// Bible home), drawn into a plain tree by bible-marks/screens.cjs. Every check ends by asserting that nothing refused was sent and that
// the development log and the events say nothing of what was typed or read.
//
//   node --no-warnings supabase/tests/bible-search/app.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/bible-search/app.cjs
//
// What it cannot show is the phone: the keyboard, the time a book takes, iOS emptying the caches folder. The words of a verse here
// are placeholders, and no plain statement of the help line's list is ever printed.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either);
//   FAILFAST=1 stops at the first failure; TIMINGS=1 prints how long each check took.
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../journal-data/world.cjs");
const { drawWith, labelsOf, makeRig, only, openScreen, textOf, until } = require("../bible-marks/screens.cjs");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8").replace(/\r\n/g, "\n");
const has = (text, part, why) => assert.ok(text.includes(part), `${why}: "${part.slice(0, 90)}" is not there`);
const REFERENCES = JSON.parse(read("supabase/tests/bible-search/references.json"));

let passed = 0;
const failures = [];
let running = null;
let finished = false;
let stopped = false;
let pendingLimit;
const realSetTimeout = setTimeout;
const realClearTimeout = clearTimeout;
const CHECK_LIMIT_MS = 30_000;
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

// ------------------------------------------------------------------ the Bible of the checks
// Every book with its real number of chapters; a chapter is a heading, three placeholder verses, a paragraph break and, where a check
// needs words of its own, the verses named here. A verse says its translation, so a check can tell them apart.
const { BIBLE_BOOKS } = require("../profile-sync/loader.cjs").makeEnv().use("@/constants/bibleBooks");
const ALL = {
  // The calendar has Matthew 11:28; the others repeat the word more.
  "MAT 11:28": "Come and I will give you rest.",
  "JOB 1:9": "Rest and rest and rest and rest.",
  "JOB 1:10": "The restless ones.",
  "GEN 1:9": "Their peace was like still water.",
  "GEN 1:10": "Peaceful are the hills, and the still water is near.",
  "GEN 1:11": "Still, they said, the water of peace was theirs.",
  "ROM 1:9": "Don’t be troubled by the island.",
  "ROM 1:10": "It is written on the page.",
  "ROM 1:11": "Written for the island.",
  "EXO 1:9": "A burnt-offering on the hill.",
  "PSA 1:9": "He restores the weary,\nand leads them home.",
  "JHN 3:16": "A lantern for the whole valley.",
};
const OWN = {
  BSB: { "MIC 5:9": "O Bethlehem, small town.", "MRK 12:9": "Give it to Caesar.", "PHP 4:9": "Anxiety left the room." },
  KJV: { "MIC 5:9": "O Bethlehem, small town.", "MRK 12:9": "Give it to Cæsar.", "PHP 4:9": "Be careful for nothing." },
  ASV: { "MIC 5:9": "O Beth-lehem, small town.", "MRK 12:9": "Give it to Cæsar." },
  WEB: {},
};
const placeholder = (translation, bookId, chapter, verse) => `Line ${verse} of ${bookId} ${chapter} in ${translation}.`;
const verse = (bookId, number, text) => ({ type: "verse", number, text, poetic: bookId === "PSA" });
function chapterOf(translation, bookId, chapter, extra = {}) {
  const own = Object.entries({ ...ALL, ...OWN[translation], ...extra }).filter(([place]) => place.startsWith(`${bookId} ${chapter}:`));
  return [
    { type: "heading", text: `A heading of ${bookId}` },
    ...[1, 2, 3].map((number) => verse(bookId, number, placeholder(translation, bookId, chapter, number))),
    { type: "paragraph" },
    ...own.map(([place, text]) => verse(bookId, Number(place.split(":")[1]), text)).sort((a, b) => a.number - b.number),
  ];
}
const chaptersOf = (bookId) => BIBLE_BOOKS.find((book) => book.id === bookId).chapters;
const bookFile = (translation, bookId, extra) =>
  JSON.stringify({
    translation,
    book: bookId,
    chapters: Array.from({ length: chaptersOf(bookId) }, (_, index) => ({ chapter: index + 1, blocks: chapterOf(translation, bookId, index + 1, extra) })),
  });
const FILES = new Map();
function kept(translation, bookId) {
  const key = `${translation}-${bookId}`;
  if (!FILES.has(key)) FILES.set(key, bookFile(translation, bookId));
  return FILES.get(key);
}

// ------------------------------------------------------------------ one check
// What was typed or read here must never be in the development log.
const FORBIDDEN_IN_LOGS = /user_a|tokA|JHN|John|Psalm|MAT|Line \d|lantern|peace|rest\b|bible-text|token=/;

async function test(name, run, options = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  unhandled = null;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = Date.parse("2026-12-24T12:00:00Z");
  const rig = makeRig();
  rig.rows = { from: 0, to: 400 };
  const w = W.makeLiveWorld({ fakes: { ...rig.fakes, "@/components/HelpLine": { __esModule: true, HelpLine: "HelpLine" } }, wholeBible: "real" });
  w.rig = rig;
  w.server.state.bookFile = kept;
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
    assert.deepEqual(w.analyticsCalls, [], "nothing here is an event");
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
const text = (w) => w.use("@/db/bibleText");
const service = (w) => w.use("@/services/wholeBible");
const repo = (w) => w.use("@/data/bibleRepository");
const offered = (w, list) => w.use("@/store/bibleStore").useBibleStore.getState().setOffered(list ?? ["BSB", "KJV", "WEB", "ASV"]);
const stateOf = (w, translation = "BSB") => w.use("@/store/wholeBibleStore").useWholeBibleStore.getState().byTranslation[translation] ?? null;
const words = (w) => w.use("@/constants/copy").copy.bible.search;
const calls = (w) => w.server.state.functionCalls.filter((call) => call.name === "read-bible").map(({ body }) => body);
const wholeCalls = (w) => calls(w).filter((body) => body.whole === true);
const bibleDir = (w) => w.sqlite.onDisk("file:///caches/bible");
const query = (w, sql) => w.use("@/db/database").getDb().getAllAsync(sql);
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
// The whole Bible stored without its 66 downloads: what a check of the reading or the search begins with. The phone's own code
// stores it once a run; every later check begins with a copy of that file.
const STORED = new Map();
async function keepAll(w, ...translations) {
  offered(w);
  fs.mkdirSync(bibleDir(w), { recursive: true });
  for (const translation of translations.length === 0 ? ["BSB"] : translations) {
    const file = path.join(bibleDir(w), `${translation}.db`);
    if (STORED.has(translation)) {
      fs.writeFileSync(file, STORED.get(translation));
      continue;
    }
    for (const { id } of BIBLE_BOOKS) await text(w).keepBook(translation, id, w.server.state.bookVersion(translation, id), kept(translation, id));
    STORED.set(translation, fs.readFileSync(file));
  }
}
const placeOf = ({ bookId, chapter, verse: number }) => `${bookId} ${chapter}:${number}`;
const found = async (w, typed, translation = "BSB") => (await text(w).searchVerses(translation, typed)).verses.map(placeOf);

// ================================================================== the files on the phone
async function fileChecks() {
  await test("getting it: the 66 books of one translation come by signed links, 33 at a time at most, Psalms and the New Testament first, each stored as it arrives, with the progress counted to the end", async (w) => {
    offered(w);
    const seen = [];
    w.use("@/store/wholeBibleStore").useWholeBibleStore.subscribe((state) => void seen.push(state.byTranslation.KJV));
    await service(w).getWholeBible("KJV");
    assert.deepEqual(wholeCalls(w), [{ whole: true, translation: "KJV" }], "one request for the links");
    assert.deepEqual([...w.server.state.bookRequests].sort(), BIBLE_BOOKS.map(({ id }) => `KJV-${id}`).sort(), "each book once");
    assert.equal(w.server.state.booksAtOnce.most, 33);
    const early = ["PSA", ...BIBLE_BOOKS.filter((book) => book.testament === "new").map((book) => book.id)];
    assert.deepEqual(w.server.state.bookRequests.slice(0, 28), early.map((id) => `KJV-${id}`), "what people look for most comes first");
    // It is said to be on its way before the links are asked for, then again with them.
    assert.deepEqual(seen.map((state) => state.phase), [...Array(68).fill("getting"), "kept"]);
    assert.deepEqual(seen.slice(0, 68).map((state) => state.stored), [0, ...Array.from({ length: 67 }, (_, index) => index)]);
    const books = await text(w).keptBooks("KJV");
    assert.deepEqual([books.size, books.get("JHN")], [66, "KJV-JHN-1"]);
    assert.deepEqual(await text(w).readBookChapter("KJV", "PSA", 1), chapterOf("KJV", "PSA", 1), "a chapter as its file has it");
    assert.equal((await text(w).keptBooks("BSB")).size, 0, "the one asked for alone");
    // A file of its own, in the caches folder, and nothing beside it.
    assert.deepEqual(fs.readdirSync(bibleDir(w)), ["KJV.db"]);
    assert.ok(w.sqlite.files().some((name) => name.startsWith("gracehush-")));
    assert.deepEqual(await query(w, "SELECT name FROM sqlite_master WHERE name LIKE 'bible_text' OR name LIKE 'bible_search%'"), [], "never in the person's database");
  });

  await test("a link refused halfway: what is stored stays, the books still missing are asked for with new links, four times in all, then it stops, and the next opening asks for the rest alone", async (w) => {
    offered(w);
    const broken = new Set(["GEN", "REV"]);
    w.server.state.bookFile = (translation, bookId) => (broken.has(bookId) ? null : kept(translation, bookId));
    await service(w).getWholeBible("BSB");
    assert.deepEqual(stateOf(w), { phase: "failed" });
    assert.equal((await text(w).keptBooks("BSB")).size, 64);
    assert.equal(wholeCalls(w).length, 4, "new links each time, and no more");
    assert.deepEqual(w.server.state.bookRequests.slice(66).sort(), [...Array(3).fill("BSB-GEN"), ...Array(3).fill("BSB-REV")]);
    // One of them can be had again, and the other the time after.
    w.server.state.bookFile = (translation, bookId) => {
      if (bookId === "REV" && w.server.state.bookRequests.filter((name) => name === "BSB-REV").length < 2) return null;
      return kept(translation, bookId);
    };
    w.server.state.bookRequests.length = 0;
    await service(w).openWholeBible("BSB", true);
    assert.deepEqual(w.server.state.bookRequests.sort(), ["BSB-GEN", "BSB-REV", "BSB-REV"]);
    assert.deepEqual(stateOf(w), { phase: "kept" });
  });

  await test("a server that falls silent is not waited for: after 15 seconds without a word a book that hangs is asked for again, one that was never heard ends it, and an app that slept in the background goes on", async (w) => {
    offered(w);
    const hangs = new Promise(() => undefined);
    // Nothing at all comes: once, and it says so.
    w.server.state.bookFile = () => hangs;
    let run = service(w).getWholeBible("BSB");
    await W.settle(20);
    assert.deepEqual(stateOf(w), { phase: "getting", stored: 0 });
    await W.advance(14_000);
    assert.equal(stateOf(w).phase, "getting");
    await W.advance(1_000);
    await W.settle(20);
    assert.deepEqual([stateOf(w), wholeCalls(w).length], [{ phase: "failed" }, 1]);
    await run;
    // One book hangs, the others come: it is asked for once more by itself.
    let asked = 0;
    w.server.state.bookFile = (translation, bookId) => (bookId === "DEU" && (asked += 1) === 1 ? hangs : kept(translation, bookId));
    run = service(w).getWholeBible("BSB");
    await until(() => stateOf(w).stored === 65, "all but one");
    await W.advance(14_000);
    assert.deepEqual([stateOf(w), asked], [{ phase: "getting", stored: 65 }, 1]);
    // The phone sleeps for an hour in between: a timer that fell due fires once as it wakes, and nothing is given up for that.
    await text(w).clearBibleText();
    service(w).stopWholeBible();
    await run;
    asked = 0;
    run = service(w).getWholeBible("BSB");
    await until(() => stateOf(w)?.stored === 65, "all but one, again");
    await W.advance(3_000);
    W.clock.now += 3_600_000;
    for (const timer of W.clock.timers.values()) timer.at = Math.max(timer.at, W.clock.now);
    await W.advance(1_000);
    assert.deepEqual([stateOf(w), asked], [{ phase: "getting", stored: 65 }, 1], "it is still waited for");
    await W.advance(15_000);
    await run;
    assert.deepEqual([stateOf(w), asked, wholeCalls(w).length], [{ phase: "kept" }, 2, 4]);
    assert.equal([...W.clock.timers.values()].filter((timer) => timer.repeat).length, 0, "no watch is left running");
  });

  await test("a file that is not the book asked for is never stored: another translation's, another book's, a chapter short, a page that is no JSON", async (w) => {
    offered(w);
    const wrong = {
      GEN: kept("KJV", "GEN"),
      EXO: kept("BSB", "LEV"),
      LEV: JSON.stringify({ ...JSON.parse(kept("BSB", "LEV")), chapters: JSON.parse(kept("BSB", "LEV")).chapters.slice(1) }),
      NUM: "<html>Sign in to the network</html>",
    };
    w.server.state.bookFile = (translation, bookId) => wrong[bookId] ?? kept(translation, bookId);
    await service(w).getWholeBible("BSB");
    assert.deepEqual(stateOf(w), { phase: "failed" });
    const books = [...(await text(w).keptBooks("BSB")).keys()];
    assert.deepEqual([books.length, books.filter((id) => id in wrong)], [62, []]);
  });

  await test("words that were repaired: once in a run of the app the versions are asked for again, and the changed book alone is replaced, quietly; until then, and if it fails halfway, the old words serve whole", async (w) => {
    await keepAll(w);
    const repaired = bookFile("BSB", "JHN", { "JHN 3:16": "A mended lantern." });
    w.server.state.bookVersion = (translation, bookId) => `${translation}-${bookId}-${bookId === "JHN" ? 2 : 1}`;
    w.server.state.bookFile = () => repaired.slice(0, -40);
    const lantern = async () => (await text(w).readBookChapter("BSB", "JHN", 3)).at(-1).text;
    const seen = new Set();
    w.use("@/store/wholeBibleStore").useWholeBibleStore.subscribe((state) => void seen.add(state.byTranslation.BSB.phase));
    await service(w).openWholeBible("BSB", true);
    assert.equal(await lantern(), ALL["JHN 3:16"], "half a file leaves the old book whole");
    assert.equal((await text(w).keptBooks("BSB")).get("JHN"), "BSB-JHN-1");
    w.server.state.bookFile = () => repaired;
    w.server.state.bookRequests.length = 0;
    await service(w).openWholeBible("BSB", false);
    assert.deepEqual([w.server.state.bookRequests, await lantern()], [["BSB-JHN"], "A mended lantern."]);
    assert.equal((await text(w).keptBooks("BSB")).get("JHN"), "BSB-JHN-2");
    assert.deepEqual(await found(w, "mended"), ["JHN 3:16"], "its new words are found");
    assert.deepEqual(await found(w, "whole valley"), [], "and its old ones no more");
    assert.deepEqual([...seen], ["kept"], "nothing is said of it");
    const asked = wholeCalls(w).length;
    await service(w).openWholeBible("BSB", true);
    assert.equal(wholeCalls(w).length, asked, "once in a run of the app");
  });

  await test("a write that fails in the middle of a book (a phone with no room) leaves the old book whole, and the next try stores it", async (w) => {
    await keepAll(w);
    const db = await w.sqlite.module.openDatabaseAsync("BSB.db", {}, "file:///caches/bible/");
    const Db = Object.getPrototypeOf(db);
    const run = Db.runAsync;
    Db.runAsync = async function (sql, ...params) {
      if (sql.includes("INSERT INTO bible_search")) throw new Error("database or disk is full");
      return run.call(this, sql, ...params);
    };
    await assert.rejects(text(w).keepBook("BSB", "JHN", "2", bookFile("BSB", "JHN", { "JHN 3:16": "New." })));
    Db.runAsync = run;
    assert.equal((await text(w).readBookChapter("BSB", "JHN", 3)).at(-1).text, ALL["JHN 3:16"]);
    assert.deepEqual(await found(w, "lantern"), ["JHN 3:16"]);
    await text(w).keepBook("BSB", "JHN", "2", bookFile("BSB", "JHN", { "JHN 3:16": "New lantern." }));
    assert.equal((await text(w).readBookChapter("BSB", "JHN", 3)).at(-1).text, "New lantern.");
  });

  await test("the gateway: 65 books, a book twice, a book with no version, a link that is not https, an unknown translation: none is taken for the whole Bible", async (w) => {
    offered(w);
    const good = () => ({
      translation: "BSB",
      translations: ["BSB"],
      books: BIBLE_BOOKS.map(({ id }) => ({ bookId: id, version: "1", url: `https://project.supabase.co/storage/v1/object/sign/bible-text/BSB-${id}.json` })),
    });
    const bad = [
      (a) => void a.books.pop(),
      (a) => void (a.books[1] = a.books[0]),
      (a) => void (a.books[5].version = ""),
      (a) => void (a.books[5].url = a.books[5].url.replace("https", "http")),
      (a) => void (a.translation = "NIV"),
      (a) => void (a.translations = []),
    ];
    for (const spoil of bad) {
      const answer = good();
      spoil(answer);
      w.server.state.functions["read-bible"].push(() => W.json(200, answer));
      const result = await w.use("@/api/journalApi").readWholeBible({ whole: true, translation: "BSB" });
      assert.deepEqual([result.ok, result.code], [false, "UNKNOWN"], String(spoil));
    }
    w.server.state.functions["read-bible"].push(() => W.json(200, good()));
    assert.equal((await w.use("@/api/journalApi").readWholeBible({ whole: true, translation: "BSB" })).ok, true);
    w.server.state.functions["read-bible"].push(() => W.fnError(503, "BIBLE_UNAVAILABLE"));
    await service(w).getWholeBible("BSB");
    assert.deepEqual([stateOf(w), w.server.state.bookRequests], [{ phase: "failed" }, []]);
  });

  await test("another translation takes over: what the first had stored stays, its books on the way are dropped, and both are there in the end", async (w) => {
    offered(w);
    let first;
    w.server.state.bookFile = (translation, bookId) => {
      if (translation === "BSB" && w.server.state.bookRequests.length === 50) first = service(w).getWholeBible("KJV");
      return kept(translation, bookId);
    };
    await service(w).getWholeBible("BSB");
    await first;
    const stored = (await text(w).keptBooks("BSB")).size;
    assert.ok(stored > 0 && stored < 66, `${stored} books of the first are kept`);
    assert.deepEqual([stateOf(w, "KJV"), stateOf(w, "BSB")], [{ phase: "kept" }, { phase: "none" }]);
    await service(w).openWholeBible("BSB", false);
    assert.deepEqual([stateOf(w, "KJV"), stateOf(w, "BSB")], [{ phase: "kept" }, { phase: "kept" }]);
  });

  await test("the server's switch off: the BSB is what is served, kept and searched, whatever was asked", async (w) => {
    w.server.state.bibleTranslations = ["BSB"];
    chooseTranslation(w, "KJV");
    offered(w);
    await service(w).getWholeBible("KJV");
    assert.deepEqual([(await text(w).keptBooks("BSB")).size, (await text(w).keptBooks("KJV")).size], [66, 0]);
    assert.equal(repo(w).bibleTranslationToRead(), "BSB");
    assert.deepEqual(stateOf(w), { phase: "kept" });
  });

  await test("the books alone begin nothing, and go on with what was begun; offline nothing is asked; the connection back, it goes on", async (w) => {
    offered(w);
    await service(w).openWholeBible("BSB", false);
    assert.deepEqual([stateOf(w), calls(w)], [{ phase: "none" }, []]);
    assert.equal(fs.existsSync(bibleDir(w)), false, "a question never makes the file");
    await text(w).keepBook("BSB", "JHN", "BSB-JHN-1", kept("BSB", "JHN"));
    setOnline(w, false);
    await service(w).openWholeBible("BSB", true);
    assert.deepEqual([stateOf(w), calls(w)], [{ phase: "none" }, []]);
    setOnline(w, true);
    await service(w).openWholeBible("BSB", false);
    assert.deepEqual([stateOf(w), w.server.state.bookRequests.length], [{ phase: "kept" }, 65]);
  });

  await test("sign-out in the middle of a run: it stops, the folder goes, and a book that arrives afterwards is dropped", async (w) => {
    offered(w);
    let open;
    const gate = new Promise((resolve) => (open = resolve));
    w.server.state.bookFile = async (translation, bookId) => {
      if (w.server.state.bookRequests.length > 30) await gate;
      return kept(translation, bookId);
    };
    const run = service(w).getWholeBible("BSB");
    await until(() => w.server.state.booksAtOnce.now === 33 && w.server.state.bookRequests.length > 60, "books on their way");
    // One is being written, and another waits behind it.
    const late = Promise.all(["REV", "MAL"].map((bookId) => text(w).keepBook("BSB", bookId, "1", kept("BSB", bookId))));
    service(w).stopWholeBible();
    await text(w).clearBibleText();
    open();
    await Promise.all([run, late]);
    await W.settle(20);
    assert.equal(fs.existsSync(bibleDir(w)), false, "no folder, no file name that says which translation");
    assert.deepEqual([(await text(w).keptBooks("BSB")).size, stateOf(w)], [0, null]);
    // The next account begins again.
    w.server.state.bookFile = kept;
    await service(w).openWholeBible("BSB", true);
    assert.deepEqual(stateOf(w), { phase: "kept" });
  });
}

// ================================================================== reading
async function readingChecks() {
  await test("a chapter is looked for in the whole Bible first, then among the chapters read, then asked of the server; one read from the whole Bible is written among the chapters read, in its newest words", async (w) => {
    offered(w);
    await w.use("@/db/bibleChapters").keepChapter("BSB", "JHN", 3, [verse("JHN", 1, "Older words.")]);
    assert.equal((await repo(w).readChapter("JHN", 3)).data.blocks[0].text, "Older words.");
    await text(w).keepBook("BSB", "JHN", "1", kept("BSB", "JHN"));
    const { data } = await repo(w).readChapter("JHN", 3);
    assert.deepEqual([data.blocks, data.translation, data.bookName, data.chapters, data.highlight], [chapterOf("BSB", "JHN", 3), "BSB", "John", 21, null]);
    await W.settle();
    const [row] = await query(w, "SELECT blocks_json FROM bible_chapters WHERE translation = 'BSB' AND book_id = 'JHN' AND chapter = 3");
    assert.deepEqual(JSON.parse(row.blocks_json), chapterOf("BSB", "JHN", 3));
    assert.deepEqual(calls(w), [], "the server was never asked");
    await repo(w).readChapter("GEN", 1);
    assert.deepEqual(calls(w), [{ bookId: "GEN", chapter: 1, translation: "BSB" }], "a book not kept is the server's");
    // iOS empties the caches folder: what was read last is still there, with no connection.
    await text(w).clearBibleText();
    setOnline(w, false);
    assert.deepEqual((await repo(w).readChapter("JHN", 3)).data.blocks, chapterOf("BSB", "JHN", 3));
  });

  await test("a Bible's file that is no database, is empty or has lost a table is \"not kept\": it is deleted, the chapter still opens from the server, and nobody is told", async (w) => {
    offered(w);
    const file = path.join(bibleDir(w), "BSB.db");
    const spoiled = [
      () => fs.writeFileSync(file, "this is not a database, and it is long enough to be read as one ".repeat(40)),
      () => fs.writeFileSync(file, ""),
      () => {
        const db = new (require("node:sqlite").DatabaseSync)(file);
        db.exec("CREATE TABLE bible_books (book_id TEXT PRIMARY KEY NOT NULL, version TEXT NOT NULL) WITHOUT ROWID");
        db.close();
      },
    ];
    for (const [number, spoil] of spoiled.entries()) {
      for (const question of [() => repo(w).readChapter("JHN", number + 1), () => text(w).searchVerses("BSB", "lantern")]) {
        fs.mkdirSync(bibleDir(w), { recursive: true });
        spoil();
        const answer = await question();
        assert.ok(answer === null || answer.ok, "the chapter opens, and the search says it is not kept");
        assert.equal(fs.existsSync(file), false, "deleted");
        assert.equal((await text(w).keptBooks("BSB")).size, 0);
      }
    }
    assert.equal(calls(w).length, 3, "the server's chapters, as before");
    await text(w).keepBook("BSB", "JHN", "1", kept("BSB", "JHN"));
    assert.deepEqual(await found(w, "lantern"), ["JHN 3:16"], "and it can be kept again");
  });

  await test("a reference opens on the phone, offline: one verse, more than six, a whole chapter; a chapter the book does not have is said at once", async (w) => {
    await keepAll(w);
    setOnline(w, false);
    const opened = async (reference) => {
      const { ok, data } = await repo(w).readReference(reference);
      return [ok, data.bookId, data.chapter, data.highlight, data.blocks.length > 3];
    };
    assert.deepEqual(await opened("John 3:16"), [true, "JHN", 3, { start: 16, end: 16 }, true]);
    assert.deepEqual(await opened("Psalm 119:1-40"), [true, "PSA", 119, { start: 1, end: 40 }, true]);
    assert.deepEqual(await opened("Jude 1"), [true, "JUD", 1, null, true]);
    assert.equal((await repo(w).readReference("John 30:1")).code, "NOT_FOUND");
    assert.deepEqual(calls(w), []);
  });

  await test("the reference parser: every reference the server writes reads the same on the phone (the one list of cases both are held to), and so do the ways people type one", async (w) => {
    const { typedPlace } = w.use("@/utils/bible");
    assert.ok(REFERENCES.length > 300, "the shared cases were read");
    for (const { text: reference, ...place } of REFERENCES) assert.deepEqual(typedPlace(reference), place, reference);
    const typed = {
      "jn 3 16": ["JHN", 3, 16, 16], "JN 3.16": ["JHN", 3, 16, 16], "john 3 v 16": ["JHN", 3, 16, 16], "john 3v16": ["JHN", 3, 16, 16],
      "john chapter 3 verse 16": ["JHN", 3, 16, 16], "john 3:16-18": ["JHN", 3, 16, 18], "ps 23": ["PSA", 23, null, null], "ps23": ["PSA", 23, null, null],
      "psalm 23 verse 4": ["PSA", 23, 4, 4], "1cor13": ["1CO", 13, null, null], "first corinthians 13 4": ["1CO", 13, 4, 4], "song 2": ["SNG", 2, null, null],
      "jude 5": ["JUD", 1, 5, 5], "jude 1": ["JUD", 1, null, null], "3 john 4": ["3JN", 1, 4, 4], "john ch 3": ["JHN", 3, null, null],
      // "ch" after a number is Chronicles.
      "1 ch 3": ["1CH", 3, null, null], "2 ch 7 14": ["2CH", 7, 14, 14],
    };
    for (const [text_, [bookId, chapter, first, last]] of Object.entries(typed)) assert.deepEqual(typedPlace(text_), { bookId, chapter, first, last }, text_);
    for (const text_ of ["john 30", "ps 151", "john 0"]) assert.equal(typedPlace(text_).noChapter, true, text_);
    for (const text_ of ["", "peace", "love 5", "100", "3 16", "john", "john 3:18-16", "john 3:0", "john 3-4", "the 12"]) assert.equal(typedPlace(text_), null, text_);
  });
}

// ================================================================== what a search finds
async function findingChecks() {
  await test("capitals, accents, apostrophes and hyphens make no difference, nor the letters the older translations print", async (w) => {
    await keepAll(w, "BSB", "KJV", "ASV");
    for (const typed of ["dont", "don't", "DON’T", "Dón't", "don’t be troubled"]) assert.deepEqual(await found(w, typed), ["ROM 1:9"], typed);
    assert.equal((await text(w).searchVerses("BSB", "don’t be troubled")).how, "all", "one word, apostrophe and all");
    for (const typed of ["bethlehem", "beth-lehem", "Bethlehem"]) assert.deepEqual(await found(w, typed, "ASV"), ["MIC 5:9"], typed);
    assert.deepEqual(await found(w, "bethlehem", "BSB"), ["MIC 5:9"]);
    for (const typed of ["caesar", "cæsar"]) for (const code of ["BSB", "KJV", "ASV"]) assert.deepEqual(await found(w, typed, code), ["MRK 12:9"], `${typed} ${code}`);
    for (const typed of ["burnt offering", "burnt-offering", "burntoffering", "offering"]) assert.deepEqual(await found(w, typed), ["EXO 1:9"], typed);
    // One translation at a time.
    assert.deepEqual([await found(w, "anxiety", "BSB"), await found(w, "anxiety", "KJV")], [["PHP 4:9"], []]);
  });

  await test("a word is found by its beginning; one of one or two letters whole, unless it is the last; one letter alone searches nothing", async (w) => {
    await keepAll(w);
    assert.deepEqual(await found(w, "lant"), ["JHN 3:16"]);
    assert.deepEqual((await found(w, "peac")).sort(), ["GEN 1:10", "GEN 1:11", "GEN 1:9"].sort());
    assert.deepEqual(await found(w, "is written"), ["ROM 1:10"], "\"is\" before another word is whole, so the island is not found");
    assert.deepEqual((await found(w, "isl written")), ["ROM 1:11"]);
    assert.ok((await found(w, "is")).includes("ROM 1:9"), "the last word is still being typed");
    assert.deepEqual(await found(w, "lantern f"), ["JHN 3:16"], "the letter a next word begins with waits");
    for (const typed of ["", "  ", "l", "’", "?!"]) assert.deepEqual(await found(w, typed), [], JSON.stringify(typed));
  });

  await test("the exact phrase comes first, then every word whole, then the rest; within each a verse of the calendar, then SQLite's own ranking", async (w) => {
    await keepAll(w);
    assert.deepEqual((await found(w, "still water")).slice(0, 3), ["GEN 1:9", "GEN 1:10", "GEN 1:11"].filter((place) => place !== "GEN 1:11").concat("GEN 1:11"));
    const rest = await found(w, "rest");
    assert.deepEqual(rest.slice(0, 2), ["MAT 11:28", "JOB 1:9"], "the calendar's before the one that repeats the word");
    assert.ok(rest.indexOf("JOB 1:10") > 1 && rest.indexOf("PSA 1:9") > 1, "words that only begin so come after");
    const { KNOWN_PLACES, versePlace } = w.use("@/utils/bibleSearch");
    const places = JSON.parse(KNOWN_PLACES);
    assert.ok(places.length >= 370 && places.includes(versePlace("MAT", 11, 28)) && !places.includes(versePlace("JOB", 1, 9)));
  });

  await test("at most 100 verses are listed, and whether there were more is known", async (w) => {
    await keepAll(w);
    const many = await text(w).searchVerses("BSB", "line");
    assert.deepEqual([many.verses.length, many.more, many.how], [100, true, "all"]);
    const few = await text(w).searchVerses("BSB", "lantern");
    assert.deepEqual([few.verses.length, few.more], [1, false]);
  });

  await test("when no verse has every word, the ones with the most of them, the commonest words aside", async (w) => {
    await keepAll(w);
    const some = await text(w).searchVerses("BSB", "the whole valley with a lantern and an elephant");
    assert.deepEqual([some.how, some.verses.map(placeOf)], ["some", ["JHN 3:16"]]);
    assert.deepEqual(some.words.map((word) => word.text), ["whole", "valley", "lantern", "elephant"]);
    assert.deepEqual(await found(w, "the and with elephant"), [], "the commonest words alone find nothing");
    const several = (await text(w).searchVerses("BSB", "peace water elephant")).verses.map(placeOf);
    assert.deepEqual(several.slice().sort(), ["GEN 1:10", "GEN 1:11", "GEN 1:9"].sort());
  });

  await test("nothing typed is read as the index's own language", async (w) => {
    await keepAll(w);
    for (const typed of ['"lantern', "lantern*", "lantern AND", "NOT lantern", "lantern OR peace", "NEAR(lantern valley)", "words:lantern", "lantern^", "(lantern", "'; DROP TABLE bible_text; --"]) {
      assert.ok(Array.isArray(await found(w, typed)), typed);
    }
    assert.deepEqual(await found(w, "lantern"), ["JHN 3:16"], "and nothing is broken");
    assert.deepEqual(await found(w, "lantern*"), ["JHN 3:16"]);
  });

  await test("the words found are marked, and the pieces put together are the verse, letter for letter", async (w) => {
    const { markedPieces, verseQuery } = w.use("@/utils/bibleSearch");
    const marked = (verse_, typed) => {
      const pieces = markedPieces(verse_, verseQuery(typed).all.words);
      assert.equal(pieces.map((piece) => piece.text).join(""), verse_, typed);
      return pieces.filter((piece) => piece.found).map((piece) => piece.text);
    };
    assert.deepEqual(marked("Don’t be troubled by the island.", "dont is"), ["Don’t", "island"]);
    assert.deepEqual(marked("It is written on the island.", "is writ"), ["is", "written"], "a short word before the last is marked whole");
    assert.deepEqual(marked("A burnt-offering on the hill.", "offering"), ["burnt-offering"]);
    assert.deepEqual(marked("O Beth-lehem, small town.", "bethlehem"), ["Beth-lehem"]);
    assert.deepEqual(marked("Give it to Cæsar.", "caesar"), ["Cæsar"]);
    assert.deepEqual(marked("Peace, and peaceful peace.", "peace"), ["Peace", "peaceful", "peace"]);
    assert.deepEqual(marked("Nothing here.", "peace"), []);
  });

  await test("the plans a search names: every word, by its beginning, in the name first and then in a short plan's sentence; three at most, none for a letter; a short plan only while they are offered", async (w) => {
    const { findPlans } = w.use("@/utils/bibleSearch");
    const { planAbout, planName } = w.use("@/utils/planName");
    const { SHORT_PLANS, READING_PLANS } = w.use("@/constants/readingPlans");
    const [short] = SHORT_PLANS;
    assert.equal(w.use("@/constants/app").SHORT_PLANS_OFFERED, false, "not in this version (2026-12-28, the lead)");
    for (const plan of SHORT_PLANS) {
      for (const typed of [planName(plan), planAbout(plan)]) assert.ok(findPlans(typed).every((found) => found.kind === "calendar"), plan.id);
    }
    w.use("@/constants/app").SHORT_PLANS_OFFERED = true;
    assert.equal(findPlans(planName(short))[0].id, short.id);
    assert.ok(findPlans("chronological").every((plan) => plan.arrangement === "chronological") && findPlans("chronological").length === 3);
    assert.ok(READING_PLANS.length === 15);
    for (const typed of ["", "a", "zebra", "qqq"]) assert.deepEqual(findPlans(typed), [], typed);
  });
}

// ================================================================== the screens
const params = (w) => w.rig.navigated.at(-1);
// The search, once the phone has seen that the Bible is kept (`ready` false: before it is).
async function openSearch(w, ready = true) {
  const { BibleSearchScreen } = w.use("@/screens/bible/BibleSearchScreen");
  const screen = openScreen(w, BibleSearchScreen, { route: { params: undefined } });
  if (ready) await screen.shown(() => stateOf(w, repo(w).bibleTranslationToRead())?.phase === "kept", "the Bible is kept");
  else await screen.still();
  return screen;
}
const fieldOf = (nodes) => nodes.find((node) => node.type === "TextInput");
// Types, lets the typing rest and the answer come.
async function type(w, screen, typed) {
  fieldOf(screen.draw()).props.onChangeText(typed);
  await screen.still();
  await W.advance(150);
  return screen.still();
}
const headingsOf = (nodes) => nodes.filter((node) => node.props?.accessibilityRole === "header").map((node) => node.props.accessibilityLabel ?? null).filter(Boolean);
const rowsOf = (nodes) => labelsOf(nodes, "Pressable").filter((label) => !["Back", "Clear search"].includes(label));

async function screenChecks() {
  await test("the search button at the top of the Bible tab opens the search; nothing typed shows how to begin, with the field ready to type in", async (w) => {
    await keepAll(w);
    const { BibleScreen } = w.use("@/screens/bible/BibleScreen");
    const tab = openScreen(w, BibleScreen);
    await tab.still();
    await tab.press("Search the Bible");
    assert.deepEqual(params(w), ["BibleSearch"]);
    tab.close();
    const screen = await openSearch(w);
    const nodes = screen.draw();
    assert.equal(fieldOf(nodes).props.autoFocus, true);
    assert.deepEqual([fieldOf(nodes).props.autoCorrect, fieldOf(nodes).props.placeholder], [false, "A word, a verse or a book"]);
    assert.ok(textOf(nodes).includes("Try “peace”, “John 3:16” or “Psalms”."));
    assert.deepEqual(rowsOf(nodes), []);
    screen.close();
  });

  await test("a reference: \"Go to\" opens the passage or the whole chapter; a chapter the book does not have is said above the book", async (w) => {
    await keepAll(w);
    const screen = await openSearch(w);
    let nodes = await type(w, screen, "jn 3 16");
    assert.deepEqual(rowsOf(nodes), ["Go to John 3:16"]);
    await screen.press("Go to John 3:16");
    assert.deepEqual(params(w), ["BibleChapter", { reference: "John 3:16" }]);
    nodes = await type(w, screen, "psalm 23");
    await screen.press("Go to Psalm 23");
    assert.deepEqual(params(w), ["BibleChapter", { bookId: "PSA", chapter: 23 }]);
    nodes = await type(w, screen, "jn 3 16-18");
    await screen.press("Go to John 3:16-18");
    assert.deepEqual(params(w), ["BibleChapter", { reference: "John 3:16-18" }]);
    nodes = await type(w, screen, "john 30");
    assert.ok(textOf(nodes).includes("John has 21 chapters."));
    assert.deepEqual(rowsOf(nodes), ["John"]);
    nodes = await type(w, screen, "rest 30");
    assert.ok(rowsOf(nodes).length > 1, "verses with some of the words, for words");
    await text(w).keepBook("BSB", "RUT", "2", bookFile("BSB", "RUT", { "RUT 1:9": "She told John." }));
    nodes = await type(w, screen, "john 31");
    assert.deepEqual(rowsOf(nodes), ["John"], "and none for a reference");
    nodes = await type(w, screen, "jude 0");
    assert.ok(textOf(nodes).includes("Jude has 1 chapter."));
    screen.close();
  });

  await test("books: at most four, by name or short form; one opens its chapter numbers, whose chevron goes back to the search, and a book of one chapter opens at once", async (w) => {
    await keepAll(w);
    const screen = await openSearch(w);
    let nodes = await type(w, screen, "jn");
    assert.deepEqual([headingsOf(nodes)[0], rowsOf(nodes)[0]], ["Books", "John"]);
    nodes = await type(w, screen, "j");
    assert.equal(rowsOf(nodes).length, 4, "four at most");
    nodes = await type(w, screen, "john");
    assert.deepEqual(rowsOf(nodes).slice(0, 4), ["John", "1 John", "2 John", "3 John"]);
    await screen.press("John");
    assert.deepEqual(params(w), ["BibleChapter", { bookId: "JHN" }]);
    screen.close();
    const { BibleChapterScreen } = w.use("@/screens/bible/BibleChapterScreen");
    const route = { params: { bookId: "JHN" } };
    w.rig.navigation.setParams = (next) => void Object.assign(route.params, next);
    const chapter = openScreen(w, BibleChapterScreen, { route });
    nodes = await chapter.still();
    assert.equal(labelsOf(nodes, "Pressable").filter((label) => /^Chapter \d+$/.test(label)).length, 21);
    assert.deepEqual(calls(w).filter((body) => body.whole !== true), [], "no chapter is opened behind the numbers");
    await chapter.press("Back");
    assert.deepEqual(params(w), ["back"]);
    await chapter.press("Chapter 3");
    chapter.set({ route: { params: { ...route.params } } });
    nodes = await chapter.still();
    assert.ok(textOf(nodes).includes(ALL["JHN 3:16"]));
    chapter.close();
    const alone = openScreen(w, BibleChapterScreen, { route: { params: { bookId: "OBA" } } });
    nodes = await alone.still();
    assert.ok(textOf(nodes).includes(placeholder("BSB", "OBA", 1, 1)), "Obadiah opens at once");
    alone.close();
  });

  await test("plans: at most three, by name; one opens its own page", async (w) => {
    await keepAll(w);
    const screen = await openSearch(w);
    const nodes = await type(w, screen, "chronological");
    assert.ok(headingsOf(nodes).includes("Plans"));
    assert.equal(rowsOf(nodes).length, 3);
    await screen.press(rowsOf(nodes)[0]);
    assert.deepEqual([params(w)[0], Object.keys(params(w)[1])], ["ReadingPlanStart", ["planId"]]);
    screen.close();
  });

  await test("verses: under a heading that names the translation, each one button said as its reference and its words, with the words found in semibold; one opens its chapter with the verse marked", async (w) => {
    await keepAll(w);
    const screen = await openSearch(w);
    const nodes = await type(w, screen, "restores");
    assert.deepEqual(headingsOf(nodes), ["Verses, Berean Standard Bible"]);
    assert.ok(textOf(nodes).includes("Verses") && textOf(nodes).includes("Berean Standard Bible"), "seen as well as said");
    assert.deepEqual(rowsOf(nodes), ["Psalm 1:9. He restores the weary, and leads them home."], "its lines of poetry run on");
    const bold = nodes.filter((node) => node.type === "Text" && node.props.className === "font-dm-semibold").map((node) => node.props.children);
    assert.deepEqual(bold, ["restores"]);
    assert.ok(nodes.filter((node) => node.type === "Pressable").every((node) => node.props.accessibilityRole === "button"));
    await screen.press("Psalm 1:9. He restores the weary, and leads them home.");
    assert.deepEqual(params(w), ["BibleChapter", { reference: "Psalm 1:9" }]);
    screen.close();
  });

  await test("while typing: the verses wait for the typing to rest, only the newest search's answer is shown, the list before it stays until then, and an emptied field forgets it", async (w) => {
    await keepAll(w);
    const real = text(w).searchVerses;
    const asked = [];
    let slow = null;
    text(w).searchVerses = async (translation, typed) => {
      asked.push(typed);
      const answer = await real(translation, typed);
      if (typed === "lant") await slow;
      return answer;
    };
    const screen = await openSearch(w);
    await type(w, screen, "restores");
    let open;
    slow = new Promise((resolve) => (open = resolve));
    let nodes = await type(w, screen, "lant");
    assert.deepEqual(rowsOf(nodes), ["Psalm 1:9. He restores the weary, and leads them home."], "the old list stays until the new one comes");
    fieldOf(screen.draw()).props.onChangeText("anxiet");
    await screen.still();
    fieldOf(screen.draw()).props.onChangeText("anxiety");
    nodes = await screen.still();
    await W.advance(149);
    assert.deepEqual(asked, ["restores", "lant"], "nothing is asked while the typing goes on");
    await W.advance(1);
    nodes = await screen.still();
    assert.deepEqual(rowsOf(nodes), ["Philippians 4:9. Anxiety left the room."]);
    open();
    nodes = await screen.still();
    assert.deepEqual(rowsOf(nodes), ["Philippians 4:9. Anxiety left the room."], "an older answer that comes late is dropped");
    assert.deepEqual(asked, ["restores", "lant", "anxiety"]);
    await screen.press("Clear search");
    nodes = screen.draw();
    assert.equal(fieldOf(nodes).props.value, "");
    fieldOf(nodes).props.onChangeText("l");
    nodes = await screen.still();
    assert.ok(!rowsOf(nodes).some((row) => row.startsWith("Philippians")), "a new search does not begin with the old list");
    text(w).searchVerses = real;
    screen.close();
  });

  await test("while the Bible comes the search answers from the books that are there, under its progress, and finds more as they arrive; that nothing matches, or only some of the words, is said of the whole Bible alone", async (w) => {
    offered(w);
    const gates = [];
    const opened = [33, 48].map((at) => ({ at, wait: new Promise((resolve) => gates.push(resolve)) }));
    w.server.state.bookFile = async (translation, bookId) => {
      const asked = w.server.state.bookRequests.length;
      for (const { at, wait } of opened) if (asked > at) await wait;
      return kept(translation, bookId);
    };
    const screen = await openSearch(w, false);
    await screen.shown((all) => textOf(all).includes("Getting the Bible ready… 50%"), "half of it");
    let nodes = await type(w, screen, "lantern");
    assert.deepEqual(rowsOf(nodes), ["John 3:16. A lantern for the whole valley."], "a book that is there");
    const lines = textOf(nodes);
    const at = (line) => lines.indexOf(line);
    assert.ok(at("Verses") >= 0 && at("Verses") < at("Getting the Bible ready… 50%") && at("Getting the Bible ready… 50%") < at("John 3:16"), "its progress under the heading, over the verses");
    nodes = await type(w, screen, "jn 3 16");
    assert.equal(rowsOf(nodes)[0], "Go to John 3:16", "a reference is found at once");
    nodes = await type(w, screen, "lantern elephant");
    assert.deepEqual([rowsOf(nodes), headingsOf(nodes)], [[], ["Verses, Berean Standard Bible"]], "some of the words: not yet");
    // A word of a book that is still on its way (Job's).
    nodes = await type(w, screen, "restless");
    assert.deepEqual(rowsOf(nodes), []);
    assert.ok(!textOf(nodes).some((line) => line.startsWith("Nothing")), "it may be on its way");
    assert.deepEqual(w.rig.said, [], "nothing is said aloud of half a Bible");
    gates[0]();
    await screen.shown((all) => textOf(all).includes("Getting the Bible ready… 72%"), "more of it");
    await W.advance(150);
    nodes = await screen.still();
    assert.deepEqual(rowsOf(nodes), ["Job 1:10. The restless ones."], "found as its book came, with nothing typed again");
    // And one of a book among the last (Micah's).
    await type(w, screen, "bethlehem");
    gates[1]();
    await screen.shown(() => stateOf(w)?.phase === "kept", "all of it");
    await W.advance(150);
    nodes = await screen.still();
    assert.deepEqual(rowsOf(nodes), ["Micah 5:9. O Bethlehem, small town."]);
    assert.ok(!textOf(nodes).some((line) => line.startsWith("Getting")));
    assert.deepEqual(w.rig.said, ["1 verse"]);
    nodes = await type(w, screen, "lantern elephant");
    assert.ok(headingsOf(nodes).includes("Verses with some of these words, Berean Standard Bible"));
    screen.close();
  });

  await test("before the first book there is no number, so none stands still", async (w) => {
    offered(w);
    w.server.state.bookFile = () => new Promise(() => undefined);
    const screen = await openSearch(w, false);
    const nodes = await type(w, screen, "lantern");
    assert.deepEqual(textOf(nodes).filter((line) => line.startsWith("Getting") || line.includes("%")), ["Getting the Bible ready…"]);
    screen.close();
    service(w).stopWholeBible();
  });

  await test("offline with no Bible it says how to search, and searches the books that are there; when it could not be brought it says so, and Try again brings it", async (w) => {
    offered(w);
    setOnline(w, false);
    const screen = await openSearch(w, false);
    let nodes = await type(w, screen, "lantern");
    assert.ok(textOf(nodes).includes("Connect to the internet to search the whole Bible."));
    assert.deepEqual(rowsOf(await type(w, screen, "obadiah")), ["Obadiah"], "the books are found all the same");
    await text(w).keepBook("BSB", "JHN", "BSB-JHN-1", kept("BSB", "JHN"));
    nodes = await type(w, screen, "lantern");
    assert.ok(textOf(nodes).includes("Connect to the internet to search the whole Bible."));
    assert.deepEqual(rowsOf(nodes), ["John 3:16. A lantern for the whole valley."]);
    w.server.state.bookFile = () => null;
    setOnline(w, true);
    nodes = await screen.shown((all) => textOf(all).includes("We couldn’t get the whole Bible ready."), "it failed");
    assert.deepEqual(rowsOf(nodes), ["John 3:16. A lantern for the whole valley."], "what was found stays");
    const again = nodes.find((node) => node.type === "PrimaryButton");
    assert.equal(again.props.label, "Try again");
    w.server.state.bookFile = kept;
    again.props.onPress();
    await screen.shown(() => stateOf(w)?.phase === "kept", "brought");
    screen.close();
  });

  await test("nothing at all: the sentence names the translation; more than 100 verses: it says how to find fewer; some of the words: the heading says so", async (w) => {
    await keepAll(w, "BSB", "KJV");
    chooseTranslation(w, "KJV");
    // A short plan is what "christmas" finds.
    w.use("@/constants/app").SHORT_PLANS_OFFERED = true;
    const screen = await openSearch(w);
    let nodes = await type(w, screen, "anxiety");
    assert.ok(textOf(nodes).includes("Nothing matches “anxiety” in the King James Version."));
    nodes = await type(w, screen, "christmas");
    assert.deepEqual([headingsOf(nodes), textOf(nodes).includes("Nothing matches “christmas” in the King James Version.")], [["Plans"], true], "a plan that was found does not hide it");
    assert.ok(!textOf(await type(w, screen, "obadiah")).some((line) => line.startsWith("Nothing")), "a book is what was meant");
    nodes = await type(w, screen, "line");
    assert.ok(textOf(nodes).includes("These are the first 100 verses. Add a word to find fewer."));
    assert.ok(headingsOf(nodes).includes("Verses, King James Version"));
    nodes = await type(w, screen, "lantern elephant");
    assert.ok(headingsOf(nodes).includes("Verses with some of these words, King James Version"));
    screen.close();
  });

  await test("back from a chapter where another translation was chosen, the search is in it, and it is brought the first time", async (w) => {
    await keepAll(w);
    const screen = await openSearch(w);
    await type(w, screen, "caesar");
    chooseTranslation(w, "KJV");
    w.setFocused(false);
    await screen.still();
    w.setFocused(true);
    await screen.shown(() => stateOf(w, "KJV")?.phase === "kept", "the KJV");
    await W.advance(150);
    const nodes = await screen.still();
    assert.deepEqual(rowsOf(nodes), ["Mark 12:9. Give it to Cæsar."]);
    assert.deepEqual(stateOf(w, "BSB"), { phase: "kept" });
    screen.close();
  });

  await test("on a new phone the server's first answer says it offers the person's translation: the search goes on in that one", async (w) => {
    await keepAll(w, "KJV");
    offered(w, ["BSB"]);
    chooseTranslation(w, "KJV");
    const screen = await openSearch(w, false);
    await screen.shown(() => stateOf(w, "KJV")?.phase === "kept", "the KJV");
    const nodes = await type(w, screen, "caesar");
    assert.deepEqual(headingsOf(nodes), ["Verses, King James Version"]);
    screen.close();
  });

  await test("a Bible whose file was lost while the search was open is brought again, and the search goes on", async (w) => {
    await keepAll(w);
    const screen = await openSearch(w);
    await text(w).clearBibleText();
    await type(w, screen, "lantern");
    await screen.shown(() => w.server.state.bookRequests.length === 66 && stateOf(w)?.phase === "kept", "brought again");
    await type(w, screen, "lanter");
    await screen.shown((all) => rowsOf(all).length === 1, "found");
    screen.close();
  });

  await test("said aloud: once the list has settled, how many verses, or that nothing matches", async (w) => {
    await keepAll(w);
    const screen = await openSearch(w);
    await type(w, screen, "peac");
    assert.deepEqual(w.rig.said, ["3 verses"]);
    await type(w, screen, "lantern");
    await type(w, screen, "zebra");
    assert.deepEqual(w.rig.said, ["3 verses", "1 verse", "Nothing matches “zebra” in the Berean Standard Bible."]);
    screen.close();
  });

  await test("the Bible tab brings the whole Bible as it opens, before anyone searches, in the translation being read; offline it waits for the connection, and it goes on when the app comes back to the front; the chapter says nothing of it", async (w) => {
    setOnline(w, false);
    const { BibleScreen } = w.use("@/screens/bible/BibleScreen");
    const tab = openScreen(w, BibleScreen);
    await tab.still();
    // Once the store has read what it saved, so that nothing but the connection changes below.
    offered(w);
    await tab.still();
    assert.deepEqual([wholeCalls(w), stateOf(w)], [[], null], "nothing offline");
    setOnline(w, true);
    await tab.shown(() => stateOf(w)?.phase === "kept", "the Bible, with no search opened");
    assert.deepEqual(wholeCalls(w), [{ whole: true, translation: "BSB" }]);
    assert.ok(!textOf(tab.draw()).some((line) => /Getting the Bible|whole Bible is/.test(line)));
    // Another translation chosen in a chapter opened over the tab: it comes as the tab is in front again, and not before.
    chooseTranslation(w, "KJV");
    w.setFocused(false);
    await tab.still();
    assert.equal(stateOf(w, "KJV"), null);
    w.setFocused(true);
    await tab.shown(() => stateOf(w, "KJV")?.phase === "kept", "the KJV");
    // What was lost comes again when the app returns to the front.
    await text(w).clearBibleText();
    w.appState.emit("active");
    await tab.shown(() => w.server.state.bookRequests.length === 3 * 66, "brought again");
    tab.close();
    const asked = wholeCalls(w).length;
    w.appState.emit("active");
    await W.settle(20);
    assert.equal(wholeCalls(w).length, asked, "a tab that is closed asks for nothing");
  });

  await test("the books' row: Keep the whole Bible on this phone, its progress, then that it is there; never by itself, and hidden while a book is looked for", async (w) => {
    offered(w);
    const { BibleChapterScreen } = w.use("@/screens/bible/BibleChapterScreen");
    const screen = openScreen(w, BibleChapterScreen, { route: { params: { bookId: "JHN", chapter: 3 } } });
    await screen.still();
    let nodes = await screen.press("Book JHN 3");
    assert.ok(labelsOf(nodes, "Pressable").includes("Keep the whole Bible on this phone"));
    assert.deepEqual(wholeCalls(w), [], "opening the books brings nothing");
    fieldOf(nodes).props.onChangeText("jo");
    nodes = await screen.still();
    assert.ok(!labelsOf(nodes, "Pressable").includes("Keep the whole Bible on this phone"));
    fieldOf(nodes).props.onChangeText("");
    await screen.still();
    let open;
    const gate = new Promise((resolve) => (open = resolve));
    w.server.state.bookFile = async (translation, bookId) => {
      if (w.server.state.bookRequests.length > 33) await gate;
      return kept(translation, bookId);
    };
    await screen.press("Keep the whole Bible on this phone");
    await screen.shown((all) => textOf(all).includes("Getting the Bible ready… 50%"), "its progress");
    open();
    await screen.shown((all) => textOf(all).includes("The whole Bible is on this phone"), "kept");
    screen.close();
  });
}

// ================================================================== the help line, and what never leaves
async function careChecks() {
  await test("the quiet help line stands first for every plain statement about the person's own life, and for none about anyone else or of ordinary words; the results are the same as without it", async (w) => {
    await keepAll(w);
    const { CRISIS_PHRASES, matchCrisisGroup } = w.use("@/constants/heavyPhrases");
    const own = CRISIS_PHRASES.filter((phrase) => matchCrisisGroup(phrase) === "self");
    const others = CRISIS_PHRASES.filter((phrase) => matchCrisisGroup(phrase) === "others");
    assert.ok(own.length > 30 && others.length > 5, "the list was read");
    w.use("@/constants/app").SHORT_PLANS_OFFERED = true;
    const screen = await openSearch(w);
    const lineOf = (nodes) => nodes.filter((node) => node.type === "HelpLine");
    // One of them by typing, whole: its place, its kind, and nothing said aloud.
    let nodes = await type(w, screen, own[0]);
    assert.deepEqual(lineOf(nodes).map((node) => node.props), [{ kind: "crisis" }]);
    const list = nodes.findIndex((node) => node.type === "FlatList");
    const first = nodes.slice(list + 1).find((node) => ["HelpLine", "Pressable", "Text"].includes(node.type));
    assert.equal(first.type, "HelpLine", "above everything");
    assert.deepEqual(w.rig.said, []);
    assert.ok(!textOf(nodes).some((line) => line.toLowerCase().includes(own[0])), "the person's words are never said back to them");
    const withLine = rowsOf(nodes);
    // The same words with the list looking away: the same results.
    const phrases = w.use("@/constants/heavyPhrases");
    phrases.matchCrisisGroup = () => null;
    nodes = await type(w, screen, "");
    nodes = await type(w, screen, own[0]);
    assert.equal(lineOf(nodes).length, 0);
    assert.ok(JSON.stringify(rowsOf(nodes)) === JSON.stringify(withLine), "the results changed");
    // And over words that find something: every result stays, and nothing is said aloud.
    const without = rowsOf(await type(w, screen, "peace"));
    assert.ok(without.length > 3);
    phrases.matchCrisisGroup = () => "self";
    await type(w, screen, "");
    w.rig.said.length = 0;
    nodes = await type(w, screen, "peace");
    assert.deepEqual([lineOf(nodes).length, rowsOf(nodes), w.rig.said], [1, without, []]);
    phrases.matchCrisisGroup = matchCrisisGroup;
    await type(w, screen, "");
    // Every one of them, and never the others: a wrong one is named by its number alone.
    for (const [number, phrase] of own.entries()) {
      fieldOf(screen.draw()).props.onChangeText(number % 2 === 0 ? phrase : `${phrase.toUpperCase()}…`);
      assert.equal(lineOf(await screen.still()).length, 1, `statement ${number} of the list shows no help line`);
    }
    for (const [number, phrase] of others.entries()) {
      fieldOf(screen.draw()).props.onChangeText(phrase);
      assert.equal(lineOf(await screen.still()).length, 0, `statement ${number} about someone else shows the line`);
    }
    for (const typed of ["peace", "jn 3 16", "the valley of the shadow", "to die is gain", "rest", "psalms"]) {
      fieldOf(screen.draw()).props.onChangeText(typed);
      assert.equal(lineOf(await screen.still()).length, 0, typed);
    }
    screen.close();
  });

  await test("the help line shows offline and before the Bible is kept", async (w) => {
    offered(w);
    setOnline(w, false);
    const { CRISIS_PHRASES, matchCrisisGroup } = w.use("@/constants/heavyPhrases");
    const screen = await openSearch(w, false);
    const nodes = await type(w, screen, CRISIS_PHRASES.find((phrase) => matchCrisisGroup(phrase) === "self"));
    assert.equal(nodes.filter((node) => node.type === "HelpLine").length, 1);
    screen.close();
  });

  await test("nothing typed leaves the phone: no request holds it, no param, no event, no log line, nothing stored; and the screen is not among those analytics counts", async (w) => {
    await keepAll(w);
    const screen = await openSearch(w);
    await screen.shown(() => wholeCalls(w).length === 1, "the versions were asked for");
    const before = w.server.state.requests.length;
    const secret = ["heliotrope", "heliotrope lantern", "jn 3 16", "restores"];
    for (const typed of secret) await type(w, screen, typed);
    await screen.press("Psalm 1:9. He restores the weary, and leads them home.");
    assert.equal(w.server.state.requests.length, before, "no request while searching");
    assert.ok(!JSON.stringify([w.server.state.requests, w.server.state.functionCalls, w.rig.navigated, w.analyticsCalls, w.logs, [...w.env.storage]]).includes("heliotrope"));
    assert.deepEqual(await query(w, "SELECT count(*) AS n FROM bible_chapters"), [{ n: 0 }]);
    for (const file of fs.readdirSync(bibleDir(w))) assert.ok(!fs.readFileSync(path.join(bibleDir(w), file)).includes("heliotrope"), file);
    assert.ok(!w.use("@/services/analyticsPolicy").TRACKED_SCREENS.includes("BibleSearch"));
    screen.close();
  });

  await test("the privacy policy says both: that the whole Bible is downloaded and goes at a sign-out, and that what is typed is never sent or kept, the help line's comparison included", async () => {
    const policy = read("docs/privacy-policy.md");
    has(policy, "When you open the Bible tab, the whole Bible in your translation is downloaded to your phone, so search and every chapter work offline; signing out removes it.", "the policy");
    has(policy, "What you type in the Bible’s search is never sent to us and never kept. Your phone compares it with the words of the Bible and, so that it can show a help line to someone who may be in danger, with a short fixed list of plain statements. Nobody is told.", "the policy");
  });

  await test("source: no new file logs, tracks or keeps what is typed; the Bible's files are opened by one module, and only text by its signed link is fetched outside the client", async () => {
    const files = ["src/utils/bibleSearch.ts", "src/db/bibleText.ts", "src/services/wholeBible.ts", "src/store/wholeBibleStore.ts", "src/hooks/useWholeBible.ts", "src/hooks/useBibleSearch.ts", "src/screens/bible/BibleSearchScreen.tsx", "src/components/bible/BibleRow.tsx", "src/constants/heavyPhrases.ts"];
    for (const file of files) {
      assert.doesNotMatch(read(file), /console\.|track\(|analytics"|haptics|AsyncStorage|safeStorage|persist\(/, file);
    }
    has(read("src/navigation/types.ts"), "  BibleSearch: undefined;\n", "no params");
    const all = fs.readdirSync(path.join(REPO, "src"), { recursive: true }).map((file) => String(file).replaceAll("\\", "/")).filter((file) => /\.tsx?$/.test(file));
    const using = (pattern) => all.filter((file) => pattern.test(read(`src/${file}`)));
    assert.deepEqual(using(/bible_search|bible_books/), ["db/bibleText.ts"]);
    assert.deepEqual(using(/heavyPhrases/).sort(), ["hooks/useBibleSearch.ts"], "the list is for this search alone");
    assert.deepEqual(using(/\bfetch\(/).filter((file) => !file.startsWith("components/dev/")).sort(), ["services/supabaseClient.ts", "services/wholeBible.ts"]);
  });
}

(async () => {
  await fileChecks();
  await readingChecks();
  await findingChecks();
  await screenChecks();
  await careChecks();
  finished = true;
  console.log(`bible search app: ${passed} of ${passed + failures.length} checks passed`);
  if (failures.length > 0) {
    console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
    process.exit(1);
  }
})().catch((error) => {
  finished = true;
  console.log("THE RUN CRASHED", error);
  process.exit(1);
});
