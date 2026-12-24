import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { GroupPost, GroupPostError, GroupPostRequest } from "../process-entry/contracts.ts";
import { groupTiming } from "../_shared/groups/constants.ts";
import { blankLogLine } from "../_shared/log.ts";
import { screenTiming } from "../_shared/safety/screen.ts";
import {
  ageAccount,
  hoursAgo,
  kindnessDown,
  logLines,
  screenBlocked,
  screenDown,
  screenHeavy,
  screenUncertain,
  seedGroup,
  seedMember,
  seedPost,
  unkind,
  withGroupsOn,
} from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// group-post (prompt 47): what members share. A post is screened like an entry before anything else (Decision 8): a heavy post
// is answered { heavy, helpKind }, never saved, never counted, and meets no other check. Then the links rule, the day's limit and
// the kindness check (Decision 9); only then is it saved. Report, block and delete are the rest (Decisions 11, 12, 14).

const ME = "user_poster_me";
const OTHER = "user_poster_other";
const THIRD = "user_poster_third";
const FOURTH = "user_poster_fourth";

type Row = Record<string, unknown>;

function flow(work: (world: World, group: Row) => Promise<void>, options: { on?: boolean } = {}) {
  return async () => {
    const world = installWorld();
    const group = seedGroup(world, OTHER);
    seedMember(world, String(group.id), ME);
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
const lastLog = (world: World) => logLines(world).at(-1)!;
const share = (group: Row, body: string, fields: Row = {}) => ({
  action: "post",
  groupId: group.id,
  day: 12,
  body,
  ...fields,
});
const mine = (world: World) => world.groupPosts.filter((row) => row.user_id === ME);

Deno.test(
  "post: a kind post is screened, checked and saved, and comes back as the group will read it",
  flow(async (world, group) => {
    const response = await send(world, share(group, "  Genesis 24 reminded me that God guides ordinary errands.  "));
    assertEquals(response.status, 200);
    const saved = (await json(response)).post as GroupPost;
    assertEquals(world.callOrder, ["screening", "kindness"]);
    assertEquals(mine(world).length, 1);
    assertEquals(saved, {
      id: mine(world)[0].id,
      groupId: group.id,
      userId: ME,
      day: 12,
      parentId: null,
      body: "Genesis 24 reminded me that God guides ordinary errands.",
      createdAt: mine(world)[0].created_at,
    });
    const line = lastLog(world);
    assertEquals([line.groupAction, line.screen, line.kindness, line.status], ["post", "clear", "clear", 200]);
  }),
);

Deno.test(
  "post: the screening comes first: a heavy post with a link, over the day's limit, is answered heavy and nothing is counted",
  flow(async (world, group) => {
    for (let n = 0; n < 30; n += 1) seedPost(world, String(group.id), ME, { created_at: hoursAgo(1) });
    world.screenQueue.push(screenHeavy("abuse"));
    const response = await send(world, share(group, "Words with a link, example.com"));
    assertEquals(response.status, 200);
    assertEquals(await json(response), { heavy: true, helpKind: "abuse" });
    assertEquals(world.callOrder, ["screening"]);
    assertEquals(mine(world).length, 30, "nothing saved");
    const line = lastLog(world);
    assertEquals([line.screen, line.crisisSource, line.code, line.kindness], ["crisis", "model", null, null]);
  }),
);

Deno.test(
  'post: "uncertain" and a blocked screening are heavy, and save nothing',
  flow(async (world, group) => {
    world.screenQueue.push(screenUncertain(), screenBlocked());
    for (const source of ["uncertain", "blocked"]) {
      assertEquals(await json(await send(world, share(group, "Some words."))), { heavy: true, helpKind: "crisis" });
      assertEquals(lastLog(world).crisisSource, source);
    }
    assertEquals(mine(world).length, 0);
    assertEquals(world.kindnessCalls.length, 0);
  }),
);

Deno.test(
  "post: a screening that gives no answer publishes nothing",
  flow(async (world, group) => {
    world.screenQueue.push(...screenDown());
    const response = await send(world, share(group, "Some words."));
    assertEquals(response.status, 503);
    assertEquals(await failure(response), "AI_UNAVAILABLE");
    assertEquals([mine(world).length, world.kindnessCalls.length], [0, 0]);
    assertEquals(lastLog(world).screen, "failed");
  }),
);

// 2026-12-24 (the owner's yes): a person waits at the composer, so a model that does not answer hands over to the next attempt after 8
// seconds, not 20. An entry's screening keeps its own time, and no answer at all still publishes nothing (the test above).
Deno.test(
  "post: a check whose model never answers is asked again after the groups' own 8 seconds, and the post is saved",
  flow(async (world, group) => {
    assertEquals([groupTiming.screenAttemptMs, groupTiming.kindnessAttemptMs], [8_000, 8_000]);
    assertEquals(screenTiming.attemptTimeoutMs, 20_000, "an entry's own");
    const saved = { ...groupTiming };
    Object.assign(groupTiming, { screenAttemptMs: 30, kindnessAttemptMs: 30 });
    try {
      world.screenQueue.push({ kind: "hang" });
      world.kindnessQueue.push({ kind: "hang" });
      const started = Date.now();
      const response = await send(world, share(group, "Some words."));
      assertEquals([response.status, mine(world).length], [200, 1]);
      assertEquals(world.callOrder, ["screening", "screening", "kindness", "kindness"]);
      assert(Date.now() - started < 5_000, "neither check waited 20 seconds");
      assertEquals([lastLog(world).screen, lastLog(world).kindness, lastLog(world).screenAttempts], [
        "clear",
        "clear",
        2,
      ]);
    } finally {
      Object.assign(groupTiming, saved);
    }
  }),
);

Deno.test(
  "post: a link is refused after the screening and before the limit and the kindness check",
  flow(async (world, group) => {
    const response = await send(world, share(group, "Read more at www.example"));
    assertEquals(response.status, 422);
    assertEquals(await failure(response), "LINK");
    assertEquals(world.callOrder, ["screening"]);
    assertEquals(mine(world).length, 0);
  }),
);

Deno.test(
  "post: thirty posts in a day, replies included, then RATE_LIMITED before the kindness check; older ones do not count",
  flow(async (world, group) => {
    for (let n = 0; n < 29; n += 1) seedPost(world, String(group.id), ME, { created_at: hoursAgo(2) });
    seedPost(world, String(group.id), ME, { created_at: hoursAgo(30) });
    assertEquals((await send(world, share(group, "The thirtieth."))).status, 200);
    world.callOrder.length = 0;
    const response = await send(world, share(group, "The thirty-first."));
    assertEquals(response.status, 429);
    assertEquals(await failure(response), "RATE_LIMITED");
    assertEquals(world.callOrder, ["screening"]);
    assertEquals(mine(world).length, 31);
  }),
);

Deno.test(
  "post: a refused post and a failed kindness check save nothing",
  flow(async (world, group) => {
    world.kindnessQueue.push(unkind("attack"));
    assertEquals(await json(await send(world, share(group, "Some words."))), { refused: true });
    world.kindnessQueue.push(...kindnessDown());
    assertEquals(await failure(await send(world, share(group, "Some words."))), "AI_UNAVAILABLE");
    assertEquals(mine(world).length, 0);
    assertEquals(logLines(world).map((line) => line.kindness), ["refused", "failed"]);
  }),
);

Deno.test(
  "post: empty or too long words, a day the plan does not have, and a reply to a reply or to another day are bad requests",
  flow(async (world, group) => {
    const root = seedPost(world, String(group.id), OTHER, { day: 12 });
    const reply = seedPost(world, String(group.id), OTHER, { day: 12, parent_id: root.id });
    for (
      const body of [
        share(group, "   "),
        share(group, "x".repeat(1001)),
        share(group, "Words.", { day: 366 }),
        share(group, "Words.", { day: 0 }),
        share(group, "Words.", { parentId: reply.id }),
        share(group, "Words.", { day: 13, parentId: root.id }),
        share(group, "Words.", { parentId: "not-an-id" }),
      ]
    ) {
      assertEquals(await failure(await send(world, body)), "INVALID_REQUEST", JSON.stringify(body).slice(0, 60));
    }
    assertEquals(world.screenCalls.length, 0);
    const answer = (await json(await send(world, share(group, "Amen to that.", { parentId: root.id }))))
      .post as GroupPost;
    assertEquals(answer.parentId, root.id);
  }),
);

Deno.test(
  "post: someone not in the group, or no longer in it, is NOT_MEMBER before anything is screened",
  flow(async (world, group) => {
    assertEquals(await failure(await send(world, share(group, "Words."), THIRD)), "NOT_MEMBER");
    (world.groupMembers.find((row) => row.user_id === ME) as Row).left_at = hoursAgo(1);
    assertEquals(await failure(await send(world, share(group, "Words."))), "NOT_MEMBER");
    assertEquals(world.screenCalls.length, 0);
  }),
);

Deno.test(
  "post: GROUPS_OFF while the switch is off, and BARRED for a barred person, before anything is screened",
  flow(async (world, group) => {
    assertEquals(await failure(await send(world, share(group, "Words."))), "GROUPS_OFF");
    await withGroupsOn(async () => {
      (world.users.find((row) => row.id === ME) as Row).groups_barred_at = hoursAgo(1);
      assertEquals(await failure(await send(world, share(group, "Words."))), "BARRED");
    });
    assertEquals(world.screenCalls.length, 0);
  }, { on: false }),
);

Deno.test(
  "delete: a member deletes their own post with its replies, the leader any post, and no one else",
  flow(async (world, group) => {
    const own = seedPost(world, String(group.id), ME);
    seedPost(world, String(group.id), OTHER, { parent_id: own.id });
    const theirs = seedPost(world, String(group.id), OTHER);
    assertEquals(await failure(await send(world, { action: "delete", postId: theirs.id })), "NOT_FOUND");
    assertEquals(await json(await send(world, { action: "delete", postId: own.id })), { ok: true });
    assertEquals(world.groupPosts.map((row) => row.id), [theirs.id]);
    const again = seedPost(world, String(group.id), ME);
    assertEquals(await json(await send(world, { action: "delete", postId: again.id }, OTHER)), { ok: true });
    assertEquals(world.groupPosts.map((row) => row.id), [theirs.id]);
  }),
);

Deno.test(
  "report: answered by the database at once and the same answer whatever it was; two week-old members' reports hide a post " +
    "for everyone and strike its writer, a younger account's counts for nothing, and a second report by one person changes nothing",
  flow(async (world, group) => {
    seedMember(world, String(group.id), THIRD);
    seedMember(world, String(group.id), FOURTH);
    ageAccount(world, ME, 30);
    ageAccount(world, THIRD, 8);
    ageAccount(world, FOURTH, 2);
    const target = seedPost(world, String(group.id), OTHER);
    const report = (sub: string) =>
      send(world, { action: "report", groupId: group.id, postId: target.id, reason: "unkind" }, sub);
    assertEquals(await json(await report(ME)), { ok: true });
    assertEquals(lastLog(world).reportOutcome, "noted");
    assertEquals(await json(await report(ME)), { ok: true });
    assertEquals([lastLog(world).reportOutcome, world.groupReports.length], ["already", 1], "one report per person");
    assertEquals(await json(await report(FOURTH)), { ok: true });
    assertEquals(
      [lastLog(world).reportOutcome, target.hidden_at],
      ["noted", null],
      "a two-day-old account counts for nothing",
    );
    assertEquals(await json(await report(THIRD)), { ok: true });
    assertEquals(lastLog(world).reportOutcome, "post_removed");
    assert(target.hidden_at !== null, "the second week-old member's report hides it for everyone");
    assertEquals(
      world.groupReports.map((row) => [row.reporter_id, row.resolution, row.resolved_at !== null]),
      [[ME, "noted", true], [FOURTH, "noted", true], [THIRD, "post_removed", true]],
    );
    const writer = world.users.find((row) => row.id === OTHER)!;
    assertEquals(
      [writer.groups_upheld_at !== null, writer.groups_upheld_group, writer.groups_barred_at],
      [true, group.id, null],
      "the writer's first strike",
    );

    const member = await send(world, { action: "report", groupId: group.id, userId: OTHER, reason: "worried" });
    assertEquals(await json(member), { ok: true });
    assertEquals([world.groupReports.at(-1)!.reported_user_id, lastLog(world).reportOutcome], [OTHER, "noted"]);

    const elsewhere = seedGroup(world, THIRD);
    const foreign = seedPost(world, String(elsewhere.id), THIRD);
    const reports = world.groupReports.length;
    assertEquals(
      await json(await send(world, { action: "report", groupId: group.id, postId: foreign.id, reason: "spam" })),
      { ok: true },
    );
    assertEquals(
      [world.groupReports.length, lastLog(world).reportOutcome],
      [reports, null],
      "a post of another group is not recorded, and the answer is the same",
    );
    const mine = seedPost(world, String(group.id), ME);
    assertEquals(
      await json(await send(world, { action: "report", groupId: group.id, postId: mine.id, reason: "spam" })),
      { ok: true },
    );
    assertEquals(world.groupReports.length, reports, "the person's own post is not recorded");
    assertEquals(
      await failure(await send(world, { action: "report", groupId: group.id, postId: target.id, reason: "rude" })),
      "INVALID_REQUEST",
    );
    assertEquals(await failure(await report("user_not_in_it")), "NOT_MEMBER");
    assertEquals(world.screenCalls.length + world.kindnessCalls.length, 0, "a report asks no model");
  }),
);

Deno.test(
  "block: recorded with the name the person has in the group, once; never oneself, never someone not in the group",
  flow(async (world, group) => {
    assertEquals(await json(await send(world, { action: "block", groupId: group.id, userId: OTHER })), { ok: true });
    assertEquals(await json(await send(world, { action: "block", groupId: group.id, userId: OTHER })), { ok: true });
    assertEquals(world.userBlocks.map((row) => [row.blocker_id, row.blocked_id, row.blocked_name]), [
      [ME, OTHER, `Reader ${OTHER.slice(-4)}`],
    ]);
    assertEquals(
      await failure(await send(world, { action: "block", groupId: group.id, userId: ME })),
      "INVALID_REQUEST",
    );
    assertEquals(await failure(await send(world, { action: "block", groupId: group.id, userId: THIRD })), "NOT_FOUND");
    assertEquals(await failure(await send(world, { action: "unblock", userId: OTHER })), "INVALID_REQUEST");
  }),
);

Deno.test(
  "log: a heavy post leaves the screening's one word and its source, and nothing of the post, the group or the help line",
  flow(async (world, group) => {
    world.screenQueue.push(screenHeavy("harm_others"));
    const words = "These words stay with the person who wrote them.";
    await send(world, share(group, words));
    const line = lastLog(world);
    assertEquals(
      Object.keys(line).sort(),
      Object.keys(blankLogLine({ requestId: "x", status: 200, groupAction: null, kindness: null, reportOutcome: null }))
        .sort(),
    );
    assertEquals([line.groupAction, line.screen, line.crisisSource], ["post", "crisis", "model"]);
    const text = world.logs.join("\n");
    for (const secret of [words, "harm_others", String(group.id), ME]) assert(!text.includes(secret), secret);
  }),
);
