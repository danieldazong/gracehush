import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { GroupJourney, ReadingGroupError, ReadingGroupRequest } from "../process-entry/contracts.ts";
import { blankLogLine } from "../_shared/log.ts";
import {
  ageAccount,
  hoursAgo,
  logLines,
  seedDiscoverable,
  seedGroup,
  seedJourney,
  seedMember,
  seedPost,
  seedRequest,
  TODAY,
  withDiscoverableOn,
  withGroupsOn,
} from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// reading-group (prompt 50): groups anyone can find. `find` lists the discoverable groups a person may find, with what a stranger
// may see and nothing else (Decisions 3 and 6); `preview` and `join` by a group's id go through the door (reading_group_door),
// which answers one refusal for every closed door; a discoverable group holds 200 members and a private one 50 (Decision 10).
// Everything here needs both switches (Decision 1).

const ME = "user_finder_me";
const LEADER = "user_finder_leader";
const OTHER = "user_finder_other";
const NOT_TAKING = "This group isn’t taking new members right now.";

type Row = Record<string, unknown>;

function flow(work: (world: World) => Promise<void>, options: { switches?: "both" | "none" } = {}) {
  return async () => {
    const world = installWorld();
    world.seedUser(ME);
    world.clerkUsers.add(ME);
    const saved = { ...timing };
    timing.retryBackoffMs = 1;
    try {
      if (options.switches === "none") await work(world);
      else await withDiscoverableOn(() => work(world));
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
const found = async (world: World, body: Row = {}, sub = ME) =>
  ((await json(await send(world, { action: "find", ...body }, sub))).groups as Row[]).map((row) => row.groupId);
const leaderRow = (world: World, group: Row) =>
  world.groupMembers.find((row) => row.group_id === group.id && row.user_id === group.leader_id)!;
const openReport = (world: World, group: Row, fields: Row = {}) => {
  const row: Row = {
    id: crypto.randomUUID(),
    reporter_id: OTHER,
    group_id: group.id,
    post_id: null,
    reported_user_id: null,
    reason: "unkind",
    created_at: hoursAgo(1),
    resolved_at: hoursAgo(1),
    resolution: "noted",
    ...fields,
  };
  world.groupReports.push(row);
  return row;
};
// Prompt 50b: a group three people reported, as report_in_group leaves it (private again, for good).
const seedDelisted = (world: World, leaderId: string, fields: Row = {}) =>
  seedDiscoverable(world, leaderId, { delisted_at: hoursAgo(1), ...fields });
const block = (world: World, blocker: string, blocked: string) =>
  world.userBlocks.push({ blocker_id: blocker, blocked_id: blocked, blocked_name: "Someone", created_at: hoursAgo(1) });

// ---- the switches and the bar -------------------------------------------------------------------------------------------

Deno.test(
  "switches: status answers both; every new action, and create, preview and join with this step's fields, are GROUPS_OFF " +
    "unless both are on",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    const request = seedRequest(world, String(group.id), OTHER);
    const create = { action: "create", name: "G", displayName: "D", planId: "traditional-order", startsOn: TODAY };
    const bodies: Row[] = [
      { action: "find" },
      { action: "ask", groupId: group.id, displayName: "Dana R." },
      { action: "requests", groupId: group.id },
      { action: "answer", groupId: group.id, requestId: request.id, welcome: true },
      { action: "set-listing", groupId: group.id, visibility: "private" },
      { action: "preview", groupId: group.id },
      { action: "join", groupId: group.id, displayName: "Dana R.", today: TODAY },
      { ...create, visibility: "private" },
      { ...create, visibility: "discoverable", description: "Slow reading and kind words." },
    ];
    const status = async () => await json(await send(world, { action: "status" }));
    const allOff = async (why: string) => {
      for (const body of bodies) {
        const response = await send(world, body);
        assertEquals(response.status, 503, `${why}: ${body.action}`);
        assertEquals(await failure(response), "GROUPS_OFF", `${why}: ${body.action}`);
      }
    };
    assertEquals(await status(), { enabled: false, discoverable: false });
    await allOff("both off");
    Deno.env.set("DISCOVERABLE_GROUPS_ENABLED", "true");
    try {
      assertEquals(await status(), { enabled: false, discoverable: false }, "the new switch alone opens nothing");
      await allOff("groups off");
    } finally {
      Deno.env.delete("DISCOVERABLE_GROUPS_ENABLED");
    }
    await withGroupsOn(async () => {
      assertEquals(await status(), { enabled: true, discoverable: false });
      await allOff("discoverable off");
      Deno.env.set("DISCOVERABLE_GROUPS_ENABLED", "TRUE");
      try {
        assertEquals(await status(), { enabled: true, discoverable: false }, "exactly true, nothing else");
      } finally {
        Deno.env.delete("DISCOVERABLE_GROUPS_ENABLED");
      }
      // 47's ways in are 47's: a code still previews.
      assertEquals((await send(world, { action: "preview", code: group.invite_code })).status, 200);
    });
    await withDiscoverableOn(async () => assertEquals(await status(), { enabled: true, discoverable: true }));
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0, "nothing is screened while closed");
    assertEquals(world.rpcCalls.length, 0, "and no function of the database is asked");
    assertEquals([world.groups.length, world.groupRequests.length], [1, 1]);
  }, { switches: "none" }),
);

