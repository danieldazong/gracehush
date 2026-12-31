import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type {
  GroupJourney,
  ReadingGroupError,
  ReadingGroupPreviewResponse,
  ReadingGroupRequest,
} from "../process-entry/contracts.ts";
import { blankLogLine } from "../_shared/log.ts";
import {
  daysFrom,
  hoursAgo,
  logLines,
  screenBlocked,
  screenDown,
  screenHeavy,
  screenUncertain,
  seedGroup,
  seedJourney,
  seedMember,
  THIS_YEAR,
  TODAY,
  unkind,
  withGroupsOn,
} from "../_shared/groups/testing.ts";
import { handle, makeHandler } from "./handler.ts";

// reading-group (prompt 47): private reading groups. Every name is screened like an entry before anything else is decided
// about it (Decision 8), then checked for kindness (Decision 9); a heavy name answers { heavy, helpKind } and saves nothing.
// The server's switch closes everything but `status` (Decision 16), a barred person can do nothing (Decision 13), and the
// day's limits come after the screening (Decision 17).

const ME = "user_reader_me";
const OTHER = "user_reader_other";
const THIRD = "user_reader_third";

type Row = Record<string, unknown>;

function flow(work: (world: World) => Promise<void>, options: { on?: boolean } = {}) {
  return async () => {
    const world = installWorld();
    world.seedUser(ME);
    world.clerkUsers.add(ME);
    const saved = { ...timing };
    timing.retryBackoffMs = 1;
    try {
      if (options.on === false) await work(world);
      else await withGroupsOn(() => work(world));
    } finally {
      Object.assign(timing, saved);
      world.restore();
    }
  };
}

const send = (world: World, body: ReadingGroupRequest | Record<string, unknown>, sub = ME) =>
  post(world, handle, body, { sub });
const json = async (response: Response) => (await response.json()) as Row;
const failure = async (response: Response) => ((await response.json()) as ReadingGroupError).error.code;
const lastLog = (world: World) => logLines(world).at(-1)!;
const savedNothing = (world: World, groups: number, members: number, journeys: number) => {
  assertEquals(world.groups.length, groups, "groups");
  assertEquals(world.groupMembers.length, members, "members");
  assertEquals(world.journeys.length, journeys, "journeys");
};

const createNew = (fields: Row = {}) => ({
  action: "create",
  name: "Wizard test group",
  displayName: "Dana R.",
  planId: "chronological-1-year",
  startsOn: TODAY,
  ...fields,
});

// ---- the door ---------------------------------------------------------------------------------------------------------

Deno.test(
  "door: a preflight is 204, a GET 405, no token or a made-up one 401, and an unknown action is a bad request",
  flow(async (world) => {
    const preflight = await handle(new Request("https://x.test/functions/v1/reading-group", { method: "OPTIONS" }));
    assertEquals(preflight.status, 204);
    assertEquals((await post(world, handle, null, { method: "GET", sub: ME })).status, 405);
    assertEquals((await post(world, handle, { action: "status" }, { token: null })).status, 401);
    assertEquals((await post(world, handle, { action: "status" }, { token: "not.a.token" })).status, 401);
    assertEquals(await failure(await send(world, { action: "dance" })), "INVALID_REQUEST");
    assertEquals(await failure(await send(world, { action: "create", name: "", displayName: "A" })), "INVALID_REQUEST");
  }),
);

Deno.test(
  "switch: status answers whether groups are open, and every other action is GROUPS_OFF while they are not",
  flow(async (world) => {
    assertEquals(await json(await send(world, { action: "status" })), { enabled: false, discoverable: false });
    for (
      const body of [createNew(), { action: "preview", code: "ABCD2345" }, { action: "set-name", displayName: "A" }]
    ) {
      const response = await send(world, body);
      assertEquals(response.status, 503);
      assertEquals(await failure(response), "GROUPS_OFF");
    }
    assertEquals(world.screenCalls.length, 0, "nothing is screened while groups are closed");
    assertEquals(lastLog(world).groupAction, "set-name");
    await withGroupsOn(async () => {
      assertEquals(await json(await send(world, { action: "status" })), { enabled: true, discoverable: false });
    });
  }, { on: false }),
);

Deno.test(
  "barred: a person GraceHush barred can create, preview, join and rename nothing; status still answers",
  flow(async (world) => {
    (world.users.find((row) => row.id === ME) as Row).groups_barred_at = hoursAgo(1);
    const group = seedGroup(world, OTHER);
    for (
      const body of [
        createNew(),
        { action: "preview", code: group.invite_code },
        { action: "join", code: group.invite_code, displayName: "Dana R.", today: TODAY },
        { action: "set-name", displayName: "Dana" },
      ]
    ) {
      const response = await send(world, body);
      assertEquals(response.status, 403);
      assertEquals(await failure(response), "BARRED");
    }
    assertEquals(world.screenCalls.length, 0);
    assertEquals(await json(await send(world, { action: "status" })), { enabled: true, discoverable: false });
  }),
);

