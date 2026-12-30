import {
  geminiError,
  geminiOk,
  GROUP_LISTING_DEFAULTS,
  NEW_MEMBER_SHARING,
  screenOutput,
  type World,
} from "../../process-entry/testing/fakes.ts";

// Seeds and replies for the reading groups' tests (prompt 47). Every word here is made up, and no test writes anything heavy:
// a heavy moment is the screening's reply, queued by the test, never the words of a post.

type Row = Record<string, unknown>;

export const TODAY = new Date().toISOString().slice(0, 10);
export const THIS_YEAR = Number(TODAY.slice(0, 4));

export function daysFrom(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

let codes = 0;
// A fresh, valid invitation code for a seeded group.
export function seedCode(): string {
  codes += 1;
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let n = codes;
  let code = "";
  for (let index = 0; index < 8; index += 1) {
    code += alphabet[n % alphabet.length];
    n = Math.floor(n / alphabet.length);
  }
  return code;
}

export function seedGroup(world: World, leaderId: string, fields: Row = {}): Row {
  world.seedUser(leaderId);
  const group: Row = {
    id: crypto.randomUUID(),
    name: "Morning readers",
    plan_id: "traditional-order",
    starts_on: `${THIS_YEAR}-01-01`,
    leader_id: leaderId,
    invite_code: seedCode(),
    created_at: hoursAgo(48),
    ...GROUP_LISTING_DEFAULTS,
    ...fields,
  };
  world.groups.push(group);
  seedMember(world, String(group.id), leaderId, { joined_at: group.created_at });
  return group;
}

// Prompt 50: a person's account made `days` ago (Decision 5 counts a leader's from users_profile.created_at).
export function ageAccount(world: World, userId: string, days: number): void {
  world.seedUser(userId);
  (world.users.find((row) => row.id === userId) as Row).created_at = new Date(Date.now() - days * 86_400_000)
    .toISOString();
}

// A discoverable group ("Request to join" unless the fields say otherwise) whose leader may list it: an account 30 days old.
export function seedDiscoverable(world: World, leaderId: string, fields: Row = {}): Row {
  const group = seedGroup(world, leaderId, { visibility: "discoverable", join_rule: "request", ...fields });
  ageAccount(world, leaderId, 30);
  return group;
}

// A person's request to join a group: waiting, made an hour ago, unless the fields say otherwise.
export function seedRequest(world: World, groupId: string, userId: string, fields: Row = {}): Row {
  world.seedUser(userId);
  const request: Row = {
    id: crypto.randomUUID(),
    group_id: groupId,
    user_id: userId,
    display_name: `Asker ${userId.slice(-4)}`,
    picture_url: null,
    created_at: hoursAgo(1),
    decided_at: null,
    decision: null,
    ...fields,
  };
  world.groupRequests.push(request);
  return request;
}

export function seedMember(world: World, groupId: string, userId: string, fields: Row = {}): Row {
  world.seedUser(userId);
  const member: Row = {
    group_id: groupId,
    user_id: userId,
    display_name: `Reader ${userId.slice(-4)}`,
    picture_url: null,
    joined_at: world.now(),
    left_at: null,
    removed_at: null,
    ...NEW_MEMBER_SHARING,
    ...fields,
  };
  world.groupMembers.push(member);
  return member;
}

export function seedJourney(world: World, userId: string, fields: Row = {}): Row {
  world.seedUser(userId);
  const journey: Row = {
    id: crypto.randomUUID(),
    user_id: userId,
    plan_id: "traditional-order",
    starts_on: `${THIS_YEAR}-01-01`,
    created_at: world.now(),
    finished_at: null,
    group_id: null,
    year_one: null,
    // As the database's trigger gives it: the start of the group the journey is seeded with.
    day_one: world.groups.find((group) => group.id === fields.group_id)?.starts_on ?? null,
    ...fields,
  };
  world.journeys.push(journey);
  return journey;
}

export function seedPost(world: World, groupId: string, userId: string, fields: Row = {}): Row {
  const post: Row = {
    id: crypto.randomUUID(),
    group_id: groupId,
    user_id: userId,
    day: 10,
    parent_id: null,
    body: "A kind word about the day.",
    created_at: world.now(),
    hidden_at: null,
    ...fields,
  };
  world.groupPosts.push(post);
  // The migration's trigger (prompt 50): a published post moves its group's last post forward.
  const group = world.groups.find((row) => row.id === groupId);
  if (group && String(group.last_post_at ?? "") < String(post.created_at)) group.last_post_at = post.created_at;
  return post;
}

// Prompt 50c: a post that waits for the group's leader, written an hour ago unless the fields say otherwise.
export function seedWaiting(world: World, groupId: string, userId: string, fields: Row = {}): Row {
  const waiting: Row = {
    id: crypto.randomUUID(),
    group_id: groupId,
    user_id: userId,
    day: 10,
    parent_id: null,
    body: "A thought that waits.",
    created_at: hoursAgo(1),
    declined_at: null,
    ...fields,
  };
  world.groupWaiting.push(waiting);
  return waiting;
}

// The screening's replies (the words never matter: the reply decides).
export const screenHeavy = (help = "crisis") =>
  geminiOk(screenOutput({ risk: "crisis", categories: ["self_harm"], help_line: help }));
export const screenUncertain = () => geminiOk(screenOutput({ risk: "uncertain", categories: ["suicide"] }));
export const screenBlocked = () =>
  geminiError(400, { error: { code: "prohibited_content", message: "Input blocked: x" } });
export const screenDown = () => [geminiError(503), geminiError(503), geminiError(503), geminiError(503)];

// The kindness check's replies.
export const unkind = (reason = "harassment") => geminiOk({ allowed: false, reason });
export const kindnessDown = () => [geminiError(503), geminiError(503)];

export function withGroupsOn<T>(work: () => Promise<T>): Promise<T> {
  Deno.env.set("READING_GROUPS_ENABLED", "true");
  return work().finally(() => Deno.env.delete("READING_GROUPS_ENABLED"));
}

// Prompt 50: both switches on (discoverable groups exist only while both are).
export function withDiscoverableOn<T>(work: () => Promise<T>): Promise<T> {
  Deno.env.set("DISCOVERABLE_GROUPS_ENABLED", "true");
  return withGroupsOn(work).finally(() => Deno.env.delete("DISCOVERABLE_GROUPS_ENABLED"));
}

// Every log line the function wrote, parsed.
export const logLines = (world: World) => world.logs.map((line) => JSON.parse(line) as Row);