Deno.test(
  "barred: a person GraceHush barred can find, ask, join, list and answer nothing; status still answers",
  flow(async (world) => {
    (world.users.find((row) => row.id === ME) as Row).groups_barred_at = hoursAgo(1);
    const group = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    const mine = seedDiscoverable(world, ME);
    const request = seedRequest(world, String(mine.id), OTHER);
    for (
      const body of [
        { action: "find" },
        { action: "preview", groupId: group.id },
        { action: "join", groupId: group.id, displayName: "Dana R.", today: TODAY },
        { action: "ask", groupId: group.id, displayName: "Dana R." },
        { action: "requests", groupId: mine.id },
        { action: "answer", groupId: mine.id, requestId: request.id, welcome: false },
        { action: "set-listing", groupId: mine.id, visibility: "private" },
      ]
    ) {
      const response = await send(world, body);
      assertEquals([response.status, await failure(response)], [403, "BARRED"], String(body.action));
    }
    assertEquals(world.screenCalls.length, 0);
    assertEquals(world.rpcCalls.length, 0);
    assertEquals(await json(await send(world, { action: "status" })), { enabled: true, discoverable: true });
  }),
);

// ---- find -------------------------------------------------------------------------------------------------------------

Deno.test(
  "find: a stranger sees Decision 3's fields and nothing else: no member's name or picture, no post, no invitation code",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, {
      name: "Evening readers",
      plan_id: "chronological-1-year",
      description: "We read in the evening and share one thought.",
    });
    Object.assign(leaderRow(world, group), {
      display_name: "Grace L.",
      picture_url: "https://img.clerk.com/leader-face",
    });
    seedMember(world, String(group.id), OTHER, {
      display_name: "Sam Member",
      picture_url: "https://img.clerk.com/member-face",
    });
    seedPost(world, String(group.id), OTHER, { body: "Words only the members read." });
    const body = await json(await send(world, { action: "find" }));
    assertEquals(body, {
      groups: [{
        groupId: group.id,
        name: "Evening readers",
        planId: "chronological-1-year",
        members: 2,
        leaderName: "Grace L.",
        description: "We read in the evening and share one thought.",
        joinRule: "request",
        member: false,
      }],
      more: false,
    });
    const text = JSON.stringify(body);
    for (
      const secret of [
        "Sam Member",
        "member-face",
        "leader-face",
        "Words only the members read.",
        String(group.invite_code),
        OTHER,
        LEADER,
      ]
    ) {
      assert(!text.includes(secret), `find shows ${secret}`);
    }
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0, "a search asks no model");
  }),
);

Deno.test(
  "find: a private group is never listed, and a group made private leaves Find at once",
  flow(async (world) => {
    seedGroup(world, LEADER, { name: "Private readers" });
    ageAccount(world, LEADER, 30);
    const listed = seedDiscoverable(world, LEADER, { name: "Open readers" });
    assertEquals(await found(world), [listed.id]);
    assertEquals(
      await json(await send(world, { action: "set-listing", groupId: listed.id, visibility: "private" }, LEADER)),
      { ok: true },
    );
    assertEquals(await found(world), []);
  }),
);

