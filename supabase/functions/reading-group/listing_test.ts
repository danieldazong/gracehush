import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { GroupJourney, ReadingGroupError, ReadingGroupRequest } from "../process-entry/contracts.ts";
import {
  ageAccount,
  hoursAgo,
  logLines,
  screenBlocked,
  screenHeavy,
  screenUncertain,
  seedDiscoverable,
  seedGroup,
  seedMember,
  seedRequest,
  TODAY,
  unkind,
  withDiscoverableOn,
} from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// reading-group (prompt 50, Decisions 2, 4 and 5): a group's listing, chosen at `create` or with `set-listing`. A private group
// is invitation only. A discoverable group is joined by request (the default) or at once, and may have a description of 1 to
// 200 characters: screened first (with the two names at create, alone at set-listing, and only when it changed), refused
// with a link, then checked for kindness; a heavy one is never saved. Only a leader whose account is a week old and against
// whom no report was upheld may list a group.

const ME = "user_lister_me";
const OTHER = "user_lister_other";

type Row = Record<string, unknown>;

function flow(work: (world: World) => Promise<void>) {
  return async () => {
    const world = installWorld();
    world.seedUser(ME);
    world.clerkUsers.add(ME);
    const saved = { ...timing };
    timing.retryBackoffMs = 1;
    try {
      await withDiscoverableOn(() => work(world));
    } finally {
      await world.settleBackground();
      Object.assign(timing, saved);
      world.restore();
    }
  };
}

const send = (world: World, body: ReadingGroupRequest | Row, sub = ME) => post(world, handle, body, { sub });
const json = async (response: Response) => (await response.json()) as Row;
const failure = async (response: Response) => ((await response.json()) as ReadingGroupError).error.code;
const refusal = async (response: Response) => {
  const body = (await response.json()) as ReadingGroupError;
  return [response.status, body.error.code, body.error.message];
};
const createNew = (fields: Row = {}) => ({
  action: "create",
  name: "Wizard test group",
  displayName: "Dana R.",
  planId: "chronological-1-year",
  startsOn: TODAY,
  ...fields,
});
const listing = (group: Row, fields: Row = {}) => ({
  action: "set-listing",
  groupId: group.id,
  visibility: "discoverable",
  ...fields,
});
const myProfile = (world: World) => world.users.find((row) => row.id === ME) as Row;
const listingCalls = (world: World) => world.rpcCalls.filter((call) => call.name === "set_reading_group_listing");
const TOO_NEW = [403, "ACCOUNT_TOO_NEW", "You can make a group discoverable once your account is a week old."];
const REFUSED = [403, "LISTING_REFUSED", "This group can’t be made discoverable."];

// ---- create -----------------------------------------------------------------------------------------------------------

Deno.test(
  "create, discoverable: the description is screened and checked with the two names as one text; the group is made, then " +
    "listed with its join rule and description",
  flow(async (world) => {
    ageAccount(world, ME, 30);
    const response = await send(world, createNew({ visibility: "discoverable", description: "  We read slowly.  " }));
    assertEquals(response.status, 200);
    const body = await json(response);
    const group = world.groups[0];
    assertEquals(body.groupId, group.id);
    assertEquals([group.visibility, group.join_rule, group.description], [
      "discoverable",
      "request",
      "We read slowly.",
    ]);
    assertEquals(world.callOrder, ["screening", "kindness"]);
    const screened = JSON.stringify(world.screenCalls[0].json);
    const checked = JSON.stringify(world.kindnessCalls[0].json);
    for (const words of ["Wizard test group", "Dana R.", "We read slowly."]) assert(screened.includes(words), words);
    assertEquals(["Wizard test group", "Dana R.", "We read slowly."].map((words) => checked.includes(words)), [
      false,
      false,
      true,
    ]);
    assertEquals(world.rpcCalls.map((call) => call.name), ["create_reading_group", "set_reading_group_listing"]);
    assertEquals(world.rpcCalls[1].args, {
      p_leader: ME,
      p_group: group.id,
      p_visibility: "discoverable",
      p_join_rule: "request",
      p_description: "We read slowly.",
    });

    const second = await json(
      await send(world, createNew({ planId: "balanced-1-year", visibility: "discoverable", joinRule: "anyone" })),
    );
    const made = world.groups.find((row) => row.id === second.groupId)!;
    assertEquals([made.visibility, made.join_rule, made.description], ["discoverable", "anyone", null]);

    const third = await json(
      await send(
        world,
        createNew({ planId: "traditional-order", visibility: "discoverable", description: "x".repeat(200) }),
      ),
    );
    assertEquals(world.groups.find((row) => row.id === third.groupId)!.description, "x".repeat(200));
  }),
);

