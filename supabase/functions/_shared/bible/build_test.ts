import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import type { BibleBlock, BibleTranslation } from "../../process-entry/contracts.ts";
import { buildBookFile, parseBookFile, versesOf } from "./bookFile.ts";
import type { UsfmBookId } from "./books.ts";
import { buildChapter, sameVerses, serviceChapter } from "./build.ts";
import { parseChapter } from "./helloao.ts";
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
