import { unzipSync } from "fflate";

import type { UserData } from "../_shared/account/userData.ts";
import { seedGroup } from "../_shared/groups/testing.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, unscopedRequests } from "../process-entry/testing/fakes.ts";
import { buildJson, buildMarkdown, buildReadme, JSON_NAME, MARKDOWN_NAME, README_NAME } from "./archive.ts";
import { handle } from "./handler.ts";

// The export's highlights and saved verses (prompt 52, schema version 10): every verse the person marked, in the Bible's order as
// read. In the JSON each is its place, its color and when it was saved, null for the one it does not have; in the Markdown they
// are the last section, one line a verse, by its reference. Never the words of a verse: the table holds none, and an export reads
// no Bible text.

const EXPORTED = "2026-12-24T10:05:00.000Z";
const USER = "user_test";
const SAVED = "2026-12-23T08:15:00.000Z";
// Half past eleven at night in UTC, which is the next day in Lagos.
const SAVED_LATE = "2026-12-20T23:30:00.000Z";

const mark = (book: string, chapter: number, verse: number, color: string | null, savedAt: string | null) => ({
  book,
  chapter,
  verse,
  color,
  saved_at: savedAt,
});

const data: UserData = {
  profile: { id: USER, timezone: "UTC" },
  entries: [],
  conversations: [],
  readingPlans: [],
  planBookmarks: [],
  readingGroups: [],
  groupRequests: [],
  bibleMarks: [
    mark("GEN", 28, 15, "sage", null),
    mark("PSA", 46, 10, null, SAVED),
    mark("JHN", 3, 16, "rose", SAVED),
    mark("JHN", 3, 17, "gold", null),
    mark("1JN", 4, 18, "lavender", SAVED_LATE),
    mark("JUD", 1, 24, null, SAVED_LATE),
  ],
  friends: null,
  bibleDays: [],
};

// The words of a verse, as the Bible's store in the test world has them.
function wordsOf(chapterFile: string, verse: number): string {
  const file = new URL(`../_shared/bible/fixtures/${chapterFile}.simple.json`, import.meta.url);
  const { chapter } = JSON.parse(Deno.readTextFileSync(file)) as {
    chapter: { content: { type: string; number: number; text: string }[] };
  };
  const found = chapter.content.find((item) => item.type === "verse" && item.number === verse);
  assert(found !== undefined, `${chapterFile} has verse ${verse}`);
  return found.text;
}

// No three words in a row of these verses are in `text`: that is the least that would quote one.
function assertNoWords(text: string, verses: string[]): void {
  for (const verse of verses) {
    const words = verse.split(/\s+/);
    for (let at = 0; at + 3 <= words.length; at += 1) {
      const run = words.slice(at, at + 3).join(" ");
      assert(!text.includes(run), `the words of a verse are in the export: ${run}`);
    }
  }
}

Deno.test("json: schema version 10, each marked verse as its place, its color and when it was saved, and nothing else", () => {
  // A row with more on it, the person's id and the verse's words among it: only the five leave.
  const rows = data.bibleMarks.map((row) => ({ user_id: USER, text: wordsOf("JHN_3", 16), ...row }));
  const text = buildJson({ ...data, bibleMarks: rows }, { exportedAt: EXPORTED, zone: "UTC", included: new Map() });
  const json = JSON.parse(text);
  assertEquals(json.schemaVersion, 14);
  assertEquals(Object.keys(json).at(-3), "bibleMarks");
  assertEquals(Object.keys(json.bibleMarks[0]), ["book", "chapter", "verse", "color", "saved_at"]);
  assertEquals(json.bibleMarks, [
    { book: "GEN", chapter: 28, verse: 15, color: "sage", saved_at: null },
    { book: "PSA", chapter: 46, verse: 10, color: null, saved_at: SAVED },
    { book: "JHN", chapter: 3, verse: 16, color: "rose", saved_at: SAVED },
    { book: "JHN", chapter: 3, verse: 17, color: "gold", saved_at: null },
    { book: "1JN", chapter: 4, verse: 18, color: "lavender", saved_at: SAVED_LATE },
    { book: "JUD", chapter: 1, verse: 24, color: null, saved_at: SAVED_LATE },
  ]);
  const none = buildJson({ ...data, bibleMarks: [] }, { exportedAt: EXPORTED, zone: "UTC", included: new Map() });
  assertEquals(JSON.parse(none).bibleMarks, []);
});

