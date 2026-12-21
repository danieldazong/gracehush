import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { GroupPostError, GroupPostRequest } from "../process-entry/contracts.ts";
import {
  ageAccount,
  logLines,
  seedGroup,
  seedJourney,
  seedMember,
  seedPost,
  withGroupsOn,
} from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// group-post (prompt 50b): the database answers every report the moment it is kept (report_in_group), by fixed rules, and the
// reporter is told nothing of it. A member two week-old members reported is removed from the group; a leader is struck, never
// removed; the person's first strike stamps them (they can no longer list a group) and a second strike in a different group
// bars them from every group; a second strike in the same group changes nothing; "worried" never counts. The log line says what
// the database did, in one word, and nothing else about it.

const ME = "user_actions_me";
const LEADER = "user_actions_leader";
const THIRD = "user_actions_third";
const TARGET = "user_actions_target";

type Row = Record<string, unknown>;

function flow(work: (world: World, group: Row) => Promise<void>) {
  return async () => {
    const world = installWorld();
    const group = seedGroup(world, LEADER);
    for (const member of [ME, THIRD, TARGET]) seedMember(world, String(group.id), member);
    for (const member of [ME, LEADER, THIRD]) ageAccount(world, member, 30);
    ageAccount(world, TARGET, 10);
    const saved = { ...timing };
    timing.retryBackoffMs = 1;
    try {
      await withGroupsOn(() => work(world, group));
    } finally {
      await world.settleBackground();
      Object.assign(timing, saved);
      world.restore();
    }
  };
}

const send = (world: World, body: GroupPostRequest | Row, sub = ME) => post(world, handle, body, { sub });
const json = async (response: Response) => (await response.json()) as Row;
const failure = async (response: Response) => ((await response.json()) as GroupPostError).error.code;
const lastOutcome = (world: World) => logLines(world).at(-1)!.reportOutcome;
const reportMember = (group: Row, userId: string, reason = "unkind") => ({
  action: "report",
  groupId: group.id,
  userId,
  reason,
});
const reportPost = (group: Row, post: Row, reason = "unkind") => ({
  action: "report",
  groupId: group.id,
  postId: post.id,
  reason,
});
const profile = (world: World, userId: string) => world.users.find((row) => row.id === userId) as Row;
const membership = (world: World, group: Row, userId: string) =>
  world.groupMembers.find((row) => row.group_id === group.id && row.user_id === userId) as Row;

Deno.test(
  "a member: two week-old members' reports remove them from the group and strike them; their journey reads on alone; a " +
    "report of them afterwards is noted, and a report of someone never in the group is not recorded",
  flow(async (world, group) => {
    const journey = seedJourney(world, TARGET, { group_id: group.id, year_one: 2026 });
    assertEquals(await json(await send(world, reportMember(group, TARGET))), { ok: true });
    assertEquals([lastOutcome(world), membership(world, group, TARGET).left_at], ["noted", null]);
    assertEquals(await json(await send(world, reportMember(group, TARGET, "spam"), THIRD)), { ok: true });
    assertEquals(lastOutcome(world), "member_removed");
    const gone = membership(world, group, TARGET);
    assertEquals([gone.left_at !== null, gone.removed_at !== null], [true, true]);
    assertEquals(
      [journey.group_id, journey.year_one],
      [null, 2026],
      "the journey reads on alone and keeps its year one",
    );
    const struck = profile(world, TARGET);
    assertEquals([struck.groups_upheld_at !== null, struck.groups_upheld_group, struck.groups_barred_at], [
      true,
      group.id,
      null,
    ]);
    assertEquals(
      world.groupReports.map((row) => [row.reporter_id, row.reported_user_id, row.resolution]),
      [[ME, TARGET, "noted"], [THIRD, TARGET, "member_removed"]],
    );
    // A former member can still be reported (their posts stay, marked Former member); nothing more happens to them here.
    assertEquals(await json(await send(world, reportMember(group, TARGET), LEADER)), { ok: true });
    assertEquals(lastOutcome(world), "noted");
    const reports = world.groupReports.length;
    assertEquals(await json(await send(world, reportMember(group, "user_actions_stranger"))), { ok: true });
    assertEquals([world.groupReports.length, lastOutcome(world)], [reports, null], "never in the group: not recorded");
    assertEquals(await json(await send(world, reportMember(group, ME))), { ok: true });
    assertEquals([world.groupReports.length, lastOutcome(world)], [reports, null], "oneself: not recorded either");
  }),
);

