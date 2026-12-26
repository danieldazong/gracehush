import { unzipSync } from "fflate";

import type { UserData } from "../_shared/account/userData.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, unscopedRequests } from "../process-entry/testing/fakes.ts";
import { buildJson, buildMarkdown, buildReadme, JSON_NAME, MARKDOWN_NAME, README_NAME } from "./archive.ts";
import { handle } from "./handler.ts";

// The export's days with the Bible (prompt 59, schema version 14): the dates on which the person spent time with the Bible, oldest first,
// and nothing else of a day. In the Markdown they are the last section, how many there were in each year.

const EXPORTED = "2027-03-14T10:05:00.000Z";
const USER = "user_test";

const data: UserData = {
  profile: { id: USER, timezone: "UTC" },
  entries: [],
  conversations: [],
  readingPlans: [],
  planBookmarks: [],
  readingGroups: [],
  groupRequests: [],
  bibleMarks: [],
  friends: null,
  bibleDays: ["2026-12-31", "2027-01-01", "2027-01-05", "2027-03-14"],
};

Deno.test("json: schema version 14, the days with the Bible as a list of dates, the last thing in it", () => {
  const options = { exportedAt: EXPORTED, zone: "Pacific/Honolulu", included: new Map() };
  const json = JSON.parse(buildJson(data, options));
  assertEquals(json.schemaVersion, 14);
  assertEquals(Object.keys(json).at(-1), "bibleDays");
  assertEquals(
    json.bibleDays,
    ["2026-12-31", "2027-01-01", "2027-01-05", "2027-03-14"],
    "a date is a date in every zone",
  );
  assertEquals(JSON.parse(buildJson({ ...data, bibleDays: [] }, options)).bibleDays, []);
});

Deno.test("markdown: the last section, one line for each year, and no heading without a day", () => {
  const md = buildMarkdown(data, { exportedAt: EXPORTED, zone: "Pacific/Honolulu" });
  assert(md.endsWith("\n\n# Days with the Bible\n\n- 2026: 1 day\n- 2027: 3 days\n"), md);
  assert(!buildMarkdown({ ...data, bibleDays: [] }, { exportedAt: EXPORTED, zone: "UTC" }).includes("Days with"));
});

Deno.test("readme: the days with the Bible are named among what is inside", () => {
  const readme = buildReadme({ exportedAt: EXPORTED, zone: "UTC", entries: 1, included: 0, leftOut: [] });
  assert(
    readme.includes(
      "\n- Days with the Bible: the dates on which you spent time with the Bible in GraceHush, in journal.json, and how many there were in each year at the end of journal.md.\n",
    ),
    readme,
  );
});

Deno.test("export: the person's days are in both files, oldest first, more than a page of them, with nobody else's, and the log says nothing of one", async () => {
  const world = installWorld();
  try {
    world.seedUser(USER);
    world.seedUser("user_other");
    // 600 days, more than one page of the read, in no order.
    const days = Array.from(
      { length: 600 },
      (_, at) => new Date(Date.UTC(2026, 11, 1 + at)).toISOString().slice(0, 10),
    );
    for (const day of [...days].reverse()) world.bibleDays.push({ user_id: USER, day });
    world.bibleDays.push({ user_id: "user_other", day: "2030-01-01" });
    const response = await post(world, handle, {}, { sub: USER });
    assertEquals(response.status, 200, await response.clone().text());
    const files = unzipSync([...world.exports.values()][0].bytes);
    const text = (name: string) => new TextDecoder().decode(files[name]);
    assertEquals(JSON.parse(text(JSON_NAME)).bibleDays, days);
    assert(
      text(MARKDOWN_NAME).endsWith(
        "\n\n# Days with the Bible\n\n- 2026: 31 days\n- 2027: 365 days\n- 2028: 204 days\n",
      ),
    );
    assert(text(README_NAME).includes("\n- Days with the Bible: "));
    assert(![README_NAME, JSON_NAME, MARKDOWN_NAME].map(text).join("\n").includes("2030-01-01"));
    assertEquals(unscopedRequests(world, USER), []);
    assertEquals(world.logs.length, 1);
    assert(!/20\d\d-\d\d-\d\d(?!T)/.test(world.logs[0]), "no date of a day in the log");
  } finally {
    world.restore();
  }
});
