import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import type { BibleBlock, BibleTranslation } from "../../process-entry/contracts.ts";
import { buildBookFile, parseBookFile, versesOf } from "./bookFile.ts";
import type { UsfmBookId } from "./books.ts";
import { buildChapter, sameVerses, serviceChapter } from "./build.ts";
import { parseChapter } from "./helloao.ts";
import { type PublishedVerse, verseKey } from "./published.ts";
import { SERVICE_IDS } from "./translations.ts";

// The build (prompt 43b, build_text.ts) on the real chapters in fixtures/: the BSB's at the top, the other translations' in a
// folder of their code, each as the Bible service serves it.

const fixtureJson = (path: string) =>
  JSON.parse(Deno.readTextFileSync(new URL(`./fixtures/${path}.simple.json`, import.meta.url)));

// Every fixture: its translation, book, chapter and path.
function fixtures(): { translation: BibleTranslation; book: UsfmBookId; chapter: number; path: string }[] {
  const found: { translation: BibleTranslation; book: UsfmBookId; chapter: number; path: string }[] = [];
  for (const [translation, folder] of [["BSB", ""], ["KJV", "KJV/"], ["WEB", "WEB/"], ["ASV", "ASV/"]] as const) {
    for (const entry of Deno.readDirSync(new URL(`./fixtures/${folder}`, import.meta.url))) {
      const match = /^([1-3A-Z][A-Z0-9]{2})_(\d+)\.simple\.json$/.exec(entry.name);
      if (!entry.isFile || match === null) continue;
      found.push({
        translation,
        book: match[1] as UsfmBookId,
        chapter: Number(match[2]),
        path: `${folder}${match[1]}_${match[2]}`,
      });
    }
  }
  return found;
}

function verseText(blocks: BibleBlock[], number: number): string {
  for (const block of blocks) if (block.type === "verse" && block.number === number) return block.text;
  return "";
}

Deno.test("the build drops the KJV's paragraph sign and starts a paragraph before its verse (John 3)", () => {
  const built = buildChapter("KJV", "JHN", 3, fixtureJson("KJV/JHN_3"));
  assert(built.ok, JSON.stringify(built));
  assertEquals([built.signs, built.glued], [6, 0]);
  assert(!JSON.stringify(built.blocks).includes("¶"), "no paragraph sign is left");
  assert(verseText(built.blocks, 16).startsWith("For God so loved the world, that he gave his only begotten Son"));
  const sixteen = built.blocks.findIndex((block) => block.type === "verse" && block.number === 16);
  assertEquals(built.blocks[sixteen - 1], { type: "paragraph" });
});

Deno.test("the build gives a BSB word run into the next its space (John 3:16), and changes nothing else", () => {
  const glued = fixtureJson("JHN_3");
  const sixteen = glued.chapter.content.find((item: { type: string; number?: number }) =>
    item.type === "verse" && item.number === 16
  );
  sixteen.text = sixteen.text.replace("gave His", "gaveHis");
  const built = buildChapter("BSB", "JHN", 3, glued);
  assert(built.ok, JSON.stringify(built));
  assertEquals([built.glued, built.signs], [1, 0]);
  assert(verseText(built.blocks, 16).includes("He gave His one and only Son"), verseText(built.blocks, 16));
  const clean = buildChapter("BSB", "JHN", 3, fixtureJson("JHN_3"));
  assert(clean.ok);
  assertEquals(built.blocks, clean.blocks, "the repaired chapter is the clean chapter, word for word");
});

// What the publisher's two files say of a chapter, taken from the fixture's own good text.
function publishedAs(
  json: { chapter: { content: { type: string; number?: number; text?: string }[] } },
  book: UsfmBookId,
) {
  const verses = new Map<string, PublishedVerse>();
  for (const item of json.chapter.content) {
    if (item.type !== "verse") continue;
    const lines = new Set<number>();
    let marks = "";
    for (const line of item.text!.split("\n")) {
      lines.add(marks.length);
      marks += line.replace(/\s+/g, "");
    }
    verses.set(verseKey(book, 3, item.number!), { plain: item.text!.replace(/\s+/g, " "), marks, lines, names: [] });
  }
  return verses;
}

Deno.test("the build gives each verse of the BSB its publisher's spacing (John 3), and changes nothing else", () => {
  const good = fixtureJson("JHN_3");
  const published = publishedAs(good, "JHN");
  const clean = buildChapter("BSB", "JHN", 3, good);
  assert(clean.ok, JSON.stringify(clean));
  assertEquals(buildChapter("BSB", "JHN", 3, good, published), clean, "good text is left as it is");
  assertEquals(clean.repaired, 0);

  // The service's faults, in three of the four verses: two small words run together, twice, and a line broken in the middle.
  const faulty = fixtureJson("JHN_3");
  const damage = (number: number, from: string, to: string) => {
    const verse = faulty.chapter.content.find((item: { type: string; number?: number }) =>
      item.type === "verse" && item.number === number
    );
    assert(verse.text.includes(from), `verse ${number} has "${from}"`);
    verse.text = verse.text.replace(from, to);
  };
  damage(14, "lifted up the snake", "lifted upthe snake");
  damage(16, "loved the world", "lovedthe world");
  damage(17, "to condemn the world", "to condemn\nthe world");
  const without = buildChapter("BSB", "JHN", 3, faulty);
  assert(without.ok && verseText(without.blocks, 16).includes("lovedthe"), "no rule sees the two small words");
  const built = buildChapter("BSB", "JHN", 3, faulty, published);
  assert(built.ok, JSON.stringify(built));
  assertEquals(built.repaired, 3);
  assertEquals(built.blocks, clean.blocks, "the repaired chapter is the good chapter, block for block");
});

