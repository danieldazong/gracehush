import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import type { BibleBlock } from "../../process-entry/contracts.ts";
import type { UsfmBookId } from "./books.ts";
import {
  BIBLE_API_BASE,
  bibleTiming,
  CHAPTER_CACHE_SIZE,
  clearChapterCache,
  fetchChapter,
  fetchChapterBlocks,
  MAX_RESPONSE_BYTES,
  parseAudioLinks,
  parseChapter,
  parseChapterBlocks,
  tidyVerse,
} from "./helloao.ts";

// The Bible tab's chapter text (prompt 43): parseChapterBlocks keeps what the reader shows (the headings, the paragraph
// breaks and the verses, in order) from the same replies parseChapter reads, with the same refusals and the same text.
// The chapters are the real ones in fixtures/.

const FIXTURES = ["DEU_31", "ISA_41", "JHN_3", "MAT_17", "PHP_4", "PSA_127", "PSA_23", "PSA_46", "PSA_9"] as const;
const fixtureText = (name: string) => Deno.readTextFileSync(new URL(`./fixtures/${name}.simple.json`, import.meta.url));
const fixtureJson = (name: string) => JSON.parse(fixtureText(name));
const locate = (name: string) => {
  const [book, chapter] = name.split("_");
  return [book as UsfmBookId, Number(chapter)] as const;
};

type Verse = Extract<BibleBlock, { type: "verse" }>;
const versesOf = (blocks: BibleBlock[]) => blocks.filter((block): block is Verse => block.type === "verse");
// "H" a heading, "|" a paragraph break, a number a verse.
const outline = (blocks: BibleBlock[]) =>
  blocks.map((block) => block.type === "heading" ? "H" : block.type === "paragraph" ? "|" : String(block.number)).join(
    " ",
  );

const json = (body: string, init: ResponseInit = {}) =>
  new Response(body, { status: 200, headers: { "Content-Type": "application/json" }, ...init });

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;

// Runs `work` with fetch replaced, empty caches and short waits; returns the URLs that were asked for.
async function withFetch(handler: Handler, work: (calls: string[]) => Promise<void>) {
  const original = globalThis.fetch;
  const saved = { ...bibleTiming };
  const calls: string[] = [];
  globalThis.fetch = (input, init) => {
    const request = new Request(input, init);
    calls.push(request.url);
    return Promise.resolve(handler(new URL(request.url), init));
  };
  bibleTiming.retryDelayMs = 1;
  bibleTiming.requestTimeoutMs = 200;
  clearChapterCache();
  try {
    await work(calls);
  } finally {
    globalThis.fetch = original;
    Object.assign(bibleTiming, saved);
    clearChapterCache();
  }
}

const serveFixture = (name: string): Handler => () => json(fixtureText(name));

Deno.test("parseChapterBlocks keeps a chapter's headings, paragraph breaks and verses in their order (DEU 31)", () => {
  const blocks = parseChapterBlocks(fixtureJson("DEU_31"), "DEU", 31);
  assert(blocks !== null);
  assertEquals(
    outline(blocks),
    "H | 1 2 | 3 4 | 5 6 | 7 8 H | 9 | 10 11 | 12 13 H | 14 15 | 16 | 17 | 18 | 19 20 21 | 22 | 23 H | 24 25 26 27 | 28 29 H | 30",
  );
  assertEquals(blocks[0], { type: "heading", text: "Joshua to Succeed Moses" });
  assertEquals(blocks[1], { type: "paragraph" });
  assertEquals(blocks[2], {
    type: "verse",
    number: 1,
    text: "When Moses had finished speaking these words to all Israel,",
    poetic: false,
  });
  assertEquals(blocks.filter((block) => block.type === "heading").length, 5);
  assertEquals(blocks.filter((block) => block.type === "paragraph").length, 17);
  assertEquals(versesOf(blocks).length, 30);
  assertEquals(versesOf(blocks).filter((verse) => verse.poetic).length, 0);
});

