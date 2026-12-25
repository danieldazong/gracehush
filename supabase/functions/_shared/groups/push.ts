import type { SupabaseClient } from "@supabase/supabase-js";

import type { GroupEncouragementLine } from "../../process-entry/contracts.ts";
import type { GroupAction } from "../log.ts";
import { behindTheAnswer, nothingSent } from "../push/behind.ts";
import {
  PUSH_TOKEN_COLUMNS,
  type PushCounts,
  type PushMessage,
  type PushTokenRow,
  pushToTokens,
} from "../push/expo.ts";
import { encouragementWords, replyWords, requestWords, waitingWords, welcomeWords } from "../push/words.ts";
import { LISTING, WAITING_PUSH_MS } from "./constants.ts";
import { windowStart } from "./store.ts";

// A push to one member of a group (prompt 48, Decisions 2, 3 and 8): a published reply to their post, or encouragement sent to
// them; and since prompt 50 (Decision 13) a request to join, to the group's leader, and a welcome, to the person welcomed.
// Prompt 50c (Decision 8): a post that waits, to the group's leader, who reads posts before the group does. Nothing else (a
// decline is never pushed). It runs behind the answer (EdgeRuntime.waitUntil), so a push that fails never fails the action.
//
// Nothing is pushed to the person who caused it, to a member who left or was removed, to a member who turned the group's
// notifications off, or between two people who blocked each other, either way: the service role meets no row level security,
// so the memberships and the blocks are read here. The words name the sender and the group (a post that waits, the group alone),
// never what anyone wrote (never a group's description either).

export type GroupPush =
  | { kind: "group_reply"; groupId: string; day: number; from: string; to: string }
  | { kind: "group_encouragement"; groupId: string; line: GroupEncouragementLine; from: string; to: string }
  | { kind: "group_request"; groupId: string; from: string; to: string }
  | { kind: "group_welcome"; groupId: string; from: string; to: string }
  | { kind: "group_waiting"; groupId: string; postId: string; from: string; to: string };

type Who = { user_id: string; display_name: string; left_at: string | null; notifications_on: boolean };

export async function pushToMember(admin: SupabaseClient, push: GroupPush): Promise<PushCounts> {
  if (push.from === push.to) return nothingSent();
  const pair = [push.from, push.to];

  const { data: members, error: membersError } = await admin.from("reading_group_members")
    .select("user_id, display_name, left_at, notifications_on").eq("group_id", push.groupId).in("user_id", pair);
  if (membersError || !Array.isArray(members)) return nothingSent();
  const sender = (members as Who[]).find((row) => row.user_id === push.from);
  const receiver = (members as Who[]).find((row) => row.user_id === push.to);
  if (receiver === undefined || (receiver.left_at ?? null) !== null || receiver.notifications_on !== true) {
    return nothingSent();
  }
  const senderIsMember = sender !== undefined && (sender.left_at ?? null) === null;
  // A request's sender is a waiting asker, not a member, named as they asked; every other push's sender is a member.
  const name = push.kind === "group_request"
    ? (senderIsMember ? null : await askerName(admin, push.groupId, push.from))
    : (senderIsMember ? sender.display_name : null);
  if (name === null) return nothingSent();
  if (push.kind === "group_waiting" && !(await leaderToldOf(admin, push.groupId, push.postId))) return nothingSent();

  const { data: blocks, error: blocksError } = await admin.from("user_blocks").select("blocker_id, blocked_id")
    .in("blocker_id", pair).in("blocked_id", pair);
  if (blocksError || !Array.isArray(blocks)) return nothingSent();
  if ((blocks as { blocker_id: string; blocked_id: string }[]).some((row) => row.blocker_id !== row.blocked_id)) {
    return nothingSent();
  }

  const { data: group, error: groupError } = await admin.from("reading_groups").select("name").eq("id", push.groupId)
    .maybeSingle();
  if (groupError || group === null) return nothingSent();

  const { data: tokens, error: tokensError } = await admin.from("push_tokens").select(PUSH_TOKEN_COLUMNS)
    .eq("user_id", push.to);
  if (tokensError || !Array.isArray(tokens) || tokens.length === 0) return nothingSent();

  return await pushToTokens(admin, tokens as PushTokenRow[], messageOf(push, name, (group as { name: string }).name));
}

// The asker's waiting request holds the name they asked with. None is sent while another waiting request of the group is less
// than an hour old: its push already told the leader (at most one an hour a group).
async function askerName(admin: SupabaseClient, groupId: string, askerId: string): Promise<string | null> {
  const { data: asked, error: askedError } = await admin.from("reading_group_requests").select("display_name")
    .eq("group_id", groupId).eq("user_id", askerId).is("decided_at", null).maybeSingle();
  if (askedError || asked === null) return null;
  const { data: others, error: othersError } = await admin.from("reading_group_requests").select("id")
    .eq("group_id", groupId).neq("user_id", askerId).is("decided_at", null)
    .gte("created_at", windowStart(LISTING.requestPushMs)).limit(1);
  if (othersError || !Array.isArray(others) || others.length > 0) return null;
  return (asked as { display_name: string }).display_name;
}

// Whether a post that waits is told to the leader: while it still waits, and unless another post of the group that still waits began
// to wait less than an hour before it, whose push already told them (at most one an hour a group, as for the requests). A post that
// comes after the leader has answered the others is told, so none is forgotten.
async function leaderToldOf(admin: SupabaseClient, groupId: string, postId: string): Promise<boolean> {
  const { data: mine, error: mineError } = await admin.from("reading_group_waiting_posts").select("created_at")
    .eq("id", postId).is("declined_at", null).maybeSingle();
  if (mineError || mine === null) return false;
  const since = Date.parse((mine as { created_at: string }).created_at);
  const { data: earlier, error: earlierError } = await admin.from("reading_group_waiting_posts").select("id")
    .eq("group_id", groupId).neq("id", postId).is("declined_at", null)
    .gte("created_at", new Date(since - WAITING_PUSH_MS).toISOString())
    .lt("created_at", (mine as { created_at: string }).created_at).limit(1);
  return !earlierError && Array.isArray(earlier) && earlier.length === 0;
}

function messageOf(push: GroupPush, name: string, group: string): PushMessage {
  const threadId = push.groupId;
  switch (push.kind) {
    case "group_reply":
      return {
        body: replyWords(name, group),
        threadId,
        data: { kind: push.kind, groupId: push.groupId, day: push.day },
      };
    case "group_encouragement":
      return { body: encouragementWords(name, push.line), threadId, data: { kind: push.kind, groupId: push.groupId } };
    case "group_request":
      return { body: requestWords(name, group), threadId, data: { kind: push.kind, groupId: push.groupId } };
    case "group_welcome":
      return { body: welcomeWords(group), threadId, data: { kind: push.kind, groupId: push.groupId } };
    case "group_waiting":
      return { body: waitingWords(group), threadId, data: { kind: push.kind, groupId: push.groupId } };
  }
}

// The push behind the answer, with its own log line (_shared/push/behind.ts).
export function pushBehind(
  admin: SupabaseClient,
  context: { requestId: string; userHash: string | null; action: GroupAction | null },
  push: GroupPush,
): void {
  behindTheAnswer(context, () => pushToMember(admin, push));
}
