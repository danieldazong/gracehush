import { createAdmin } from "../admin.ts";
import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import { geminiError, installWorld, type World } from "../../process-entry/testing/fakes.ts";
import { PUSH_LIMITS, type PushMessage, pushTiming, type PushTokenRow, pushToTokens } from "./expo.ts";

// Expo's push service (prompt 48, Decisions 1 and 11): one message per token, at most 100 a request; each ticket kept on its
// token; the receipts that are due read first, at most 1,000 ids a request; a token Expo reports as DeviceNotRegistered deleted;
// the access token sent only when it is set; and nothing Expo does ever throws.

const USER = "user_push_owner";
const GROUP = "b0000000-0000-4000-8000-0000000000aa";
const MESSAGE: PushMessage = {
  body: "Dana R. replied to your post in Morning readers.",
  threadId: GROUP,
  data: { kind: "group_reply", groupId: GROUP, day: 12 },
};

type Row = Record<string, unknown>;

function flow(work: (world: World) => Promise<void>) {
  return async () => {
    const world = installWorld();
    world.seedUser(USER);
    try {
      await work(world);
    } finally {
      world.restore();
    }
  };
}

const tokenOf = (n: number | string) => `ExponentPushToken[pushtest-${n}]`;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function seedToken(world: World, token: string, fields: Row = {}): Row {
  const row: Row = {
    token,
    user_id: USER,
    platform: "ios",
    updated_at: world.now(),
    last_ticket_id: null,
    last_ticket_at: null,
    ...fields,
  };
  world.pushTokens.push(row);
  return row;
}

const rowsOf = (world: World): PushTokenRow[] =>
  world.pushTokens.map((row) => ({
    token: String(row.token),
    last_ticket_id: (row.last_ticket_id ?? null) as string | null,
    last_ticket_at: (row.last_ticket_at ?? null) as string | null,
  }));

const sends = (world: World) => world.expoCalls.filter((call) => call.url.pathname === "/--/api/v2/push/send");
const receiptCalls = (world: World) =>
  world.expoCalls.filter((call) => call.url.pathname === "/--/api/v2/push/getReceipts");

Deno.test(
  "send: one message per token with the body, the default sound, the thread and the data, nothing else; each ticket kept",
  flow(async (world) => {
    seedToken(world, tokenOf(1));
    seedToken(world, tokenOf(2));
    const counts = await pushToTokens(createAdmin(), rowsOf(world), MESSAGE);
    assertEquals(counts, { sent: 2, failed: 0, removed: 0 });
    assertEquals(world.expoCalls.length, 1);
    const call = sends(world)[0];
    assertEquals(call.url.href, "https://exp.host/--/api/v2/push/send");
    assertEquals(call.method, "POST");
    assertEquals(call.headers.get("content-type"), "application/json");
    assertEquals(call.headers.get("accept"), "application/json");
    assertEquals(
      call.json,
      [1, 2].map((n) => ({
        to: tokenOf(n),
        body: MESSAGE.body,
        sound: "default",
        threadId: GROUP,
        data: MESSAGE.data,
      })),
    );
    // No title (iOS heads it with GraceHush) and no badge.
    assert(!call.text.includes("title") && !call.text.includes("badge"), call.text);
    for (const [index, row] of world.pushTokens.entries()) {
      assertEquals(row.last_ticket_id, world.expoSent[index].ticket);
      assert(typeof row.last_ticket_at === "string" && Date.now() - Date.parse(row.last_ticket_at) < 60_000);
    }
  }),
);

Deno.test(
  "send: at most 100 messages a request",
  flow(async (world) => {
    for (let n = 0; n < 150; n += 1) seedToken(world, tokenOf(n));
    const counts = await pushToTokens(createAdmin(), rowsOf(world), MESSAGE);
    assertEquals(counts, { sent: 150, failed: 0, removed: 0 });
    assertEquals(sends(world).map((call) => (call.json as unknown[]).length), [PUSH_LIMITS.messagesPerSend, 50]);
  }),
);

Deno.test(
  "send: a ticket that says DeviceNotRegistered deletes its token; another error counts as failed and keeps it",
  flow(async (world) => {
    seedToken(world, tokenOf("gone"));
    seedToken(world, tokenOf("busy"));
    seedToken(world, tokenOf("fine"));
    world.expoQueue.push({
      kind: "json",
      status: 200,
      body: {
        data: [
          { status: "error", message: "not registered", details: { error: "DeviceNotRegistered" } },
          { status: "error", message: "too fast", details: { error: "MessageRateExceeded" } },
          { status: "ok", id: "ticket-fine" },
        ],
      },
    });
    const counts = await pushToTokens(createAdmin(), rowsOf(world), MESSAGE);
    assertEquals(counts, { sent: 1, failed: 2, removed: 1 });
    assertEquals(world.pushTokens.map((row) => [row.token, row.last_ticket_id]), [
      [tokenOf("busy"), null],
      [tokenOf("fine"), "ticket-fine"],
    ]);
  }),
);

