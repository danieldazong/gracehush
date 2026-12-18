import type { SupabaseClient } from "@supabase/supabase-js";

import { AppError } from "../errors.ts";

// Everything one person has in the database, for the export (step 31): their profile row, every entry oldest first, and each
// entry's affirmations under it, (step 38) every Scholar conversation oldest first, each with its messages in order under
// it, and (prompt 45) every reading plan they follow or have finished, oldest first, each with the readings they marked as
// read under it, by day and position. The service role bypasses row level security, so every query filters by the person:
// the profile by its id, the other tables by user_id. The email is never read (Clerk has it; the session token does not
// carry it).

export const ROW_PAGE_SIZE = 500;
const SLOT_ORDER = ["morning", "afternoon", "evening"];

export type UserRow = Record<string, unknown>;
export type UserEntry = UserRow & { affirmations: UserRow[] };
export type UserConversation = UserRow & { messages: UserRow[] };
export type UserJourney = UserRow & { ticks: UserRow[] };
export type UserData = {
  profile: UserRow | null;
  entries: UserEntry[];
  conversations: UserConversation[];
  readingPlans: UserJourney[];
};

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

export async function collectUserData(admin: SupabaseClient, userId: string): Promise<UserData> {
  const { data: profile, error } = await admin.from("users_profile").select("*").eq("id", userId).maybeSingle();
  if (error) throw new AppError("INTERNAL", "db:export_read");
  const entries = await readAll(admin, "journal_entries", userId);
  const affirmations = await readAll(admin, "daily_affirmations", userId);
  const conversations = await readAll(admin, "scholar_conversations", userId);
  const messages = await readAll(admin, "scholar_messages", userId);
  const journeys = await readAll(admin, "reading_journeys", userId);
  const ticks = await readAll(admin, "reading_progress", userId, ["journey_id", "day", "position"]);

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
  };
}