// ---- create -------------------------------------------------------------------------------------------------------------

Deno.test(
  "create, a new plan: the names are screened once and no model judges them, then the group, the leader and the journey are made",
  flow(async (world) => {
    world.clerkImages.set(ME, { has_image: true, image_url: "https://img.clerk.com/abc123" });
    const response = await send(world, createNew());
    assertEquals(response.status, 200);
    const body = await json(response);
    const journey = body.journey as GroupJourney;
    assertEquals(world.callOrder, ["screening"], "no model judges a name");
    assert(JSON.stringify(world.screenCalls[0].json).includes("Group name: Wizard test group"));
    assert(JSON.stringify(world.screenCalls[0].json).includes("Person’s name: Dana R."));
    assertEquals(world.groups.length, 1);
    const group = world.groups[0];
    assertEquals(body.groupId, group.id);
    assertEquals([group.name, group.plan_id, group.starts_on, group.leader_id], [
      "Wizard test group",
      "chronological-1-year",
      TODAY,
      ME,
    ]);
    assert(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/.test(String(group.invite_code)));
    assertEquals(world.groupMembers.map((row) => [row.user_id, row.display_name, row.picture_url]), [
      [ME, "Dana R.", "https://img.clerk.com/abc123"],
    ]);
    assertEquals(journey.planId, "chronological-1-year");
    assertEquals([journey.startsOn, journey.groupId, journey.yearOne, journey.dayOne, journey.finishedAt], [
      TODAY,
      group.id,
      THIS_YEAR,
      TODAY,
      null,
    ]);
    assertEquals(world.journeys.map((row) => row.id), [journey.id]);
    const call = world.rpcCalls.find((entry) => entry.name === "create_reading_group")!;
    assertEquals([call.args.p_user, call.args.p_plan, call.args.p_starts_on], [ME, "chronological-1-year", TODAY]);
    const line = lastLog(world);
    assertEquals([line.groupAction, line.screen, line.kindness, line.status], ["create", "clear", null, 200]);
  }),
);

Deno.test(
  "create, a plan the person follows: their own journey becomes the leader's, and the group starts on its start",
  flow(async (world) => {
    const own = seedJourney(world, ME, { plan_id: "traditional-order", starts_on: `${THIS_YEAR}-02-10` });
    const body = await json(
      await send(world, { action: "create", name: "Walkthrough group", displayName: "Dana R.", journeyId: own.id }),
    );
    const group = world.groups[0];
    assertEquals([group.plan_id, group.starts_on], ["traditional-order", `${THIS_YEAR}-02-10`]);
    assertEquals((body.journey as GroupJourney).id, own.id);
    assertEquals(
      (body.journey as GroupJourney).dayOne,
      `${THIS_YEAR}-02-10`,
      "the journey's own start is the group's day 1",
    );
    assertEquals([own.group_id, own.year_one, own.day_one, own.starts_on], [
      group.id,
      THIS_YEAR,
      `${THIS_YEAR}-02-10`,
      `${THIS_YEAR}-02-10`,
    ]);
    assertEquals(world.journeys.length, 1, "no new journey");
  }),
);

Deno.test(
  "create, a plan that kept the day one of a group it left: the new group begins on that day, so the person's day does not move",
  flow(async (world) => {
    const own = seedJourney(world, ME, {
      starts_on: `${THIS_YEAR}-02-10`,
      year_one: THIS_YEAR,
      day_one: `${THIS_YEAR}-01-20`,
    });
    const body = await json(
      await send(world, { action: "create", name: "Walkthrough group", displayName: "Dana R.", journeyId: own.id }),
    );
    assertEquals(world.groups[0].starts_on, `${THIS_YEAR}-01-20`);
    const journey = body.journey as GroupJourney;
    assertEquals([journey.dayOne, journey.startsOn], [`${THIS_YEAR}-01-20`, `${THIS_YEAR}-02-10`]);
  }),
);

