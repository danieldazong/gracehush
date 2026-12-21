import { createAdmin } from "../_shared/admin.ts";
import { pushToMember } from "../_shared/groups/push.ts";
import { timing } from "../process-entry/gemini.ts";
import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { ReadingGroupRequest } from "../process-entry/contracts.ts";
import {
  hoursAgo,
  logLines,
  seedDiscoverable,
  seedMember,
  seedRequest,
  withDiscoverableOn,
} from "../_shared/groups/testing.ts";
import { handle } from "./handler.ts";

// The two pushes of prompt 50 (Decision 13), under prompt 48's rules: to the leader, "{name} asked to join {group}.", at most
// one an hour a group; to a welcomed person, "You’re in {group}.". Each names only the person and the group, never a
// description or anyone's other words, carries only its kind and the group in its data, and goes out behind the answer. A
// decline is never pushed, and a request that already waited is not pushed again.

const ME = "user_pusher_me";
const LEADER = "user_pusher_leader";
const OTHER = "user_pusher_other";
const THIRD = "user_pusher_third";

type Row = Record<string, unknown>;

function flow(work: (world: World) => Promise<void>) {
  return async () => {
    const world = installWorld();
    for (const user of [ME, OTHER, THIRD]) world.seedUser(user);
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
const ask = (group: Row, displayName = "Dana R.") => ({ action: "ask", groupId: group.id, displayName });
const tokenOf = (user: string) => `ExponentPushToken[pushtest-${user.slice(-5)}]`;
const giveToken = (world: World, user: string) =>
  world.pushTokens.push({
    token: tokenOf(user),
    user_id: user,
    platform: "ios",
    updated_at: world.now(),
    last_ticket_id: null,
    last_ticket_at: null,
  });
const pushLines = (world: World) => logLines(world).filter((line) => line.reason === "push");
const sentMessages = (world: World) => world.expoSent.map(({ ticket: _ticket, ...message }) => message);
const leaderRow = (world: World, group: Row) =>
  world.groupMembers.find((row) => row.group_id === group.id && row.user_id === group.leader_id)!;

Deno.test(
  "a request is pushed to the leader: the asker's name and the group's, the kind and the group in its data, never the " +
    "description",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, {
      name: "Evening readers",
      description: "Our quiet description words.",
    });
    giveToken(world, LEADER);
    assertEquals(await json(await send(world, ask(group, "Dana R."))), { ok: true });
    await world.settleBackground();
    assertEquals(sentMessages(world), [{
      to: tokenOf(LEADER),
      body: "Dana R. asked to join Evening readers.",
      sound: "default",
      threadId: group.id,
      data: { kind: "group_request", groupId: group.id },
    }]);
    const sent = JSON.stringify(world.expoCalls.map((call) => call.json));
    assert(!sent.includes("Our quiet description words."), "never the description");
    const lines = logLines(world);
    assertEquals(lines.length, 2);
    assertEquals(lines[1].requestId, lines[0].requestId);
    assertEquals([lines[1].reason, lines[1].groupAction, lines[1].pushSent], ["push", "ask", 1]);
  }),
);

Deno.test(
  "at most one request push an hour a group: none while another waiting request of the group is under an hour old",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    giveToken(world, LEADER);
    seedRequest(world, String(group.id), OTHER, { created_at: hoursAgo(0.5) });
    assertEquals(await json(await send(world, ask(group))), { ok: true });
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
    assertEquals(pushLines(world).map((line) => line.pushSent), [0]);

    // An hour on, or once the other request is answered, the next request is pushed.
    for (const row of world.groupRequests) row.created_at = hoursAgo(2);
    assertEquals(await json(await send(world, ask(group, "Third T."), THIRD)), { ok: true });
    await world.settleBackground();
    assertEquals(sentMessages(world).map((message) => message.body), ["Third T. asked to join Morning readers."]);
  }),
);

