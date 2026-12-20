import type { SupabaseClient } from "@supabase/supabase-js";

import { getClerkPicture, readClerkSecret } from "../_shared/account/clerk.ts";
import { createAdmin } from "../_shared/admin.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { AppError, jsonResponse } from "../_shared/errors.ts";
import { makeInviteCode, normalizeCode } from "../_shared/groups/code.ts";
import { GROUP_LIMITS, GROUP_TEXT, groupsEnabled, PLANS_AT_ONCE } from "../_shared/groups/constants.ts";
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
  windowStart,
} from "../_shared/groups/store.ts";
import { type GroupAction, shortHash } from "../_shared/log.ts";
import { planInfo } from "../_shared/plans/catalog.ts";
import { isEncouragementLine } from "../_shared/push/words.ts";
import type { GroupJourney, ReadingGroupSharingResponse } from "../process-entry/contracts.ts";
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
];

// How many times a new group draws its invitation code before giving up (a code another group holds is drawn again).
const CODE_DRAWS = 3;
// The days a new plan's group may start on: from yesterday to this far ahead, on the server's calendar.
const STARTS_AHEAD_DAYS = 400;

const JOURNEY_COLUMNS = "id, plan_id, starts_on, created_at, finished_at, group_id, year_one";

type JourneyRow = {
  id: string;
  plan_id: string;
  starts_on: string;
  created_at: string;
  finished_at: string | null;
  group_id: string | null;
  year_one: number | null;
};

type Deps = { makeCode: () => string };

const ok = (body: unknown) => jsonResponse(200, body, corsHeaders);

function toGroupJourney(row: JourneyRow): GroupJourney {
  return {
    id: row.id,
    planId: row.plan_id,
    startsOn: row.starts_on,
    createdAt: row.created_at,
    finishedAt: row.finished_at ?? null,
    groupId: row.group_id ?? null,
    yearOne: row.year_one ?? null,
  };
}

// ---- reads ------------------------------------------------------------------------------------------------------------
async function readGroupByCode(admin: SupabaseClient, context: GroupContext, code: string): Promise<GroupRow | null> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_groups").select(GROUP_COLUMNS).eq("invite_code", code).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_group");
  return (data as GroupRow | null) ?? null;
}

// The group, when the person leads it; NOT_FOUND otherwise (no such group, or not theirs to change).
async function readLedGroup(admin: SupabaseClient, context: GroupContext, me: string, groupId: string) {
  const group = await readGroup(admin, context, groupId);
  if (group === null || group.leader_id !== me) throw new AppError("NOT_FOUND", "not_leader");
  return group;
}

async function countCurrentMembers(admin: SupabaseClient, context: GroupContext, groupId: string): Promise<number> {
  const { count, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_members").select("user_id", { count: "exact", head: true }).eq("group_id", groupId)
        .is("left_at", null),
  );
  if (error || typeof count !== "number") throw new AppError("INTERNAL", "db:count_members");
  return count;
}

async function readOpenJourneys(admin: SupabaseClient, context: GroupContext, me: string): Promise<JourneyRow[]> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_journeys").select(JOURNEY_COLUMNS).eq("user_id", me).is("finished_at", null),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:read_journeys");
  return data as JourneyRow[];
}

// The person's journey on a group's plan as the server now holds it: the unfinished one, else the newest.
async function readGroupJourney(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  groupId: string,
): Promise<GroupJourney> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_journeys").select(JOURNEY_COLUMNS).eq("user_id", me).eq("group_id", groupId),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:read_journey");
  const rows = data as JourneyRow[];
  const open = rows.find((row) => (row.finished_at ?? null) === null);
  const newest = [...rows].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  const journey = open ?? newest;
  if (journey === undefined) throw new AppError("NOT_FOUND", "journey_missing");
  return toGroupJourney(journey);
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

// Joins: the person's memberships that began in the window, in groups they do not lead (a group they made has their
// membership too, and is counted as made).
async function refuseJoinedToday(admin: SupabaseClient, context: GroupContext, me: string): Promise<void> {
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_members").select("group_id").eq("user_id", me)
        .gte("joined_at", windowStart(GROUP_LIMITS.windowMs)).limit(100),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:count_joined");
  const ids = (data as { group_id: string }[]).map((row) => row.group_id);
  if (ids.length < GROUP_LIMITS.joinedPerDay) return;
  const { data: led, error: ledError } = await timedDb(
    context,
    () => admin.from("reading_groups").select("id").eq("leader_id", me).in("id", ids),
  );
  if (ledError || !Array.isArray(led)) throw new AppError("INTERNAL", "db:count_joined");
  const leads = new Set((led as { id: string }[]).map((row) => row.id));
  if (ids.filter((id) => !leads.has(id)).length >= GROUP_LIMITS.joinedPerDay) {
    throw new AppError("RATE_LIMITED", "groups_joined");
  }
}

// ---- Decision 4: a journey and a group ----------------------------------------------------------------------------------
// A plan's calendar years, as the migration and src/utils/planCalendar.ts count them: 1 for the six-month and one-year plans.
function planYears(planId: string): number {
  return Math.max(1, Math.round((planInfo(planId)?.totalDays ?? 365) / 365));
}

