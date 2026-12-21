import type { SupabaseClient } from "@supabase/supabase-js";

import { AppError } from "../_shared/errors.ts";
import { DAY_MS, GROUP_LIMITS, GROUP_TEXT, LISTING } from "../_shared/groups/constants.ts";
import { hasLink } from "../_shared/groups/links.ts";
import { pushBehind } from "../_shared/groups/push.ts";
import {
  type Body,
  type GroupContext,
  screenAndCheck,
  textField,
  timedDb,
  uuidField,
} from "../_shared/groups/request.ts";
import { readGroup, refuseDiscoverableClosed, windowStart } from "../_shared/groups/store.ts";
import { dayWindow } from "../_shared/limits/weekly.ts";
import type {
  DiscoverableJoinRule,
  FoundGroup,
  GroupFindArrangement,
  GroupJoinRequest,
} from "../process-entry/contracts.ts";
import {
  admit,
  countCurrentMembers,
  given,
  joinRule,
  listingField,
  ok,
  pictureOrNone,
  previewOf,
  readGroupJourney,
  readLedGroup,
  readOpenJourneys,
  refuseUnlisted,
  requestState,
  todayField,
  word,
} from "./common.ts";
import { refusalFor, ruleRefusal } from "./words.ts";

// reading-group (prompt 50): groups anyone can find. Every action here passes both switches (GROUPS_OFF), then the bar
// (BARRED), after its fields are checked.
//
// A stranger comes to a group by its id through reading_group_door, which answers one word: a closed door ('closed' for no such
// group, a private one, an open report, a block either way with its leader, a leader who may not list it; 'removed'; 'declined'
// within 30 days of a decline) is one refusal, NOT_TAKING_MEMBERS, so nobody learns which. A member always comes in. `find`
// lists what a stranger may see of a group and nothing else (Decision 3), and its words go to the database alone: never to a
// model or a log. `ask` screens the name the person asks with, then checks what a join checks, so a person who could not join
// learns why at once; `answer` is the leader's, and a welcome joins the person on their own day. A request reaches the leader,
// and a welcome the person, by a push behind the answer (a decline never does).

const DOOR_WORDS = ["closed", "removed", "member", "declined", "open"] as const;
type Door = typeof DOOR_WORDS[number];

const ARRANGEMENTS: readonly GroupFindArrangement[] = ["traditional", "chronological", "balanced"];

// The most waiting requests a leader is shown at once (the oldest first).
const REQUESTS_SHOWN = 100;

type FoundRow = {
  group_id: string;
  name: string;
  plan_id: string;
  members: number;
  leader_name: string;
  description: string | null;
  join_rule: DiscoverableJoinRule;
  member: boolean;
};

type RequestRow = { id: string; user_id: string; display_name: string; picture_url: string | null; created_at: string };

const notTaking = (why: string) => new AppError("NOT_TAKING_MEMBERS", why);

async function readDoor(admin: SupabaseClient, context: GroupContext, me: string, groupId: string): Promise<Door> {
  const said = await word(admin, context, "reading_group_door", { p_user: me, p_group: groupId });
  const door = DOOR_WORDS.find((known) => known === said);
  if (door === undefined) throw new AppError("INTERNAL", "rpc:door:unknown");
  return door;
}

// ---- preview and join by the group's id ---------------------------------------------------------------------------------
export async function previewById(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  body: Body,
): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  await refuseDiscoverableClosed(admin, context, me);
  const door = await readDoor(admin, context, me, groupId);
  if (door === "closed" || door === "removed") throw notTaking(door);
  const group = await readGroup(admin, context, groupId);
  if (group === null) throw notTaking("closed");
  return ok(await previewOf(admin, context, me, group, door === "member"));
}

// "Anyone can join": the door, then 47's join (the name screened and checked, the cap of 200, Decision 4's rules, the day's
// limit), with the door read again right before join_reading_group. A member's own group opens at once.
export async function joinById(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  body: Body,
): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const displayName = textField(body, "displayName", GROUP_TEXT.displayNameMax);
  const today = todayField(body);
  await refuseDiscoverableClosed(admin, context, me);
  const door = await readDoor(admin, context, me, groupId);
  if (door === "member") return ok({ groupId, journey: await readGroupJourney(admin, context, me, groupId) });
  if (door !== "open") throw notTaking(door);
  const group = await readGroup(admin, context, groupId);
  if (group === null || group.join_rule !== "anyone") throw notTaking("join_rule");
  return await admit(admin, context, me, group, {
    displayName,
    today,
    rpc: "join-by-id",
    recheck: async () => {
      const again = await readDoor(admin, context, me, groupId);
      if (again !== "open" && again !== "member") throw notTaking(again);
    },
  });
}