Deno.test(
  "nothing is pushed for a request that already waited, or to a leader who turned the group's notifications off",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER);
    giveToken(world, LEADER);
    seedRequest(world, String(group.id), ME, { created_at: hoursAgo(3) });
    assertEquals(await json(await send(world, ask(group))), { ok: true });
    await world.settleBackground();
    assertEquals(pushLines(world), [], "no push and no push line: nothing new waited");
    leaderRow(world, group).notifications_on = false;
    assertEquals(await json(await send(world, ask(group), OTHER)), { ok: true });
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
    assertEquals(pushLines(world).map((line) => line.pushSent), [0]);
  }),
);

Deno.test(
  "a welcome is pushed to the welcomed person: “You’re in {group}.”, opening the group; a decline never is",
  flow(async (world) => {
    const group = seedDiscoverable(world, ME, {
      name: "Evening readers",
      description: "Words that stay in the group.",
    });
    const welcomed = seedRequest(world, String(group.id), OTHER);
    const declined = seedRequest(world, String(group.id), THIRD);
    giveToken(world, OTHER);
    giveToken(world, THIRD);
    const welcome = { action: "answer", groupId: group.id, requestId: welcomed.id, welcome: true };
    assertEquals(await json(await send(world, welcome)), { ok: true });
    await world.settleBackground();
    assertEquals(sentMessages(world), [{
      to: tokenOf(OTHER),
      body: "You’re in Evening readers.",
      sound: "default",
      threadId: group.id,
      data: { kind: "group_welcome", groupId: group.id },
    }]);
    assertEquals(pushLines(world).map((line) => [line.groupAction, line.pushSent]), [["answer", 1]]);
    const decline = { action: "answer", groupId: group.id, requestId: declined.id, welcome: false };
    assertEquals(await json(await send(world, decline)), { ok: true });
    await world.settleBackground();
    assertEquals(world.expoSent.length, 1, "a decline is never pushed");
    assertEquals(pushLines(world).length, 1, "and leaves no push line");
    assert(!JSON.stringify(world.expoCalls.map((call) => call.json)).includes("Words that stay in the group."));
  }),
);

Deno.test(
  "a welcome is not pushed to a person whose notifications for the group are off from an earlier membership",
  flow(async (world) => {
    const group = seedDiscoverable(world, ME);
    seedMember(world, String(group.id), OTHER, { left_at: hoursAgo(48), notifications_on: false });
    const request = seedRequest(world, String(group.id), OTHER);
    giveToken(world, OTHER);
    const welcome = { action: "answer", groupId: group.id, requestId: request.id, welcome: true };
    assertEquals(await json(await send(world, welcome)), { ok: true });
    await world.settleBackground();
    assertEquals(world.expoCalls.length, 0);
    assertEquals(pushLines(world).map((line) => line.pushSent), [0]);
  }),
);

Deno.test(
  "a request push sends nothing across a block either way, to a member who is no longer only asking, or with no waiting " +
    "request",
  flow(async (world) => {
    const group = seedDiscoverable(world, LEADER, { name: "Evening readers" });
    giveToken(world, LEADER);
    seedRequest(world, String(group.id), ME, { display_name: "Dana R." });
    const push = { kind: "group_request" as const, groupId: String(group.id), from: ME, to: LEADER };
    const sent = async () => (await pushToMember(createAdmin(), push)).sent;

    block(world, LEADER, ME);
    assertEquals(await sent(), 0, "the leader blocked the asker");
    world.userBlocks.splice(0);
    block(world, ME, LEADER);
    assertEquals(await sent(), 0, "the asker blocked the leader");
    world.userBlocks.splice(0);
    const member = seedMember(world, String(group.id), ME);
    assertEquals(await sent(), 0, "the asker is in the group now");
    world.groupMembers.splice(world.groupMembers.indexOf(member), 1);
    const waiting = world.groupRequests.splice(0);
    assertEquals(await sent(), 0, "no request waits");
    world.groupRequests.push(...waiting);
    assertEquals(await sent(), 1);
    assertEquals(sentMessages(world).map((message) => message.body), ["Dana R. asked to join Evening readers."]);
  }),
);

function block(world: World, blocker: string, blocked: string): void {
  world.userBlocks.push({ blocker_id: blocker, blocked_id: blocked, blocked_name: "Someone", created_at: hoursAgo(1) });
}
