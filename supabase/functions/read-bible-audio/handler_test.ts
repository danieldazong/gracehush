import { Buffer } from "node:buffer";

import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import {
  bibleAudioOn,
  bibleTranslationsOn,
  FIXTURE_WAV,
  FIXTURE_WAV_MS,
  type GoogleReply,
  installWorld,
  post,
  SPEECH_VOICE,
  speechOn,
  type World,
} from "../process-entry/testing/fakes.ts";
import type { ReadBibleAudioError, ReadBibleAudioResponse } from "../process-entry/contracts.ts";
import { buildReadingScript } from "../_shared/bible/audioScript.ts";
import type { UsfmBookId } from "../_shared/bible/books.ts";
import { parseChapterBlocks } from "../_shared/bible/helloao.ts";
import { blankLogLine } from "../_shared/log.ts";
import { PLAN_CATALOG, type PlanInfo } from "../_shared/plans/catalog.ts";
import { FIXTURE_CATALOG, fixtureBytes, fixtureJson as planFixture } from "../_shared/plans/fixtures/catalog.ts";
import { AUDIO_BUCKET, LINK_SECONDS, makeHandler } from "./handler.ts";

// read-bible-audio (prompt 46): one part of one reading of a plan's day, read by the devotional's Google voice the first time
// anyone asks and kept in the private bible-audio bucket, in the translation asked for (prompt 43b). The fake world serves the
// Bible's book files (built from the real chapters of _shared/bible/fixtures), Google's token and speech endpoints (a real WAV),
// the plan's file from the reading-plans bucket, and Storage.

const USER = "user_listener";
const PLAN: PlanInfo = {
  kind: "calendar",
  id: "fixture-audio",
  arrangement: "traditional",
  span: "1_year",
  totalDays: 3,
};
const encoder = new TextEncoder();
const bibleJson = (name: string) =>
  JSON.parse(Deno.readTextFileSync(new URL(`../_shared/bible/fixtures/${name}.simple.json`, import.meta.url)));
// A fixture's blocks as the build made them (the BSB's at the top of fixtures/, another translation's in the folder of its code).
const blocksOf = (name: string, book: UsfmBookId, chapter: number, serviceId = "BSB") => {
  const blocks = parseChapterBlocks(bibleJson(name), serviceId, book, chapter);
  assert(blocks !== null, name);
  return blocks;
};
const PSALM = { planId: PLAN.id, day: 1, position: 0, part: 1 };
const DEUTERONOMY = { planId: PLAN.id, day: 2, position: 0, part: 1 };

// A made-up three-day plan on the chapters the fake Bible has: a day with a range, a day of whole chapters, a day of one.
function planFile(): Uint8Array {
  const reading = (slot: string, label: string, book: string, chapter: number, verses?: [number, number]) => ({
    slot,
    label,
    book,
    chapter,
    ...(verses ? { verses } : {}),
  });
  const file = {
    schema_version: 1,
    plan_id: PLAN.id,
    books: planFixture("three-day-range").books,
    days: [
      {
        day: 1,
        month: 1,
        day_of_month: 1,
        summary: "Psalm 23; Matthew 17:22–27",
        readings: [
          reading("psalms", "Psalm 23", "PSA", 23),
          reading("new_testament", "Matthew 17:22–27", "MAT", 17, [22, 27]),
        ],
      },
      {
        day: 2,
        month: 1,
        day_of_month: 2,
        summary: "Deuteronomy 31; Philippians 4",
        readings: [
          reading("old_testament", "Deuteronomy 31", "DEU", 31),
          reading("new_testament", "Philippians 4", "PHP", 4),
        ],
      },
      {
        day: 3,
        month: 1,
        day_of_month: 3,
        summary: "John 3",
        readings: [reading("new_testament", "John 3", "JHN", 3)],
      },
    ],
  };
  return encoder.encode(JSON.stringify(file));
}

type Handle = ReturnType<typeof makeHandler>;
const newHandle = () => makeHandler([...PLAN_CATALOG, PLAN]);

function flow(work: (world: World, handle: Handle) => Promise<void>) {
  return async () => {
    const world = installWorld();
    try {
      speechOn(world);
      bibleAudioOn();
      world.plans.set(`${PLAN.id}.json`, planFile());
      await work(world, newHandle());
    } catch (error) {
      throw new Error(`${error instanceof Error ? error.message : error}\n  last log: ${world.logs.at(-1) ?? "none"}`);
    } finally {
      world.restore();
    }
  };
}