// ---- find ---------------------------------------------------------------------------------------------------------------
export async function find(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const arrangement = given(body.arrangement) ? ARRANGEMENTS.find((known) => known === body.arrangement) : null;
  if (arrangement === undefined) throw new AppError("INVALID_REQUEST", "arrangement");
  const query = queryField(body);
  const offset = given(body.offset) ? body.offset : 0;
  if (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0 || offset > LISTING.findOffsetMax) {
    throw new AppError("INVALID_REQUEST", "offset");
  }
  await refuseDiscoverableClosed(admin, context, me);
  const { data, error } = await timedDb(
    context,
    () =>
      admin.rpc("find_reading_groups", { p_user: me, p_arrangement: arrangement, p_query: query, p_offset: offset }),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:find_reading_groups");
  const rows = data as FoundRow[];
  return ok({ groups: rows.slice(0, LISTING.findPage).map(toFoundGroup), more: rows.length > LISTING.findPage });
}

// A part of a group's name, trimmed: none when empty, else 2 to 40 characters, sent to the database as typed.
function queryField(body: Body): string | null {
  const typed = body.query;
  if (!given(typed)) return null;
  if (typeof typed !== "string") throw new AppError("INVALID_REQUEST", "query");
  const query = typed.trim();
  const length = [...query].length;
  if (length === 0) return null;
  if (length < LISTING.queryMin || length > LISTING.queryMax) throw new AppError("INVALID_REQUEST", "query");
  return query;
}

// Decision 3's fields, and nothing else.
function toFoundGroup(row: FoundRow): FoundGroup {
  return {
    groupId: row.group_id,
    name: row.name,
    planId: row.plan_id,
    members: row.members,
    leaderName: row.leader_name,
    description: row.description ?? null,
    joinRule: row.join_rule,
    member: row.member === true,
  };
}

// ---- ask --------------------------------------------------------------------------------------------------------------
// Decision 7: the door, the group's join rule, then one waiting request (asking again changes nothing and screens nothing),
// then the name screened, the cap, Decision 4's rules and the day's 10 requests, then the kindness check. ask_reading_group
// decides again with the group's row locked, and its word wins.
export async function ask(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const displayName = textField(body, "displayName", GROUP_TEXT.displayNameMax);
  await refuseDiscoverableClosed(admin, context, me);
  const door = await readDoor(admin, context, me, groupId);
  if (door === "member") return ok({ groupId });
  if (door !== "open") throw notTaking(door);
  const group = await readGroup(admin, context, groupId);
  if (group === null || group.join_rule !== "request") throw notTaking("join_rule");
  if (await requestState(admin, context, me, groupId) === "waiting") return ok({ ok: true });

  const answer = await screenAndCheck(context, displayName, async () => {
    if (await countCurrentMembers(admin, context, groupId) >= GROUP_LIMITS.discoverableMembers) {
      throw ruleRefusal("ask", "full");
    }
    const rule = joinRule(group, await readOpenJourneys(admin, context, me));
    if (rule !== null) throw ruleRefusal("join", rule);
    await refuseAskedToday(admin, context, me);
  });
  if (answer !== null) return ok(answer);

  const said = await word(admin, context, "ask_reading_group", {
    p_user: me,
    p_group: groupId,
    p_display_name: displayName,
    p_picture_url: await pictureOrNone(me),
  });
  if (said === "member") return ok({ groupId });
  if (said !== "ok" && said !== "waiting") throw refusalFor("ask", said);
  if (said === "ok") pushBehind(admin, context, { kind: "group_request", groupId, from: me, to: group.leader_id });
  return ok({ ok: true });
}

// Decision 12: the person's requests made in the last 24 hours, whatever their answer.
async function refuseAskedToday(admin: SupabaseClient, context: GroupContext, me: string): Promise<void> {
  const { count, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_requests").select("id", { count: "exact", head: true }).eq("user_id", me)
        .gte("created_at", windowStart(GROUP_LIMITS.windowMs)),
  );
  if (error || typeof count !== "number") throw new AppError("INTERNAL", "db:count_requests");
  if (count >= GROUP_LIMITS.requestsPerDay) throw new AppError("RATE_LIMITED", "requests");
}

// ---- the leader's requests and answer -----------------------------------------------------------------------------------
// The waiting requests of the last 30 days, oldest first, without an asker GraceHush barred or one the leader and the asker
// blocked, either way (the service role meets no row level security, so the bars and blocks are read here).
export async function requests(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  body: Body,
): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  await refuseDiscoverableClosed(admin, context, me);
  await readLedGroup(admin, context, me, groupId);
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_requests").select("id, user_id, display_name, picture_url, created_at")
        .eq("group_id", groupId).is("decided_at", null).gt("created_at", windowStart(LISTING.requestDays * DAY_MS))
        .order("created_at", { ascending: true }).order("id", { ascending: true }).limit(REQUESTS_SHOWN),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:read_requests");
  const rows = data as RequestRow[];
  const hidden = await hiddenAskers(admin, context, me, rows.map((row) => row.user_id));
  const shown: GroupJoinRequest[] = rows.filter((row) => !hidden.has(row.user_id)).map((row) => ({
    requestId: row.id,
    displayName: row.display_name,
    pictureUrl: row.picture_url ?? null,
    createdAt: row.created_at,
  }));
  return ok({ requests: shown });
}

