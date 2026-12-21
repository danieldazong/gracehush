import { timing } from "../process-entry/gemini.ts";
import { assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { GroupPostError, GroupPostRequest } from "../process-entry/contracts.ts";
import {
  ageAccount,
  hoursAgo,
  logLines,
  seedDiscoverable,
  seedGroup,
  seedMember,
  seedPost,
  seedRequest,
  withDiscoverableOn,
  withGroupsOn,
} from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// group-post (prompt 50, Decision 11): a report about the group itself names neither a post nor a member and gives one of three
// reasons (never "worried": that one is about a person). It comes from a member, or from anyone while the group is
// discoverable, and needs both switches. One report per person and group, for good: a second answers the same and keeps one.
// Prompt 50b: the database answers it at once; three reporters whose account is a week old delist the group for good.

const ME = "user_reporter_me";
const LEADER = "user_reporter_leader";

type Row = Record<string, unknown>;

function flow(work: (world: World) => Promise<void>, options: { switches?: "both" | "groups" } = {}) {
  return async () => {
    const world = installWorld();
    world.seedUser(ME);
    const saved = { ...timing };
    timing.retryBackoffMs = 1;
    try {
      if (options.switches === "groups") await withGroupsOn(() => work(world));
      else await withDiscoverableOn(() => work(world));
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
const reportGroup = (group: Row, reason = "unkind") => ({ action: "report", groupId: group.id, reason });
const kept = (world: World) =>
  world.groupReports.map((row) => [row.reporter_id, row.group_id, row.post_id, row.reported_user_id, row.reason]);
const lastOutcome = (world: World) => logLines(world).at(-1)!.reportOutcome;

Deno.test(
  "report a group: a member reports the group itself; it is kept with neither a post nor a member, and no model is asked",
  flow(async (world) => {
    const group = seedGroup(world, LEADER);
    seedMember(world, String(group.id), ME);
    assertEquals(await json(await send(world, reportGroup(group, "inappropriate"))), { ok: true });
    assertEquals(kept(world), [[ME, group.id, null, null, "inappropriate"]]);
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0);
    assertEquals(group.leader_id, LEADER, "nothing about the group changes");
  }),
);

Deno.test(
  "report a group: anyone may report a discoverable group; a stranger's report of a private group, or of no group, is " +
    "NOT_MEMBER",
  flow(async (world) => {
    const open = seedDiscoverable(world, LEADER);
    assertEquals(await json(await send(world, reportGroup(open, "spam"))), { ok: true });
    const closed = seedGroup(world, LEADER);
    const refused = await send(world, reportGroup(closed));
    assertEquals([refused.status, await failure(refused)], [403, "NOT_MEMBER"]);
    assertEquals(await failure(await send(world, reportGroup({ id: crypto.randomUUID() }))), "NOT_MEMBER");
    const gone = seedGroup(world, LEADER);
    seedMember(world, String(gone.id), ME, { left_at: hoursAgo(1) });
    assertEquals(await failure(await send(world, reportGroup(gone))), "NOT_MEMBER", "a member who left is a stranger");
    assertEquals(kept(world), [[ME, open.id, null, null, "spam"]]);
  }),
);

Deno.test(
  "report a group: one report per person and group, for good; a second answers the same and keeps one, whatever the first " +
    "led to",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    assertEquals(await json(await send(world, reportGroup(group, "unkind"))), { ok: true });
    assertEquals(lastOutcome(world), "noted");
    assertEquals(await json(await send(world, reportGroup(group, "spam"))), { ok: true });
    assertEquals([lastOutcome(world), world.groupReports.length], ["already", 1]);
    seedMember(world, String(group.id), "user_reporter_other");
    assertEquals(await json(await send(world, reportGroup(group), "user_reporter_other")), { ok: true });
    assertEquals(world.groupReports.length, 2, "another person's report is their own");
    assertEquals(
      world.groupReports.map((row) => [row.resolution, row.resolved_at !== null]),
      [["noted", true], ["noted", true]],
      "every report is answered the moment it is kept",
    );
  }),
);

Deno.test(
  "report a group: three reporters whose account is a week old delist the group for good: private, invitation only, the " +
    "description gone, the waiting requests lapsed and its leader struck; a younger account's report counts for nothing, and " +
    "a report afterwards is noted",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, { description: "About this group." });
    const waiting = seedRequest(world, String(group.id), "user_reporter_asker");
    const strangers = ["user_reporter_s1", "user_reporter_s2", "user_reporter_s3", "user_reporter_s4"];
    for (const stranger of strangers) {
      world.seedUser(stranger);
      world.clerkUsers.add(stranger);
    }
    ageAccount(world, strangers[0], 2);
    for (const stranger of strangers.slice(1)) ageAccount(world, stranger, 8);
    ageAccount(world, ME, 30);
    assertEquals(await json(await send(world, reportGroup(group), strangers[0])), { ok: true });
    assertEquals(await json(await send(world, reportGroup(group), strangers[1])), { ok: true });
    assertEquals(await json(await send(world, reportGroup(group), strangers[2])), { ok: true });
    assertEquals([lastOutcome(world), group.visibility, group.delisted_at ?? null], ["noted", "discoverable", null]);
    assertEquals(await json(await send(world, reportGroup(group, "inappropriate"))), { ok: true });
    assertEquals(lastOutcome(world), "group_delisted");
    assertEquals(
      [group.visibility, group.join_rule, group.description, group.delisted_at !== null],
      ["private", "invite", null, true],
    );
    assertEquals([waiting.decision, waiting.decided_at !== null], ["lapsed", true]);
    const leader = world.users.find((row) => row.id === LEADER)!;
    assertEquals([leader.groups_upheld_at !== null, leader.groups_upheld_group, leader.groups_barred_at], [
      true,
      group.id,
      null,
    ]);
    // Private now: a member may still report it, and nothing more happens to it.
    seedMember(world, String(group.id), strangers[3]);
    assertEquals(await json(await send(world, reportGroup(group), strangers[3])), { ok: true });
    assertEquals(lastOutcome(world), "noted");
    assertEquals(world.groupReports.filter((row) => row.group_id === group.id).length, 5);
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0);
  }),
);