const listen = (world: World, handle: Handle, body: unknown, options: Parameters<typeof post>[3] = {}) =>
  post(world, handle, body, { sub: USER, ...options });
const answer = async (response: Response) => (await response.json()) as ReadBibleAudioResponse;
const failure = async (response: Response) => (await response.json()) as ReadBibleAudioError;
const lastLog = (world: World) => JSON.parse(world.logs.at(-1)!);
const markupOf = (call: { json: unknown }) => (call.json as { input: { markup: string } }).input.markup;
const restCalls = (world: World) =>
  world.requests.filter((request) => request.url.pathname.startsWith("/rest/")).length;
// Google's answer, after a while: two requests can then be in flight together.
const slowSpeech = (): GoogleReply => ({
  kind: "json",
  status: 200,
  body: { audioContent: Buffer.from(FIXTURE_WAV).toString("base64") },
  delayMs: 20,
});

async function refused(response: Response, status: number, code: string, what = "") {
  assertEquals(response.status, status, what);
  assertEquals((await failure(response)).error.code, code, what);
}

Deno.test(
  "a part is made once and kept: the first request has the voice read it and stores it; the next, from another account on another instance, signs it without speech, with the same link and lengths",
  flow(async (world, handle) => {
    const parts = buildReadingScript(blocksOf("PSA_23", "PSA", 23), { book: "PSA", chapter: 23, verses: null });
    assert(parts !== null);
    const readingChars = parts.reduce((sum, part) => sum + part.length, 0);
    const response = await listen(world, handle, PSALM);
    assertEquals(response.status, 200);
    const body = await answer(response);
    assertEquals([body.part, body.parts, body.voice, body.translation], [1, parts.length, "google", "BSB"]);
    assertEquals(body.durationMs, FIXTURE_WAV_MS);
    assertEquals(body.readingMs, Math.round(FIXTURE_WAV_MS * readingChars / parts[0].length));
    assert(
      body.url.includes(`/object/sign/${AUDIO_BUCKET}/google/PSA/23/whole/1-`) &&
        body.url.endsWith(".wav?token=signed-test-token"),
      body.url,
    );
    assertEquals(world.ttsCalls.length, 1);
    assertEquals(markupOf(world.ttsCalls[0]), parts[0]);
    assertEquals(world.bibleAudioUploads.map((upload) => [upload.contentType, upload.upsert]), [["audio/wav", false]]);
    assertEquals(world.signs.map((sign) => [sign.bucket, sign.expiresIn]), [[AUDIO_BUCKET, LINK_SECONDS]]);
    assertEquals(world.bibleAudio.get(world.bibleAudioUploads[0].path)?.length, FIXTURE_WAV.length);
    let line = lastLog(world);
    assertEquals([line.reason, line.tts, line.ttsChars, line.audioMs], [
      "made",
      "ok",
      Array.from(parts[0]).length,
      FIXTURE_WAV_MS,
    ]);
    assert(line.ttsAttempts === 1 && typeof line.ttsMs === "number");
    // Found: another account, on another instance, gets the same link and the same lengths (the length from the file's size).
    const again = await answer(await listen(world, newHandle(), PSALM, { sub: "user_other" }));
    assertEquals(again, body);
    assertEquals(world.ttsCalls.length, 1, "no second reading");
    assertEquals(world.bibleAudioUploads.length, 1);
    line = lastLog(world);
    assertEquals([line.reason, line.tts, line.ttsChars, line.audioMs], ["found", null, 0, null]);
    assertEquals(restCalls(world), 0, "no table is touched");
    assertEquals(world.geminiCalls.length, 0, "no model is asked");
  }),
);

Deno.test(
  "a short plan's day (prompt 54) is read aloud as any other, and its file is the same one: nothing in the path or the log names the plan",
  flow(async (world) => {
    world.plans.set("fixture-short.json", fixtureBytes("three-day-short"));
    const handle = makeHandler([...PLAN_CATALOG, ...FIXTURE_CATALOG, PLAN]);
    const own = await answer(await listen(world, handle, { planId: "fixture-short", day: 1, position: 0, part: 1 }));
    // Day 1 of the other plan is the same psalm: the file made for one serves the other.
    const other = await answer(await listen(world, handle, PSALM));
    assertEquals([other.url, other.durationMs], [own.url, own.durationMs]);
    assertEquals(world.ttsCalls.length, 1, "made once");
    const range = await listen(world, handle, { planId: "fixture-short", day: 2, position: 0, part: 1 });
    assertEquals(range.status, 200);
    assert(markupOf(world.ttsCalls[1]).startsWith("Matthew chapter 17, verses 22 through 27."));
    for (const upload of world.bibleAudioUploads) assert(!/short|fixture/.test(upload.path), upload.path);
    for (const line of world.logs) assert(!/short|fixture|Matthew|Psalm/.test(line), line);
  }),
);

