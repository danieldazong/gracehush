import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { ReadingGroupError, ReadingGroupRequest } from "../process-entry/contracts.ts";
import { blankLogLine } from "../_shared/log.ts";
import { MESSAGE_BY_CODE } from "../_shared/errors.ts";
import { daysFrom, hoursAgo, logLines, seedGroup, seedMember, TODAY, withGroupsOn } from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// reading-group (prompt 48): what a member shares and encouragement. The four switches apply at once; a fact is kept only while
// its switch is on and goes when it is turned off (Decision 6); encouragement is one of three fixed lines, once in 24 hours from
// one member to another, only to a member who welcomes it, never to yourself or across a block (Decision 8), and its push
// follows behind the answer (Decision 3) with a log line of its own. Each action is for a current member of the group.

const ME = "user_share_me";
const OTHER = "user_share_other";
const THIRD = "user_share_third";
const OTHER_TOKEN = "ExponentPushToken[sharetest-other]";

type Row = Record<string, unknown>;

function flow(work: (world: World, group: Row) => Promise<void>, options: { on?: boolean } = {}) {
  return async () => {
    const world = installWorld();
    const group = seedGroup(world, OTHER, { name: "Morning readers" });
    seedMember(world, String(group.id), ME, { display_name: "Dana R." });
    world.pushTokens.push({
      token: OTHER_TOKEN,
      user_id: OTHER,
      platform: "ios",
      updated_at: world.now(),
      last_ticket_id: null,
      last_ticket_at: null,
    });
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

const send = (world: World, body: ReadingGroupRequest | Record<string, unknown>, sub = ME) =>
  post(world, handle, body, { sub });
const json = async (response: Response) => (await response.json()) as Row;
const failure = async (response: Response) => ((await response.json()) as ReadingGroupError).error;
const memberOf = (world: World, group: Row, userId = ME) =>
  world.groupMembers.find((row) => row.group_id === group.id && row.user_id === userId)!;
const facts = (world: World, group: Row, userId = ME) => {
  const row = memberOf(world, group, userId);
  return [row.finished_on ?? null, row.days_read ?? null];
};
const encourage = (group: Row, recipientId = OTHER, line = "keep_going") => ({
  action: "encourage",
  groupId: group.id,
  recipientId,
  line,
});
const pushLines = (world: World) => logLines(world).filter((line) => line.reason === "push");

Deno.test(
  "sharing: a member's four switches; a new member's three sharing switches and notifications start on",
  flow(async (world, group) => {
    const response = await send(world, { action: "sharing", groupId: group.id });
    assertEquals(response.status, 200);
    assertEquals(await json(response), {
      shareFinishedDays: true,
      shareProgress: true,
      welcomeEncouragement: true,
      notificationsOn: true,
    });
  }),
);

Deno.test(
  "set-sharing: any switch applies at once, a fact goes with its switch, and the four come back",
  flow(async (world, group) => {
    Object.assign(memberOf(world, group), { finished_on: TODAY, days_read: 40 });
    const off = await send(world, { action: "set-sharing", groupId: group.id, shareFinishedDays: false });
    assertEquals(await json(off), {
      shareFinishedDays: false,
      shareProgress: true,
      welcomeEncouragement: true,
      notificationsOn: true,
    });
    assertEquals(facts(world, group), [null, 40], "the finished day went with its switch");
    const more = await send(world, {
      action: "set-sharing",
      groupId: group.id,
      shareProgress: false,
      welcomeEncouragement: false,
      notificationsOn: false,
    });
    assertEquals(await json(more), {
      shareFinishedDays: false,
      shareProgress: false,
      welcomeEncouragement: false,
      notificationsOn: false,
    });
    assertEquals(facts(world, group), [null, null], "the days read went with theirs");
    const back = await send(world, { action: "set-sharing", groupId: group.id, shareProgress: true });
    assertEquals((await json(back)).shareProgress, true);
    assertEquals(facts(world, group), [null, null], "turning a switch on shares nothing until the phone sends it");
  }),
);

Deno.test(
  "set-sharing: no switch, a switch that is not true or false, and another member's row are refused",
  flow(async (world, group) => {
    for (
      const body of [
        { action: "set-sharing", groupId: group.id },
        { action: "set-sharing", groupId: group.id, shareProgress: "no" },
        { action: "set-sharing", groupId: group.id, notificationsOn: null },
        { action: "set-sharing", groupId: "not-a-group" },
      ]
    ) {
      assertEquals((await failure(await send(world, body))).code, "INVALID_REQUEST", JSON.stringify(body));
    }
    // A field the function does not know changes nothing on anyone's row.
    await send(world, { action: "set-sharing", groupId: group.id, shareProgress: false, userId: OTHER });
    assertEquals(memberOf(world, group, OTHER).share_progress, true);
  }),
);

Deno.test(
  "progress: the facts whose switch is on are kept, the others ignored, and nothing is screened or counted",
  flow(async (world, group) => {
    const ok = await send(world, { action: "progress", groupId: group.id, finishedOn: TODAY, daysRead: 41 });
    assertEquals([ok.status, await json(ok)], [200, { ok: true }]);
    assertEquals(facts(world, group), [TODAY, 41]);
    assertEquals(world.callOrder, [], "no model call");

    Object.assign(memberOf(world, group), { share_finished_days: false, finished_on: null });
    await send(world, { action: "progress", groupId: group.id, finishedOn: TODAY, daysRead: 42 });
    assertEquals(facts(world, group), [null, 42], "a finished day is ignored while its switch is off");

    Object.assign(memberOf(world, group), { share_finished_days: true, share_progress: false, days_read: null });
    await send(world, { action: "progress", groupId: group.id, finishedOn: null, daysRead: 43 });
    assertEquals(facts(world, group), [null, null], "the days read are ignored while their switch is off");
    await send(world, { action: "progress", groupId: group.id, finishedOn: TODAY, daysRead: 43 });
    assertEquals(facts(world, group), [TODAY, null]);
  }),
);

Deno.test(
  "progress: a day after tomorrow, a day that is not one, a count below 0 or past the plan, and a missing field are refused",
  flow(async (world, group) => {
    const tomorrow = daysFrom(TODAY, 1);
    for (
      const [finishedOn, daysRead] of [
        [daysFrom(TODAY, 2), 1],
        ["2026-02-30", 1],
        ["today", 1],
        [TODAY, -1],
        [TODAY, 1.5],
        [TODAY, 366],
        [TODAY, "3"],
        [undefined, 3],
        [TODAY, undefined],
      ] as const
    ) {
      const response = await send(world, { action: "progress", groupId: group.id, finishedOn, daysRead });
      assertEquals((await failure(response)).code, "INVALID_REQUEST", `${finishedOn} ${daysRead}`);
    }
    assertEquals(facts(world, group), [null, null]);
    // Tomorrow is still today somewhere, and the plan's last day is a count it may have.
    await send(world, { action: "progress", groupId: group.id, finishedOn: tomorrow, daysRead: 365 });
    assertEquals(facts(world, group), [tomorrow, 365]);
  }),
);

Deno.test(
  "the four actions are for a current member, behind the switch and the bar",
  flow(async (world, group) => {
    const bodies = [
      { action: "sharing", groupId: group.id },
      { action: "set-sharing", groupId: group.id, shareProgress: false },
      { action: "progress", groupId: group.id, finishedOn: null, daysRead: 1 },
      encourage(group),
    ];
    for (const body of bodies) assertEquals((await failure(await send(world, body, THIRD))).code, "NOT_MEMBER");
    memberOf(world, group).left_at = hoursAgo(1);
    for (const body of bodies) assertEquals((await failure(await send(world, body))).code, "NOT_MEMBER");
    memberOf(world, group).left_at = null;

    Deno.env.delete("READING_GROUPS_ENABLED");
    for (const body of bodies) assertEquals((await failure(await send(world, body))).code, "GROUPS_OFF");
    Deno.env.set("READING_GROUPS_ENABLED", "true");
    world.users.find((row) => row.id === ME)!.groups_barred_at = hoursAgo(1);
    for (const body of bodies) assertEquals((await failure(await send(world, body))).code, "BARRED");
    assertEquals(world.encouragements.length, 0);
  }),
);

Deno.test(
  "encourage: the line is kept, and the receiver gets a push that names the sender, the group and the line, nothing else",
  flow(async (world, group) => {
    const response = await send(world, encourage(group, OTHER, "praying"));
    assertEquals([response.status, await json(response)], [200, { ok: true }]);
    assertEquals(world.encouragements.map((row) => [row.group_id, row.sender_id, row.recipient_id, row.line]), [
      [group.id, ME, OTHER, "praying"],
    ]);
    await world.settleBackground();
    assertEquals(world.expoSent.map(({ ticket: _ticket, ...message }) => message), [{
      to: OTHER_TOKEN,
      body: "Dana R. sent you encouragement: Praying for you today.",
      sound: "default",
      threadId: group.id,
      data: { kind: "group_encouragement", groupId: group.id },
    }]);
  }),
);

Deno.test(
  "encourage: once in 24 hours from one member to another (ENCOURAGED_RECENTLY), with its own message",
  flow(async (world, group) => {
    seedMember(world, String(group.id), THIRD);
    assertEquals((await send(world, encourage(group))).status, 200);
    const again = await send(world, encourage(group, OTHER, "together"));
    const error = await failure(again);
    assertEquals([again.status, error.code, error.message], [
      409,
      "ENCOURAGED_RECENTLY",
      "You’ve already encouraged them today.",
    ]);
    assertEquals(MESSAGE_BY_CODE.ENCOURAGED_RECENTLY, "You’ve already encouraged them today.");
    // Another member may still be encouraged, and so may the same one after a day.
    assertEquals((await send(world, encourage(group, THIRD))).status, 200);
    world.encouragements[0].sent_at = hoursAgo(25);
    assertEquals((await send(world, encourage(group))).status, 200);
    assertEquals(world.encouragements.length, 3);
  }),
);

Deno.test(
  "encourage: a member who turned it off is NOT_WELCOME; yourself, someone not in the group and a block are NOT_FOUND",
  flow(async (world, group) => {
    memberOf(world, group, OTHER).welcome_encouragement = false;
    const unwelcome = await failure(await send(world, encourage(group)));
    assertEquals([unwelcome.code, unwelcome.message], [
      "NOT_WELCOME",
      "They aren’t receiving encouragement right now.",
    ]);
    memberOf(world, group, OTHER).welcome_encouragement = true;

    assertEquals((await failure(await send(world, encourage(group, ME)))).code, "NOT_FOUND", "yourself");
    world.seedUser(THIRD);
    assertEquals((await failure(await send(world, encourage(group, THIRD)))).code, "NOT_FOUND", "never in it");
    seedMember(world, String(group.id), THIRD, { left_at: hoursAgo(2) });
    assertEquals((await failure(await send(world, encourage(group, THIRD)))).code, "NOT_FOUND", "gone from it");

    for (const [blocker, blocked] of [[ME, OTHER], [OTHER, ME]]) {
      world.userBlocks.splice(0, world.userBlocks.length, {
        blocker_id: blocker,
        blocked_id: blocked,
        blocked_name: "Reader",
        created_at: world.now(),
      });
      const blockedError = await failure(await send(world, encourage(group)));
      assertEquals(blockedError.code, "NOT_FOUND", `${blocker} blocked ${blocked}`);
      assertEquals(blockedError.message, MESSAGE_BY_CODE.NOT_FOUND, "a block reads as not found");
    }
    for (const line of ["", "hello", "Keep going. You’re doing well.", null]) {
      world.userBlocks.splice(0);
      assertEquals((await failure(await send(world, encourage(group, OTHER, line as string)))).code, "INVALID_REQUEST");
    }
    assertEquals(world.encouragements.length, 0);
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
  }),
);

Deno.test(
  "encourage: no push to a member who turned the group's notifications off, but the push line is still written",
  flow(async (world, group) => {
    memberOf(world, group, OTHER).notifications_on = false;
    assertEquals((await send(world, encourage(group))).status, 200);
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
    const lines = logLines(world);
    assertEquals(lines.length, 2);
    assertEquals(lines[1].requestId, lines[0].requestId);
    assertEquals(
      [lines[1].reason, lines[1].groupAction, lines[1].pushSent, lines[1].pushFailed, lines[1].pushRemoved],
      ["push", "encourage", 0, 0, 0],
    );
  }),
);

Deno.test(
  "encourage: a failing or silent Expo never fails it, and the push line counts what happened",
  flow(async (world, group) => {
    world.expoQueue.push({ kind: "hang" });
    const response = await send(world, encourage(group));
    assertEquals([response.status, await json(response)], [200, { ok: true }]);
    await world.settleBackground();
    const [line] = pushLines(world);
    assertEquals([line.pushSent, line.pushFailed, line.pushRemoved], [0, 1, 0]);
    assert(typeof line.pushMs === "number" && line.pushMs >= 0);

    world.encouragements.splice(0);
    world.expoUnregistered.add(OTHER_TOKEN);
    assertEquals((await send(world, encourage(group))).status, 200);
    await world.settleBackground();
    assertEquals(pushLines(world).map((row) => [row.pushSent, row.pushFailed, row.pushRemoved]), [[0, 1, 0], [
      0,
      1,
      1,
    ]]);
    assertEquals(world.pushTokens.length, 0, "a token Apple no longer knows is deleted");
  }),
);

Deno.test(
  "log: the action's line and the push line hold the allow-listed fields only: no token, name, group, line or id",
  flow(async (world, group) => {
    await send(world, { action: "set-sharing", groupId: group.id, shareProgress: false });
    await send(world, { action: "progress", groupId: group.id, finishedOn: TODAY, daysRead: 3 });
    await send(world, encourage(group, OTHER, "together"));
    await world.settleBackground();
    const lines = logLines(world);
    assertEquals(lines.map((line) => [line.groupAction, line.reason]), [
      ["set-sharing", null],
      ["progress", null],
      ["encourage", null],
      ["encourage", "push"],
    ]);
    assertEquals(
      Object.keys(lines[0]).sort(),
      Object.keys(blankLogLine({ requestId: "x", status: 200, groupAction: null, kindness: null, reportOutcome: null }))
        .sort(),
    );
    assertEquals(
      Object.keys(lines[3]).sort(),
      Object.keys(
        blankLogLine({
          requestId: "x",
          status: 200,
          groupAction: null,
          kindness: null,
          reportOutcome: null,
          pushSent: 0,
          pushFailed: 0,
          pushRemoved: 0,
          pushMs: 0,
        }),
      ).sort(),
    );
    const text = world.logs.join("\n");
    for (
      const secret of [
        OTHER_TOKEN,
        "sharetest-other",
        "Dana R.",
        "Morning readers",
        "together",
        "So glad",
        String(group.id),
        ME,
        OTHER,
        TODAY,
        String(world.expoSent[0].ticket),
      ]
    ) {
      assert(!text.includes(secret), secret);
    }
  }),
);
