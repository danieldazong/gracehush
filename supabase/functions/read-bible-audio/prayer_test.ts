import { Buffer } from "node:buffer";

import type { GuidedPrayerResponse, ReadBibleAudioError, ReadBibleAudioResponse } from "../process-entry/contracts.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import {
  bibleAudioOn,
  bibleTranslationsOn,
  FIXTURE_WAV,
  FIXTURE_WAV_MS,
  guidedPrayerOn,
  installWorld,
  post,
  speechOn,
  type World,
} from "../process-entry/testing/fakes.ts";
import { type GuidedPrayer, prayerMoments, spokenPart } from "../_shared/bible/guidedPrayer.ts";
import { prayerTiming } from "../_shared/bible/prayerStore.ts";
import { blankLogLine } from "../_shared/log.ts";
import { AUDIO_BUCKET, LINK_SECONDS, makeHandler } from "./handler.ts";

// The guided prayer of the day (prompt 58) in read-bible-audio: its words first, then its sound one part at a time. The words are a file in
// the private reading-plans bucket; our parts are made once and kept, the verse is the verse of the day's own file, and a prayer can be
// corrected or taken away the same day. The prayer here is made up for the tests.

const sample = JSON.parse(
  Deno.readTextFileSync(new URL("../_shared/bible/fixtures/guidedPrayer.json", import.meta.url)),
) as GuidedPrayer;
const JOHN = { book: "JHN", chapter: 3, first: 16, last: 16 } as const;
const PHILIPPIANS = { book: "PHP", chapter: 4, first: 6, last: 7 } as const;
type Place = typeof JOHN | typeof PHILIPPIANS;
const FOLDER = "google/prayer/JHN-3-16-16/";

const prayerFor = (place: Place, change: Partial<GuidedPrayer> = {}): GuidedPrayer => ({
  ...sample,
  ...place,
  ...change,
});
const nameOf = ({ book, chapter, first, last }: Place) => `guided-prayers/${book}-${chapter}-${first}-${last}.json`;
const bytesOf = (value: unknown) => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);
function keep(world: World, place: Place, value: unknown = prayerFor(place)): void {
  world.plans.set(nameOf(place), bytesOf(value));
}
async function versionOf(value: unknown): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytesOf(value) as BufferSource));
  return Buffer.from(digest).toString("hex").slice(0, 16);
}

type Handle = ReturnType<typeof makeHandler>;
function flow(work: (world: World, handle: Handle) => Promise<void>) {
  return async () => {
    const world = installWorld();
    const { keptMs } = prayerTiming;
    try {
      prayerTiming.retryDelayMs = 1;
      speechOn(world);
      bibleAudioOn();
      guidedPrayerOn();
      keep(world, JOHN);
      await work(world, makeHandler());
    } catch (error) {
      throw new Error(`${error instanceof Error ? error.message : error}\n  last log: ${world.logs.at(-1) ?? "none"}`);
    } finally {
      prayerTiming.keptMs = keptMs;
      await world.settleBackground();
      world.restore();
    }
  };
}

const ask = (world: World, handle: Handle, body: unknown, sub = "user_listener") => post(world, handle, body, { sub });
const lines = (world: World) => world.logs.map((line) => JSON.parse(line));
const lastLog = (world: World) => lines(world).at(-1);
const markups = (world: World) =>
  world.ttsCalls.map((call) => (call.json as { input: { markup: string } }).input.markup);
const uploads = (world: World) => world.bibleAudioUploads.map((upload) => upload.path);
const nothingSpoken = (
  world: World,
) => [world.bibleCalls.length, world.ttsCalls.length, world.bibleAudioUploads.length, world.signs.length];

