import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { BIBLE_HOST, installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { BibleBlock, ReadBibleError, ReadBibleResponse } from "../process-entry/contracts.ts";
import { tidyVerse } from "../_shared/bible/helloao.ts";
import { handle } from "./handler.ts";

// read-bible (prompt 43): one chapter of the Berean Standard Bible for the Bible tab, read by the server from the Bible API
// (the fake world serves the real chapters in _shared/bible/fixtures).

const USER = "user_reader";
const fixtureJson = (name: string) =>
  JSON.parse(Deno.readTextFileSync(new URL(`../_shared/bible/fixtures/${name}.simple.json`, import.meta.url)));

function flow(work: (world: World) => Promise<void>) {
  return async () => {
    const world = installWorld();
    try {
      await work(world);
    } finally {
      world.restore();
    }
  };
}

const read = (world: World, body: unknown, options: Parameters<typeof post>[3] = {}) =>
  post(world, handle, body, { sub: USER, ...options });
const answer = async (response: Response) => (await response.json()) as ReadBibleResponse;
const failure = async (response: Response) => (await response.json()) as ReadBibleError;
const lastLog = (world: World) => JSON.parse(world.logs.at(-1)!);

type Verse = Extract<BibleBlock, { type: "verse" }>;
const versesOf = (blocks: BibleBlock[]) => blocks.filter((block): block is Verse => block.type === "verse");
const count = (blocks: BibleBlock[], type: BibleBlock["type"]) => blocks.filter((block) => block.type === type).length;

Deno.test(
  "a chapter is read by its book and number: its headings, paragraphs and verses, with the book's name and chapter count",
  flow(async (world) => {
    const response = await read(world, { bookId: "DEU", chapter: 31 });
    assertEquals(response.status, 200);
    const body = await answer(response);
    assertEquals(
      { bookId: body.bookId, bookName: body.bookName, chapter: body.chapter, chapters: body.chapters },
      { bookId: "DEU", bookName: "Deuteronomy", chapter: 31, chapters: 34 },
    );
    assertEquals(body.highlight, null);
    assertEquals([count(body.blocks, "heading"), count(body.blocks, "paragraph"), count(body.blocks, "verse")], [
      5,
      17,
      30,
    ]);
    assertEquals(body.blocks[0], { type: "heading", text: "Joshua to Succeed Moses" });
    assertEquals(world.bibleCalls.map((call) => call.url.href), [`https://${BIBLE_HOST}/api/BSB/DEU/31.simple.json`]);
    assertEquals(world.geminiCalls.length, 0, "no model is asked");
    assertEquals(world.requests.length, 0, "the database is not touched");
  }),
);

Deno.test(
  "a psalm keeps its poetry lines (PSA 23), and the book of Psalms is named as the picker names it",
  flow(async (world) => {
    const body = await answer(await read(world, { bookId: "PSA", chapter: 23 }));
    assertEquals([body.bookName, body.chapters], ["Psalms", 150]);
    const verses = versesOf(body.blocks);
    assertEquals(verses.length, 6);
    assert(verses.every((verse) => verse.poetic));
    assertEquals(verses[0], {
      type: "verse",
      number: 1,
      text: "The LORD is my shepherd;\nI shall not want.",
      poetic: true,
    });
  }),
);

Deno.test(
  "each verse is the API's text after tidyVerse, character for character",
  flow(async (world) => {
    for (const [name, bookId, chapter] of [["PSA_9", "PSA", 9], ["DEU_31", "DEU", 31], ["PHP_4", "PHP", 4]] as const) {
      const body = await answer(await read(world, { bookId, chapter }));
      const raw = fixtureJson(name).chapter.content.filter((item: { type: string }) => item.type === "verse") as {
        number: number;
        text: string;
      }[];
      assertEquals(
        versesOf(body.blocks).map((verse) => [verse.number, verse.text]),
        raw.map((item) => [item.number, tidyVerse(item.text)]),
        name,
      );
    }
    // Two verses of Psalm 9 come from the API with Selah glued on; the answer gives them their space.
    const psalm = await answer(await read(world, { bookId: "PSA", chapter: 9 }));
    const verse20 = versesOf(psalm.blocks).find((verse) => verse.number === 20);
    assertEquals(verse20?.text, "Lay terror upon them, O LORD;\nlet the nations know they are but men. Selah");
  }),
);

Deno.test(
  "a reflection's reference opens its chapter with the passage marked (Philippians 4:6–7)",
  flow(async (world) => {
    const response = await read(world, { reference: "Philippians 4:6–7" });
    assertEquals(response.status, 200);
    const body = await answer(response);
    assertEquals(
      { bookId: body.bookId, bookName: body.bookName, chapter: body.chapter, chapters: body.chapters },
      { bookId: "PHP", bookName: "Philippians", chapter: 4, chapters: 4 },
    );
    assertEquals(body.highlight, { start: 6, end: 7 });
    assertEquals(versesOf(body.blocks).length, 23);
    // One verse, and the spelling older rows may hold.
    assertEquals((await answer(await read(world, { reference: "John 3:16" }))).highlight, { start: 16, end: 16 });
    const older = await answer(await read(world, { reference: "Psalms 23:1-3" }));
    assertEquals([older.bookId, older.chapter, older.highlight], ["PSA", 23, { start: 1, end: 3 }]);
  }),
);

Deno.test(
  "a reference to a whole chapter has no highlight (Psalm 23)",
  flow(async (world) => {
    const body = await answer(await read(world, { reference: "Psalm 23" }));
    assertEquals([body.bookId, body.chapter, body.highlight], ["PSA", 23, null]);
    assertEquals(versesOf(body.blocks).length, 6);
  }),
);

Deno.test(
  "a chapter past the book's count and a book the Bible does not have are NOT_FOUND, and the Bible is not asked",
  flow(async (world) => {
    const missing: [string, unknown][] = [
      ["chapter 5 of Philippians", { bookId: "PHP", chapter: 5 }],
      ["chapter 0", { bookId: "PHP", chapter: 0 }],
      ["Psalm 151", { bookId: "PSA", chapter: 151 }],
      ["an unknown book id", { bookId: "XYZ", chapter: 1 }],
      ["a book id in lowercase", { bookId: "php", chapter: 4 }],
      ["a reference past the count", { reference: "Philippians 5:1" }],
      ["a whole chapter past the count", { reference: "Psalm 151" }],
      ["a reference to an unknown book", { reference: "Hezekiah 1:1" }],
    ];
    for (const [what, body] of missing) {
      const response = await read(world, body);
      assertEquals(response.status, 404, what);
      const json = await failure(response);
      assertEquals(json.error.code, "NOT_FOUND", what);
      assertEquals(Object.keys(json.error).sort(), ["code", "message", "requestId"], what);
    }
    assertEquals(world.bibleCalls.length, 0);
  }),
);

Deno.test(
  "a chapter the API says it does not have is NOT_FOUND too",
  flow(async (world) => {
    world.bible.set("JHN/3", { kind: "status", status: 404 });
    const response = await read(world, { bookId: "JHN", chapter: 3 });
    assertEquals(response.status, 404);
    assertEquals((await failure(response)).error.code, "NOT_FOUND");
    assertEquals(world.bibleCalls.length, 1, "a 404 is not tried again");
  }),
);

Deno.test(
  "a request that is not a clear request for one chapter is refused before the Bible is asked",
  flow(async (world) => {
    const bad: [string, () => Promise<Response>][] = [
      ["an empty body", () => read(world, {})],
      ["a book id that is a number", () => read(world, { bookId: 7, chapter: 1 })],
      ["no chapter", () => read(world, { bookId: "JHN" })],
      ["a chapter that is text", () => read(world, { bookId: "JHN", chapter: "3" })],
      ["a chapter that is not whole", () => read(world, { bookId: "JHN", chapter: 3.5 })],
      ["both forms at once", () => read(world, { bookId: "JHN", chapter: 3, reference: "John 3" })],
      ["a reference that is a number", () => read(world, { reference: 5 })],
      ["an empty reference", () => read(world, { reference: "" })],
      ["a reference that is not one", () => read(world, { reference: "hello there" })],
      ["a book with no chapter", () => read(world, { reference: "John" })],
      ["a passage longer than a reflection's", () => read(world, { reference: "John 3:1–21" })],
      ["a reference far too long", () => read(world, { reference: `John 3:16 ${"x".repeat(200)}` })],
      ["a list", () => read(world, [{ bookId: "JHN", chapter: 3 }])],
      ["a body that is not JSON", () => read(world, null, { raw: "{ broken" })],
      ["a body that is far too big", () => read(world, { bookId: "JHN", chapter: 3, pad: "x".repeat(70_000) })],
    ];
    for (const [what, send] of bad) {
      const response = await send();
      assertEquals(response.status, 400, what);
      assertEquals((await failure(response)).error.code, "INVALID_REQUEST", what);
    }
    assertEquals(world.bibleCalls.length, 0);
  }),
);

Deno.test(
  "only POST is answered, and a request with no valid token is refused before the Bible is asked",
  flow(async (world) => {
    const preflight = await handle(new Request("https://x.test/", { method: "OPTIONS" }));
    assertEquals(preflight.status, 204);
    const get = await read(world, null, { method: "GET" });
    assertEquals(get.status, 405);
    assertEquals((await failure(get)).error.code, "METHOD_NOT_ALLOWED");

    const none = await read(world, { bookId: "JHN", chapter: 3 }, { token: null });
    assertEquals(none.status, 401);
    assertEquals((await failure(none)).error.code, "UNAUTHORIZED");
    const madeUp = await read(world, { bookId: "JHN", chapter: 3 }, { token: "not-a-token" });
    assertEquals(madeUp.status, 401);
    const expired = await read(world, { bookId: "JHN", chapter: 3 }, {
      token: await world.token({ sub: USER }, { expiresIn: -120 }),
    });
    assertEquals(expired.status, 401);
    assertEquals(world.bibleCalls.length, 0);
  }),
);

Deno.test(
  "an API failure is BIBLE_UNAVAILABLE after one more try, and is asked for again next time",
  flow(async (world) => {
    for (const reply of [{ kind: "status", status: 503 }, { kind: "network" }] as const) {
      world.bible.set("JHN/3", reply);
      const before = world.bibleCalls.length;
      const response = await read(world, { bookId: "JHN", chapter: 3 });
      assertEquals(response.status, 503, reply.kind);
      const json = await failure(response);
      assertEquals(json.error.code, "BIBLE_UNAVAILABLE", reply.kind);
      assertEquals(json.error.message, "We couldn’t open this chapter. Please try again.");
      assertEquals(world.bibleCalls.length - before, 2, `${reply.kind}: one try and one more`);
    }
    // A reply that is not the chapter (another translation) is not tried again.
    world.bible.set("JHN/3", { kind: "json", body: { ...fixtureJson("JHN_3"), translation: { id: "KJV" } } });
    const before = world.bibleCalls.length;
    assertEquals((await read(world, { bookId: "JHN", chapter: 3 })).status, 503);
    assertEquals(world.bibleCalls.length - before, 1);
    // The Bible is back: the failure was not kept.
    world.bible.delete("JHN/3");
    const back = await read(world, { bookId: "JHN", chapter: 3 });
    assertEquals(back.status, 200);
    assertEquals(versesOf((await answer(back)).blocks).length, 4);
  }),
);

Deno.test(
  "a chapter read once is answered from the instance's cache, and the log says which",
  flow(async (world) => {
    assertEquals((await read(world, { bookId: "JHN", chapter: 3 })).status, 200);
    assertEquals(lastLog(world).reason, "fetched");
    assertEquals((await read(world, { reference: "John 3:16" })).status, 200);
    assertEquals(lastLog(world).reason, "cached");
    assertEquals(world.bibleCalls.length, 1);
  }),
);

Deno.test(
  "the log line holds no book, chapter, reference or word of the text, and no token or user id",
  flow(async (world) => {
    const token = await world.token({ sub: USER });
    assertEquals((await read(world, { reference: "Philippians 4:6–7" }, { token })).status, 200);
    assertEquals((await read(world, { bookId: "PSA", chapter: 23 }, { token })).status, 200);
    assertEquals((await read(world, { bookId: "PHP", chapter: 9 }, { token })).status, 404);
    world.bible.set("JHN/3", { kind: "status", status: 503 });
    assertEquals((await read(world, { bookId: "JHN", chapter: 3 }, { token })).status, 503);
    assertEquals(world.logs.length, 4);

    const lines = world.logs.map((text) => JSON.parse(text));
    // Only these fields ever hold something: the rest of the allow-listed line stays empty.
    const empty = new Set([null, 0]);
    for (const line of lines) {
      const said = Object.keys(line).filter((key) => !empty.has(line[key])).sort();
      for (const key of said) {
        assert(
          ["authMs", "bibleMs", "code", "reason", "requestId", "status", "totalMs", "user"].includes(key),
          `the log must not fill ${key}`,
        );
      }
      assert(/^[0-9a-f]{8}$/.test(line.user), "the user is a short hash");
    }
    assertEquals(lines.map((line) => [line.status, line.code, line.reason]), [
      [200, null, "fetched"],
      [200, null, "fetched"],
      [404, "NOT_FOUND", "no_chapter"],
      [503, "BIBLE_UNAVAILABLE", "bible_transient"],
    ]);
    const text = world.logs.join("\n");
    for (
      const word of [
        USER,
        token,
        "Philippians",
        "PHP",
        "Psalm",
        "PSA",
        "JHN",
        "John",
        "4:6",
        "Be anxious",
        "shepherd",
        "LORD",
      ]
    ) {
      assert(!text.includes(word), `the log must not contain: ${word}`);
    }
  }),
);