Deno.test(
  "what is read is the checklist's reading: a range is named with its verses and reads those verses only, without headings; every part is asked for by its number, and one past the last is NOT_FOUND",
  flow(async (world, handle) => {
    // The fixture holds Matthew 17:17–27; the plan's reading is 22–27, so 17 to 20 are outside it.
    const blocks = blocksOf("MAT_17", "MAT", 17);
    const parts = buildReadingScript(blocks, { book: "MAT", chapter: 17, verses: [22, 27] });
    assert(parts !== null && parts.length >= 2, "the range makes more than one part");
    for (let part = 1; part <= parts.length; part += 1) {
      const body = await answer(await listen(world, handle, { planId: PLAN.id, day: 1, position: 1, part }));
      assertEquals([body.part, body.parts, body.voice], [part, parts.length, "google"]);
      assertEquals(markupOf(world.ttsCalls[part - 1]), parts[part - 1]);
      assert(body.url.includes(`/google/MAT/17/22-27/${part}-`), body.url);
    }
    const name = "Matthew chapter 17, verses 22 through 27.";
    assert(parts[0].startsWith(`${name} [pause short] `), parts[0]);
    const spoken = parts.join(" ");
    const twentieth = blocks.find((block) => block.type === "verse" && block.number === 20);
    assert(twentieth !== undefined && twentieth.type === "verse");
    assert(!spoken.includes(twentieth.text.slice(0, 40)), "verse 20 is not read");
    for (const block of blocks) if (block.type === "heading") assert(!spoken.includes(block.text), block.text);
    // Matthew 17:22–27 has no digit of its own ("two-drachma", "four-drachma" are words), so a digit would be a verse number.
    assert(!/\d/.test(spoken.slice(name.length)), "no verse number");
    const response = await listen(world, handle, { planId: PLAN.id, day: 1, position: 1, part: parts.length + 1 });
    await refused(response, 404, "NOT_FOUND");
    assertEquals(lastLog(world).reason, "no_part");
    assertEquals(world.bibleCalls.length, 1, "the book is read from the bucket once per instance");
  }),
);

Deno.test(
  "a request outside the plan is NOT_FOUND (an unknown plan, a day or a position the plan does not have), and a free range or any other shape is INVALID_REQUEST: nothing is read or made",
  flow(async (world, handle) => {
    for (
      const [body, reason] of [
        [{ ...PSALM, planId: "no-such-plan" }, "no_plan"],
        [{ ...PSALM, day: 4 }, "no_day"],
        [{ ...PSALM, position: 2 }, "no_reading"],
      ] as const
    ) {
      await refused(await listen(world, handle, body), 404, "NOT_FOUND", reason);
      assertEquals(lastLog(world).reason, reason);
    }
    for (
      const body of [
        { bookId: "PSA", chapter: 23, verses: [1, 6], part: 1 },
        { ...PSALM, verses: [1, 3] },
        { ...PSALM, part: 0 },
        { ...PSALM, day: 0 },
        { ...PSALM, position: -1 },
        { ...PSALM, part: 1.5 },
        { ...PSALM, day: "1" },
        { planId: PLAN.id },
        { ...PSALM, planId: "" },
        { ...PSALM, translation: "NIV" },
        { ...PSALM, translation: "kjv" },
        { ...PSALM, translation: null },
        [],
        "listen",
      ]
    ) {
      await refused(await listen(world, handle, body), 400, "INVALID_REQUEST", JSON.stringify(body));
    }
    assertEquals([world.bibleCalls.length, world.ttsCalls.length, world.bibleAudioUploads.length], [0, 0, 0]);
  }),
);

