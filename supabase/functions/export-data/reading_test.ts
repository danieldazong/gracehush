import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import type { UserData, UserJourney } from "../_shared/account/userData.ts";
import { buildJson, buildMarkdown, buildReadme } from "./archive.ts";

// The export's reading plans (prompt 45): every column but user_id in the JSON, with each tick as its day, position and time;
// in the Markdown a section per plan, newest first, with the plan's name, the day it started, how many readings are marked as
// read and the day it finished. Nothing here names a book, a chapter or a verse: a tick is a day and a position.

const EXPORTED = "2026-12-17T13:05:00.000Z";
const USER = "user_test";
const ID_A = "a0000000-0000-4000-8000-000000000001";
const ID_B = "a0000000-0000-4000-8000-000000000002";

function journey(overrides: Partial<UserJourney> & { ticks?: UserJourney["ticks"] }): UserJourney {
  return {
    id: ID_A,
    user_id: USER,
    plan_id: "traditional-order",
    starts_on: "2026-03-14",
    created_at: "2026-03-14T06:12:00.000Z",
    finished_at: null,
    ticks: [],
    ...overrides,
  };
}

const tick = (day: number, position: number, readAt = "2026-03-14T06:30:00.000Z") => ({
  journey_id: ID_A,
  user_id: USER,
  day,
  position,
  read_at: readAt,
});

const data: UserData = {
  profile: { id: USER, timezone: "Africa/Lagos" },
  entries: [],
  conversations: [],
  readingGroups: [],
  groupRequests: [],
  readingPlans: [
    journey({ ticks: [tick(73, 0), tick(73, 1), tick(74, 0)] }),
    journey({
      id: ID_B,
      plan_id: "balanced-6-month",
      starts_on: "2026-07-01",
      created_at: "2026-07-01T05:00:00.000Z",
      finished_at: "2026-12-28T20:15:00.000Z",
      ticks: [{ ...tick(1, 0), journey_id: ID_B }],
    }),
  ],
};

Deno.test("json: a reading plan is every column but user_id, with its ticks as day, position and time", () => {
  const json = JSON.parse(buildJson(data, { exportedAt: EXPORTED, zone: "Africa/Lagos", included: new Map() }));
  assertEquals(json.schemaVersion, 7);
  assertEquals(json.readingPlans.length, 2);
  assertEquals(Object.keys(json.readingPlans[0]), ["id", "plan_id", "starts_on", "created_at", "finished_at", "ticks"]);
  assertEquals(json.readingPlans[0].ticks, [
    { day: 73, position: 0, read_at: "2026-03-14T06:30:00.000Z" },
    { day: 73, position: 1, read_at: "2026-03-14T06:30:00.000Z" },
    { day: 74, position: 0, read_at: "2026-03-14T06:30:00.000Z" },
  ]);
  assertEquals(json.readingPlans[1].finished_at, "2026-12-28T20:15:00.000Z");
  const text = JSON.stringify(json.readingPlans);
  for (const gone of ["user_id", "journey_id"]) assert(!text.includes(gone), `the JSON holds ${gone}`);
});

Deno.test("markdown: a section per plan, newest first, with its name, start, count and finish; none without a plan", () => {
  const md = buildMarkdown(data, { exportedAt: EXPORTED, zone: "Africa/Lagos" });
  assert(md.includes("\n# Reading plans\n"), md);
  const section = md.slice(md.indexOf("# Reading plans"));
  assert(
    section.indexOf("## Balanced reading · 6 months") < section.indexOf("## Traditional order · 1 year"),
    "newest first",
  );
  assert(
    section.includes(
      "## Balanced reading · 6 months\n\nStarted on July 1, 2026\n\n1 reading marked as read\n\nFinished on December 28, 2026",
    ),
    section,
  );
  assert(
    section.includes("## Traditional order · 1 year\n\nStarted on March 14, 2026\n\n3 readings marked as read\n"),
    section,
  );
  assert(!section.includes("Finished on March"), "an unfinished plan has no finish line");
  // A plan the catalog no longer has keeps its id, so nothing of the person's is lost.
  const unknown = buildMarkdown(
    { ...data, readingPlans: [journey({ plan_id: "a-plan-of-old" })] },
    { exportedAt: EXPORTED, zone: "UTC" },
  );
  assert(unknown.includes("## a-plan-of-old\n\nStarted on March 14, 2026\n\n0 readings marked as read\n"), unknown);
  assert(
    !buildMarkdown({ ...data, readingPlans: [] }, { exportedAt: EXPORTED, zone: "UTC" }).includes("Reading plans"),
  );
});

Deno.test("readme: the reading plans are named among what is inside", () => {
  const readme = buildReadme({ exportedAt: EXPORTED, zone: "UTC", entries: 1, included: 0, leftOut: [] });
  assert(
    readme.includes("- Reading plans: the Bible reading plans you follow and the readings you marked as read"),
    readme,
  );
});
