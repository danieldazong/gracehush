// The prompt 46 checks: listening to a day's readings on the phone; and since prompt 58 the guided prayer of the day, which the same
// player plays. They run the app's real TypeScript (the reading player, its
// store, the pure queue rules, the lock screen, the audio session, the read-bible-audio gateway and the reading repository on
// the phone's database) in Node, on the journal-data world: the real supabase-js client against a fake Supabase whose
// read-bible-audio answers as the real function does (two parts of thirty seconds per reading; a part it does not have is
// NOT_FOUND), with fakes of expo-audio's playlist shaped like iOS (ios/AudioPlaylist.swift: a track change on a natural
// advance, didJustFinish only when the last track ends, a part added to a dry queue becomes the current one), of the file
// system's download and of the other sounds, all on a virtual clock. Every check ends by asserting that nothing refused was
// sent and that the development log holds no account, plan, date or place in the Bible.
//
//   node --no-warnings supabase/tests/reading-plans/listen.cjs          (from the repo root; needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/reading-plans/listen.cjs
//
// What it cannot show is the phone: the sound, the lock screen, a headset and the screens. Those are the walk-through's.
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
const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");
let passed = 0;
const failures = [];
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
const FORBIDDEN_IN_LOGS = ["user_a", "user_b", "tokA", "Genesis", "Matthew", "Psalm", "PSA", "Made-up words", "balanced-", "traditional-", "2026-", "2027-"];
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

// ------------------------------------------------------------------ expo-audio's playlist, shaped like iOS
// `durationOf(uri)` is the length of a track in milliseconds (a check sets a recording's; the voice's parts are the fake
// server's thirty seconds). The playlist moves on the virtual clock: every `updateInterval` it reports, and at a track's
// end it advances to the next (a trackChanged, as AVQueuePlayer's current item changes) or, on the last, stops and reports
// didJustFinish. A track added once the queue has ended becomes the current one (AVQueuePlayer's insert after nil), and
// play() is needed. skipTo to another index is a trackChanged; to the same index a report alone.
function makeAudio(durationOf) {
  const playlists = [];
  const modes = [];
  class FakePlaylist {
    constructor(options = {}) {
      this.id = `playlist-${playlists.length + 1}`;
      this.sources = [];
      this.updateInterval = options.updateInterval ?? 500;
      this.loop = options.loop ?? "none";
      this.currentIndex = 0;
      this.currentTime = 0;
      this.playing = false;
      this.isLoaded = false;
      this.isBuffering = false;
      this.playbackRate = 1;
      this.ended = false;
      this.released = false;
      this.timer = null;
      this.listeners = { playlistStatusUpdate: new Set(), trackChanged: new Set() };
      this.lockScreen = { active: false, metadata: null, options: null, updates: [], cleared: 0 };
      this.calls = [];
      playlists.push(this);
    }
    get trackCount() {
      return this.sources.length;
    }
    get duration() {
      const source = this.sources[this.currentIndex];
      return source ? durationOf(source.uri) / 1000 : 0;
    }
    get currentStatus() {
      return this.statusOf(false);
    }
    statusOf(didJustFinish) {
      return {
        id: this.id,
        currentIndex: this.currentIndex,
        trackCount: this.trackCount,
        currentTime: this.currentTime,
        duration: this.duration,
        playing: this.playing,
        isBuffering: this.isBuffering,
        isLoaded: this.isLoaded,
        playbackRate: this.playbackRate,
        muted: false,
        volume: 1,
        loop: this.loop,
        didJustFinish,
      };
    }
    addListener(event, fn) {
      this.listeners[event].add(fn);
      return { remove: () => this.listeners[event].delete(fn) };
    }
    emitStatus(didJustFinish = false) {
      const status = this.statusOf(didJustFinish);
      for (const fn of [...this.listeners.playlistStatusUpdate]) fn(status);
    }
    emitTrackChanged(previousIndex, currentIndex) {
      for (const fn of [...this.listeners.trackChanged]) fn({ previousIndex, currentIndex });
    }
    play() {
      this.calls.push("play");
      if (this.released) throw new Error("the playlist was released");
      if (this.sources.length === 0 || this.ended) return;
      this.playing = true;
      this.isLoaded = true;
      this.startTimer();
      this.emitStatus();
    }
    pause() {
      this.calls.push("pause");
      if (this.released) throw new Error("the playlist was released");
      this.playing = false;
      this.stopTimer();
      this.emitStatus();
    }
    startTimer() {
      this.stopTimer();
      this.timer = setInterval(() => this.tick(), this.updateInterval);
    }
    stopTimer() {
      if (this.timer !== null) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }
    tick() {
      if (!this.playing) return;
      this.currentTime += (this.updateInterval / 1000) * this.playbackRate;
      if (this.currentTime + 1e-9 >= this.duration) {
        const done = this.currentIndex;
        if (done < this.sources.length - 1) {
          this.currentIndex = done + 1;
          this.currentTime = 0;
          this.emitTrackChanged(done, this.currentIndex);
          this.emitStatus();
        } else {
          this.playing = false;
          this.ended = true;
          this.currentTime = this.duration;
          this.stopTimer();
          this.emitStatus(true);
        }
        return;
      }
      this.emitStatus();
    }
    add(source) {
      this.calls.push(`add ${source.uri}`);
      if (this.released) throw new Error("the playlist was released");
      // A queue that never ends would take the machine's memory before a check could say so (prompt 58's first trial took 4 GB).
      if (this.sources.length >= 100) throw new Error("the queue never ends");
      this.sources.push(source);
      if (this.ended) {
        const previous = this.currentIndex;
        this.currentIndex = this.sources.length - 1;
        this.currentTime = 0;
        this.ended = false;
        this.emitTrackChanged(previous, this.currentIndex);
      }
      this.emitStatus();
    }
    remove(index) {
      this.calls.push(`remove ${index}`);
      if (index < 0 || index >= this.sources.length) return;
      if (index <= this.currentIndex) throw new Error("the fake removes only a track after the current one");
      this.sources.splice(index, 1);
      this.emitStatus();
    }
    skipTo(index) {
      this.calls.push(`skipTo ${index}`);
      if (index < 0 || index >= this.sources.length) return;
      const wasPlaying = this.playing;
      const previous = this.currentIndex;
      this.currentIndex = index;
      this.currentTime = 0;
      this.ended = false;
      if (previous !== index) this.emitTrackChanged(previous, index);
      if (wasPlaying) {
        this.playing = true;
        this.startTimer();
      }
      this.emitStatus();
    }
    async seekTo(seconds) {
      this.calls.push(`seekTo ${seconds}`);
      this.currentTime = Math.min(Math.max(0, seconds), this.duration);
      this.emitStatus();
    }
    setActiveForLockScreen(active, metadata, options) {
      this.lockScreen.active = active;
      this.lockScreen.metadata = metadata ?? null;
      this.lockScreen.options = options ?? null;
    }
    updateLockScreenMetadata(metadata) {
      this.lockScreen.updates.push(metadata);
      this.lockScreen.metadata = metadata;
    }
    clearLockScreenControls() {
      this.lockScreen.cleared += 1;
      this.lockScreen.active = false;
    }
    destroy() {
      this.calls.push("destroy");
      this.released = true;
      this.playing = false;
      this.stopTimer();
    }
  }
  return {
    module: {
      createAudioPlaylist: (options) => new FakePlaylist(options),
      setAudioModeAsync: async (mode) => void modes.push(mode),
      // constants/audio.ts names the recorder's format at load.
      AudioQuality: { HIGH: 96 },
      IOSOutputFormat: { MPEG4AAC: "aac " },
    },
    playlists,
    modes,
    live: () => playlists.filter((playlist) => !playlist.released).at(-1) ?? null,
  };
}

// How long a silence of a guided prayer lasts: read from the header of the file the app wrote, as a player reads it.
function silenceMs(bytes) {
  const word = (at) => bytes.toString("latin1", at, at + 4);
  assert.deepEqual([word(0), word(8), word(12), word(36)], ["RIFF", "WAVE", "fmt ", "data"], "a silence is a WAV file");
  const format = [bytes.readUInt32LE(16), bytes.readUInt16LE(20), bytes.readUInt16LE(22), bytes.readUInt32LE(24), bytes.readUInt32LE(28)];
  assert.deepEqual(format, [16, 1, 1, 24_000, 48_000], "plain samples, one channel, 24 kHz: the voice's own format");
  assert.deepEqual([bytes.readUInt16LE(32), bytes.readUInt16LE(34)], [2, 16], "16 bits");
  assert.deepEqual([bytes.readUInt32LE(4), bytes.readUInt32LE(40)], [bytes.length - 8, bytes.length - 44], "the lengths it names are its own");
  return (bytes.length - 44) / 48;
}

// ------------------------------------------------------------------ the rig: the fakes one check's world runs on
const PRAYER_FOLDER = "file:///cache/prayer/";
// The twenty painted scenes in their square crop (a bundled picture is a number).
const SCENE_SQUARES = Array.from({ length: 20 }, (_, index) => 100 + index);
function makeRig() {
  const { fs: files, script: fsScript, calls: fsCalls } = P.makePlaybackFs();
  const durations = new Map();
  const audio = makeAudio((uri) => {
    if (uri.startsWith(PRAYER_FOLDER) && !durations.has(uri)) {
      durations.set(uri, uri.includes("/quiet-") ? silenceMs(files.files.get(uri).bytes) : W.PRAYER_PART_MS);
    }
    return durations.get(uri) ?? W.READING_PART_MS;
  });
  const player = { pauses: 0, stops: 0, status: "paused", listeners: new Set() };
  // `calls` is what was asked of the sound under the voice, by its owner; `remote` what each owner does with a start or a stop from outside.
  // ambientStops: how often the reading player asked that what plays for anyone else stops (stoppedFor: for whom it kept the player);
  // hardStops: how often it stopped the bed outright, which it never does.
  const bed = { calls: [], previews: [], remote: {}, ambientStops: 0, stoppedFor: [], hardStops: 0, previewStops: 0, previewing: false, listeners: new Set() };
  const sample = { stops: 0, playing: false, listeners: new Set() };
  const subscribe = (set) => (fn) => {
    set.add(fn);
    return () => set.delete(fn);
  };
  const fakes = {
    "expo-audio": audio.module,
    "expo-file-system": { File: files.File, Directory: files.Directory, Paths: files.Paths },
    "expo-asset": { Asset: { fromModule: () => ({ localUri: null, downloadAsync: async () => undefined }) } },
    "@/constants/images": { images: {}, playerScenes: [], playerSceneSquares: SCENE_SQUARES, readingLockScreenPicture: HERO_SQUARE },
    "@/store/playerStore": {
      __esModule: true,
      usePlayerStore: {
        getState: () => ({
          entryId: null,
          status: player.status,
          pause: () => void (player.pauses += 1),
          stop: () => void (player.stops += 1),
        }),
        subscribe: subscribe(player.listeners),
      },
    },
    "@/services/ambientPlayer": {
      __esModule: true,
      stopAmbient: () => void (bed.hardStops += 1),
      stopAmbientOfOthers: (owner) => {
        bed.ambientStops += 1;
        bed.stoppedFor.push(owner);
      },
      stopPreview: () => void (bed.previewStops += 1),
      isPreviewing: () => bed.previewing,
      previewAmbient: (sound, volume) => void bed.previews.push({ sound, volume }),
      setAmbientBed: (owner, next) => void bed.calls.push({ owner, ...next }),
      setAmbientRemoteHandler: (owner, handler) => void (bed.remote[owner] = handler),
      subscribePreview: subscribe(bed.listeners),
    },
    "@/services/samplePlayer": {
      __esModule: true,
      stopSample: () => void (sample.stops += 1),
      isSamplePlaying: () => sample.playing,
      subscribeSample: subscribe(sample.listeners),
    },
  };
  return {
    fakes,
    files,
    fsScript,
    fsCalls,
    durations,
    audio,
    player,
    bed,
    sample,
    // A devotional starts (the player store reports "playing", once per report while it plays).
    devotionalPlays() {
      player.status = "playing";
      for (const fn of [...player.listeners]) fn({ status: "playing" });
    },
    previewStarts() {
      bed.previewing = true;
      for (const fn of [...bed.listeners]) fn();
    },
    sampleStarts() {
      sample.playing = true;
      for (const fn of [...sample.listeners]) fn();
    },
  };
}

// A check on the journal-data world with the rig's fakes and the real reading player.
async function test(name, run, options = {}) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  W.installClock();
  W.installVirtualDate();
  W.clock.now = options.now ?? W.BASE;
  const rig = makeRig();
  const w = W.makeLiveWorld({ ...options, readingPlayer: "real", fakes: { ...rig.fakes, ...(options.fakes ?? {}) } });
  w.rig = rig;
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

// A check on the shipped files alone.
async function ftest(name, run) {
  if (!wanted(name) || stopped) return;
  const startedAt = process.hrtime.bigint();
  running = name;
  try {
    await run();
    passed += 1;
  } catch (error) {
    record(name, error);
  } finally {
    timing(name, startedAt);
  }
}

// ------------------------------------------------------------------ helpers
const PLAN = "balanced-1-year";
const PLAN_NAME = "Balanced reading · 1 year";
// The reading plans' hero in its square crop, as constants/images exports it (a bundled picture is a number), and the file the
// phone makes of it.
const HERO_SQUARE = 77;
const HERO_SQUARE_URL = "file:///assets/reading-hero-square.jpg";
const DAY_N = 298;
const FOLDER = "file:///cache/reading/";
const DAY = (year, month, day) => ({ year, month, day });
const svc = (w) => w.use("@/services/readingPlayer");
const store = (w) => w.use("@/store/readingPlayerStore").useReadingPlayerStore;
const state = (w) => store(w).getState();
const repo = (w) => w.use("@/data/readingRepository");
const utils = (w) => w.use("@/utils/readingAudio");
const live = (w) => w.rig.audio.live();
const calls = (w) => w.server.state.functionCalls.filter((c) => c.name === "read-bible-audio").map((c) => c.body);
const setOnline = (w, online) => w.use("@/store/offlineStore").useOfflineStore.getState().setNet(online, online);
const kept = (w) =>
  [...w.rig.files.files.keys()].filter((uri) => uri.startsWith(FOLDER)).map((uri) => uri.slice(FOLDER.length)).sort();
const ticks = async (w, journeyId) =>
  (await repo(w).readTicks(journeyId)).filter((tick) => tick.day === DAY_N).map((tick) => tick.position).sort();
