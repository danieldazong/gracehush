import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import { installWorld, type World } from "../../process-entry/testing/fakes.ts";
import { hydrateScripture, MAX_PASSAGE_CHARS, readShown } from "./hydrate.ts";
import type { ScriptureRef } from "./reference.ts";

// Passages are read from GraceHush's own book files (store.ts), which the fake world builds from the real chapters in fixtures/
// (prompt 43b). world.bibleCalls holds every book downloaded.

const ref = (
  bookId: ScriptureRef["bookId"],
  chapter: number,
  verseStart: number,
  verseEnd = verseStart,
): ScriptureRef => ({
  bookId,
  chapter,
  verseStart,
  verseEnd,
});

async function withWorld(work: (world: World) => Promise<void>) {
  const world = installWorld();
  try {
    await work(world);
  } finally {
    world.restore();
  }
}

const downloads = (world: World) => world.bibleCalls.map((call) => call.url.pathname.split("/").at(-1));

Deno.test("prose verses run on, and the text is the BSB's own (Philippians 4:6–7)", async () => {
  await withWorld(async () => {
    const result = await hydrateScripture(ref("PHP", 4, 6, 7), "BSB");
    assertEquals(result, {
      status: "verified",
      ref: ref("PHP", 4, 6, 7),
      reference: "Philippians 4:6–7",
      text:
        "Be anxious for nothing, but in everything, by prayer and petition, with thanksgiving, present your requests to God. And the peace of God, which surpasses all understanding, will guard your hearts and your minds in Christ Jesus.",
    });
  });
});

Deno.test("a single verse, and a verse that carries its own quotation marks, come through whole", async () => {
  await withWorld(async () => {
    const result = await hydrateScripture(ref("JHN", 3, 16), "BSB");
    assert(result.status === "verified");
    assertEquals(result.reference, "John 3:16");
    assertEquals(
      result.text,
      "For God so loved the world that He gave His one and only Son, that everyone who believes in Him shall not perish but have eternal life.",
    );
  });
});

Deno.test("a psalm keeps its lines (Psalm 23:1–3), and the book is written Psalm, not Psalms", async () => {
  await withWorld(async () => {
    const result = await hydrateScripture(ref("PSA", 23, 1, 3), "BSB");
    assert(result.status === "verified");
    assertEquals(result.reference, "Psalm 23:1–3");
    assertEquals(
      result.text,
      "The LORD is my shepherd;\nI shall not want.\nHe makes me lie down in green pastures;\nHe leads me beside quiet waters.\nHe restores my soul;\nHe guides me in the paths of righteousness\nfor the sake of His name.",
    );
  });
});

Deno.test("Selah, which the simplified text glues on, gets its space (Psalm 46:2–3)", async () => {
  await withWorld(async () => {
    const result = await hydrateScripture(ref("PSA", 46, 2, 3), "BSB");
    assert(result.status === "verified");
    assert(result.text.endsWith("and the mountains quake in the surge. Selah"), result.text.slice(-60));
    assert(!result.text.includes(".Selah"));
  });
});

Deno.test("verse numbers the BSB leaves out are not verses: Matthew 17:21 is missing, 17:27 is there", async () => {
  await withWorld(async () => {
    const missing = await hydrateScripture(ref("MAT", 17, 20, 22), "BSB");
    assertEquals(missing, {
      status: "invalid",
      reference: "Matthew 17:20–22",
      reason: "VERSE_MISSING",
      note: "Matthew 17 has no verse 21 in the Berean Standard Bible",
    });
    // The chapter says numberOfVerses 26, and verse 27 exists: the count is not the highest number.
    const last = await hydrateScripture(ref("MAT", 17, 26, 27), "BSB");
    assert(last.status === "verified", JSON.stringify(last));
  });
});

Deno.test("a verse beyond the end of the chapter is invalid", async () => {
  await withWorld(async () => {
    const result = await hydrateScripture(ref("PSA", 23, 6, 7), "BSB");
    assert(result.status === "invalid" && result.reason === "VERSE_MISSING");
    assertEquals(result.note, "Psalms 23 has no verse 7 in the Berean Standard Bible");
  });
});

Deno.test("a passage that cannot be real is refused without reading the Bible", async () => {
  await withWorld(async (world) => {
    const chapter = await hydrateScripture(ref("PSA", 151, 1), "BSB");
    assertEquals(chapter, {
      status: "invalid",
      reference: "Psalm 151:1",
      reason: "CHAPTER_OUT_OF_RANGE",
      note: "Psalms has only 150 chapters",
    });
    const single = await hydrateScripture(ref("OBA", 2, 1), "BSB");
    assert(single.status === "invalid");
    assertEquals(single.note, "Obadiah has only 1 chapter");
    const long = await hydrateScripture(ref("JHN", 3, 14, 30), "BSB");
    assert(long.status === "invalid" && long.reason === "RANGE_TOO_LONG");
    const backwards = await readShown(ref("JHN", 3, 16, 14), "KJV");
    assert(backwards.status === "invalid" && backwards.reason === "BAD_VERSES");
    assertEquals(world.bibleCalls.length, 0);
  });
});

Deno.test("a passage too long for a card is invalid", async () => {
  await withWorld(async (world) => {
    const verses = Array.from({ length: 6 }, (_, index) => ({
      type: "verse",
      number: index + 1,
      text: `${"word ".repeat(49)}end.`,
    }));
    world.bible.set("JHN/3", {
      kind: "json",
      body: { translation: { id: "BSB" }, book: { id: "JHN" }, chapter: { number: 3, content: verses } },
    });
    const six = await hydrateScripture(ref("JHN", 3, 1, 6), "BSB");
    assert(six.status === "invalid" && six.reason === "TOO_LONG", JSON.stringify(six));
    const four = await hydrateScripture(ref("JHN", 3, 1, 4), "BSB");
    assert(four.status === "verified");
    assert(four.text.length <= MAX_PASSAGE_CHARS);
  });
});

