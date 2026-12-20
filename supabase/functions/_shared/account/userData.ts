import type { SupabaseClient } from "@supabase/supabase-js";

import { AppError } from "../errors.ts";

// Everything one person has in the database, for the export (step 31): their profile row, every entry oldest first, and each
// entry's affirmations under it, (step 38) every Scholar conversation oldest first, each with its messages in order under
// it, and (prompt 45) every reading plan they follow or have finished, oldest first, each with the readings they marked as
// read under it, by day and position, and (prompt 47) every reading group they are or were in, oldest first, with its name, its
// plan and whether they lead it, and their own posts in it under it, oldest first. The service role bypasses row level security,
// so every query filters by the person: the profile by its id, the other tables by user_id, and the groups by the ids of the
// person's own memberships. No other member's words, name or id is read. The email is never read (Clerk has it; the session
// token does not carry it). Prompt 48: a membership's columns now hold the person's four switches in the group and the facts they
// share, and each group gains the encouragements the person sent and received there, as which way it went, the line and the
// time: never the other person's id or name.

export const ROW_PAGE_SIZE = 500;
const SLOT_ORDER = ["morning", "afternoon", "evening"];

export type UserRow = Record<string, unknown>;
export type UserEntry = UserRow & { affirmations: UserRow[] };
export type UserConversation = UserRow & { messages: UserRow[] };
export type UserJourney = UserRow & { ticks: UserRow[] };
// A membership with what the export says of its group: the name, the plan, the start and whether the person leads it.
export type UserGroup = UserRow & { posts: UserRow[]; encouragements: UserEncouragement[] };
export type UserEncouragement = { direction: "sent" | "received"; line: unknown; sent_at: unknown };
export type UserData = {
  profile: UserRow | null;
  entries: UserEntry[];
  conversations: UserConversation[];
  readingPlans: UserJourney[];
  readingGroups: UserGroup[];
};

// How many groups one read names.
const GROUP_PAGE_SIZE = 100;

// Every row of the person in one table, in pages of ROW_PAGE_SIZE, ordered by `order` (each column ascending), so no row is
// read twice or skipped between pages. The default order fits the tables with a creation time and an id; a tick of a reading
// plan has neither, so it is ordered by its own key.
async function readAll(
  admin: SupabaseClient,
  table: string,
  userId: string,
  order: readonly string[] = ["created_at", "id"],
): Promise<UserRow[]> {
  const rows: UserRow[] = [];
  for (let from = 0;; from += ROW_PAGE_SIZE) {
    let query = admin.from(table).select("*").eq("user_id", userId);
    for (const column of order) query = query.order(column, { ascending: true });
    const { data, error } = await query.range(from, from + ROW_PAGE_SIZE - 1);
    if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:export_read");
    rows.push(...(data as UserRow[]));
    if (data.length < ROW_PAGE_SIZE) return rows;
  }
}

// The groups of the person's memberships: only what the export says of them, never the code or another member's id.
async function readGroups(admin: SupabaseClient, ids: string[]): Promise<UserRow[]> {
  const rows: UserRow[] = [];
  for (let from = 0; from < ids.length; from += GROUP_PAGE_SIZE) {
    const { data, error } = await admin.from("reading_groups").select("id, name, plan_id, starts_on, leader_id")
      .in("id", ids.slice(from, from + GROUP_PAGE_SIZE));
    if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:export_read");
    rows.push(...(data as UserRow[]));
  }
  return rows;
}

// The encouragements the person sent (sender_id) or received (recipient_id), oldest first: the group, the line and the time,
// never the other person's id.
async function readEncouragements(
  admin: SupabaseClient,
  userId: string,
  column: "sender_id" | "recipient_id",
): Promise<UserRow[]> {
  const rows: UserRow[] = [];
  for (let from = 0;; from += ROW_PAGE_SIZE) {
    const { data, error } = await admin.from("group_encouragements").select("group_id, line, sent_at").eq(
      column,
      userId,
    )
      .order("sent_at", { ascending: true }).order("id", { ascending: true }).range(from, from + ROW_PAGE_SIZE - 1);
    if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:export_read");
    rows.push(...(data as UserRow[]));
    if (data.length < ROW_PAGE_SIZE) return rows;
  }
}