// Prompt 43b: a part is asked for in the person's translation and kept under the one the server served (the BSB by default).
const partUri = (position, part, translation = "BSB") => `${FOLDER}${translation}-${PLAN}-${DAY_N}-${position}-${part}.wav`;
const partBody = (position, part, translation = "BSB") => ({ planId: PLAN, day: DAY_N, position, part, translation });
// The person's setting as the last profile sync read it.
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
const dayOf = (journeyId, extra = {}) => ({
  journeyId,
  planId: PLAN,
  planName: PLAN_NAME,
  day: DAY_N,
  finished: false,
  readings: [
    { position: 0, label: "Genesis 48", read: false },
    { position: 1, label: "Matthew 18", read: false },
  ],
  ...extra,
});

// Lets the app settle until a condition holds (a few hundred rounds of the event loop at most).
async function until(check, what, rounds = 400) {
  for (let i = 0; i < rounds; i += 1) {
    if (await check()) return;
    await W.settle(2);
  }
  throw new Error(`never happened: ${what}`);
}
const playing = (w) => until(() => state(w).status === "playing" && live(w)?.playing === true, "the voice playing");

// A journey on the phone and the day started, with the first part playing and the one after it queued.
async function started(w, extra = {}) {
  const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
  const day = dayOf(journey.id, extra);
  await svc(w).startReadings(day);
  await playing(w);
  await until(() => live(w).sources.length === 2, "one part queued ahead");
  return { journey, day };
}

// ================================================================== a reading begun part-way (2026-12-29, the lead: a new translation
// goes on from the place the one before stopped at)
const { makeEnv } = require("../profile-sync/loader.cjs");
// Words that are nobody's, shaped as the Bible's are: a bracket whose words are kept, curly quotes, a long dash with room around it
// and one with none, a word in capitals.
const madeUp = (count, long = 0) =>
  Array.from({ length: count }, (_, at) => {
    const number = at + 1;
    const more = at < long ? " and more words follow these to make a long verse of many letters, as the longest ones are, line upon line" : "";
    const text = number % 5 === 0 ? `Then came [the made up] words ${number} – so—then; “said the LORD,” and ‘it was’ so${more}.` : `These are made up words of verse ${number}${more}.`;
    return { type: "verse", number, text, poetic: false };
  });

async function partsChecks() {
  const env = makeEnv();
  const { buildReadingScript } = env.use("../supabase/functions/_shared/bible/audioScript");
  const { cleanScripture } = env.use("../supabase/functions/_shared/tts/script");
  const { readingParts, verseAt, verseAtShare, placeOf, spotAt } = env.use("@/utils/readingParts");
  const { BIBLE_BOOKS } = env.use("@/constants/bibleBooks");
  // A verse's words as the server's voice is given them, worked out once for each verse.
  const saidOnce = new WeakMap();
  const said = (block) => {
    if (!saidOnce.has(block)) saidOnce.set(block, cleanScripture(block.text));
    return saidOnce.get(block);
  };
  // The phone's parts against the server's script: as many, as long, and every verse where its words are.
  const same = (blocks, place, where) => {
    const script = buildReadingScript(blocks, place);
    const parts = readingParts(blocks, place);
    if (script === null) return assert.equal(parts, null, where);
    assert.equal(parts.length, script.length, `${where}: as many parts`);
    const [first, last] = place.verses ?? [0, Infinity];
    const read = blocks.filter((block) => block.type === "verse" && block.number >= first && block.number <= (place.book === "ROM" && place.chapter === 14 && last === 23 ? Infinity : last) && said(block) !== "");
    const byNumber = new Map(read.map((block) => [block.number, block]));
    assert.deepEqual(parts.flatMap((part) => part.verses.map((verse) => verse.number)), read.map((block) => block.number), `${where}: every verse once, in order`);
    script.forEach((text, at) => {
      assert.equal(parts[at].chars, text.length, `${where}, part ${at + 1}: as long`);
      for (const verse of parts[at].verses) {
        const words = said(byNumber.get(verse.number));
        if (text.slice(verse.start, verse.start + words.length) !== words) assert.fail(`${where}, verse ${verse.number}: not where its words are`);
      }
    });
    return script.length;
  };

  await ftest("parts: the phone cuts a reading into the server's own parts, every verse where the script has it: a chapter, a psalm, a book of one chapter, a numbered book and a range of verses, in made-up words with a bracket, curly quotes, a long dash and a word in capitals", () => {
    const counts = [
      same(madeUp(40, 12), { book: "GEN", chapter: 24, verses: null }, "a chapter"),
      same(madeUp(30), { book: "PSA", chapter: 23, verses: null }, "a psalm"),
      same(madeUp(25, 25), { book: "JUD", chapter: 1, verses: null }, "a book of one chapter"),
      same(madeUp(21), { book: "1JN", chapter: 2, verses: null }, "a numbered book"),
      same(madeUp(48, 20), { book: "MAT", chapter: 5, verses: [1, 26] }, "a range"),
      same(madeUp(30), { book: "PSA", chapter: 119, verses: [9, 16] }, "a range of a psalm"),
      same(madeUp(25), { book: "JUD", chapter: 1, verses: [24, 25] }, "a range of a book of one chapter"),
      same(madeUp(3), { book: "GEN", chapter: 1, verses: [3, 3] }, "one verse"),
    ];
    assert.ok(counts[0] >= 3 && counts[2] >= 3, `long readings are cut: ${counts.join(", ")}`);
    assert.equal(readingParts([{ type: "heading", text: "A heading" }], { book: "GEN", chapter: 1, verses: null }), null, "nothing to read");
    assert.equal(readingParts(madeUp(5), { book: "XXX", chapter: 1, verses: null }), null, "no such book");
  });

  await ftest("parts: where the Bible's own files are on this machine, every chapter of the four translations is cut as the server cuts it, and a range of each", () => {
    const text = path.join(REPO, "bible-text");
    if (!fs.existsSync(text)) return;
    let chapters = 0;
    for (const code of ["BSB", "KJV", "WEB", "ASV"]) {
      for (const book of BIBLE_BOOKS) {
        const kept = JSON.parse(fs.readFileSync(path.join(text, `${code}-${book.id}.json`), "utf8")).chapters;
        kept.forEach(({ blocks }, at) => {
          const chapter = at + 1;
          same(blocks, { book: book.id, chapter, verses: null }, `${code} ${book.id} ${chapter}`);
          const last = blocks.filter((block) => block.type === "verse").at(-1)?.number ?? 0;
          // A range of each chapter in one translation: the rule for a range is the same in all four.
          if (code === "BSB" && last >= 3) same(blocks, { book: book.id, chapter, verses: [2, Math.min(last, 23)] }, `${code} ${book.id} ${chapter}:2 on`);
          chapters += 1;
        });
      }
    }
    assert.equal(chapters, 4 * 1189);
  });

  await ftest("parts: the verse heard is the one whose words the sound has reached, by how far the sound is into its part; a verse's place is its part, how far into it its words begin, and how long the parts before are against it; a verse the reading lacks is the one before it", () => {
    const parts = readingParts(madeUp(40, 12), { book: "GEN", chapter: 24, verses: null });
    assert.ok(parts.length >= 3);
    // The reading's name comes first: until the first verse's words, the first verse.
    assert.equal(verseAt(parts, 1, 0), 1);
    for (const [at, part] of parts.entries()) {
      for (const [index, verse] of part.verses.entries()) {
        const next = part.verses[index + 1]?.start ?? part.chars;
        assert.equal(verseAt(parts, at + 1, (verse.start + 1) / part.chars), verse.number, "just into its words");
        assert.equal(verseAt(parts, at + 1, (next - 1) / part.chars), verse.number, "at their end");
        const place = placeOf(parts, verse.number);
        const before = parts.slice(0, at).reduce((sum, earlier) => sum + earlier.chars, 0);
        assert.deepEqual([place.part, place.at, place.before], [at + 1, verse.start / part.chars, before / part.chars]);
      }
    }
    assert.equal(verseAt(parts, 1, 1), parts[0].verses.at(-1).number, "the part's end");
    assert.equal(verseAt(parts, 2, -1), parts[1].verses[0].number);
    assert.equal(verseAt(parts, 99, 0.5), null, "no such part");
    // And how far through the verse's own words (2026-12-29: the page moves with the voice): nothing at their start, half-way at
    // their middle, all of it at their end, which for a part's last verse is the part's end; the reading's name is none of it.
    for (const [at, part] of parts.entries()) {
      for (const [index, verse] of part.verses.entries()) {
        const next = part.verses[index + 1]?.start ?? part.chars;
        const into = (share) => spotAt(parts, at + 1, (verse.start + (next - verse.start) * share) / part.chars);
        assert.ok(into(0.001).verse === verse.number && into(0.001).into < 0.01, "their start");
        assert.ok(into(0.5).verse === verse.number && Math.abs(into(0.5).into - 0.5) < 1e-9, "its middle");
        assert.ok(into(0.999).verse === verse.number && into(0.999).into > 0.99, "its end");
      }
    }
    assert.deepEqual([spotAt(parts, 1, 0), spotAt(parts, 1, 1), spotAt(parts, 99, 0.5)], [{ verse: 1, into: 0 }, { verse: parts[0].verses.at(-1).number, into: 1 }, null]);
    // By how far the sound is into the whole reading: its start, its end, and each part's own share.
    const whole = parts.reduce((sum, part) => sum + part.chars, 0);
    assert.deepEqual([verseAtShare(parts, 0), verseAtShare(parts, 1), verseAtShare(parts, 7), verseAtShare([], 0.5)], [1, 40, 40, null]);
    let before = 0;
    for (const part of parts) {
      assert.equal(verseAtShare(parts, (before + part.verses.at(-1).start + 1) / whole), part.verses.at(-1).number);
      before += part.chars;
    }
    // A verse this translation leaves out: the one before it; before the first one read, the reading's start.
    const range = readingParts(madeUp(30), { book: "MAT", chapter: 5, verses: [10, 20] });
    assert.deepEqual(placeOf(range, 99), placeOf(range, 20));
    assert.deepEqual([placeOf(range, 4).part, placeOf(range, 4).at, placeOf(range, 4).before], [1, 0, 0]);
    assert.equal(placeOf([], 3), null);
  });

  await ftest("pure: a reading begun part-way is its own: the first part asked for is the one it begins at; the time heard counts what the parts before it take; its length is known once the parts from there on are; and a moment falls among the parts on the phone, one before them at the first one's start", () => {
    const u = env.use("@/utils/readingAudio");
    assert.deepEqual([u.emptyReadingAudio().first, u.emptyReadingAudio().beforeMs], [1, 0]);
    const audio = { parts: 5, durations: new Map([[3, 30_000], [4, 20_000]]), estimateMs: 200_000, first: 3, beforeMs: 45_000 };
    assert.deepEqual(u.nextPartToQueue([7, 8], [], new Map([[7, audio]])), { position: 7, part: 3 });
    assert.deepEqual(u.nextPartToQueue([7, 8], [{ position: 7, part: 3 }], new Map([[7, audio]])), { position: 7, part: 4 });
    assert.deepEqual(u.nextPartToQueue([7, 8], [], new Map()), { position: 7, part: 1 }, "any other reading from its first part");
    assert.equal(u.timeHeardMs(audio, 3, 5_000), 50_000);
    assert.equal(u.timeHeardMs(audio, 4, 1_000), 76_000);
    assert.equal(u.readingLengthMs(audio), 200_000, "the estimate while a later part is unknown");
    assert.equal(u.readingLengthMs({ ...audio, durations: new Map([[3, 30_000], [4, 20_000], [5, 25_000]]) }), 120_000, "what is before, and the parts from there on");
    assert.deepEqual(u.partAt(audio, 10_000, 2), { part: 3, offsetMs: 0 }, "before the parts on the phone");
    assert.deepEqual(u.partAt(audio, 50_000, 2), { part: 3, offsetMs: 5_000 });
    assert.deepEqual(u.partAt(audio, 80_000, 2), { part: 4, offsetMs: 5_000 });
    assert.deepEqual(u.partAt(audio, 500_000, 2), { part: 4, offsetMs: 20_000 });
    assert.deepEqual(u.partAt(audio, 80_000, 1), { part: 3, offsetMs: 30_000 }, "only the first of them on the phone");
  });
}

// A listen told where to begin: the second part of the day's first reading, half-way into it, with one part of the same length before.
const beginAt = (extra = {}) => ({ position: 0, part: 2, at: 0.5, before: 1, translation: "BSB", paused: false, ...extra });