// The words, with the opening made behind them out of the way.
async function wordsOf(world: World, handle: Handle, place: Place = JOHN): Promise<GuidedPrayerResponse> {
  const response = await ask(world, handle, { guidedPrayer: place });
  assertEquals(response.status, 200);
  await world.settleBackground();
  return (await response.json()) as GuidedPrayerResponse;
}
async function partOf(world: World, handle: Handle, version: string, part: number, more: Record<string, unknown> = {}) {
  const response = await ask(world, handle, { guidedPrayer: JOHN, version, part, ...more });
  assertEquals(response.status, 200, `part ${part}`);
  return (await response.json()) as ReadBibleAudioResponse;
}
async function refused(world: World, response: Response, status: number, code: string, reason: string) {
  assertEquals([response.status, ((await response.json()) as ReadBibleAudioError).error.code], [status, code], reason);
  assertEquals(lastLog(world).reason, reason);
}

Deno.test(
  "a prayer’s words: its moments in the order they are heard, with every silence, and the version of its file; no word is spoken for them",
  flow(async (world, handle) => {
    const response = await ask(world, handle, { guidedPrayer: JOHN });
    const body = (await response.json()) as GuidedPrayerResponse;
    assertEquals(body, { version: await versionOf(prayerFor(JOHN)), moments: prayerMoments(prayerFor(JOHN)) });
    const [line] = lines(world);
    assertEquals([line.status, line.reason, line.tts, line.bibleMs], [200, "words", null, 0]);
    assertEquals(world.planDownloads, ["guided-prayers/JHN-3-16-16.json"]);
    assertEquals(world.geminiCalls.length, 0, "no model is asked");
  }),
);

Deno.test(
  "the opening is made behind the words, because nothing plays while it is made: once, with a log line of its own; a phone that asks for it meanwhile shares it, and the next listener’s words make nothing",
  flow(async (world, handle) => {
    world.ttsQueue.push({
      kind: "json",
      status: 200,
      body: { audioContent: Buffer.from(FIXTURE_WAV).toString("base64") },
      delayMs: 20,
    });
    const { version } = (await (await ask(world, handle, { guidedPrayer: JOHN })).json()) as GuidedPrayerResponse;
    const asked = await partOf(world, handle, version, 1);
    await world.settleBackground();
    assertEquals([world.ttsCalls.length, uploads(world).length], [1, 1], "one reading for the two");
    assertEquals(markups(world), [spokenPart(prayerFor(JOHN), 1)]);
    assertEquals([asked.part, asked.parts, asked.durationMs, asked.readingMs], [1, 6, FIXTURE_WAV_MS, FIXTURE_WAV_MS]);
    const said = lines(world);
    assertEquals(said.map((line) => line.reason).sort(), ["found", "opening", "words"]);
    const opening = said.find((line) => line.reason === "opening");
    assertEquals([opening.requestId, opening.tts, opening.status], [said[0].requestId, "ok", 200]);
    await wordsOf(world, makeHandler());
    assertEquals(
      [world.ttsCalls.length, lastLog(world).reason],
      [1, "words"],
      "it is there: nothing is made or said of it",
    );
  }),
);

Deno.test(
  "words are answered although their opening could not be made, and the first ask for it tries again",
  flow(async (world, handle) => {
    const busy = { kind: "json", status: 500, body: { error: { status: "INTERNAL" } } } as const;
    world.ttsQueue.push(busy, busy);
    const { version } = await wordsOf(world, handle);
    assertEquals(lastLog(world).reason, "opening");
    assert(String(lastLog(world).tts).startsWith("failed:"), lastLog(world).tts);
    await partOf(world, handle, version, 1);
    assertEquals(lastLog(world).reason, "made");
    // With the voice switched off there is nothing to make, and nothing to say about it.
    Deno.env.delete("GOOGLE_TTS_CREDENTIALS_B64");
    Deno.env.delete("TTS_VOICE_NAME");
    keep(world, PHILIPPIANS);
    await wordsOf(world, handle, PHILIPPIANS);
    assertEquals(lastLog(world).reason, "words");
  }),
);