Deno.test(
  "receipts: a ticket from 15 minutes to 24 hours old is read first; DeviceNotRegistered deletes its token, sent nothing",
  flow(async (world) => {
    seedToken(world, tokenOf("due-gone"), { last_ticket_id: "receipt-gone", last_ticket_at: minutesAgo(20) });
    seedToken(world, tokenOf("due-ok"), { last_ticket_id: "receipt-ok", last_ticket_at: minutesAgo(23 * 60) });
    seedToken(world, tokenOf("fresh"), { last_ticket_id: "receipt-fresh", last_ticket_at: minutesAgo(5) });
    seedToken(world, tokenOf("stale"), { last_ticket_id: "receipt-stale", last_ticket_at: minutesAgo(25 * 60) });
    seedToken(world, tokenOf("none"));
    world.expoReceipts.set("receipt-gone", {
      status: "error",
      message: "not registered",
      details: { error: "DeviceNotRegistered" },
    });
    world.expoReceipts.set("receipt-ok", { status: "ok" });
    world.expoReceipts.set("receipt-fresh", { status: "error", details: { error: "DeviceNotRegistered" } });
    world.expoReceipts.set("receipt-stale", { status: "error", details: { error: "DeviceNotRegistered" } });

    const counts = await pushToTokens(createAdmin(), rowsOf(world), MESSAGE);
    assertEquals(counts, { sent: 4, failed: 0, removed: 1 });
    assertEquals(world.expoCalls.map((call) => call.url.pathname), [
      "/--/api/v2/push/getReceipts",
      "/--/api/v2/push/send",
    ]);
    assertEquals(
      receiptCalls(world)[0].json,
      { ids: ["receipt-gone", "receipt-ok"] },
      "only the receipts that are due",
    );
    assertEquals(
      (sends(world)[0].json as Row[]).map((message) => message.to),
      [tokenOf("due-ok"), tokenOf("fresh"), tokenOf("stale"), tokenOf("none")],
    );
    assert(!world.pushTokens.some((row) => row.token === tokenOf("due-gone")));
  }),
);

Deno.test(
  "receipts: at most 1,000 ids a request; a receipts call that fails stops nothing",
  flow(async (world) => {
    for (let n = 0; n < 1_001; n += 1) {
      seedToken(world, tokenOf(n), { last_ticket_id: `receipt-${n}`, last_ticket_at: minutesAgo(30) });
    }
    // Both receipts calls and every send fail, so nothing is written back.
    for (let n = 0; n < 13; n += 1) world.expoQueue.push(geminiError(503));
    const counts = await pushToTokens(createAdmin(), rowsOf(world), MESSAGE);
    assertEquals(counts, { sent: 0, failed: 1_001, removed: 0 });
    assertEquals(receiptCalls(world).map((call) => (call.json as { ids: string[] }).ids.length), [1_000, 1]);
    assertEquals(sends(world).length, 11);
  }),
);

Deno.test(
  "a failing, refusing or silent Expo never throws: its messages count as failed",
  flow(async (world) => {
    seedToken(world, tokenOf(1));
    seedToken(world, tokenOf(2));
    const replies = [
      { kind: "network" as const },
      geminiError(503),
      geminiError(401, { errors: [{ code: "UNAUTHORIZED", message: "no access token" }] }),
      { kind: "json" as const, status: 200, body: { errors: [{ code: "PUSH_TOO_MANY_NOTIFICATIONS", message: "x" }] } },
      { kind: "json" as const, status: 200, body: { data: [{ status: "ok", id: "only-one" }] } },
      { kind: "json" as const, status: 200, body: "not json at all" },
      { kind: "hang" as const },
    ];
    for (const reply of replies) {
      world.expoQueue.push(reply);
      const started = Date.now();
      const counts = await pushToTokens(createAdmin(), rowsOf(world), MESSAGE);
      assertEquals(counts, { sent: 0, failed: 2, removed: 0 }, JSON.stringify(reply));
      assert(Date.now() - started < pushTiming.requestMs + 2_000, "within the time limit");
    }
    assertEquals(world.pushTokens.map((row) => row.last_ticket_id), [null, null]);
  }),
);

Deno.test(
  "the access token goes as a Bearer token on every request only while EXPO_ACCESS_TOKEN is set",
  flow(async (world) => {
    seedToken(world, tokenOf("due"), { last_ticket_id: "receipt-due", last_ticket_at: minutesAgo(30) });
    world.expoReceipts.set("receipt-due", { status: "ok" });
    await pushToTokens(createAdmin(), rowsOf(world), MESSAGE);
    assertEquals(world.expoCalls.map((call) => call.headers.get("authorization")), [null, null]);

    Deno.env.set("EXPO_ACCESS_TOKEN", "   ");
    world.pushTokens[0].last_ticket_at = minutesAgo(30);
    await pushToTokens(createAdmin(), rowsOf(world), MESSAGE);
    assertEquals(
      world.expoCalls.slice(2).map((call) => call.headers.get("authorization")),
      [null, null],
      "blank: unset",
    );

    Deno.env.set("EXPO_ACCESS_TOKEN", "expo-test-access-token");
    world.pushTokens[0].last_ticket_at = minutesAgo(30);
    await pushToTokens(createAdmin(), rowsOf(world), MESSAGE);
    assertEquals(world.expoCalls.slice(4).map((call) => call.url.pathname), [
      "/--/api/v2/push/getReceipts",
      "/--/api/v2/push/send",
    ]);
    assertEquals(world.expoCalls.slice(4).map((call) => call.headers.get("authorization")), [
      "Bearer expo-test-access-token",
      "Bearer expo-test-access-token",
    ]);
  }),
);

Deno.test(
  "no token: nothing is asked of Expo",
  flow(async (world) => {
    assertEquals(await pushToTokens(createAdmin(), [], MESSAGE), { sent: 0, failed: 0, removed: 0 });
    assertEquals(world.expoCalls.length, 0);
  }),
);
