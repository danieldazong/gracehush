import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import type { BibleBlock } from "../../process-entry/contracts.ts";
import { cleanScripture } from "../tts/script.ts";
import {
  buildReadingScript,
  FIRST_PART_CHARS,
  MAX_PART_CHARS,
  PART_GROWTH,
  readingEnd,
  type ReadingPlace,
  readingVerses,
  spokenReadingName,
} from "./audioScript.ts";
import type { UsfmBookId } from "./books.ts";
import { parseChapterBlocks } from "./helloao.ts";

// What "Listen" reads aloud of a plan's reading (prompt 46): the reading's name, a short pause, then its verses in order, cut
// into parts that start small and grow, never inside a verse. The chapters are the real ones in fixtures/; a psalm's title, a
// book of one chapter and the bracketed words are made up on them, in the API's simplified shape.

const PAUSE = "[pause short]";
const FIXTURES = ["DEU_31", "ISA_41", "JHN_3", "MAT_17", "PHP_4", "PSA_127", "PSA_23", "PSA_46", "PSA_9"] as const;

const fixtureJson = (name: string) =>
  JSON.parse(Deno.readTextFileSync(new URL(`./fixtures/${name}.simple.json`, import.meta.url)));
const locate = (name: string) => {
  const [book, chapter] = name.split("_");
  return [book as UsfmBookId, Number(chapter)] as const;
};
const chapter = (name: string): BibleBlock[] => {
  const [book, number] = locate(name);
  const blocks = parseChapterBlocks(fixtureJson(name), "BSB", book, number);
  assert(blocks !== null, name);
  return blocks;
};
type Verse = Extract<BibleBlock, { type: "verse" }>;
const versesOf = (blocks: BibleBlock[]) => blocks.filter((block): block is Verse => block.type === "verse");
const headingsOf = (blocks: BibleBlock[]) => blocks.flatMap((block) => (block.type === "heading" ? [block.text] : []));
const whole = (book: UsfmBookId, number: number): ReadingPlace => ({ book, chapter: number, verses: null });
const digits = (text: string) => text.replace(/\D/g, "");

// A chapter of made-up verses (and headings), in the shape the API answers with.
function madeUp(book: string, number: number, verses: [number, string][], headings: string[] = []): BibleBlock[] {
  const content = [
    ...headings.map((text) => ({ type: "heading", text })),
    ...verses.map(([verse, text]) => ({ type: "verse", number: verse, text })),
  ];
  const blocks = parseChapterBlocks(
    { translation: { id: "BSB" }, book: { id: book }, numberOfVerses: verses.length, chapter: { number, content } },
    "BSB",
    book as UsfmBookId,
    number,
  );
  assert(blocks !== null);
  return blocks;
}

Deno.test("a whole chapter: its name, a short pause, then every verse in order and cleaned, with no verse number and no heading", () => {
  const blocks = chapter("DEU_31");
  const place = whole("DEU", 31);
  const parts = buildReadingScript(blocks, place);
  assert(parts !== null);
  const spoken = parts.join(" ");
  const verses = versesOf(blocks);
  assertEquals(
    spoken,
    [`Deuteronomy chapter 31.`, PAUSE, ...verses.map((verse) => cleanScripture(verse.text))].join(" "),
  );
  assert(spoken.startsWith(`Deuteronomy chapter 31. ${PAUSE} `), parts[0]);
  // The five headings of the chapter are not Scripture and are not read.
  const headings = headingsOf(blocks);
  assertEquals(headings.length, 5);
  for (const heading of headings) assert(!spoken.includes(heading), `the heading "${heading}" is read`);
  // No verse number is spoken: the only digits are the chapter's and the verses' own.
  assertEquals(digits(spoken), digits("31") + digits(verses.map((verse) => verse.text).join("")));
  assertEquals(readingVerses(blocks, place), verses.map((verse) => cleanScripture(verse.text)));
});

Deno.test("a psalm's title is read, because it is part of verse 1, and the book of Psalms is named without 'chapter'", () => {
  const json = fixtureJson("PSA_23");
  json.chapter.content[0].text = `A Psalm of David.\n${json.chapter.content[0].text}`;
  const blocks = parseChapterBlocks(json, "BSB", "PSA", 23);
  assert(blocks !== null);
  const parts = buildReadingScript(blocks, whole("PSA", 23));
  assert(parts !== null);
  assert(
    parts[0].startsWith(
      `Psalm 23. ${PAUSE} A Psalm of David. The Lord is my shepherd; I shall not want. He makes me lie down in green pastures;`,
    ),
    parts[0],
  );
  // The real fixture keeps the title out of verse 1 (and PSA_9 holds its title as a heading): neither is read then.
  const plain = buildReadingScript(chapter("PSA_23"), whole("PSA", 23));
  assert(plain !== null);
  assert(plain[0].startsWith(`Psalm 23. ${PAUSE} The Lord is my shepherd;`), plain[0]);
  const ninth = buildReadingScript(chapter("PSA_9"), whole("PSA", 9));
  assert(ninth !== null);
  for (const heading of headingsOf(chapter("PSA_9"))) assert(!ninth.join(" ").includes(heading), heading);
});