Deno.test(
  "each part of ours is made once, under the prayer’s own path, and found after that, by everyone and in every translation; the closing ends in “Amen.”",
  flow(async (world, handle) => {
    bibleTranslationsOn();
    const { version } = await wordsOf(world, handle);
    for (const part of [3, 4, 5, 6]) {
      const body = await partOf(world, handle, version, part);
      assertEquals([body.part, body.parts, body.voice, body.durationMs, body.readingMs], [
        part,
        6,
        "google",
        FIXTURE_WAV_MS,
        FIXTURE_WAV_MS,
      ]);
      assert(body.url.includes(`/object/sign/${AUDIO_BUCKET}/${FOLDER}${part}-`), body.url);
      assertEquals(lastLog(world).reason, "made");
    }
    assertEquals(markups(world), [1, 3, 4, 5, 6].map((part) => spokenPart(prayerFor(JOHN), part)));
    assert(markups(world).at(-1)?.endsWith(" Amen."));
    assert(
      uploads(world).every((path) => /^google\/prayer\/JHN-3-16-16\/[13456]-[0-9a-f]{16}\.wav$/.test(path)),
      uploads(world).join(),
    );
    assert(world.signs.every((sign) => sign.bucket === AUDIO_BUCKET && sign.expiresIn === LINK_SECONDS));
    for (const part of [1, 3, 4, 5, 6]) {
      await partOf(world, makeHandler(), version, part, { translation: "KJV" });
      assertEquals(lastLog(world).reason, "found");
    }
    assertEquals([world.ttsCalls.length, world.bibleCalls.length], [5, 0], "no chapter is read for our words");
  }),
);

Deno.test(
  "the verse is the verse of the day’s own file, made once for the card’s Listen and for the prayer, whichever comes first, in the translation asked for",
  flow(async (world, handle) => {
    bibleTranslationsOn();
    const { version } = await wordsOf(world, handle);
    const card = async (translation: string) =>
      (await (await ask(world, handle, { verseOfDay: JOHN, translation })).json()) as ReadBibleAudioResponse;
    const inPrayer = await partOf(world, handle, version, 2, { translation: "KJV" });
    assertEquals([inPrayer.part, inPrayer.parts, inPrayer.translation, inPrayer.readingMs], [
      2,
      6,
      "KJV",
      FIXTURE_WAV_MS,
    ]);
    assertEquals([(await card("KJV")).url, lastLog(world).reason], [inPrayer.url, "found"]);
    const listened = await card("BSB");
    const again = await partOf(world, handle, version, 2);
    assertEquals([again.url, again.translation, lastLog(world).reason], [listened.url, "BSB", "found"]);
    assertEquals(uploads(world).filter((path) => /^google\/JHN\/3\/16-16\/1-[0-9a-f]{16}\.wav$/.test(path)).length, 2);
    assertEquals(world.ttsCalls.length, 3, "the opening, and the verse once for each translation");
  }),
);

Deno.test(
  "the switches come first, then the calendar, and only then the bucket: nothing is read for a prayer that cannot be",
  flow(async (world, handle) => {
    const part = { guidedPrayer: JOHN, version: "0".repeat(16), part: 1 };
    const elsewhere = { guidedPrayer: { ...JOHN, first: 18, last: 18 } };
    for (const body of [{ guidedPrayer: JOHN }, part]) {
      Deno.env.set("GUIDED_PRAYER_ENABLED", "yes");
      await refused(world, await ask(world, handle, body), 503, "AUDIO_OFF", "prayer_off");
      await refused(world, await ask(world, handle, elsewhere), 503, "AUDIO_OFF", "prayer_off");
      Deno.env.delete("BIBLE_AUDIO_ENABLED");
      await refused(world, await ask(world, handle, body), 503, "AUDIO_OFF", "audio_off");
      bibleAudioOn();
      guidedPrayerOn();
    }
    await refused(world, await ask(world, handle, elsewhere), 404, "NOT_FOUND", "no_verse_of_day");
    await refused(world, await ask(world, handle, { ...part, ...elsewhere }), 404, "NOT_FOUND", "no_verse_of_day");
    assertEquals([world.planDownloads.length, ...nothingSpoken(world)], [0, 0, 0, 0, 0]);
    // Switched off, the verse of the day is still read aloud.
    Deno.env.delete("GUIDED_PRAYER_ENABLED");
    assertEquals((await ask(world, handle, { verseOfDay: JOHN })).status, 200);
  }),
);

