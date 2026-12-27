import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import { installWorld, type World } from "../../process-entry/testing/fakes.ts";
import type { BibleBlock } from "../../process-entry/contracts.ts";
import { buildBookFile, parseBookFile, versesOf } from "./bookFile.ts";
import { BSB_BOOKS, type UsfmBookId } from "./books.ts";
import { BOOKS_KEPT, readAhead, readBlocks, readVerses, signBooks, USUAL_BOOKS } from "./store.ts";

// The one reader of the Bible on the server (prompt 43b): a book's file from the private bible-text bucket, checked strictly and
// kept. The fake world builds every file from the fixtures with the build's own functions; world.bibleCalls holds each download.

async function withWorld(work: (world: World) => Promise<void>) {
  const world = installWorld();
  try {
    await work(world);
  } finally {
    world.restore();
  }
}

const downloads = (world: World) => world.bibleCalls.map((call) => call.url.pathname.split("/").at(-1));

const verse = (number: number, text = `Verse ${number}.`): BibleBlock => ({
  type: "verse",
  number,
  text,
  poetic: false,
});

Deno.test("a book's file is checked strictly: exactly the book it is named for, every chapter, read-bible's blocks only", () => {
  const one = [[
    { type: "heading", text: "Edom" } as BibleBlock,
    { type: "paragraph" } as BibleBlock,
    verse(1),
    verse(2),
  ]];
  const good = buildBookFile("BSB", "OBA", one);
  assertEquals(parseBookFile(JSON.parse(JSON.stringify(good)), "BSB", "OBA"), one);

  const withChapter = (blocks: unknown[]) => ({ ...good, chapters: [{ chapter: 1, blocks }] });
  const bad: [string, unknown][] = [
    ["another translation in the file", { ...good, translation: "KJV" }],
    ["another book in the file", { ...good, book: "JON" }],
    ["a key too many", { ...good, extra: true }],
    ["no chapters", { translation: "BSB", book: "OBA" }],
    ["one chapter too many", { ...good, chapters: [...good.chapters, { chapter: 2, blocks: [verse(1)] }] }],
    ["a chapter numbered wrongly", { ...good, chapters: [{ chapter: 2, blocks: [verse(1)] }] }],
    ["a chapter with a key too many", { ...good, chapters: [{ chapter: 1, blocks: [verse(1)], audio: {} }] }],
    ["a chapter with no verse", withChapter([{ type: "heading", text: "Edom" }, { type: "paragraph" }])],
    ["a verse numbered 0", withChapter([verse(0)])],
    ["a verse numbered 201", withChapter([verse(201)])],
    ["a verse numbered 1.5", withChapter([{ ...verse(1), number: 1.5 }])],
    ["a verse twice", withChapter([verse(1), verse(1)])],
    ["a verse with no text", withChapter([verse(1, "")])],
    ["a verse with no poetry flag", withChapter([{ type: "verse", number: 1, text: "One." }])],
    ["a verse with a key too many", withChapter([{ ...verse(1), audio: "x" }])],
    ["a heading with no text", withChapter([{ type: "heading", text: "" }, verse(1)])],
    ["a paragraph with a key too many", withChapter([{ type: "paragraph", text: "x" }, verse(1)])],
    ["a footnote", withChapter([{ type: "footnote", text: "A note." }, verse(1)])],
    ["not an object", "OBA"],
    ["nothing", null],
  ];
  for (const [what, file] of bad) assertEquals(parseBookFile(file, "BSB", "OBA"), null, what);
  // The name decides what the file must hold.
  assertEquals(parseBookFile(JSON.parse(JSON.stringify(good)), "KJV", "OBA"), null, "read as the KJV");
});

Deno.test("a book is downloaded once and kept: a second read says so, and its verses are its verse blocks", async () => {
  await withWorld(async (world) => {
    const first = await readBlocks("BSB", "JHN", 3);
    assert(first.ok && !first.cached);
    const second = await readBlocks("BSB", "JHN", 3);
    assert(second.ok && second.cached);
    assertEquals(second.blocks, first.blocks);
    const verses = await readVerses("BSB", "JHN", 3);
    assert(verses.ok);
    assertEquals([...verses.verses], [...versesOf(first.blocks)]);
    // Another chapter of the same book, from the same file.
    assert((await readBlocks("BSB", "JHN", 1)).ok);
    assertEquals(downloads(world), ["BSB-JHN.json"]);
  });
});

