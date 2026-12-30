import { FRIEND_PEOPLE_MAX, GROUP_POSTS_PAGE_SIZE } from "@/constants/app";
import { getSupabase, getSupabaseUserId } from "@/services/supabaseClient";
import type {
  GroupEncouragement,
  GroupEncouragementLine,
  GroupJoinRule,
  GroupMember,
  GroupThreadPost,
  GroupVisibility,
  GroupWaitingPost,
  ReadingGroupInfo,
  UserBlock,
} from "@/types";
import { describeFailure, NO_SESSION_CODE, toFailureCode } from "@/utils/supabaseErrors";
import { normalizeTimestamp } from "@/utils/timestamp";

// The only code that reads the reading groups' tables (prompt 47), as readingRemote.ts is for the plans. Row level security
// decides what a member sees: their groups, the members of their groups (and their own member rows always), and the posts and
// hearts of their groups that are not hidden, not reported by them and not written by someone either of the two blocked. The
// person's own rows are filtered by their id as well; a group's members, posts and hearts are filtered by the group, which row
// level security checks. Explicit column lists, never `*`, never user_id selected where it is not needed. The app writes only
// its own hearts and deletes only its own hearts and blocks; everything else goes through reading-group and group-post. Nothing
// here logs more than a table and an error code. Prompt 48: a member's welcome and two shared facts are read with their name
// (never their switches: the person's own come from reading-group's `sharing`), and the person's encouragement, sent and
// received, by their own id. Prompt 50c: a group's switch for reading posts first is read with it, and the posts that wait: row
// level security shows a person their own, and the leader the ones that wait for them.

export type RemoteResult<T> = { ok: true; data: T } | RemoteFailure;
export type RemoteFailure = { ok: false; status: number; code: string };

const GROUP_COLUMNS = "id, name, plan_id, starts_on, leader_id, invite_code, approve_posts" as const;
const MEMBER_COLUMNS =
  "user_id, display_name, picture_url, joined_at, left_at, welcome_encouragement, finished_on, days_read" as const;
const ENCOURAGEMENT_COLUMNS = "sender_id, recipient_id, line, sent_at" as const;
const ENCOURAGEMENT_LINES: readonly string[] = ["keep_going", "praying", "together"] satisfies GroupEncouragementLine[];
const POST_COLUMNS = "id, user_id, day, parent_id, body, created_at" as const;
const WAITING_COLUMNS = "id, user_id, day, parent_id, body, created_at, declined_at" as const;
const NO_SESSION: RemoteFailure = { ok: false, status: 0, code: NO_SESSION_CODE };

function failed(table: string, status: number, error: { message?: string | null; code?: string | null }): RemoteFailure {
  if (__DEV__) {
    // Only the table and the code, never a message, a row, a token or an id.
    console.warn(`[supabase] ${describeFailure(table, status, error)}`);
  }
  const noSession = status === 0 && toFailureCode(status, error) === "UNAUTHORIZED";
  return { ok: false, status, code: noSession ? NO_SESSION_CODE : (error.code ?? "") };
}

function session(): { supabase: NonNullable<ReturnType<typeof getSupabase>>; userId: string } | null {
  const supabase = getSupabase();
  const userId = getSupabaseUserId();
  return supabase === null || userId === null ? null : { supabase, userId };
}

export function myUserId(): string | null {
  return getSupabaseUserId();
}

type GroupRow = {
  id: string;
  name: string;
  plan_id: string;
  starts_on: string;
  leader_id: string;
  invite_code: string;
  approve_posts: boolean;
};

const toGroup = (row: GroupRow): ReadingGroupInfo => ({
  id: row.id,
  name: row.name,
  planId: row.plan_id,
  startsOn: row.starts_on,
  leaderId: row.leader_id,
  inviteCode: row.invite_code,
  approvePosts: row.approve_posts,
});

// The person's membership rows: the groups they are in (left_at null) and the ones they left or were removed from.
export async function selectMyMemberships(): Promise<RemoteResult<{ groupId: string; leftAt: string | null }[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { data, error, status } = await live.supabase
    .from("reading_group_members")
    .select("group_id, left_at")
    .eq("user_id", live.userId);
  if (error !== null) return failed("reading_group_members", status, error);
  return { ok: true, data: data.map((row) => ({ groupId: row.group_id, leftAt: row.left_at })) };
}

// The groups with these ids that the person can see (the ones they are in).
export async function selectGroups(ids: readonly string[]): Promise<RemoteResult<ReadingGroupInfo[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  if (ids.length === 0) return { ok: true, data: [] };
  const { data, error, status } = await live.supabase
    .from("reading_groups")
    .select(GROUP_COLUMNS)
    .in("id", [...ids]);
  if (error !== null) return failed("reading_groups", status, error);
  return { ok: true, data: data.map(toGroup) };
}

// Who can find a group and how it is joined (prompt 50): the leader's listing sheet reads it when it opens, online only, and
// keeps it nowhere. Members read these columns through the group's whole-table grant; only reading-group writes them.
export type GroupListing = { visibility: GroupVisibility; joinRule: GroupJoinRule; description: string | null };