Deno.test(
  "a day without a prayer is NOT_FOUND and never remembered: one uploaded now is served at the next ask; a file that is not that passage’s prayer is never spoken",
  flow(async (world, handle) => {
    const words = { guidedPrayer: PHILIPPIANS };
    await refused(world, await ask(world, handle, words), 404, "NOT_FOUND", "no_prayer");
    for (
      const value of [
        prayerFor(JOHN),
        { ...prayerFor(PHILIPPIANS), author: "x" },
        prayerFor(PHILIPPIANS, { closing: "Lord, thank you. I trust you." }),
        "words",
      ]
    ) {
      keep(world, PHILIPPIANS, value);
      await refused(world, await ask(world, handle, words), 404, "NOT_FOUND", "prayer_invalid");
    }
    world.plans.set(nameOf(PHILIPPIANS), new TextEncoder().encode("{ not json"));
    await refused(world, await ask(world, handle, words), 404, "NOT_FOUND", "prayer_invalid");
    assertEquals(nothingSpoken(world), [0, 0, 0, 0]);
    keep(world, PHILIPPIANS);
    assertEquals((await ask(world, handle, words)).status, 200);
    // A passage a heavy moment never gets has none, whatever is in the bucket.
    const denied = { book: "JHN", chapter: 14, first: 1, last: 1 };
    world.plans.set("guided-prayers/JHN-14-1-1.json", bytesOf({ ...sample, ...denied }));
    await refused(world, await ask(world, handle, { guidedPrayer: denied }), 404, "NOT_FOUND", "prayer_invalid");
  }),
);

Deno.test(
  "a download that fails is tried once more; failing twice it is INTERNAL and nothing is kept, so the next ask reads it",
  flow(async (world, handle) => {
    world.planFailures = 1;
    await wordsOf(world, handle);
    assertEquals(world.planDownloads.length, 2);
    const other = makeHandler();
    world.planFailures = 2;
    await refused(world, await ask(world, other, { guidedPrayer: JOHN }), 500, "INTERNAL", "storage:prayer");
    await wordsOf(world, other);
    assertEquals(world.planDownloads.length, 5);
  }),
);

Deno.test(
  "an instance keeps a prayer five minutes at most, and reads it again at once for another version: a prayer taken away is gone the same day",
  flow(async (world, handle) => {
    const { version } = await wordsOf(world, handle);
    for (const part of [1, 3, 4]) await partOf(world, handle, version, part);
    assertEquals([world.planDownloads.length, prayerTiming.keptMs], [1, 300_000], "read once for all of them");
    world.plans.delete(nameOf(JOHN));
    await partOf(world, handle, version, 5);
    prayerTiming.keptMs = 0;
    await refused(
      world,
      await ask(world, handle, { guidedPrayer: JOHN, version, part: 5 }),
      404,
      "NOT_FOUND",
      "no_prayer",
    );
    prayerTiming.keptMs = 300_000;
    keep(world, JOHN);
    await wordsOf(world, handle);
    world.plans.delete(nameOf(JOHN));
    await refused(
      world,
      await ask(world, handle, { guidedPrayer: JOHN, version: "f".repeat(16), part: 5 }),
      404,
      "NOT_FOUND",
      "no_prayer",
    );
  }),
);

