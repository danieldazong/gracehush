import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { GroupPost, GroupPostError, GroupPostRequest } from "../process-entry/contracts.ts";
import {
  hoursAgo,
  logLines,
  screenBlocked,
  screenDown,
  screenHeavy,
  screenUncertain,
  seedGroup,
  seedMember,
  seedPost,
  seedWaiting,
  unkind,
  withGroupsOn,
} from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// group-post (prompt 50c): a leader may read posts before the group does. GraceHush's own checks come first and stay the same: only
// a post that passed them all waits, so a leader never sees or learns of a heavy or refused one. A member's post waits and says
// so; the leader's own shows at once. The leader's answer is the database's, in one transaction; an approved reply is told to the
// writer of the post it answers then, and the leader is told of a post that waits at most once an hour. The database's own rules
// are proven in supabase/tests/rls_selftest.sql (checks 189 to 196). No test writes anything heavy: the screening's reply decides.

const LEADER = "user_approval_leader";
const ME = "user_approval_me";
const OTHER = "user_approval_other";
const LEADER_TOKEN = "ExponentPushToken[approval-leader]";
const OTHER_TOKEN = "ExponentPushToken[approval-other]";
const WORDS = "Genesis 24 reminded me that God guides ordinary errands.";

type Row = Record<string, unknown>;

