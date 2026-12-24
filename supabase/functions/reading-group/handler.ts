import type { SupabaseClient } from "@supabase/supabase-js";

import { getClerkPicture, readClerkSecret } from "../_shared/account/clerk.ts";
import { createAdmin } from "../_shared/admin.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { AppError } from "../_shared/errors.ts";
import { makeInviteCode, normalizeCode } from "../_shared/groups/code.ts";
import {
  discoverableEnabled,
  GROUP_LIMITS,
  GROUP_TEXT,
  groupsEnabled,
  PLANS_AT_ONCE,
} from "../_shared/groups/constants.ts";
import { hasLink } from "../_shared/groups/links.ts";
import {
  type Body,
  dayNumber,
  type GroupContext,
  readGroupBody,
  screenAndCheck,
  serveGroupRequest,
  serverDay,
  textField,
  timedDb,
  userIdField,
  uuidField,
} from "../_shared/groups/request.ts";
import { pushBehind } from "../_shared/groups/push.ts";
import {
  GROUP_COLUMNS,
  type GroupRow,
  isCurrent,
  readGroup,
  readMembership,
  refuseClosed,
  refuseDiscoverableClosed,
  windowStart,
} from "../_shared/groups/store.ts";
import { type GroupAction, shortHash } from "../_shared/log.ts";
import { planInfo } from "../_shared/plans/catalog.ts";
import { isEncouragementLine } from "../_shared/push/words.ts";
import type { GroupJourney, ReadingGroupSharingResponse } from "../process-entry/contracts.ts";
import {
  admit,
  given,
  JOURNEY_COLUMNS,
  type JourneyRow,
  type Listing,
  listingField,
  ok,
  pictureOrNone,
  previewOf,
  readGroupJourney,
  readLedGroup,
  readOpenJourneys,
  refuseUnlisted,
  rpcWord,
  todayField,
  toGroupJourney,
  word,
} from "./common.ts";
import { answer, ask, find, joinById, previewById, requests, setListing } from "./discover.ts";
import { refusalFor, ruleRefusal } from "./words.ts";

// reading-group (prompt 47): private reading groups, one function with actions, POST only, the Clerk token. `status` answers
// whether groups are open; every other action answers GROUPS_OFF while the switch is off (but `leave`, so a plan read with a
// group can always be stopped) and BARRED to a person GraceHush barred.
//
// A name (a group's, or the name a person appears as) is screened like an entry before anything else is decided about it, then
// it meets the action's own rules and the day's limit, then the kindness check, and only then is anything written: a heavy name
// answers { heavy, helpKind } and saves and counts nothing, a refused one { refused }. The writes that must happen together
// (a group with its leader and journey, a join, a leave) are the migration's functions, which answer one word each (words.ts).
// The service role bypasses row level security, so every query filters by the verified user id or by a group the function has
// checked the person may change.
//
// Prompt 48: `sharing` and `set-sharing` read and write the person's four switches in a group; `progress` keeps the two facts
// the phone sends (a finished day, the days read) only while their switch is on; `encourage` sends one of three fixed lines to
// another member through send_group_encouragement, then pushes it behind the answer. Each is for a current member (NOT_MEMBER
// otherwise), behind the switch and the bar, and none has words to screen.
//
// Prompt 50: groups anyone can find. `status` also answers whether they are open (both switches); `create` may list the group
// (its description screened with the two names, refused with a link, and Decision 5 asked of the leader); `preview` and `join`
// by a group's id, `set-listing`, `find`, `ask`, `requests` and `answer` are discover.ts's, behind both switches; a join by code
// meets the group's own cap (50, or 200 when it is discoverable).
//
// Prompt 50c: `set-approval` turns the leader's own switch, whether they read posts before the group does (group-post keeps
// those that wait). It goes off by itself when the lead passes on (the migration's trigger).

const ACTIONS: readonly GroupAction[] = [
  "status",
  "create",
  "preview",
  "join",
  "leave",
  "remove",
  "hand-over",
  "new-code",
  "rename",
  "delete",
  "set-name",
  "refresh-picture",
  "sharing",
  "set-sharing",
  "progress",
  "encourage",
  "set-listing",
  "find",
  "ask",
  "requests",
  "answer",
  "set-approval",
];