Deno.test(
  "create, private: 47's create exactly, for any account; a private group takes no join rule or description, and bad " +
    "listing fields are bad requests",
  flow(async (world) => {
    const response = await send(world, createNew({ visibility: "private" }));
    assertEquals(response.status, 200);
    assertEquals([world.groups[0].visibility, world.groups[0].join_rule], ["private", "invite"]);
    assertEquals(listingCalls(world).length, 0);
    for (
      const fields of [
        { visibility: "private", joinRule: "anyone" },
        { visibility: "private", description: "Words." },
        { joinRule: "request" },
        { description: "Words." },
        { visibility: "public" },
        { visibility: "discoverable", joinRule: "invite" },
        { visibility: "discoverable", description: "x".repeat(201) },
        { visibility: "discoverable", description: 12 },
      ]
    ) {
      assertEquals(await failure(await send(world, createNew(fields))), "INVALID_REQUEST", JSON.stringify(fields));
    }
    assertEquals([world.screenCalls.length, world.groups.length], [1, 1]);
  }),
);

Deno.test(
  "create, discoverable: Decision 5 after the screening and before the kindness check: an account under 7 days old is " +
    "ACCOUNT_TOO_NEW, an upheld report LISTING_REFUSED, and nothing is made",
  flow(async (world) => {
    ageAccount(world, ME, 6);
    assertEquals(await refusal(await send(world, createNew({ visibility: "discoverable" }))), TOO_NEW);
    assertEquals(world.callOrder, ["screening"]);
    ageAccount(world, ME, 8);
    myProfile(world).groups_upheld_at = hoursAgo(24);
    assertEquals(await refusal(await send(world, createNew({ visibility: "discoverable" }))), REFUSED);
    assertEquals([world.groups.length, world.rpcCalls.length, world.kindnessCalls.length], [0, 0, 0]);
    assertEquals((await send(world, createNew({ visibility: "private" }))).status, 200, "a private group still can be");
  }),
);

Deno.test(
  "create, discoverable: a description with a link is refused (LINK), and nothing is made",
  flow(async (world) => {
    ageAccount(world, ME, 30);
    for (
      const description of ["Read with us at https://example.org", "Write to readers@example.org", "See ourgroup.com"]
    ) {
      const response = await send(world, createNew({ visibility: "discoverable", description }));
      assertEquals([response.status, await failure(response)], [422, "LINK"], description);
    }
    assertEquals([world.groups.length, world.kindnessCalls.length], [0, 0]);
  }),
);

Deno.test(
  "create, discoverable: a heavy description saves nothing and answers only heavy and the help line's kind, whatever else " +
    "is wrong",
  flow(async (world) => {
    // An account three days old and a link: a heavy description is still answered first.
    ageAccount(world, ME, 3);
    for (
      const [reply, help] of [
        [screenHeavy("abuse"), "abuse"],
        [screenUncertain(), "crisis"],
        [screenBlocked(), "crisis"],
      ] as const
    ) {
      world.screenQueue.push(reply);
      const description = "Words for the screening, at example.com";
      const response = await send(world, createNew({ visibility: "discoverable", description }));
      assertEquals(await json(response), { heavy: true, helpKind: help });
    }
    assertEquals([world.groups.length, world.groupMembers.length, world.journeys.length], [0, 0, 0]);
    assertEquals([world.kindnessCalls.length, world.rpcCalls.length], [0, 0]);
    const line = logLines(world).at(-1)!;
    assertEquals([line.screen, line.kindness, line.code], ["crisis", null, null]);
  }),
);