Deno.test("a book of one chapter is named alone; a range is named with its verses, and reads those verses only", () => {
  const jude = madeUp("JUD", 1, [
    [
      1,
      "Jude, a servant of Jesus Christ and a brother of James,\nTo those who are called, loved by God the Father, and kept in Jesus Christ:",
    ],
    [2, "Mercy, peace, and love be multiplied to you."],
  ], ["A Greeting from Jude"]);
  assertEquals(buildReadingScript(jude, whole("JUD", 1)), [
    `Jude. ${PAUSE} Jude, a servant of Jesus Christ and a brother of James, To those who are called, loved by God the Father, and kept in Jesus Christ: Mercy, peace, and love be multiplied to you.`,
  ]);
  assertEquals(spokenReadingName({ book: "JUD", chapter: 1, verses: [24, 25] }), "Jude, verses 24 through 25.");
  assertEquals(spokenReadingName({ book: "2KI", chapter: 4, verses: null }), "Second Kings chapter 4.");

  // The fixture holds Matthew 17:17–27 (verse 21 is left out by the translation).
  const blocks = chapter("MAT_17");
  const place: ReadingPlace = { book: "MAT", chapter: 17, verses: [22, 27] };
  const parts = buildReadingScript(blocks, place);
  assert(parts !== null);
  const verses = versesOf(blocks);
  const wanted = verses.filter((verse) => verse.number >= 22).map((verse) => cleanScripture(verse.text));
  assertEquals(wanted.length, 6);
  assertEquals(readingVerses(blocks, place), wanted);
  assertEquals(parts.join(" "), [`Matthew chapter 17, verses 22 through 27.`, PAUSE, ...wanted].join(" "));
  const twentieth = verses.find((verse) => verse.number === 20);
  assert(twentieth !== undefined);
  assert(!parts.join(" ").includes(cleanScripture(twentieth.text)), "verse 20 is not read");
  for (const heading of headingsOf(blocks)) assert(!parts.join(" ").includes(heading), heading);
});

Deno.test("a verse the translation leaves out is absent, as on the screen: the Matthew 17 fixture (verses 17 to 27) reads ten verses, and no '21' is spoken", () => {
  const blocks = chapter("MAT_17");
  const numbers = versesOf(blocks).map((verse) => verse.number);
  assert(!numbers.includes(21) && numbers.length === 10);
  const parts = buildReadingScript(blocks, whole("MAT", 17));
  assert(parts !== null);
  assertEquals(readingVerses(blocks, whole("MAT", 17)).length, 10);
  assertEquals(digits(parts.join(" ")), digits("17") + digits(versesOf(blocks).map((verse) => verse.text).join("")));
});

Deno.test("Romans 14 read to verse 23 goes on to the chapter's end, where the World English Bible prints three more verses; nothing else does", () => {
  const verses = (from: number, to: number) =>
    Array.from(
      { length: to - from + 1 },
      (_, index): [number, string] => [from + index, `Made-up verse ${from + index}.`],
    );
  const place = (from: number, to: number): ReadingPlace => ({ book: "ROM", chapter: 14, verses: [from, to] });
  const longer = madeUp("ROM", 14, verses(1, 26));
  const read = (blocks: BibleBlock[], where: ReadingPlace) =>
    readingVerses(blocks, where).map((verse) => digits(verse));
  assertEquals(read(longer, place(13, 23)), Array.from({ length: 14 }, (_, index) => String(13 + index)));
  assertEquals(read(longer, place(1, 12)).at(-1), "12", "the first part stops where it says");
  assertEquals(read(longer, place(13, 22)).at(-1), "22", "a part that stops earlier stops there");
  // In the other three translations the chapter ends at 23, and nothing changes.
  assertEquals(read(madeUp("ROM", 14, verses(1, 23)), place(13, 23)).at(-1), "23");
  assertEquals(readingEnd("ROM", 14, 23), Infinity);
  for (const [book, number, last] of [["ROM", 15, 23], ["MAT", 14, 23], ["ROM", 14, 12]] as const) {
    assertEquals(readingEnd(book, number, last), last);
  }
});