// How many times a new group draws its invitation code before giving up (a code another group holds is drawn again).
const CODE_DRAWS = 3;
// The days a new plan's group may start on: from yesterday to this far ahead, on the server's calendar.
const STARTS_AHEAD_DAYS = 400;
// The fields of a group's listing (prompt 50): any of them given puts `create` behind both switches.
const LISTING_FIELDS = ["visibility", "joinRule", "description"] as const;

type Deps = { makeCode: () => string };

// ---- reads ------------------------------------------------------------------------------------------------------------
async function readGroupByCode(admin: SupabaseClient, context: GroupContext, code: string): Promise<GroupRow | null> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_groups").select(GROUP_COLUMNS).eq("invite_code", code).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_group");
  return (data as GroupRow | null) ?? null;
}

async function readJourneyById(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  journeyId: string,
): Promise<GroupJourney> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_journeys").select(JOURNEY_COLUMNS).eq("id", journeyId).eq("user_id", me).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_journey");
  if (data === null) throw new AppError("INTERNAL", "journey_missing_after_write");
  return toGroupJourney(data as JourneyRow);
}

// ---- the day's limits (Decision 17), from the rows of the last 24 hours -------------------------------------------------
async function refuseCreatedToday(admin: SupabaseClient, context: GroupContext, me: string): Promise<void> {
  const { count, error } = await timedDb(
    context,
    () =>
      admin.from("reading_groups").select("id", { count: "exact", head: true }).eq("leader_id", me)
        .gte("created_at", windowStart(GROUP_LIMITS.windowMs)),
  );
  if (error || typeof count !== "number") throw new AppError("INTERNAL", "db:count_created");
  if (count >= GROUP_LIMITS.createdPerDay) throw new AppError("RATE_LIMITED", "groups_created");
}

// ---- the actions --------------------------------------------------------------------------------------------------------
// A new plan's group: one of the lead's fifteen (a short plan has no date, so no day of a group's: prompt 54), starting from
// yesterday to STARTS_AHEAD_DAYS ahead on the server's calendar.
function newPlan(body: Body): { planId: string; startsOn: string } {
  const { planId, startsOn } = body;
  if (typeof planId !== "string" || planInfo(planId)?.kind !== "calendar") {
    throw new AppError("INVALID_REQUEST", "planId");
  }
  const day = dayNumber(startsOn);
  const today = serverDay();
  if (day === null || day < today - 1 || day > today + STARTS_AHEAD_DAYS) {
    throw new AppError("INVALID_REQUEST", "startsOn");
  }
  return { planId, startsOn: startsOn as string };
}

async function create(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  body: Body,
  makeCode: () => string,
): Promise<Response> {
  const name = textField(body, "name", GROUP_TEXT.nameMax);
  const displayName = textField(body, "displayName", GROUP_TEXT.displayNameMax);
  // A plan the person follows (its journey), or a new plan from a day.
  const fromJourney = body.journeyId !== undefined && body.journeyId !== null;
  if (fromJourney && (body.planId !== undefined || body.startsOn !== undefined)) {
    throw new AppError("INVALID_REQUEST", "create_shape");
  }
  const plan = fromJourney ? null : newPlan(body);
  const journeyId = fromJourney ? uuidField(body, "journeyId") : crypto.randomUUID();
  // Prompt 50: the group's listing, when one is given, behind both switches; none is 47's private group.
  const listing = LISTING_FIELDS.some((key) => given(body[key])) ? listingField(body) : null;
  if (listing === null) await refuseClosed(admin, context, me);
  else await refuseDiscoverableClosed(admin, context, me);
  const listed = listing?.visibility === "discoverable" ? listing : null;
  const about = listed?.description ?? null;

  // The group's name and the person's name are screened, and checked, as one text, with a listed group's description. A
  // listed group's description has no link, and its leader meets Decision 5, before 47's rules.
  const text = about === null ? `${name}\n${displayName}` : `${name}\n${displayName}\n${about}`;
  const answer = await screenAndCheck(context, text, async () => {
    if (listed !== null) {
      if (about !== null && hasLink(about)) throw new AppError("LINK", "link");
      await refuseUnlisted(admin, context, me);
    }
    if (plan === null) {
      const own = (await readOpenJourneys(admin, context, me)).find((row) => row.id === journeyId);
      if (own === undefined) throw ruleRefusal("create", "journey_missing");
      if (planInfo(String(own.plan_id))?.kind === "short") throw new AppError("INVALID_REQUEST", "short_plan");
      if ((own.group_id ?? null) !== null) throw ruleRefusal("create", "journey_grouped");
    } else {
      const open = await readOpenJourneys(admin, context, me);
      if (open.some((row) => row.plan_id === plan.planId)) throw ruleRefusal("create", "plan_running");
      if (open.length >= PLANS_AT_ONCE) throw ruleRefusal("create", "plan_limit");
    }
    await refuseCreatedToday(admin, context, me);
  });
  if (answer !== null) return ok(answer);

  const pictureUrl = await pictureOrNone(me);
  const groupId = crypto.randomUUID();
  for (let draw = 1;; draw += 1) {
    const result = await rpcWord(admin, context, "create_reading_group", {
      p_user: me,
      p_group: groupId,
      p_name: name,
      p_display_name: displayName,
      p_picture_url: pictureUrl,
      p_code: makeCode(),
      p_journey: journeyId,
      p_plan: plan?.planId ?? null,
      p_starts_on: plan?.startsOn ?? null,
    });
    // A code another group took at the same moment is the unique key's refusal: drawn again, as code_taken is.
    const taken = "pgCode" in result ? result.pgCode === "23505" : result.word === "code_taken";
    if (taken && draw < CODE_DRAWS) continue;
    if (taken) throw new AppError("INTERNAL", "rpc:create:code_taken");
    if ("pgCode" in result) throw new AppError("INTERNAL", "db:create_reading_group");
    if (result.word !== "ok") throw refusalFor("create", result.word);
    break;
  }
  if (listed !== null) await listCreated(admin, context, me, groupId, listed);
  return ok({ groupId, journey: await readJourneyById(admin, context, me, journeyId) });
}