Deno.test(
  "the leader: two reports strike them and nothing else; they keep the group, and a third report is noted",
  flow(async (world, group) => {
    assertEquals(await json(await send(world, reportMember(group, LEADER))), { ok: true });
    assertEquals(lastOutcome(world), "noted");
    assertEquals(await json(await send(world, reportMember(group, LEADER), THIRD)), { ok: true });
    assertEquals(lastOutcome(world), "leader_struck");
    assertEquals([group.leader_id, membership(world, group, LEADER).left_at], [LEADER, null]);
    const leader = profile(world, LEADER);
    assertEquals([leader.groups_upheld_at !== null, leader.groups_upheld_group, leader.groups_barred_at], [
      true,
      group.id,
      null,
    ]);
    assertEquals(await json(await send(world, reportMember(group, LEADER), TARGET)), { ok: true });
    assertEquals(lastOutcome(world), "noted");
  }),
);

Deno.test(
  "strikes: a second one in the same group changes nothing more; a second one in a different group bars the person from " +
    "every group only on two new voices (reporters who reported nothing in the first group), never on the same people's " +
    "reports, and a barred person's later strike changes nothing",
  flow(async (world, group) => {
    const first = seedPost(world, String(group.id), TARGET);
    const second = seedPost(world, String(group.id), TARGET);
    for (
      const [post, sub, outcome] of [[first, ME, "noted"], [first, THIRD, "post_removed"], [second, ME, "noted"], [
        second,
        THIRD,
        "post_removed",
      ]] as const
    ) {
      assertEquals(await json(await send(world, reportPost(group, post), sub)), { ok: true });
      assertEquals(lastOutcome(world), outcome);
    }
    assertEquals([first.hidden_at !== null, second.hidden_at !== null], [true, true]);
    assertEquals(profile(world, TARGET).groups_barred_at, null, "two strikes in one group: no bar");
    assertEquals(membership(world, group, TARGET).left_at, null, "still a member");

    // A second group. The same two people (THIRD and ME) hide the person's post there: hidden, and no bar. One of them with
    // a new voice (FOURTH and ME): hidden, and still no bar. Two new voices (FOURTH and FIFTH): the bar.
    const FOURTH = "user_actions_fourth";
    const FIFTH = "user_actions_fifth";
    const other = seedGroup(world, THIRD);
    for (const member of [ME, TARGET, FOURTH, FIFTH]) seedMember(world, String(other.id), member);
    for (const member of [FOURTH, FIFTH]) ageAccount(world, member, 30);
    for (
      const [first, second, why] of [[THIRD, ME, "the same two people"], [FOURTH, ME, "one new voice"], [
        FOURTH,
        FIFTH,
        "two new voices",
      ]] as const
    ) {
      const elsewhere = seedPost(world, String(other.id), TARGET);
      assertEquals(await json(await send(world, reportPost(other, elsewhere), first)), { ok: true });
      assertEquals(lastOutcome(world), "noted", why);
      assertEquals(await json(await send(world, reportPost(other, elsewhere), second)), { ok: true });
      assertEquals([lastOutcome(world), elsewhere.hidden_at !== null], ["post_removed", true], why);
      assertEquals(profile(world, TARGET).groups_barred_at !== null, why === "two new voices", why);
    }
    const barred = profile(world, TARGET);
    assertEquals(
      [barred.groups_barred_at !== null, barred.groups_upheld_group],
      [true, group.id],
      "barred; the first strike's group stays",
    );
    for (const where of [group, other]) {
      const row = membership(world, where, TARGET);
      assertEquals([row.left_at !== null, row.removed_at !== null], [true, true], String(where.name));
    }
    // Barred, the person is refused everything (BARRED), and a report of their remaining post changes nothing for them.
    assertEquals(await failure(await send(world, reportPost(group, first), TARGET)), "BARRED");
    const third = seedPost(world, String(group.id), TARGET);
    assertEquals(await json(await send(world, reportPost(group, third))), { ok: true });
    assertEquals(await json(await send(world, reportPost(group, third), THIRD)), { ok: true });
    assertEquals([lastOutcome(world), third.hidden_at !== null], ["post_removed", true]);
    assertEquals(profile(world, TARGET).groups_barred_at, barred.groups_barred_at, "barred once");
  }),
);

