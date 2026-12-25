import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { RegisterPushError } from "../process-entry/contracts.ts";
import { blankLogLine } from "../_shared/log.ts";
import { seedFriend } from "../_shared/friends/testing.ts";
import { hoursAgo, logLines, seedGroup, seedMember } from "../_shared/groups/testing.ts";
import { handle, TOKENS_PER_ACCOUNT } from "./handler.ts";

// register-push (prompt 48, Decision 10): a token is kept only for an account in a reading group or in
// Friends (prompt 55), at most five an account (the
// oldest goes), one account a token (it moves); removing takes only the account's own token. Not behind the groups' switch.

const ME = "user_push_me";
const OTHER = "user_push_other";
const TOKEN = "ExponentPushToken[pushtest-me-phone]";

type Row = Record<string, unknown>;

function flow(work: (world: World) => Promise<void>) {
  return async () => {
    const world = installWorld();
    world.seedUser(ME);
    world.seedUser(OTHER);
    try {
      await work(world);
    } finally {
      world.restore();
    }
  };
}

const send = (world: World, body: unknown, sub = ME) => post(world, handle, body, { sub });
const failure = async (response: Response) => ((await response.json()) as RegisterPushError).error.code;
const tokensOf = (world: World, userId: string) =>
  world.pushTokens.filter((row) => row.user_id === userId).map((row) => row.token).sort();
const inGroup = (world: World, userId: string) => {
  const group = seedGroup(world, "user_push_leader");
  seedMember(world, String(group.id), userId);
  return group;
};
const seedToken = (world: World, token: string, userId: string, fields: Row = {}) =>
  world.pushTokens.push({
    token,
    user_id: userId,
    platform: "ios",
    updated_at: world.now(),
    last_ticket_id: null,
    last_ticket_at: null,
    ...fields,
  });

Deno.test(
  "save: an account in no group keeps nothing, and the phone's token is taken from the account that held it",
  flow(async (world) => {
    const response = await send(world, { token: TOKEN, platform: "ios" });
    assertEquals(response.status, 200);
    assertEquals(await response.json(), { ok: true });
    assertEquals(world.pushTokens.length, 0);

    // A former member is in no group.
    const group = seedGroup(world, "user_push_leader");
    seedMember(world, String(group.id), ME, { left_at: hoursAgo(1) });
    seedToken(world, TOKEN, OTHER);
    assertEquals((await send(world, { token: TOKEN, platform: "ios" })).status, 200);
    assertEquals(world.pushTokens.length, 0);
  }),
);

Deno.test(
  "save: an account in Friends and in no group keeps the token; once it has left Friends too, nothing is kept",
  flow(async (world) => {
    seedFriend(world, ME);
    assertEquals((await send(world, { token: TOKEN, platform: "ios" })).status, 200);
    assertEquals(world.pushTokens.map((row) => [row.token, row.user_id]), [[TOKEN, ME]]);
    world.friendProfiles.length = 0;
    assertEquals((await send(world, { token: TOKEN, platform: "ios" })).status, 200);
    assertEquals(world.pushTokens.length, 0);
  }),
);

Deno.test(
  "save: an account in a group keeps the token once, and saving again only refreshes it",
  flow(async (world) => {
    inGroup(world, ME);
    assertEquals((await send(world, { token: TOKEN, platform: "ios" })).status, 200);
    assertEquals(world.pushTokens.map((row) => [row.token, row.user_id, row.platform]), [[TOKEN, ME, "ios"]]);
    const first = String(world.pushTokens[0].updated_at);
    assertEquals((await send(world, { token: TOKEN, platform: "ios" })).status, 200);
    assertEquals(world.pushTokens.length, 1);
    assert(String(world.pushTokens[0].updated_at) > first, "refreshed");
  }),
);

Deno.test(
  "save: a token registered by another account moves to the account registering it",
  flow(async (world) => {
    inGroup(world, ME);
    inGroup(world, OTHER);
    seedToken(world, TOKEN, OTHER, { last_ticket_id: "ticket-1", last_ticket_at: hoursAgo(1) });
    assertEquals((await send(world, { token: TOKEN, platform: "ios" })).status, 200);
    assertEquals(world.pushTokens.map((row) => [row.token, row.user_id]), [[TOKEN, ME]]);
    assertEquals(tokensOf(world, OTHER), []);
  }),
);

