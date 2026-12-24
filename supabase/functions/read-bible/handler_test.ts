import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { bibleTranslationsOn, installWorld, post, SUPABASE_URL, type World } from "../process-entry/testing/fakes.ts";
import type { BibleBlock, ReadBibleError, ReadBibleResponse, WholeBibleResponse } from "../process-entry/contracts.ts";
import { buildBookFile } from "../_shared/bible/bookFile.ts";
import { bookById, BSB_BOOKS } from "../_shared/bible/books.ts";
import { tidyVerse } from "../_shared/bible/helloao.ts";
import { handle } from "./handler.ts";

// read-bible (prompt 43): one chapter for the Bible tab, read by the server from the Bible GraceHush keeps (prompt 43b: the
// bible-text bucket, which the fake world builds from the real chapters in _shared/bible/fixtures), in the translation asked.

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
const downloads = (world: World) => world.bibleCalls.map((call) => call.url.pathname);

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
    assertEquals(downloads(world), ["/storage/v1/object/bible-text/BSB-DEU.json"]);
    assertEquals([body.translation, body.translations], ["BSB", ["BSB"]]);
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
  "each verse is the service's text after tidyVerse, character for character, as the build made the book",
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
    // Two verses of Psalm 9 came from the service with Selah glued on; the answer gives them their space.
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
  "a passage of any length inside its chapter opens with its verses marked (John 3:1–21)",
  flow(async (world) => {
    const long = await read(world, { reference: "John 3:1–21" });
    assertEquals(long.status, 200);
    const body = await answer(long);
    assertEquals([body.bookId, body.chapter, body.highlight], ["JHN", 3, { start: 1, end: 21 }]);
    const psalm = await answer(await read(world, { reference: "Psalm 119:1–176" }));
    assertEquals([psalm.bookId, psalm.chapter, psalm.highlight], ["PSA", 119, { start: 1, end: 176 }]);
  }),
);