Deno.test("parseChapterBlocks keeps a psalm's poetry lines and says each verse is poetry (PSA 23)", () => {
  const blocks = parseChapterBlocks(fixtureJson("PSA_23"), "PSA", 23);
  assert(blocks !== null);
  assertEquals(outline(blocks), "1 2 3 4 5 6");
  assertEquals(blocks[0], {
    type: "verse",
    number: 1,
    text: "The LORD is my shepherd;\nI shall not want.",
    poetic: true,
  });
  assert(versesOf(blocks).every((verse) => verse.poetic));
  assertEquals(versesOf(blocks)[2].text.split("\n").length, 3, "verse 3 is three lines");
});

Deno.test("a psalm's title and its choirmaster's line are headings (PSA 9), and Selah gets its space", () => {
  const blocks = parseChapterBlocks(fixtureJson("PSA_9"), "PSA", 9);
  assert(blocks !== null);
  assertEquals(blocks.slice(0, 3), [
    { type: "heading", text: "I Will Give Thanks to the LORD" },
    { type: "heading", text: "For the choirmaster. To the tune of “The Death of the Son.” A Psalm of David." },
    { type: "paragraph" },
  ]);
  const verses = new Map(versesOf(blocks).map((verse) => [verse.number, verse.text]));
  assertEquals(
    verses.get(16),
    "The LORD is known by the justice He brings;\nthe wicked are ensnared by the work of their hands. Higgaion Selah",
  );
  assertEquals(verses.get(20), "Lay terror upon them, O LORD;\nlet the nations know they are but men. Selah");
});

Deno.test("every verse is the API's text after tidyVerse, character for character, in the API's order (all nine fixtures)", () => {
  for (const name of FIXTURES) {
    const [book, chapter] = locate(name);
    const raw = fixtureJson(name).chapter.content.filter((item: { type: string }) => item.type === "verse") as {
      number: number;
      text: string;
      poem?: unknown[];
    }[];
    const blocks = parseChapterBlocks(fixtureJson(name), book, chapter);
    assert(blocks !== null, name);
    assertEquals(
      versesOf(blocks),
      raw.map((item) => ({
        type: "verse",
        number: item.number,
        text: tidyVerse(item.text),
        poetic: Array.isArray(item.poem) && item.poem.length > 0,
      })),
      name,
    );
    // The same words and the same poetry flag the reflections read (parseChapter, unchanged).
    const verses = parseChapter(fixtureJson(name), book, chapter);
    assert(verses !== null, name);
    assertEquals(
      versesOf(blocks).map((verse) => [verse.number, { text: verse.text, poetic: verse.poetic }]),
      [...verses.entries()],
      name,
    );
  }
});

Deno.test("parseChapterBlocks refuses every reply parseChapter refuses", () => {
  const good = fixtureJson("PHP_4");
  const cases: [string, unknown, UsfmBookId, number][] = [
    ["another chapter", good, "PHP", 3],
    ["another book", good, "PHM", 4],
    ["another translation", { ...good, translation: { id: "KJV" } }, "PHP", 4],
    ["no translation id", { ...good, translation: {} }, "PHP", 4],
    ["no content", { ...good, chapter: { number: 4 } }, "PHP", 4],
    ["no verses", { ...good, chapter: { number: 4, content: [] } }, "PHP", 4],
    ["only a heading", { ...good, chapter: { number: 4, content: [{ type: "heading", text: "Rejoice" }] } }, "PHP", 4],
    [
      "a verse listed twice",
      { ...good, chapter: { number: 4, content: [...good.chapter.content, good.chapter.content[0]] } },
      "PHP",
      4,
    ],
    [
      "verse number 0",
      { ...good, chapter: { number: 4, content: [{ type: "verse", number: 0, text: "x" }] } },
      "PHP",
      4,
    ],
    [
      "a verse number that is text",
      { ...good, chapter: { number: 4, content: [{ type: "verse", number: "1", text: "x" }] } },
      "PHP",
      4,
    ],
    [
      "a verse with no text field",
      { ...good, chapter: { number: 4, content: [{ type: "verse", number: 1 }] } },
      "PHP",
      4,
    ],
    ["null", null, "PHP", 4],
    ["text", "text", "PHP", 4],
    ["a number", 7, "PHP", 4],
    ["a list", [], "PHP", 4],
    ["an empty object", {}, "PHP", 4],
  ];
  for (const [what, reply, book, chapter] of cases) {
    assertEquals(parseChapter(reply, book, chapter), null, `parseChapter: ${what}`);
    assertEquals(parseChapterBlocks(reply, book, chapter), null, what);
  }
});