Deno.test("the build refuses a BSB verse that is not its publisher's", () => {
  const good = fixtureJson("JHN_3");
  const published = publishedAs(good, "JHN");
  const other = fixtureJson("JHN_3");
  const verse = other.chapter.content.find((item: { type: string }) => item.type === "verse");
  verse.text = verse.text.replace("snake", "snakes");
  assertEquals(buildChapter("BSB", "JHN", 3, other, published), { ok: false, why: "not_published" }, "another letter");
  published.delete(verseKey("JHN", 3, 17));
  assertEquals(buildChapter("BSB", "JHN", 3, good, published), { ok: false, why: "not_published" }, "a verse too many");
  assertEquals(buildChapter("BSB", "JHN", 3, null, published), { ok: false, why: "unparsed" }, "another shape");
});

// A chapter in the service's format, and its verses as their publisher has them: [number, the service's text, the publisher's
// words, the names beside them].
type Row = [number, string, string, { at: number; text: string }[]];
function chapterOf(
  translation: BibleTranslation,
  book: UsfmBookId,
  chapter: number,
  rows: Row[],
  before: unknown[] = [],
) {
  const verses = rows.map(([number, text]) => ({ type: "verse", number, text }));
  const published = new Map<string, PublishedVerse>(
    rows.map(([number, , plain, names]) => [
      verseKey(book, chapter, number),
      { plain, marks: plain.replace(/\s+/g, ""), lines: new Set<number>(), names },
    ]),
  );
  return { json: serviceChapter(translation, book, { number: chapter, content: [...before, ...verses] }), published };
}

const shown = (built: ReturnType<typeof buildChapter>) =>
  built.ok
    ? built.blocks.map((block) =>
      block.type === "verse" ? `${block.number} ${block.text}` : block.type === "heading" ? `[${block.text}]` : "¶"
    )
    : built.why;

Deno.test("the letters over the parts of Psalm 119 are headings again, the first one too, and each once", () => {
  const eighth = "Oh forsake me not utterly.";
  const rows = (first: string, second: string): Row[] => [
    [1, "Blessed are they that are perfect in the way,", "Blessed are they that are perfect in the way,", [{
      at: 0,
      text: first,
    }]],
    [8, `${eighth}${second}`, eighth, [{ at: eighth.replace(/\s/g, "").length, text: second }]],
    [9, "Wherewith shall a young man cleanse his way?", "Wherewith shall a young man cleanse his way?", []],
  ];
  const expected = (first: string, second: string) => [
    `[${first}]`,
    "1 Blessed are they that are perfect in the way,",
    `8 ${eighth}`,
    `[${second}]`,
    "9 Wherewith shall a young man cleanse his way?",
  ];
  const asv = chapterOf("ASV", "PSA", 119, rows("א ALEPH.", "ב BETH."));
  const built = buildChapter("ASV", "PSA", 119, asv.json, asv.published);
  assertEquals(shown(built), expected("א ALEPH.", "ב BETH."));
  assert(built.ok && built.names === 1 && built.repaired === 1);
  // The WEB's first letter is there already, as the psalm's title.
  const web = chapterOf("WEB", "PSA", 119, rows("ALEPH", "BETH"), [{ type: "hebrew_subtitle", text: "ALEPH" }]);
  assertEquals(shown(buildChapter("WEB", "PSA", 119, web.json, web.published)), expected("ALEPH", "BETH"));
  // Another psalm's title is the service's to give.
  const titled = chapterOf("ASV", "PSA", 3, [[
    1,
    "Jehovah, how are mine adversaries increased!",
    "Jehovah, how are mine adversaries increased!",
    [{ at: 0, text: "A Psalm of David." }],
  ]]);
  assertEquals(shown(buildChapter("ASV", "PSA", 3, titled.json, titled.published)), [
    "1 Jehovah, how are mine adversaries increased!",
  ]);
});

