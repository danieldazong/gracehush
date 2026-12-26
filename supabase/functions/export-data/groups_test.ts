import { createAdmin } from "../_shared/admin.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, unscopedRequests } from "../process-entry/testing/fakes.ts";
import { collectUserData, type UserData, type UserGroup } from "../_shared/account/userData.ts";
import { hoursAgo, seedDiscoverable, seedMember, seedRequest } from "../_shared/groups/testing.ts";
import { buildJson, buildMarkdown, buildReadme } from "./archive.ts";

// The export's reading groups (prompt 47, schema version 5): every group the person is or was in, with its name, its plan and
// the dates, and under it the person's own posts with their words, day and dates. Nothing another member wrote is in it, and
// no other member's id: a group's leader is a yes or no about the person. Prompt 48 (schema version 6): each group also carries
// the person's four switches and facts (its membership's columns), and the encouragement they sent and received there, as which
// way it went, the line and the time: never the other person's id or name. Prompt 50 (schema version 7): each group carries the
// description of a group the person leads (none of another's), and `groupRequests` the requests to join they sent: the group's
// name, when, and the answer (a request still waiting after 30 days lapsed).

const EXPORTED = "2026-12-18T10:00:00.000Z";
const USER = "user_test";
const GROUP_A = "b0000000-0000-4000-8000-000000000001";
const GROUP_B = "b0000000-0000-4000-8000-000000000002";
const POST_1 = "c0000000-0000-4000-8000-000000000001";
const POST_2 = "c0000000-0000-4000-8000-000000000002";
const THEIR_POST = "c0000000-0000-4000-8000-000000000009";

function group(overrides: Partial<UserGroup> = {}): UserGroup {
  return {
    group_id: GROUP_A,
    name: "Morning readers",
    plan_id: "traditional-order",
    starts_on: "2026-01-01",
    leader: false,
    description: null,
    user_id: USER,
    display_name: "Dana R.",
    picture_url: null,
    joined_at: "2026-03-14T06:12:00.000Z",
    left_at: null,
    removed_at: null,
    share_finished_days: true,
    share_progress: true,
    welcome_encouragement: false,
    notifications_on: true,
    finished_on: null,
    days_read: 12,
    posts: [],
    encouragements: [],
    ...overrides,
  };
}

const post = (id: string, fields: Record<string, unknown> = {}) => ({
  id,
  group_id: GROUP_A,
  user_id: USER,
  day: 73,
  parent_id: null,
  body: "Genesis 24 reminded me that God guides ordinary errands.",
  created_at: "2026-03-14T07:00:00.000Z",
  hidden_at: null,
  ...fields,
});

const data: UserData = {
  profile: { id: USER, timezone: "Africa/Lagos", group_name: "Dana R.", groups_barred_at: null },
  entries: [],
  conversations: [],
  readingPlans: [],
  planBookmarks: [],
  readingGroups: [
    group({
      posts: [
        post(POST_1),
        post(POST_2, {
          parent_id: THEIR_POST,
          body: "Amen to that.",
          created_at: "2026-03-15T08:30:00.000Z",
          hidden_at: "2026-03-16T09:00:00.000Z",
        }),
      ],
    }),
    group({
      group_id: GROUP_B,
      name: "Evening readers",
      plan_id: "balanced-6-month",
      starts_on: "2026-07-01",
      leader: true,
      description: "Slow reading and kind words.",
      joined_at: "2026-07-01T05:00:00.000Z",
    }),
    group({
      group_id: "b0000000-0000-4000-8000-000000000003",
      name: "Lunch readers",
      joined_at: "2026-02-01T05:00:00.000Z",
      left_at: "2026-02-20T05:00:00.000Z",
    }),
    group({
      group_id: "b0000000-0000-4000-8000-000000000004",
      name: "Night readers",
      joined_at: "2026-01-10T05:00:00.000Z",
      left_at: "2026-01-12T05:00:00.000Z",
      removed_at: "2026-01-12T05:00:00.000Z",
    }),
  ],
  groupRequests: [],
  bibleMarks: [],
  friends: null,
  bibleDays: [],
};