// create_reading_group (47's) makes a private group; a listed one is then listed by a second call. Should that call fail, the
// group stays private and is answered as made (never a second group): its leader may list it from the group's page.
async function listCreated(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  groupId: string,
  listed: Extract<Listing, { visibility: "discoverable" }>,
): Promise<void> {
  try {
    await word(admin, context, "set_reading_group_listing", {
      p_leader: me,
      p_group: groupId,
      p_visibility: "discoverable",
      p_join_rule: listed.joinRule,
      p_description: listed.description ?? null,
    });
  } catch {
    // The group is made, private.
  }
}

// By code (47's, with prompt 50's four fields), or by the group's id (discover.ts, through the door): never both.
async function preview(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  if (given(body.groupId)) {
    if (given(body.code)) throw new AppError("INVALID_REQUEST", "preview_shape");
    return await previewById(admin, context, me, body);
  }
  const code = normalizeCode(body.code);
  if (code === null) throw new AppError("INVALID_REQUEST", "code");
  await refuseClosed(admin, context, me);
  const group = await readGroupByCode(admin, context, code);
  if (group === null) throw new AppError("INVITE_INVALID", "no_group");
  const mine = await readMembership(admin, context, group.id, me);
  if ((mine?.removed_at ?? null) !== null) throw new AppError("INVITE_INVALID", "removed");
  return ok(await previewOf(admin, context, me, group, isCurrent(mine)));
}

async function join(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  if (given(body.groupId)) {
    if (given(body.code)) throw new AppError("INVALID_REQUEST", "join_shape");
    return await joinById(admin, context, me, body);
  }
  const code = normalizeCode(body.code);
  if (code === null) throw new AppError("INVALID_REQUEST", "code");
  const displayName = textField(body, "displayName", GROUP_TEXT.displayNameMax);
  const today = todayField(body);
  await refuseClosed(admin, context, me);

  const group = await readGroupByCode(admin, context, code);
  if (group === null) throw new AppError("INVITE_INVALID", "no_group");
  const mine = await readMembership(admin, context, group.id, me);
  if ((mine?.removed_at ?? null) !== null) throw new AppError("INVITE_INVALID", "removed");
  // Already in it: the group opens at once, and nothing is screened or written.
  if (isCurrent(mine)) return ok({ groupId: group.id, journey: await readGroupJourney(admin, context, me, group.id) });
  return await admit(admin, context, me, group, { displayName, today, rpc: "join" });
}

// Open while the switch is off and to a barred person (who is in no group): a plan read with a group can always be stopped.
async function leave(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  if (body.stop !== undefined && typeof body.stop !== "boolean") throw new AppError("INVALID_REQUEST", "stop");
  const said = await word(admin, context, "leave_reading_group", {
    p_user: me,
    p_group: groupId,
    p_stop: body.stop === true,
    p_removed: false,
  });
  if (said !== "ok" && said !== "deleted") throw refusalFor("leave", said);
  return ok({ ok: true });
}