Deno.test(
  "find: a delisted group is left out for everyone; a group the person reported is left out for them alone, and their " +
    "report of a post or a member in it changes nothing",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    seedMember(world, String(group.id), OTHER);
    const post = seedPost(world, String(group.id), LEADER);
    openReport(world, group, { post_id: post.id, reporter_id: ME });
    openReport(world, group, { reported_user_id: LEADER, reason: "worried", reporter_id: ME });
    assertEquals(await found(world), [group.id], "a post's or a member's report hides nothing");
    openReport(world, group, { reporter_id: OTHER });
    assertEquals(await found(world), [group.id], "someone else's report of the group hides nothing from the person");
    openReport(world, group, { reporter_id: ME });
    assertEquals(await found(world), [], "the person's own report of the group");
    const third = "user_finder_third";
    world.seedUser(third);
    world.clerkUsers.add(third);
    assertEquals(await found(world, {}, third), [group.id], "a person who reported nothing finds it");
    // Delisted (prompt 50b): private again, for good; left out even if its row still said discoverable.
    const delisted = seedDelisted(world, LEADER);
    assertEquals(await found(world, {}, third), [group.id], "the delisted group is left out for everyone");
    assertEquals(delisted.visibility, "discoverable");
  }),
);

Deno.test(
  "find: a group whose leader and the person blocked each other, either way, is left out",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    block(world, LEADER, ME);
    assertEquals(await found(world), [], "the leader blocked the person");
    assertEquals(await found(world, {}, OTHER), [group.id], "anyone else still finds it");
    world.userBlocks.splice(0);
    block(world, ME, LEADER);
    assertEquals(await found(world), [], "the person blocked the leader");
    world.userBlocks.splice(0);
    assertEquals(await found(world), [group.id]);
  }),
);

Deno.test(
  "find: a full group, a group the person was removed from, and a leader who does not meet Decision 5 are left out",
  flow(async (world) => {
    const full = seedDiscoverable(world, LEADER);
    for (let n = 0; n < 199; n += 1) seedMember(world, String(full.id), `user_full_${n}`);
    assertEquals(await found(world), [], "200 members");
    world.groupMembers.find((row) => row.user_id === "user_full_0")!.left_at = hoursAgo(1);
    assertEquals(await found(world), [full.id], "199 members");

    const removedFrom = seedDiscoverable(world, "user_finder_second");
    seedMember(world, String(removedFrom.id), ME, { left_at: hoursAgo(2), removed_at: hoursAgo(2) });
    assertEquals(await found(world), [full.id], "the person was removed");
    assertEquals((await found(world, {}, OTHER)).length, 2, "anyone else finds both");
    world.groups.splice(world.groups.indexOf(removedFrom), 1);

    const profile = world.users.find((row) => row.id === LEADER) as Row;
    ageAccount(world, LEADER, 6);
    assertEquals(await found(world), [], "a leader whose account is under 7 days old");
    ageAccount(world, LEADER, 7.01);
    assertEquals(await found(world), [full.id]);
    for (const column of ["groups_barred_at", "groups_upheld_at"]) {
      profile[column] = hoursAgo(1);
      assertEquals(await found(world), [], column);
      profile[column] = null;
    }

    // A hand-over: Find follows the group's current leader.
    const newcomer = "user_finder_newcomer";
    world.groupMembers.find((row) => row.user_id === "user_full_1")!.left_at = hoursAgo(1);
    seedMember(world, String(full.id), newcomer);
    ageAccount(world, newcomer, 2);
    full.leader_id = newcomer;
    assertEquals(await found(world), [], "handed to a leader whose account is two days old");
    ageAccount(world, newcomer, 8);
    assertEquals(await found(world), [full.id]);
  }),
);