Deno.test(
  "create, discoverable: when the listing cannot be written the group is still made, private, and made once",
  flow(async (world) => {
    ageAccount(world, ME, 30);
    world.fail.listingRpc = 1;
    const response = await send(world, createNew({ visibility: "discoverable", description: "Kind words." }));
    assertEquals(response.status, 200);
    const body = await json(response);
    assertEquals(world.groups.length, 1);
    const group = world.groups[0];
    assertEquals([group.id, group.visibility, group.description], [body.groupId, "private", null]);
    assertEquals((body.journey as GroupJourney).groupId, group.id);
    assertEquals(
      world.rpcCalls.filter((call) => call.name === "create_reading_group").length,
      1,
      "never a second group",
    );
  }),
);

// ---- set-listing ------------------------------------------------------------------------------------------------------

Deno.test(
  "set-listing: a new description is screened and checked alone, then saved; one that did not change is not screened, " +
    "an absent one is kept, an empty one is cleared, and Decision 5 is checked every time",
  flow(async (world) => {
    ageAccount(world, ME, 30);
    const group = seedGroup(world, ME, { name: "Morning readers" });
    assertEquals(await json(await send(world, listing(group, { description: "  New words for the group.  " }))), {
      ok: true,
    });
    assertEquals([group.visibility, group.join_rule, group.description], [
      "discoverable",
      "request",
      "New words for the group.",
    ]);
    assertEquals(world.callOrder, ["screening", "kindness"]);
    const screened = JSON.stringify(world.screenCalls[0].json);
    assert(screened.includes("New words for the group."));
    assert(!screened.includes("Morning readers"), "the description alone");

    const unchanged = { joinRule: "anyone", description: "New words for the group." };
    assertEquals(await json(await send(world, listing(group, unchanged))), { ok: true });
    assertEquals([group.join_rule, world.screenCalls.length], ["anyone", 1]);
    assertEquals(await json(await send(world, listing(group, { joinRule: "request" }))), { ok: true });
    assertEquals([group.join_rule, group.description, world.screenCalls.length], [
      "request",
      "New words for the group.",
      1,
    ]);
    assertEquals(await json(await send(world, listing(group, { description: "   " }))), { ok: true });
    assertEquals([group.description, world.screenCalls.length], [null, 1]);
    assertEquals(listingCalls(world).length, 4);

    ageAccount(world, ME, 3);
    assertEquals(await refusal(await send(world, listing(group))), TOO_NEW);
    assertEquals(world.screenCalls.length, 1, "nothing to screen, and Decision 5 still holds");
    assertEquals(listingCalls(world).length, 4);
  }),
);

Deno.test(
  "set-listing: Decision 5 with a new description comes after the screening; too new or upheld, and nothing changes",
  flow(async (world) => {
    const group = seedGroup(world, ME);
    ageAccount(world, ME, 6);
    assertEquals(await refusal(await send(world, listing(group, { description: "Kind words." }))), TOO_NEW);
    assertEquals(world.callOrder, ["screening"]);
    ageAccount(world, ME, 30);
    myProfile(world).groups_upheld_at = hoursAgo(1);
    assertEquals(await refusal(await send(world, listing(group, { description: "Kind words." }))), REFUSED);
    assertEquals([group.visibility, group.join_rule, group.description], ["private", "invite", null]);
    assertEquals(listingCalls(world).length, 0);
  }),
);