function flow(work: (world: World, group: Row) => Promise<void>, options: { on?: boolean } = {}) {
  return async () => {
    const world = installWorld();
    const group = seedGroup(world, LEADER, { name: "Evening readers", approve_posts: true });
    seedMember(world, String(group.id), ME, { display_name: "Sam K." });
    seedMember(world, String(group.id), OTHER, { display_name: "Ruth B." });
    for (const [token, user] of [[LEADER_TOKEN, LEADER], [OTHER_TOKEN, OTHER]]) {
      world.pushTokens.push({
        token,
        user_id: user,
        platform: "ios",
        updated_at: world.now(),
        last_ticket_id: null,
        last_ticket_at: null,
      });
    }
    const saved = { ...timing };
    timing.retryBackoffMs = 1;
    try {
      if (options.on === false) await work(world, group);
      else await withGroupsOn(() => work(world, group));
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
const json = async (response: Response) => (await response.json()) as Row;
const failure = async (response: Response) => ((await response.json()) as GroupPostError).error.code;
const share = (group: Row, body = WORDS, fields: Row = {}) => ({
  action: "post",
  groupId: group.id,
  day: 12,
  body,
  ...fields,
});
const answerOf = (world: World, postId: unknown, approve: unknown, sub = LEADER) =>
  send(world, { action: "answer-post", postId, approve }, sub);
// What went out as pushes: to which phone, the words and the data.
const told = (world: World) => world.expoSent.map(({ to, body, data }) => ({ to, body, data }));
const WAITING_PUSH = (group: Row) => ({
  to: LEADER_TOKEN,
  body: "A post is waiting for you in Evening readers.",
  data: { kind: "group_waiting", groupId: group.id },
});

// ---- a post that waits ------------------------------------------------------------------------------------------------

Deno.test(
  "a member's post that passed every check waits: the answer says so, it is in no thread, and its leader alone is told, with no name and no words",
  flow(async (world, group) => {
    const response = await send(world, share(group, `  ${WORDS}  `));
    assertEquals(response.status, 200);
    const answer = await json(response);
    assertEquals(world.callOrder, ["screening", "kindness"], "GraceHush's checks, both, as for every post");
    assertEquals([world.groupPosts.length, world.groupWaiting.length], [0, 1]);
    const row = world.groupWaiting[0];
    assertEquals([row.group_id, row.user_id, row.day, row.parent_id, row.body, row.declined_at], [
      group.id,
      ME,
      12,
      null,
      WORDS,
      null,
    ]);
    const saved: GroupPost = {
      id: String(row.id),
      groupId: String(group.id),
      userId: ME,
      day: 12,
      parentId: null,
      body: WORDS,
      createdAt: String(row.created_at),
    };
    assertEquals(
      answer,
      { post: saved, waiting: true },
      "the post as an older app reads it, and the new word beside it",
    );
    await world.settleBackground();
    assertEquals(told(world), [WAITING_PUSH(group)]);
    assert(!JSON.stringify(world.expoCalls.map((call) => call.json)).includes("Sam K."), "never who wrote it");
    assertEquals(group.last_post_at, null, "it does not move the group in Find");
  }),
);

Deno.test(
  "a reply waits like a post, and the writer of the post it answers is told nothing yet",
  flow(async (world, group) => {
    const original = seedPost(world, String(group.id), OTHER, { day: 12 });
    const answer = await json(await send(world, share(group, "Thank you for this.", { parentId: original.id })));
    assertEquals(answer.waiting, true);
    assertEquals([world.groupPosts.length, world.groupWaiting[0].parent_id], [1, original.id]);
    await world.settleBackground();
    assertEquals(told(world), [WAITING_PUSH(group)]);
  }),
);

Deno.test(
  "a heavy post is answered to its writer alone, exactly as without the switch: it waits nowhere, and the leader neither sees it nor learns of it",
  flow(async (world, group) => {
    world.screenQueue.push(screenHeavy("abuse"), screenUncertain(), screenBlocked());
    for (const helpKind of ["abuse", "crisis", "crisis"]) {
      assertEquals(await json(await send(world, share(group, "Some words."))), { heavy: true, helpKind });
    }
    assertEquals([world.groupPosts.length, world.groupWaiting.length, world.kindnessCalls.length], [0, 0, 0]);
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0, "nothing goes to the leader's phone");
    for (const line of logLines(world)) assertEquals([line.groupAction, line.screen], ["post", "crisis"]);
  }),
);

Deno.test(
  "a screening with no answer, a link and unkind words wait nowhere either, and are answered as today",
  flow(async (world, group) => {
    world.screenQueue.push(...screenDown());
    assertEquals(await failure(await send(world, share(group))), "AI_UNAVAILABLE");
    assertEquals(await failure(await send(world, share(group, "Read more at www.example"))), "LINK");
    world.kindnessQueue.push(unkind("attack"));
    assertEquals(await json(await send(world, share(group))), { refused: true });
    await world.settleBackground();
    assertEquals([world.groupPosts.length, world.groupWaiting.length, world.expoCalls.length], [0, 0, 0]);
  }),
);

Deno.test(
  "the leader's own post shows at once, and so does everyone's while the switch is off, with no word about waiting",
  flow(async (world, group) => {
    const own = await json(await send(world, share(group), LEADER));
    assertEquals(Object.keys(own), ["post"]);
    group.approve_posts = false;
    const theirs = await json(await send(world, share(group)));
    assertEquals(Object.keys(theirs), ["post"]);
    assertEquals([world.groupPosts.length, world.groupWaiting.length], [2, 0]);
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
  }),
);

// The checks take some seconds: the switch counts as it stands when the post is saved, not when it was sent.
Deno.test(
  "the switch turned on while a post was being checked holds it, and turned off lets it through",
  flow(async (world, group) => {
    const readsOf = (values: boolean[]) => {
      Object.defineProperty(group, "approve_posts", {
        configurable: true,
        enumerable: true,
        get: () => (values.length > 1 ? values.shift() : values[0]),
        set: () => undefined,
      });
    };
    readsOf([false, true]);
    assertEquals((await json(await send(world, share(group)))).waiting, true);
    readsOf([true, false]);
    assertEquals((await json(await send(world, share(group)))).waiting, undefined);
    assertEquals([world.groupPosts.length, world.groupWaiting.length], [1, 1]);
  }),
);

Deno.test(
  "the day's limit counts the posts that show and the ones that wait or were declined, and is met before the kindness check",
  flow(async (world, group) => {
    for (let n = 0; n < 27; n += 1) seedPost(world, String(group.id), ME, { created_at: hoursAgo(2) });
    seedWaiting(world, String(group.id), ME);
    seedWaiting(world, String(group.id), ME, { declined_at: world.now() });
    seedWaiting(world, String(group.id), ME, { created_at: hoursAgo(30) });
    seedWaiting(world, String(group.id), OTHER);
    assertEquals((await send(world, share(group, "The thirtieth."))).status, 200);
    world.callOrder.length = 0;
    const response = await send(world, share(group, "The thirty-first."));
    assertEquals([response.status, await failure(response)], [429, "RATE_LIMITED"]);
    assertEquals(world.callOrder, ["screening"]);
  }),
);

// ---- the leader's phone -----------------------------------------------------------------------------------------------

Deno.test(
  "the leader is told at most once an hour while posts wait, again after an hour, and at once when they had answered the others",
  flow(async (world, group) => {
    await send(world, share(group, "The first."));
    await world.settleBackground();
    await send(world, share(group, "The second."), OTHER);
    await world.settleBackground();
    assertEquals(told(world).length, 1, "the first one's push already told them");

    // The first two began to wait more than an hour ago.
    for (const row of world.groupWaiting) row.created_at = hoursAgo(1.1);
    await send(world, share(group, "The third."));
    await world.settleBackground();
    assertEquals(told(world).length, 2);

    // All answered (one yes, the others no): the next one is news, however soon it comes, so none is forgotten.
    const ids = world.groupWaiting.map((row) => row.id);
    for (const [index, id] of ids.entries()) await answerOf(world, id, index === 0);
    await send(world, share(group, "The fourth."));
    await world.settleBackground();
    assertEquals(told(world), [WAITING_PUSH(group), WAITING_PUSH(group), WAITING_PUSH(group)]);
  }),
);

Deno.test(
  "another group's waiting post does not keep the leader from being told",
  flow(async (world, group) => {
    const second = seedGroup(world, LEADER, { name: "Morning readers", approve_posts: true });
    seedWaiting(world, String(second.id), LEADER, { created_at: hoursAgo(0.1) });
    await send(world, share(group));
    await world.settleBackground();
    assertEquals(told(world), [WAITING_PUSH(group)]);
  }),
);

Deno.test(
  "nothing is pushed to a leader who turned the group's notifications off, or across a block either way, and the post waits all the same",
  flow(async (world, group) => {
    const leaderRow = world.groupMembers.find((row) => row.user_id === LEADER)!;
    leaderRow.notifications_on = false;
    assertEquals((await json(await send(world, share(group)))).waiting, true);
    leaderRow.notifications_on = true;
    for (const [blocker, blocked] of [[LEADER, ME], [ME, LEADER]]) {
      world.groupWaiting.length = 0;
      world.userBlocks.splice(0, 1, { blocker_id: blocker, blocked_id: blocked, blocked_name: "X" });
      assertEquals((await json(await send(world, share(group)))).waiting, true);
    }
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
  }),
);

// ---- the leader's answer ----------------------------------------------------------------------------------------------

Deno.test(
  "approve: the post joins its day under its own id with the time of the yes, and waits no more; a second answer finds nothing",
  flow(async (world, group) => {
    const waiting = seedWaiting(world, String(group.id), ME, { day: 12, body: WORDS, created_at: hoursAgo(50) });
    const response = await answerOf(world, waiting.id, true);
    assertEquals([response.status, await json(response)], [200, { state: "approved" }]);
    assertEquals(world.groupWaiting.length, 0);
    const [shown] = world.groupPosts;
    assertEquals([shown.id, shown.user_id, shown.day, shown.body], [waiting.id, ME, 12, WORDS]);
    assert(Date.parse(String(shown.created_at)) > Date.now() - 60_000, "the day's newest post");
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0, "it was checked when it was written");
    const again = await answerOf(world, waiting.id, true);
    assertEquals([again.status, await failure(again), world.groupPosts.length], [404, "NOT_FOUND", 1]);
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0, "the writer finds out in the group, not by a push");
  }),
);