Deno.test(`${BOOKS_KEPT} books are kept per instance, and the one used longest ago goes first`, async () => {
  assertEquals(BOOKS_KEPT, 16);
  await withWorld(async (world) => {
    const books = BSB_BOOKS.slice(0, BOOKS_KEPT + 2).map((book) => book.id);
    for (const book of books.slice(0, BOOKS_KEPT)) assert((await readVerses("BSB", book, 1)).ok, book);
    assertEquals(world.bibleCalls.length, BOOKS_KEPT);
    // The first book is used again, so the second is now the one used longest ago.
    assert((await readBlocks("BSB", books[0], 1)).ok);
    assert((await readBlocks("BSB", books[BOOKS_KEPT], 1)).ok);
    assertEquals(world.bibleCalls.length, BOOKS_KEPT + 1);
    const kept = await readBlocks("BSB", books[0], 1);
    assert(kept.ok && kept.cached, "the book used again is still kept");
    const gone = await readBlocks("BSB", books[1], 1);
    assert(gone.ok && !gone.cached, "the book used longest ago was let go");
    assertEquals(downloads(world).slice(-2), [`BSB-${books[BOOKS_KEPT]}.json`, `BSB-${books[1]}.json`]);
  });
});

Deno.test("a missing file is UNAVAILABLE at once; a busy Storage, a dropped connection and a hang are tried once more", async () => {
  const cases: [string, (world: World) => void, number][] = [
    ["the file is not there", (world) => world.bible.set("PSA/23", { kind: "status", status: 404 }), 1],
    ["Storage is busy", (world) => world.bible.set("PSA/23", { kind: "status", status: 503 }), 2],
    ["the connection drops", (world) => world.bible.set("PSA/23", { kind: "network" }), 2],
    ["the download never ends", (world) => world.bible.set("PSA/23", { kind: "hang" }), 2],
  ];
  for (const [what, breakIt, tries] of cases) {
    await withWorld(async (world) => {
      breakIt(world);
      const started = Date.now();
      assertEquals(await readBlocks("BSB", "PSA", 23), { ok: false, kind: "UNAVAILABLE" }, what);
      assertEquals(world.bibleCalls.length, tries, what);
      assert(Date.now() - started < 3_000, `${what}: the timeout ended each try`);
      // Nothing of a failure is kept: the next read tries again, and reads the book once it is there.
      world.bible.delete("PSA/23");
      assert((await readVerses("BSB", "PSA", 23)).ok, what);
      assertEquals(world.bibleCalls.length, tries + 1, what);
    });
  }
});

Deno.test("a broken file is UNAVAILABLE and never kept: not JSON, another book's file, a file missing a chapter", async () => {
  await withWorld(async (world) => {
    const jonah = new TextEncoder().encode(JSON.stringify(buildBookFile("BSB", "JON", [[verse(1)], [verse(1)]])));
    const broken: [string, Uint8Array][] = [
      ["not JSON", new TextEncoder().encode("<html>maintenance</html>")],
      ["another book's file", jonah],
      ["a chapter short", new TextEncoder().encode(JSON.stringify(buildBookFile("BSB", "OBA", [])))],
    ];
    for (const [what, bytes] of broken) {
      world.bibleTextFiles.set("BSB-OBA.json", bytes);
      assertEquals(await readBlocks("BSB", "OBA", 1), { ok: false, kind: "UNAVAILABLE" }, what);
    }
    assertEquals(world.bibleCalls.length, 3, "one download each, no second try for a file that came whole");
    world.bibleTextFiles.delete("BSB-OBA.json");
    assert((await readBlocks("BSB", "OBA", 1)).ok);
  });
});

Deno.test("a chapter the book does not have is NOT_FOUND, with no download", async () => {
  await withWorld(async (world) => {
    for (const chapter of [0, 2, 1.5, -1]) {
      assertEquals(await readBlocks("BSB", "OBA", chapter), { ok: false, kind: "NOT_FOUND" }, String(chapter));
      assertEquals(await readVerses("KJV", "OBA", chapter), { ok: false, kind: "NOT_FOUND" }, String(chapter));
    }
    assertEquals(await readBlocks("BSB", "XYZ" as UsfmBookId, 1), { ok: false, kind: "NOT_FOUND" });
    assertEquals(world.bibleCalls.length, 0);
  });
});

Deno.test("reads of one book at the same time share one download, and each translation is its own file", async () => {
  await withWorld(async (world) => {
    const [a, b, c] = await Promise.all([
      readBlocks("KJV", "JHN", 3),
      readVerses("KJV", "JHN", 1),
      readBlocks("KJV", "JHN", 21),
    ]);
    assert(a.ok && b.ok && c.ok);
    assertEquals(downloads(world), ["KJV-JHN.json"]);
    const bsb = await readBlocks("BSB", "JHN", 3);
    assert(bsb.ok && !bsb.cached);
    assertEquals(downloads(world), ["KJV-JHN.json", "BSB-JHN.json"]);
    assert(JSON.stringify(a.blocks) !== JSON.stringify(bsb.blocks), "the KJV's words are not the BSB's");
  });
});