async function fromChecks() {
  await test("from: a listen told where to begin asks for that part alone, never one before it, in the translation it is told; the sound begins a little before the place and before a sound is heard, the clock counts what the parts before it take, and the reading after it follows; a reading heard from there to its end is ticked", async (w) => {
    const { READING_RESUME_LEAD_MS } = w.use("@/constants/audio");
    assert.ok(READING_RESUME_LEAD_MS >= 2_000 && READING_RESUME_LEAD_MS <= 5_000, "a few seconds");
    const began = 15_000 - READING_RESUME_LEAD_MS;
    chooseTranslation(w, "BSB");
    w.use("@/store/bibleStore").useBibleStore.getState().setOffered(["BSB", "KJV", "WEB", "ASV"]);
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    assert.equal(svc(w).listenPoint(), null, "nothing loaded");
    await svc(w).startReadings(dayOf(journey.id), beginAt({ translation: "KJV" }));
    await playing(w);
    assert.deepEqual(calls(w)[0], partBody(0, 2, "KJV"), "the part that holds the place, in the translation told, though the setting is another");
    assert.equal(live(w).sources[0].uri, partUri(0, 2, "KJV"));
    const asked = live(w).calls;
    assert.ok(asked.indexOf(`seekTo ${began / 1000}`) > 0 && asked.indexOf(`seekTo ${began / 1000}`) < asked.indexOf("play"), asked.join(" | "));
    const s = state(w);
    assert.deepEqual([s.position, s.label, s.readingIndex, s.readingCount, s.part, s.parts, s.durationMs, s.status], [0, "Genesis 48", 0, 2, 2, 2, 60_000, "playing"]);
    assert.equal(s.positionMs, 30_000 + began, "what the part before takes, and how far into this one");
    assert.deepEqual(svc(w).listenPoint(), { position: 0, part: 2, at: began / 30_000 });
    await until(() => calls(w).length === 2, "the next reading's first part");
    assert.deepEqual(calls(w), [partBody(0, 2, "KJV"), partBody(1, 1, "KJV")], "never the part before the place");
    await W.advance(30_000 - began + 1_000);
    await until(() => state(w).position === 1 && state(w).status === "playing", "the next reading");
    assert.deepEqual(await ticks(w, journey.id), [0], "heard from there to its end");
  });

  await test("from: begun in silence, the listen is loaded at the place and paused: its part is fetched and nothing else is quieted; play goes on from there and quiets the others then", async (w) => {
    const { READING_RESUME_LEAD_MS } = w.use("@/constants/audio");
    const began = 15_000 - READING_RESUME_LEAD_MS;
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    await svc(w).startReadings(dayOf(journey.id), beginAt({ paused: true }));
    assert.equal(state(w).status, "paused", "never 'preparing'");
    await until(() => (live(w)?.sources.length ?? 0) >= 1, "its part on the phone");
    await W.settle(8);
    assert.deepEqual([state(w).status, live(w).playing, state(w).positionMs], ["paused", false, 30_000 + began]);
    assert.deepEqual([w.rig.player.pauses, w.rig.bed.ambientStops, w.scholarAudio.stops, w.rig.sample.stops], [0, 0, 0, 0], "nothing else was quieted");
    assert.ok(live(w).calls.includes(`seekTo ${began / 1000}`) && !live(w).calls.includes("play"), live(w).calls.join(" | "));
    assert.equal(bedNow(w).on, false, "no music either");
    svc(w).playReadings();
    await playing(w);
    assert.deepEqual([w.rig.player.pauses, w.rig.bed.ambientStops], [1, 1]);
    assert.ok(live(w).currentTime * 1000 >= began && live(w).currentTime * 1000 < began + 2_000, "from the place");
  });

  await test("from: the readings before the one it begins at are not this listen's, and the ones after follow; a place near a part's start begins at the part's start; a moment before the parts on the phone lands at the first one's start; a place in a reading the day does not have begins the day as any listen", async (w) => {
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    await svc(w).startReadings(dayOf(journey.id), beginAt({ position: 1, at: 0.05 }));
    await playing(w);
    assert.deepEqual(calls(w), [partBody(1, 2)], "the first reading is never asked for");
    assert.deepEqual([state(w).position, state(w).readingIndex, state(w).readingCount, state(w).positionMs], [1, 0, 1, 30_000]);
    assert.ok(!live(w).calls.some((call) => call.startsWith("seekTo")), "the part's start needs no move");
    await W.advance(10_000);
    svc(w).seekReadingTo(5_000);
    assert.deepEqual([live(w).calls.at(-1), state(w).positionMs], ["seekTo 0", 30_000], "before the parts on the phone");
    svc(w).seekReadingTo(50_000);
    assert.deepEqual([live(w).calls.at(-1), state(w).positionMs], ["seekTo 20", 50_000]);
    svc(w).stopReadings();
    const asked = calls(w).length;
    await svc(w).startReadings(dayOf(journey.id), beginAt({ position: 7 }));
    await playing(w);
    assert.deepEqual(calls(w)[asked], partBody(0, 1), "from the day's first reading, as ever");
    assert.equal(state(w).positionMs < 2_000, true);
  });

  await test("from: when it takes over from a reading that is being heard, of the same day too, the listen begins again at the place and the music plays on, as for a turned page", async (w) => {
    const { journey } = await started(w);
    const before = live(w);
    await svc(w).startReadings(dayOf(journey.id), beginAt());
    await playing(w);
    assert.deepEqual([before.released, live(w).sources[0].uri], [true, partUri(0, 2)], "begun again, at the part that holds the place");
    assert.deepEqual([bedNow(w), bedTurns(w)], [under("gentle-piano", true), [false, true]]);
  });

  await test("from: moving back to the reading it began in begins at the part it began at, never at a part this listen does not have, and the clock still counts what is before it; where the voice is, is said by the part that plays", async (w) => {
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    await svc(w).startReadings(dayOf(journey.id), beginAt({ at: 0 }));
    await playing(w);
    await W.advance(6_000);
    assert.deepEqual(svc(w).listenPoint(), { position: 0, part: 2, at: 0.2 });
    svc(w).nextReading();
    await until(() => state(w).position === 1 && state(w).status === "playing", "the next reading");
    assert.deepEqual([svc(w).listenPoint().position, svc(w).listenPoint().part], [1, 1]);
    svc(w).previousReading();
    await until(() => state(w).position === 0 && state(w).status === "playing", "back to the reading it began in");
    assert.deepEqual([state(w).part, state(w).positionMs, calls(w).some((call) => call.position === 0 && call.part === 1)], [2, 30_000, false]);
  });

  // 2026-12-29, the walk-through: another translation's sound took 6 to 11 seconds to come, in silence.
  await test("from: the part a listen will begin with can be brought to the phone first: the server is asked for that part alone, in the translation told, and the listen heard meanwhile is not touched; the listen that begins there finds it on the phone and asks the server nothing for it; with no connection nothing is brought; a listen says the translation it reads in, at once, and none when nothing is loaded", async (w) => {
    chooseTranslation(w, "BSB");
    assert.equal(svc(w).listenTranslation(), null, "nothing loaded");
    const { day } = await started(w);
    assert.equal(svc(w).listenTranslation(), "BSB");
    // The server offers the four (said once the store has read what it kept).
    w.use("@/store/bibleStore").useBibleStore.getState().setOffered(["BSB", "KJV", "WEB", "ASV"]);
    const before = { asked: calls(w).length, list: live(w), sources: live(w).sources.length, at: state(w).positionMs };
    assert.equal(await svc(w).bringPart(day, "KJV", { position: 0, part: 2 }), true);
    assert.deepEqual(calls(w).slice(before.asked), [partBody(0, 2, "KJV")], "that part alone, in the translation told");
    assert.ok(kept(w).includes(`KJV-${PLAN}-${DAY_N}-0-2.wav`), kept(w).join(" "));
    assert.deepEqual(
      [live(w) === before.list, live(w).sources.length, live(w).playing, state(w).status, state(w).positionMs >= before.at, svc(w).listenTranslation()],
      [true, before.sources, true, "playing", true, "BSB"],
      "the listen heard reads on",
    );
    // The listen begins there: its part is on the phone.
    const asked = calls(w).length;
    await svc(w).startReadings(day, beginAt({ translation: "KJV" }));
    assert.equal(svc(w).listenTranslation(), "KJV", "at once");
    await playing(w);
    assert.equal(live(w).sources[0].uri, partUri(0, 2, "KJV"));
    assert.ok(!calls(w).slice(asked).some((call) => call.position === 0 && call.part === 2), "the server is not asked for it again");
    setOnline(w, false);
    assert.equal(await svc(w).bringPart(day, "WEB", { position: 0, part: 2 }), false, "no connection");
    svc(w).stopReadings();
    assert.equal(svc(w).listenTranslation(), null);
  });

  await test("from: a prayer says no translation, for nothing of it is taken along", async (w) => {
    putPrayer(w);
    await prayed(w);
    assert.equal(svc(w).listenTranslation(), null);
  });
}

// ================================================================== the music under the voice (2026-12-29, the lead)
// The reader's settings, the bed as the reading player last asked for it, and what it is when nothing is loaded.
const reader = (w) => w.use("@/store/readerStore").useReaderStore;
const bedNow = (w) => w.rig.bed.calls.at(-1);
const under = (sound, on) => ({ owner: "reading", sound, volume: 1, on });
const NO_BED = { owner: "reading", sound: "off", volume: 0, on: false };
const john = (w, chapter) => w.use("@/utils/bibleListen").chapterListen({ bookId: "JHN", chapter }, (n) => `John ${n}`, "Berean Standard Bible");

async function musicChecks() {
  await test("music: a day's readings are heard with the reader's music under the voice, Gentle Piano at a new reflection's level until the person chooses: not before the first word, then through the wait for a late part and from one reading to the next; it goes while the voice is paused and stays its own, and is let go of at the day's end and when the listen is left", async (w) => {
    const { NEW_REFLECTION_AMBIENT } = w.use("@/constants/audio");
    assert.deepEqual([reader(w).getState().music, NEW_REFLECTION_AMBIENT.ambientSound, NEW_REFLECTION_AMBIENT.ambientVolume], ["gentle-piano", "gentle-piano", 1], "what a new reflection starts with");
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    const seen = [];
    store(w).subscribe(({ status }) => void (seen.at(-1) !== status && seen.push(status)));
    // Part 2 is lost twice while part 1 plays, so the sound runs out at part 1's end and waits for it.
    w.rig.fsScript.downloads.push({}, { error: "lost" }, { error: "lost" });
    await svc(w).startReadings(dayOf(journey.id));
    assert.deepEqual(bedTurns(w), [false], "not before the voice");
    await playing(w);
    assert.deepEqual(bedNow(w), under("gentle-piano", true));
    await W.advance(1_500);
    await W.settle(10);
    await W.advance(30_000);
    await until(() => state(w).part === 2 && state(w).status === "playing", "part 2, after the wait");
    assert.deepEqual(seen.slice(0, 4), ["loading", "playing", "loading", "playing"], "the sound ran out and came back");
    assert.deepEqual(bedTurns(w), [false, true], "through the wait for a late part");
    await W.advance(31_000);
    await until(() => state(w).position === 1 && state(w).status === "playing", "the next reading");
    assert.deepEqual(bedTurns(w), [false, true], "and from one reading to the next");
    svc(w).pauseReadings();
    assert.deepEqual(bedNow(w), under("gentle-piano", false), "silent, and still its own");
    svc(w).playReadings();
    await playing(w);
    assert.deepEqual(bedTurns(w), [false, true, false, true]);
    await W.advance(61_000);
    await until(() => state(w).status === "done", "the day's end");
    assert.deepEqual(bedNow(w), NO_BED, "let go of at the end");
    await svc(w).startReadings(dayOf(journey.id));
    await playing(w);
    assert.deepEqual(bedNow(w), under("gentle-piano", true));
    svc(w).stopReadings();
    assert.deepEqual(bedNow(w), NO_BED, "and when the listen is left");
  });

  await test("music: another sound chosen in the reader's settings is heard at once and Off is none; chosen while the voice is silent, another sound is the bed's at once and Off waits for the voice, so the bed that keeps the phone's sound while a listen is paused is not let go of; a voice that cannot be had has no music", async (w) => {
    const { journey } = await started(w);
    reader(w).getState().setMusic("soft-rain");
    assert.deepEqual(bedNow(w), under("soft-rain", true), "at once, under the voice");
    reader(w).getState().setMusic("off");
    assert.deepEqual(bedNow(w), under("off", true), "none");
    reader(w).getState().setMusic("morning-birds");
    assert.deepEqual(bedNow(w), under("morning-birds", true));
    svc(w).pauseReadings();
    reader(w).getState().setMusic("gentle-piano");
    assert.deepEqual(bedNow(w), under("gentle-piano", false), "another sound while paused");
    reader(w).getState().setMusic("off");
    assert.deepEqual(bedNow(w), under("gentle-piano", false), "Off while paused: as it was");
    svc(w).playReadings();
    await playing(w);
    assert.deepEqual(bedNow(w), under("off", true), "none, once the voice is heard");
    // The reader's other settings are not the bed's business.
    const calls = w.rig.bed.calls.length;
    reader(w).getState().setSpacing("relaxed");
    reader(w).getState().stepTextSize(1);
    assert.equal(w.rig.bed.calls.filter((call, at) => at >= calls && JSON.stringify(call) !== JSON.stringify(under("off", true))).length, 0);
    // No connection at the next part: the voice stops, and the music with it.
    reader(w).getState().setMusic("gentle-piano");
    svc(w).stopReadings();
    setOnline(w, false);
    await svc(w).startReadings(dayOf(journey.id, { day: 299 }));
    await until(() => state(w).status === "offline", "offline");
    assert.deepEqual(bedNow(w), under("gentle-piano", false));
  });

  await test("music: when one reading takes over from another that is being heard (a page turned in the Bible) the music is never asked off and plays on through the wait; a listen that begins any other way begins in silence; the reading player only ever asks that what plays for anyone else stops, never that its own bed does", async (w) => {
    await svc(w).startReadings(john(w, 3));
    await playing(w);
    assert.deepEqual(bedNow(w), under("gentle-piano", true), "a chapter of the Bible has it too");
    let release;
    w.server.state.gate = new Promise((resolve) => (release = resolve));
    await svc(w).startReadings(john(w, 4));
    await W.settle(5);
    assert.equal(state(w).status, "loading", "the next chapter is on its way");
    assert.deepEqual(bedNow(w), under("gentle-piano", true), "the music plays on");
    release();
    w.server.state.gate = null;
    await playing(w);
    assert.deepEqual([state(w).position, bedTurns(w)], [4, [false, true]], "and never went off");
    // Paused, then another chapter: a new listen, from silence.
    svc(w).pauseReadings();
    await svc(w).startReadings(john(w, 5));
    assert.equal(bedNow(w).on, false);
    await playing(w);
    assert.deepEqual(bedTurns(w), [false, true, false, true]);
    // A prayer that takes over from a reading being heard begins in silence too: its sound is not the reader's.
    w.server.state.guidedPrayers = { [KEY]: { version: OLD, moments: MOMENTS } };
    await svc(w).startPrayer(prayerOf());
    assert.equal(bedNow(w).on, false, "not before its first word");
    // Every start asked the bed's player the same thing: stop what plays for others, keep this player's own. So a bed that is paused goes
    // on from where it was (the owner's walk-through, 2026-12-29: after a pause the music began its loop again).
    assert.deepEqual([w.rig.bed.hardStops, [...new Set(w.rig.bed.stoppedFor)], w.rig.bed.ambientStops], [0, ["reading"], 4]);
  });

  await test("music: a sound chosen in the reader's settings while nothing is read aloud is heard for a few seconds at the music's own level, the playback mode first; Off ends it, and so does closing the settings, also before it began; while a listen is loaded nothing is previewed, because the bed itself follows the choice", async (w) => {
    svc(w).previewReadingMusic("soft-rain");
    assert.deepEqual(w.rig.bed.previews, [], "the mode first");
    await W.settle(4);
    assert.deepEqual(w.rig.bed.previews, [{ sound: "soft-rain", volume: 1 }]);
    assert.deepEqual(w.rig.audio.modes.map((mode) => [mode.playsInSilentMode, mode.allowsRecording]), [[true, false]]);
    svc(w).previewReadingMusic("off");
    assert.equal(w.rig.bed.previewStops, 1, "Off ends it");
    svc(w).stopReadingMusicPreview();
    assert.equal(w.rig.bed.previewStops, 2, "so do the settings closing");
    svc(w).previewReadingMusic("morning-birds");
    svc(w).stopReadingMusicPreview();
    await W.settle(4);
    assert.equal(w.rig.bed.previews.length, 1, "closed before it began: nothing is heard");
    await started(w);
    svc(w).previewReadingMusic("gentle-piano");
    svc(w).pauseReadings();
    svc(w).previewReadingMusic("soft-rain");
    await W.settle(4);
    assert.equal(w.rig.bed.previews.length, 1, "never while a listen is loaded");
    svc(w).stopReadings();
    svc(w).previewReadingMusic("gentle-piano");
    await W.settle(4);
    assert.deepEqual(w.rig.bed.previews.at(-1), { sound: "gentle-piano", volume: 1 }, "again once the listen is left");
  });
}

