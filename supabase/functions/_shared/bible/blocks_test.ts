import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import type { BibleBlock } from "../../process-entry/contracts.ts";
import type { UsfmBookId } from "./books.ts";
import { parseChapter, parseChapterBlocks, tidyVerse } from "./helloao.ts";

// The Bible tab's chapter text (prompt 43): parseChapterBlocks keeps what the reader shows (the headings, the paragraph
// breaks and the verses, in order) from the same replies parseChapter reads, with the same refusals and the same text.
// The chapters are the real ones in fixtures/. Since prompt 43b only the build parses them (build_text.ts, build_test.ts): the
// functions read GraceHush's own book files (store_test.ts).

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

Deno.test("parseChapterBlocks keeps a chapter's headings, paragraph breaks and verses in their order (DEU 31)", () => {
  const blocks = parseChapterBlocks(fixtureJson("DEU_31"), "BSB", "DEU", 31);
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
  const blocks = parseChapterBlocks(fixtureJson("PSA_23"), "BSB", "PSA", 23);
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
  const blocks = parseChapterBlocks(fixtureJson("PSA_9"), "BSB", "PSA", 9);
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
    const blocks = parseChapterBlocks(fixtureJson(name), "BSB", book, chapter);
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
    const verses = parseChapter(fixtureJson(name), "BSB", book, chapter);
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
    ["another translation", { ...good, translation: { id: "eng_kjv" } }, "PHP", 4],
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
    assertEquals(parseChapter(reply, "BSB", book, chapter), null, `parseChapter: ${what}`);
    assertEquals(parseChapterBlocks(reply, "BSB", book, chapter), null, what);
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
  assertEquals(parseChapterBlocks(reply, "BSB", "PHP", 4), [
    { type: "heading", text: "Rejoice in the Lord" },
    { type: "paragraph" },
    { type: "verse", number: 1, text: "First verse.", poetic: false },
    { type: "verse", number: 3, text: "Third verse.", poetic: false },
  ]);
});

Deno.test("a KJV verse that opens with the paragraph sign starts a paragraph, unless one is there or it is the first verse", () => {
  const reply = {
    translation: { id: "eng_kjv" },
    book: { id: "JHN" },
    chapter: {
      number: 3,
      content: [
        { type: "verse", number: 1, text: "¶ First, with the sign." },
        { type: "verse", number: 2, text: "Second." },
        { type: "verse", number: 3, text: "¶ Third, with the sign." },
        { type: "line_break" },
        { type: "verse", number: 4, text: "¶Fourth, after a break." },
      ],
    },
  };
  assertEquals(parseChapterBlocks(reply, "eng_kjv", "JHN", 3), [
    { type: "verse", number: 1, text: "First, with the sign.", poetic: false },
    { type: "verse", number: 2, text: "Second.", poetic: false },
    { type: "paragraph" },
    { type: "verse", number: 3, text: "Third, with the sign.", poetic: false },
    { type: "paragraph" },
    { type: "verse", number: 4, text: "Fourth, after a break.", poetic: false },
  ]);
  // The real chapter: the six verses that open with the sign (14, 16, 18, 22, 23 and 25) each start a paragraph, and no sign is
  // left anywhere.
  const blocks = parseChapterBlocks(fixtureJson("KJV/JHN_3"), "eng_kjv", "JHN", 3);
  assert(blocks !== null);
  for (const number of [14, 16, 18, 22, 23, 25]) {
    const at = blocks.findIndex((block) => block.type === "verse" && block.number === number);
    assertEquals(blocks[at - 1], { type: "paragraph" }, `verse ${number}`);
  }
  assert(!JSON.stringify(blocks).includes("¶"));
});