Deno.test(
  "create: a group reads one of the fifteen (prompt 54): a short plan is a bad request, from the plan or from the person's own journey",
  flow(async (world) => {
    const refusals = async (body: Row) => {
      const response = await send(world, body);
      assertEquals([response.status, await failure(response)], [400, "INVALID_REQUEST"]);
    };
    for (const planId of ["short-01", "short-22", "no-such-plan"]) await refusals(createNew({ planId }));
    const own = seedJourney(world, ME, { plan_id: "short-02", starts_on: TODAY });
    await refusals({ action: "create", name: "G", displayName: "D", journeyId: own.id });
    savedNothing(world, 0, 0, 1);
    assertEquals([own.group_id ?? null, own.year_one ?? null], [null, null]);
    assertEquals(world.rpcCalls.filter((call) => call.name === "create_reading_group").length, 0);
    for (const line of world.logs) assert(!/short-0|short-2/.test(line), "the log names no plan");
    // The same person can still make one on a plan of the fifteen.
    assertEquals((await send(world, createNew())).status, 200);
  }),
);

Deno.test(
  "create and join: the three plans at a time are those through the whole Bible; short plans running take nobody's place, and three whole-Bible ones refuse as before",
  flow(async (world) => {
    for (const plan_id of ["short-01", "short-02", "short-07", "short-30"]) {
      seedJourney(world, ME, { plan_id, starts_on: TODAY });
    }
    const made = await send(world, createNew({ planId: "traditional-order" }));
    assertEquals(made.status, 200);
    const open = seedGroup(world, OTHER, { plan_id: "balanced-1-year" });
    const joined = await send(world, { action: "join", code: open.invite_code, displayName: "Dana R.", today: TODAY });
    assertEquals(joined.status, 200);
    assertEquals(world.journeys.filter((row) => row.user_id === ME && (row.group_id ?? null) !== null).length, 2);
    // A third one through the whole Bible: no more of those, made or joined, whatever short ones run; and it is said before the
    // kindness check, which asks a model.
    seedJourney(world, ME, { plan_id: "chronological-6-month" });
    const asked = world.kindnessCalls.length;
    const refusedMake = await send(world, createNew({ planId: "balanced-4-year" }));
    assertEquals([refusedMake.status, await failure(refusedMake)], [409, "PLAN_LIMIT"]);
    const fourth = seedGroup(world, OTHER, { plan_id: "balanced-4-year" });
    const refusedJoin = await send(world, {
      action: "join",
      code: fourth.invite_code,
      displayName: "Dana R.",
      today: TODAY,
    });
    assertEquals([refusedJoin.status, await failure(refusedJoin)], [409, "PLAN_LIMIT"]);
    assertEquals(world.kindnessCalls.length, asked);
    for (const line of world.logs) assert(!/short-0|short-3/.test(line), "the log names no plan");
  }),
);

Deno.test(
  "create, a plan the person follows: one already read with a group, or one that is not theirs, makes nothing",
  flow(async (world) => {
    const elsewhere = seedGroup(world, OTHER);
    const grouped = seedJourney(world, ME, { group_id: elsewhere.id, year_one: THIS_YEAR });
    const strange = seedJourney(world, OTHER, { plan_id: "balanced-1-year" });
    const send1 = await send(world, { action: "create", name: "G", displayName: "D", journeyId: grouped.id });
    assertEquals(await failure(send1), "JOURNEY_IN_GROUP");
    const send2 = await send(world, { action: "create", name: "G", displayName: "D", journeyId: strange.id });
    assertEquals(await failure(send2), "NOT_FOUND");
    assertEquals(world.groups.length, 1);
    assertEquals(world.kindnessCalls.length, 0, "the action's own rules come before the kindness check");
  }),
);

Deno.test(
  "create: heavy names save nothing and answer only heavy and the help line's kind, whatever else is wrong",
  flow(async (world) => {
    // Three groups already made today: the day's limit is reached, and a heavy name is still answered first.
    for (let n = 0; n < 3; n += 1) seedGroup(world, ME, { created_at: hoursAgo(1) });
    const before = [world.groups.length, world.groupMembers.length, world.journeys.length] as const;
    for (
      const [reply, source, help] of [
        [screenHeavy("abuse"), "model", "abuse"],
        [screenUncertain(), "uncertain", "crisis"],
        [screenBlocked(), "blocked", "crisis"],
      ] as const
    ) {
      world.screenQueue.push(reply);
      const response = await send(world, createNew());
      assertEquals(response.status, 200);
      assertEquals(await json(response), { heavy: true, helpKind: help });
      const line = lastLog(world);
      assertEquals([line.screen, line.crisisSource, line.kindness], ["crisis", source, null]);
    }
    savedNothing(world, ...before);
    assertEquals(world.kindnessCalls.length, 0);
    assertEquals(world.rpcCalls.length, 0);
  }),
);