Deno.test(
  "two requests at once for a new part: one instance has the voice read it once; two instances store one file, and both answer the same link",
  flow(async (world, handle) => {
    world.ttsQueue.push(slowSpeech(), slowSpeech());
    const [a, b] = await Promise.all([
      listen(world, handle, PSALM),
      listen(world, handle, PSALM, { sub: "user_other" }),
    ]);
    assertEquals([a.status, b.status], [200, 200]);
    assertEquals((await answer(a)).url, (await answer(b)).url);
    assertEquals(world.ttsCalls.length, 1, "one reading for the two");
    assertEquals(world.bibleAudioUploads.length, 1);
    assertEquals(world.logs.slice(-2).map((line) => JSON.parse(line).reason).sort(), ["found", "made"]);
    // Two instances: each has the voice read it; the second's upload finds the file there and signs it all the same.
    world.ttsQueue.push(slowSpeech(), slowSpeech());
    const request = { planId: PLAN.id, day: 3, position: 0, part: 1 };
    const [c, d] = await Promise.all([listen(world, newHandle(), request), listen(world, newHandle(), request)]);
    assertEquals([c.status, d.status], [200, 200]);
    assertEquals((await answer(c)).url, (await answer(d)).url);
    assertEquals(world.ttsCalls.length, 3);
    assertEquals(world.bibleAudioUploads.length, 2, "one file for the two");
    assertEquals(world.logs.slice(-2).map((line) => JSON.parse(line).reason), ["made", "made"]);
  }),
);

Deno.test(
  "AUDIO_OFF while the server's switch is off: a signed-in request is told so, and nothing is read or made; without a token it is still 401 first",
  flow(async (world, handle) => {
    Deno.env.delete("BIBLE_AUDIO_ENABLED");
    await refused(await listen(world, handle, PSALM), 503, "AUDIO_OFF");
    assertEquals(lastLog(world).reason, "audio_off");
    Deno.env.set("BIBLE_AUDIO_ENABLED", "yes");
    await refused(await listen(world, handle, PSALM), 503, "AUDIO_OFF");
    assertEquals([world.planDownloads.length, world.bibleCalls.length, world.ttsCalls.length], [0, 0, 0]);
    await refused(await listen(world, handle, PSALM, { token: null }), 401, "UNAUTHORIZED");
  }),
);

Deno.test(
  "speech off, set up wrong or failing is SPEECH_UNAVAILABLE, with the word in the log, and nothing is stored",
  flow(async (world, handle) => {
    Deno.env.delete("GOOGLE_TTS_CREDENTIALS_B64");
    Deno.env.delete("TTS_VOICE_NAME");
    await refused(await listen(world, handle, PSALM), 503, "SPEECH_UNAVAILABLE");
    assertEquals([lastLog(world).reason, lastLog(world).tts], ["speech_off", "off"]);
    speechOn(world);
    Deno.env.set("TTS_VOICE_NAME", "not-a-voice");
    await refused(await listen(world, handle, PSALM), 503, "SPEECH_UNAVAILABLE");
    assertEquals(lastLog(world).tts, "bad_config:TTS_VOICE_NAME");
    speechOn(world);
    const busy: GoogleReply = { kind: "json", status: 500, body: { error: { status: "INTERNAL" } } };
    world.ttsQueue.push(busy, busy);
    await refused(await listen(world, handle, PSALM), 503, "SPEECH_UNAVAILABLE");
    assert(String(lastLog(world).tts).startsWith("failed:"), lastLog(world).tts);
    assertEquals(lastLog(world).ttsAttempts, 2);
    world.ttsQueue.push({
      kind: "json",
      status: 200,
      body: {
        audioContent: Buffer.from("not a wav at all, but long enough to pass the size check ".repeat(40)).toString(
          "base64",
        ),
      },
    });
    await refused(await listen(world, handle, PSALM), 503, "SPEECH_UNAVAILABLE");
    assertEquals(lastLog(world).tts, "failed:tts_not_wav");
    assertEquals(world.bibleAudioUploads.length, 0, "nothing was stored");
    assertEquals(world.signs.length, 0, "nothing was signed");
  }),
);

Deno.test(
  "the request is checked first: no token is 401, GET is 405, an oversized body is 400 (body_size), OPTIONS is 204, and nothing is read for a refused request",
  flow(async (world, handle) => {
    await refused(await listen(world, handle, PSALM, { token: null }), 401, "UNAUTHORIZED");
    await refused(await listen(world, handle, undefined, { method: "GET" }), 405, "METHOD_NOT_ALLOWED");
    await refused(await listen(world, handle, { ...PSALM, padding: "x".repeat(2_000) }), 400, "INVALID_REQUEST");
    assertEquals(lastLog(world).reason, "body_size");
    assertEquals((await listen(world, handle, undefined, { method: "OPTIONS" })).status, 204);
    assertEquals(
      [world.planDownloads.length, world.bibleCalls.length, world.ttsCalls.length, world.bibleAudioUploads.length],
      [0, 0, 0, 0],
    );
  }),
);