async function remove(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const target = userIdField(body, "userId");
  await refuseClosed(admin, context, me);
  await readLedGroup(admin, context, me, groupId);
  if (target === me) throw new AppError("INVALID_REQUEST", "remove_self");
  const said = await word(admin, context, "leave_reading_group", {
    p_user: target,
    p_group: groupId,
    p_stop: false,
    p_removed: true,
  });
  if (said === "not_member") throw new AppError("NOT_FOUND", "rpc:remove:not_member");
  if (said !== "ok" && said !== "deleted") throw refusalFor("leave", said);
  return ok({ ok: true });
}

async function handOver(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const target = userIdField(body, "userId");
  await refuseClosed(admin, context, me);
  await readLedGroup(admin, context, me, groupId);
  if (target === me) throw new AppError("INVALID_REQUEST", "hand_over_self");
  if (!isCurrent(await readMembership(admin, context, groupId, target))) throw new AppError("NOT_FOUND", "not_member");
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_groups").update({ leader_id: target }).eq("id", groupId).eq("leader_id", me).select("id"),
  );
  if (error) throw new AppError("INTERNAL", "db:hand_over");
  if (!Array.isArray(data) || data.length === 0) throw new AppError("NOT_FOUND", "not_leader");
  return ok({ ok: true });
}

async function newCode(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  body: Body,
  makeCode: () => string,
): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  await refuseClosed(admin, context, me);
  await readLedGroup(admin, context, me, groupId);
  for (let draw = 1;; draw += 1) {
    const inviteCode = makeCode();
    const { data, error } = await timedDb(
      context,
      () =>
        admin.from("reading_groups").update({ invite_code: inviteCode }).eq("id", groupId).eq("leader_id", me)
          .select("id"),
    );
    if (error?.code === "23505" && draw < CODE_DRAWS) continue;
    if (error) throw new AppError("INTERNAL", "db:new_code");
    if (!Array.isArray(data) || data.length === 0) throw new AppError("NOT_FOUND", "not_leader");
    return ok({ inviteCode });
  }
}

async function rename(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const name = textField(body, "name", GROUP_TEXT.nameMax);
  await refuseClosed(admin, context, me);
  // Only the leader's new name is screened: anyone else's request ends here.
  await readLedGroup(admin, context, me, groupId);
  const answer = await screenAndCheck(context, name);
  if (answer !== null) return ok(answer);
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_groups").update({ name }).eq("id", groupId).eq("leader_id", me).select("id"),
  );
  if (error) throw new AppError("INTERNAL", "db:rename");
  if (!Array.isArray(data) || data.length === 0) throw new AppError("NOT_FOUND", "not_leader");
  return ok({ ok: true });
}

// Prompt 50c: whether the leader reads posts before the group does. What already waits stays to be answered when it goes off.
async function setApproval(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const on = body.on;
  if (typeof on !== "boolean") throw new AppError("INVALID_REQUEST", "on");
  await refuseClosed(admin, context, me);
  await readLedGroup(admin, context, me, groupId);
  const { error } = await timedDb(
    context,
    () => admin.from("reading_groups").update({ approve_posts: on }).eq("id", groupId).eq("leader_id", me),
  );
  if (error) throw new AppError("INTERNAL", "db:set_approval");
  return ok({ ok: true });
}

// The group, its members and its posts go (on delete cascade); every journey read with it reads on alone, with its year one.
async function deleteGroup(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  await refuseClosed(admin, context, me);
  await readLedGroup(admin, context, me, groupId);
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_groups").delete().eq("id", groupId).eq("leader_id", me).select("id"),
  );
  if (error) throw new AppError("INTERNAL", "db:delete_group");
  if (!Array.isArray(data) || data.length === 0) throw new AppError("NOT_FOUND", "not_leader");
  return ok({ ok: true });
}

// The person's name in groups (Decision 6): kept on the profile for the next group, and changed in every group they are in now.
// A group they left keeps the name they had there.
async function setName(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const displayName = textField(body, "displayName", GROUP_TEXT.displayNameMax);
  await refuseClosed(admin, context, me);
  const answer = await screenAndCheck(context, displayName);
  if (answer !== null) return ok(answer);
  const { error } = await timedDb(
    context,
    () => admin.from("users_profile").update({ group_name: displayName }).eq("id", me),
  );
  if (error) throw new AppError("INTERNAL", "db:set_group_name");
  const { error: memberError } = await timedDb(
    context,
    () =>
      admin.from("reading_group_members").update({ display_name: displayName }).eq("user_id", me).is("left_at", null),
  );
  if (memberError) throw new AppError("INTERNAL", "db:set_member_name");
  return ok({ ok: true });
}

