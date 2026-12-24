import type { SupabaseClient } from "@supabase/supabase-js";

import type { GroupJoinRule, GroupVisibility } from "../../process-entry/contracts.ts";
import { AppError } from "../errors.ts";
import { discoverableEnabled, groupsEnabled } from "./constants.ts";
import { type GroupContext, timedDb } from "./request.ts";

// The reads reading-group and group-post share (prompt 47). The service role bypasses row level security, so every read of a
// person's own rows filters by the verified user id, and a group's rows are read only after the function knows the person may
// see them. Named columns only. Prompt 50: a group's listing (who can find it, how it is joined, its description) is read with it.
// Prompt 50c: so is whether its leader reads posts before the group does.

export const GROUP_COLUMNS =
  "id, name, plan_id, starts_on, leader_id, invite_code, created_at, visibility, join_rule, description, approve_posts";
export const MEMBER_COLUMNS = "group_id, user_id, display_name, picture_url, joined_at, left_at, removed_at";

export type GroupRow = {
  id: string;
  name: string;
  plan_id: string;
  starts_on: string;
  leader_id: string;
  invite_code: string;
  created_at: string;
  visibility: GroupVisibility;
  join_rule: GroupJoinRule;
  description: string | null;
  approve_posts: boolean;
};

export type MemberRow = {
  group_id: string;
  user_id: string;
  display_name: string;
  picture_url: string | null;
  joined_at: string;
  left_at: string | null;
  removed_at: string | null;
};

// The switch (GROUPS_OFF), then the bar (BARRED): what every action but `status` and `leave` passes first. A person with no
// profile row is not barred (the group's own rules then answer them).
export async function refuseClosed(admin: SupabaseClient, context: GroupContext, userId: string): Promise<void> {
  if (!groupsEnabled()) throw new AppError("GROUPS_OFF", "groups_off");
  const { data, error } = await timedDb(
    context,
    () => admin.from("users_profile").select("groups_barred_at").eq("id", userId).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_profile");
  if ((data as { groups_barred_at?: string | null } | null)?.groups_barred_at) throw new AppError("BARRED", "barred");
}

// Prompt 50: every action of this step, and 47's actions given its fields, pass both switches (GROUPS_OFF), then the bar.
export async function refuseDiscoverableClosed(
  admin: SupabaseClient,
  context: GroupContext,
  userId: string,
): Promise<void> {
  if (!discoverableEnabled()) throw new AppError("GROUPS_OFF", "discoverable_off");
  await refuseClosed(admin, context, userId);
}

export async function readGroup(
  admin: SupabaseClient,
  context: GroupContext,
  groupId: string,
): Promise<GroupRow | null> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_groups").select(GROUP_COLUMNS).eq("id", groupId).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_group");
  return (data as GroupRow | null) ?? null;
}

// The person's row in a group: current (left_at null), past, removed, or null when they were never in it.
export async function readMembership(
  admin: SupabaseClient,
  context: GroupContext,
  groupId: string,
  userId: string,
): Promise<MemberRow | null> {
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_members").select(MEMBER_COLUMNS).eq("group_id", groupId).eq("user_id", userId)
        .maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_member");
  return (data as MemberRow | null) ?? null;
}

export const isCurrent = (member: MemberRow | null): member is MemberRow =>
  member !== null && (member.left_at ?? null) === null;

// The start of the day's window for a limit (GROUP_LIMITS.windowMs ago), as the database compares it.
export function windowStart(windowMs: number): string {
  return new Date(Date.now() - windowMs).toISOString();
}
