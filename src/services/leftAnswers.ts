import { copy } from "@/constants/copy";
import { navigationRef } from "@/navigation/navigationRef";
import { getSupabaseUserId } from "@/services/supabaseClient";
import { type LeftHeavy, type LeftPost, useLeftAnswerStore } from "@/store/leftAnswerStore";
import type { HelpKind } from "@/types";

// The answers that come after their page was left (2026-12-30). A screen that sent words and is no longer the one in front hands the
// answer over here instead of showing it. `account` is who sent the words: an answer for an account that has signed out since is
// dropped, so nobody meets another person's words. Nothing here is logged, and no event is sent.

// A heavy moment's private sheet, over whatever screen the person is on: a page of its own (HeavyMomentScreen) and not a Modal, which iOS
// would not show over another one or over New Entry.
export function showHeavyAway(account: string | null, heavy: LeftHeavy): void {
  if (account === null || getSupabaseUserId() !== account) return;
  useLeftAnswerStore.getState().setHeavy(heavy);
  openHeavyMoment();
}

// The page itself, while there is something for it to say and the signed-in screens are there.
export function openHeavyMoment(): void {
  if (useLeftAnswerStore.getState().heavy === null) return;
  if (!navigationRef.isReady() || !navigationRef.getRootState()?.routeNames.includes("HeavyMoment")) return;
  navigationRef.navigate("HeavyMoment");
}

// A comment that was not shared: its words wait for that day's writing box, and a heavy one opens its private sheet.
export function leaveComment(account: string | null, post: LeftPost, helpKind: HelpKind | null): void {
  if (account === null || getSupabaseUserId() !== account) return;
  useLeftAnswerStore.getState().leavePost(post);
  if (helpKind !== null) showHeavyAway(account, { helpKind, line: copy.groups.heavy.line, words: post.words, post });
}
