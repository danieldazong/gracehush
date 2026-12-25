import type { SupabaseClient } from "@supabase/supabase-js";

import { nothingSent } from "../push/behind.ts";
import { PUSH_TOKEN_COLUMNS, type PushCounts, type PushTokenRow, pushToTokens } from "../push/expo.ts";
import { friendAcceptedWords, friendRequestWords } from "../push/words.ts";

// The two pushes of friends (prompt 55, Decision 12), sent behind the answer: to a person someone asked, and to the one who had
// asked when the other says yes. Nothing else is pushed: never "Not now", a friend removed, a block or a report. Both people must be
// in Friends, and the one it goes to keeps the notifications of Friends on. The words hold the sender's name for friends, which was
// screened when it was set, and nothing else; the data holds the kind alone, so a tap opens the Friends view and names nobody.

export type FriendPush = { kind: "friend_request" | "friend_accepted"; from: string; to: string };

type Who = { user_id: string; display_name: string; notifications_on: boolean };

export async function pushToFriend(admin: SupabaseClient, push: FriendPush): Promise<PushCounts> {
  const { data: people, error } = await admin.from("friend_profiles").select("user_id, display_name, notifications_on")
    .in("user_id", [push.from, push.to]);
  if (error || !Array.isArray(people)) return nothingSent();
  const sender = (people as Who[]).find((row) => row.user_id === push.from);
  const receiver = (people as Who[]).find((row) => row.user_id === push.to);
  if (sender === undefined || receiver?.notifications_on !== true) return nothingSent();

  const { data: tokens, error: tokensError } = await admin.from("push_tokens").select(PUSH_TOKEN_COLUMNS)
    .eq("user_id", push.to);
  if (tokensError || !Array.isArray(tokens) || tokens.length === 0) return nothingSent();

  const words = push.kind === "friend_request" ? friendRequestWords : friendAcceptedWords;
  return await pushToTokens(admin, tokens as PushTokenRow[], {
    body: words(sender.display_name),
    threadId: "friends",
    data: { kind: push.kind },
  });
}
