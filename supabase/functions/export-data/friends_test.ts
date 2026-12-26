import { unzipSync } from "fflate";

import type { UserData } from "../_shared/account/userData.ts";
import { befriend, seedAsked, seedFriend, seedHeart, seedShare } from "../_shared/friends/testing.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post } from "../process-entry/testing/fakes.ts";
import { buildJson, buildMarkdown, buildReadme, JSON_NAME, MARKDOWN_NAME, README_NAME } from "./archive.ts";
import { handle } from "./handler.ts";

// The export's friends (prompt 55, schema version 11): the person's own name for friends, the day they joined, the date each
// friendship began and the date of each request they sent, and never another person's name, id or picture. Prompt 56 (schema version 12):
// what they asked friends to pray for, its answer and the days friends prayed, and the days they prayed for a friend, never a friend's words.
// Prompt 57 (schema version 13): what they shared, as its reference or its plan's name, with the dates of the hearts on it, and the dates of
// the hearts they gave, never on what.

const EXPORTED = "2026-12-24T10:05:00.000Z";
const USER = "user_test";
const MINE = "9d000000-0000-4000-8000-000000000001";
const HERS = "9d000000-0000-4000-8000-000000000002";

const data: UserData = {
  profile: { id: USER, timezone: "UTC" },
  entries: [],
  conversations: [],
  readingPlans: [],
  planBookmarks: [],
  readingGroups: [],
  groupRequests: [],
  bibleMarks: [],
  bibleDays: [],
  friends: {
    name: "Dana R.",
    joined_at: "2026-12-01T08:00:00.000Z",
    // Half past eleven at night in UTC, which is the next day in Lagos.
    friendships: ["2026-12-05T23:30:00.000Z", "2026-12-20T09:00:00.000Z"],
    requests: ["2026-12-21T09:00:00.000Z"],
    prayer_requests: [
      {
        words: "Please pray for my interview.",
        created_at: "2026-12-10T23:30:00.000Z",
        answered_at: "2026-12-18T09:00:00.000Z",
        answer_line: "I got the job.",
        days: ["2026-12-11", "2026-12-11", "2026-12-13"],
      },
      {
        words: "Please pray for my mother.",
        created_at: "2026-12-22T09:00:00.000Z",
        answered_at: null,
        answer_line: null,
        days: [],
      },
    ],
    prayed: ["2026-12-19", "2026-12-20", "2026-12-20"],
    shares: [
      {
        book: "PSA",
        chapter: 23,
        first_verse: 1,
        last_verse: 3,
        plan_id: null,
        created_at: "2026-12-20T23:30:00.000Z",
        hearts: ["2026-12-21T09:00:00.000Z", "2026-12-21T10:00:00.000Z", "2026-12-23T09:00:00.000Z"],
      },
      {
        book: null,
        chapter: null,
        first_verse: null,
        last_verse: null,
        plan_id: "short-13",
        created_at: "2026-12-22T09:00:00.000Z",
        hearts: [],
      },
    ],
    hearts: ["2026-12-20T09:00:00.000Z", "2026-12-20T10:00:00.000Z"],
  },
};
const jsonOf = (from: UserData) =>
  JSON.parse(buildJson(from, { exportedAt: EXPORTED, zone: "UTC", included: new Map() }));