Deno.test(
  "create: a screening that gives no answer and a name on the list save nothing, whichever of the two names it is",
  flow(async (world) => {
    world.screenQueue.push(...screenDown());
    assertEquals(await failure(await send(world, createNew())), "AI_UNAVAILABLE");
    assertEquals(await json(await send(world, createNew({ name: "A Shitty group" }))), { refused: true });
    assertEquals(await json(await send(world, createNew({ displayName: "Bullshit" }))), { refused: true });
    savedNothing(world, 0, 0, 0);
    assertEquals([logLines(world).map((line) => line.kindness), world.kindnessCalls.length], [[
      null,
      "refused",
      "refused",
    ], 0]);
  }),
);

Deno.test(
  "create: a name no model has met is taken as it is typed, though the kindness check would refuse whatever it was asked",
  flow(async (world) => {
    world.kindnessQueue.push(unkind("spam"), unkind("spam"), unkind("spam"));
    for (const name of ["Lords People", "Ìjọ Olúwa", "Ụmụ Chineke"]) {
      const response = await send(world, createNew({ name }));
      assertEquals([response.status, world.groups[0]?.name], [200, name]);
      world.groups.length = 0;
      world.groupMembers.length = 0;
      world.journeys.length = 0;
    }
    assertEquals(world.kindnessCalls.length, 0);
  }),
);

Deno.test(
  "create: three groups in a day, then RATE_LIMITED after the screening and before the kindness check",
  flow(async (world) => {
    for (let n = 0; n < 3; n += 1) seedGroup(world, ME, { created_at: hoursAgo(2 + n) });
    seedGroup(world, ME, { created_at: hoursAgo(30) });
    const response = await send(world, createNew());
    assertEquals(response.status, 429);
    assertEquals(await failure(response), "RATE_LIMITED");
    assertEquals(world.callOrder, ["screening"]);
    assertEquals(world.groups.length, 4);
  }),
);

Deno.test(
  "create: a code another group holds is drawn again",
  flow(async (world) => {
    const taken = seedGroup(world, OTHER, { invite_code: "TAKEN234" });
    const codes = ["TAKEN234", "FRESH567"];
    const response = await post(world, makeHandler({ makeCode: () => codes.shift()! }), createNew(), { sub: ME });
    assertEquals(response.status, 200);
    const made = world.groups.find((row) => row.id !== taken.id)!;
    assertEquals(made.invite_code, "FRESH567");
    const calls = world.rpcCalls.filter((call) => call.name === "create_reading_group");
    assertEquals(calls.map((call) => call.args.p_code), ["TAKEN234", "FRESH567"]);
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 1, "the names are screened once");
  }),
);

Deno.test(
  "create: a start too far from today is a bad request, and the picture is left out when Clerk cannot be read",
  flow(async (world) => {
    for (const startsOn of [daysFrom(TODAY, -3), daysFrom(TODAY, 401), "soon"]) {
      assertEquals(await failure(await send(world, createNew({ startsOn }))), "INVALID_REQUEST", startsOn);
    }
    world.clerkQueue.push({ kind: "network" });
    assertEquals((await send(world, createNew())).status, 200);
    assertEquals(world.groupMembers[0].picture_url, null);
  }),
);

// ---- preview and join -------------------------------------------------------------------------------------------------

Deno.test(
  "preview: the name, the plan and the count of current members, and the group's id only to a member; nothing screened",
  flow(async (world) => {
    const group = seedGroup(world, OTHER, { name: "Evening readers" });
    seedMember(world, String(group.id), THIRD, { left_at: hoursAgo(1) });
    const seen = (await json(
      await send(world, { action: "preview", code: String(group.invite_code).toLowerCase() }),
    )) as unknown as ReadingGroupPreviewResponse;
    assertEquals(seen, {
      name: "Evening readers",
      planId: "traditional-order",
      members: 1,
      groupId: null,
      leaderName: "Reader ther",
      description: null,
      joinRule: "invite",
      request: null,
    });
    seedMember(world, String(group.id), ME);
    const member = (await json(await send(world, { action: "preview", code: group.invite_code }))) as Row;
    assertEquals([member.members, member.groupId], [2, group.id]);
    assertEquals(await failure(await send(world, { action: "preview", code: "ZZZZ2222" })), "INVITE_INVALID");
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0);
  }),
);

Deno.test(
  "join: the person's own journey on the plan is linked whatever its day: it takes the group's day one, and its own start is the day of joining",
  flow(async (world) => {
    const group = seedGroup(world, OTHER, { starts_on: `${THIS_YEAR - 1}-12-20` });
    const own = seedJourney(world, ME, { starts_on: `${THIS_YEAR - 1}-12-25` });
    const body = await json(
      await send(world, { action: "join", code: group.invite_code, displayName: "Dana R.", today: TODAY }),
    );
    assertEquals(body.groupId, group.id);
    const journey = body.journey as GroupJourney;
    assertEquals([journey.id, journey.dayOne, journey.startsOn], [own.id, `${THIS_YEAR - 1}-12-20`, TODAY]);
    assertEquals([own.group_id, own.year_one, own.day_one, own.starts_on], [
      group.id,
      THIS_YEAR - 1,
      `${THIS_YEAR - 1}-12-20`,
      TODAY,
    ]);
    assertEquals(world.journeys.length, 1, "no second journey");
    assertEquals(world.groupMembers.filter((row) => row.group_id === group.id).length, 2);
    assertEquals(world.callOrder, ["screening"], "no model judges a name");
  }),
);