Deno.test(
  "set-listing: a heavy description is never saved and answers only heavy and the kind; a link is LINK; an unkind one is " +
    "refused; the listing stays as it was",
  flow(async (world) => {
    const group = seedDiscoverable(world, ME, { description: "Old words." });
    world.screenQueue.push(screenHeavy("emergency"));
    assertEquals(await json(await send(world, listing(group, { description: "Words for the screening." }))), {
      heavy: true,
      helpKind: "emergency",
    });
    assertEquals(world.kindnessCalls.length, 0);
    assertEquals(await failure(await send(world, listing(group, { description: "Find us at example.net" }))), "LINK");
    world.kindnessQueue.push(unkind("attack"));
    assertEquals(await json(await send(world, listing(group, { description: "Some refused words." }))), {
      refused: true,
    });
    assertEquals([group.description, group.join_rule], ["Old words.", "request"]);
    assertEquals(listingCalls(world).length, 0);
  }),
);

Deno.test(
  "set-listing, private: no screening and no Decision 5; the description goes, the join rule is 'invite', the waiting " +
    "requests lapse and the members stay; a private listing takes no other field",
  flow(async (world) => {
    const group = seedDiscoverable(world, ME, { description: "Old words.", join_rule: "anyone" });
    seedMember(world, String(group.id), OTHER);
    const waiting = seedRequest(world, String(group.id), "user_lister_asker");
    myProfile(world).groups_upheld_at = hoursAgo(1);
    const toPrivate = { action: "set-listing", groupId: group.id, visibility: "private" };
    assertEquals(await json(await send(world, toPrivate)), { ok: true });
    assertEquals([group.visibility, group.join_rule, group.description], ["private", "invite", null]);
    assertEquals([waiting.decision, waiting.decided_at !== null], ["lapsed", true]);
    assertEquals(world.groupMembers.filter((row) => row.group_id === group.id && row.left_at === null).length, 2);
    assertEquals(world.screenCalls.length, 0);
    assertEquals(listingCalls(world).map((call) => [call.args.p_join_rule, call.args.p_description]), [[null, null]]);
    for (
      const fields of [
        { joinRule: "request" },
        { description: "Words." },
        { description: "" },
        { visibility: "public" },
        { visibility: "discoverable", joinRule: "invite" },
        { visibility: "discoverable", description: "x".repeat(201) },
      ]
    ) {
      assertEquals(
        await failure(await send(world, { ...toPrivate, ...fields })),
        "INVALID_REQUEST",
        JSON.stringify(fields),
      );
    }
  }),
);

Deno.test(
  "set-listing: a delisted group (three people reported it, prompt 50b) is never discoverable again, LISTING_REFUSED, " +
    "while private is still answered ok",
  flow(async (world) => {
    ageAccount(world, ME, 30);
    const group = seedGroup(world, ME, { delisted_at: hoursAgo(1) });
    assertEquals(await refusal(await send(world, listing(group, { joinRule: "anyone" }))), REFUSED);
    assertEquals([group.visibility, group.join_rule, group.description], ["private", "invite", null]);
    assertEquals(listingCalls(world).length, 1, "the database answered 'delisted'");
    assertEquals(await json(await send(world, { action: "set-listing", groupId: group.id, visibility: "private" })), {
      ok: true,
    });
  }),
);

Deno.test(
  "set-listing: the leader's alone: anyone else, or a group that is not there, is NOT_FOUND, and nothing is screened",
  flow(async (world) => {
    ageAccount(world, ME, 30);
    const group = seedDiscoverable(world, OTHER);
    seedMember(world, String(group.id), ME);
    assertEquals(await failure(await send(world, listing(group, { description: "Mine now." }))), "NOT_FOUND");
    assertEquals(
      await failure(await send(world, { action: "set-listing", groupId: group.id, visibility: "private" })),
      "NOT_FOUND",
    );
    assertEquals(await failure(await send(world, listing({ id: crypto.randomUUID() }))), "NOT_FOUND");
    assertEquals([world.screenCalls.length, listingCalls(world).length], [0, 0]);
    assertEquals(group.visibility, "discoverable");
  }),
);