Deno.test(
  "find: a search takes % and _ as they are and ignores case; the chips filter by the plan's order",
  flow(async (world) => {
    const percent = seedDiscoverable(world, LEADER, { name: "Psalms 100% of the time", plan_id: "traditional-order" });
    const plain = seedDiscoverable(world, LEADER, { name: "Psalms 1000 days", plan_id: "traditional-order-2-year" });
    const underscore = seedDiscoverable(world, LEADER, { name: "Daily_Bread", plan_id: "chronological-1-year" });
    const letter = seedDiscoverable(world, LEADER, { name: "DailyXBread", plan_id: "balanced-1-year" });
    assertEquals(await found(world, { query: "100%" }), [percent.id]);
    assertEquals(await found(world, { query: "Y_b" }), [underscore.id]);
    assertEquals(new Set(await found(world, { query: "  PSALMS  " })), new Set([percent.id, plain.id]));
    assertEquals(await found(world, { arrangement: "chronological" }), [underscore.id]);
    assertEquals(await found(world, { arrangement: "balanced", query: "daily" }), [letter.id]);
    assertEquals((await found(world, { query: "" })).length, 4, "an empty search is no search");
    const asked = world.rpcCalls.filter((call) => call.name === "find_reading_groups").map((call) => call.args.p_query);
    assertEquals(
      asked.slice(0, 3),
      ["100%", "Y_b", "PSALMS"],
      "the words reach the database as they were typed, trimmed",
    );
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0, "a search is never sent to a model");
  }),
);

Deno.test(
  "find: bad fields are bad requests: an order it does not know, a search of 1 or 41 characters, an offset past 1,000",
  flow(async (world) => {
    for (
      const body of [
        { arrangement: "random" },
        { query: "a" },
        { query: "x".repeat(41) },
        { query: 12 },
        { offset: -1 },
        { offset: 1.5 },
        { offset: 1_001 },
        { offset: "20" },
      ]
    ) {
      assertEquals(
        await failure(await send(world, { action: "find", ...body })),
        "INVALID_REQUEST",
        JSON.stringify(body),
      );
    }
    assertEquals(world.rpcCalls.length, 0);
    assertEquals((await json(await send(world, { action: "find", query: "x".repeat(40), offset: 1_000 }))).groups, []);
  }),
);

Deno.test(
  "find: 20 at a time with `more`, the most recent post first, then the newest group",
  flow(async (world) => {
    const groups = Array.from(
      { length: 22 },
      (_, n) => seedDiscoverable(world, LEADER, { name: `Group ${n}`, created_at: hoursAgo(n + 1) }),
    );
    seedPost(world, String(groups[10].id), LEADER, { created_at: hoursAgo(0.5) });
    seedPost(world, String(groups[5].id), LEADER, { created_at: hoursAgo(0.1) });
    const first = await json(await send(world, { action: "find" }));
    const order = [5, 10, 0, 1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((n) => groups[n].id);
    assertEquals((first.groups as Row[]).map((row) => row.groupId), order);
    assertEquals(first.more, true);
    const second = await json(await send(world, { action: "find", offset: 20 }));
    assertEquals((second.groups as Row[]).map((row) => row.groupId), [groups[20].id, groups[21].id]);
    assertEquals(second.more, false);
    assertEquals(world.rpcCalls.map((call) => call.args.p_offset), [0, 20]);
  }),
);

Deno.test(
  "find: a group the person is in is listed as theirs",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    seedMember(world, String(group.id), ME);
    const [row] = (await json(await send(world, { action: "find" }))).groups as Row[];
    assertEquals([row.groupId, row.member, row.members, row.joinRule], [group.id, true, 2, "anyone"]);
  }),
);

// ---- preview by the group's id ------------------------------------------------------------------------------------------