Deno.test(
  "join: a plan of several years read alone from another year is linked too (no year is asked any more), and one that waits for a group's later start begins with it",
  flow(async (world) => {
    const twoYear = seedGroup(world, OTHER, { plan_id: "traditional-order-2-year", starts_on: `${THIS_YEAR}-01-01` });
    const own = seedJourney(world, ME, { plan_id: "traditional-order-2-year", starts_on: `${THIS_YEAR - 1}-01-01` });
    const response = await send(world, {
      action: "join",
      code: twoYear.invite_code,
      displayName: "Dana R.",
      today: TODAY,
    });
    assertEquals(response.status, 200);
    assertEquals([own.group_id, own.day_one, own.starts_on], [twoYear.id, `${THIS_YEAR}-01-01`, TODAY]);

    const soon = seedGroup(world, OTHER, { plan_id: "balanced-1-year", starts_on: `${THIS_YEAR + 1}-01-01` });
    const running = seedJourney(world, ME, { plan_id: "balanced-1-year", starts_on: `${THIS_YEAR}-01-01` });
    await send(world, { action: "join", code: soon.invite_code, displayName: "Dana R.", today: TODAY });
    assertEquals([running.group_id, running.day_one, running.starts_on], [
      soon.id,
      `${THIS_YEAR + 1}-01-01`,
      `${THIS_YEAR + 1}-01-01`,
    ]);
  }),
);

Deno.test(
  "join: a new journey takes the group's day one, in a later calendar year too; before the group begins it starts on its start",
  flow(async (world) => {
    const old = seedGroup(world, OTHER, { plan_id: "chronological-2-year", starts_on: `${THIS_YEAR - 1}-01-01` });
    const later =
      (await json(await send(world, { action: "join", code: old.invite_code, displayName: "Dana R.", today: TODAY })))
        .journey as GroupJourney;
    assertEquals([later.startsOn, later.yearOne, later.dayOne, later.groupId], [
      TODAY,
      THIS_YEAR - 1,
      `${THIS_YEAR - 1}-01-01`,
      old.id,
    ]);

    const soon = seedGroup(world, OTHER, { plan_id: "balanced-1-year", starts_on: `${THIS_YEAR + 1}-01-01` });
    const early =
      (await json(await send(world, { action: "join", code: soon.invite_code, displayName: "Dana R.", today: TODAY })))
        .journey as GroupJourney;
    assertEquals([early.startsOn, early.yearOne, early.dayOne], [
      `${THIS_YEAR + 1}-01-01`,
      THIS_YEAR + 1,
      `${THIS_YEAR + 1}-01-01`,
    ]);
  }),
);

Deno.test(
  "join: a member opens the group at once, and a removed member is turned away as an invalid invitation, neither screened",
  flow(async (world) => {
    const group = seedGroup(world, OTHER);
    seedMember(world, String(group.id), ME);
    seedJourney(world, ME, { group_id: group.id, year_one: THIS_YEAR });
    const again = await json(
      await send(world, { action: "join", code: group.invite_code, displayName: "Dana R.", today: TODAY }),
    );
    assertEquals(again.groupId, group.id);

    const gone = seedGroup(world, OTHER);
    seedMember(world, String(gone.id), ME, { left_at: hoursAgo(2), removed_at: hoursAgo(2) });
    const refused = await send(world, { action: "join", code: gone.invite_code, displayName: "Dana R.", today: TODAY });
    assertEquals(await failure(refused), "INVITE_INVALID");
    assertEquals(await failure(await send(world, { action: "preview", code: gone.invite_code })), "INVITE_INVALID");
    assertEquals(world.screenCalls.length, 0);
    assertEquals(world.rpcCalls.length, 0);
  }),
);