const LISTING_COLUMNS = "visibility, join_rule, description" as const;

function toListing(row: { visibility: string; join_rule: string; description: string | null }): GroupListing {
  const joinRule: GroupJoinRule = row.join_rule === "request" || row.join_rule === "anyone" ? row.join_rule : "invite";
  if (row.visibility !== "discoverable" || joinRule === "invite") {
    return { visibility: "private", joinRule: "invite", description: null };
  }
  return { visibility: "discoverable", joinRule, description: row.description };
}

// The listing of one group the person is in; null when row level security shows no such group.
export async function selectListing(groupId: string): Promise<RemoteResult<GroupListing | null>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { data, error, status } = await live.supabase
    .from("reading_groups")
    .select(LISTING_COLUMNS)
    .eq("id", groupId)
    .maybeSingle();
  if (error !== null) return failed("reading_groups", status, error);
  return { ok: true, data: data === null ? null : toListing(data) };
}

// A group's members as the person may see them, the first to join first.
export async function selectMembers(groupId: string): Promise<RemoteResult<GroupMember[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { data, error, status } = await live.supabase
    .from("reading_group_members")
    .select(MEMBER_COLUMNS)
    .eq("group_id", groupId)
    .order("joined_at", { ascending: true });
  if (error !== null) return failed("reading_group_members", status, error);
  return {
    ok: true,
    data: data.map((row) => ({
      userId: row.user_id,
      displayName: row.display_name,
      pictureUrl: row.picture_url,
      joinedAt: normalizeTimestamp(row.joined_at),
      leftAt: row.left_at === null ? null : normalizeTimestamp(row.left_at),
      welcomesEncouragement: row.welcome_encouragement,
      finishedOn: row.finished_on,
      daysRead: row.days_read,
    })),
  };
}

// Who is in these groups now, but for the person themselves (prompt 55, "People you may know"): one read, the first to join first.
// Row level security leaves out whoever either of the two blocked.
export type GroupPerson = { userId: string; displayName: string; pictureUrl: string | null; groupId: string };

export async function selectGroupPeople(groupIds: readonly string[]): Promise<RemoteResult<GroupPerson[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  if (groupIds.length === 0) return { ok: true, data: [] };
  const { data, error, status } = await live.supabase
    .from("reading_group_members")
    .select("user_id, display_name, picture_url, group_id")
    .in("group_id", [...groupIds])
    .is("left_at", null)
    .neq("user_id", live.userId)
    .order("joined_at", { ascending: true })
    .limit(FRIEND_PEOPLE_MAX);
  if (error !== null) return failed("reading_group_members", status, error);
  return {
    ok: true,
    data: data.map((row) => ({
      userId: row.user_id,
      displayName: row.display_name,
      pictureUrl: row.picture_url,
      groupId: row.group_id,
    })),
  };
}

// One encouragement with a line this app knows; a line it does not know (a later version's) is left out.
function toEncouragement(userId: string, line: string, sentAt: string): GroupEncouragement[] {
  if (!ENCOURAGEMENT_LINES.includes(line)) return [];
  return [{ userId, line: line as GroupEncouragementLine, sentAt: normalizeTimestamp(sentAt) }];
}

// The person's encouragement in a group since a time (prompt 48): what they sent (with whom it went to) and what they received
// (with whom it came from), the newest first. Row level security leaves out a member either of them blocked.
export async function selectEncouragements(
  groupId: string,
  since: string,
): Promise<RemoteResult<{ sent: GroupEncouragement[]; received: GroupEncouragement[] }>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const read = (column: "sender_id" | "recipient_id") =>
    live.supabase
      .from("group_encouragements")
      .select(ENCOURAGEMENT_COLUMNS)
      .eq("group_id", groupId)
      .eq(column, live.userId)
      .gte("sent_at", since)
      .order("sent_at", { ascending: false });
  const [sent, received] = await Promise.all([read("sender_id"), read("recipient_id")]);
  if (sent.error !== null) return failed("group_encouragements", sent.status, sent.error);
  if (received.error !== null) return failed("group_encouragements", received.status, received.error);
  return {
    ok: true,
    data: {
      sent: sent.data.flatMap((row) => toEncouragement(row.recipient_id, row.line, row.sent_at)),
      received: received.data.flatMap((row) => toEncouragement(row.sender_id, row.line, row.sent_at)),
    },
  };
}

