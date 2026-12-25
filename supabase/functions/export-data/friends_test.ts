import { unzipSync } from "fflate";

import type { UserData } from "../_shared/account/userData.ts";
import { befriend, seedAsked, seedFriend } from "../_shared/friends/testing.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post } from "../process-entry/testing/fakes.ts";
import { buildJson, buildMarkdown, buildReadme, JSON_NAME, MARKDOWN_NAME, README_NAME } from "./archive.ts";
import { handle } from "./handler.ts";

// The export's friends (prompt 55, schema version 11): the person's own name for friends, the day they joined, the date each
// friendship began and the date of each request they sent, and never another person's name, id or picture.

const EXPORTED = "2026-12-24T10:05:00.000Z";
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
  friends: {
    name: "Dana R.",
    joined_at: "2026-12-01T08:00:00.000Z",
    // Half past eleven at night in UTC, which is the next day in Lagos.
    friendships: ["2026-12-05T23:30:00.000Z", "2026-12-20T09:00:00.000Z"],
    requests: ["2026-12-21T09:00:00.000Z"],
  },
};
const jsonOf = (from: UserData) =>
  JSON.parse(buildJson(from, { exportedAt: EXPORTED, zone: "UTC", included: new Map() }));

Deno.test("json: friends is the person's name and dates, null for a person who is not in Friends", () => {
  const json = jsonOf(data);
  assertEquals(json.schemaVersion, 11);
  assertEquals(Object.keys(json).at(-1), "friends");
  assertEquals(json.friends, {
    name: "Dana R.",
    joined_at: "2026-12-01T08:00:00.000Z",
    friendships: [{ since: "2026-12-05T23:30:00.000Z" }, { since: "2026-12-20T09:00:00.000Z" }],
    requests: [{ sent_at: "2026-12-21T09:00:00.000Z" }],
  });
  assertEquals(jsonOf({ ...data, friends: null }).friends, null);
  // A field nobody named here stays out, whatever was read.
  const more = { ...data.friends, code: "FRNDMEM2", with: "Annabel" } as unknown as UserData["friends"];
  assertEquals(jsonOf({ ...data, friends: more }).friends, json.friends);
});

Deno.test("markdown: a short section, each friendship and request by its day in the person's zone; none when they are not in Friends", () => {
  const markdown = buildMarkdown(data, { exportedAt: EXPORTED, zone: "Africa/Lagos" });
  assert(
    markdown.endsWith(
      "\n# Friends\n\nFriends see you as Dana R., since December 1, 2026.\n\n- Friends since December 6, 2026\n- Friends since December 20, 2026\n- A request you sent on December 21, 2026\n",
    ),
    markdown.slice(-260),
  );
  const alone = { ...data, friends: { ...data.friends!, friendships: [], requests: [] } };
  assert(buildMarkdown(alone, { exportedAt: EXPORTED, zone: "UTC" }).endsWith("since December 1, 2026.\n"));
  assert(!buildMarkdown({ ...data, friends: null }, { exportedAt: EXPORTED, zone: "UTC" }).includes("Friends"));
});

Deno.test("readme: it says what of friends is in the file, and that their names are not", () => {
  const readme = buildReadme({ exportedAt: EXPORTED, zone: "UTC", entries: 0, included: 0, leftOut: [] });
  assert(
    readme.includes("- Friends: the name your friends see, and when each friendship began and each request you sent"),
  );
  assert(readme.includes("Your friends’ names are not in it."));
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
    const response = await post(world, handle, {}, { sub: USER });
    assertEquals(response.status, 200);
    const files = unzipSync([...world.exports.values()][0].bytes);
    const text = (name: string) => new TextDecoder().decode(files[name]);
    const json = JSON.parse(text(JSON_NAME));
    assertEquals([json.friends.name, json.friends.friendships.length, json.friends.requests.length], ["Dana R.", 1, 1]);
    assert(text(MARKDOWN_NAME).includes("# Friends"));
    for (const name of [JSON_NAME, MARKDOWN_NAME, README_NAME]) {
      for (const other of ["Annabel", "annabel", "Zoelle", "user_anna", "user_zoe", "FRNDANN2", "FRNDZZE2"]) {
        assert(!text(name).includes(other), `${name} names a friend`);
      }
    }
  } finally {
    world.restore();
  }
});
