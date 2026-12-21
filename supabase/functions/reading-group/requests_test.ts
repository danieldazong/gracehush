import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { ReadingGroupError, ReadingGroupRequest } from "../process-entry/contracts.ts";
import {
  hoursAgo,
  screenHeavy,
  screenUncertain,
  seedDiscoverable,
  seedGroup,
  seedJourney,
  seedMember,
  seedRequest,
  THIS_YEAR,
  TODAY,
  unkind,
  withDiscoverableOn,
} from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// reading-group (prompt 50, Decisions 7 and 8): asking to join a "Request to join" group, and the leader's answer. A request
// carries the name the person asks with (screened as a name is) and their picture; the server checks then what a join checks,
// so a person who could not join learns why at once. One waiting request per person and group; it lapses after 30 days; after
// a decline the group is closed to the person for 30 days, with the same words as any closed door. A welcome is 47's join for
// the person, on their own day; a welcome they can no longer take lapses; a full group leaves the request waiting.

const ME = "user_asker_me";
const LEADER = "user_asker_leader";
const OTHER = "user_asker_other";
const NOT_TAKING = "This group isn’t taking new members right now.";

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
const ask = (group: Row, displayName = "Dana R.") => ({ action: "ask", groupId: group.id, displayName });
const answer = (group: Row, request: Row, welcome: boolean) => ({
  action: "answer",
  groupId: group.id,
  requestId: request.id,
  welcome,
});
const daysAgo = (days: number) => hoursAgo(days * 24);
const profile = (world: World, id: string) => world.users.find((row) => row.id === id) as Row;
const block = (world: World, blocker: string, blocked: string) =>
  world.userBlocks.push({ blocker_id: blocker, blocked_id: blocked, blocked_name: "Someone", created_at: hoursAgo(1) });
const fill = (world: World, group: Row, total: number) => {
  const current = world.groupMembers.filter((row) => row.group_id === group.id && row.left_at === null).length;
  for (let n = current; n < total; n += 1) seedMember(world, String(group.id), `user_filled_${n}`);
};

// ---- ask --------------------------------------------------------------------------------------------------------------

Deno.test(
  "ask: the name is screened and checked, then the request waits with that name and the person's picture",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    world.clerkImages.set(ME, { has_image: true, image_url: "https://img.clerk.com/dana" });
    const response = await send(world, ask(group, "  Dana R.  "));
    assertEquals([response.status, await json(response)], [200, { ok: true }]);
    assertEquals(world.callOrder, ["screening", "kindness"]);
    assert(JSON.stringify(world.screenCalls[0].json).includes("Dana R."));
    assertEquals(
      world.groupRequests.map((row) => [row.group_id, row.user_id, row.display_name, row.picture_url, row.decision]),
      [[group.id, ME, "Dana R.", "https://img.clerk.com/dana", null]],
    );
    assert(!world.groupMembers.some((row) => row.user_id === ME), "asking is not joining");
    assertEquals(world.journeys.length, 0);
  }),
);

Deno.test(
  "ask: one waiting request per person and group: asking again screens nothing and keeps one; a member gets the group's id",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    seedRequest(world, String(group.id), ME);
    assertEquals(await json(await send(world, ask(group))), { ok: true });
    assertEquals([world.screenCalls.length, world.groupRequests.length], [0, 1]);

    const own = seedDiscoverable(world, OTHER);
    seedMember(world, String(own.id), ME);
    assertEquals(await json(await send(world, ask(own))), { groupId: own.id });
    assertEquals(world.screenCalls.length, 0);

    // A request sent from another phone while the name is checked: the database's own answer, and still one request.
    const racing = seedDiscoverable(world, "user_asker_racing");
    world.beforeReply = () => void seedRequest(world, String(racing.id), ME);
    assertEquals(await json(await send(world, ask(racing))), { ok: true });
    assertEquals(world.groupRequests.filter((row) => row.group_id === racing.id).length, 1);
  }),
);

Deno.test(
  "ask: within 30 days of a decline the group isn't taking the person, and nothing is screened; after 30 days they may ask",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    const declined = seedRequest(world, String(group.id), ME, {
      created_at: daysAgo(35),
      decided_at: daysAgo(29),
      decision: "declined",
    });
    const response = await send(world, ask(group));
    const body = (await response.json()) as ReadingGroupError;
    assertEquals([response.status, body.error.code, body.error.message], [409, "NOT_TAKING_MEMBERS", NOT_TAKING]);
    assertEquals([world.screenCalls.length, world.groupRequests.length], [0, 1]);
    declined.decided_at = daysAgo(31);
    assertEquals(await json(await send(world, ask(group))), { ok: true });
    assertEquals(world.groupRequests.map((row) => row.decision), ["declined", null]);
  }),
);

