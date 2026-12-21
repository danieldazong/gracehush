import type { SupabaseClient } from "@supabase/supabase-js";

import { getClerkPicture, readClerkSecret } from "../_shared/account/clerk.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { AppError, jsonResponse } from "../_shared/errors.ts";
import { DAY_MS, GROUP_LIMITS, LISTING, memberCap, PLANS_AT_ONCE } from "../_shared/groups/constants.ts";
import {
  type Body,
  dayNumber,
  type GroupContext,
  screenAndCheck,
  serverDay,
  timedDb,
} from "../_shared/groups/request.ts";
import { type GroupRow, readGroup, windowStart } from "../_shared/groups/store.ts";
import { planInfo } from "../_shared/plans/catalog.ts";
import type {
  DiscoverableJoinRule,
  GroupJourney,
  GroupRequestState,
  ReadingGroupPreviewResponse,
} from "../process-entry/contracts.ts";
import { type GroupRpc, refusalFor, ruleRefusal } from "./words.ts";

// What reading-group's actions share: 47's reads, rules and join (moved from handler.ts by prompt 50, so the actions of
// discover.ts use them as they are), and what a group's listing adds (Decisions 2, 5 and 10): the listing's fields, who may list
// a group, the preview's new fields.

export const ok = (body: unknown) => jsonResponse(200, body, corsHeaders);

// A field the request gave (null counts as not given).
export const given = (value: unknown) => value !== undefined && value !== null;

export const JOURNEY_COLUMNS = "id, plan_id, starts_on, created_at, finished_at, group_id, year_one";

export type JourneyRow = {
  id: string;
  plan_id: string;
  starts_on: string;
  created_at: string;
  finished_at: string | null;
  group_id: string | null;
  year_one: number | null;
};

export function toGroupJourney(row: JourneyRow): GroupJourney {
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
// The group, when the person leads it; NOT_FOUND otherwise (no such group, or not theirs to change).
export async function readLedGroup(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  groupId: string,
): Promise<GroupRow> {
  const group = await readGroup(admin, context, groupId);
  if (group === null || group.leader_id !== me) throw new AppError("NOT_FOUND", "not_leader");
  return group;
}

export async function countCurrentMembers(
  admin: SupabaseClient,
  context: GroupContext,
  groupId: string,
): Promise<number> {
  const { count, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_members").select("user_id", { count: "exact", head: true }).eq("group_id", groupId)
        .is("left_at", null),
  );
  if (error || typeof count !== "number") throw new AppError("INTERNAL", "db:count_members");
  return count;
}

export async function readOpenJourneys(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
): Promise<JourneyRow[]> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_journeys").select(JOURNEY_COLUMNS).eq("user_id", me).is("finished_at", null),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:read_journeys");
  return data as JourneyRow[];
}

