import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { GroupPostRequest } from "../process-entry/contracts.ts";
import {
  hoursAgo,
  logLines,
  screenHeavy,
  seedGroup,
  seedMember,
  seedPost,
  unkind,
  withGroupsOn,
} from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// group-post (prompt 48, Decisions 2 and 3): a published reply is pushed to the writer of the post it answers, behind the
// answer, in words that name the replier and the group and never what anyone wrote. Nothing is pushed for a post that is not a
// reply, to the reply's own writer, across a block either way, to a member who left or was removed, to a member who turned
// the group's notifications off, or for a reply that was refused or heavy (never saved). A push that fails never fails the post.

const ME = "user_reply_me";
const WRITER = "user_reply_writer";
const WRITER_TOKEN = "ExponentPushToken[replytest-writer]";
const REPLY = "Thank you, this helped me today.";
const ORIGINAL = "Genesis 24 reminded me that God guides ordinary errands.";

type Row = Record<string, unknown>;

function flow(work: (world: World, group: Row, original: Row) => Promise<void>) {
  return async () => {
    const world = installWorld();
    const group = seedGroup(world, WRITER, { name: "Evening readers" });
    seedMember(world, String(group.id), ME, { display_name: "Sam K." });
    const original = seedPost(world, String(group.id), WRITER, { day: 12, body: ORIGINAL });
    world.pushTokens.push({
      token: WRITER_TOKEN,
      user_id: WRITER,
      platform: "ios",
      updated_at: world.now(),
      last_ticket_id: null,
      last_ticket_at: null,
    });
    const saved = { ...timing };
    timing.retryBackoffMs = 1;
    try {
      await withGroupsOn(() => work(world, group, original));
    } finally {
      // A push behind an answer ends inside its own test, never in a later test's world (prompt 48).
      await world.settleBackground();
      Object.assign(timing, saved);
      world.restore();
    }
  };
}

const send = (world: World, body: GroupPostRequest | Record<string, unknown>, sub = ME) =>
  post(world, handle, body, { sub });
const reply = (group: Row, original: Row, body = REPLY) => ({
  action: "post",
  groupId: group.id,
  day: 12,
  body,
  parentId: original.id,
});
const pushLines = (world: World) => logLines(world).filter((line) => line.reason === "push");
const writerRow = (world: World, group: Row) =>
  world.groupMembers.find((row) => row.group_id === group.id && row.user_id === WRITER)!;

Deno.test(
  "a published reply is pushed to the post's writer: the replier and the group, the default sound, the thread, the day",
  flow(async (world, group, original) => {
    const response = await send(world, reply(group, original));
    assertEquals(response.status, 200);
    await world.settleBackground();
    assertEquals(world.expoSent.map(({ ticket: _ticket, ...message }) => message), [{
      to: WRITER_TOKEN,
      body: "Sam K. replied to your post in Evening readers.",
      sound: "default",
      threadId: group.id,
      data: { kind: "group_reply", groupId: group.id, day: 12 },
    }]);
    const sent = JSON.stringify(world.expoCalls.map((call) => call.json));
    for (const words of [REPLY, ORIGINAL, "Genesis"]) assert(!sent.includes(words), `never a post's words: ${words}`);
    const lines = logLines(world);
    assertEquals(lines.length, 2);
    assertEquals(lines[1].requestId, lines[0].requestId);
    assertEquals(
      [lines[1].reason, lines[1].groupAction, lines[1].pushSent, lines[1].pushFailed, lines[1].pushRemoved],
      ["push", "post", 1, 0, 0],
    );
  }),
);

Deno.test(
  "nothing is pushed for a post that is not a reply, or to the reply's own writer",
  flow(async (world, group, original) => {
    assertEquals(
      (await send(world, { action: "post", groupId: group.id, day: 12, body: "A post of my own." })).status,
      200,
    );
    const mine = seedPost(world, String(group.id), ME, { day: 12, body: "Mine." });
    assertEquals((await send(world, reply(group, mine, "Adding to my own post."))).status, 200);
    // The writer replies to their own post: nobody else is told.
    assertEquals((await send(world, reply(group, original, "Adding to mine."), WRITER)).status, 200);
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
    assertEquals(
      pushLines(world).map((line) => line.pushSent),
      [0, 0],
      "a line for each reply, also when nothing was sent",
    );
  }),
);

Deno.test(
  "nothing is pushed across a block either way, to a writer who left or was removed, or with notifications off",
  flow(async (world, group, original) => {
    const tries: [string, () => void, () => void][] = [
      [
        "the writer blocked the replier",
        () =>
          world.userBlocks.push({
            blocker_id: WRITER,
            blocked_id: ME,
            blocked_name: "Sam K.",
            created_at: world.now(),
          }),
        () => world.userBlocks.splice(0),
      ],
      [
        "the replier blocked the writer",
        () => world.userBlocks.push({ blocker_id: ME, blocked_id: WRITER, blocked_name: "W", created_at: world.now() }),
        () => world.userBlocks.splice(0),
      ],
      [
        "the writer left",
        () => (writerRow(world, group).left_at = hoursAgo(1)),
        () => (writerRow(world, group).left_at = null),
      ],
      [
        "the writer was removed",
        () => Object.assign(writerRow(world, group), { left_at: hoursAgo(1), removed_at: hoursAgo(1) }),
        () => Object.assign(writerRow(world, group), { left_at: null, removed_at: null }),
      ],
      [
        "the writer turned notifications off",
        () => (writerRow(world, group).notifications_on = false),
        () => (writerRow(world, group).notifications_on = true),
      ],
    ];
    for (const [why, before, after] of tries) {
      before();
      assertEquals((await send(world, reply(group, original, `A reply when ${why}.`))).status, 200, why);
      await world.settleBackground();
      assertEquals(world.expoCalls.length, 0, why);
      after();
    }
    assertEquals(pushLines(world).length, tries.length);
    // With every rule met again, the next reply is pushed.
    assertEquals((await send(world, reply(group, original, "One more reply."))).status, 200);
    await world.settleBackground();
    assertEquals(world.expoSent.length, 1);
  }),
);

Deno.test(
  "a refused or heavy reply is never saved, so it never reaches the push",
  flow(async (world, group, original) => {
    world.kindnessQueue.push(unkind());
    assertEquals(await (await send(world, reply(group, original, "Refused words."))).json(), { refused: true });
    world.screenQueue.push(screenHeavy());
    const heavy = (await (await send(world, reply(group, original, "Words for the screening."))).json()) as Row;
    assertEquals(heavy.heavy, true);
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
    assertEquals(pushLines(world), [], "no push line: nothing was published");
  }),
);

Deno.test(
  "a failing or silent Expo never fails the reply",
  flow(async (world, group, original) => {
    world.expoQueue.push({ kind: "network" });
    const response = await send(world, reply(group, original));
    assertEquals(response.status, 200);
    assert("post" in ((await response.json()) as Row));
    await world.settleBackground();
    assertEquals(pushLines(world).map((line) => [line.pushSent, line.pushFailed]), [[0, 1]]);
  }),
);