Deno.test("verses are joined with a line break when either neighbour is poetry, and a space when both are prose", async () => {
  await withWorld(async (world) => {
    const verse = (number: number, text: string, poetic: boolean) => ({
      type: "verse",
      number,
      text,
      ...(poetic ? { poem: [{ start: 0, end: text.length, level: 1 }] } : {}),
    });
    world.bible.set("GEN/1", {
      kind: "json",
      body: {
        translation: { id: "BSB" },
        book: { id: "GEN" },
        chapter: {
          number: 1,
          content: [
            verse(1, "Prose one.", false),
            verse(2, "Poem one;", true),
            verse(3, "Prose two.", false),
            verse(4, "Prose three.", false),
          ],
        },
      },
    });
    const result = await hydrateScripture(ref("GEN", 1, 1, 4), "BSB");
    assert(result.status === "verified");
    assertEquals(result.text, "Prose one.\nPoem one;\nProse two. Prose three.");
  });
});

Deno.test("when the book cannot be read the passage is unavailable, never invalid", async () => {
  const unavailable = { status: "unavailable", ref: ref("PSA", 23, 1, 2), reference: "Psalm 23:1–2" };
  const failures: [string, (world: World) => void][] = [
    ["Storage is busy", (world) => world.bible.set("PSA/23", { kind: "status", status: 503 })],
    ["the file is not there", (world) => world.bible.set("PSA/1", { kind: "status", status: 404 })],
    ["the connection drops", (world) => world.bible.set("PSA/150", { kind: "network" })],
    ["the download never ends", (world) => world.bible.set("PSA/23", { kind: "hang" })],
    ["the file is not JSON", (world) => world.bibleTextFiles.set("BSB-PSA.json", new TextEncoder().encode("<html>"))],
    [
      "a chapter in the file is another translation's",
      (world) =>
        world.bible.set("PSA/2", {
          kind: "json",
          body: { translation: { id: "ENGWEBP" }, book: { id: "PSA" }, chapter: { number: 2, content: [] } },
        }),
    ],
  ];
  for (const [what, breakIt] of failures) {
    await withWorld(async (world) => {
      breakIt(world);
      assertEquals(await hydrateScripture(ref("PSA", 23, 1, 2), "BSB"), unavailable, what);
      assertEquals(await readShown(ref("PSA", 23, 1, 2), "BSB"), unavailable, what);
    });
  }
});

Deno.test("reading the same book twice downloads it once, whatever the chapter", async () => {
  await withWorld(async (world) => {
    assert((await hydrateScripture(ref("PSA", 127, 1, 2), "BSB")).status === "verified");
    assert((await hydrateScripture(ref("PSA", 127, 3, 3), "BSB")).status === "verified");
    assert((await hydrateScripture(ref("PSA", 23, 1), "BSB")).status === "verified");
    assertEquals(downloads(world), ["BSB-PSA.json"]);
    // Another translation is another file.
    assert((await readShown(ref("PSA", 23, 1), "KJV")).status === "verified");
    assertEquals(downloads(world), ["BSB-PSA.json", "KJV-PSA.json"]);
  });
});

Deno.test("a passage in another translation is that translation's own text, its paragraph sign dropped (prompt 43b)", async () => {
  await withWorld(async () => {
    const kjv = await readShown(ref("JHN", 3, 16), "KJV");
    assertEquals(kjv, {
      status: "verified",
      ref: ref("JHN", 3, 16),
      reference: "John 3:16",
      text:
        "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.",
    });
    const web = await readShown(ref("JHN", 3, 16), "WEB");
    assert(web.status === "verified");
    assert(web.text.includes("his only born Son"), web.text);
    const asv = await hydrateScripture(ref("PSA", 3, 2, 3), "ASV");
    assert(asv.status === "verified");
    assertEquals(
      asv.text,
      "Many there are that say of my soul,\nThere is no help for him in God. [Selah\nBut thou, O Jehovah, art a shield about me;\nMy glory, and the lifter up of my head.",
    );
  });
});

Deno.test("the choice's notes name the translation, and the shown text's notes name none (Romans 16:25 in the WEB)", async () => {
  await withWorld(async () => {
    // The WEB numbers Romans 16:25 but leaves it empty, and prints the verse at the end of Romans 14.
    assertEquals(await readShown(ref("ROM", 16, 25), "WEB"), {
      status: "invalid",
      reference: "Romans 16:25",
      reason: "VERSE_MISSING",
      note: "Romans 16:25 cannot be shown",
    });
    assertEquals(await hydrateScripture(ref("ROM", 16, 25), "WEB"), {
      status: "invalid",
      reference: "Romans 16:25",
      reason: "VERSE_MISSING",
      note: "Romans 16 has no verse 25 in the World English Bible",
    });
    const unknown = { bookId: "XYZ", chapter: 1, verseStart: 1, verseEnd: 1 } as unknown as ScriptureRef;
    const shown = await readShown(unknown, "KJV");
    assert(shown.status === "invalid" && shown.reason === "UNKNOWN_BOOK");
    assertEquals(shown.note, "that book cannot be shown");
    const chosen = await hydrateScripture(unknown, "BSB");
    assert(chosen.status === "invalid");
    assertEquals(chosen.note, "that book is not in the Berean Standard Bible");
  });
});
