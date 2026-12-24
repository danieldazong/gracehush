import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { ReadingGroupError, ReadingGroupRequest } from "../process-entry/contracts.ts";
import { logLines, seedGroup, seedMember, seedWaiting, withGroupsOn } from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// reading-group (prompt 50c): `set-approval`, the leader's own switch for reading posts before the group does. Off to begin with,
// the leader's alone to turn, and off again whenever the lead passes on; what already waits stays for whoever leads. The posts
// themselves are group-post's (group-post/approval_test.ts).

const ME = "user_switch_leader";
const OTHER = "user_switch_other";

type Row = Record<string, unknown>;

function flow(work: (world: World, group: Row) => Promise<void>, options: { on?: boolean } = {}) {
  return async () => {
    const world = installWorld();
    const group = seedGroup(world, ME, { name: "Evening readers" });
    seedMember(world, String(group.id), OTHER, { joined_at: world.now() });
    try {
      if (options.on === false) await work(world, group);
      else await withGroupsOn(() => work(world, group));
    } finally {
      await world.settleBackground();
      world.restore();
    }
  };
}

const send = (world: World, body: ReadingGroupRequest | Row, sub = ME) => post(world, handle, body, { sub });
const json = async (response: Response) => (await response.json()) as Row;
const failure = async (response: Response) => ((await response.json()) as ReadingGroupError).error.code;
const turn = (group: Row, on: unknown) => ({ action: "set-approval", groupId: group.id, on });

Deno.test(
  "set-approval: off to begin with; the leader turns it on and off, asked of no model and told to nobody",
  flow(async (world, group) => {
    const another = seedGroup(world, ME, { name: "Another group of theirs", invite_code: "M2P9QXK7" });
    assertEquals(group.approve_posts, false);
    assertEquals(await json(await send(world, turn(group, true))), { ok: true });
    assertEquals([group.approve_posts, another.approve_posts], [true, false], "this group alone");
    const waiting = seedWaiting(world, String(group.id), OTHER);
    assertEquals(await json(await send(world, turn(group, false))), { ok: true });
    assertEquals([group.approve_posts, world.groupWaiting.includes(waiting)], [false, true], "what waits stays");
    await world.settleBackground();
    assertEquals([world.screenCalls.length, world.kindnessCalls.length, world.expoCalls.length], [0, 0, 0]);
    const lines = logLines(world);
    assertEquals(lines.map((line) => [line.groupAction, line.status]), [["set-approval", 200], ["set-approval", 200]]);
    assert(!world.logs.join("").includes(String(group.id)) && !world.logs.join("").includes("Evening"));
  }),
);

Deno.test(
  "set-approval: a member or a stranger is answered as if there were no such group, and a body without a yes or a no is refused",
  flow(async (world, group) => {
    for (const sub of [OTHER, "user_switch_stranger"]) {
      const response = await send(world, turn(group, true), sub);
      assertEquals([response.status, await failure(response)], [404, "NOT_FOUND"], sub);
    }
    for (const on of [undefined, null, "true", 1]) {
      assertEquals(await failure(await send(world, turn(group, on))), "INVALID_REQUEST", String(on));
    }
    assertEquals(group.approve_posts, false);
  }),
);

Deno.test(
  "set-approval: closed while groups are closed, and to a person GraceHush barred",
  flow(async (world, group) => {
    assertEquals(await failure(await send(world, turn(group, true))), "GROUPS_OFF");
    await withGroupsOn(async () => {
      world.users.find((row) => row.id === ME)!.groups_barred_at = world.now();
      assertEquals(await failure(await send(world, turn(group, true))), "BARRED");
    });
    assertEquals(group.approve_posts, false);
  }, { on: false }),
);

Deno.test(
  "the switch goes off when the leader hands the group over, and when they leave it; the new leader turns it on again themselves",
  flow(async (world, group) => {
    await send(world, turn(group, true));
    assertEquals(await json(await send(world, { action: "hand-over", groupId: group.id, userId: OTHER })), {
      ok: true,
    });
    assertEquals([group.leader_id, group.approve_posts], [OTHER, false]);
    assertEquals(await failure(await send(world, turn(group, true))), "NOT_FOUND", "no longer theirs to turn");
    assertEquals(await json(await send(world, turn(group, true), OTHER)), { ok: true });
    assertEquals(await json(await send(world, { action: "leave", groupId: group.id }, OTHER)), { ok: true });
    assertEquals([group.leader_id, group.approve_posts], [ME, false]);
  }),
);