Deno.test(
  "decline: nobody else ever sees it, no strike and no push, and it cannot be approved later",
  flow(async (world, group) => {
    const waiting = seedWaiting(world, String(group.id), ME);
    assertEquals(await json(await answerOf(world, waiting.id, false)), { state: "declined" });
    assertEquals([world.groupPosts.length, world.groupWaiting.length], [0, 1]);
    assert(waiting.declined_at !== null);
    assertEquals(await failure(await answerOf(world, waiting.id, true)), "NOT_FOUND");
    const writer = world.users.find((row) => row.id === ME)!;
    assertEquals([writer.groups_upheld_at ?? null, world.groupReports.length], [null, 0]);
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
  }),
);

Deno.test(
  "an approved reply is told to the writer of the post it answers, from its own writer; never to the leader who approved it, nor to its writer",
  flow(async (world, group) => {
    const theirs = seedPost(world, String(group.id), OTHER, { day: 12 });
    const leaders = seedPost(world, String(group.id), LEADER, { day: 12 });
    const own = seedPost(world, String(group.id), ME, { day: 12 });
    for (const parent of [leaders, own, theirs]) {
      const reply = seedWaiting(world, String(group.id), ME, { day: 12, parent_id: parent.id });
      assertEquals(await json(await answerOf(world, reply.id, true)), { state: "approved" });
      await world.settleBackground();
    }
    assertEquals(told(world), [{
      to: OTHER_TOKEN,
      body: "Sam K. replied to your post in Evening readers.",
      data: { kind: "group_reply", groupId: group.id, day: 12 },
    }]);
  }),
);

Deno.test(
  "a declined reply tells nobody",
  flow(async (world, group) => {
    const theirs = seedPost(world, String(group.id), OTHER, { day: 12 });
    const reply = seedWaiting(world, String(group.id), ME, { day: 12, parent_id: theirs.id });
    assertEquals(await json(await answerOf(world, reply.id, false)), { state: "declined" });
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
  }),
);