Deno.test(
  "worried: never counted toward anything; the report is kept and answered 'noted', and the person stays",
  flow(async (world, group) => {
    const post = seedPost(world, String(group.id), TARGET);
    for (const sub of [ME, THIRD, LEADER]) {
      assertEquals(await json(await send(world, reportMember(group, TARGET, "worried"), sub)), { ok: true });
      assertEquals(lastOutcome(world), "noted");
      assertEquals(await json(await send(world, reportPost(group, post, "worried"), sub)), { ok: true });
      assertEquals(lastOutcome(world), "noted");
    }
    assertEquals([membership(world, group, TARGET).left_at, post.hidden_at, profile(world, TARGET).groups_upheld_at], [
      null,
      null,
      null,
    ]);
    assertEquals(world.groupReports.length, 6);
    assert(world.groupReports.every((row) => row.resolution === "noted" && row.resolved_at !== null));
  }),
);

Deno.test(
  "an action undone on appeal: the reports behind it stay on record and count no more, and their reporters are still 'already'",
  flow(async (world, group) => {
    const FOURTH = "user_actions_fourth";
    seedMember(world, String(group.id), FOURTH);
    ageAccount(world, FOURTH, 30);
    const target = seedPost(world, String(group.id), TARGET);
    assertEquals(await json(await send(world, reportPost(group, target))), { ok: true });
    assertEquals(await json(await send(world, reportPost(group, target), THIRD)), { ok: true });
    assertEquals([lastOutcome(world), target.hidden_at !== null], ["post_removed", true]);
    // The appeal, as supabase/moderation.sql's statement 2 makes it: the post shown again, the reports behind it overturned.
    target.hidden_at = null;
    for (const row of world.groupReports) {
      if (row.post_id === target.id) row.overturned_at = world.now();
    }
    assertEquals(await json(await send(world, reportPost(group, target), THIRD)), { ok: true });
    assertEquals(
      [lastOutcome(world), target.hidden_at],
      ["already", null],
      "a reporter of the undone action is still 'already'",
    );
    assertEquals(await json(await send(world, reportPost(group, target), LEADER)), { ok: true });
    assertEquals([lastOutcome(world), target.hidden_at], ["noted", null], "the next report is the first that counts");
    assertEquals(await json(await send(world, reportPost(group, target), FOURTH)), { ok: true });
    assertEquals([lastOutcome(world), target.hidden_at !== null], ["post_removed", true], "the second acts again");
    const reports = world.groupReports.filter((row) => row.post_id === target.id);
    assertEquals(
      [reports.length, reports.filter((row) => row.overturned_at !== null).length],
      [4, 2],
      "every report stays on record",
    );
  }),
);

Deno.test(
  "a word the handler does not know is INTERNAL with no outcome in the line, and the report the database kept answers the next try",
  flow(async (world, group) => {
    const post = seedPost(world, String(group.id), TARGET);
    world.reportWordOnce = "post_quarantined";
    const response = await send(world, reportPost(group, post));
    assertEquals([response.status, await failure(response)], [500, "INTERNAL"]);
    assertEquals(
      [world.groupReports.length, lastOutcome(world)],
      [1, null],
      "the database kept it; the line says nothing",
    );
    assert(!world.logs.join("\n").includes("post_quarantined"), "an unknown word never reaches the log");
    assertEquals(await json(await send(world, reportPost(group, post))), { ok: true });
    assertEquals([world.groupReports.length, lastOutcome(world)], [1, "already"]);
  }),
);

Deno.test(
  "the database's refusal is INTERNAL, nothing is kept and the line has no outcome; the answer never says what happened",
  flow(async (world, group) => {
    const post = seedPost(world, String(group.id), TARGET);
    world.fail.groupRpc = 1;
    const response = await send(world, reportPost(group, post));
    assertEquals([response.status, await failure(response)], [500, "INTERNAL"]);
    assertEquals([world.groupReports.length, lastOutcome(world)], [0, null]);
    assertEquals(await json(await send(world, reportPost(group, post))), { ok: true });
    assertEquals(await json(await send(world, reportPost(group, post), THIRD)), { ok: true });
    assert(post.hidden_at !== null);
    const text = world.logs.join("\n");
    for (const secret of [String(post.id), String(group.id), TARGET, ME, THIRD, "unkind"]) {
      assert(!text.includes(secret), `the log holds ${secret}`);
    }
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0);
  }),
);