Deno.test("signBooks (prompt 53) asks for one translation's files alone and answers the 66 in the Bible's order", async () => {
  await withWorld(async (world) => {
    const books = await signBooks("KJV");
    assert(books !== null);
    assertEquals(books.map((book) => book.bookId), BSB_BOOKS.map((book) => book.id));
    const [list, sign] = world.bibleCalls;
    assertEquals(world.bibleCalls.length, 2, "one list and one signing, and no book downloaded");
    const { limit, search } = list.json as { limit: number; search: string };
    assertEquals([limit, search], [100, "KJV-"]);
    assertEquals(sign.json, { expiresIn: 3600, paths: BSB_BOOKS.map((book) => `KJV-${book.id}.json`) });
    for (const book of books) {
      assert(/^[0-9a-f]{32}$/.test(book.version), `${book.bookId}: the file's mark without its quotes`);
      assert(new URL(book.url).pathname.endsWith(`/object/sign/bible-text/KJV-${book.bookId}.json`), book.url);
    }
  });
});

Deno.test("signBooks answers nothing when a book, its mark or its link is missing, or Storage does not answer", async () => {
  const obadiah = (row: Record<string, unknown>) => row.name === "BSB-OBA.json" || row.path === "BSB-OBA.json";
  const metadata = (row: Record<string, unknown>) => row.metadata as Record<string, unknown>;
  const cases: [string, (world: World) => void][] = [
    ["a book that is not in the bucket", (world) => world.bible.set("OBA/1", { kind: "status", status: 404 })],
    ["a list that fails", (world) => world.fail.storageList = 1],
    ["a signing that fails", (world) => world.fail.storageSign = 1],
    [
      "a file with no mark",
      (world) =>
        world.bibleListed = (files) =>
          files.map((file) => obadiah(file) ? { ...file, metadata: { ...metadata(file), eTag: undefined } } : file),
    ],
    [
      "a mark that is only its quotes",
      (world) =>
        world.bibleListed = (files) =>
          files.map((file) => obadiah(file) ? { ...file, metadata: { ...metadata(file), eTag: '""' } } : file),
    ],
    [
      "a file with nothing said of it",
      (world) => world.bibleListed = (files) => files.map((file) => obadiah(file) ? { ...file, metadata: null } : file),
    ],
    [
      "a link that was not made",
      (world) =>
        world.bibleSigned = (links) =>
          links.map((link) => obadiah(link) ? { ...link, error: "not there", signedURL: null } : link),
    ],
    ["a list that is not one", (world) => world.bibleListed = () => ({}) as never],
    ["a link short", (world) => world.bibleSigned = (links) => links.filter((link) => !obadiah(link))],
    ["no connection", () => globalThis.fetch = () => Promise.reject(new TypeError("network down"))],
  ];
  for (const [what, breakIt] of cases) {
    await withWorld(async (world) => {
      breakIt(world);
      assertEquals(await signBooks("BSB"), null, what);
    });
  }
});

Deno.test("readAhead brings the usual books once, all at the same time, and a read that comes meanwhile waits for the same download", async () => {
  await withWorld(async (world) => {
    readAhead("BSB");
    readAhead("BSB");
    const read = await readVerses("BSB", "PSA", 23);
    assert(read.ok && read.verses.get(1) !== undefined);
    for (const book of USUAL_BOOKS) assert((await readBlocks("BSB", book, 1)).ok, book);
    assertEquals(downloads(world).sort(), USUAL_BOOKS.map((book) => `BSB-${book}.json`).sort());
    // Two translations of them fit beside each other in what an instance keeps.
    assert(USUAL_BOOKS.length * 2 <= BOOKS_KEPT);
  });
});

Deno.test("readAhead never throws and keeps nothing of a book that did not come: it is read again when it is asked for", async () => {
  await withWorld(async (world) => {
    world.bible.set("LAM/1", { kind: "network" });
    world.bible.set("JAS/1", { kind: "status", status: 404 });
    readAhead("BSB");
    assert((await readBlocks("BSB", "PSA", 1)).ok);
    assertEquals(await readBlocks("BSB", "LAM", 1), { ok: false, kind: "UNAVAILABLE" });
    world.bible.delete("LAM/1");
    assert((await readBlocks("BSB", "LAM", 1)).ok, "nothing of the failure was kept");
  });
});
