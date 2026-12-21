import type { SupabaseClient } from "@supabase/supabase-js";

import type { GroupEncouragementLine } from "../../process-entry/contracts.ts";
import { blankLogLine, type GroupAction, writeLog } from "../log.ts";
import {
  PUSH_TOKEN_COLUMNS,
  type PushCounts,
  type PushMessage,
  type PushTokenRow,
  pushToTokens,
} from "../push/expo.ts";
import { encouragementWords, replyWords, requestWords, welcomeWords } from "../push/words.ts";
import { LISTING } from "./constants.ts";
import { windowStart } from "./store.ts";

// A push to one member of a group (prompt 48, Decisions 2, 3 and 8): a published reply to their post, or encouragement sent to
// them; and since prompt 50 (Decision 13) a request to join, to the group's leader, and a welcome, to the person welcomed.
// Nothing else (a decline is never pushed). It runs behind the answer (EdgeRuntime.waitUntil), so a push that fails never fails
// the action.
//
// Nothing is pushed to the person who caused it, to a member who left or was removed, to a member who turned the group's
// notifications off, or between two people who blocked each other, either way: the service role meets no row level security,
// so the memberships and the blocks are read here. The words name the sender and the group, never what anyone wrote (never a
// group's description either).

export type GroupPush =
  | { kind: "group_reply"; groupId: string; day: number; from: string; to: string }
  | { kind: "group_encouragement"; groupId: string; line: GroupEncouragementLine; from: string; to: string }
  | { kind: "group_request"; groupId: string; from: string; to: string }
  | { kind: "group_welcome"; groupId: string; from: string; to: string };

type Who = { user_id: string; display_name: string; left_at: string | null; notifications_on: boolean };

const nothing = (): PushCounts => ({ sent: 0, failed: 0, removed: 0 });

export async function pushToMember(admin: SupabaseClient, push: GroupPush): Promise<PushCounts> {
  if (push.from === push.to) return nothing();
  const pair = [push.from, push.to];

  const { data: members, error: membersError } = await admin.from("reading_group_members")
    .select("user_id, display_name, left_at, notifications_on").eq("group_id", push.groupId).in("user_id", pair);
  if (membersError || !Array.isArray(members)) return nothing();
  const sender = (members as Who[]).find((row) => row.user_id === push.from);
  const receiver = (members as Who[]).find((row) => row.user_id === push.to);
  if (receiver === undefined || (receiver.left_at ?? null) !== null || receiver.notifications_on !== true) {
    return nothing();
  }
  const senderIsMember = sender !== undefined && (sender.left_at ?? null) === null;
  // A request's sender is a waiting asker, not a member, named as they asked; every other push's sender is a member.
  const name = push.kind === "group_request"
    ? (senderIsMember ? null : await askerName(admin, push.groupId, push.from))
    : (senderIsMember ? sender.display_name : null);
  if (name === null) return nothing();

  const { data: blocks, error: blocksError } = await admin.from("user_blocks").select("blocker_id, blocked_id")
    .in("blocker_id", pair).in("blocked_id", pair);
  if (blocksError || !Array.isArray(blocks)) return nothing();
  if ((blocks as { blocker_id: string; blocked_id: string }[]).some((row) => row.blocker_id !== row.blocked_id)) {
    return nothing();
  }

  const { data: group, error: groupError } = await admin.from("reading_groups").select("name").eq("id", push.groupId)
    .maybeSingle();
  if (groupError || group === null) return nothing();

  const { data: tokens, error: tokensError } = await admin.from("push_tokens").select(PUSH_TOKEN_COLUMNS)
    .eq("user_id", push.to);
  if (tokensError || !Array.isArray(tokens) || tokens.length === 0) return nothing();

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
  }
}

// Supabase's Edge Runtime keeps the instance alive for work handed to EdgeRuntime.waitUntil after the answer has gone out. Plain
// Deno (the tests, a local run) has none: the work then runs detached, and a test awaits it through the fake it installs.
type EdgeRuntimeLike = { waitUntil?: (promise: Promise<unknown>) => void };

// The push behind the answer, and its own log line: the same requestId, the reason "push", the action that caused it, the
// counts and the time, also when nothing was sent. Never a token, a name, a group, a line or an id.
export function pushBehind(
  admin: SupabaseClient,
  context: { requestId: string; userHash: string | null; action: GroupAction | null },
  push: GroupPush,
): void {
  const started = Date.now();
  const work = pushToMember(admin, push).catch(nothing).then((counts) => {
    writeLog(blankLogLine({
      requestId: context.requestId,
      status: 200,
      reason: "push",
      user: context.userHash,
      totalMs: Date.now() - started,
      groupAction: context.action,
      kindness: null,
      reportOutcome: null,
      pushSent: counts.sent,
      pushFailed: counts.failed,
      pushRemoved: counts.removed,
      pushMs: Date.now() - started,
    }));
  }).catch(() => undefined);
  (globalThis as { EdgeRuntime?: EdgeRuntimeLike }).EdgeRuntime?.waitUntil?.(work);
}