Deno.test(
  "preview by id: one refusal, NOT_TAKING_MEMBERS, for no such group, a private one, one the person reported, a delisted one, " +
    "a block, a leader who may not list and a removed person; nothing is screened",
  flow(async (world) => {
    const closed: [string, Row][] = [];
    closed.push(["no such group", { id: crypto.randomUUID() }]);
    const privateGroup = seedGroup(world, LEADER);
    ageAccount(world, LEADER, 30);
    closed.push(["private", privateGroup]);
    const reported = seedDiscoverable(world, LEADER);
    openReport(world, reported, { reporter_id: ME });
    closed.push(["the person reported the group", reported]);
    closed.push(["delisted", seedDelisted(world, LEADER)]);
    const blocking = seedDiscoverable(world, "user_finder_blocking");
    block(world, "user_finder_blocking", ME);
    closed.push(["the leader blocked the person", blocking]);
    const blocked = seedDiscoverable(world, "user_finder_blocked");
    block(world, ME, "user_finder_blocked");
    closed.push(["the person blocked the leader", blocked]);
    const young = seedDiscoverable(world, "user_finder_young");
    ageAccount(world, "user_finder_young", 3);
    closed.push(["a leader whose account is three days old", young]);
    const removed = seedDiscoverable(world, LEADER);
    seedMember(world, String(removed.id), ME, { left_at: hoursAgo(1), removed_at: hoursAgo(1) });
    closed.push(["removed", removed]);
    for (const [why, group] of closed) {
      const response = await send(world, { action: "preview", groupId: group.id });
      const body = (await response.json()) as ReadingGroupError;
      assertEquals(
        [response.status, body.error.code, body.error.message],
        [409, "NOT_TAKING_MEMBERS", NOT_TAKING],
        why,
      );
    }
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0);
  }),
);

Deno.test(
  "preview by id: an open group shows its leader's name, its description, how it is joined and the person's request; a " +
    "member gets the group's id, even of a private group",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, {
      name: "Evening readers",
      plan_id: "balanced-1-year",
      description: "Slow reading and kind words.",
    });
    leaderRow(world, group).display_name = "Grace L.";
    seedMember(world, String(group.id), OTHER);
    const preview = async () => await json(await send(world, { action: "preview", groupId: group.id }));
    assertEquals(await preview(), {
      name: "Evening readers",
      planId: "balanced-1-year",
      members: 2,
      groupId: null,
      leaderName: "Grace L.",
      description: "Slow reading and kind words.",
      joinRule: "request",
      request: null,
    });
    const request = seedRequest(world, String(group.id), ME);
    assertEquals((await preview()).request, "waiting");
    request.created_at = hoursAgo(31 * 24);
    assertEquals((await preview()).request, null, "a request over 30 days old no longer waits");
    Object.assign(request, { created_at: hoursAgo(20 * 24), decided_at: hoursAgo(10 * 24), decision: "declined" });
    assertEquals((await preview()).request, "declined");
    request.decided_at = hoursAgo(31 * 24);
    assertEquals((await preview()).request, null, "31 days after a decline");

    const own = seedGroup(world, OTHER, { name: "Our own" });
    seedMember(world, String(own.id), ME);
    assertEquals(await json(await send(world, { action: "preview", groupId: own.id })), {
      name: "Our own",
      planId: "traditional-order",
      members: 2,
      groupId: own.id,
      leaderName: `Reader ${OTHER.slice(-4)}`,
      description: null,
      joinRule: "invite",
      request: null,
    });
    assertEquals(world.screenCalls.length, 0);
  }),
);

Deno.test(
  "preview by code: 47's answer, with the leader's name, the description, how it is joined and the person's request",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, { description: "Slow reading and kind words." });
    seedRequest(world, String(group.id), ME);
    assertEquals(await json(await send(world, { action: "preview", code: group.invite_code })), {
      name: "Morning readers",
      planId: "traditional-order",
      members: 1,
      groupId: null,
      leaderName: `Reader ${LEADER.slice(-4)}`,
      description: "Slow reading and kind words.",
      joinRule: "request",
      request: "waiting",
    });
    // A group with no current leader row (it is being handed on) shows no leader's name.
    leaderRow(world, group).left_at = hoursAgo(0);
    assertEquals((await json(await send(world, { action: "preview", code: group.invite_code }))).leaderName, null);
    assertEquals(
      await failure(await send(world, { action: "preview", code: group.invite_code, groupId: group.id })),
      "INVALID_REQUEST",
      "a code or an id, never both",
    );
  }),
);

// ---- join by the group's id ---------------------------------------------------------------------------------------------