Deno.test(
  "report a group: 'worried', a reason it does not know, and a post with a member in one report are bad requests",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    seedMember(world, String(group.id), ME);
    const theirs = seedPost(world, String(group.id), LEADER);
    for (
      const body of [
        reportGroup(group, "worried"),
        reportGroup(group, "rude"),
        { action: "report", groupId: group.id, postId: theirs.id, userId: LEADER, reason: "unkind" },
      ]
    ) {
      assertEquals(await failure(await send(world, body)), "INVALID_REQUEST", JSON.stringify(body));
    }
    assertEquals(world.groupReports.length, 0);
    // 47's reports are unchanged: "worried" about a member is still kept.
    const worried = { action: "report", groupId: group.id, userId: LEADER, reason: "worried" };
    assertEquals(await json(await send(world, worried)), { ok: true });
    assertEquals(kept(world), [[ME, group.id, null, LEADER, "worried"]]);
  }),
);

Deno.test(
  "report a group: GROUPS_OFF unless both switches are on, while 47's reports keep their own switch",
  flow(async (world) => {
    const group = seedGroup(world, LEADER);
    seedMember(world, String(group.id), ME);
    const response = await send(world, reportGroup(group));
    assertEquals([response.status, await failure(response)], [503, "GROUPS_OFF"]);
    const theirs = seedPost(world, String(group.id), LEADER);
    const ofPost = { action: "report", groupId: group.id, postId: theirs.id, reason: "unkind" };
    assertEquals(await json(await send(world, ofPost)), { ok: true });
    assertEquals(kept(world), [[ME, group.id, theirs.id, null, "unkind"]]);
  }, { switches: "groups" }),
);

Deno.test(
  "report a group: BARRED to a person GraceHush barred",
  flow(async (world) => {
    (world.users.find((row) => row.id === ME) as Row).groups_barred_at = hoursAgo(1);
    const group = seedDiscoverable(world, LEADER);
    const response = await send(world, reportGroup(group));
    assertEquals([response.status, await failure(response)], [403, "BARRED"]);
    assertEquals(world.groupReports.length, 0);
  }),
);