Deno.test("json: schema version 7, each group with its name, plan and dates, and the person's own posts under it", () => {
  const json = JSON.parse(buildJson(data, { exportedAt: EXPORTED, zone: "Africa/Lagos", included: new Map() }));
  assertEquals(json.schemaVersion, 14);
  assertEquals(Object.keys(json).slice(-5), ["readingGroups", "groupRequests", "bibleMarks", "friends", "bibleDays"]);
  assertEquals(json.readingGroups.length, 4);
  assertEquals(Object.keys(json.readingGroups[0]), [
    "group_id",
    "name",
    "plan_id",
    "starts_on",
    "leader",
    "description",
    "display_name",
    "picture_url",
    "joined_at",
    "left_at",
    "removed_at",
    "share_finished_days",
    "share_progress",
    "welcome_encouragement",
    "notifications_on",
    "finished_on",
    "days_read",
    "posts",
    "encouragements",
  ]);
  assertEquals(
    [
      json.readingGroups[0].share_finished_days,
      json.readingGroups[0].share_progress,
      json.readingGroups[0].welcome_encouragement,
      json.readingGroups[0].notifications_on,
      json.readingGroups[0].days_read,
    ],
    [true, true, false, true, 12],
    "the person's four switches and what they share",
  );
  assertEquals(json.readingGroups[0].posts, [
    {
      id: POST_1,
      day: 73,
      parent_id: null,
      body: "Genesis 24 reminded me that God guides ordinary errands.",
      created_at: "2026-03-14T07:00:00.000Z",
      hidden_at: null,
    },
    {
      id: POST_2,
      day: 73,
      parent_id: THEIR_POST,
      body: "Amen to that.",
      created_at: "2026-03-15T08:30:00.000Z",
      hidden_at: "2026-03-16T09:00:00.000Z",
    },
  ]);
  assertEquals([json.readingGroups[1].leader, json.readingGroups[1].description], [
    true,
    "Slow reading and kind words.",
  ]);
  assertEquals(json.readingGroups[0].description, null, "a group the person does not lead has no description here");
  assertEquals(json.profile.group_name, "Dana R.", "the profile keeps every column");
  assert(!JSON.stringify(json.readingGroups).includes("user_id"), "no user id in the groups");
});

Deno.test("markdown: a section per group, newest first, with its plan, the dates and the person's own posts in order", () => {
  const md = buildMarkdown(data, { exportedAt: EXPORTED, zone: "Africa/Lagos" });
  assert(md.includes("\n# Reading groups\n"), md);
  const section = md.slice(md.indexOf("# Reading groups"));
  const order = ["## Evening readers", "## Morning readers", "## Lunch readers", "## Night readers"].map((heading) =>
    section.indexOf(heading)
  );
  assert(order.every((at, index) => at >= 0 && (index === 0 || at > order[index - 1])), `newest first: ${order}`);
  assert(
    section.includes(
      [
        "## Morning readers",
        "",
        "Traditional order · 1 year",
        "",
        "Joined on March 14, 2026 as Dana R.",
        "",
        "**Day 73 · March 14, 2026**",
        "",
        "Genesis 24 reminded me that God guides ordinary errands.",
        "",
        "**Day 73 · March 15, 2026 · a reply**",
        "",
        "Amen to that.",
      ].join("\n"),
    ),
    section,
  );
  assert(
    section.includes(
      "## Evening readers\n\nBalanced reading · 6 months\n\nJoined on July 1, 2026 as Dana R.\n\nYou lead this group." +
        "\n\nDescription: Slow reading and kind words.",
    ),
    section,
  );
  assert(
    section.includes(
      "## Lunch readers\n\nTraditional order · 1 year\n\nJoined on February 1, 2026 as Dana R.\n\nLeft on February 20, 2026",
    ),
    section,
  );
  assert(
    section.includes(
      "## Night readers\n\nTraditional order · 1 year\n\nJoined on January 10, 2026 as Dana R.\n\nRemoved on January 12, 2026",
    ),
    section,
  );
  assert(
    !buildMarkdown({ ...data, readingGroups: [] }, { exportedAt: EXPORTED, zone: "UTC" }).includes("Reading groups"),
  );
});

Deno.test("json and markdown (prompt 48): the encouragement the person sent and received, the line and the day, never who", () => {
  const withEncouragement: UserData = {
    ...data,
    readingGroups: [
      group({
        encouragements: [
          { direction: "received", line: "praying", sent_at: "2026-03-14T09:00:00.000Z" },
          { direction: "sent", line: "keep_going", sent_at: "2026-03-15T09:00:00.000Z" },
          { direction: "received", line: "not_a_line", sent_at: "2026-03-16T09:00:00.000Z" },
        ],
      }),
    ],
  };
  const json = JSON.parse(buildJson(withEncouragement, { exportedAt: EXPORTED, zone: "UTC", included: new Map() }));
  assertEquals(json.readingGroups[0].encouragements, [
    { direction: "received", line: "praying", sent_at: "2026-03-14T09:00:00.000Z" },
    { direction: "sent", line: "keep_going", sent_at: "2026-03-15T09:00:00.000Z" },
    { direction: "received", line: "not_a_line", sent_at: "2026-03-16T09:00:00.000Z" },
  ]);
  assert(!JSON.stringify(json.readingGroups[0].encouragements).includes("user_"), "never the other person's id");

  const md = buildMarkdown(withEncouragement, { exportedAt: EXPORTED, zone: "UTC" });
  assert(
    md.includes(
      [
        "**Encouragement you received · March 14, 2026**",
        "",
        "Praying for you today.",
        "",
        "**Encouragement you sent · March 15, 2026**",
        "",
        "Keep going. You’re doing well.",
      ].join("\n"),
    ),
    md,
  );
  assert(!md.includes("March 16, 2026"), "a line the app does not know is left out of the Markdown");
});