Deno.test(
  "join: the 51st member, another group's journey and a fourth plan are each refused after the screening",
  flow(async (world) => {
    const full = seedGroup(world, OTHER);
    for (let n = 0; n < 49; n += 1) seedMember(world, String(full.id), `user_member_${n}`);
    assertEquals(
      await failure(
        await send(world, { action: "join", code: full.invite_code, displayName: "Dana R.", today: TODAY }),
      ),
      "GROUP_FULL",
    );

    const first = seedGroup(world, THIRD, { plan_id: "balanced-1-year" });
    const second = seedGroup(world, OTHER, { plan_id: "balanced-1-year" });
    seedMember(world, String(first.id), ME);
    seedJourney(world, ME, { plan_id: "balanced-1-year", group_id: first.id, year_one: THIS_YEAR });
    assertEquals(
      await failure(
        await send(world, { action: "join", code: second.invite_code, displayName: "Dana R.", today: TODAY }),
      ),
      "JOURNEY_IN_GROUP",
    );

    seedJourney(world, ME, { plan_id: "traditional-order-2-year" });
    seedJourney(world, ME, { plan_id: "chronological-6-month" });
    const fourth = seedGroup(world, OTHER, { plan_id: "balanced-4-year" });
    assertEquals(
      await failure(
        await send(world, { action: "join", code: fourth.invite_code, displayName: "Dana R.", today: TODAY }),
      ),
      "PLAN_LIMIT",
    );
    assertEquals(world.screenCalls.length, 3, "each was screened first");
    assertEquals(world.kindnessCalls.length, 0, "and refused before the kindness check");
  }),
);

Deno.test(
  "join: ten joins in a day, then RATE_LIMITED; a heavy name is answered first even then, and saves nothing",
  flow(async (world) => {
    for (let n = 0; n < 10; n += 1) {
      const group = seedGroup(world, `user_leader_${n}`);
      seedMember(world, String(group.id), ME, { joined_at: hoursAgo(1) });
    }
    const target = seedGroup(world, OTHER);
    const request = { action: "join", code: target.invite_code, displayName: "Dana R.", today: TODAY };
    assertEquals(await failure(await send(world, request)), "RATE_LIMITED");
    world.screenQueue.push(screenHeavy("harm_others"));
    assertEquals(await json(await send(world, request)), { heavy: true, helpKind: "harm_others" });
    assert(!world.groupMembers.some((row) => row.group_id === target.id && row.user_id === ME));
    assertEquals(world.kindnessCalls.length, 0);
  }),
);

Deno.test(
  "join: a day other than the server's, give or take one, is a bad request; a refused name saves nothing",
  flow(async (world) => {
    const group = seedGroup(world, OTHER);
    for (const today of [daysFrom(TODAY, -2), daysFrom(TODAY, 2), "today"]) {
      const response = await send(world, { action: "join", code: group.invite_code, displayName: "Dana R.", today });
      assertEquals(await failure(response), "INVALID_REQUEST", today);
    }
    const refused = await send(world, {
      action: "join",
      code: group.invite_code,
      displayName: "Wanker",
      today: TODAY,
    });
    assertEquals(await json(refused), { refused: true });
    assertEquals(world.groupMembers.filter((row) => row.group_id === group.id).length, 1);
    assertEquals(world.journeys.length, 0);
  }),
);

Deno.test(
  "join and create: what changes while the names are checked is caught by the database's own rules, and saves nothing",
  flow(async (world) => {
    // A group that fills while the name is checked.
    const filling = seedGroup(world, OTHER);
    world.beforePicture = () => {
      for (let n = 0; n < 49; n += 1) seedMember(world, String(filling.id), `user_late_${n}`);
    };
    const full = await send(world, { action: "join", code: filling.invite_code, displayName: "Dana R.", today: TODAY });
    assertEquals(await failure(full), "GROUP_FULL");
    assert(!world.groupMembers.some((row) => row.group_id === filling.id && row.user_id === ME));

    // A removal that lands while the name is checked.
    const strict = seedGroup(world, OTHER);
    world.beforePicture = () => {
      seedMember(world, String(strict.id), ME, { left_at: hoursAgo(0), removed_at: hoursAgo(0) });
    };
    const removed = await send(world, {
      action: "join",
      code: strict.invite_code,
      displayName: "Dana R.",
      today: TODAY,
    });
    assertEquals(await failure(removed), "INVITE_INVALID");

    // The same plan started on another phone while the group's name is checked.
    world.beforePicture = () => void seedJourney(world, ME, { plan_id: "chronological-1-year" });
    assertEquals(await failure(await send(world, createNew())), "INVALID_REQUEST");
    assertEquals(world.groups.filter((row) => row.leader_id === ME).length, 0);
    assertEquals(world.journeys.filter((row) => row.user_id === ME).length, 1, "only the journey started elsewhere");
  }),
);

// ---- leaving, removing and the leader ---------------------------------------------------------------------------------