Deno.test("markdown: the last section but the days, one line a verse: its reference, and its color, the day it was saved or both", () => {
  const md = buildMarkdown(data, { exportedAt: EXPORTED, zone: "UTC" });
  const section = [
    "",
    "# Highlights and saved verses",
    "",
    "- Genesis 28:15: highlighted in sage",
    "- Psalm 46:10: saved on December 23, 2026",
    "- John 3:16: highlighted in rose, saved on December 23, 2026",
    "- John 3:17: highlighted in gold",
    "- 1 John 4:18: highlighted in lavender, saved on December 20, 2026",
    "- Jude 1:24: saved on December 20, 2026",
    "",
  ].join("\n");
  assert(md.endsWith(section), md);
  // A book the list does not know keeps its id, so nothing of the person's is lost.
  const unknown = { ...data, bibleMarks: [mark("ABC", 2, 3, "rose", null)] };
  assert(
    buildMarkdown(unknown, { exportedAt: EXPORTED, zone: "UTC" }).endsWith("\n\n- ABC 2:3: highlighted in rose\n"),
  );
  // Nothing marked, no heading.
  assert(!buildMarkdown({ ...data, bibleMarks: [] }, { exportedAt: EXPORTED, zone: "UTC" }).includes("Highlights"));
});

Deno.test("markdown: the day a verse was saved is the day on the profile's clock, like every other day in the file", () => {
  const days = (zone: string) =>
    [...buildMarkdown(data, { exportedAt: EXPORTED, zone }).matchAll(/saved on (.+)/g)].map((match) => match[1]);
  const [the20th, the21st, the22nd, the23rd] = [20, 21, 22, 23].map((day) => `December ${day}, 2026`);
  assertEquals(days("UTC"), [the23rd, the23rd, the20th, the20th]);
  assertEquals(days("Africa/Lagos"), [the23rd, the23rd, the21st, the21st]);
  assertEquals(days("Pacific/Honolulu"), [the22nd, the22nd, the20th, the20th]);
});

Deno.test("readme: the highlights and saved verses are named among what is inside", () => {
  const readme = buildReadme({ exportedAt: EXPORTED, zone: "UTC", entries: 1, included: 0, leftOut: [] });
  assert(
    readme.includes(
      "\n- Highlights and saved verses: the place of each Bible verse you highlighted or saved, its color and when you saved it, at the end of journal.md and in journal.json.\n",
    ),
    readme,
  );
});

Deno.test(
  "export: the person's marks are in both files in the Bible's order, after their groups, with nobody else's, no verse's words and no Bible text read",
  async () => {
    const world = installWorld();
    try {
      seedGroup(world, USER, { name: "Evening readers" });
      world.seedUser("user_other");
      for (const user of world.users) user.timezone = "Africa/Lagos";
      const verses = [wordsOf("JHN_3", 16), wordsOf("JHN_3", 17), wordsOf("PSA_46", 10)];
      // Marked in no order, and each row with its verse's words on it, which the real table never has.
      world.bibleMarks.push(
        { user_id: USER, ...mark("1JN", 4, 18, "gold", null) },
        { user_id: USER, ...mark("JHN", 3, 17, "gold", null), text: verses[1] },
        { user_id: "user_other", ...mark("OBA", 1, 3, "lavender", SAVED) },
        { user_id: USER, ...mark("JHN", 3, 16, "rose", SAVED), text: verses[0] },
        { user_id: USER, ...mark("PSA", 46, 10, null, SAVED_LATE), text: verses[2] },
        { user_id: "user_other", ...mark("JHN", 3, 16, "lavender", null) },
        { user_id: USER, ...mark("GEN", 28, 15, "rose", null) },
      );
      const response = await post(world, handle, {}, { sub: USER });
      assertEquals(response.status, 200, await response.clone().text());

      const files = unzipSync([...world.exports.values()][0].bytes);
      const text = (name: string) => new TextDecoder().decode(files[name]);
      const json = JSON.parse(text(JSON_NAME));
      assertEquals(json.bibleMarks, [
        mark("GEN", 28, 15, "rose", null),
        mark("PSA", 46, 10, null, SAVED_LATE),
        mark("JHN", 3, 16, "rose", SAVED),
        mark("JHN", 3, 17, "gold", null),
        mark("1JN", 4, 18, "gold", null),
      ]);
      const md = text(MARKDOWN_NAME);
      assert(md.includes("\n# Reading groups\n"), md);
      assert(
        md.endsWith([
          "",
          "# Highlights and saved verses",
          "",
          "- Genesis 28:15: highlighted in rose",
          "- Psalm 46:10: saved on December 21, 2026",
          "- John 3:16: highlighted in rose, saved on December 23, 2026",
          "- John 3:17: highlighted in gold",
          "- 1 John 4:18: highlighted in gold",
          "",
        ].join("\n")),
        md,
      );
      assert(text(README_NAME).includes("\n- Highlights and saved verses: "));

      const everything = [README_NAME, JSON_NAME, MARKDOWN_NAME].map(text).join("\n");
      for (const other of ["user_other", "OBA", "Obadiah", "lavender"]) assert(!everything.includes(other), other);
      assertNoWords(everything, verses);
      assertEquals(world.bibleCalls.length, 0, "an export reads no Bible text");
      assertEquals(unscopedRequests(world, USER), []);
      // The log says nothing of a mark: no book, no color.
      assertEquals(world.logs.length, 1);
      for (const word of ["JHN", "John", "Psalm", "rose", "gold"]) assert(!world.logs[0].includes(word), word);
    } finally {
      world.restore();
    }
  },
);