Deno.test(
  "a corrected prayer: the version a phone still shows is refused, and only the part whose words changed is made again",
  flow(async (world, handle) => {
    const { version } = await wordsOf(world, handle);
    for (const part of [2, 3, 4, 5, 6]) await partOf(world, handle, version, part);
    assertEquals(world.ttsCalls.length, 6);
    const corrected = prayerFor(JOHN, { opening: sample.opening.replace("clumsy", "slow") });
    keep(world, JOHN, corrected);
    // Another instance has the new words already; this one learns of them from the version a phone asks with.
    const { version: now } = await wordsOf(world, makeHandler());
    assert(now !== version && now === await versionOf(corrected));
    for (const part of [1, 2, 3, 4, 5, 6]) await partOf(world, handle, now, part);
    await refused(
      world,
      await ask(world, handle, { guidedPrayer: JOHN, version, part: 3 }),
      404,
      "NOT_FOUND",
      "prayer_changed",
    );
    assertEquals([world.ttsCalls.length, markups(world).at(-1)], [7, spokenPart(corrected, 1)]);
  }),
);

Deno.test(
  "a body that is not exactly one of the two shapes is INVALID_REQUEST, a part a prayer does not have is NOT_FOUND, and nothing is spoken for either",
  flow(async (world, handle) => {
    const version = await versionOf(prayerFor(JOHN));
    const part = { guidedPrayer: JOHN, version, part: 1 };
    for (
      const body of [
        { guidedPrayer: JOHN, version },
        { guidedPrayer: JOHN, part: 1 },
        { guidedPrayer: JOHN, translation: "KJV" },
        { guidedPrayer: JOHN, date: "2026-12-25" },
        { ...part, verseOfDay: JOHN },
        { ...part, planId: "traditional-order-1-year", day: 1, position: 0 },
        { ...part, text: "Say this." },
        { ...part, part: 0 },
        { ...part, part: "1" },
        { ...part, part: 1.5 },
        { ...part, version: "abc" },
        { ...part, version: version.toUpperCase() },
        { ...part, translation: "NIV" },
        { guidedPrayer: null },
        { guidedPrayer: "John 3:16" },
        { guidedPrayer: { ...JOHN, month: 2 } },
        { guidedPrayer: { ...JOHN, last: 15 } },
      ]
    ) {
      const response = await ask(world, handle, body);
      assertEquals([response.status, ((await response.json()) as ReadBibleAudioError).error.code], [
        400,
        "INVALID_REQUEST",
      ], JSON.stringify(body));
    }
    assertEquals(world.planDownloads.length, 0);
    await refused(world, await ask(world, handle, { ...part, part: 7 }), 404, "NOT_FOUND", "no_part");
    assertEquals(nothingSpoken(world), [0, 0, 0, 0]);
    assertEquals((await post(world, handle, part, { token: null })).status, 401);
  }),
);

Deno.test(
  "the log says how it went and never which prayer: no passage, no version, no path and no word of it",
  flow(async (world, handle) => {
    bibleTranslationsOn();
    const { version } = await wordsOf(world, handle);
    for (const part of [1, 2, 6]) await partOf(world, handle, version, part, { translation: "KJV" });
    await ask(world, handle, { guidedPrayer: PHILIPPIANS });
    await ask(world, handle, { guidedPrayer: JOHN, version: "f".repeat(16), part: 1 });
    assertEquals(lines(world).map((line) => line.reason), [
      "words",
      "opening",
      "found",
      "made",
      "made",
      "no_prayer",
      "prayer_changed",
    ]);
    for (const line of lines(world)) {
      assertEquals(Object.keys(line).sort(), Object.keys(blankLogLine({ requestId: "x", status: 200 })).sort());
      const said = JSON.stringify({ ...line, requestId: "", user: "" });
      for (
        const word of [
          "JHN",
          "PHP",
          "John",
          "KJV",
          version,
          "ffff",
          "google/",
          ".wav",
          "guided-prayers",
          ".json",
          "clumsy",
          "Amen",
          "loved",
        ]
      ) {
        assert(!said.includes(word), `the log holds “${word}”: ${said}`);
      }
    }
  }),
);