// The person's journey on a group's plan as the server now holds it: the unfinished one, else the newest.
export async function readGroupJourney(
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

// ---- the day's join limit (Decision 17), from the rows of the last 24 hours ----------------------------------------------
// Joins: the person's memberships that began in the window, in groups they do not lead (a group they made has their
// membership too, and is counted as made).
export async function refuseJoinedToday(admin: SupabaseClient, context: GroupContext, me: string): Promise<void> {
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
export function joinRule(group: GroupRow, open: JourneyRow[]): "other_group" | "other_year" | "plan_limit" | null {
  const journey = open.find((row) => row.plan_id === group.plan_id);
  if (journey === undefined) return open.length >= PLANS_AT_ONCE ? "plan_limit" : null;
  if ((journey.group_id ?? null) !== null) return "other_group";
  const own = journey.year_one ?? yearOf(journey.starts_on);
  return (own - yearOf(group.starts_on)) % planYears(group.plan_id) === 0 ? null : "other_year";
}

// ---- the picture ------------------------------------------------------------------------------------------------------
// A person's own picture from Clerk for a new membership or request, or none (initials are shown then): a failure never stops
// a group from being made or joined.
export async function pictureOrNone(userId: string): Promise<string | null> {
  const clerk = readClerkSecret((name) => Deno.env.get(name));
  if (!clerk.ok) return null;
  const picture = await getClerkPicture(clerk.secretKey, userId);
  return picture.ok ? picture.url : null;
}

// ---- the database's words -----------------------------------------------------------------------------------------------
export async function rpcWord(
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

export async function word(
  admin: SupabaseClient,
  context: GroupContext,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const answer = await rpcWord(admin, context, name, args);
  if ("pgCode" in answer) throw new AppError("INTERNAL", `db:${name}`);
  return answer.word;
}

// ---- a join -------------------------------------------------------------------------------------------------------------
// The phone's own date for a new journey: a real day, within a day of the server's.
export function todayField(body: Body): string {
  const today = dayNumber(body.today);
  if (today === null || Math.abs(today - serverDay()) > 1) throw new AppError("INVALID_REQUEST", "today");
  return body.today as string;
}

// 47's join once its door is passed: the name screened, then the group's cap (Decision 10: 50, or 200 when it is
// discoverable), Decision 4's rules and the day's limit, then the kindness check; `recheck` right before join_reading_group,
// whose word wins.
export async function admit(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  group: GroupRow,
  join: { displayName: string; today: string; rpc: GroupRpc; recheck?: () => Promise<void> },
): Promise<Response> {
  const answer = await screenAndCheck(context, join.displayName, async () => {
    if (await countCurrentMembers(admin, context, group.id) >= memberCap(group.visibility)) {
      throw ruleRefusal(join.rpc, "full");
    }
    const rule = joinRule(group, await readOpenJourneys(admin, context, me));
    if (rule !== null) throw ruleRefusal(join.rpc, rule);
    await refuseJoinedToday(admin, context, me);
  });
  if (answer !== null) return ok(answer);
  await join.recheck?.();

  const said = await word(admin, context, "join_reading_group", {
    p_user: me,
    p_group: group.id,
    p_display_name: join.displayName,
    p_picture_url: await pictureOrNone(me),
    p_today: join.today,
    p_journey: crypto.randomUUID(),
  });
  if (said !== "ok" && said !== "member") throw refusalFor(join.rpc, said);
  return ok({ groupId: group.id, journey: await readGroupJourney(admin, context, me, group.id) });
}

// ---- a group's listing (prompt 50) --------------------------------------------------------------------------------------
export type Listing =
  | { visibility: "private" }
  | { visibility: "discoverable"; joinRule: DiscoverableJoinRule; description: string | null | undefined };

// The listing a request asks for (Decision 2): "private" takes no other field; "discoverable" is joined by request (the
// default) or at once, with a description trimmed to 1 to 200 characters, null when it is empty, undefined when not given.
export function listingField(body: Body): Listing {
  if (body.visibility === "private") {
    if (given(body.joinRule) || given(body.description)) throw new AppError("INVALID_REQUEST", "listing_shape");
    return { visibility: "private" };
  }
  if (body.visibility !== "discoverable") throw new AppError("INVALID_REQUEST", "visibility");
  const joinRule = given(body.joinRule) ? body.joinRule : "request";
  if (joinRule !== "request" && joinRule !== "anyone") throw new AppError("INVALID_REQUEST", "joinRule");
  const written = body.description;
  if (!given(written)) return { visibility: "discoverable", joinRule, description: undefined };
  if (typeof written !== "string") throw new AppError("INVALID_REQUEST", "description");
  const description = written.trim();
  if ([...description].length > LISTING.descriptionMax) throw new AppError("INVALID_REQUEST", "description");
  return { visibility: "discoverable", joinRule, description: description === "" ? null : description };
}

// Decision 5: a group is listed only by a leader whose account is at least a week old and against whom GraceHush upheld no
// report. Asked of the person making or changing a listing; find_reading_groups and reading_group_door ask it of the leader.
export async function refuseUnlisted(admin: SupabaseClient, context: GroupContext, me: string): Promise<void> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("users_profile").select("created_at, groups_upheld_at").eq("id", me).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_profile");
  const profile = data as { created_at: string | null; groups_upheld_at: string | null } | null;
  const made = Date.parse(String(profile?.created_at ?? ""));
  if (!(made <= Date.now() - LISTING.accountDays * DAY_MS)) throw new AppError("ACCOUNT_TOO_NEW", "account_too_new");
  if ((profile?.groups_upheld_at ?? null) !== null) throw new AppError("LISTING_REFUSED", "upheld");
}

// ---- a preview ----------------------------------------------------------------------------------------------------------
// The person's own request to a group, as a preview shows it: "waiting" while a request made in the last 30 days waits,
// "declined" when one was declined in the last 30 days, else null (a request answered otherwise, or lapsed, shows nothing).
export async function requestState(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  groupId: string,
): Promise<GroupRequestState | null> {
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_requests").select("created_at, decided_at, decision").eq("group_id", groupId)
        .eq("user_id", me).order("created_at", { ascending: false }).limit(20),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:read_requests");
  const rows = data as { created_at: string; decided_at: string | null; decision: string | null }[];
  const since = (days: number) => Date.now() - days * DAY_MS;
  if (rows.some((row) => row.decided_at === null && Date.parse(row.created_at) > since(LISTING.requestDays))) {
    return "waiting";
  }
  const declined = rows.some((row) =>
    row.decision === "declined" && Date.parse(String(row.decided_at)) > since(LISTING.declineDays)
  );
  return declined ? "declined" : null;
}

// What a person who may see a group is shown of it before joining (47's preview and prompt 50's four fields): the leader's
// name in the group (none while no current member leads it), the description of a discoverable group, how it is joined, and
// the person's own request. `member`: the group is theirs, and its id opens it.
export async function previewOf(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  group: GroupRow,
  member: boolean,
): Promise<ReadingGroupPreviewResponse> {
  const { data: leader, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_members").select("display_name").eq("group_id", group.id).eq("user_id", group.leader_id)
        .is("left_at", null).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_leader");
  return {
    name: group.name,
    planId: group.plan_id,
    members: await countCurrentMembers(admin, context, group.id),
    groupId: member ? group.id : null,
    leaderName: (leader as { display_name: string } | null)?.display_name ?? null,
    description: group.visibility === "discoverable" ? group.description ?? null : null,
    joinRule: group.join_rule,
    request: await requestState(admin, context, me, group.id),
  };
}
