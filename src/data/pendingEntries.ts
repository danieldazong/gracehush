import type { HomeEntry, JournalEntry, OutboxItem } from "@/types";

// How an outbox item shows on Journal Home (step 24): as an entry-shaped card, so the offline banner's count, the filters
// and the streak keep working as they are. A reflection's card carries no words (a pending card never shows what was written or
// said: the screen can be seen by someone else) and no scripture, devotional or prayer. An entry of the person's own (prompt
// 44) carries its words and its name, as Prayers' waiting card does, and its day is when it was saved here. `id` is the client
// entry id: the entry has no server id yet, and a card that opens nothing needs only a stable key.
//
// sending            -> the "preparing" card (status processing)
// needs_action       -> the "failed" card, with Review
// everything else    -> the "waiting" card (status pending): queued, held back by the free limit, or waiting for a sign-in
export function toPendingEntry(item: OutboxItem): HomeEntry {
  const created = new Date(item.createdAt).toISOString();
  const own = item.kind === "prayer";
  return {
    id: item.clientEntryId,
    clientEntryId: item.clientEntryId,
    createdAt: created,
    updatedAt: created,
    prayedAt: own ? created : null,
    name: own ? item.name : null,
    inputType: item.inputType,
    transcript: own ? item.text : null,
    dominantEmotion: null,
    status: item.status === "sending" ? "processing" : item.status === "needs_action" ? "failed" : "pending",
    isCrisis: false,
    helpLine: null,
    scripture: null,
    devotional: null,
    prayer: null,
    failureCode: null,
    isLocalOnly: true,
    pending: {
      status: item.status,
      lastErrorCode: item.lastErrorCode,
      serverEntryId: item.serverEntryId,
      resetsAt: item.limitResetsAt === null ? null : new Date(item.limitResetsAt).toISOString(),
      origin: item.origin,
    },
  };
}

// The pending cards first, newest first overall. An entry that has the same client entry id as a pending item is the
// server's copy of that same reflection (it was claimed, or it finished while the item was still being settled): the
// pending card wins while it exists, so one reflection is never listed twice.
export function mergePending(entries: readonly JournalEntry[], pending: readonly HomeEntry[]): HomeEntry[] {
  const unsent = new Set(pending.map((entry) => entry.clientEntryId));
  const rest = entries.filter((entry) => entry.clientEntryId === null || !unsent.has(entry.clientEntryId));
  return [...pending, ...rest].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