Deno.test(
  "join by id: an 'Anyone can join' group is 47's join: the name screened and checked, then the member and the journey",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, { join_rule: "anyone", plan_id: "chronological-1-year" });
    world.clerkImages.set(ME, { has_image: true, image_url: "https://img.clerk.com/dana" });
    const body = await json(
      await send(world, { action: "join", groupId: group.id, displayName: "  Dana R. ", today: TODAY }),
    );
    assertEquals(body.groupId, group.id);
    const journey = body.journey as GroupJourney;
    assertEquals([journey.planId, journey.groupId, journey.startsOn], ["chronological-1-year", group.id, TODAY]);
    assertEquals(world.callOrder, ["screening"], "no model judges a name");
    assert(JSON.stringify(world.screenCalls[0].json).includes("Dana R."));
    const member = world.groupMembers.find((row) => row.group_id === group.id && row.user_id === ME)!;
    assertEquals([member.display_name, member.picture_url, member.left_at], [
      "Dana R.",
      "https://img.clerk.com/dana",
      null,
    ]);
    assertEquals(world.rpcCalls.map((call) => call.name), [
      "reading_group_door",
      "reading_group_door",
      "join_reading_group",
    ]);
    assertEquals(world.rpcCalls[2].args.p_today, TODAY);
  }),
);

Deno.test(
  "join by id: a 'Request to join' group, a closed door or a decline are NOT_TAKING_MEMBERS before the screening; a " +
    "member opens the group at once",
  flow(async (world) => {
    const asking = seedDiscoverable(world, LEADER);
    const reported = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    openReport(world, reported, { reporter_id: ME });
    const delisted = seedDelisted(world, LEADER, { join_rule: "anyone" });
    const removed = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    seedMember(world, String(removed.id), ME, { left_at: hoursAgo(1), removed_at: hoursAgo(1) });
    const declined = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    seedRequest(world, String(declined.id), ME, { decided_at: hoursAgo(24), decision: "declined" });
    const privateGroup = seedGroup(world, LEADER);
    for (const group of [asking, reported, delisted, removed, declined, privateGroup]) {
      const response = await send(world, { action: "join", groupId: group.id, displayName: "Dana R.", today: TODAY });
      assertEquals(await failure(response), "NOT_TAKING_MEMBERS");
    }
    assertEquals(world.screenCalls.length, 0);

    const own = seedGroup(world, OTHER);
    seedMember(world, String(own.id), ME);
    const journey = seedJourney(world, ME, { group_id: own.id, year_one: Number(TODAY.slice(0, 4)) });
    const body = await json(
      await send(world, { action: "join", groupId: own.id, displayName: "Dana R.", today: TODAY }),
    );
    assertEquals([body.groupId, (body.journey as GroupJourney).id], [own.id, journey.id]);
    assertEquals(world.screenCalls.length, 0, "a member is never screened");
    assertEquals(
      await failure(
        await send(world, { action: "join", groupId: own.id, code: own.invite_code, displayName: "D", today: TODAY }),
      ),
      "INVALID_REQUEST",
    );
  }),
);

Deno.test(
  "join by id: the door is read again before the join, so a block that lands while the name is checked saves nothing",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    world.beforeScreen = () => void block(world, LEADER, ME);
    const response = await send(world, { action: "join", groupId: group.id, displayName: "Dana R.", today: TODAY });
    assertEquals(await failure(response), "NOT_TAKING_MEMBERS");
    assert(!world.groupMembers.some((row) => row.group_id === group.id && row.user_id === ME));
    assertEquals(world.journeys.length, 0);
    assert(!world.rpcCalls.some((call) => call.name === "join_reading_group"));
  }),
);

Deno.test(
  "join by id: it counts among the ten joins a day, after the screening",
  flow(async (world) => {
    for (let n = 0; n < 10; n += 1) {
      const other = seedGroup(world, `user_leader_${n}`);
      seedMember(world, String(other.id), ME, { joined_at: hoursAgo(1) });
    }
    const group = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    const response = await send(world, { action: "join", groupId: group.id, displayName: "Dana R.", today: TODAY });
    assertEquals(await failure(response), "RATE_LIMITED");
    assertEquals(world.callOrder, ["screening"]);
  }),
);