Deno.test(
  "the log holds the allow-listed fields only: the hashed account, the status, the times, the outcome and the speech words; never the plan, the book, the chapter, the range, a path, a link or a word",
  flow(async (world, handle) => {
    await listen(world, handle, PSALM);
    await listen(world, handle, PSALM);
    await listen(world, handle, { planId: PLAN.id, day: 1, position: 1, part: 1 });
    await listen(world, handle, DEUTERONOMY);
    await listen(world, handle, { ...PSALM, planId: "no-such-plan" });
    const lines = world.logs.map((line) => JSON.parse(line));
    assertEquals(lines.map((line) => line.reason), ["made", "found", "made", "made", "no_plan"]);
    const made = lines[0];
    assertEquals([made.status, made.code], [200, null]);
    assert(typeof made.user === "string" && made.user !== USER, "the account is hashed");
    for (const field of ["authMs", "dbMs", "bibleMs", "totalMs", "ttsMs", "ttsAttempts", "ttsChars"]) {
      assert(typeof made[field] === "number", field);
    }
    assertEquals(Object.keys(made).sort(), Object.keys(blankLogLine({ requestId: "x", status: 200 })).sort());
    assertEquals([lines[4].status, lines[4].code], [404, "NOT_FOUND"]);
    const forbidden = [
      "fixture-audio",
      "no-such-plan",
      "PSA",
      "Psalm",
      "shepherd",
      "MAT",
      "Matthew",
      "DEU",
      "Deuteronomy",
      "bible-audio",
      "google/",
      ".wav",
      "bible-text",
      ".json",
      "signed-test-token",
      "pause short",
      "Aoede",
      SPEECH_VOICE,
    ];
    for (const line of world.logs) {
      for (const word of forbidden) assert(!line.includes(word), `the log holds "${word}": ${line}`);
    }
  }),
);

Deno.test(
  "the file's name hides the voice: a new voice or rate makes new files, and the voice's name is in no path",
  flow(async (world, handle) => {
    await listen(world, handle, PSALM);
    Deno.env.set("TTS_SPEAKING_RATE", "1.0");
    await listen(world, newHandle(), PSALM);
    Deno.env.set("TTS_VOICE_NAME", "en-US-Chirp3-HD-Charon");
    await listen(world, newHandle(), PSALM);
    const paths = world.bibleAudioUploads.map((upload) => upload.path);
    assertEquals(paths.length, 3, "three files for one part");
    assertEquals(new Set(paths).size, 3);
    for (const path of paths) {
      assert(/^google\/PSA\/23\/whole\/1-[0-9a-f]{16}\.wav$/.test(path), path);
      for (const word of [SPEECH_VOICE, "Aoede", "Charon", "Chirp", "0.92", "1.0"]) assert(!path.includes(word), path);
    }
    assertEquals(world.ttsCalls.length, 3);
    // The same voice and rate again: found, not made.
    Deno.env.set("TTS_VOICE_NAME", SPEECH_VOICE);
    Deno.env.delete("TTS_SPEAKING_RATE");
    await listen(world, newHandle(), PSALM);
    assertEquals([world.ttsCalls.length, lastLog(world).reason], [3, "found"]);
  }),
);

Deno.test(
  "the switch on: a reading is read in the translation asked, from that translation's text, into files of its own, and the answer says which",
  flow(async (world, handle) => {
    bibleTranslationsOn();
    const JOHN = { planId: PLAN.id, day: 3, position: 0, part: 1 };
    const place = { book: "JHN" as const, chapter: 3, verses: null };
    const kjvParts = buildReadingScript(blocksOf("KJV/JHN_3", "JHN", 3, "eng_kjv"), place);
    const bsbParts = buildReadingScript(blocksOf("JHN_3", "JHN", 3), place);
    assert(kjvParts !== null && bsbParts !== null);
    const kjv = await answer(await listen(world, handle, { ...JOHN, translation: "KJV" }));
    assertEquals([kjv.parts, kjv.voice, kjv.translation], [kjvParts.length, "google", "KJV"]);
    assertEquals(markupOf(world.ttsCalls[0]), kjvParts[0]);
    assert(!markupOf(world.ttsCalls[0]).includes("¶"), "the voice never meets the KJV's paragraph sign");
    // The same part in the BSB is the BSB's text, in a file of its own under the same folder.
    const bsb = await answer(await listen(world, handle, JOHN));
    assertEquals([bsb.parts, bsb.translation], [bsbParts.length, "BSB"]);
    assertEquals(markupOf(world.ttsCalls[1]), bsbParts[0]);
    const paths = world.bibleAudioUploads.map((upload) => upload.path);
    assertEquals(paths.length, 2);
    assert(paths.every((path) => /^google\/JHN\/3\/whole\/1-[0-9a-f]{16}\.wav$/.test(path)), paths.join());
    assert(paths[0] !== paths[1], "each translation's part is its own file");
    assertEquals(world.bibleCalls.map((call) => call.url.pathname.split("/").at(-1)), ["KJV-JHN.json", "BSB-JHN.json"]);
  }),
);

