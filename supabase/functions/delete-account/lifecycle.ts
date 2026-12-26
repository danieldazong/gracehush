import type { SupabaseClient } from "@supabase/supabase-js";

import { listAllFiles, removeAll } from "../_shared/account/storageFiles.ts";
import { AppError } from "../_shared/errors.ts";

// The storage and database halves of delete-account (step 31). The service role bypasses row level security, so every query
// filters by the verified user id: the profile by its id, the other tables by user_id (a reading group's reports and blocks by
// the column that holds the person), and every path removed is inside the person's own folder ({userId}/) of a bucket.

const BUCKETS = ["journal_media", "exports"] as const;
// Prompt 47: what the person has in reading groups, cleared in this order before the profile goes, each by the column that holds
// them: their posts that wait for a leader (prompt 50c), their hearts, their posts (with the replies to them, and the hearts and
// reports of both), the reports they made and the reports of them, the blocks either way, their requests to join (prompt 50), then
// their memberships. The groups they lead were handed on or deleted first (release_reading_groups, Decision 14), so the profile's
// delete is never refused for a group's leader. Prompt 55: their place among friends goes with it: the requests sent to them, the
// reports either way, then their row in friend_profiles, which takes every friendship and every request they sent.
const GROUP_TABLES = [
  ["reading_group_waiting_posts", "user_id"],
  ["reading_group_hearts", "user_id"],
  ["reading_group_posts", "user_id"],
  ["reading_group_reports", "reporter_id"],
  ["reading_group_reports", "reported_user_id"],
  ["user_blocks", "blocker_id"],
  ["user_blocks", "blocked_id"],
  ["reading_group_requests", "user_id"],
  ["reading_group_members", "user_id"],
  ["friend_requests", "to_id"],
  ["friend_reports", "reporter_id"],
  ["friend_reports", "reported_user_id"],
  ["friend_profiles", "user_id"],
] as const;
// Deleted one by one when the profile's cascade left rows behind. A Scholar message goes before its conversation (step 38), a
// reading plan's ticks before the plan itself (prompt 45), and an affirmation before its entry. The credits (2026-11-18), the
// free conversation (2026-11-20), the record of live talks (step 39), the saved plans (prompt 54), the marked verses (prompt 52) and
// the days with the Bible (prompt 59) depend on nothing but the profile.
const TABLES = [
  "scholar_messages",
  "scholar_conversations",
  "scholar_usage",
  "scholar_credits",
  "scholar_free_use",
  "scholar_voice_sessions",
  "reading_progress",
  "reading_journeys",
  "plan_bookmarks",
  "bible_marks",
  "bible_days",
  "daily_affirmations",
  "journal_entries",
  "deleted_devotionals",
] as const;

// Every file of the person in both buckets: recordings, devotional audio and exports. Answers how many went.
export async function removeUserFiles(admin: SupabaseClient, userId: string): Promise<number> {
  let removed = 0;
  for (const bucket of BUCKETS) {
    const files = await listAllFiles(admin, bucket, userId);
    removed += await removeAll(admin, bucket, files.map((file) => file.path));
  }
  return removed;
}

// First the reading groups (prompt 47): the groups the person leads are handed to the member who joined first after them, or
// deleted when no one else is in them, and everything of theirs in groups is cleared (GROUP_TABLES). Then the profile row, and
// with it (each table's user_id foreign key, on delete cascade) every entry, affirmation, record of a deleted devotional,
// Scholar conversation, message, day of usage, row of credits and record of a live talk, and every reading plan with its ticks
// (prompt 45). Then each table is counted for this user, and anything left is deleted by hand: a cascade that did not happen is
// reported (`leftover`), never hidden.
// `profiles` is how many profile rows went: 1 the first time, 0 after.
export async function deleteUserRows(
  admin: SupabaseClient,
  userId: string,
): Promise<{ profiles: number; leftover: number }> {
  const { error: releaseError } = await admin.rpc("release_reading_groups", { p_user: userId });
  if (releaseError) throw new AppError("INTERNAL", "db:release_reading_groups");
  for (const [table, column] of GROUP_TABLES) {
    const { error: groupError } = await admin.from(table).delete().eq(column, userId);
    if (groupError) throw new AppError("INTERNAL", `db:delete_${table}`);
  }
  const { data, error } = await admin.from("users_profile").delete().eq("id", userId).select("id");
  if (error) throw new AppError("INTERNAL", "db:delete_profile");
  let leftover = 0;
  for (const table of TABLES) {
    const { count, error: countError } = await admin.from(table).select("user_id", { count: "exact", head: true })
      .eq("user_id", userId);
    if (countError) throw new AppError("INTERNAL", `db:count_${table}`);
    if (!count) continue;
    leftover += count;
    const { error: deleteError } = await admin.from(table).delete().eq("user_id", userId);
    if (deleteError) throw new AppError("INTERNAL", `db:delete_${table}`);
  }
  return { profiles: Array.isArray(data) ? data.length : 0, leftover };
}