Deno.test("a verse or a heading with no text is left out, and what the reader does not show is skipped", () => {
  const reply = {
    translation: { id: "BSB" },
    book: { id: "PHP" },
    chapter: {
      number: 4,
      content: [
        { type: "heading", text: "  " },
        { type: "heading", text: "Rejoice in the Lord" },
        { type: "line_break", paragraph: "p" },
        { type: "verse", number: 1, text: "First verse." },
        { type: "verse", number: 2, text: "   " },
        { type: "footnote", text: "A note." },
        "not an item",
        { type: "verse", number: 3, text: "Third  verse ." },
      ],
    },
  };
  assertEquals(parseChapterBlocks(reply, "PHP", 4), [
    { type: "heading", text: "Rejoice in the Lord" },
    { type: "paragraph" },
    { type: "verse", number: 1, text: "First verse.", poetic: false },
    { type: "verse", number: 3, text: "Third verse.", poetic: false },
  ]);
});

Deno.test("the chapter's recorded narrations (prompt 46): the narrators' https links are kept with the chapter, and none when the answer has none", async () => {
  const links = {
    david: "https://audio.bible.helloao.org/api/BSB/PSA/23/audio/david.mp3",
    hays: "https://audio.bible.helloao.org/api/BSB/PSA/23/audio/hays.mp3",
  };
  const odd = { ...links, plain: "http://plain.example/x.mp3", "Bad Key": "https://x.example/y.mp3", seven: 7 };
  assertEquals(parseAudioLinks({ ...fixtureJson("PSA_23"), thisChapterAudioLinks: odd }), links);
  assertEquals(parseAudioLinks(fixtureJson("PSA_23")), {});
  assertEquals(parseAudioLinks({ thisChapterAudioLinks: "none" }), {});
  assertEquals(parseAudioLinks(null), {});
  await withFetch(
    () => json(JSON.stringify({ ...fixtureJson("PSA_23"), thisChapterAudioLinks: { david: links.david } })),
    async () => {
      const first = await fetchChapterBlocks("PSA", 23);
      assert(first.ok && !first.cached);
      assertEquals(first.audioLinks, { david: links.david });
      const second = await fetchChapterBlocks("PSA", 23);
      assert(second.ok && second.cached, "kept with the chapter");
      assertEquals(second.audioLinks, { david: links.david });
    },
  );
  await withFetch(serveFixture("DEU_31"), async () => {
    const result = await fetchChapterBlocks("DEU", 31);
    assert(result.ok);
    assertEquals(result.audioLinks, {});
  });
});

Deno.test("fetchChapterBlocks asks the simplified BSB endpoint for that chapter, and says when it came from the cache", async () => {
  await withFetch(serveFixture("DEU_31"), async (calls) => {
    const first = await fetchChapterBlocks("DEU", 31);
    assert(first.ok);
    assertEquals(first.cached, false);
    assertEquals(calls, [`${BIBLE_API_BASE}/BSB/DEU/31.simple.json`]);
    assertEquals(versesOf(first.blocks).length, 30);
    const second = await fetchChapterBlocks("DEU", 31);
    assert(second.ok);
    assertEquals(second.cached, true);
    assertEquals(second.blocks, first.blocks);
    assertEquals(calls.length, 1, "a chapter read once is not fetched again");
  });
});

