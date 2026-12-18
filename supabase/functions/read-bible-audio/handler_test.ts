import { Buffer } from "node:buffer";

import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import {
  BIBLE_AUDIO_MAX_BYTES,
  bibleAudioOn,
  FIXTURE_WAV,
  FIXTURE_WAV_MS,
  type GoogleReply,
  installWorld,
  NARRATION_HOST,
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
import { fixtureJson as planFixture } from "../_shared/plans/fixtures/catalog.ts";
import { AUDIO_BUCKET, LINK_SECONDS, makeHandler } from "./handler.ts";

// read-bible-audio (prompt 46): one part of one reading of a plan's day, read by the devotional's Google voice the first time
// anyone asks and kept in the private bible-audio bucket, or a narrator's recording of the chapter copied once. The fake world
// serves the real chapters of _shared/bible/fixtures, Google's token and speech endpoints (a real WAV), the plan's file from the
// reading-plans bucket, Storage, and the Bible service's recordings.

const USER = "user_listener";
const PLAN: PlanInfo = { id: "fixture-audio", arrangement: "traditional", span: "1_year", totalDays: 3 };
const encoder = new TextEncoder();
const bibleJson = (name: string) =>
  JSON.parse(Deno.readTextFileSync(new URL(`../_shared/bible/fixtures/${name}.simple.json`, import.meta.url)));
const blocksOf = (name: string, book: UsfmBookId, chapter: number) => {
  const blocks = parseChapterBlocks(bibleJson(name), book, chapter);
  assert(blocks !== null, name);
  return blocks;
};
const DAVID = `https://${NARRATION_HOST}/api/BSB/DEU/31/audio/david.mp3`;
const MP3 = new Uint8Array(4_096).fill(1);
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
const chapterWithLinks = (name: string, links: Record<string, string>) => ({
  kind: "json" as const,
  body: { ...bibleJson(name), thisChapterAudioLinks: links },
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
    assertEquals([body.part, body.parts, body.voice], [1, parts.length, "google"]);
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
    assertEquals(world.bibleCalls.length, 1, "the chapter is read from the API once per instance");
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
  "recorded narration: a day of whole chapters is served from the narrator's recording, copied once from the Bible service's link into the bucket, in one part with no lengths; found the next time; a second part is NOT_FOUND",
  flow(async (world, handle) => {
    bibleAudioOn({ recorded: true, narrator: "david" });
    world.bible.set("DEU/31", chapterWithLinks("DEU_31", { david: DAVID, hays: DAVID.replace("david", "hays") }));
    world.narrations.set("/api/BSB/DEU/31/audio/david.mp3", MP3);
    const body = await answer(await listen(world, handle, DEUTERONOMY));
    assertEquals(body, { part: 1, parts: 1, url: body.url, durationMs: null, readingMs: null, voice: "recorded" });
    assert(body.url.includes(`/object/sign/${AUDIO_BUCKET}/recorded/david/DEU/31.mp3`), body.url);
    assertEquals(world.narrationCalls.map((call) => call.url.href), [DAVID]);
    assertEquals(world.bibleAudioUploads.map((upload) => [upload.path, upload.contentType, upload.upsert]), [[
      "recorded/david/DEU/31.mp3",
      "audio/mpeg",
      false,
    ]]);
    assertEquals(world.bibleAudio.get("recorded/david/DEU/31.mp3")?.length, MP3.length);
    assertEquals(world.ttsCalls.length, 0, "the voice is not asked");
    assertEquals([lastLog(world).reason, lastLog(world).tts], ["recorded_copied", null]);
    const again = await answer(await listen(world, newHandle(), DEUTERONOMY, { sub: "user_other" }));
    assertEquals(again, body);
    assertEquals(world.narrationCalls.length, 1, "copied once");
    assertEquals(lastLog(world).reason, "recorded_found");
    await refused(await listen(world, handle, { ...DEUTERONOMY, part: 2 }), 404, "NOT_FOUND");
    assertEquals(lastLog(world).reason, "no_part");
  }),
);

Deno.test(
  "recorded narration falls back to the Google voice when it is off, when the day holds a range, when the chapter has no link for the narrator, when the copy fails or is too big, and when the setting is not a narrator's key",
  flow(async (world, handle) => {
    world.bible.set("DEU/31", chapterWithLinks("DEU_31", { david: DAVID }));
    world.bible.set("PSA/23", chapterWithLinks("PSA_23", { david: DAVID.replace("DEU/31", "PSA/23") }));
    world.narrations.set("/api/BSB/DEU/31/audio/david.mp3", MP3);
    world.narrations.set("/api/BSB/PSA/23/audio/david.mp3", MP3);
    // Off (a fresh world): the Google voice, in parts.
    let body = await answer(await listen(world, handle, DEUTERONOMY));
    assertEquals(body.voice, "google");
    assert(body.parts > 1);
    // On, but the day holds a range (day 1): the psalm beside it is read by the voice too, so a day never changes voice.
    bibleAudioOn({ recorded: true, narrator: "david" });
    body = await answer(await listen(world, newHandle(), PSALM));
    assertEquals(body.voice, "google");
    // On, a day of whole chapters, but no link for this narrator.
    bibleAudioOn({ recorded: true, narrator: "hays" });
    body = await answer(await listen(world, newHandle(), DEUTERONOMY));
    assertEquals(body.voice, "google");
    assertEquals(world.narrationCalls.length, 0);
    // On, with a link, but the service is down (tried twice), or the file is too big.
    bibleAudioOn({ recorded: true, narrator: "david" });
    world.narrationQueue.push({ kind: "json", status: 503, body: "busy" }, { kind: "json", status: 503, body: "busy" });
    body = await answer(await listen(world, newHandle(), DEUTERONOMY));
    assertEquals([body.voice, world.narrationCalls.length], ["google", 2]);
    world.narrations.set("/api/BSB/DEU/31/audio/david.mp3", new Uint8Array(BIBLE_AUDIO_MAX_BYTES + 1));
    body = await answer(await listen(world, newHandle(), DEUTERONOMY));
    assertEquals(body.voice, "google");
    assert(world.bibleAudioUploads.every((upload) => upload.contentType === "audio/wav"), "no recording was stored");
    // A narrator setting that is not a key is off.
    Deno.env.set("BIBLE_AUDIO_NARRATOR", "David Cochran Heath");
    world.narrations.set("/api/BSB/DEU/31/audio/david.mp3", MP3);
    body = await answer(await listen(world, newHandle(), DEUTERONOMY));
    assertEquals(body.voice, "google");
    assertEquals(world.narrationCalls.length, 3);
    for (const line of world.logs) assertEquals(JSON.parse(line).code, null, line);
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
    bibleAudioOn({ recorded: true, narrator: "david" });
    world.bible.set("DEU/31", chapterWithLinks("DEU_31", { david: DAVID }));
    world.narrations.set("/api/BSB/DEU/31/audio/david.mp3", MP3);
    await listen(world, handle, PSALM);
    await listen(world, handle, PSALM);
    await listen(world, handle, { planId: PLAN.id, day: 1, position: 1, part: 1 });
    await listen(world, handle, DEUTERONOMY);
    await listen(world, handle, { ...PSALM, planId: "no-such-plan" });
    const lines = world.logs.map((line) => JSON.parse(line));
    assertEquals(lines.map((line) => line.reason), ["made", "found", "made", "recorded_copied", "no_plan"]);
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
      "recorded/",
      ".wav",
      ".mp3",
      "david",
      NARRATION_HOST,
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