Deno.test("a square bracket is dropped and its words are read; the LORD is read as a word", () => {
  const exodus = madeUp("EXO", 38, [[
    28,
    "And with the 1,775 shekels [of silver] he made the hooks for the posts, overlaid their tops, and supplied bands for them.",
  ]]);
  assertEquals(buildReadingScript(exodus, { book: "EXO", chapter: 38, verses: [28, 28] }), [
    `Exodus chapter 38, verse 28. ${PAUSE} And with the 1,775 shekels of silver he made the hooks for the posts, overlaid their tops, and supplied bands for them.`,
  ]);
  const judges = madeUp("JDG", 16, [[
    14,
    "So while he slept, Delilah took the seven braids of his hair and wove them into the web, and she tightened [it] with the pin and called out to him, “Samson, the Philistines are upon you!” But he awoke from his sleep and pulled out the pin with the loom and the web.",
  ]]);
  const woven = buildReadingScript(judges, { book: "JDG", chapter: 16, verses: [14, 14] });
  assert(woven !== null);
  assert(woven.join(" ").includes("she tightened it with the pin"), woven.join(" "));
  assert(!/[[\]]/.test(woven.join(" ").replace(PAUSE, "")), "no bracket character is spoken");
  const psalm = madeUp("PSA", 23, [[1, "The LORD is my shepherd;\nI shall not want."], [2, "Thus says the Lord GOD."]]);
  assertEquals(buildReadingScript(psalm, whole("PSA", 23)), [
    `Psalm 23. ${PAUSE} The Lord is my shepherd; I shall not want. Thus says the Lord God.`,
  ]);
});

Deno.test("the parts: the first within 400 characters unless the name and the first verse alone pass it, each later one at most 2.5 times the one before and at most 1,800, whole verses only and none cut, the same twice", () => {
  let longest = 0;
  for (const name of FIXTURES) {
    const [book, number] = locate(name);
    const blocks = chapter(name);
    const place = whole(book, number);
    const parts = buildReadingScript(blocks, place);
    assert(parts !== null, name);
    const verses = readingVerses(blocks, place);
    longest = Math.max(longest, parts.length);
    // No verse is cut: the parts, joined, are the name, the pause and the verses, joined; and each part ends where a verse ends.
    assertEquals(parts.join(" "), [spokenReadingName(place), PAUSE, ...verses].join(" "), name);
    for (const part of parts) {
      assert(verses.some((verse) => part.endsWith(verse)), `${name}: a part ends inside a verse`);
    }
    assert(parts.every((part) => part.length > 0), name);
    // The first part: the name, the pause and the first verse, then more whole verses while it stays within 400.
    const alone = `${spokenReadingName(place)} ${PAUSE} ${verses[0]}`;
    assert(parts[0].startsWith(alone), name);
    assert(
      parts[0].length <= FIRST_PART_CHARS || parts[0] === alone,
      `${name}: part 1 is ${parts[0].length} characters`,
    );
    // Every later part: at most 2.5 times the one before and at most 1,800, unless it is one long verse on its own.
    for (let index = 1; index < parts.length; index += 1) {
      const limit = Math.min(MAX_PART_CHARS, Math.floor(parts[index - 1].length * PART_GROWTH));
      assert(
        parts[index].length <= limit || verses.includes(parts[index]),
        `${name}: part ${index + 1} is ${parts[index].length} characters, over ${limit}, and more than one verse`,
      );
      assert(parts[index].length <= MAX_PART_CHARS || verses.includes(parts[index]), name);
    }
    // Greedy: no part left room for the verse that starts the next one.
    for (let index = 0; index < parts.length - 1; index += 1) {
      const limit = index === 0
        ? FIRST_PART_CHARS
        : Math.min(MAX_PART_CHARS, Math.floor(parts[index - 1].length * PART_GROWTH));
      const nextVerse = verses.find((verse) => parts[index + 1].startsWith(verse));
      assert(nextVerse !== undefined, name);
      assert(
        `${parts[index]} ${nextVerse}`.length > limit,
        `${name}: part ${index + 1} could have taken the next verse`,
      );
    }
    assertEquals(buildReadingScript(blocks, place), parts, `${name}: the same text gives the same parts`);
  }
  assert(longest >= 3, `the longest fixture chapter makes ${longest} parts`);
  // Deuteronomy 31's first part holds more than its first verse: the fill is real.
  const first = buildReadingScript(chapter("DEU_31"), whole("DEU", 31));
  assert(first !== null);
  assert(readingVerses(chapter("DEU_31"), whole("DEU", 31)).filter((verse) => first[0].includes(verse)).length >= 2);
});

Deno.test("a range with no verse in the chapter is no reading (null), and a chapter with no verse left to read neither", () => {
  assertEquals(buildReadingScript(chapter("PSA_23"), { book: "PSA", chapter: 23, verses: [7, 9] }), null);
  const empty = madeUp("PSA", 117, [[1, "[]"]]);
  assertEquals(buildReadingScript(empty, whole("PSA", 117)), null);
});
