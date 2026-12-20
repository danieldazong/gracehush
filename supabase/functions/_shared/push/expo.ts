import type { SupabaseClient } from "@supabase/supabase-js";

// Expo's push service (prompt 48, Decisions 1 and 11): the server sends a notification through Expo, which delivers it through
// Apple. A general module: it knows tokens and one message, never who or what the message is about (prompt 50 adds its own
// kind).
//
// Before a send, the receipts that are due are read: a token whose last ticket is between 15 minutes and 24 hours old (Expo
// makes a receipt about 15 minutes after a send and keeps it 24 hours). Then one message per token, at most 100 a request, each
// request within pushTiming.requestMs. Each ticket's id is stored on its token, and a token Expo reports as DeviceNotRegistered,
// in a ticket or a receipt, is deleted. With the secret EXPO_ACCESS_TOKEN set, every request carries it (Expo's "Enhanced
// Security for Push Notifications"). It never throws and answers counts only: a push that fails never fails the action that
// caused it. Read on 2026-12-19 from docs.expo.dev/push-notifications/sending-notifications/.

export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
export const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

export const PUSH_LIMITS = {
  messagesPerSend: 100,
  idsPerReceipts: 1_000,
  receiptReadyMs: 15 * 60 * 1000,
  receiptKeptMs: 24 * 60 * 60 * 1000,
} as const;

// Each request to Expo ends within requestMs (the tests shorten it).
export const pushTiming = { requestMs: 5_000 };

export const PUSH_TOKEN_COLUMNS = "token, last_ticket_id, last_ticket_at";

export type PushTokenRow = { token: string; last_ticket_id: string | null; last_ticket_at: string | null };

// One notification: the body only (iOS heads it with GraceHush), the default sound, no badge, the thread it stacks in on the
// lock screen, and the data the app opens it with.
export type PushMessage = { body: string; threadId: string; data: Record<string, string | number> };

export type PushCounts = { sent: number; failed: number; removed: number };

type ExpoAnswer = { status?: unknown; id?: unknown; details?: { error?: unknown } | null } | null | undefined;

const notRegistered = (answer: ExpoAnswer) =>
  answer?.status === "error" && answer.details?.error === "DeviceNotRegistered";

export async function pushToTokens(
  admin: SupabaseClient,
  rows: readonly PushTokenRow[],
  message: PushMessage,
): Promise<PushCounts> {
  const counts: PushCounts = { sent: 0, failed: 0, removed: 0 };
  try {
    const gone = await readDueReceipts(admin, rows, counts);
    const live = rows.filter((row) => !gone.has(row.token));
    for (let start = 0; start < live.length; start += PUSH_LIMITS.messagesPerSend) {
      await sendBatch(admin, live.slice(start, start + PUSH_LIMITS.messagesPerSend), message, counts);
    }
  } catch {
    // Nothing here may fail the action: what was counted stands.
  }
  return counts;
}

// One POST to Expo with JSON, within the time limit: its JSON, or null for anything else (no connection, the limit, an answer
// that is not 2xx or not JSON). Expo's own words are never kept: they can name a token.
async function expoPost(url: string, body: unknown): Promise<unknown> {
  const headers: Record<string, string> = { accept: "application/json", "content-type": "application/json" };
  const accessToken = Deno.env.get("EXPO_ACCESS_TOKEN")?.trim();
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(pushTiming.requestMs),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    return await response.json();
  } catch {
    return null;
  }
}

async function deleteToken(admin: SupabaseClient, token: string): Promise<boolean> {
  const { error } = await admin.from("push_tokens").delete().eq("token", token);
  return !error;
}

// Decision 11: the receipts of the last sends that Expo now holds. Answers the tokens it deleted.
async function readDueReceipts(
  admin: SupabaseClient,
  rows: readonly PushTokenRow[],
  counts: PushCounts,
): Promise<Set<string>> {
  const now = Date.now();
  const due = rows.filter((row) => {
    if (row.last_ticket_id === null || row.last_ticket_at === null) return false;
    const age = now - Date.parse(row.last_ticket_at);
    return age >= PUSH_LIMITS.receiptReadyMs && age <= PUSH_LIMITS.receiptKeptMs;
  });
  const gone = new Set<string>();
  for (let start = 0; start < due.length; start += PUSH_LIMITS.idsPerReceipts) {
    const batch = due.slice(start, start + PUSH_LIMITS.idsPerReceipts);
    const answer = await expoPost(EXPO_RECEIPTS_URL, { ids: batch.map((row) => row.last_ticket_id) });
    const receipts = (answer as { data?: unknown } | null)?.data;
    if (typeof receipts !== "object" || receipts === null || Array.isArray(receipts)) continue;
    for (const row of batch) {
      const id = row.last_ticket_id as string;
      const receipt = Object.hasOwn(receipts, id) ? (receipts as Record<string, ExpoAnswer>)[id] : null;
      if (notRegistered(receipt) && await deleteToken(admin, row.token)) {
        gone.add(row.token);
        counts.removed += 1;
      }
    }
  }
  return gone;
}

// One request of at most 100 messages, one per token. Expo answers one ticket per message, in order.
async function sendBatch(
  admin: SupabaseClient,
  batch: readonly PushTokenRow[],
  message: PushMessage,
  counts: PushCounts,
): Promise<void> {
  const answer = await expoPost(
    EXPO_PUSH_URL,
    batch.map((row) => ({
      to: row.token,
      body: message.body,
      sound: "default",
      threadId: message.threadId,
      data: message.data,
    })),
  );
  const tickets = (answer as { data?: unknown } | null)?.data;
  if (!Array.isArray(tickets) || tickets.length !== batch.length) {
    counts.failed += batch.length;
    return;
  }
  const sentAt = new Date().toISOString();
  for (const [index, row] of batch.entries()) {
    const ticket = tickets[index] as ExpoAnswer;
    if (ticket?.status === "ok" && typeof ticket.id === "string" && ticket.id !== "") {
      counts.sent += 1;
      // A ticket that cannot be stored only means its receipt is not read.
      await admin.from("push_tokens").update({ last_ticket_id: ticket.id, last_ticket_at: sentAt }).eq(
        "token",
        row.token,
      );
      continue;
    }
    counts.failed += 1;
    if (notRegistered(ticket) && await deleteToken(admin, row.token)) counts.removed += 1;
  }
}