Deno.test("readme: the reading groups are named among what is inside", () => {
  const readme = buildReadme({ exportedAt: EXPORTED, zone: "UTC", entries: 1, included: 0, leftOut: [] });
  assert(
    readme.includes(
      "- Reading groups: the reading groups you are or were in, the description of each group you lead, what you posted in them and the encouragement you sent and received there, at the end of journal.md and in journal.json, with what you chose to share in each group in journal.json.",
    ),
    readme,
  );
  assert(
    readme.includes(
      "- Requests to join: the reading groups you asked to join, when you asked and the answer, in journal.json.",
    ),
    readme,
  );
});

Deno.test("json (prompt 50): the requests the person sent, oldest first as read: the group, when and the answer", () => {
  const withRequests: UserData = {
    ...data,
    groupRequests: [
      { group: "Old readers", created_at: "2026-11-18T10:00:00.000Z", decision: null },
      { group: "Night readers", created_at: "2026-11-20T10:00:00.000Z", decision: "declined" },
      { group: "Day readers", created_at: "2026-11-25T10:00:00.000Z", decision: "welcomed" },
      { group: "Lunch readers", created_at: "2026-11-26T10:00:00.000Z", decision: "lapsed" },
      { group: "Evening readers", created_at: "2026-11-18T10:00:00.001Z", decision: null },
    ],
  };
  const json = JSON.parse(buildJson(withRequests, { exportedAt: EXPORTED, zone: "UTC", included: new Map() }));
  assertEquals(json.groupRequests, [
    { group: "Old readers", sentAt: "2026-11-18T10:00:00.000Z", answer: "lapsed" },
    { group: "Night readers", sentAt: "2026-11-20T10:00:00.000Z", answer: "declined" },
    { group: "Day readers", sentAt: "2026-11-25T10:00:00.000Z", answer: "welcomed" },
    { group: "Lunch readers", sentAt: "2026-11-26T10:00:00.000Z", answer: "lapsed" },
    { group: "Evening readers", sentAt: "2026-11-18T10:00:00.001Z", answer: "waiting" },
  ]);
  const md = buildMarkdown(withRequests, { exportedAt: EXPORTED, zone: "UTC" });
  assert(!md.includes("Old readers"), "the requests are in journal.json only");
});

Deno.test(
  "collect (prompt 50): the person's own requests, with each group's name, and the description of the groups they lead",
  async () => {
    const world = installWorld();
    try {
      const led = seedDiscoverable(world, USER, { name: "Led by me", description: "Our own words." });
      seedRequest(world, String(led.id), "user_other", { display_name: "Not mine" });
      const theirs = seedDiscoverable(world, "user_other", { name: "Theirs", description: "Their words." });
      seedMember(world, String(theirs.id), USER);
      const asked = seedDiscoverable(world, "user_third", { name: "Asked group", description: "Asked words." });
      const declined = seedDiscoverable(world, "user_third", { name: "Declined group" });
      seedRequest(world, String(declined.id), USER, {
        created_at: hoursAgo(72),
        decided_at: hoursAgo(48),
        decision: "declined",
      });
      seedRequest(world, String(asked.id), USER, { created_at: hoursAgo(5) });
      const data = await collectUserData(createAdmin(), USER);
      assertEquals(
        data.groupRequests.map((row) => [row.group, row.decision]),
        [["Declined group", "declined"], ["Asked group", null]],
      );
      assertEquals(
        data.readingGroups.map((row) => [row.name, row.leader, row.description]),
        [["Led by me", true, "Our own words."], ["Theirs", false, null]],
      );
      const text = JSON.stringify(data);
      for (const other of ["user_other", "user_third", "Not mine", "Their words.", "Asked words."]) {
        assert(!text.includes(other), other);
      }
      assertEquals(unscopedRequests(world, USER), []);
    } finally {
      world.restore();
    }
  },
);