Deno.test("json: friends is the person's name and dates, null for a person who is not in Friends", () => {
  const json = jsonOf(data);
  assertEquals(json.schemaVersion, 14);
  assertEquals(Object.keys(json).at(-2), "friends");
  assertEquals(json.friends, {
    name: "Dana R.",
    joined_at: "2026-12-01T08:00:00.000Z",
    friendships: [{ since: "2026-12-05T23:30:00.000Z" }, { since: "2026-12-20T09:00:00.000Z" }],
    requests: [{ sent_at: "2026-12-21T09:00:00.000Z" }],
    prayer_requests: [
      {
        words: "Please pray for my interview.",
        shared_at: "2026-12-10T23:30:00.000Z",
        answered_at: "2026-12-18T09:00:00.000Z",
        answer_line: "I got the job.",
        friends_prayed_on: ["2026-12-11", "2026-12-11", "2026-12-13"],
      },
      {
        words: "Please pray for my mother.",
        shared_at: "2026-12-22T09:00:00.000Z",
        answered_at: null,
        answer_line: null,
        friends_prayed_on: [],
      },
    ],
    prayed_for_friends_on: ["2026-12-19", "2026-12-20", "2026-12-20"],
    shares: [
      {
        reference: "Psalm 23:1–3",
        plan: null,
        plan_id: null,
        shared_at: "2026-12-20T23:30:00.000Z",
        hearts_at: ["2026-12-21T09:00:00.000Z", "2026-12-21T10:00:00.000Z", "2026-12-23T09:00:00.000Z"],
      },
      {
        reference: null,
        plan: "Work and calling",
        plan_id: "short-13",
        shared_at: "2026-12-22T09:00:00.000Z",
        hearts_at: [],
      },
    ],
    hearts_given_at: ["2026-12-20T09:00:00.000Z", "2026-12-20T10:00:00.000Z"],
  });
  assertEquals(jsonOf({ ...data, friends: null }).friends, null);
  // A field nobody named here stays out, whatever was read.
  const more = { ...data.friends, code: "FRNDMEM2", with: "Annabel" } as unknown as UserData["friends"];
  assertEquals(jsonOf({ ...data, friends: more }).friends, json.friends);
});

Deno.test("markdown: a section of friends: each friendship and request by its day in the person's zone, what they asked friends to pray for, and the days they prayed; none when they are not in Friends", () => {
  const markdown = buildMarkdown(data, { exportedAt: EXPORTED, zone: "Africa/Lagos" });
  assertEquals(
    markdown.slice(markdown.indexOf("# Friends")),
    [
      "# Friends",
      "Friends see you as Dana R., since December 1, 2026.",
      "- Friends since December 6, 2026\n- Friends since December 20, 2026\n- A friend request you sent on December 21, 2026",
      "## What you asked friends to pray for",
      "**December 11, 2026**",
      "Please pray for my interview.",
      "Friends prayed on December 11, 2026; December 13, 2026.",
      "Answered on December 18, 2026: I got the job.",
      "**December 22, 2026**",
      "Please pray for my mother.",
      "## When you prayed for friends",
      "- December 19, 2026\n- December 20, 2026",
      "## What you shared with friends",
      "- Psalm 23:1–3, on December 21, 2026. Friends put a heart on it on December 21, 2026; December 23, 2026.\n- Work and calling, on December 22, 2026.",
      "## When you put a heart on what friends shared",
      "- December 20, 2026\n",
    ].join("\n\n"),
  );
  const noLine = { ...data.friends!.prayer_requests[0], answer_line: null, days: [] };
  assert(
    buildMarkdown({
      ...data,
      friends: { ...data.friends!, prayer_requests: [noLine], prayed: [], shares: [], hearts: [] },
    }, {
      exportedAt: EXPORTED,
      zone: "UTC",
    }).endsWith("Please pray for my interview.\n\nAnswered on December 18, 2026.\n"),
  );
  const alone = {
    ...data,
    friends: {
      ...data.friends!,
      friendships: [],
      requests: [],
      prayer_requests: [],
      prayed: [],
      shares: [],
      hearts: [],
    },
  };
  assert(buildMarkdown(alone, { exportedAt: EXPORTED, zone: "UTC" }).endsWith("since December 1, 2026.\n"));
  assert(!buildMarkdown({ ...data, friends: null }, { exportedAt: EXPORTED, zone: "UTC" }).includes("Friends"));
});