Deno.test(
  "nobody but the group's leader answers: not the writer, a member, a stranger or another group's leader; nor after 7 days, or across a block",
  flow(async (world, group) => {
    const elsewhere = "user_approval_elsewhere";
    seedGroup(world, elsewhere, { approve_posts: true });
    const waiting = seedWaiting(world, String(group.id), ME);
    for (const sub of [ME, OTHER, elsewhere, "user_approval_stranger"]) {
      const response = await answerOf(world, waiting.id, true, sub);
      assertEquals([response.status, await failure(response)], [404, "NOT_FOUND"], sub);
    }
    waiting.created_at = hoursAgo(7 * 24 + 1);
    assertEquals(await failure(await answerOf(world, waiting.id, true)), "NOT_FOUND");
    waiting.created_at = hoursAgo(1);
    world.userBlocks.push({ blocker_id: ME, blocked_id: LEADER, blocked_name: "L" });
    assertEquals(await failure(await answerOf(world, waiting.id, true)), "NOT_FOUND");
    assertEquals([world.groupPosts.length, waiting.declined_at], [0, null]);
    assertEquals(await failure(await answerOf(world, crypto.randomUUID(), true)), "NOT_FOUND");
  }),
);

Deno.test(
  "answer-post: a body without a yes or a no, or with no post, is a bad request; a database that fails changes nothing and is an error of ours",
  flow(async (world, group) => {
    const waiting = seedWaiting(world, String(group.id), ME);
    for (const approve of [undefined, null, "true", 1]) {
      assertEquals(await failure(await answerOf(world, waiting.id, approve)), "INVALID_REQUEST", String(approve));
    }
    assertEquals(await failure(await answerOf(world, "not-an-id", true)), "INVALID_REQUEST");
    world.fail.groupRpc = 1;
    const response = await answerOf(world, waiting.id, true);
    assertEquals([response.status, await failure(response)], [500, "INTERNAL"]);
    assertEquals([world.groupPosts.length, world.groupWaiting.length], [0, 1]);
  }),
);

Deno.test("answer-post: closed while groups are closed, and to a person GraceHush barred", async () => {
  await flow(async (world, group) => {
    const waiting = seedWaiting(world, String(group.id), ME);
    assertEquals(await failure(await answerOf(world, waiting.id, true)), "GROUPS_OFF");
    await withGroupsOn(async () => {
      world.users.find((row) => row.id === LEADER)!.groups_barred_at = world.now();
      assertEquals(await failure(await answerOf(world, waiting.id, true)), "BARRED");
    });
    assertEquals([world.groupPosts.length, world.groupWaiting.length], [0, 1]);
  }, { on: false })();
});

// ---- the writer -------------------------------------------------------------------------------------------------------

Deno.test(
  "delete: the writer takes back their own post, waiting or declined; nobody else can, the leader included",
  flow(async (world, group) => {
    const waiting = seedWaiting(world, String(group.id), ME);
    const declined = seedWaiting(world, String(group.id), ME, { declined_at: world.now() });
    for (const sub of [LEADER, OTHER]) {
      const response = await send(world, { action: "delete", postId: waiting.id }, sub);
      assertEquals([response.status, await failure(response)], [404, "NOT_FOUND"], sub);
    }
    assertEquals(world.groupWaiting.length, 2);
    for (const row of [waiting, declined]) {
      assertEquals(await json(await send(world, { action: "delete", postId: row.id })), { ok: true });
    }
    assertEquals(world.groupWaiting.length, 0);
    assertEquals(await failure(await send(world, { action: "delete", postId: waiting.id })), "NOT_FOUND");
  }),
);

Deno.test(
  "the log says which action it was and how the checks went, and never a word of a post, a name or an id",
  flow(async (world, group) => {
    await send(world, share(group));
    await answerOf(world, world.groupWaiting[0].id, true);
    await world.settleBackground();
    const lines = logLines(world);
    assertEquals(
      lines.map((line) => [line.groupAction, line.status, line.reason]),
      [["post", 200, null], ["post", 200, "push"], ["answer-post", 200, null]],
    );
    const said = world.logs.join("\n");
    for (
      const secret of [
        WORDS,
        "Genesis",
        "Sam K.",
        "Evening readers",
        String(group.id),
        String(world.groupPosts[0].id),
        ME,
        LEADER,
      ]
    ) {
      assert(!said.includes(secret), "a log line says too much");
    }
  }),
);