Deno.test(
  "leave: the membership ends, the journey reads on alone with its year one, and the posts stay",
  flow(async (world) => {
    const group = seedGroup(world, OTHER);
    seedMember(world, String(group.id), ME);
    const own = seedJourney(world, ME, { group_id: group.id, year_one: THIS_YEAR - 1 });
    assertEquals(await json(await send(world, { action: "leave", groupId: group.id })), { ok: true });
    const member = world.groupMembers.find((row) => row.user_id === ME)!;
    assert(member.left_at !== null);
    assertEquals(member.removed_at, null);
    assertEquals([own.group_id, own.year_one], [null, THIS_YEAR - 1]);
    assertEquals(await failure(await send(world, { action: "leave", groupId: group.id })), "NOT_MEMBER");
  }),
);

Deno.test(
  "leave with stop: the unfinished journey is deleted too",
  flow(async (world) => {
    const group = seedGroup(world, OTHER);
    seedMember(world, String(group.id), ME);
    seedJourney(world, ME, { group_id: group.id, year_one: THIS_YEAR });
    await send(world, { action: "leave", groupId: group.id, stop: true });
    assertEquals(world.journeys.filter((row) => row.user_id === ME).length, 0);
  }),
);

Deno.test(
  "leave: a leader hands the group to the member who joined first after them, and the last member's going deletes it",
  flow(async (world) => {
    const group = seedGroup(world, ME);
    seedMember(world, String(group.id), THIRD, { joined_at: hoursAgo(5) });
    seedMember(world, String(group.id), OTHER, { joined_at: hoursAgo(10) });
    await send(world, { action: "leave", groupId: group.id });
    assertEquals(group.leader_id, OTHER);
    await send(world, { action: "leave", groupId: group.id }, OTHER);
    assertEquals(group.leader_id, THIRD);
    await send(world, { action: "leave", groupId: group.id }, THIRD);
    assertEquals(world.groups.length, 0);
  }),
);

Deno.test(
  "leave: open while the switch is off, so a plan read with a group can always be stopped",
  flow(async (world) => {
    const group = seedGroup(world, OTHER);
    seedMember(world, String(group.id), ME);
    seedJourney(world, ME, { group_id: group.id, year_one: THIS_YEAR });
    assertEquals(await json(await send(world, { action: "leave", groupId: group.id, stop: true })), { ok: true });
    assertEquals(world.journeys.filter((row) => row.user_id === ME).length, 0);
  }, { on: false }),
);

Deno.test(
  "remove: the leader removes a member, who cannot join again; no one else can remove, and no one removes themselves",
  flow(async (world) => {
    const group = seedGroup(world, ME);
    seedMember(world, String(group.id), OTHER);
    seedMember(world, String(group.id), THIRD);
    assertEquals(
      await failure(await send(world, { action: "remove", groupId: group.id, userId: OTHER }, THIRD)),
      "NOT_FOUND",
    );
    assertEquals(
      await failure(await send(world, { action: "remove", groupId: group.id, userId: ME })),
      "INVALID_REQUEST",
    );
    assertEquals(await json(await send(world, { action: "remove", groupId: group.id, userId: OTHER })), { ok: true });
    const removed = world.groupMembers.find((row) => row.user_id === OTHER)!;
    assert(removed.removed_at !== null && removed.left_at !== null);
    const again = await send(world, {
      action: "join",
      code: group.invite_code,
      displayName: "Back again",
      today: TODAY,
    }, OTHER);
    assertEquals(await failure(again), "INVITE_INVALID");
  }),
);

Deno.test(
  "hand-over, new code, rename and delete belong to the leader alone",
  flow(async (world) => {
    const group = seedGroup(world, ME, { name: "First name" });
    seedMember(world, String(group.id), OTHER);
    const oldCode = String(group.invite_code);
    for (
      const body of [
        { action: "hand-over", groupId: group.id, userId: OTHER },
        { action: "new-code", groupId: group.id },
        { action: "rename", groupId: group.id, name: "Mine now" },
        { action: "delete", groupId: group.id },
      ]
    ) {
      assertEquals(await failure(await send(world, body, OTHER)), "NOT_FOUND", String(body.action));
    }
    assertEquals(world.screenCalls.length, 0, "a rename by someone who does not lead is never screened");

    const code = await json(await send(world, { action: "new-code", groupId: group.id }));
    assert(code.inviteCode !== oldCode && group.invite_code === code.inviteCode);
    assertEquals(await failure(await send(world, { action: "preview", code: oldCode }, OTHER)), "INVITE_INVALID");

    assertEquals(await json(await send(world, { action: "rename", groupId: group.id, name: "  Second name  " })), {
      ok: true,
    });
    assertEquals(group.name, "Second name");
    world.screenQueue.push(screenHeavy());
    assertEquals(await json(await send(world, { action: "rename", groupId: group.id, name: "Third" })), {
      heavy: true,
      helpKind: "crisis",
    });
    assertEquals(group.name, "Second name");

    assertEquals(
      await failure(await send(world, { action: "hand-over", groupId: group.id, userId: THIRD })),
      "NOT_FOUND",
    );
    assertEquals(await json(await send(world, { action: "hand-over", groupId: group.id, userId: OTHER })), {
      ok: true,
    });
    assertEquals(group.leader_id, OTHER);
  }),
);