// The person's picture in every group they are in now, read again from Clerk. Clerk that cannot be read changes nothing.
async function refreshPicture(admin: SupabaseClient, context: GroupContext, me: string): Promise<Response> {
  await refuseClosed(admin, context, me);
  const clerk = readClerkSecret((name) => Deno.env.get(name));
  if (!clerk.ok) throw new AppError("INTERNAL", clerk.reason);
  const picture = await getClerkPicture(clerk.secretKey, me);
  if (!picture.ok) throw new AppError("INTERNAL", `clerk:${picture.reason}`);
  const { error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_members").update({ picture_url: picture.url }).eq("user_id", me).is("left_at", null),
  );
  if (error) throw new AppError("INTERNAL", "db:set_picture");
  return ok({ pictureUrl: picture.url });
}

// ---- sharing and encouragement (prompt 48) -------------------------------------------------------------------------------
const SHARING_COLUMNS = "share_finished_days, share_progress, welcome_encouragement, notifications_on";

type SharingRow = {
  share_finished_days: boolean;
  share_progress: boolean;
  welcome_encouragement: boolean;
  notifications_on: boolean;
};

// The four switches: the request's key, and its column.
const SWITCHES = [
  ["shareFinishedDays", "share_finished_days"],
  ["shareProgress", "share_progress"],
  ["welcomeEncouragement", "welcome_encouragement"],
  ["notificationsOn", "notifications_on"],
] as const;

// The most days a plan has (the four-year plans), for a plan the catalog does not know.
const MAX_PLAN_DAYS = 1_460;

function toSharing(row: SharingRow): ReadingGroupSharingResponse {
  return {
    shareFinishedDays: row.share_finished_days,
    shareProgress: row.share_progress,
    welcomeEncouragement: row.welcome_encouragement,
    notificationsOn: row.notifications_on,
  };
}

async function sharing(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  await refuseClosed(admin, context, me);
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_members").select(SHARING_COLUMNS).eq("group_id", groupId).eq("user_id", me)
        .is("left_at", null).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_sharing");
  if (data === null) throw new AppError("NOT_MEMBER", "not_member");
  return ok(toSharing(data as SharingRow));
}

// Any of the four switches, applied at once. A fact goes with its switch in the same write: the database refuses a fact while
// its switch is off (Decision 6).
async function setSharing(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const changes: Record<string, boolean | null> = {};
  for (const [key, column] of SWITCHES) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== "boolean") throw new AppError("INVALID_REQUEST", key);
    changes[column] = value;
  }
  if (Object.keys(changes).length === 0) throw new AppError("INVALID_REQUEST", "set_sharing_shape");
  if (changes.share_finished_days === false) changes.finished_on = null;
  if (changes.share_progress === false) changes.days_read = null;
  await refuseClosed(admin, context, me);
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_members").update(changes).eq("group_id", groupId).eq("user_id", me)
        .is("left_at", null).select(SHARING_COLUMNS),
  );
  if (error) throw new AppError("INTERNAL", "db:set_sharing");
  const row = Array.isArray(data) ? (data[0] as SharingRow | undefined) : undefined;
  if (row === undefined) throw new AppError("NOT_MEMBER", "not_member");
  return ok(toSharing(row));
}