Deno.test(
  "every whole chapter of the shared list opens as it says, with nothing marked",
  flow(async (world) => {
    type Shared = { text: string; bookId: string; chapter: number; first: number | null };
    const list: Shared[] = JSON.parse(
      Deno.readTextFileSync(new URL("../../tests/bible-search/references.json", import.meta.url)),
    );
    const whole = list.filter((item) => item.first === null);
    assert(whole.length >= BSB_BOOKS.length, "one for each book at least");
    for (const { text, bookId, chapter } of whole) {
      const body = await answer(await read(world, { reference: text }));
      assertEquals([body.bookId, body.chapter, body.highlight], [bookId, chapter, null], text);
    }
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
  "a book's file missing from the bucket is BIBLE_UNAVAILABLE at once, with no second try",
  flow(async (world) => {
    world.bible.set("JHN/3", { kind: "status", status: 404 });
    const response = await read(world, { bookId: "JHN", chapter: 3 });
    assertEquals(response.status, 503);
    assertEquals((await failure(response)).error.code, "BIBLE_UNAVAILABLE");
    assertEquals(world.bibleCalls.length, 1, "a missing file is not tried again");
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
      ["a passage that runs backwards", () => read(world, { reference: "John 3:21–1" })],
      ["a passage from verse 0", () => read(world, { reference: "John 3:0–4" })],
      ["a passage that runs into the next chapter", () => read(world, { reference: "John 3:16–4:3" })],
      ["a reference far too long", () => read(world, { reference: `John 3:16 ${"x".repeat(200)}` })],
      ["a list", () => read(world, [{ bookId: "JHN", chapter: 3 }])],
      ["a body that is not JSON", () => read(world, null, { raw: "{ broken" })],
      ["a body that is far too big", () => read(world, { bookId: "JHN", chapter: 3, pad: "x".repeat(70_000) })],
      ["a translation GraceHush does not keep", () => read(world, { bookId: "JHN", chapter: 3, translation: "NIV" })],
      ["a translation in lowercase", () => read(world, { bookId: "JHN", chapter: 3, translation: "kjv" })],
      ["a translation that is a number", () => read(world, { reference: "John 3:16", translation: 1 })],
      ["a translation that is null", () => read(world, { bookId: "JHN", chapter: 3, translation: null })],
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
  "a failed download is BIBLE_UNAVAILABLE after one more try, and the book is read again next time",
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
    // A broken file (here, a chapter of another translation in the BSB's book) came whole: it is not tried again.
    world.bible.set("JHN/3", { kind: "json", body: { ...fixtureJson("JHN_3"), translation: { id: "eng_kjv" } } });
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
  "a book read once is answered from the instance's copy, every chapter of it, and the log says which",
  flow(async (world) => {
    assertEquals((await read(world, { bookId: "JHN", chapter: 3 })).status, 200);
    assertEquals(lastLog(world).reason, "fetched");
    assertEquals((await read(world, { reference: "John 3:16" })).status, 200);
    assertEquals(lastLog(world).reason, "cached");
    assertEquals((await read(world, { bookId: "JHN", chapter: 1 })).status, 200);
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
      [503, "BIBLE_UNAVAILABLE", "bible_unavailable"],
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
        "bible-text",
        ".json",
      ]
    ) {
      assert(!text.includes(word), `the log must not contain: ${word}`);
    }
  }),
);

Deno.test(
  "the switch off: a chapter is read in the BSB whatever is asked, and the answer offers the BSB alone",
  flow(async (world) => {
    for (const translation of ["KJV", "WEB", "ASV", undefined]) {
      const body = await answer(await read(world, { bookId: "PSA", chapter: 23, translation }));
      assertEquals([body.translation, body.translations], ["BSB", ["BSB"]], String(translation));
    }
    assertEquals(downloads(world), ["/storage/v1/object/bible-text/BSB-PSA.json"]);
  }),
);

Deno.test(
  "the switch on: a chapter is read in the translation asked, the answer says which and offers the four",
  flow(async (world) => {
    bibleTranslationsOn();
    const kjv = await answer(await read(world, { bookId: "JHN", chapter: 3, translation: "KJV" }));
    assertEquals([kjv.translation, kjv.translations], ["KJV", ["BSB", "KJV", "WEB", "ASV"]]);
    const sixteen = versesOf(kjv.blocks).find((verse) => verse.number === 16);
    assert(sixteen?.text.startsWith("For God so loved the world, that he gave his only begotten Son"), sixteen?.text);
    assertEquals(versesOf(kjv.blocks).length, 36);
    assert(!JSON.stringify(kjv.blocks).includes("¶"), "the KJV's paragraph sign is gone");
    const web = await answer(await read(world, { reference: "John 3:16", translation: "WEB" }));
    assertEquals([web.translation, web.highlight], ["WEB", { start: 16, end: 16 }]);
    const asv = await answer(await read(world, { bookId: "PSA", chapter: 3, translation: "ASV" }));
    assertEquals(asv.translation, "ASV");
    assert(versesOf(asv.blocks).some((verse) => verse.text.includes("O Jehovah")));
    // A build before 1.6 asks for none: it is answered in the BSB.
    const older = await answer(await read(world, { bookId: "JHN", chapter: 3 }));
    assertEquals(older.translation, "BSB");
    assertEquals(versesOf(older.blocks).length, 4);
    assertEquals(downloads(world).map((path) => path.split("/").at(-1)), [
      "KJV-JHN.json",
      "WEB-JHN.json",
      "ASV-PSA.json",
      "BSB-JHN.json",
    ]);
  }),
);

// The whole Bible, for the phone to keep (prompt 53).
const wholeOf = async (response: Response) => (await response.json()) as WholeBibleResponse;
const versions = (body: WholeBibleResponse) => body.books.map((book) => book.version);

Deno.test(
  "the whole Bible is a link to each of the 66 books in the Bible's order, with its file's own mark, and no book is read",
  flow(async (world) => {
    const response = await read(world, { whole: true });
    assertEquals(response.status, 200);
    const body = await wholeOf(response);
    assertEquals(Object.keys(body).sort(), ["books", "translation", "translations"]);
    assertEquals([body.translation, body.translations], ["BSB", ["BSB"]]);
    assertEquals(body.books.map((book) => book.bookId), BSB_BOOKS.map((book) => book.id));
    for (const book of body.books) {
      assertEquals(Object.keys(book).sort(), ["bookId", "url", "version"], book.bookId);
      assert(/^[0-9a-f]{32}$/.test(book.version), `${book.bookId}: the mark has no quotes`);
      const url = new URL(book.url);
      assertEquals(
        [url.origin, url.pathname, url.searchParams.get("token")],
        [SUPABASE_URL, `/storage/v1/object/sign/bible-text/BSB-${book.bookId}.json`, "signed-test-token"],
      );
    }
    assertEquals(new Set(versions(body)).size, 66, "each book has a mark of its own");
    assertEquals(downloads(world), ["/storage/v1/object/list/bible-text", "/storage/v1/object/sign/bible-text"]);
    assertEquals((world.bibleCalls[1].json as { expiresIn: number }).expiresIn, 3600, "a link is good for an hour");
    assertEquals([world.requests.length, world.geminiCalls.length], [0, 0], "no table and no model");
  }),
);

Deno.test(
  "a book's version stays while its file stays, and changes with that file alone",
  flow(async (world) => {
    const before = await wholeOf(await read(world, { whole: true }));
    assertEquals(versions(await wholeOf(await read(world, { whole: true }))), versions(before));
    const repaired = Array.from({ length: bookById("JHN")!.chapters }, (_, index): BibleBlock[] => [
      { type: "verse", number: 1, text: `A repaired verse of chapter ${index + 1}.`, poetic: false },
    ]);
    const file = JSON.stringify(buildBookFile("BSB", "JHN", repaired));
    world.bibleTextFiles.set("BSB-JHN.json", new TextEncoder().encode(file));
    const after = await wholeOf(await read(world, { whole: true }));
    const changed = after.books.filter((book, index) => book.version !== before.books[index].version);
    assertEquals(changed.map((book) => book.bookId), ["JHN"]);
  }),
);

Deno.test(
  "the whole Bible comes in the translation asked while the switch is on, and in the BSB while it is off",
  flow(async (world) => {
    const files = (body: WholeBibleResponse) =>
      new Set(body.books.map((book) => new URL(book.url).pathname.split("/").at(-1)!.slice(0, 4)));
    const off = await wholeOf(await read(world, { whole: true, translation: "KJV" }));
    assertEquals([off.translation, off.translations, [...files(off)]], ["BSB", ["BSB"], ["BSB-"]]);
    bibleTranslationsOn();
    const on = await wholeOf(await read(world, { whole: true, translation: "KJV" }));
    assertEquals([on.translation, on.translations, [...files(on)]], ["KJV", ["BSB", "KJV", "WEB", "ASV"], ["KJV-"]]);
    assertEquals(on.books.length, 66);
    const none = await wholeOf(await read(world, { whole: true }));
    assertEquals([none.translation, [...files(none)]], ["BSB", ["BSB-"]]);
  }),
);

Deno.test(
  "a Bible with a book missing, or a bucket that cannot be listed or signed, is BIBLE_UNAVAILABLE, and nothing of it is kept",
  flow(async (world) => {
    const broken: [string, () => void, () => void][] = [
      [
        "a book missing",
        () => world.bible.set("OBA/1", { kind: "status", status: 404 }),
        () => world.bible.delete("OBA/1"),
      ],
      ["a list that fails", () => world.fail.storageList = 1, () => {}],
      ["a signing that fails", () => world.fail.storageSign = 1, () => {}],
    ];
    for (const [what, breakIt, mend] of broken) {
      breakIt();
      const response = await read(world, { whole: true });
      assertEquals(response.status, 503, what);
      const json = await failure(response);
      assertEquals(json.error.code, "BIBLE_UNAVAILABLE", what);
      assertEquals(Object.keys(json.error).sort(), ["code", "message", "requestId"], what);
      mend();
      assertEquals((await read(world, { whole: true })).status, 200, `${what}: the next one is asked again`);
    }
  }),
);

Deno.test(
  "the whole Bible is asked for alone: beside a book, a chapter or a reference, or with any other value, it is refused",
  flow(async (world) => {
    const bad: [string, unknown][] = [
      ["with a book", { whole: true, bookId: "JHN" }],
      ["with a book and a chapter", { whole: true, bookId: "JHN", chapter: 3 }],
      ["with a chapter", { whole: true, chapter: 3 }],
      ["with a reference", { whole: true, reference: "John 3:16" }],
      ["false", { whole: false }],
      ["false beside a book and a chapter", { whole: false, bookId: "JHN", chapter: 3 }],
      ["the word true", { whole: "true" }],
      ["a number", { whole: 1 }],
      ["null", { whole: null }],
      ["null beside a reference", { whole: null, reference: "John 3:16" }],
      ["a translation GraceHush does not keep", { whole: true, translation: "NIV" }],
      ["a translation that is null", { whole: true, translation: null }],
    ];
    for (const [what, body] of bad) {
      const response = await read(world, body);
      assertEquals(response.status, 400, what);
      assertEquals((await failure(response)).error.code, "INVALID_REQUEST", what);
    }
    const none = await read(world, { whole: true }, { token: null });
    assertEquals(none.status, 401);
    assertEquals(world.bibleCalls.length, 0);
  }),
);

Deno.test(
  "the log says that the whole Bible was asked for, and never in which translation, nor a book or a link",
  flow(async (world) => {
    bibleTranslationsOn();
    const token = await world.token({ sub: USER });
    assertEquals((await read(world, { whole: true, translation: "KJV" }, { token })).status, 200);
    world.fail.storageList = 1;
    assertEquals((await read(world, { whole: true, translation: "KJV" }, { token })).status, 503);
    world.bibleListed = (files) => files.filter((file) => file.name !== "KJV-OBA.json");
    assertEquals((await read(world, { whole: true, translation: "KJV" }, { token })).status, 503);
    assertEquals((await read(world, { whole: true, bookId: "JHN" }, { token })).status, 400);
    const lines = world.logs.map((text) => JSON.parse(text));
    assertEquals(lines.map((line) => [line.status, line.code, line.reason]), [
      [200, null, "whole"],
      [503, "BIBLE_UNAVAILABLE", "whole"],
      [503, "BIBLE_UNAVAILABLE", "whole"],
      [400, "INVALID_REQUEST", "body_shape"],
    ]);
    const empty = new Set([null, 0]);
    for (const line of lines) {
      for (const key of Object.keys(line).filter((name) => !empty.has(line[name]))) {
        assert(
          ["authMs", "bibleMs", "code", "reason", "requestId", "status", "totalMs", "user"].includes(key),
          `the log must not fill ${key}`,
        );
      }
    }
    const text = world.logs.join("\n");
    for (
      const word of [USER, token, "KJV", "King", "OBA", "GEN", "JHN", "bible-text", ".json", "signed", "sign/", "http"]
    ) {
      assert(!text.includes(word), `the log must not contain: ${word}`);
    }
  }),
);