Deno.test(
  "delete: the group, its members and posts go; every journey reads on alone with its year one",
  flow(async (world) => {
    const group = seedGroup(world, ME);
    seedMember(world, String(group.id), OTHER);
    const mine = seedJourney(world, ME, { group_id: group.id, year_one: THIS_YEAR });
    const theirs = seedJourney(world, OTHER, { group_id: group.id, year_one: THIS_YEAR });
    world.groupPosts.push({
      id: crypto.randomUUID(),
      group_id: group.id,
      user_id: OTHER,
      day: 3,
      parent_id: null,
      body: "Kind words.",
      created_at: world.now(),
      hidden_at: null,
    });
    assertEquals(await json(await send(world, { action: "delete", groupId: group.id })), { ok: true });
    assertEquals([world.groups.length, world.groupMembers.length, world.groupPosts.length], [0, 0, 0]);
    for (const journey of [mine, theirs]) assertEquals([journey.group_id, journey.year_one], [null, THIS_YEAR]);
  }),
);

// ---- names and pictures -----------------------------------------------------------------------------------------------

Deno.test(
  "set-name: screened, then the name in groups and every current membership change; a past one keeps its name",
  flow(async (world) => {
    const now = seedGroup(world, OTHER);
    const past = seedGroup(world, OTHER);
    seedMember(world, String(now.id), ME, { display_name: "Old name" });
    seedMember(world, String(past.id), ME, { display_name: "Old name", left_at: hoursAgo(3) });
    assertEquals(await json(await send(world, { action: "set-name", displayName: " Dana " })), { ok: true });
    assertEquals((world.users.find((row) => row.id === ME) as Row).group_name, "Dana");
    const rows = world.groupMembers.filter((row) => row.user_id === ME);
    assertEquals(rows.map((row) => row.display_name), ["Dana", "Old name"]);
    assertEquals(await json(await send(world, { action: "set-name", displayName: "Wanker" })), { refused: true });
    assertEquals(world.kindnessCalls.length, 0);
    assertEquals((world.users.find((row) => row.id === ME) as Row).group_name, "Dana");
  }),
);

Deno.test(
  "refresh-picture: Clerk's picture on every current membership, none when there is none, and nothing when Clerk fails",
  flow(async (world) => {
    const group = seedGroup(world, OTHER);
    seedMember(world, String(group.id), ME);
    world.clerkImages.set(ME, { has_image: true, image_url: "https://img.clerk.com/new" });
    assertEquals(await json(await send(world, { action: "refresh-picture" })), {
      pictureUrl: "https://img.clerk.com/new",
    });
    assertEquals(world.groupMembers.find((row) => row.user_id === ME)!.picture_url, "https://img.clerk.com/new");
    world.clerkQueue.push({ kind: "network" });
    assertEquals((await send(world, { action: "refresh-picture" })).status, 500);
    assertEquals(world.groupMembers.find((row) => row.user_id === ME)!.picture_url, "https://img.clerk.com/new");
    world.clerkImages.set(ME, { has_image: false, image_url: "https://img.clerk.com/default" });
    assertEquals(await json(await send(world, { action: "refresh-picture" })), { pictureUrl: null });
    assertEquals(world.groupMembers.find((row) => row.user_id === ME)!.picture_url, null);
  }),
);

// ---- the log -------------------------------------------------------------------------------------------------------------

Deno.test(
  "log: a heavy name leaves one word of the screening and its source, and no name, id or help line",
  flow(async (world) => {
    world.screenQueue.push(screenHeavy("emergency"));
    const group = seedGroup(world, OTHER);
    await send(world, { action: "join", code: group.invite_code, displayName: "A name to keep private", today: TODAY });
    const line = lastLog(world);
    assertEquals(
      Object.keys(line).sort(),
      Object.keys(blankLogLine({ requestId: "x", status: 200, groupAction: null, kindness: null, reportOutcome: null }))
        .sort(),
    );
    assertEquals([line.groupAction, line.screen, line.crisisSource, line.kindness], ["join", "crisis", "model", null]);
    const text = world.logs.join("\n");
    for (const secret of ["A name to keep private", "emergency", String(group.id), String(group.invite_code), ME]) {
      assert(!text.includes(secret), `the log holds ${secret}`);
    }
  }),
);