// The two facts the phone takes from the journey's view: the phone's own date when today's day of the plan is complete (or
// null), and the days read. Each is kept only while its switch is on: the write is filtered by the switch, so a switch turned off
// at the same moment wins. Not screened (no words) and not counted.
async function progress(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const finishedOn = body.finishedOn;
  if (finishedOn !== null) {
    const day = dayNumber(finishedOn);
    if (day === null || day > serverDay() + 1) throw new AppError("INVALID_REQUEST", "finishedOn");
  }
  const daysRead = body.daysRead;
  if (typeof daysRead !== "number" || !Number.isInteger(daysRead) || daysRead < 0) {
    throw new AppError("INVALID_REQUEST", "daysRead");
  }
  await refuseClosed(admin, context, me);
  if (!isCurrent(await readMembership(admin, context, groupId, me))) throw new AppError("NOT_MEMBER", "not_member");
  const group = await readGroup(admin, context, groupId);
  if (group === null) throw new AppError("NOT_MEMBER", "no_group");
  if (daysRead > (planInfo(group.plan_id)?.totalDays ?? MAX_PLAN_DAYS)) {
    throw new AppError("INVALID_REQUEST", "daysRead");
  }

  const facts: [string, string, string | number | null][] = [
    ["share_finished_days", "finished_on", finishedOn as string | null],
    ["share_progress", "days_read", daysRead],
  ];
  for (const [switchColumn, column, value] of facts) {
    const { error } = await timedDb(
      context,
      () =>
        admin.from("reading_group_members").update({ [column]: value }).eq("group_id", groupId).eq("user_id", me)
          .is("left_at", null).eq(switchColumn, true),
    );
    if (error) throw new AppError("INTERNAL", "db:progress");
  }
  return ok({ ok: true });
}

// One of three fixed lines to another member (Decision 8). The database decides, with the sender's membership row locked: once
// in 24 hours from one member to another, only between current members, only to a member who welcomes it, never to yourself and
// never across a block. The push follows behind the answer.
async function encourage(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const recipient = userIdField(body, "recipientId");
  const line = body.line;
  if (!isEncouragementLine(line)) throw new AppError("INVALID_REQUEST", "line");
  await refuseClosed(admin, context, me);
  const said = await word(admin, context, "send_group_encouragement", {
    p_sender: me,
    p_group: groupId,
    p_recipient: recipient,
    p_line: line,
  });
  if (said !== "sent") throw refusalFor("encourage", said);
  pushBehind(admin, context, { kind: "group_encouragement", groupId, line, from: me, to: recipient });
  return ok({ ok: true });
}

// ---- the door -----------------------------------------------------------------------------------------------------------
async function run(req: Request, context: GroupContext, makeCode: () => string): Promise<Response> {
  if (req.method !== "POST") throw new AppError("METHOD_NOT_ALLOWED");
  const authStarted = Date.now();
  const user = await verifyClerkRequest(req, readAuthConfig()).finally(() => {
    context.authMs = Date.now() - authStarted;
  });
  const me = user.userId;
  context.userHash = await shortHash(me);
  const body = await readGroupBody(req);
  const action = ACTIONS.find((known) => known === body.action);
  if (action === undefined) throw new AppError("INVALID_REQUEST", "action");
  context.action = action;
  if (action === "status") return ok({ enabled: groupsEnabled(), discoverable: discoverableEnabled() });

  const admin = createAdmin();
  switch (action) {
    case "create":
      return await create(admin, context, me, body, makeCode);
    case "preview":
      return await preview(admin, context, me, body);
    case "join":
      return await join(admin, context, me, body);
    case "leave":
      return await leave(admin, context, me, body);
    case "remove":
      return await remove(admin, context, me, body);
    case "hand-over":
      return await handOver(admin, context, me, body);
    case "new-code":
      return await newCode(admin, context, me, body, makeCode);
    case "rename":
      return await rename(admin, context, me, body);
    case "delete":
      return await deleteGroup(admin, context, me, body);
    case "set-name":
      return await setName(admin, context, me, body);
    case "refresh-picture":
      return await refreshPicture(admin, context, me);
    case "sharing":
      return await sharing(admin, context, me, body);
    case "set-sharing":
      return await setSharing(admin, context, me, body);
    case "progress":
      return await progress(admin, context, me, body);
    case "encourage":
      return await encourage(admin, context, me, body);
    case "set-listing":
      return await setListing(admin, context, me, body);
    case "find":
      return await find(admin, context, me, body);
    case "ask":
      return await ask(admin, context, me, body);
    case "requests":
      return await requests(admin, context, me, body);
    case "set-approval":
      return await setApproval(admin, context, me, body);
    case "answer":
      return await answer(admin, context, me, body);
    default:
      throw new AppError("INVALID_REQUEST", "action");
  }
}

// The handler, with how it draws an invitation code (the tests give it codes of their own).
export function makeHandler(deps: Partial<Deps> = {}): (req: Request) => Promise<Response> {
  const makeCode = deps.makeCode ?? (() => makeInviteCode());
  return (req) => serveGroupRequest(req, (request, context) => run(request, context, makeCode));
}

export const handle = makeHandler();