Deno.test(
  "the switch off: a reading is read in the BSB whatever is asked, and the answer says so",
  flow(async (world, handle) => {
    const body = await answer(await listen(world, handle, { ...PSALM, translation: "KJV" }));
    assertEquals([body.voice, body.translation], ["google", "BSB"]);
    const parts = buildReadingScript(blocksOf("PSA_23", "PSA", 23), { book: "PSA", chapter: 23, verses: null });
    assert(parts !== null);
    assertEquals(markupOf(world.ttsCalls[0]), parts[0]);
    assertEquals(world.bibleCalls.map((call) => call.url.pathname.split("/").at(-1)), ["BSB-PSA.json"]);
  }),
);

Deno.test(
  "a book that cannot be read is BIBLE_UNAVAILABLE, and nothing is spoken or stored",
  flow(async (world, handle) => {
    world.bible.set("PSA/23", { kind: "status", status: 503 });
    await refused(await listen(world, handle, PSALM), 503, "BIBLE_UNAVAILABLE");
    assertEquals(lastLog(world).reason, "bible_unavailable");
    assertEquals([world.ttsCalls.length, world.bibleAudioUploads.length], [0, 0]);
  }),
);

// ---- a whole chapter, for the Bible tab's Listen (2026-12-28)

const PSALM_23 = { chapter: { book: "PSA", chapter: 23 }, part: 1 };

Deno.test(
  "a whole chapter by its book and number: the same file a plan's reading of that chapter has, made once whoever asks first, in the translation asked for, with no plan read and nothing of its place in the log",
  flow(async (world, handle) => {
    const own = await answer(await listen(world, handle, PSALM_23));
    assertEquals([own.part, own.voice, own.translation], [1, "google", "BSB"]);
    assert(own.url.includes(`/object/sign/${AUDIO_BUCKET}/google/PSA/23/whole/1-`), own.url);
    assertEquals(
      [world.ttsCalls.length, world.planDownloads.length],
      [1, 0],
      "spoken once, and no plan's file is read",
    );
    const plans = await answer(await listen(world, handle, PSALM, { sub: "user_other" }));
    assertEquals([plans.url, plans.durationMs, plans.parts], [own.url, own.durationMs, own.parts]);
    assertEquals(world.ttsCalls.length, 1, "the plan's reading is that file");
    assertEquals(lastLog(world).reason, "found");
    // A chapter of several parts: each by its number, and one past the last is NOT_FOUND.
    const parts = buildReadingScript(blocksOf("DEU_31", "DEU", 31), { book: "DEU", chapter: 31, verses: null });
    assert(parts !== null && parts.length > 1);
    const last = await answer(
      await listen(world, handle, { chapter: { book: "DEU", chapter: 31 }, part: parts.length }),
    );
    assertEquals([last.part, last.parts], [parts.length, parts.length]);
    assertEquals(markupOf(world.ttsCalls.at(-1)!), parts.at(-1));
    await refused(
      await listen(world, handle, { chapter: { book: "DEU", chapter: 31 }, part: parts.length + 1 }),
      404,
      "NOT_FOUND",
    );
    assertEquals(restCalls(world), 0, "no table is touched");
    for (const line of world.logs) assert(!/PSA|DEU|Psalm|Deuteronomy|whole/.test(line), line);
  }),
);