// ---- Decision 10: 50 and 200 --------------------------------------------------------------------------------------------

Deno.test(
  "members: a private group takes 50 and a discoverable one 200; the 51st and the 201st are refused, also when the group " +
    "fills while the name is checked",
  flow(async (world) => {
    const fill = (group: Row, total: number) => {
      const current = world.groupMembers.filter((row) => row.group_id === group.id && row.left_at === null).length;
      for (let n = current; n < total; n += 1) seedMember(world, String(group.id), `user_${group.name}_${n}`);
    };
    const join = (way: Row, sub = ME) =>
      send(world, { action: "join", displayName: "Dana R.", today: TODAY, ...way }, sub);

    const small = seedGroup(world, LEADER, { name: "small" });
    fill(small, 50);
    assertEquals(await failure(await join({ code: small.invite_code })), "GROUP_FULL", "the 51st of a private group");

    const large = seedDiscoverable(world, LEADER, { name: "large", join_rule: "anyone" });
    fill(large, 50);
    assertEquals((await join({ code: large.invite_code })).status, 200, "a discoverable group takes its 51st");
    fill(large, 200);
    assertEquals(await failure(await join({ groupId: large.id }, OTHER)), "GROUP_FULL", "the 201st");

    const racing = seedDiscoverable(world, LEADER, { name: "racing", join_rule: "anyone", plan_id: "balanced-1-year" });
    fill(racing, 199);
    world.beforePicture = () => fill(racing, 200);
    assertEquals(await failure(await join({ groupId: racing.id })), "GROUP_FULL", "the database's own 200");
    assert(!world.groupMembers.some((row) => row.group_id === racing.id && row.user_id === ME));
    assertEquals(world.rpcCalls.filter((call) => call.name === "join_reading_group").length, 2);
  }),
);

// ---- the log ---------------------------------------------------------------------------------------------------------

Deno.test(
  "log: no line holds a search's words, a name, a description or an id",
  flow(async (world) => {
    ageAccount(world, ME, 30);
    const group = seedDiscoverable(world, LEADER, { description: "A description kept from the log." });
    const anyone = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    await send(world, { action: "find", query: "Searched words" });
    await send(world, { action: "preview", groupId: group.id });
    await send(world, { action: "ask", groupId: group.id, displayName: "A name kept private" });
    await send(world, { action: "join", groupId: anyone.id, displayName: "Another private name", today: TODAY });
    const made = await json(
      await send(world, {
        action: "create",
        name: "A group name kept private",
        displayName: "My private name",
        planId: "balanced-1-year",
        startsOn: TODAY,
        visibility: "discoverable",
        description: "A second description kept from the log.",
      }),
    );
    await send(world, {
      action: "set-listing",
      groupId: made.groupId,
      visibility: "discoverable",
      description: "New one",
    });
    await send(world, { action: "requests", groupId: made.groupId });
    const lines = logLines(world).filter((line) => line.reason !== "push");
    assertEquals(lines.map((line) => line.groupAction), [
      "find",
      "preview",
      "ask",
      "join",
      "create",
      "set-listing",
      "requests",
    ]);
    const keys = Object.keys(
      blankLogLine({ requestId: "x", status: 200, groupAction: null, kindness: null, reportOutcome: null }),
    ).sort();
    const pushKeys = [...keys, "pushSent", "pushFailed", "pushRemoved", "pushMs"].sort();
    for (const line of logLines(world)) {
      assertEquals(Object.keys(line).sort(), line.reason === "push" ? pushKeys : keys);
    }
    assertEquals(logLines(world).filter((line) => line.reason === "push").map((line) => line.groupAction), ["ask"]);
    const text = world.logs.join("\n");
    for (
      const secret of [
        "Searched words",
        "A description kept from the log.",
        "A second description kept from the log.",
        "New one",
        "A name kept private",
        "Another private name",
        "A group name kept private",
        "My private name",
        String(group.id),
        String(anyone.id),
        String(made.groupId),
        String(world.groupRequests[0].id),
        ME,
        LEADER,
      ]
    ) {
      assert(!text.includes(secret), `the log holds ${secret}`);
    }
  }),
);