Deno.test("fetchChapterBlocks fails as fetchChapter does: NOT_FOUND at once, TRANSIENT after one more try, INVALID at once", async () => {
  await withFetch(() => new Response("Not Found", { status: 404 }), async (calls) => {
    assertEquals(await fetchChapterBlocks("PSA", 23), { ok: false, kind: "NOT_FOUND" });
    assertEquals(calls.length, 1);
  });
  await withFetch(() => new Response("busy", { status: 503 }), async (calls) => {
    assertEquals(await fetchChapterBlocks("PSA", 23), { ok: false, kind: "TRANSIENT" });
    assertEquals(calls.length, 2);
  });
  await withFetch(() => Promise.reject(new TypeError("network down")), async (calls) => {
    assertEquals(await fetchChapterBlocks("PSA", 23), { ok: false, kind: "TRANSIENT" });
    assertEquals(calls.length, 2);
  });
  let n = 0;
  await withFetch(() => (n += 1) === 1 ? new Response("busy", { status: 503 }) : json(fixtureText("PSA_23")), async (
    calls,
  ) => {
    assert((await fetchChapterBlocks("PSA", 23)).ok);
    assertEquals(calls.length, 2);
  });
  const invalid: [string, Handler][] = [
    ["another chapter", () => json(fixtureText("PSA_127"))],
    ["html", () => json("<html>maintenance</html>")],
    ["too big", () => json("{}", { headers: { "content-length": String(MAX_RESPONSE_BYTES + 1) } })],
  ];
  for (const [what, handler] of invalid) {
    await withFetch(handler, async (calls) => {
      assertEquals(await fetchChapterBlocks("PSA", 23), { ok: false, kind: "INVALID" }, what);
      assertEquals(calls.length, 1, what);
    });
  }
});

Deno.test("only a good chapter is kept, the two caches are apart, and clearChapterCache empties both", async () => {
  let n = 0;
  await withFetch(
    () => (n += 1) <= 2 ? new Response("down", { status: 500 }) : json(fixtureText("PSA_23")),
    async (calls) => {
      assertEquals((await fetchChapterBlocks("PSA", 23)).ok, false);
      assert((await fetchChapterBlocks("PSA", 23)).ok);
      assertEquals(calls.length, 3, "the failure was asked for again");
      // The reflections' verses have their own cache, untouched by the reader's.
      assert((await fetchChapter("PSA", 23)).ok);
      assertEquals(calls.length, 4);
      clearChapterCache();
      assertEquals((await fetchChapterBlocks("PSA", 23)).ok && calls.length, 5);
    },
  );
});

Deno.test("the blocks cache holds 64 chapters and lets the least recently used go", async () => {
  const chapterFor: Handler = (url) => {
    const match = /\/BSB\/([^/]+)\/(\d+)\.simple\.json$/.exec(url.pathname);
    if (!match) return new Response("?", { status: 404 });
    return json(JSON.stringify({
      translation: { id: "BSB" },
      book: { id: match[1] },
      chapter: { number: Number(match[2]), content: [{ type: "verse", number: 1, text: "One." }] },
    }));
  };
  await withFetch(chapterFor, async (calls) => {
    const wanted: [UsfmBookId, number][] = [];
    for (let chapter = 1; chapter <= CHAPTER_CACHE_SIZE + 1; chapter += 1) wanted.push(["PSA", chapter]);
    for (const [book, chapter] of wanted) assert((await fetchChapterBlocks(book, chapter)).ok);
    assertEquals(calls.length, CHAPTER_CACHE_SIZE + 1);
    const newest = await fetchChapterBlocks("PSA", CHAPTER_CACHE_SIZE + 1);
    assert(newest.ok && newest.cached);
    const first = await fetchChapterBlocks("PSA", 1);
    assert(first.ok && !first.cached, "the first one was pushed out");
    assertEquals(calls.length, CHAPTER_CACHE_SIZE + 2);
  });
});