Deno.test(
  "save: an account keeps its newest five, and the oldest goes",
  flow(async (world) => {
    inGroup(world, ME);
    for (let n = 1; n <= TOKENS_PER_ACCOUNT; n += 1) {
      seedToken(world, `ExponentPushToken[pushtest-old-${n}]`, ME, { updated_at: hoursAgo(10 - n) });
    }
    seedToken(world, "ExponentPushToken[pushtest-theirs]", OTHER, { updated_at: hoursAgo(20) });
    assertEquals((await send(world, { token: TOKEN, platform: "ios" })).status, 200);
    assertEquals(TOKENS_PER_ACCOUNT, 5);
    assertEquals(tokensOf(world, ME), [
      "ExponentPushToken[pushtest-me-phone]",
      "ExponentPushToken[pushtest-old-2]",
      "ExponentPushToken[pushtest-old-3]",
      "ExponentPushToken[pushtest-old-4]",
      "ExponentPushToken[pushtest-old-5]",
    ]);
    assertEquals(tokensOf(world, OTHER), ["ExponentPushToken[pushtest-theirs]"], "another account's tokens stay");
  }),
);

Deno.test(
  "remove: the account's own token goes; another account's token stays, with the same answer",
  flow(async (world) => {
    seedToken(world, TOKEN, ME);
    seedToken(world, "ExpoPushToken[pushtest-theirs]", OTHER);
    const own = await send(world, { token: TOKEN, remove: true });
    assertEquals([own.status, await own.json()], [200, { ok: true }]);
    const theirs = await send(world, { token: "ExpoPushToken[pushtest-theirs]", remove: true });
    assertEquals([theirs.status, await theirs.json()], [200, { ok: true }]);
    assertEquals(world.pushTokens.map((row) => [row.token, row.user_id]), [["ExpoPushToken[pushtest-theirs]", OTHER]]);
  }),
);

Deno.test(
  "a token of another shape, a missing one, both actions or neither, and another platform are INVALID_REQUEST",
  flow(async (world) => {
    inGroup(world, ME);
    const long = `ExponentPushToken[${"x".repeat(200 - "ExponentPushToken[]".length + 1)}]`;
    for (
      const body of [
        {},
        { platform: "ios" },
        { token: 12, platform: "ios" },
        { token: "ExponentPushToken[]", platform: "ios" },
        { token: "ExponentPushToken[a b]", platform: "ios" },
        { token: "PushToken[abc]", platform: "ios" },
        { token: `${TOKEN} `, platform: "ios" },
        { token: long, platform: "ios" },
        { token: TOKEN, platform: "android" },
        { token: TOKEN },
        { token: TOKEN, platform: "ios", remove: true },
        { token: TOKEN, remove: false },
        { token: TOKEN, remove: "yes" },
        [TOKEN],
      ]
    ) {
      const response = await send(world, body);
      assertEquals([response.status, await failure(response)], [400, "INVALID_REQUEST"], JSON.stringify(body));
    }
    assertEquals(world.pushTokens.length, 0);
    const longest = `ExponentPushToken[${"x".repeat(200 - "ExponentPushToken[]".length)}]`;
    assertEquals((await send(world, { token: longest, platform: "ios" })).status, 200, "200 characters is the most");
  }),
);

Deno.test(
  "the door: no session is UNAUTHORIZED, GET is METHOD_NOT_ALLOWED, and the groups' switch does not close it",
  flow(async (world) => {
    inGroup(world, ME);
    assertEquals(Deno.env.get("READING_GROUPS_ENABLED"), undefined);
    assertEquals(
      await failure(await post(world, handle, { token: TOKEN, platform: "ios" }, { token: null })),
      "UNAUTHORIZED",
    );
    assertEquals(await failure(await post(world, handle, null, { sub: ME, method: "GET" })), "METHOD_NOT_ALLOWED");
    assertEquals((await send(world, { token: TOKEN, platform: "ios" })).status, 200);
    assertEquals(tokensOf(world, ME), [TOKEN]);
  }),
);

Deno.test(
  "log: what was asked and how it went, never the token or the account",
  flow(async (world) => {
    inGroup(world, ME);
    await send(world, { token: TOKEN, platform: "ios" });
    await send(world, { token: TOKEN, remove: true });
    await send(world, { token: "not a token", platform: "ios" });
    const lines = logLines(world);
    assertEquals(lines.length, 3);
    assertEquals(
      Object.keys(lines[0]).sort(),
      Object.keys(blankLogLine({ requestId: "x", status: 200, pushAction: null })).sort(),
    );
    assertEquals(lines.map((line) => [line.status, line.pushAction, line.code, line.reason]), [
      [200, "save", null, null],
      [200, "remove", null, null],
      [400, null, "INVALID_REQUEST", "token"],
    ]);
    const text = world.logs.join("\n");
    for (const secret of [TOKEN, "pushtest-me-phone", "not a token", ME]) assert(!text.includes(secret), secret);
  }),
);