Deno.test(
  "a chapter is whole or nothing: a verse range, a book or a chapter the Bible does not have, a part that is no number or any other key is refused before a book is read or a word is spoken; the switch off answers AUDIO_OFF",
  flow(async (world, handle) => {
    const nothing =
      () => [world.bibleCalls.length, world.ttsCalls.length, world.bibleAudioUploads.length, world.signs.length];
    for (
      const body of [
        { chapter: { book: "PSA", chapter: 23, first: 1, last: 3 }, part: 1 },
        { chapter: { book: "PSA", chapter: 23, verses: [1, 3] }, part: 1 },
        { chapter: { book: "XYZ", chapter: 1 }, part: 1 },
        { chapter: { book: "PSA", chapter: 0 }, part: 1 },
        { chapter: { book: "PSA", chapter: 1.5 }, part: 1 },
        { chapter: { book: "PSA", chapter: "23" }, part: 1 },
        { chapter: "PSA 23", part: 1 },
        { chapter: { book: "PSA", chapter: 23 } },
        { chapter: { book: "PSA", chapter: 23 }, part: 0 },
        { chapter: { book: "PSA", chapter: 23 }, part: 1, day: 1 },
        { chapter: { book: "PSA", chapter: 23 }, part: 1, translation: "NIV" },
        { chapter: { book: "PSA", chapter: 23 }, part: 1, planId: PLAN.id },
      ]
    ) {
      await refused(await listen(world, handle, body), 400, "INVALID_REQUEST", JSON.stringify(body));
    }
    await refused(await listen(world, handle, { chapter: { book: "PSA", chapter: 151 }, part: 1 }), 404, "NOT_FOUND");
    await refused(await listen(world, handle, { chapter: { book: "JUD", chapter: 2 }, part: 1 }), 404, "NOT_FOUND");
    assertEquals(nothing(), [0, 0, 0, 0]);
    Deno.env.delete("BIBLE_AUDIO_ENABLED");
    await refused(await listen(world, handle, PSALM_23), 503, "AUDIO_OFF");
    assertEquals(nothing(), [0, 0, 0, 0]);
  }),
);

Deno.test(
  "a whole chapter in another translation is that translation's own file, and the BSB while the translations' switch is off",
  flow(async (world, handle) => {
    const off = await answer(await listen(world, handle, { ...PSALM_23, translation: "KJV" }));
    assertEquals(off.translation, "BSB");
    bibleTranslationsOn();
    const kjv = await answer(await listen(world, handle, { ...PSALM_23, translation: "KJV" }));
    assertEquals(kjv.translation, "KJV");
    assert(kjv.url !== off.url, "its own file");
    assertEquals(world.ttsCalls.length, 2);
  }),
);

// ---- the verse of the day (prompt 51)

const JOHN_3_16 = { verseOfDay: { book: "JHN", chapter: 3, first: 16, last: 16 } };
const PHILIPPIANS_4_6 = { verseOfDay: { book: "PHP", chapter: 4, first: 6, last: 7 } };
const nothingDone = (world: World) => [
  world.planDownloads.length,
  world.bibleCalls.length,
  world.ttsCalls.length,
  world.bibleAudioUploads.length,
  world.signs.length,
];

Deno.test(
  "the verse of the day is made once and kept: its name, a pause and its verses in one part; the next ask, from another account on another instance, signs the same file without speech",
  flow(async (world, handle) => {
    const parts = buildReadingScript(blocksOf("PHP_4", "PHP", 4), { book: "PHP", chapter: 4, verses: [6, 7] });
    assert(parts !== null && parts.length === 1, "one part");
    assert(parts[0].startsWith("Philippians chapter 4, verses 6 through 7. [pause short] "), parts[0].slice(0, 60));
    const body = await answer(await listen(world, handle, PHILIPPIANS_4_6));
    assertEquals([body.part, body.parts, body.voice, body.translation], [1, 1, "google", "BSB"]);
    assertEquals([body.durationMs, body.readingMs], [FIXTURE_WAV_MS, FIXTURE_WAV_MS]);
    assert(body.url.includes(`/object/sign/${AUDIO_BUCKET}/google/PHP/4/6-7/1-`), body.url);
    assertEquals(world.ttsCalls.map(markupOf), parts);
    assertEquals(lastLog(world).reason, "made");
    const again = await answer(await listen(world, newHandle(), PHILIPPIANS_4_6, { sub: "user_other" }));
    assertEquals(again, body);
    assertEquals([world.ttsCalls.length, world.bibleAudioUploads.length, lastLog(world).reason], [1, 1, "found"]);
    assertEquals([world.planDownloads.length, restCalls(world), world.geminiCalls.length], [0, 0, 0]);
    // A single verse is named as one.
    await listen(world, handle, JOHN_3_16);
    assert(markupOf(world.ttsCalls[1]).startsWith("John chapter 3, verse 16. [pause short] "));
  }),
);

