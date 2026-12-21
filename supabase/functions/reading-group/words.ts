import { AppError, type ErrorCode } from "../_shared/errors.ts";

// The migration's functions answer one word each (prompt 47). Each refusal has the contract's code; "ok", "deleted", "member"
// and "code_taken" the handler answers itself. Decision 4's rules are also checked before the kindness check (`ruleRefusal`),
// so a refusal costs no second model call; the database checks them again with the group's row locked, and its word wins.
// send_group_encouragement (prompt 48) answers "sent" or a refusal: a block, yourself and a member who is not in the group read
// as NOT_FOUND, so a block is never told.
//
// Prompt 50: a join by a group's id ("join-by-id") answers the door's one refusal, NOT_TAKING_MEMBERS, where a join by code
// says the invitation is not valid; ask_reading_group, answer_reading_group_request and set_reading_group_listing ("listing")
// answer their refusals, and "ok", "waiting", "member", "welcomed", "declined" and "lapsed" the handler answers itself.

export type GroupRpc = "create" | "join" | "join-by-id" | "leave" | "encourage" | "ask" | "answer" | "listing";

const JOIN: Record<string, ErrorCode> = {
  invalid: "INVITE_INVALID",
  removed: "INVITE_INVALID",
  full: "GROUP_FULL",
  other_group: "JOURNEY_IN_GROUP",
  other_year: "JOURNEY_OTHER_YEAR",
  plan_limit: "PLAN_LIMIT",
};

const CODES: Record<GroupRpc, Record<string, ErrorCode>> = {
  create: {
    journey_missing: "NOT_FOUND",
    journey_grouped: "JOURNEY_IN_GROUP",
    plan_running: "INVALID_REQUEST",
    plan_limit: "PLAN_LIMIT",
  },
  join: JOIN,
  "join-by-id": { ...JOIN, invalid: "NOT_TAKING_MEMBERS", removed: "NOT_TAKING_MEMBERS" },
  leave: {
    invalid: "NOT_FOUND",
    not_member: "NOT_MEMBER",
  },
  encourage: {
    already: "ENCOURAGED_RECENTLY",
    not_welcome: "NOT_WELCOME",
    not_member: "NOT_MEMBER",
    no_recipient: "NOT_FOUND",
    blocked: "NOT_FOUND",
  },
  ask: {
    closed: "NOT_TAKING_MEMBERS",
    full: "GROUP_FULL",
  },
  answer: {
    full: "GROUP_FULL",
    gone: "NOT_FOUND",
    not_leader: "NOT_FOUND",
  },
  listing: {
    not_leader: "NOT_FOUND",
    // Prompt 50b: a group three people reported is delisted for good; the sheet shows the same line as for a struck leader.
    delisted: "LISTING_REFUSED",
  },
};

// What a word the database answered means. A word this function does not know is an error of ours: INTERNAL, and the log says
// only that it was unknown.
export function refusalFor(rpc: GroupRpc, word: string): AppError {
  const code = Object.hasOwn(CODES[rpc], word) ? CODES[rpc][word] : undefined;
  return code === undefined ? new AppError("INTERNAL", `rpc:${rpc}:unknown`) : new AppError(code, `rpc:${rpc}:${word}`);
}

// The same refusal, found by the function's own check before the kindness check.
export function ruleRefusal(rpc: GroupRpc, word: string): AppError {
  const code = Object.hasOwn(CODES[rpc], word) ? CODES[rpc][word] : undefined;
  return code === undefined ? new AppError("INTERNAL", `rule:${rpc}:unknown`) : new AppError(code, word);
}