Deno.test("a speaker's name comes out of the middle of a verse and leaves no heading; the KJV's paragraph sign still starts a paragraph", () => {
  const rooms = "The king has brought me into his rooms.";
  const song = chapterOf("WEB", "SNG", 1, [[4, `${rooms}Friends We will be glad.`, `${rooms} We will be glad.`, [{
    at: rooms.replace(/\s/g, "").length,
    text: "Friends",
  }]]]);
  const built = buildChapter("WEB", "SNG", 1, song.json, song.published);
  assertEquals(shown(built), [`4 ${rooms} We will be glad.`]);
  assert(built.ok && built.names === 1);
  const john = chapterOf("KJV", "JHN", 9, [
    [6, "When he had thus spoken, he spat on the ground,", "When he had thus spoken, he spat on the ground,", []],
    [
      7,
      "¶ And said unto him, Go, wash in the pool of Siloam,(which is by interpretation, Sent.)",
      "And said unto him, Go, wash in the pool of Siloam, (which is by interpretation, Sent.)",
      [],
    ],
  ]);
  const kjv = buildChapter("KJV", "JHN", 9, john.json, john.published);
  assertEquals(shown(kjv), [
    "6 When he had thus spoken, he spat on the ground,",
    "¶",
    "7 And said unto him, Go, wash in the pool of Siloam, (which is by interpretation, Sent.)",
  ]);
  assert(kjv.ok && kjv.signs === 1 && kjv.repaired === 1);
});

Deno.test("a verse its publisher has corrected since takes the publisher's words, and no other verse does (EXO 15:16)", () => {
  const row = (
    number: number,
  ): Row => [number, "Terror and dread falls on them.", "Terror and dread fall on them.", []];
  const web = chapterOf("WEB", "EXO", 15, [row(16)]);
  const built = buildChapter("WEB", "EXO", 15, web.json, web.published);
  assertEquals(shown(built), ["16 Terror and dread fall on them."]);
  assert(built.ok && built.repaired === 1);
  const next = chapterOf("WEB", "EXO", 15, [row(17)]);
  assertEquals(shown(buildChapter("WEB", "EXO", 15, next.json, next.published)), "not_published", "a verse not named");
  const asv = chapterOf("ASV", "EXO", 15, [row(16)]);
  assertEquals(shown(buildChapter("ASV", "EXO", 15, asv.json, asv.published)), "not_published", "another translation");
  web.published.delete(verseKey("EXO", 15, 16));
  assertEquals(shown(buildChapter("WEB", "EXO", 15, web.json, web.published)), "not_published", "not at the publisher");
});

Deno.test("on every fixture of the four translations, the verses taken from the blocks equal the service parser's", () => {
  const all = fixtures();
  // Nine BSB chapters; John 3 and Psalm 23 in each other translation; Romans 16 in the WEB and Psalm 3 in the ASV.
  assertEquals(all.length, 17);
  for (const { translation, book, chapter, path } of all) {
    const json = fixtureJson(path);
    const built = buildChapter(translation, book, chapter, json);
    assert(built.ok, `${path}: ${JSON.stringify(built)}`);
    const parsed = parseChapter(json, SERVICE_IDS[translation], book, chapter);
    assert(parsed !== null, path);
    assert(sameVerses(versesOf(built.blocks), parsed), path);
    assert(!JSON.stringify(built.blocks).includes("¶"), path);
    assert(!built.blocks.some((block) => block.type === "verse" && /\p{Ll}\p{Lu}/u.test(block.text)), path);
  }
});

Deno.test("the build refuses a chapter it cannot trust: another translation's file, or verses the two parsers read apart", () => {
  assertEquals(buildChapter("KJV", "JHN", 3, fixtureJson("WEB/JHN_3")), { ok: false, why: "unparsed" });
  assertEquals(buildChapter("BSB", "JHN", 4, fixtureJson("JHN_3")), { ok: false, why: "unparsed" });
  assertEquals(buildChapter("WEB", "PSA", 23, null), { ok: false, why: "unparsed" });
  const one = new Map([[1, { text: "One.", poetic: false }]]);
  assert(sameVerses(one, new Map([[1, { text: "One.", poetic: false }]])));
  assert(!sameVerses(one, new Map([[1, { text: "One!", poetic: false }]])), "a mark");
  assert(!sameVerses(one, new Map([[1, { text: "One.", poetic: true }]])), "the poetry flag");
  assert(!sameVerses(one, new Map([[2, { text: "One.", poetic: false }]])), "the number");
  assert(!sameVerses(one, new Map()), "a verse left out");
});

Deno.test("a built book reads back as exactly its chapters, and a stand-in chapter is one verse", () => {
  const first = buildChapter(
    "ASV",
    "OBA",
    1,
    serviceChapter("ASV", "OBA", {
      number: 1,
      content: [{ type: "line_break" }, { type: "verse", number: 1, text: "The vision of Obadiah." }],
    }),
  );
  assert(first.ok);
  const file = JSON.parse(JSON.stringify(buildBookFile("ASV", "OBA", [first.blocks])));
  assertEquals(file, {
    translation: "ASV",
    book: "OBA",
    chapters: [{
      chapter: 1,
      blocks: [{ type: "paragraph" }, { type: "verse", number: 1, text: "The vision of Obadiah.", poetic: false }],
    }],
  });
  assertEquals(parseBookFile(file, "ASV", "OBA"), [first.blocks]);
});