// One day's thread of a group: its posts and replies, the oldest first, with each post's hearts and whether one is the
// person's.
export async function selectThread(groupId: string, day: number): Promise<RemoteResult<GroupThreadPost[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const posts = await live.supabase
    .from("reading_group_posts")
    .select(POST_COLUMNS)
    .eq("group_id", groupId)
    .eq("day", day)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(GROUP_POSTS_PAGE_SIZE);
  if (posts.error !== null) return failed("reading_group_posts", posts.status, posts.error);
  const ids = posts.data.map((row) => row.id);
  const hearts = new Map<string, { count: number; mine: boolean }>();
  if (ids.length > 0) {
    const answer = await live.supabase.from("reading_group_hearts").select("post_id, user_id").in("post_id", ids);
    if (answer.error !== null) return failed("reading_group_hearts", answer.status, answer.error);
    for (const row of answer.data) {
      const kept = hearts.get(row.post_id) ?? { count: 0, mine: false };
      hearts.set(row.post_id, { count: kept.count + 1, mine: kept.mine || row.user_id === live.userId });
    }
  }
  return {
    ok: true,
    data: posts.data.map((row) => ({
      id: row.id,
      userId: row.user_id,
      day: row.day,
      parentId: row.parent_id,
      body: row.body,
      createdAt: normalizeTimestamp(row.created_at),
      hearts: hearts.get(row.id)?.count ?? 0,
      hearted: hearts.get(row.id)?.mine ?? false,
    })),
  };
}

// The posts of a group that wait for its leader, as the person may see them (prompt 50c), the oldest first; for a reply, whose post
// it answers.
export async function selectWaitingPosts(groupId: string): Promise<RemoteResult<GroupWaitingPost[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const waiting = await live.supabase
    .from("reading_group_waiting_posts")
    .select(WAITING_COLUMNS)
    .eq("group_id", groupId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(GROUP_POSTS_PAGE_SIZE);
  if (waiting.error !== null) return failed("reading_group_waiting_posts", waiting.status, waiting.error);
  const parents = [...new Set(waiting.data.flatMap((row) => (row.parent_id === null ? [] : [row.parent_id])))];
  const writers = new Map<string, string>();
  if (parents.length > 0) {
    const answered = await live.supabase.from("reading_group_posts").select("id, user_id").in("id", parents);
    if (answered.error !== null) return failed("reading_group_posts", answered.status, answered.error);
    for (const row of answered.data) writers.set(row.id, row.user_id);
  }
  return {
    ok: true,
    data: waiting.data.map((row) => ({
      id: row.id,
      userId: row.user_id,
      day: row.day,
      parentId: row.parent_id,
      parentUserId: row.parent_id === null ? null : (writers.get(row.parent_id) ?? null),
      body: row.body,
      createdAt: normalizeTimestamp(row.created_at),
      declinedAt: row.declined_at === null ? null : normalizeTimestamp(row.declined_at),
    })),
  };
}

// How many posts (replies included) the person has in a group: a group journey's finish, "Thoughts shared".
export async function countMyPosts(groupId: string): Promise<RemoteResult<number>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { count, error, status } = await live.supabase
    .from("reading_group_posts")
    .select("id", { count: "exact", head: true })
    .eq("group_id", groupId)
    .eq("user_id", live.userId);
  if (error !== null) return failed("reading_group_posts", status, error);
  return { ok: true, data: count ?? 0 };
}

// How many posts (replies included) a day of a group has that the person may see: row level security decides, and no post is
// read. The day's own page says it on its button ("Comments · 3", 2026-12-30).
export async function countDayPosts(groupId: string, day: number): Promise<RemoteResult<number>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { count, error, status } = await live.supabase
    .from("reading_group_posts")
    .select("id", { count: "exact", head: true })
    .eq("group_id", groupId)
    .eq("day", day);
  if (error !== null) return failed("reading_group_posts", status, error);
  return { ok: true, data: count ?? 0 };
}

export async function insertHeart(postId: string): Promise<RemoteResult<null>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase.from("reading_group_hearts").insert({ post_id: postId });
  // A heart that is already there (a tap whose answer was lost) is the same heart.
  if (error !== null && error.code !== "23505") return failed("reading_group_hearts", status, error);
  return { ok: true, data: null };
}

export async function deleteHeart(postId: string): Promise<RemoteResult<null>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase
    .from("reading_group_hearts")
    .delete()
    .eq("post_id", postId)
    .eq("user_id", live.userId);
  if (error !== null) return failed("reading_group_hearts", status, error);
  return { ok: true, data: null };
}

// The people the person blocked, the latest first, with the name each had when blocked.
export async function selectBlocks(): Promise<RemoteResult<UserBlock[]>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { data, error, status } = await live.supabase
    .from("user_blocks")
    .select("blocked_id, blocked_name, created_at")
    .eq("blocker_id", live.userId)
    .order("created_at", { ascending: false });
  if (error !== null) return failed("user_blocks", status, error);
  return {
    ok: true,
    data: data.map((row) => ({ blockedId: row.blocked_id, name: row.blocked_name, createdAt: normalizeTimestamp(row.created_at) })),
  };
}

// Unblock: the person's own block row goes (row level security allows the blocker alone).
export async function deleteBlock(blockedId: string): Promise<RemoteResult<null>> {
  const live = session();
  if (live === null) return NO_SESSION;
  const { error, status } = await live.supabase
    .from("user_blocks")
    .delete()
    .eq("blocker_id", live.userId)
    .eq("blocked_id", blockedId);
  if (error !== null) return failed("user_blocks", status, error);
  return { ok: true, data: null };
}
