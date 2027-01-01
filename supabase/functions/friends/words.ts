import { AppError, type ErrorCode } from "../_shared/errors.ts";

// The migration's functions answer one word each (prompt 55). Each refusal has the contract's code; the words that are answers
// ("asked", "waiting", "made", "friends", "passed") the handler takes itself. Asked by a code, "invalid" is the code's fault
// (INVITE_INVALID, the same for a block and a bar, so neither is told); asked by a person's id, there is nobody to ask (NOT_FOUND).

export type FriendRpc =
  | "ask-code"
  | "ask-member"
  | "answer"
  | "invite-link"
  | "share-request"
  | "pray"
  | "share"
  | "heart";

const ASK: Record<string, ErrorCode> = {
  self: "INVALID_REQUEST",
  no_profile: "INVALID_REQUEST",
  closed: "FRIENDS_CLOSED",
  full: "FRIENDS_FULL",
  limit: "RATE_LIMITED",
};

const CODES: Record<FriendRpc, Record<string, ErrorCode>> = {
  "ask-code": { ...ASK, invalid: "INVITE_INVALID" },
  "ask-member": { ...ASK, invalid: "NOT_FOUND" },
  answer: { gone: "NOT_FOUND", no_profile: "INVALID_REQUEST", full: "FRIENDS_FULL" },
  "invite-link": { no_profile: "NOT_FOUND", closed: "FRIENDS_CLOSED", full: "FRIENDS_FULL", limit: "RATE_LIMITED" },
  // Prompt 56. A request that is not shown to the person and one that was answered are both gone from their list.
  "share-request": { limit: "RATE_LIMITED", nobody: "NOT_FOUND" },
  pray: { invalid: "NOT_FOUND", answered: "NOT_FOUND" },
  // Prompt 57. Nobody to share with, and a share that is gone, over or not a friend's.
  share: { nobody: "NOT_FOUND" },
  heart: { invalid: "NOT_FOUND" },
};

// What a word the database answered means. A word this function does not know is an error of ours: INTERNAL, and the log says
// only that it was unknown.
export function refusalFor(rpc: FriendRpc, word: string): AppError {
  const code = Object.hasOwn(CODES[rpc], word) ? CODES[rpc][word] : undefined;
  return code === undefined ? new AppError("INTERNAL", `rpc:${rpc}:unknown`) : new AppError(code, `rpc:${rpc}:${word}`);
}