async function hiddenAskers(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  askers: string[],
): Promise<Set<string>> {
  const hidden = new Set<string>();
  if (askers.length === 0) return hidden;
  const { data: barred, error: barredError } = await timedDb(
    context,
    () => admin.from("users_profile").select("id").in("id", askers).not("groups_barred_at", "is", null),
  );
  if (barredError || !Array.isArray(barred)) throw new AppError("INTERNAL", "db:read_askers");
  for (const row of barred as { id: string }[]) hidden.add(row.id);
  const { data: blocked, error: blockedError } = await timedDb(
    context,
    () => admin.from("user_blocks").select("blocked_id").eq("blocker_id", me).in("blocked_id", askers),
  );
  const { data: blocking, error: blockingError } = await timedDb(
    context,
    () => admin.from("user_blocks").select("blocker_id").eq("blocked_id", me).in("blocker_id", askers),
  );
  if (blockedError || blockingError || !Array.isArray(blocked) || !Array.isArray(blocking)) {
    throw new AppError("INTERNAL", "db:read_blocks");
  }
  for (const row of blocked as { blocked_id: string }[]) hidden.add(row.blocked_id);
  for (const row of blocking as { blocker_id: string }[]) hidden.add(row.blocker_id);
  return hidden;
}

// Decision 8. A welcome joins the person through join_reading_group with the name they asked with, their picture read again
// and their own day (their time zone's; a zone Intl does not know is UTC); a welcome they can no longer take lapses the
// request ({ lapsed: true }); a full group leaves it waiting (GROUP_FULL). A decline is kept and pushed to nobody.
export async function answer(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const requestId = uuidField(body, "requestId");
  const welcome = body.welcome;
  if (typeof welcome !== "boolean") throw new AppError("INVALID_REQUEST", "welcome");
  await refuseDiscoverableClosed(admin, context, me);
  await readLedGroup(admin, context, me, groupId);

  const asker = welcome ? await readAsker(admin, context, groupId, requestId) : null;
  const said = await word(admin, context, "answer_reading_group_request", {
    p_leader: me,
    p_group: groupId,
    p_request: requestId,
    p_welcome: welcome,
    p_picture_url: asker === null ? null : await pictureOrNone(asker.userId),
    p_today: asker?.today ?? null,
    p_journey: crypto.randomUUID(),
  });
  if (said === "lapsed") return ok({ lapsed: true });
  if (said !== "welcomed" && said !== "member" && said !== "declined") throw refusalFor("answer", said);
  if (said === "welcomed" && asker !== null) {
    pushBehind(admin, context, { kind: "group_welcome", groupId, from: me, to: asker.userId });
  }
  return ok({ ok: true });
}

// The person a waiting request of the group is from, and today on their calendar.
async function readAsker(
  admin: SupabaseClient,
  context: GroupContext,
  groupId: string,
  requestId: string,
): Promise<{ userId: string; today: string }> {
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_requests").select("user_id").eq("id", requestId).eq("group_id", groupId)
        .is("decided_at", null).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_request");
  if (data === null) throw new AppError("NOT_FOUND", "gone");
  const userId = (data as { user_id: string }).user_id;
  const { data: profile, error: profileError } = await timedDb(
    context,
    () => admin.from("users_profile").select("timezone").eq("id", userId).maybeSingle(),
  );
  if (profileError) throw new AppError("INTERNAL", "db:read_profile");
  const zone = (profile as { timezone: string | null } | null)?.timezone ?? "UTC";
  return { userId, today: dayWindow(new Date(), zone).day };
}

// ---- set-listing --------------------------------------------------------------------------------------------------------
// The leader's listing (Decision 2). Private: invitation only, no screening and no Decision 5; the description goes and the
// waiting requests lapse. Discoverable: a description that changed is screened alone, refused with a link, then Decision 5,
// then the kindness check; with nothing to screen, Decision 5 is still asked.
export async function setListing(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  body: Body,
): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const listing = listingField(body);
  await refuseDiscoverableClosed(admin, context, me);
  const group = await readLedGroup(admin, context, me, groupId);

  let joinRule: DiscoverableJoinRule | null = null;
  let description: string | null = null;
  if (listing.visibility === "discoverable") {
    joinRule = listing.joinRule;
    description = listing.description === undefined ? group.description ?? null : listing.description;
    if (description !== null && description !== (group.description ?? null)) {
      const about = description;
      const answer = await screenAndCheck(context, about, async () => {
        if (hasLink(about)) throw new AppError("LINK", "link");
        await refuseUnlisted(admin, context, me);
      });
      if (answer !== null) return ok(answer);
    } else {
      await refuseUnlisted(admin, context, me);
    }
  }

  const said = await word(admin, context, "set_reading_group_listing", {
    p_leader: me,
    p_group: groupId,
    p_visibility: listing.visibility,
    p_join_rule: joinRule,
    p_description: description,
  });
  if (said !== "ok") throw refusalFor("listing", said);
  return ok({ ok: true });
}