Deno.test(
  "ask: a waiting request lapses after 30 days, and the person may ask again",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    const old = seedRequest(world, String(group.id), ME, { created_at: daysAgo(31) });
    assertEquals(await json(await send(world, ask(group))), { ok: true });
    assertEquals(world.screenCalls.length, 1, "a request over 30 days old no longer waits");
    assertEquals([old.decision, old.decided_at !== null], ["lapsed", true]);
    assertEquals(world.groupRequests.filter((row) => row.decided_at === null).map((row) => row.user_id), [ME]);
  }),
);

Deno.test(
  "ask: a private group, an 'Anyone can join' group, a group the person reported, a delisted group, a block either way and " +
    "a removed person are NOT_TAKING_MEMBERS before the screening",
  flow(async (world) => {
    const privateGroup = seedGroup(world, LEADER);
    const anyone = seedDiscoverable(world, LEADER, { join_rule: "anyone" });
    const reported = seedDiscoverable(world, LEADER);
    world.groupReports.push({
      id: crypto.randomUUID(),
      reporter_id: ME,
      group_id: reported.id,
      post_id: null,
      reported_user_id: null,
      reason: "spam",
      created_at: hoursAgo(1),
      resolved_at: hoursAgo(1),
      resolution: "noted",
    });
    const delisted = seedDiscoverable(world, LEADER, { delisted_at: hoursAgo(1) });
    const blocking = seedDiscoverable(world, "user_asker_blocking");
    block(world, "user_asker_blocking", ME);
    const blocked = seedDiscoverable(world, "user_asker_blocked");
    block(world, ME, "user_asker_blocked");
    const removed = seedDiscoverable(world, LEADER);
    seedMember(world, String(removed.id), ME, { left_at: hoursAgo(1), removed_at: hoursAgo(1) });
    for (const group of [privateGroup, anyone, reported, delisted, blocking, blocked, removed]) {
      assertEquals(await failure(await send(world, ask(group))), "NOT_TAKING_MEMBERS", String(group.leader_id));
    }
    assertEquals(await failure(await send(world, ask({ id: crypto.randomUUID() }))), "NOT_TAKING_MEMBERS");
    assertEquals([world.screenCalls.length, world.groupRequests.length], [0, 0]);
  }),
);

Deno.test(
  "ask: the 200, the plan rules and ten requests a day are refused after the screening and before the kindness check",
  flow(async (world) => {
    const full = seedDiscoverable(world, LEADER);
    fill(world, full, 200);
    assertEquals(await failure(await send(world, ask(full))), "GROUP_FULL");

    const grouped = seedDiscoverable(world, LEADER, { plan_id: "balanced-1-year" });
    const elsewhere = seedGroup(world, OTHER, { plan_id: "balanced-1-year" });
    seedMember(world, String(elsewhere.id), ME);
    seedJourney(world, ME, { plan_id: "balanced-1-year", group_id: elsewhere.id, year_one: THIS_YEAR });
    assertEquals(await failure(await send(world, ask(grouped))), "JOURNEY_IN_GROUP");

    const twoYear = seedDiscoverable(world, LEADER, { plan_id: "traditional-order-2-year" });
    seedJourney(world, ME, { plan_id: "traditional-order-2-year", starts_on: `${THIS_YEAR - 1}-01-01` });
    assertEquals(await failure(await send(world, ask(twoYear))), "JOURNEY_OTHER_YEAR");

    seedJourney(world, ME, { plan_id: "chronological-6-month" });
    const fourth = seedDiscoverable(world, LEADER, { plan_id: "balanced-4-year" });
    assertEquals(await failure(await send(world, ask(fourth))), "PLAN_LIMIT");
    assertEquals([world.screenCalls.length, world.kindnessCalls.length, world.groupRequests.length], [4, 0, 0]);
  }),
);

Deno.test(
  "ask: ten requests in 24 hours, whatever their answer, then RATE_LIMITED; a request 25 hours old no longer counts",
  flow(async (world) => {
    for (let n = 0; n < 10; n += 1) {
      const other = seedDiscoverable(world, `user_leader_${n}`);
      const answered = n % 2 === 1;
      seedRequest(world, String(other.id), ME, {
        created_at: hoursAgo(n + 1),
        decided_at: answered ? hoursAgo(0.5) : null,
        decision: answered ? "declined" : null,
      });
    }
    const target = seedDiscoverable(world, LEADER);
    const response = await send(world, ask(target));
    assertEquals([response.status, await failure(response)], [429, "RATE_LIMITED"]);
    assertEquals(world.callOrder, ["screening"]);
    world.groupRequests[9].created_at = hoursAgo(25);
    assertEquals(await json(await send(world, ask(target))), { ok: true });
  }),
);