const yearOf = (isoDate: string) => Number(String(isoDate).slice(0, 4));

// join_reading_group's own rules for the person's unfinished journeys, as its words.
function joinRule(group: GroupRow, open: JourneyRow[]): "other_group" | "other_year" | "plan_limit" | null {
  const journey = open.find((row) => row.plan_id === group.plan_id);
  if (journey === undefined) return open.length >= PLANS_AT_ONCE ? "plan_limit" : null;
  if ((journey.group_id ?? null) !== null) return "other_group";
  const own = journey.year_one ?? yearOf(journey.starts_on);
  return (own - yearOf(group.starts_on)) % planYears(group.plan_id) === 0 ? null : "other_year";
}

// ---- the picture ------------------------------------------------------------------------------------------------------
// The person's own picture from Clerk for a new membership, or none (the member then shows initials): a failure never stops a
// group from being made or joined.
async function pictureOrNone(me: string): Promise<string | null> {
  const clerk = readClerkSecret((name) => Deno.env.get(name));
  if (!clerk.ok) return null;
  const picture = await getClerkPicture(clerk.secretKey, me);
  return picture.ok ? picture.url : null;
}

async function rpcWord(
  admin: SupabaseClient,
  context: GroupContext,
  name: string,
  args: Record<string, unknown>,
): Promise<{ word: string } | { pgCode: string }> {
  const { data, error } = await timedDb(context, () => admin.rpc(name, args));
  if (error) return { pgCode: typeof error.code === "string" ? error.code : "unknown" };
  if (typeof data !== "string") throw new AppError("INTERNAL", `rpc:${name}:shape`);
  return { word: data };
}

async function word(
  admin: SupabaseClient,
  context: GroupContext,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const answer = await rpcWord(admin, context, name, args);
  if ("pgCode" in answer) throw new AppError("INTERNAL", `db:${name}`);
  return answer.word;
}

// ---- the actions --------------------------------------------------------------------------------------------------------
// A new plan's group: a plan of the catalog, starting from yesterday to STARTS_AHEAD_DAYS ahead on the server's calendar.
function newPlan(body: Body): { planId: string; startsOn: string } {
  const { planId, startsOn } = body;
  if (typeof planId !== "string" || planInfo(planId) === null) throw new AppError("INVALID_REQUEST", "planId");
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
  await refuseClosed(admin, context, me);

  // The group's name and the person's name are screened, and checked, as one text.
  const answer = await screenAndCheck(context, `${name}\n${displayName}`, async () => {
    if (plan === null) {
      const own = (await readOpenJourneys(admin, context, me)).find((row) => row.id === journeyId);
      if (own === undefined) throw ruleRefusal("create", "journey_missing");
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
  return ok({ groupId, journey: await readJourneyById(admin, context, me, journeyId) });
}

async function preview(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const code = normalizeCode(body.code);
  if (code === null) throw new AppError("INVALID_REQUEST", "code");
  await refuseClosed(admin, context, me);
  const group = await readGroupByCode(admin, context, code);
  if (group === null) throw new AppError("INVITE_INVALID", "no_group");
  const mine = await readMembership(admin, context, group.id, me);
  if ((mine?.removed_at ?? null) !== null) throw new AppError("INVITE_INVALID", "removed");
  const members = await countCurrentMembers(admin, context, group.id);
  return ok({ name: group.name, planId: group.plan_id, members, groupId: isCurrent(mine) ? group.id : null });
}

async function join(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const code = normalizeCode(body.code);
  if (code === null) throw new AppError("INVALID_REQUEST", "code");
  const displayName = textField(body, "displayName", GROUP_TEXT.displayNameMax);
  const today = dayNumber(body.today);
  if (today === null || Math.abs(today - serverDay()) > 1) throw new AppError("INVALID_REQUEST", "today");
  await refuseClosed(admin, context, me);

  const group = await readGroupByCode(admin, context, code);
  if (group === null) throw new AppError("INVITE_INVALID", "no_group");
  const mine = await readMembership(admin, context, group.id, me);
  if ((mine?.removed_at ?? null) !== null) throw new AppError("INVITE_INVALID", "removed");
  // Already in it: the group opens at once, and nothing is screened or written.
  if (isCurrent(mine)) return ok({ groupId: group.id, journey: await readGroupJourney(admin, context, me, group.id) });

  const answer = await screenAndCheck(context, displayName, async () => {
    if (await countCurrentMembers(admin, context, group.id) >= GROUP_LIMITS.members) throw ruleRefusal("join", "full");
    const rule = joinRule(group, await readOpenJourneys(admin, context, me));
    if (rule !== null) throw ruleRefusal("join", rule);
    await refuseJoinedToday(admin, context, me);
  });
  if (answer !== null) return ok(answer);

  const said = await word(admin, context, "join_reading_group", {
    p_user: me,
    p_group: group.id,
    p_display_name: displayName,
    p_picture_url: await pictureOrNone(me),
    p_today: body.today,
    p_journey: crypto.randomUUID(),
  });
  if (said !== "ok" && said !== "member") throw refusalFor("join", said);
  return ok({ groupId: group.id, journey: await readGroupJourney(admin, context, me, group.id) });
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
  if (action === "status") return ok({ enabled: groupsEnabled() });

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