// ================================================================== the pure rules
async function pureChecks() {
  await test("pure: the day is heard from the first reading not yet read, a later one already ticked passed over (the whole day when all are read); the next part follows the reading's count and then the next reading; the last part and the reading after; a part's file is the translation, the plan, the day, the position and the part", async (w) => {
    const u = utils(w);
    const readings = [
      { position: 0, label: "A", read: true },
      { position: 1, label: "B", read: false },
      { position: 2, label: "C", read: false },
    ];
    assert.deepEqual(u.listeningOrder(readings), [1, 2]);
    assert.deepEqual(u.listeningOrder([...readings, { position: 3, label: "D", read: true }, { position: 4, label: "E", read: false }]), [1, 2, 4], "a later reading already ticked is passed over");
    assert.deepEqual(u.listeningOrder(readings.map((r) => ({ ...r, read: true }))), [0, 1, 2]);
    assert.deepEqual(u.listeningOrder([]), []);
    assert.deepEqual(u.readingsWithTicks([{ label: "A" }, { label: "B" }], [{ day: 3, position: 1 }, { day: 4, position: 0 }], 3), [
      { position: 0, label: "A", read: false },
      { position: 1, label: "B", read: true },
    ]);
    const audio = new Map([[1, { parts: 2, durations: new Map(), estimateMs: null, first: 1, beforeMs: 0 }]]);
    assert.deepEqual(u.nextPartToQueue([1, 2], [], audio), { position: 1, part: 1 }, "the first part of the first reading");
    assert.deepEqual(u.nextPartToQueue([1, 2], [{ position: 1, part: 1 }], audio), { position: 1, part: 2 }, "the reading's next part");
    assert.deepEqual(u.nextPartToQueue([1, 2], [{ position: 1, part: 1 }, { position: 1, part: 2 }], audio), { position: 2, part: 1 }, "then the next reading");
    assert.deepEqual(u.nextPartToQueue([1, 2], [{ position: 2, part: 1 }], audio), { position: 2, part: 2 }, "a count not known yet asks for the next part");
    assert.equal(u.nextPartToQueue([1, 2], [{ position: 2, part: 1 }], new Map([[2, { parts: 1, durations: new Map(), estimateMs: null, first: 1, beforeMs: 0 }]])), null, "the day's end");
    assert.equal(u.nextPartToQueue([], [], audio), null);
    assert.deepEqual(u.readingAfter([1, 2], 1), { position: 2, part: 1 });
    assert.equal(u.readingAfter([1, 2], 2), null);
    assert.equal(u.readingAfter([1, 2], 7), null);
    assert.equal(u.isLastPart({ position: 1, part: 2 }, audio), true);
    assert.equal(u.isLastPart({ position: 1, part: 1 }, audio), false);
    assert.equal(u.isLastPart({ position: 2, part: 1 }, audio), false, "not known is not last");
    assert.equal(u.partFileName("BSB", "balanced-1-year", 298, 1, 2), "BSB-balanced-1-year-298-1-2.wav");
    assert.equal(u.partFileName("KJV", "balanced-1-year", 298, 0, 1), "KJV-balanced-1-year-298-0-1.wav");
  });

  await test("pure: the time heard counts the parts before; a reading's length is the sum once every part is known, else the estimate and never under what is known; a moment falls in a part on the phone or at the end of the last; the speed cycles 0.8, 1, 1.2", async (w) => {
    const u = utils(w);
    const audio = { parts: 3, durations: new Map([[1, 30_000], [2, 20_000]]), estimateMs: 70_000, first: 1, beforeMs: 0 };
    assert.equal(u.timeHeardMs(audio, 1, 5_000), 5_000);
    assert.equal(u.timeHeardMs(audio, 2, 5_000), 35_000);
    assert.equal(u.timeHeardMs(audio, 3, 0), 50_000);
    assert.equal(u.timeHeardMs(audio, 1, -4), 0);
    assert.equal(u.readingLengthMs(audio), 70_000, "the estimate while a part is unknown");
    assert.equal(u.readingLengthMs({ ...audio, estimateMs: 40_000 }), 50_000, "never under what is known");
    assert.equal(u.readingLengthMs({ ...audio, durations: new Map([[1, 30_000], [2, 20_000], [3, 25_000]]) }), 75_000, "the sum once all are known");
    assert.equal(u.readingLengthMs({ parts: null, durations: new Map(), estimateMs: null, first: 1, beforeMs: 0 }), null);
    assert.equal(u.readingLengthMs({ parts: null, durations: new Map([[1, 30_000]]), estimateMs: null, first: 1, beforeMs: 0 }), 30_000);
    assert.deepEqual(u.partAt(audio, 10_000, 2), { part: 1, offsetMs: 10_000 });
    assert.deepEqual(u.partAt(audio, 30_000, 2), { part: 2, offsetMs: 0 });
    assert.deepEqual(u.partAt(audio, 45_000, 2), { part: 2, offsetMs: 15_000 });
    assert.deepEqual(u.partAt(audio, 100_000, 2), { part: 2, offsetMs: 20_000 }, "past the parts on the phone: the end of the last");
    assert.deepEqual(u.partAt(audio, 100_000, 1), { part: 1, offsetMs: 30_000 });
    assert.deepEqual(u.partAt(audio, 0, 0), { part: 1, offsetMs: 0 });
    assert.deepEqual([0.8, 1, 1.2].map(u.nextRate), [1, 1.2, 0.8]);
  });
}

