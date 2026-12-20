import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { AppError, type ErrorCode, errorResponse, MESSAGE_BY_CODE } from "./errors.ts";

Deno.test("an error answers { error } and nothing else when it has no details", async () => {
  const response = errorResponse(new AppError("INTERNAL", "db:save_ready:XX000"), "req-1");
  assertEquals(response.status, 500);
  assertEquals(await response.json(), {
    error: { code: "INTERNAL", message: MESSAGE_BY_CODE.INTERNAL, requestId: "req-1" },
  });
});

Deno.test("the 402 carries the saved entry and the week's usage beside error, and its reason stays out of the body", async () => {
  const usage = { used: 3, limit: 3, resetsAt: "2026-10-26T00:00:00.000Z" };
  const error = new AppError("LIMIT_REACHED", "free_limit", { entryId: "entry-1", usage });
  const response = errorResponse(error, "req-2", { "x-test": "1" });
  assertEquals(response.status, 402);
  assertEquals(response.headers.get("x-test"), "1");
  const body = await response.json();
  assertEquals(Object.keys(body).sort(), ["entryId", "error", "usage"]);
  assertEquals(body.error, { code: "LIMIT_REACHED", message: MESSAGE_BY_CODE.LIMIT_REACHED, requestId: "req-2" });
  assertEquals(body.entryId, "entry-1");
  assertEquals(body.usage, usage);
  // The reason is for the log line and nothing else.
  assert(!JSON.stringify(body).includes("free_limit"));
  assertEquals(error.reason, "free_limit");
});

Deno.test("an error built the old way still has no details, and a reason of its own", () => {
  const error = new AppError("TOO_SHORT");
  assertEquals([error.details, error.reason, error.status], [null, "too_short", 422]);
});

Deno.test("SCHOLAR_UNAVAILABLE (step 38) is a calm 503 with no details", async () => {
  const response = errorResponse(new AppError("SCHOLAR_UNAVAILABLE", "scholar:off"), "req-3");
  assertEquals(response.status, 503);
  assertEquals(await response.json(), {
    error: {
      code: "SCHOLAR_UNAVAILABLE",
      message: "Scholar is resting right now. Please try again later.",
      requestId: "req-3",
    },
  });
});

Deno.test("SCHOLAR_ADULTS_ONLY (2026-11-11) is a calm 403 with no details, and it never names a reason", async () => {
  const response = errorResponse(new AppError("SCHOLAR_ADULTS_ONLY", "scholar:adults_only"), "req-4");
  assertEquals(response.status, 403);
  const body = await response.json();
  assertEquals(Object.keys(body), ["error"]);
  assertEquals(body.error.code, "SCHOLAR_ADULTS_ONLY");
  assertEquals(body.error.message, MESSAGE_BY_CODE.SCHOLAR_ADULTS_ONLY);
  assert(!JSON.stringify(body).includes("adults_only"));
  assert(!/under 18|age/i.test(body.error.message), "the shared message names no age");
});

Deno.test("reading groups (prompt 47): each code has its status and a calm message that names no one", async () => {
  const expected: [ErrorCode, number][] = [
    ["GROUPS_OFF", 503],
    ["BARRED", 403],
    ["LINK", 422],
    ["INVITE_INVALID", 404],
    ["GROUP_FULL", 409],
    ["JOURNEY_OTHER_YEAR", 409],
    ["JOURNEY_IN_GROUP", 409],
    ["PLAN_LIMIT", 409],
    ["NOT_MEMBER", 403],
  ];
  for (const [code, status] of expected) {
    const response = errorResponse(new AppError(code, "groups:test"), "req-5");
    assertEquals(response.status, status, code);
    const body = await response.json();
    assertEquals(Object.keys(body), ["error"]);
    assertEquals(body.error.message, MESSAGE_BY_CODE[code]);
    assert(!JSON.stringify(body).includes("groups:test"), "the reason stays out of the body");
    assert(/’/.test(body.error.message) || !/'/.test(body.error.message), `${code}: typographic apostrophes`);
  }
  assert(MESSAGE_BY_CODE.BARRED.includes("support@nouvrix.com"), "a barred person can write to GraceHush");
});