export async function collectUserData(admin: SupabaseClient, userId: string): Promise<UserData> {
  const { data: profile, error } = await admin.from("users_profile").select("*").eq("id", userId).maybeSingle();
  if (error) throw new AppError("INTERNAL", "db:export_read");
  const entries = await readAll(admin, "journal_entries", userId);
  const affirmations = await readAll(admin, "daily_affirmations", userId);
  const conversations = await readAll(admin, "scholar_conversations", userId);
  const messages = await readAll(admin, "scholar_messages", userId);
  const journeys = await readAll(admin, "reading_journeys", userId);
  const ticks = await readAll(admin, "reading_progress", userId, ["journey_id", "day", "position"]);
  const memberships = await readAll(admin, "reading_group_members", userId, ["joined_at", "group_id"]);
  const posts = await readAll(admin, "reading_group_posts", userId);
  const sent = await readEncouragements(admin, userId, "sender_id");
  const received = await readEncouragements(admin, userId, "recipient_id");
  const groups = new Map(
    (await readGroups(admin, memberships.map((row) => String(row.group_id)))).map((row) => [row.id, row]),
  );

  const byEntry = new Map<unknown, UserRow[]>();
  for (const row of affirmations) {
    const list = byEntry.get(row.entry_id) ?? [];
    list.push(row);
    byEntry.set(row.entry_id, list);
  }
  const slot = (row: UserRow) => SLOT_ORDER.indexOf(String(row.time_slot));
  const byConversation = new Map<unknown, UserRow[]>();
  for (const row of messages) {
    const list = byConversation.get(row.conversation_id) ?? [];
    list.push(row);
    byConversation.set(row.conversation_id, list);
  }
  const byJourney = new Map<unknown, UserRow[]>();
  for (const row of ticks) {
    const list = byJourney.get(row.journey_id) ?? [];
    list.push(row);
    byJourney.set(row.journey_id, list);
  }
  const byGroup = new Map<unknown, UserRow[]>();
  for (const row of posts) {
    const list = byGroup.get(row.group_id) ?? [];
    list.push(row);
    byGroup.set(row.group_id, list);
  }
  const encouragementsByGroup = new Map<unknown, UserEncouragement[]>();
  for (const [direction, rows] of [["sent", sent], ["received", received]] as const) {
    for (const row of rows) {
      const list = encouragementsByGroup.get(row.group_id) ?? [];
      list.push({ direction, line: row.line, sent_at: row.sent_at });
      encouragementsByGroup.set(row.group_id, list);
    }
  }
  const sentMs = (row: UserEncouragement) => Date.parse(String(row.sent_at)) || 0;
  for (const list of encouragementsByGroup.values()) list.sort((a, b) => sentMs(a) - sentMs(b));
  return {
    profile: (profile as UserRow | null) ?? null,
    entries: entries.map((entry) => ({
      ...entry,
      affirmations: (byEntry.get(entry.id) ?? []).sort((a, b) => slot(a) - slot(b)),
    })),
    // The messages were read oldest first, so each conversation's list is in the order they were sent.
    conversations: conversations.map((row) => ({ ...row, messages: byConversation.get(row.id) ?? [] })),
    // The ticks were read by day and position, so each plan's list is in the order of its readings.
    readingPlans: journeys.map((row) => ({ ...row, ticks: byJourney.get(row.id) ?? [] })),
    // The memberships were read by the day they began, and the posts oldest first. A group deleted between the reads took its
    // membership and the posts in it with it.
    readingGroups: memberships.flatMap(({ group_id, ...own }) => {
      const group = groups.get(group_id);
      if (group === undefined) return [];
      return [{
        group_id,
        name: group.name,
        plan_id: group.plan_id,
        starts_on: group.starts_on,
        leader: group.leader_id === userId,
        ...own,
        posts: byGroup.get(group_id) ?? [],
        encouragements: encouragementsByGroup.get(group_id) ?? [],
      }];
    }),
  };
}
