import { assertEquals, expectAppError } from "../process-entry/testing/assert.ts";
import { refusalFor } from "./words.ts";

// The migration's functions answer one word each (Decision 4's refusals among them); the function answers the contract's
// code for each. A word the function does not know is an error of ours, never a pass.

Deno.test("words: every word of create_reading_group, join_reading_group and leave_reading_group has its code", () => {
  const expected: [Parameters<typeof refusalFor>[0], string, string][] = [
    ["create", "journey_missing", "NOT_FOUND"],
    ["create", "journey_grouped", "JOURNEY_IN_GROUP"],
    ["create", "plan_running", "INVALID_REQUEST"],
    ["create", "plan_limit", "PLAN_LIMIT"],
    ["join", "invalid", "INVITE_INVALID"],
    ["join", "removed", "INVITE_INVALID"],
    ["join", "full", "GROUP_FULL"],
    ["join", "other_group", "JOURNEY_IN_GROUP"],
    ["join", "other_year", "JOURNEY_OTHER_YEAR"],
    ["join", "plan_limit", "PLAN_LIMIT"],
    ["leave", "invalid", "NOT_FOUND"],
    ["leave", "not_member", "NOT_MEMBER"],
  ];
  for (const [rpc, word, code] of expected) {
    const error = refusalFor(rpc, word);
    assertEquals([error.code, error.reason], [code, `rpc:${rpc}:${word}`], `${rpc} ${word}`);
  }
});

Deno.test("words: a word the function does not know is INTERNAL, and it never names what came back", async () => {
  await expectAppError(() => Promise.reject(refusalFor("join", "something new")), "INTERNAL", "rpc:join:unknown");
  await expectAppError(() => Promise.reject(refusalFor("create", "ok")), "INTERNAL", "rpc:create:unknown");
});

Deno.test("words (prompt 50): the door's refusals by a group's id, ask, answer and the listing have their codes", () => {
  const expected: [Parameters<typeof refusalFor>[0], string, string][] = [
    ["join-by-id", "invalid", "NOT_TAKING_MEMBERS"],
    ["join-by-id", "removed", "NOT_TAKING_MEMBERS"],
    ["join-by-id", "full", "GROUP_FULL"],
    ["join-by-id", "other_group", "JOURNEY_IN_GROUP"],
    ["join-by-id", "other_year", "JOURNEY_OTHER_YEAR"],
    ["join-by-id", "plan_limit", "PLAN_LIMIT"],
    ["ask", "closed", "NOT_TAKING_MEMBERS"],
    ["ask", "full", "GROUP_FULL"],
    ["answer", "full", "GROUP_FULL"],
    ["answer", "gone", "NOT_FOUND"],
    ["answer", "not_leader", "NOT_FOUND"],
    ["listing", "not_leader", "NOT_FOUND"],
  ];
  for (const [rpc, word, code] of expected) {
    const error = refusalFor(rpc, word);
    assertEquals([error.code, error.reason], [code, `rpc:${rpc}:${word}`], `${rpc} ${word}`);
  }
  for (const [rpc, word] of [["ask", "ok"], ["ask", "waiting"], ["answer", "welcomed"], ["listing", "ok"]] as const) {
    assertEquals(refusalFor(rpc, word).code, "INTERNAL", `${rpc} ${word} is answered by the function itself`);
  }
});