Deno.test(
  "the verse of the day in the KJV is read from the KJV into a file of its own, and the answer says KJV; with the translations' switch off the same ask is served in the BSB",
  flow(async (world, handle) => {
    const off = await answer(await listen(world, handle, { ...JOHN_3_16, translation: "KJV" }));
    assertEquals(off.translation, "BSB");
    bibleTranslationsOn();
    const kjv = await answer(await listen(world, handle, { ...JOHN_3_16, translation: "KJV" }));
    assertEquals([kjv.part, kjv.parts, kjv.translation], [1, 1, "KJV"]);
    const place = { book: "JHN" as const, chapter: 3, verses: [16, 16] as [number, number] };
    assertEquals(world.ttsCalls.map(markupOf), [
      ...buildReadingScript(blocksOf("JHN_3", "JHN", 3), place)!,
      ...buildReadingScript(blocksOf("KJV/JHN_3", "JHN", 3, "eng_kjv"), place)!,
    ]);
    const paths = world.bibleAudioUploads.map((upload) => upload.path);
    assert(paths.every((path) => /^google\/JHN\/3\/16-16\/1-[0-9a-f]{16}\.wav$/.test(path)), paths.join());
    assertEquals(new Set(paths).size, 2, "each translation is its own file");
  }),
);

Deno.test(
  "a passage outside the calendar is NOT_FOUND, with no read of the store and no word spoken: another verse, a longer range, a book there is not",
  flow(async (world, handle) => {
    for (
      const place of [
        { book: "JHN", chapter: 3, first: 18, last: 18 },
        { book: "JHN", chapter: 3, first: 16, last: 18 },
        { book: "PHP", chapter: 4, first: 6, last: 6 },
        { book: "PSA", chapter: 23, first: 1, last: 6 },
        { book: "jhn", chapter: 3, first: 16, last: 16 },
        { book: "XYZ", chapter: 1, first: 1, last: 1 },
      ]
    ) {
      await refused(await listen(world, handle, { verseOfDay: place }), 404, "NOT_FOUND", JSON.stringify(place));
      assertEquals(lastLog(world).reason, "no_verse_of_day");
    }
    assertEquals(nothingDone(world), [0, 0, 0, 0, 0]);
  }),
);

Deno.test(
  "a body that mixes the two shapes, or a place that is not four plain values, is INVALID_REQUEST, and nothing is read",
  flow(async (world, handle) => {
    const { verseOfDay } = JOHN_3_16;
    for (
      const body of [
        { ...PSALM, ...JOHN_3_16 },
        { ...JOHN_3_16, part: 1 },
        { ...JOHN_3_16, date: "2027-02-03" },
        { ...JOHN_3_16, translation: "NIV" },
        { ...JOHN_3_16, translation: null },
        { verseOfDay: null },
        { verseOfDay: "John 3:16" },
        { verseOfDay: [verseOfDay] },
        { verseOfDay: { ...verseOfDay, first: "16" } },
        { verseOfDay: { ...verseOfDay, last: 15 } },
        { verseOfDay: { ...verseOfDay, chapter: 0 } },
        { verseOfDay: { ...verseOfDay, month: 2 } },
        { verseOfDay: { book: "JHN", chapter: 3 } },
      ]
    ) {
      await refused(await listen(world, handle, body), 400, "INVALID_REQUEST", JSON.stringify(body));
    }
    assertEquals(nothingDone(world), [0, 0, 0, 0, 0]);
  }),
);

Deno.test(
  "while the audio switch is off the verse of the day is AUDIO_OFF, and nothing is read or made",
  flow(async (world, handle) => {
    Deno.env.delete("BIBLE_AUDIO_ENABLED");
    await refused(await listen(world, handle, JOHN_3_16), 503, "AUDIO_OFF");
    assertEquals(nothingDone(world), [0, 0, 0, 0, 0]);
  }),
);

Deno.test(
  "the log says how the verse of the day went and never which verse: no book, chapter, verse, translation, path or word",
  flow(async (world, handle) => {
    bibleTranslationsOn();
    await listen(world, handle, { ...JOHN_3_16, translation: "KJV" });
    await listen(world, handle, { ...JOHN_3_16, translation: "KJV" });
    await listen(world, handle, { verseOfDay: { book: "JHN", chapter: 3, first: 18, last: 18 } });
    const lines = world.logs.map((line) => JSON.parse(line));
    assertEquals(lines.map((line) => line.reason), ["made", "found", "no_verse_of_day"]);
    for (const line of lines) {
      assertEquals(Object.keys(line).sort(), Object.keys(blankLogLine({ requestId: "x", status: 200 })).sort());
      const said = JSON.stringify({ ...line, requestId: "", user: "" });
      for (const word of ["JHN", "John", "KJV", "google/", ".wav", "loved", "chapter"]) {
        assert(!said.includes(word), `the log holds "${word}"`);
      }
    }
  }),
);