Deno.test(
  "ask: a heavy name saves nothing and answers only heavy and the kind, whatever else is wrong; an unkind one is refused",
  flow(async (world) => {
    const full = seedDiscoverable(world, LEADER);
    fill(world, full, 200);
    world.screenQueue.push(screenHeavy("abuse"));
    assertEquals(await json(await send(world, ask(full))), { heavy: true, helpKind: "abuse" });
    world.screenQueue.push(screenUncertain());
    assertEquals(await json(await send(world, ask(full))), { heavy: true, helpKind: "crisis" });
    assertEquals(world.kindnessCalls.length, 0);
    const open = seedDiscoverable(world, OTHER);
    world.kindnessQueue.push(unkind("demeaning"));
    assertEquals(await json(await send(world, ask(open))), { refused: true });
    assertEquals(world.groupRequests.length, 0);
    assert(!world.rpcCalls.some((call) => call.name === "ask_reading_group"));
  }),
);

// ---- the leader's requests ------------------------------------------------------------------------------------------

Deno.test(
  "requests: the leader's waiting requests of the last 30 days, oldest first; a barred asker or one blocked either way is " +
    "left out; anyone else NOT_FOUND",
  flow(async (world) => {
    const group = seedDiscoverable(world, ME);
    const newer = seedRequest(world, String(group.id), "user_asker_newer", {
      created_at: hoursAgo(2),
      display_name: "Newer N.",
      picture_url: "https://img.clerk.com/newer",
    });
    const older = seedRequest(world, String(group.id), "user_asker_older", {
      created_at: hoursAgo(5),
      display_name: "Older O.",
    });
    seedRequest(world, String(group.id), "user_asker_lapsing", { created_at: daysAgo(31) });
    seedRequest(world, String(group.id), "user_asker_declined", { decided_at: hoursAgo(1), decision: "declined" });
    seedRequest(world, String(group.id), "user_asker_barred");
    profile(world, "user_asker_barred").groups_barred_at = hoursAgo(1);
    seedRequest(world, String(group.id), "user_asker_blocking");
    block(world, "user_asker_blocking", ME);
    seedRequest(world, String(group.id), "user_asker_blocked");
    block(world, ME, "user_asker_blocked");
    const elsewhere = seedDiscoverable(world, OTHER);
    seedRequest(world, String(elsewhere.id), "user_asker_elsewhere");
    assertEquals(await json(await send(world, { action: "requests", groupId: group.id })), {
      requests: [
        { requestId: older.id, displayName: "Older O.", pictureUrl: null, createdAt: older.created_at },
        {
          requestId: newer.id,
          displayName: "Newer N.",
          pictureUrl: "https://img.clerk.com/newer",
          createdAt: newer.created_at,
        },
      ],
    });
    seedMember(world, String(group.id), OTHER);
    assertEquals(await failure(await send(world, { action: "requests", groupId: group.id }, OTHER)), "NOT_FOUND");
    assertEquals(await failure(await send(world, { action: "requests", groupId: elsewhere.id })), "NOT_FOUND");
    assertEquals(await failure(await send(world, { action: "requests", groupId: "nope" })), "INVALID_REQUEST");
  }),
);

// ---- the leader's answer ----------------------------------------------------------------------------------------------

