import type { SupabaseClient } from "@supabase/supabase-js";

import { nothingSent } from "../push/behind.ts";
import { PUSH_TOKEN_COLUMNS, type PushCounts, type PushTokenRow, pushToTokens } from "../push/expo.ts";
import {
  friendAcceptedWords,
  friendRequestWords,
  prayedWords,
  prayerAnsweredWords,
  prayerAskedWords,
} from "../push/words.ts";

// The pushes of friends, sent behind the answer. Prompt 55 (Decision 12): to a person someone asked, and to the one who had asked
// when the other says yes. Prompt 56 (Decision 11): a prayer request to the friends it was shared with, a friend's prayer to the one who
// asked for it, and an answer to the friends who prayed. Nothing else is pushed: never "Not now", a friend removed, a block, a
// report, or a request that was not shared. The sender must be in Friends, and so must everyone it goes to, with the notifications
// of Friends on. The words hold the sender's name for friends, which was screened when it was set, and nothing else, never a word of
// a request; the data holds the kind alone, so a tap opens the Friends view and names nobody.

export type FriendPush =
  | { kind: "friend_request" | "friend_accepted"; from: string; to: string }
  | { kind: "prayer_request" | "prayer_prayed" | "prayer_answered"; from: string; requestId: string };

const WORDS: Record<FriendPush["kind"], (name: string) => string> = {
  friend_request: friendRequestWords,
  friend_accepted: friendAcceptedWords,
  prayer_request: prayerAskedWords,
  prayer_prayed: prayedWords,
  prayer_answered: prayerAnsweredWords,
};

type Who = { user_id: string; display_name: string; notifications_on: boolean };

// Whom a push goes to. A request's friends, and those who prayed, are the database's to say, by the one rule of who sees a request
// (prayer_request_audience): never someone who is a friend no longer.
async function receiversOf(admin: SupabaseClient, push: FriendPush): Promise<string[]> {
  if ("to" in push) return [push.to];
  if (push.kind === "prayer_prayed") {
    const { data } = await admin.from("prayer_requests").select("user_id").eq("id", push.requestId).maybeSingle();
    return data === null ? [] : [(data as { user_id: string }).user_id];
  }
  const { data } = await admin.rpc("prayer_request_audience", {
    p_request: push.requestId,
    p_prayed: push.kind === "prayer_answered",
  });
  return Array.isArray(data) ? data as string[] : [];
}

export async function pushToFriends(admin: SupabaseClient, push: FriendPush): Promise<PushCounts> {
  const receivers = await receiversOf(admin, push);
  if (receivers.length === 0) return nothingSent();
  const { data: people, error } = await admin.from("friend_profiles").select("user_id, display_name, notifications_on")
    .in("user_id", [push.from, ...receivers]);
  if (error || !Array.isArray(people)) return nothingSent();
  const sender = (people as Who[]).find((row) => row.user_id === push.from);
  const told = (people as Who[]).filter((row) => row.user_id !== push.from && row.notifications_on === true);
  if (sender === undefined || told.length === 0) return nothingSent();

  const { data: tokens, error: tokensError } = await admin.from("push_tokens").select(PUSH_TOKEN_COLUMNS)
    .in("user_id", told.map((row) => row.user_id));
  if (tokensError || !Array.isArray(tokens) || tokens.length === 0) return nothingSent();

  return await pushToTokens(admin, tokens as PushTokenRow[], {
    body: WORDS[push.kind](sender.display_name),
    threadId: "friends",
    data: { kind: push.kind },
  });
}