Deno.test("readme: it says what of friends is in the file, and that their names and their requests are not", () => {
  const readme = buildReadme({ exportedAt: EXPORTED, zone: "UTC", entries: 0, included: 0, leftOut: [] });
  assert(
    readme.includes("- Friends: the name your friends see, when each friendship began, each friend request you sent"),
  );
  assert(readme.includes("what you asked friends to pray for, with its answer and the days they prayed"));
  assert(
    readme.includes(
      "what you shared with them, with the dates of the hearts on it, and the dates of the hearts you gave",
    ),
  );
  assert(readme.includes("Your friends’ names, what they asked prayer for and what they shared are not in it."));
});

Deno.test("export: the file holds the person's own part of Friends and nothing of their friends", async () => {
  const world = installWorld();
  try {
    seedFriend(world, USER, { display_name: "Dana R.", code: "FRNDMEM2" });
    seedFriend(world, "user_anna", {
      display_name: "Annabel",
      picture_url: "https://img.clerk.com/annabel",
      code: "FRNDANN2",
    });
    seedFriend(world, "user_zoe", { display_name: "Zoelle", code: "FRNDZZE2" });
    befriend(world, USER, "user_anna");
    seedAsked(world, USER, "user_zoe");
    seedAsked(world, "user_zoe", USER);
    // Anna prayed for theirs, and they for hers.
    const ask = (id: string, user_id: string, words: string) =>
      world.prayerRequests.push({
        id,
        user_id,
        words,
        created_at: world.now(),
        answered_at: null,
        answer_line: null,
        hidden_at: null,
      });
    ask(MINE, USER, "Please pray for my interview.");
    ask(HERS, "user_anna", "Something only Annabel asked.");
    const day = (request_id: string, user_id: string, on: string) =>
      world.prayerResponses.push({ request_id, user_id, day: on, prayed_at: world.now() });
    day(MINE, "user_anna", "2026-12-20");
    day(HERS, USER, "2026-12-21");
    // They shared a verse, which Anna gave a heart, and gave one to a verse of hers.
    seedHeart(world, seedShare(world, USER), "user_anna", { created_at: "2026-12-22T09:00:00.000Z" });
    const hers = seedShare(world, "user_anna", { book: "ROM", chapter: 8, first_verse: 28, last_verse: 28 });
    seedHeart(world, hers, USER, { created_at: "2026-12-23T09:00:00.000Z" });
    seedHeart(world, hers, "user_zoe", { created_at: "2026-12-24T09:00:00.000Z" });
    const response = await post(world, handle, {}, { sub: USER });
    assertEquals(response.status, 200);
    const files = unzipSync([...world.exports.values()][0].bytes);
    const text = (name: string) => new TextDecoder().decode(files[name]);
    const json = JSON.parse(text(JSON_NAME));
    assertEquals([json.friends.name, json.friends.friendships.length, json.friends.requests.length], ["Dana R.", 1, 1]);
    assertEquals(
      json.friends.prayer_requests.map((row: Record<string, unknown>) => [row.words, row.friends_prayed_on]),
      [["Please pray for my interview.", ["2026-12-20"]]],
    );
    assertEquals(json.friends.prayed_for_friends_on, ["2026-12-21"]);
    assertEquals(
      json.friends.shares.map((row: Record<string, unknown>) => [row.reference, row.plan, row.hearts_at]),
      [["John 3:16", null, ["2026-12-22T09:00:00.000Z"]]],
    );
    assertEquals(json.friends.hearts_given_at, ["2026-12-23T09:00:00.000Z"]);
    assert(text(MARKDOWN_NAME).includes("# Friends"));
    for (const name of [JSON_NAME, MARKDOWN_NAME, README_NAME]) {
      for (
        const other of [
          "Annabel",
          "annabel",
          "Zoelle",
          "user_anna",
          "user_zoe",
          "FRNDANN2",
          "FRNDZZE2",
          MINE,
          HERS,
          "Romans 8:28",
          String(hers.id),
          "2026-12-24T09",
        ]
      ) {
        assert(!text(name).includes(other), `${name} names a friend`);
      }
    }
  } finally {
    world.restore();
  }
});