Deno.test(
  "answer: a welcome puts the person in on their own day, with the name they asked with and their picture read again, " +
    "and marks the request welcomed",
  flow(async (world) => {
    // A zone whose date is not the server's right now: ten hours behind or fourteen ahead of UTC.
    const zone = new Date().getUTCHours() < 11 ? "Pacific/Pago_Pago" : "Pacific/Kiritimati";
    const theirDay = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    assert(theirDay !== TODAY, `${zone} is on another day than the server`);
    const asker = "user_asker_welcomed";
    const group = seedDiscoverable(world, ME, { plan_id: "chronological-1-year" });
    const request = seedRequest(world, String(group.id), asker, {
      display_name: "Asked As",
      picture_url: "https://img.clerk.com/then",
    });
    profile(world, asker).timezone = zone;
    world.clerkUsers.add(asker);
    world.clerkImages.set(asker, { has_image: true, image_url: "https://img.clerk.com/now" });
    const response = await send(world, answer(group, request, true));
    assertEquals([response.status, await json(response)], [200, { ok: true }]);
    assertEquals([request.decision, request.decided_at !== null], ["welcomed", true]);
    const member = world.groupMembers.find((row) => row.group_id === group.id && row.user_id === asker)!;
    assertEquals([member.display_name, member.picture_url, member.left_at], [
      "Asked As",
      "https://img.clerk.com/now",
      null,
    ]);
    const journey = world.journeys.find((row) => row.user_id === asker)!;
    const groupStart = `${THIS_YEAR}-01-01`;
    assertEquals([journey.plan_id, journey.group_id, journey.starts_on], [
      "chronological-1-year",
      group.id,
      theirDay > groupStart ? theirDay : groupStart,
    ]);
    const call = world.rpcCalls.find((entry) => entry.name === "answer_reading_group_request")!;
    assertEquals(
      [call.args.p_leader, call.args.p_request, call.args.p_welcome, call.args.p_today, call.args.p_picture_url],
      [ME, request.id, true, theirDay, "https://img.clerk.com/now"],
    );
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0, "the name was screened when they asked");

    // A zone Intl does not know is UTC.
    const lost = "user_asker_lost";
    const second = seedRequest(world, String(group.id), lost);
    profile(world, lost).timezone = "Nowhere/Never";
    assertEquals(await json(await send(world, answer(group, second, true))), { ok: true });
    assertEquals(world.rpcCalls.at(-1)!.args.p_today, TODAY);
  }),
);

Deno.test(
  "answer: a welcome the person can no longer take lapses the request and answers { lapsed: true }",
  flow(async (world) => {
    const group = seedDiscoverable(world, ME, { plan_id: "balanced-4-year" });
    const three = "user_asker_three";
    for (const plan of ["traditional-order", "chronological-1-year", "balanced-1-year"]) {
      seedJourney(world, three, { plan_id: plan });
    }
    const requests = [seedRequest(world, String(group.id), three)];
    requests.push(seedRequest(world, String(group.id), "user_asker_old", { created_at: daysAgo(31) }));
    requests.push(seedRequest(world, String(group.id), "user_asker_barred"));
    profile(world, "user_asker_barred").groups_barred_at = hoursAgo(1);
    requests.push(seedRequest(world, String(group.id), "user_asker_blocked"));
    block(world, ME, "user_asker_blocked");
    for (const request of requests) {
      assertEquals(
        await json(await send(world, answer(group, request, true))),
        { lapsed: true },
        String(request.user_id),
      );
      assertEquals(request.decision, "lapsed", String(request.user_id));
    }
    assertEquals(world.groupMembers.filter((row) => row.group_id === group.id).length, 1, "nobody joined");
  }),
);

Deno.test(
  "answer: a full group answers GROUP_FULL and the request still waits",
  flow(async (world) => {
    const group = seedDiscoverable(world, ME);
    fill(world, group, 200);
    const request = seedRequest(world, String(group.id), "user_asker_waiting");
    const response = await send(world, answer(group, request, true));
    assertEquals([response.status, await failure(response)], [409, "GROUP_FULL"]);
    assertEquals([request.decision, request.decided_at], [null, null]);
    assert(!world.groupMembers.some((row) => row.user_id === "user_asker_waiting"));
  }),
);

Deno.test(
  "answer: a decline is kept and tells the person nothing; anyone but the leader, and a request already answered, are " +
    "NOT_FOUND; a welcome of someone already in the group is ok",
  flow(async (world) => {
    const group = seedDiscoverable(world, ME);
    const request = seedRequest(world, String(group.id), OTHER);
    seedMember(world, String(group.id), "user_asker_member");
    assertEquals(
      await failure(await send(world, answer(group, request, false), "user_asker_member")),
      "NOT_FOUND",
      "not the leader",
    );
    assertEquals(await json(await send(world, answer(group, request, false))), { ok: true });
    assertEquals(request.decision, "declined");
    assert(!world.groupMembers.some((row) => row.user_id === OTHER));
    assertEquals(await failure(await send(world, answer(group, request, true))), "NOT_FOUND", "already answered");
    assertEquals(
      await failure(await send(world, answer(group, { id: crypto.randomUUID() }, false))),
      "NOT_FOUND",
      "no such request",
    );
    assertEquals(
      await failure(await send(world, { ...answer(group, request, false), welcome: "yes" })),
      "INVALID_REQUEST",
    );
    const already = seedRequest(world, String(group.id), "user_asker_already");
    seedMember(world, String(group.id), "user_asker_already");
    assertEquals(await json(await send(world, answer(group, already, true))), { ok: true });
    assertEquals(already.decision, "welcomed");
  }),
);