// ================================================================== the player
async function playerChecks() {
  await test("start: the first part is asked for by its place in the plan alone and downloaded whole into the cache, one part is kept queued ahead and the next reading's first part fetched when the last part is queued, the other sounds are quieted, the playback mode is set, the playlist takes the lock screen with the reading's label and the plan's name, and the event says the voice alone", async (w) => {
    const { journey } = await started(w);
    await until(() => calls(w).length === 3, "three parts asked for");
    assert.deepEqual(calls(w), [partBody(0, 1), partBody(0, 2), partBody(1, 1)]);
    assert.deepEqual(live(w).sources.map((s) => s.uri), [partUri(0, 1), partUri(0, 2)]);
    await until(() => kept(w).length === 3, "three files kept");
    assert.deepEqual(kept(w), [`BSB-${PLAN}-${DAY_N}-0-1.wav`, `BSB-${PLAN}-${DAY_N}-0-2.wav`, `BSB-${PLAN}-${DAY_N}-1-1.wav`]);
    assert.ok(w.rig.fsCalls.downloads.every((d) => d.to.endsWith(".part") && d.options.idempotent === true), "downloaded to a .part file first");
    assert.deepEqual([w.rig.player.pauses, w.rig.bed.ambientStops, w.rig.bed.previewStops, w.scholarAudio.stops, w.rig.sample.stops], [1, 1, 1, 1, 1], "the other sounds quieted once");
    assert.equal(w.rig.audio.modes.length, 1);
    assert.equal(w.rig.audio.modes[0].allowsRecording, false);
    assert.equal(w.rig.audio.modes[0].shouldPlayInBackground, true);
    assert.equal(live(w).lockScreen.active, true);
    assert.deepEqual(live(w).lockScreen.metadata, { title: "Genesis 48", artist: `GraceHush • ${PLAN_NAME}` });
    assert.equal(live(w).lockScreen.options.seekForwardIntervalSeconds, 15);
    assert.equal(live(w).playbackRate, 1);
    const s = state(w);
    assert.deepEqual(
      [s.journeyId, s.day, s.planName, s.position, s.label, s.readingIndex, s.readingCount, s.part, s.parts, s.durationMs, s.status],
      [journey.id, DAY_N, PLAN_NAME, 0, "Genesis 48", 0, 2, 1, 2, 60_000, "playing"],
    );
    assert.deepEqual(w.analyticsCalls, [["reading_listen_started", { voice: "google" }]]);
    assert.deepEqual(await ticks(w, journey.id), []);
  });

  const lookedUp = [];
  await test("lock screen: the readings show the reading plans' hero in its square crop, added once it is ready, looked up once and kept when the next reading's words change", async (w) => {
    await started(w);
    await until(() => live(w).lockScreen.updates.length === 1, "the picture added");
    assert.deepEqual(live(w).lockScreen.metadata, { title: "Genesis 48", artist: `GraceHush • ${PLAN_NAME}`, artworkUrl: HERO_SQUARE_URL });
    await W.advance(30_000);
    await W.advance(10_000);
    await W.advance(20_000);
    await until(() => state(w).label === "Matthew 18", "the next reading");
    assert.deepEqual(live(w).lockScreen.updates.at(-1), { title: "Matthew 18", artist: `GraceHush • ${PLAN_NAME}`, artworkUrl: HERO_SQUARE_URL });
    assert.deepEqual(lookedUp, [HERO_SQUARE], "the square looked up once, and no other picture");
  }, {
    fakes: {
      "expo-asset": {
        Asset: {
          fromModule: (module) => {
            lookedUp.push(module);
            return { localUri: module === HERO_SQUARE ? HERO_SQUARE_URL : null, downloadAsync: async () => undefined };
          },
        },
      },
    },
  });

  await test("play: a reading heard to the end of its last part is ticked on the phone through the repository and the next plays on with the lock screen's words changed; the time heard and the length are the reading's; the day's last reading ends the day with one reading_day_completed, and play again starts the day over with no new request", async (w) => {
    const { journey } = await started(w);
    await W.advance(30_000);
    assert.equal(live(w).currentIndex, 1, "on the second part");
    assert.deepEqual([state(w).position, state(w).part, state(w).positionMs, state(w).durationMs], [0, 2, 30_000, 60_000]);
    assert.deepEqual(await ticks(w, journey.id), [], "not ticked before its last part ends");
    await W.advance(10_000);
    assert.equal(state(w).positionMs, 40_000, "the parts before plus the position in this one");
    await W.advance(20_000);
    await until(async () => (await ticks(w, journey.id)).length === 1, "the first reading ticked");
    assert.deepEqual(await ticks(w, journey.id), [0]);
    assert.deepEqual([state(w).position, state(w).label, state(w).readingIndex, state(w).part], [1, "Matthew 18", 1, 1]);
    assert.deepEqual(live(w).lockScreen.updates.at(-1), { title: "Matthew 18", artist: `GraceHush • ${PLAN_NAME}` });
    await until(() => calls(w).length === 4, "the second reading's second part asked for");
    assert.deepEqual(calls(w).at(-1), partBody(1, 2));
    assert.equal(w.analyticsCalls.length, 1, "no event until the day is complete");
    await W.advance(60_000);
    await until(async () => (await ticks(w, journey.id)).length === 2, "both readings ticked");
    await until(() => w.analyticsCalls.length === 2, "the day complete");
    assert.deepEqual(w.analyticsCalls[1], ["reading_day_completed", {}]);
    assert.deepEqual([state(w).status, state(w).positionMs, live(w).playing], ["done", 60_000, false]);
    assert.equal(live(w).calls.filter((c) => c === "play").length, 1, "played once, never again after the end");
    const old = live(w);
    svc(w).playReadings();
    await playing(w);
    assert.notEqual(live(w), old, "a new playlist for the new listen");
    assert.equal(old.released, true);
    assert.deepEqual([state(w).position, state(w).readingCount], [0, 2], "the whole day again");
    assert.equal(calls(w).length, 4, "every part is kept: no request");
  });

  await test("skip: next moves to the next reading's first part without ticking the one left; previous returns to the reading before and what was queued after it leaves, so the day goes on in order; a skipped reading is never ticked", async (w) => {
    const { journey } = await started(w);
    await W.advance(10_000);
    svc(w).nextReading();
    await until(() => state(w).position === 1 && live(w).currentIndex === 2, "on the second reading");
    assert.deepEqual([state(w).part, state(w).positionMs, state(w).label], [1, 0, "Matthew 18"]);
    assert.deepEqual(live(w).sources.slice(0, 3).map((s) => s.uri), [partUri(0, 1), partUri(0, 2), partUri(1, 1)]);
    assert.equal(calls(w).filter((c) => c.position === 1 && c.part === 1).length, 1, "the part fetched ahead needed no request");
    assert.deepEqual(await ticks(w, journey.id), [], "the reading left is not ticked");
    await W.advance(5_000);
    const skips = live(w).calls.filter((c) => c.startsWith("skipTo")).length;
    svc(w).previousReading();
    await until(() => state(w).position === 0 && live(w).currentIndex === 0, "back on the first reading");
    await until(() => live(w).sources.map((s) => s.uri).join() === [partUri(0, 1), partUri(0, 2)].join(), "its second part queued again");
    assert.equal(state(w).positionMs, 0);
    assert.equal(live(w).calls.filter((c) => c.startsWith("skipTo")).length, skips + 1);
    svc(w).previousReading();
    await W.settle(4);
    assert.equal(live(w).calls.filter((c) => c.startsWith("skipTo")).length, skips + 1, "nothing before the first reading");
    await W.advance(60_000);
    await until(async () => (await ticks(w, journey.id)).length === 1, "the first reading ticked after all");
    assert.deepEqual(await ticks(w, journey.id), [0]);
    assert.equal(state(w).position, 1, "the second reading plays on");
    await until(() => calls(w).length === 4, "its second part asked for");
    assert.equal(w.analyticsCalls.length, 1);
  });

  await test("seek: a moment within the reading moves among the parts on the phone with the time heard counting the parts before; a moment past them lands at the end of the last, and the reading ends from there", async (w) => {
    const { journey } = await started(w);
    await W.advance(5_000);
    svc(w).seekReadingTo(45_000);
    await until(() => live(w).currentIndex === 1 && live(w).currentTime === 15, "in the second part at fifteen seconds");
    assert.equal(state(w).positionMs, 45_000);
    assert.equal(live(w).playing, true);
    svc(w).seekReadingTo(100_000);
    await until(() => live(w).currentTime === 30, "at the end of the last part on the phone");
    assert.equal(state(w).positionMs, 60_000);
    await W.advance(500);
    await until(async () => (await ticks(w, journey.id)).length === 1, "the reading ticked");
    assert.equal(state(w).position, 1);
  });

  await test("speed: the rate is applied to the playlist at once, kept on the phone alone and used by the next listen", async (w) => {
    await started(w);
    svc(w).setReadingRate(1.2);
    assert.equal(live(w).playbackRate, 1.2);
    assert.equal(state(w).rate, 1.2);
    assert.deepEqual(store(w).persist.getOptions().partialize(state(w)), { rate: 1.2 }, "the speed alone is persisted");
    svc(w).stopReadings();
    assert.equal(state(w).rate, 1.2, "a stop keeps the speed");
    const { data: other } = await repo(w).startReadingJourney("traditional-order", DAY(2026, 1, 1));
    await svc(w).startReadings({ ...dayOf(other.id), planId: "traditional-order", planName: "Traditional order · 1 year" });
    await playing(w);
    assert.equal(live(w).playbackRate, 1.2);
  });

  await test("offline: with no connection and nothing on the phone the player says offline and plays when told to try again; the parts on the phone play with no request and the player says offline at the first part it does not have, then goes on when the connection returns", async (w) => {
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    const day = dayOf(journey.id);
    setOnline(w, false);
    await svc(w).startReadings(day);
    await until(() => state(w).status === "offline", "offline");
    assert.equal(calls(w).length, 0);
    assert.equal(live(w).calls.includes("play"), false);
    assert.equal(state(w).label, "Genesis 48");
    setOnline(w, true);
    svc(w).retryReadings();
    await playing(w);
    await until(() => calls(w).length === 3, "the parts asked for once online");
    svc(w).stopReadings();
    assert.equal(state(w).status, "idle");
    setOnline(w, false);
    await svc(w).startReadings(day);
    await playing(w);
    assert.equal(calls(w).length, 3, "the parts on the phone need no request");
    await W.advance(60_000);
    await until(async () => (await ticks(w, journey.id)).length === 1, "the first reading ticked offline");
    assert.equal(state(w).position, 1, "the second reading's first part, fetched ahead, plays");
    await W.advance(30_000);
    await until(() => state(w).status === "offline", "offline at the part the phone does not have");
    assert.deepEqual([state(w).position, state(w).part], [1, 1]);
    assert.equal(calls(w).length, 3);
    setOnline(w, true);
    svc(w).retryReadings();
    await playing(w);
    await until(() => calls(w).length === 4, "the missing part asked for");
    assert.deepEqual(calls(w).at(-1), partBody(1, 2));
    await W.advance(30_000);
    await until(() => state(w).status === "done", "the day done");
    assert.deepEqual(await ticks(w, journey.id), [0, 1]);
  });

  await test("offline, parts kept from an earlier listen (the app was reopened): they play with the count unknown and the reading is not ticked at its end; online again the server says there is no further part, so the reading is ticked and the day goes on", async (w) => {
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    w.rig.files.dirs.add(FOLDER.slice(0, -1));
    w.rig.files.put(partUri(0, 1), 50_000);
    w.rig.files.put(partUri(0, 2), 50_000);
    setOnline(w, false);
    await svc(w).startReadings(dayOf(journey.id));
    await playing(w);
    assert.equal(calls(w).length, 0);
    assert.deepEqual([state(w).parts, state(w).durationMs], [null, 30_000], "the count unknown, the length what the player measured");
    await W.advance(60_000);
    await until(() => state(w).status === "offline", "offline at the part after the ones on the phone");
    assert.deepEqual(await ticks(w, journey.id), [], "not ticked while the count is unknown");
    setOnline(w, true);
    svc(w).retryReadings();
    await until(async () => (await ticks(w, journey.id)).length === 1, "ticked once the server says the reading ended");
    assert.deepEqual(calls(w).slice(0, 2), [partBody(0, 3), partBody(1, 1)], "the part after, then the next reading");
    await playing(w);
    assert.equal(state(w).position, 1);
  });

  await test("failures: a server error says failed and Try again asks once more; the switch off says unavailable; a download that is not audio is failed and not kept; nothing is ticked and no event is sent", async (w) => {
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    w.server.state.functions["read-bible-audio"].push(() => W.fnError(500, "INTERNAL"));
    await svc(w).startReadings(dayOf(journey.id));
    await until(() => state(w).status === "failed", "failed");
    assert.equal(w.analyticsCalls.length, 0);
    svc(w).retryReadings();
    await playing(w);
    assert.equal(calls(w).length >= 2, true, "asked again");
    svc(w).stopReadings();
    w.server.state.functions["read-bible-audio"].push(() => W.fnError(503, "AUDIO_OFF"));
    await svc(w).startReadings(dayOf(journey.id, { day: 299 }));
    await until(() => state(w).status === "unavailable", "unavailable");
    assert.equal(live(w).calls.includes("play"), false);
    svc(w).stopReadings();
    // Too small to be audio, twice: the try and its retry after 1.5 s.
    w.rig.fsScript.downloads.push({ bytes: 100 }, { bytes: 100 });
    await svc(w).startReadings(dayOf(journey.id, { day: 300 }));
    await until(() => w.rig.fsCalls.downloads.filter((d) => d.to.includes(`-300-`)).length === 1, "the first try");
    await W.advance(1_500);
    await until(() => state(w).status === "failed", "failed on a download that is not audio");
    assert.equal(kept(w).length, 0, "nothing kept");
    assert.deepEqual(await repo(w).readTicks(journey.id), []);
    assert.deepEqual(w.analyticsCalls, [["reading_listen_started", { voice: "google" }]], "the one listen that played");
  });

  await test("a dropped download is tried again once more after 1.5 s, and no failure is shown before that", async (w) => {
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    w.rig.fsScript.downloads.push({ error: "The network connection was lost." });
    await svc(w).startReadings(dayOf(journey.id));
    await until(() => w.rig.fsCalls.downloads.length === 1, "the first download tried");
    await W.settle(10);
    assert.equal(state(w).status, "loading", "still preparing, no failure shown before the retry");
    assert.equal(w.rig.fsCalls.downloads.length, 1, "the retry waits");
    await W.advance(1_500);
    await playing(w);
    const first = w.rig.fsCalls.downloads.filter((d) => d.to === `${partUri(0, 1)}.part`);
    assert.equal(first.length, 2, "the first part was downloaded twice");
    assert.equal(calls(w).filter((c) => c.position === 0 && c.part === 1).length, 1, "the server was asked once");
    assert.equal(kept(w).includes(partUri(0, 1).slice(FOLDER.length)), true, "the part is kept");
  });

  await test("a part that fails while another plays is asked for again when the sound runs out, and failed only when that fails too", async (w) => {
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    // Part 1 arrives; part 2 fails twice (the try and its retry) while part 1 plays.
    w.rig.fsScript.downloads.push({}, { error: "lost" }, { error: "lost" });
    await svc(w).startReadings(dayOf(journey.id));
    await playing(w);
    await until(() => calls(w).filter((c) => c.position === 0 && c.part === 2).length === 1, "part 2 asked for");
    await W.advance(1_500);
    await W.settle(10);
    assert.equal(w.rig.fsScript.downloads.length, 0, "both tries of part 2 were used up");
    assert.equal(live(w).sources.length, 1, "part 2 was not queued");
    assert.equal(state(w).status, "playing", "nothing said while part 1 plays");
    await W.advance(30_000);
    await until(() => calls(w).filter((c) => c.position === 0 && c.part === 2).length === 2, "asked once more at the end");
    await playing(w);
    assert.equal(state(w).part, 2, "part 2 plays");
    assert.equal(live(w).sources.length >= 2, true, "part 2 queued");
    svc(w).stopReadings();
    // Another day: the ask at the end fails too (both tries), and only then the word is said.
    w.rig.fsScript.downloads.push({}, { error: "lost" }, { error: "lost" }, { error: "lost" }, { error: "lost" });
    await svc(w).startReadings(dayOf(journey.id, { day: 299 }));
    await playing(w);
    await until(() => calls(w).filter((c) => c.day === 299 && c.part === 2).length === 1, "part 2 of day 299 asked for");
    await W.advance(1_500);
    await W.settle(10);
    assert.equal(state(w).status, "playing", "nothing said while part 1 plays");
    await W.advance(30_000);
    await until(() => calls(w).filter((c) => c.day === 299 && c.part === 2).length === 2, "asked once more at the end");
    await W.advance(1_500);
    await until(() => state(w).status === "failed", "failed once the second ask fails too");
    assert.equal(w.rig.fsScript.downloads.length, 0, "every scripted try was used");
    assert.deepEqual(await repo(w).readTicks(journey.id), [], "nothing ticked: no reading played to its last part's end");
  });

  await test("one sound at a time: a devotional that starts, an ambient preview or a sample pauses the readings; play goes on and quiets the others again; a devotional's later reports pause nothing twice", async (w) => {
    await started(w);
    w.rig.devotionalPlays();
    await until(() => state(w).status === "paused", "paused by the devotional");
    assert.equal(live(w).playing, false);
    const pauses = live(w).calls.filter((c) => c === "pause").length;
    w.rig.devotionalPlays();
    w.rig.devotionalPlays();
    await W.settle(4);
    assert.equal(live(w).calls.filter((c) => c === "pause").length, pauses, "a report while paused pauses nothing");
    svc(w).playReadings();
    await playing(w);
    assert.equal(w.rig.player.pauses, 2, "the devotional is paused again");
    w.rig.previewStarts();
    await until(() => state(w).status === "paused", "paused by the preview");
    w.rig.bed.previewing = false;
    svc(w).playReadings();
    await playing(w);
    w.rig.sampleStarts();
    await until(() => state(w).status === "paused", "paused by the sample");
    svc(w).toggleReadings();
    await playing(w);
    svc(w).toggleReadings();
    await until(() => state(w).status === "paused", "paused by the person");
    assert.equal(w.analyticsCalls.length, 1, "a resume is no new event");
  });

  await test("a call that gets no answer is made once more after 1.5 s while online, with no failure shown before that; a kept part plays at once with no second ask", async (w) => {
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    const dropped = () => { throw new TypeError("Network request failed"); };
    w.server.state.functions["read-bible-audio"].push(dropped);
    await svc(w).startReadings(dayOf(journey.id));
    await until(() => calls(w).filter((c) => c.position === 0 && c.part === 1).length === 1, "the first ask");
    await W.settle(10);
    assert.equal(state(w).status, "loading", "still preparing: no failure shown before the second ask");
    assert.equal(calls(w).filter((c) => c.position === 0 && c.part === 1).length, 1, "the second ask waits");
    await W.advance(1_500);
    await playing(w);
    assert.equal(calls(w).filter((c) => c.position === 0 && c.part === 1).length, 2, "asked once more");
    await until(() => live(w).sources.length === 2, "the next part queued");
    svc(w).stopReadings();
    // Another day whose first part the phone holds: a call that gets no answer is not made again, the kept part plays at once.
    w.rig.files.put(`${FOLDER}BSB-${PLAN}-299-0-1.wav`, 50_000);
    w.server.state.functions["read-bible-audio"].push(dropped);
    await svc(w).startReadings(dayOf(journey.id, { day: 299 }));
    await playing(w);
    assert.equal(calls(w).filter((c) => c.day === 299 && c.position === 0 && c.part === 1).length, 1, "one ask, no wait");
    await W.advance(1_500);
    await W.settle(10);
    assert.equal(calls(w).filter((c) => c.day === 299 && c.position === 0 && c.part === 1).length, 1, "and no second ask after the wait");
    assert.equal(state(w).status, "playing");
  });

  await test("the lock screen follows the readings back: a devotional that took the card while they were paused gives it up when they play again, with the reading heard", async (w) => {
    await started(w);
    const lock = w.use("@/services/lockScreen");
    svc(w).nextReading();
    await until(() => state(w).label === "Matthew 18" && live(w).playing === true, "the next reading playing");
    // A devotional starts: the readings pause, and its player takes the card.
    w.rig.devotionalPlays();
    await until(() => state(w).status === "paused", "paused by the devotional");
    const devotional = { setActiveForLockScreen() {}, updateLockScreenMetadata() {}, clearLockScreenControls() {} };
    lock.activateLockScreen(devotional, { title: "Hope for Your Sister", subtitle: "GraceHush", scenes: [] });
    assert.equal(lock.ownsLockScreen(live(w)), false, "the devotional holds the card");
    svc(w).playReadings();
    await playing(w);
    assert.equal(lock.ownsLockScreen(live(w)), true, "the card is the readings' again");
    assert.deepEqual(live(w).lockScreen.metadata, { title: "Matthew 18", artist: `GraceHush • ${PLAN_NAME}` }, "with the reading heard");
    // Paused by the person and played again: the card is already theirs, so it is not set twice.
    svc(w).toggleReadings();
    await until(() => state(w).status === "paused", "paused by the person");
    svc(w).toggleReadings();
    await playing(w);
    assert.equal(lock.ownsLockScreen(live(w)), true);
  });

  await test("stop and sign-out: stop releases the playlist and its lock-screen card and keeps the files; another day's start lets the day before's files go; clearReadingAudio deletes them all; a part that arrives after a stop is dropped", async (w) => {
    const { day } = await started(w);
    const old = live(w);
    svc(w).stopReadings();
    assert.equal(state(w).status, "idle");
    assert.equal(old.released, true);
    assert.equal(old.lockScreen.cleared, 1);
    await until(() => kept(w).length === 3, "the files kept");
    await svc(w).startReadings({ ...day, day: 299 });
    await playing(w);
    assert.ok(kept(w).length >= 1 && kept(w).every((name) => name.startsWith(`BSB-${PLAN}-299-`)), `only the new day's files: ${kept(w).join(", ")}`);
    svc(w).stopReadings();
    await svc(w).clearReadingAudio();
    assert.deepEqual(kept(w), []);
    assert.equal(w.rig.files.dirs.has(FOLDER.slice(0, -1)), false);
    let release;
    w.server.state.gate = new Promise((resolve) => (release = resolve));
    await svc(w).startReadings(day);
    await W.settle(5);
    assert.equal(state(w).status, "loading");
    const waiting = live(w);
    svc(w).stopReadings();
    release();
    w.server.state.gate = null;
    await W.settle(30);
    assert.equal(state(w).status, "idle");
    assert.equal(waiting.calls.some((c) => c.startsWith("add")), false, "the late part never joined the released playlist");
  });

  await test("order: a later reading already ticked by hand is passed over and never asked for, and the day completes when the listen ticks the rest", async (w) => {
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    await repo(w).setReadingRead(journey.id, DAY_N, 0, true);
    await repo(w).setReadingRead(journey.id, DAY_N, 2, true);
    const readings = [
      { position: 0, label: "Genesis 48", read: true },
      { position: 1, label: "Genesis 49", read: false },
      { position: 2, label: "Matthew 18", read: true },
      { position: 3, label: "Matthew 19", read: false },
    ];
    await svc(w).startReadings(dayOf(journey.id, { readings }));
    await playing(w);
    assert.deepEqual([state(w).position, state(w).label, state(w).readingIndex, state(w).readingCount], [1, "Genesis 49", 0, 2]);
    await W.advance(60_000);
    await until(() => state(w).position === 3, "the next reading not ticked");
    assert.deepEqual(await ticks(w, journey.id), [0, 1, 2]);
    assert.equal(w.analyticsCalls.length, 1, "not complete yet");
    await W.advance(60_000);
    await until(() => state(w).status === "done", "done");
    assert.deepEqual(await ticks(w, journey.id), [0, 1, 2, 3]);
    assert.equal(calls(w).some((c) => c.position === 2), false, "the ticked reading is never asked for");
    assert.deepEqual(w.analyticsCalls.at(-1), ["reading_day_completed", {}]);
  });

  // Prompt 59: the dates the phone holds as days with the Bible (none is from before December 2026, so these checks have a later date).
  const IN_2027 = { now: Date.parse("2027-03-14T12:00:00Z") };
  const daysWith = (w) => w.use("@/db/bibleDays").listBibleDays();
  const madeOne = (w, what) => until(async () => (await daysWith(w)).length === 1, what);

  await test("the Bible itself (2026-12-28): a chapter is asked for by its book and number and never by a plan, in the person's translation; the chapter after it follows without a stop; its files are its own; nothing is ticked and no event is sent; a chapter heard to its end is a day with the Bible; the lock screen says the chapter and the translation", async (w) => {
    const { BIBLE_LISTEN, chapterHeard, chapterListen } = w.use("@/utils/bibleListen");
    const listen = chapterListen({ bookId: "JHN", chapter: 20 }, (chapter) => `John ${chapter}`, "Berean Standard Bible");
    assert.deepEqual([listen.planId, listen.journeyId, listen.day, listen.finished], [BIBLE_LISTEN, null, 43020, false]);
    assert.deepEqual(listen.readings, [{ position: 20, label: "John 20", read: false }, { position: 21, label: "John 21", read: false }], "to the end of its book");
    const asked = (chapter, part) => ({ chapter: { book: "JHN", chapter }, part, translation: "BSB" });
    await svc(w).startReadings(listen);
    await playing(w);
    await until(() => calls(w).length === 3, "the chapter's parts asked for, and the next chapter's first");
    assert.deepEqual(calls(w), [asked(20, 1), asked(20, 2), asked(21, 1)]);
    assert.deepEqual(live(w).lockScreen.metadata, { title: "John 20", artist: "GraceHush • Berean Standard Bible" });
    assert.deepEqual(chapterHeard(state(w)), { bookId: "JHN", chapter: 20 });
    assert.deepEqual(await daysWith(w), []);
    await W.advance(61_000);
    await until(() => state(w).position === 21 && state(w).status === "playing", "John 21, with no stop");
    assert.deepEqual(chapterHeard(state(w)), { bookId: "JHN", chapter: 21 });
    assert.deepEqual(await daysWith(w), ["2027-03-14"], "a chapter heard to its end");
    await until(() => kept(w).length === 4, "both chapters' parts on the phone");
    assert.deepEqual(calls(w).slice(2, 4), [asked(21, 1), asked(21, 2)]);
    assert.deepEqual(kept(w), [1, 2].flatMap((part) => [20, 21].map((chapter) => `BSB-bible-43020-${chapter}-${part}.wav`)).sort());
    await W.advance(61_000);
    await until(() => state(w).status === "done", "the end of the book");
    assert.equal(chapterHeard({ ...state(w) }).chapter, 21);
    assert.deepEqual(w.analyticsCalls, [], "no event says that anyone listens to the Bible");
    assert.deepEqual(await repo(w).readJourneys(), []);
    // Another chapter is another listen: the files of the one before go, and a plan's day takes its place as any day does.
    await svc(w).startReadings(chapterListen({ bookId: "PSA", chapter: 1 }, (chapter) => `Psalm ${chapter}`, "Berean Standard Bible"));
    await playing(w);
    assert.ok(calls(w).some((call) => call.chapter?.book === "PSA" && call.chapter.chapter === 1 && call.part === 1));
    await until(() => kept(w).length >= 2 && kept(w).every((name) => name.startsWith("BSB-bible-19001-")), "only the psalms' parts are kept");
  }, IN_2027);

  await test("the Bible itself: a listen says where it begins at once, before anything is awaited, playing or in silence, so a page that goes with it never thinks the person left it (2026-12-30); one begun in silence at a chapter's start quiets nothing and plays from its first word", async (w) => {
    const { chapterHeard } = w.use("@/utils/bibleListen");
    const said = () => [chapterHeard(state(w)), state(w).label, state(w).status];
    const first = svc(w).startReadings(john(w, 21));
    assert.deepEqual(said(), [{ bookId: "JHN", chapter: 21 }, "John 21", "loading"]);
    await first;
    await playing(w);
    const back = svc(w).startReadings(john(w, 20));
    assert.deepEqual(said(), [{ bookId: "JHN", chapter: 20 }, "John 20", "loading"], "over one that is heard");
    await back;
    await playing(w);
    svc(w).pauseReadings();
    const quiet = svc(w).startReadings(john(w, 19), { position: 19, part: 1, at: 0, before: 0, translation: "BSB", paused: true });
    assert.deepEqual(said(), [{ bookId: "JHN", chapter: 19 }, "John 19", "paused"], "in silence");
    await quiet;
    await until(() => state(w).durationMs !== null && live(w)?.sources.length > 0, "its sound is loaded");
    assert.deepEqual([state(w).status, state(w).positionMs, state(w).readingIndex, state(w).readingCount], ["paused", 0, 0, 3]);
    svc(w).playReadings();
    await playing(w);
    assert.deepEqual(chapterHeard(state(w)), { bookId: "JHN", chapter: 19 });
  }, IN_2027);

  await test("the Bible itself: the listen holds the open chapter and the ones after it, ten at most and never past its book; a chapter the book does not have is no listen; what a plan's day or a prayer plays is not the Bible's, and no plan is named as it is", async (w) => {
    const { BIBLE_LISTEN, chapterHeard, chapterListen, listenBook } = w.use("@/utils/bibleListen");
    const { BIBLE_LISTEN_CHAPTERS } = w.use("@/constants/app");
    const { planById } = w.use("@/constants/readingPlans");
    const label = (chapter) => `c${chapter}`;
    const positions = (bookId, chapter) => chapterListen({ bookId, chapter }, label, "x")?.readings.map((reading) => reading.position) ?? null;
    assert.equal(BIBLE_LISTEN_CHAPTERS, 10);
    assert.deepEqual(positions("PSA", 1), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(positions("PSA", 145), [145, 146, 147, 148, 149, 150]);
    assert.deepEqual(positions("JUD", 1), [1]);
    for (const [bookId, chapter] of [["JUD", 2], ["PSA", 0], ["PSA", 151], ["PSA", 1.5], ["XYZ", 1]]) assert.equal(positions(bookId, chapter), null, `${bookId} ${chapter}`);
    assert.deepEqual([chapterListen({ bookId: "GEN", chapter: 1 }, label, "x").day, chapterListen({ bookId: "REV", chapter: 22 }, label, "x").day], [1001, 66022]);
    assert.deepEqual([listenBook(1001), listenBook(66022), listenBook(999), listenBook(67001)], ["GEN", "REV", null, null]);
    assert.equal(chapterHeard({ planId: "balanced-1-year", day: 43020, position: 20 }), null);
    assert.equal(chapterHeard({ planId: null, day: null, position: 2 }), null);
    assert.equal(planById(BIBLE_LISTEN), null);
  }, { signIn: false });
  await test("the day with the Bible (prompt 59): a reading heard to its own end makes it, one skipped or stopped does not", async (w) => {
    await started(w);
    await svc(w).nextReading();
    await W.advance(5_000);
    svc(w).pauseReadings();
    await W.advance(120_000);
    svc(w).stopReadings();
    await W.advance(120_000);
    assert.deepEqual(await daysWith(w), []);
    await svc(w).startReadings(dayOf((await repo(w).readJourneys())[0].id));
    await playing(w);
    await W.advance(61_000);
    await madeOne(w, "heard to its end");
    assert.deepEqual(await daysWith(w), ["2027-03-14"]);
  }, IN_2027);
  await test("the day with the Bible: a finished plan's reading and one read before make it too, though they tick nothing", async (w) => {
    await started(w, { finished: true });
    await W.advance(61_000);
    await madeOne(w, "a finished plan");
    await w.use("@/db/database").getDb().runAsync("DELETE FROM bible_days");
    const [journey] = await repo(w).readJourneys();
    const read = [{ position: 0, label: "Genesis 48", read: true }, { position: 1, label: "Matthew 18", read: true }];
    await svc(w).startReadings(dayOf(journey.id, { readings: read }));
    await playing(w);
    await W.advance(61_000);
    await madeOne(w, "heard again");
    assert.deepEqual(await repo(w).readTicks(journey.id), []);
  }, IN_2027);

  await test("finished plan: the day plays and nothing is ticked, with no completion", async (w) => {
    const { journey } = await started(w, { finished: true });
    await W.advance(120_000);
    await until(() => state(w).status === "done", "done");
    assert.deepEqual(await repo(w).readTicks(journey.id), []);
    assert.deepEqual(w.analyticsCalls, [["reading_listen_started", { voice: "google" }]]);
  });

  await test("a plan not started (2026-12-26): its day plays to its end, and nothing is ticked, kept or completed; it is a day with the Bible; the same day of another plan is another listen", async (w) => {
    await svc(w).startReadings(dayOf(null));
    await playing(w);
    assert.deepEqual([state(w).planId, state(w).journeyId, state(w).day], [PLAN, null, DAY_N]);
    await W.advance(120_000);
    await until(() => state(w).status === "done", "done");
    await madeOne(w, "heard to its end");
    assert.deepEqual(await repo(w).readJourneys(), []);
    assert.equal(await repo(w).countPendingReadingChanges(), 1, "the day with the Bible alone waits to be sent");
    assert.deepEqual(w.analyticsCalls, [["reading_listen_started", { voice: "google" }]]);
    await svc(w).startReadings(dayOf(null));
    await playing(w);
    await W.advance(5_000);
    await svc(w).startReadings(dayOf(null, { planId: "traditional-order", planName: "Traditional order · 1 year" }));
    assert.deepEqual([state(w).planId, state(w).positionMs, state(w).status], ["traditional-order", 0, "loading"], "from its own beginning");
  }, IN_2027);

  await test("a plan started while its day is heard (2026-12-26): the listen goes on without a break, and from there on a reading heard to its end is ticked on the journey; one heard before is the person's to mark; no other listen is touched", async (w) => {
    await svc(w).startReadings(dayOf(null));
    await playing(w);
    await until(() => live(w).sources.length === 2, "one part queued ahead");
    await W.advance(61_000);
    await until(() => state(w).position === 1 && state(w).status === "playing", "the second reading");
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    const asked = calls(w).length;
    svc(w).hearAsJourney("traditional-order", "9f9f9f9f-9f9f-4f9f-8f9f-9f9f9f9f9f9f");
    assert.equal(state(w).journeyId, null, "another plan's start is not this listen's");
    svc(w).hearAsJourney(PLAN, journey.id);
    svc(w).hearAsJourney(PLAN, "9f9f9f9f-9f9f-4f9f-8f9f-9f9f9f9f9f9f");
    assert.deepEqual([state(w).journeyId, state(w).status, state(w).position], [journey.id, "playing", 1], "the voice never stopped");
    // The day's own play button plays this same listen on.
    await svc(w).startReadings(dayOf(journey.id));
    assert.equal(state(w).position, 1);
    await W.advance(61_000);
    await until(async () => (await ticks(w, journey.id)).length > 0, "its tick");
    await until(() => state(w).status === "done", "done");
    assert.deepEqual(await ticks(w, journey.id), [1]);
    assert.equal(calls(w).length, asked, "nothing is asked for twice");
    assert.deepEqual(w.analyticsCalls, [["reading_listen_started", { voice: "google" }]], "the day is not complete");
    // A journey's listen belongs to it.
    await svc(w).startReadings(dayOf(journey.id));
    await playing(w);
    svc(w).hearAsJourney(PLAN, "9f9f9f9f-9f9f-4f9f-8f9f-9f9f9f9f9f9f");
    assert.equal(state(w).journeyId, journey.id);
  });

  await test("the finish (prompt 49): the reading heard to its end that completes the plan's last day sends reading_day_completed, then reading_plan_finished with the plan's order and pace, once, and the plan is finished on the phone", async (w) => {
    await repo(w).loadPlanFile(PLAN);
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    // Every other day of the year read, laid down in the phone's database: nothing queued, no event.
    const readingDb = w.use("@/db/readingDb");
    for (let day = 1; day <= 365; day += 1) {
      if (day === DAY_N) continue;
      for (const position of [0, 1]) await readingDb.putTick({ journeyId: journey.id, day, position, readAt: "2026-10-24T12:00:00.000Z" });
    }
    await svc(w).startReadings(dayOf(journey.id));
    await playing(w);
    await W.advance(60_000);
    await until(() => state(w).position === 1, "the second reading");
    assert.equal(w.analyticsCalls.length, 1, "nothing until the day is complete");
    await W.advance(60_000);
    await until(() => state(w).status === "done", "done");
    await until(() => w.analyticsCalls.length === 3, "the day, then the plan");
    assert.deepEqual(w.analyticsCalls, [
      ["reading_listen_started", { voice: "google" }],
      ["reading_day_completed", {}],
      ["reading_plan_finished", { arrangement: "balanced", span: "1_year" }],
    ]);
    assert.notEqual((await repo(w).readJourney(journey.id)).finishedAt, null);
    await W.settle(10);
    assert.equal(w.analyticsCalls.length, 3, "once");
  });

  // Prompt 54: from the card's own play button to the lock screen, on the last day of a plan of five.
  await test("a short plan: the lock screen, which anyone can see, says the passage and the day of the plan, never what the plan is about; its readings are ticked as they are heard, and the finish says only that it was a short one", async (w) => {
    const hooks = w.use("@/hooks/useReadingPlans");
    const { copy } = w.use("@/constants/copy");
    const file = await repo(w).loadPlanFile("short-06");
    const { data: journey } = await repo(w).startReadingJourney("short-06", DAY(2026, 10, 20));
    const readingDb = w.use("@/db/readingDb");
    for (const day of file.data.days.slice(0, 4)) {
      for (const position of day.readings.keys()) await readingDb.putTick({ journeyId: journey.id, day: day.day, position, readAt: "2026-10-24T12:00:00.000Z" });
    }
    const view = hooks.viewOf(journey, await repo(w).readTicks(journey.id), { status: "ready", file: file.data }, DAY(2026, 10, 25));
    hooks.listenToDay(view, 5);
    await playing(w);
    assert.deepEqual(live(w).lockScreen.metadata, { title: "Psalm 5", artist: "GraceHush • Day 5 of 5" });
    assert.deepEqual(calls(w)[0], { planId: "short-06", day: 5, position: 0, part: 1, translation: "BSB" });
    await W.advance(60_000);
    await until(() => state(w).position === 1, "the second reading");
    assert.deepEqual([live(w).lockScreen.updates.at(-1).title, live(w).lockScreen.updates.at(-1).artist], ["Matthew 5:1-2", "GraceHush • Day 5 of 5"]);
    await W.advance(60_000);
    await until(() => state(w).status === "done", "done");
    await until(() => w.analyticsCalls.length === 3, "the day, then the plan");
    assert.deepEqual(w.analyticsCalls.slice(1), [["reading_day_completed", {}], ["reading_plan_finished", { arrangement: "short", span: "days" }]]);
    assert.notEqual((await repo(w).readJourney(journey.id)).finishedAt, null);
    const shown = JSON.stringify([live(w)?.lockScreen, w.rig.audio, w.analyticsCalls, calls(w)]);
    for (const word of [copy.reading.find.plans["short-06"].title, "made-up title"]) assert.ok(!shown.includes(word), word);
  });

  // Prompt 43b: the narrators' recordings are gone, and a listen is read in the person's translation.
  await test("prompt 43b: a listen asks every part in the person's translation and keeps each under the one served; the day's parts in another translation stay, a part named before 1.6 goes", async (w) => {
    chooseTranslation(w, "KJV");
    w.use("@/store/bibleStore").useBibleStore.getState().setOffered(["BSB", "KJV", "WEB", "ASV"]);
    w.rig.files.dirs.add(FOLDER.slice(0, -1));
    w.rig.files.put(`${FOLDER}${PLAN}-${DAY_N}-0-1.wav`, 50_000);
    w.rig.files.put(partUri(1, 1), 50_000);
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    await svc(w).startReadings(dayOf(journey.id));
    await playing(w);
    await until(() => live(w).sources.length === 2, "one part queued ahead");
    assert.deepEqual(calls(w).slice(0, 2), [partBody(0, 1, "KJV"), partBody(0, 2, "KJV")]);
    assert.deepEqual(live(w).sources.map((s) => s.uri), [partUri(0, 1, "KJV"), partUri(0, 2, "KJV")]);
    assert.ok(!kept(w).includes(`${PLAN}-${DAY_N}-0-1.wav`), "a part named before 1.6 went");
    assert.ok(kept(w).includes(`BSB-${PLAN}-${DAY_N}-1-1.wav`), "the day's BSB part stays");
    await until(() => calls(w).length === 3, "the next reading fetched ahead");
    assert.deepEqual(calls(w)[2], partBody(1, 1, "KJV"), "the BSB's part is not this listen's");
    assert.deepEqual(w.analyticsCalls, [["reading_listen_started", { voice: "google" }]]);
  });

  await test("prompt 43b: with the server's switch off a listen in another translation is read in the BSB, kept as the BSB's, and a kept BSB part plays offline", async (w) => {
    chooseTranslation(w, "KJV");
    w.server.state.bibleTranslations = ["BSB"];
    const { data: journey } = await repo(w).startReadingJourney(PLAN, DAY(2026, 1, 1));
    await svc(w).startReadings(dayOf(journey.id));
    await playing(w);
    await until(() => live(w).sources.length === 2, "one part queued ahead");
    assert.deepEqual(calls(w).slice(0, 2), [partBody(0, 1, "KJV"), partBody(0, 2, "KJV")], "the setting is sent; the server decides");
    assert.deepEqual(live(w).sources.map((s) => s.uri), [partUri(0, 1), partUri(0, 2)], "kept under the BSB, the one served");
    svc(w).stopReadings();
    setOnline(w, false);
    const asked = calls(w).length;
    await svc(w).startReadings(dayOf(journey.id));
    await playing(w);
    assert.equal(live(w).sources[0].uri, partUri(0, 1), "the BSB part kept plays offline");
    assert.equal(calls(w).length, asked, "offline, nothing is asked");
  });
}

// ================================================================== the guided prayer of the day (prompt 58)
// The words are made up here. A spoken part is ten seconds, as the fake server says, and a silence is as long as the file the app wrote.
const PLACE = { book: "PSA", chapter: 46, first: 10, last: 10 };
const KEY = "PSA-46-10-10";
const [OLD, NEW] = ["aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"];
const say = (part) => ({ kind: "words", part, text: `Made-up words ${part}.` });
const quiet = (ms) => ({ kind: "quiet", ms });
const MOMENTS = [
  say(1), quiet(1_000), { kind: "verse", part: 2 }, quiet(1_500), say(3), quiet(20_000),
  say(4), quiet(20_000), say(5), quiet(30_000), say(6), quiet(2_000),
];
const CLOSING = 10;
const prayerOf = (version = OLD) => ({ prayer: PLACE, date: "2026-12-24", reference: "Psalm 46:10", version, moments: MOMENTS });
const putPrayer = (w, version = OLD) => void (w.server.state.guidedPrayers = { [KEY]: { version, moments: MOMENTS } });
const partName = (part, version = OLD) => (part === 2 ? `BSB-${KEY}.wav` : `${KEY}-${version}-${part}.wav`);
const inPrayerFolder = (uri) => uri.slice(PRAYER_FOLDER.length);
const keptOfPrayer = (w) => [...w.rig.files.files.keys()].filter((uri) => uri.startsWith(PRAYER_FOLDER)).map(inPrayerFolder).sort();
const toCome = (w) => live(w).sources.slice(live(w).currentIndex).map((source) => inPrayerFolder(source.uri));
const events = (w) => w.analyticsCalls.map(([name]) => name);
const chooseSound = (w, ambientSound, ambientVolume) => {
  chooseTranslation(w, "BSB");
  const prefs = w.use("@/store/profilePrefsStore").useProfilePrefsStore;
  prefs.getState().saveSnapshot("user_a", { ...prefs.getState().byUser.user_a.server, ambientSound, ambientVolume });
};
// Whether the sound was asked for under the voice, each change once.
const bedTurns = (w) => w.rig.bed.calls.filter((call) => call.owner === "reading").map((call) => call.on).filter((on, index, all) => on !== all[index - 1]);

// The prayer started, its opening playing and the whole of it queued.
async function prayed(w, version = OLD) {
  await svc(w).startPrayer(prayerOf(version));
  await playing(w);
  await until(() => live(w).sources.length === MOMENTS.length, "the whole prayer queued");
}
const heardAt = (w, position, what) => until(() => state(w).position === position && state(w).status === "playing", what);

async function prayerChecks() {
  await test("prayer: every moment is heard in its order by itself, each silence its whole length, and the whole is queued while the opening plays; two events that say nothing, no tick, and no plan's screen takes it for its own", async (w) => {
    putPrayer(w);
    const began = [];
    store(w).subscribe(({ position, status }) => {
      const now = status === "playing" ? position : status;
      if (began.at(-1)?.now !== now) began.push({ now, at: W.clock.now });
    });
    await prayed(w);
    assert.equal(state(w).position, 0, "still the opening");
    const { prayer, journeyId, day, planName, label } = state(w);
    assert.deepEqual([prayer, journeyId, day, planName, label], [KEY, null, null, "", ""]);
    assert.deepEqual(events(w), ["guided_prayer_started"]);
    await W.advance(160_000);
    const order = began.slice(began.findIndex(({ now }) => now === 0));
    assert.deepEqual(order.map(({ now }) => now), [...MOMENTS.keys(), "done"]);
    MOMENTS.forEach((moment, index) => {
      const lasted = order[index + 1].at - order[index].at;
      const whole = moment.kind === "quiet" ? moment.ms : W.PRAYER_PART_MS;
      assert.ok(Math.abs(lasted - whole) <= 250, `moment ${index} lasted ${lasted} ms, not ${whole}`);
    });
    assert.deepEqual(w.analyticsCalls, [["guided_prayer_started", {}], ["guided_prayer_finished", {}]]);
    assert.equal(live(w).playing, false);
  });

  await test("prayer: each part is asked for by its passage, the version of the words and its number, once; ours are kept by the words they say, the verse by its translation, and a silence once, all zeros", async (w) => {
    putPrayer(w);
    chooseTranslation(w, "KJV");
    await prayed(w);
    assert.deepEqual(calls(w), [1, 2, 3, 4, 5, 6].map((part) => ({ guidedPrayer: PLACE, version: OLD, part, translation: "KJV" })));
    const silences = [1_000, 1_500, 2_000, 20_000, 30_000].map((ms) => `quiet-${ms}.wav`);
    const parts = [1, 3, 4, 5, 6].map((part) => partName(part));
    assert.deepEqual(keptOfPrayer(w), [`KJV-${KEY}.wav`, ...parts, ...silences].sort());
    for (const name of silences) {
      const { bytes } = w.rig.files.files.get(PRAYER_FOLDER + name);
      assert.ok(bytes.subarray(44).equals(Buffer.alloc(bytes.length - 44)), `${name} holds a sound`);
    }
    assert.ok(w.rig.fsCalls.downloads.every((one) => one.to.startsWith(PRAYER_FOLDER) && one.to.endsWith(".part")), "downloaded whole, then moved");
  });

  await test("prayer: next goes to the next moment the screen shows, out of a silence too, and stops at the closing; previous returns to the last words spoken; what follows is queued again in order and nothing is asked twice", async (w) => {
    putPrayer(w);
    await prayed(w);
    svc(w).previousInPrayer();
    await W.settle(4);
    assert.equal(state(w).position, 0, "nothing before the opening");
    for (const [position, what] of [[2, "the verse"], [4, "the first invitation"], [5, "its silence"]]) {
      svc(w).nextInPrayer();
      await heardAt(w, position, what);
    }
    await W.advance(3_000);
    svc(w).nextInPrayer();
    await heardAt(w, 6, "out of the silence");
    svc(w).previousInPrayer();
    await heardAt(w, 4, "back over the silence to the first invitation");
    const rest = [partName(3), "quiet-20000.wav", partName(4), "quiet-20000.wav", partName(5), "quiet-30000.wav", partName(6), "quiet-2000.wav"];
    await until(() => JSON.stringify(toCome(w)) === JSON.stringify(rest), "the rest queued again in order");
    assert.equal(calls(w).length, 6, "nothing asked for again");
    await W.advance(W.PRAYER_PART_MS + 500);
    assert.equal(state(w).position, 5, "and it goes on by itself");
    svc(w).previousInPrayer();
    await heardAt(w, 4, "from a silence, the words before it");
    for (const position of [5, 6, 7, 8, 9, CLOSING]) {
      svc(w).nextInPrayer();
      await heardAt(w, position, `moment ${position}`);
    }
    svc(w).nextInPrayer();
    await W.settle(10);
    assert.equal(state(w).position, CLOSING, "nothing after the closing");
    await W.advance(13_000);
    assert.equal(state(w).status, "done");
  });

  await test("prayer: a pause in a silence keeps its place, the person's and the system's, and a start from the lock screen goes on", async (w) => {
    putPrayer(w);
    await prayed(w);
    for (const position of [2, 4, 5]) {
      svc(w).nextInPrayer();
      await heardAt(w, position, "on to the silence");
    }
    await W.advance(5_000);
    const { positionMs } = state(w);
    assert.ok(positionMs >= 4_500, "five seconds of it heard");
    svc(w).pauseReadings();
    await W.advance(60_000);
    assert.deepEqual([state(w).status, state(w).position, state(w).positionMs], ["paused", 5, positionMs]);
    svc(w).playReadings();
    await playing(w);
    live(w).pause();
    await W.settle(4);
    assert.equal(state(w).status, "paused", "a call's stop is followed");
    live(w).play();
    await W.settle(4);
    assert.equal(state(w).status, "playing", "and its end");
    await W.advance(20_000 - positionMs - 500);
    assert.equal(state(w).position, 5, "the silence is as long as it was");
    await W.advance(1_000);
    assert.equal(state(w).position, 6);
  });

  await test("prayer: one voice at a time: it quiets the others as it starts, and ends a day's readings; a devotional, a preview or a sample pauses it; the day's readings take the player from it", async (w) => {
    putPrayer(w);
    const { day } = await started(w);
    const readings = live(w);
    const quieted = [w.rig.player.pauses, w.rig.bed.ambientStops, w.rig.bed.previewStops, w.scholarAudio.stops, w.rig.sample.stops];
    await prayed(w);
    assert.equal(readings.released, true, "the readings are over");
    const now = [w.rig.player.pauses, w.rig.bed.ambientStops, w.rig.bed.previewStops, w.scholarAudio.stops, w.rig.sample.stops];
    assert.deepEqual(now, quieted.map((times) => times + 1), "a devotional, the bed, a preview, Scholar's Listen and a sample");
    for (const start of ["devotionalPlays", "previewStarts", "sampleStarts"]) {
      w.rig[start]();
      await until(() => state(w).status === "paused", `paused by ${start}`);
      assert.equal(live(w).playing, false);
      Object.assign(w.rig, { player: Object.assign(w.rig.player, { status: "paused" }) });
      w.rig.bed.previewing = false;
      w.rig.sample.playing = false;
      svc(w).playReadings();
      await playing(w);
    }
    assert.deepEqual(kept(w).length, 3, "the day's parts stay on the phone");
    const prayer = live(w);
    await svc(w).startReadings(day);
    await playing(w);
    assert.equal(prayer.released, true);
    assert.deepEqual([state(w).prayer, state(w).day, state(w).label], [null, DAY_N, "Genesis 48"]);
    assert.ok(keptOfPrayer(w).length > 0, "and the prayer's stay");
  });

  await test("prayer: always at 1x, whatever speed the readings were given before or while it plays; the readings keep theirs", async (w) => {
    putPrayer(w);
    svc(w).setReadingRate(1.2);
    await prayed(w);
    assert.equal(live(w).playbackRate, 1);
    svc(w).setReadingRate(0.8);
    assert.equal(live(w).playbackRate, 1);
    svc(w).pauseReadings();
    svc(w).playReadings();
    await playing(w);
    assert.equal(live(w).playbackRate, 1);
    await started(w);
    assert.equal(live(w).playbackRate, 0.8);
  });

  await test("prayer: a second listen asks about each part and downloads nothing; offline the whole of it plays from the phone with no request, and the queue ends at its twelve moments", async (w) => {
    putPrayer(w);
    await prayed(w);
    svc(w).stopReadings();
    await prayed(w);
    assert.equal(calls(w).length, 12, "the server's word on every part again");
    assert.equal(w.rig.fsCalls.downloads.length, 6, "and no part downloaded twice");
    svc(w).stopReadings();
    setOnline(w, false);
    await prayed(w);
    await W.advance(5_000);
    assert.equal(live(w).sources.length, MOMENTS.length, "twelve, never the same file again");
    await W.advance(155_000);
    assert.equal(state(w).status, "done");
    assert.equal(live(w).sources.length, MOMENTS.length);
    assert.equal(calls(w).length, 12, "offline nothing is asked");
    assert.deepEqual(events(w).slice(-2), ["guided_prayer_started", "guided_prayer_finished"]);
  });

  await test("prayer: offline with nothing on the phone it says so at once; with a part missing it plays up to there, says so, and goes on from there once online", async (w) => {
    putPrayer(w);
    setOnline(w, false);
    await svc(w).startPrayer(prayerOf());
    await until(() => state(w).status === "offline", "offline at once");
    assert.deepEqual(w.analyticsCalls, []);
    setOnline(w, true);
    svc(w).retryReadings();
    await playing(w);
    await until(() => live(w).sources.length === MOMENTS.length, "the whole prayer queued");
    svc(w).stopReadings();
    w.rig.files.files.delete(PRAYER_FOLDER + partName(4));
    setOnline(w, false);
    await svc(w).startPrayer(prayerOf());
    await playing(w);
    await W.advance(53_000);
    await until(() => state(w).status === "offline", "offline at the missing part");
    assert.equal(state(w).position, 5, "after the silence before it");
    setOnline(w, true);
    svc(w).retryReadings();
    await heardAt(w, 6, "the missing part, once online");
    await until(() => live(w).sources.length === MOMENTS.length, "and the rest behind it");
  });

  await test("prayer: corrected, taken away or switched off since: the server's word on the first part ends it before a sound, and the phone lets go of the words and the parts; the new words play", async (w) => {
    putPrayer(w);
    const service = w.use("@/services/guidedPrayer");
    await service.lookForPrayer(PLACE);
    await prayed(w);
    svc(w).stopReadings();
    const goneBefore = async (change, version, what) => {
      change();
      await svc(w).startPrayer(prayerOf(version));
      await until(() => state(w).status === "unavailable", what);
      assert.equal(live(w).sources.length, 0, `${what}: not a word of it is played from the phone`);
      assert.equal(service.knownPrayer(PLACE), null, `${what}: the words are let go of`);
      assert.deepEqual(keptOfPrayer(w), [], `${what}: and the parts`);
    };
    await goneBefore(() => putPrayer(w, NEW), OLD, "corrected");
    await service.lookForPrayer(PLACE);
    assert.equal(service.knownPrayer(PLACE).version, NEW, "asked anew");
    await prayed(w, NEW);
    assert.ok(keptOfPrayer(w).includes(partName(1, NEW)));
    svc(w).stopReadings();
    await goneBefore(() => void (w.server.state.guidedPrayers = {}), NEW, "taken away");
    putPrayer(w, NEW);
    await prayed(w, NEW);
    svc(w).stopReadings();
    await goneBefore(() => void (w.server.state.guidedPrayerOff = true), NEW, "switched off");
    assert.equal(events(w).length, 3, "one for each listen that was heard");
  });

  await test("prayer: a part that is late: the voice waits while the sound under it goes on, then goes on by itself; one that cannot be had is said only when it is due, and asked for again", async (w) => {
    putPrayer(w);
    chooseSound(w, "gentle-piano", 0.7);
    // The fourth part takes a minute: its place comes after fifty-two seconds and a half.
    w.rig.fsScript.downloads.push({}, {}, {}, { ms: 60_000 });
    await svc(w).startPrayer(prayerOf());
    await playing(w);
    await W.advance(53_000);
    assert.deepEqual([state(w).status, state(w).position], ["loading", 5], "waiting after the first silence");
    assert.deepEqual(bedTurns(w), [false, true], "the sound goes on");
    await W.advance(8_000);
    await heardAt(w, 6, "it goes on by itself");
    assert.deepEqual(bedTurns(w), [false, true]);
    svc(w).stopReadings();
    w.rig.files.files.clear();
    w.server.state.forceResponse = ({ body }) => (body?.part === 4 ? W.fnError(500, "INTERNAL") : undefined);
    await svc(w).startPrayer(prayerOf());
    await playing(w);
    await W.advance(50_000);
    assert.equal(state(w).status, "playing", "nothing is said while there is something to hear");
    await W.advance(3_000);
    await until(() => state(w).status === "failed", "said when it is due");
    assert.deepEqual(bedTurns(w).at(-1), false, "and the sound goes");
    w.server.state.forceResponse = null;
    svc(w).retryReadings();
    await heardAt(w, 6, "asked for again");
  });

  await test("prayer: the sound under it is the person's own, from the first word heard through every silence and the verse; it goes while paused, at the end and when the prayer is left; a day's readings after it have the reader's music, never the prayer's", async (w) => {
    putPrayer(w);
    chooseSound(w, "gentle-piano", 0.7);
    await svc(w).startPrayer(prayerOf());
    assert.deepEqual(bedTurns(w), [false], "not before the voice");
    await playing(w);
    await until(() => live(w).sources.length === MOMENTS.length, "queued");
    assert.deepEqual(w.rig.bed.calls.at(-1), { owner: "reading", sound: "gentle-piano", volume: 0.7, on: true });
    await W.advance(80_000);
    assert.deepEqual(bedTurns(w), [false, true], "through the verse and the silences");
    w.rig.bed.remote.reading("pause");
    assert.equal(state(w).status, "paused", "a stop that reached the sound is the prayer's");
    assert.deepEqual(w.rig.bed.calls.at(-1), { owner: "reading", sound: "gentle-piano", volume: 0.7, on: false }, "off, and still its own");
    w.rig.bed.remote.reading("play");
    await playing(w);
    assert.deepEqual(bedTurns(w), [false, true, false, true], "and so is a start");
    await W.advance(80_000);
    assert.equal(state(w).status, "done");
    const gone = { owner: "reading", sound: "off", volume: 0, on: false };
    assert.deepEqual(w.rig.bed.calls.at(-1), gone, "let go of at the end");
    await prayed(w);
    svc(w).stopReadings();
    assert.deepEqual(w.rig.bed.calls.at(-1), gone, "and when the prayer is left");
    reader(w).getState().setMusic("morning-birds");
    await started(w);
    assert.deepEqual(w.rig.bed.calls.at(-1), { owner: "reading", sound: "morning-birds", volume: 1, on: true }, "the reader's own sound at its own level");
  });

  const pictures = [];
  await test("prayer: the lock screen says the guided prayer and its reference on the date's scene, from its first word to its last, never the date or a word of it; it comes back after a devotional and goes when the prayer is left", async (w) => {
    putPrayer(w);
    await prayed(w);
    const scene = SCENE_SQUARES[w.use("@/utils/verseOfDay").dayOfYear("2026-12-24") % SCENE_SQUARES.length];
    const card = { title: "Guided prayer", artist: "GraceHush • Psalm 46:10", artworkUrl: `file:///assets/${scene}.jpg` };
    await until(() => live(w).lockScreen.updates.length === 1, "the picture added");
    assert.deepEqual(live(w).lockScreen.metadata, card);
    assert.deepEqual(pictures, [scene]);
    await W.advance(120_000);
    assert.equal(live(w).lockScreen.updates.length, 1, "one card, whatever is heard");
    const lock = w.use("@/services/lockScreen");
    w.rig.devotionalPlays();
    const devotional = { setActiveForLockScreen() {}, updateLockScreenMetadata() {}, clearLockScreenControls() {} };
    lock.activateLockScreen(devotional, { title: "Hope for Your Sister", subtitle: "GraceHush", scenes: [] });
    w.rig.player.status = "paused";
    svc(w).playReadings();
    await playing(w);
    assert.equal(lock.ownsLockScreen(live(w)), true, "the prayer's again");
    assert.deepEqual([live(w).lockScreen.metadata.title, live(w).lockScreen.metadata.artist], [card.title, card.artist]);
    const old = live(w);
    svc(w).stopReadings();
    assert.deepEqual([old.lockScreen.cleared, old.released, live(w)], [1, true, null]);
  }, {
    fakes: {
      "expo-asset": {
        Asset: {
          fromModule: (module) => {
            pictures.push(module);
            return { localUri: `file:///assets/${module}.jpg`, downloadAsync: async () => undefined };
          },
        },
      },
    },
  });

  await test("prayer: left before its closing was heard to the end it was started and never finished; heard to the end twice in one listen it was finished once; only heard to its end is it a day with the Bible (prompt 59), for all the parts that ended before", async (w) => {
    putPrayer(w);
    const days = () => w.use("@/db/bibleDays").listBibleDays();
    await prayed(w);
    for (const position of [2, 4, 5, 6, 7, 8, 9, CLOSING]) {
      svc(w).nextInPrayer();
      await heardAt(w, position, `moment ${position}`);
    }
    await W.advance(W.PRAYER_PART_MS - 1_000);
    svc(w).stopReadings();
    await W.advance(5_000);
    assert.deepEqual(events(w), ["guided_prayer_started"]);
    await prayed(w);
    await W.advance(80_000);
    assert.deepEqual(events(w), ["guided_prayer_started", "guided_prayer_started"]);
    assert.deepEqual(await days(), []);
    await until(async () => { await W.advance(1_000); return state(w).position === CLOSING + 1; }, "the last breath");
    await until(async () => (await days()).length === 1, "prayed");
    svc(w).previousInPrayer();
    await heardAt(w, CLOSING, "the closing once more");
    // Back before it, so that it is queued anew and heard to its end again.
    svc(w).previousInPrayer();
    await heardAt(w, CLOSING - 2, "the last invitation");
    await W.advance(55_000);
    assert.equal(state(w).status, "done");
    assert.deepEqual(events(w), ["guided_prayer_started", "guided_prayer_started", "guided_prayer_finished"]);
  }, { now: Date.parse("2026-12-24T12:00:00Z") });
}

// ================================================================== the shipped files
async function sourceChecks() {
  await ftest("source: the hero, Today's card and the plan's today card offer the listen disc while today has a reading left, the day's screen draws the player card and the ticks line, the recorder, the talk and sign-out quiet or clear the readings, the player logs nothing, the function is in config.toml, the bucket's migration and its self-test check exist, and the event is in the policy", async () => {
    const hero = read("src/components/reading/ReadingHeroCard.tsx");
    assert.ok(hero.includes("onListen?: (day: number) => void"));
    assert.ok(hero.includes('onListen !== undefined && state.kind === "reading"'), "the disc only while today has a reading left");
    assert.ok(hero.includes("words.listen.title") && hero.includes("words.a11y.listenHint"));
    const plansHook = read("src/hooks/useReadingPlans.ts");
    assert.ok(plansHook.includes("void startReadings({") && plansHook.includes("readingsWithTicks(planDay.readings, view.ticks, day)"));
    for (const file of ["src/screens/plans/PlansScreen.tsx", "src/components/today/ReadingCard.tsx", "src/screens/reading/ReadingPlanScreen.tsx"]) {
      assert.ok(read(file).includes("onListen={(day) =>"), file + ": the card's disc listens");
    }
    const dayScreen = read("src/screens/reading/ReadingDayScreen.tsx");
    assert.ok(dayScreen.includes("<ReadingPlayerCard day={dayToPlay} onTouchingChange={setTouching} />"));
    assert.ok(dayScreen.includes("scrollEnabled={!touching}") && dayScreen.includes("{words.listen.ticks}"));
    const card = read("src/components/reading/ReadingPlayerCard.tsx");
    for (const name of ["toggleReadings", "previousReading", "nextReading", "seekReadingTo", "setReadingRate", "retryReadings", "startReadings"]) {
      assert.ok(card.includes(name), `the card uses ${name}`);
    }
    assert.ok(card.includes("useAnnounce(") && card.includes('accessibilityLiveRegion="polite"'), "the reading heard is announced");
    assert.ok(read("src/services/recorder.ts").includes("pauseReadings();"));
    assert.ok(read("src/services/talkAudio.ts").includes("pauseReadings();"));
    assert.ok(read("src/services/account.ts").includes("await clearReadingAudio();"));
    const player = read("src/services/readingPlayer.ts");
    assert.ok(!player.includes("console."), "the player logs nothing");
    assert.ok(player.includes('track("reading_listen_started"') && player.includes('track("reading_day_completed", {})'));
    assert.ok(player.includes("setReadingRead(journeyId, input.day, position, true)"), "a tick goes through the repository");
    const playerStore = read("src/store/playerStore.ts");
    assert.ok(playerStore.includes("!ownsLockScreen(current)) activateLockScreen(current, track)"), "a devotional takes the lock screen back");
    assert.ok(read("supabase/config.toml").includes("[functions.read-bible-audio]"));
    const migration = read("supabase/migrations/20261217150000_bible_audio.sql");
    assert.ok(migration.includes("values ('bible-audio', 'bible-audio', false, 26214400, array['audio/wav', 'audio/mpeg'])"));
    assert.ok(!/create policy/i.test(migration), "no storage policy on the bucket");
    assert.ok(read("supabase/tests/rls_selftest.sql").includes("insert into rls_results values (116,"));
    const policy = read("src/services/analyticsPolicy.ts");
    assert.ok(policy.includes('reading_listen_started: { voice: oneOf(["google"]) }'));
    assert.ok(!read("src/services/readingPlayer.ts").includes("identify("), "never identify");
  });

  await ftest("source: the copy says what the player does, in a caring voice, with the product's name as a person reads it", async () => {
    const copySource = read("src/constants/copy.ts");
    for (const line of [
      'title: "Listen to the day’s readings"',
      'preparing: "Preparing the audio…"',
      'offline: "Connect to the internet to listen."',
      'failed: "We couldn’t play this reading."',
      'off: "Listening isn’t available right now."',
      'ticks: "Listening to a reading to the end ticks it too."',
      'listenHint: "Opens today’s readings and reads them aloud."',
      'play: "Play the day’s readings"',
      'previous: "Previous reading"',
      'next: "Next reading"',
      'scrubber: "Listening position"',
      "lockScreen: (plan: string) => `GraceHush • ${plan}`",
    ]) {
      assert.ok(copySource.includes(line), line);
    }
    const listen = copySource.slice(copySource.indexOf("listen: {"), copySource.indexOf("a11y: {", copySource.indexOf("listen: {")));
    assert.ok(!/streak|behind|catch up|hurry|missed/i.test(listen), "no pressure");
    assert.ok(!listen.includes("Gracehush"), "the product name as a person reads it");
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(listen), "no emoji");
  });
}

(async () => {
  await partsChecks();
  await pureChecks();
  await playerChecks();
  await fromChecks();
  await musicChecks();
  await prayerChecks();
  await sourceChecks();
  finished = true;
  const total = passed + failures.length;
  if (failures.length === 0) {
    fs.writeSync(1, `reading plans listen: ${passed} of ${total} checks passed\n`);
  } else {
    fs.writeSync(1, `reading plans listen: ${passed} of ${total} checks passed, ${failures.length} FAILED:\n\n - ${failures.join("\n - ")}\n`);
    process.exitCode = 1;
  }
})();
