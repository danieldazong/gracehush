import { randomUUID } from "expo-crypto";

import { friends } from "@/api/journalApi";
import { TAKE_BACK_DELAYS_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { ask, changed, done, readFriends, refreshFriends, screened } from "@/data/friendRepository";
import type { GroupOutcome } from "@/data/groupRepository";
import { myUserId } from "@/data/groupRemote";
import { enqueue } from "@/db/outbox";
import { track } from "@/services/analytics";
import { subscribe, syncNow, type SyncEvent } from "@/services/syncEngine";
import { useFriendStore } from "@/store/friendStore";
import type { FriendsHomeResponse, GroupReportReason, OwnPrayerRequest } from "@/types";

// Prayer requests among friends on the phone (prompt 56): what friends ask of the person, what they asked themselves, and the copy of
// a request kept in their own Prayers. They come with the friends (`home`) and are held as the friends are, in memory for this sign-in
// alone: a friend's words are never written to the phone. Everything needs the internet, but for the copy, which is an entry like any
// other and waits in the outbox.
//
// The server screens a request and an answer's line before anything else is decided about them. A heavy one is kept nowhere here
// either: no event, no notice, no log line, no copy; its words stay where they were typed.

const lines = copy.friends.prayer.errors;

// ---------------------------------------------------------------------------------------------------------------- the draft

// What is being asked: the words, the friends chosen (null: all of them), and whether a copy is kept in Prayers.
export type PrayerDraft = { words: string; friends: string[] | null; keep: boolean };

const EMPTY: PrayerDraft = { words: "", friends: null, keep: true };
let draft: PrayerDraft = EMPTY;
// The last request sent and the id it went under, until the server has said it is shared: the same words to the same friends go under
// the same id, so an answer lost on the way never shares twice. Anything changed is another request.
let sent: { what: string; requestId: string } | null = null;

export const readDraft = (): PrayerDraft => draft;
export function keepDraft(next: PrayerDraft): void {
  draft = next;
}
export function dropDraft(): PrayerDraft {
  draft = EMPTY;
  sent = null;
  return draft;
}

// ---------------------------------------------------------------------------------------------------------------- the copy in Prayers

// The copies on their way to Prayers, each by its own id with the request it was made of.
const copies = new Map<string, string>();
let stopListening: (() => void) | null = null;

// The same words as a prayer of the person's own, through the outbox like any other. False when the phone could not save it.
async function keepCopy(requestId: string, text: string): Promise<boolean> {
  const clientEntryId = randomUUID();
  try {
    await enqueue({ clientEntryId, inputType: "text", text, kind: "prayer", name: null, editOf: null, origin: "prayers" });
  } catch {
    return false;
  }
  copies.set(clientEntryId, requestId);
  stopListening ??= subscribe(copyFinished);
  void syncNow("submit");
  return true;
}

// The copy is screened again on its own path. When that finds heavy what the first screening called clear, the entry is a heavy moment
// like any other, and the request is taken back from the friends at once and quietly (Decision 9): nothing is said, here or there.
function copyFinished(event: SyncEvent): void {
  if (event.type !== "finished") return;
  const requestId = copies.get(event.clientEntryId);
  if (requestId === undefined) return;
  copies.delete(event.clientEntryId);
  if (event.isCrisis) void takeBack(requestId);
}

async function takeBack(requestId: string): Promise<void> {
  const me = myUserId();
  for (const delay of TAKE_BACK_DELAYS_MS) {
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    if (myUserId() !== me) return;
    if ((await removeRequest(requestId)).kind === "ok") return;
  }
}

// Sign-out (signOutCleanup): the draft with every word of it, and the copies waited for.
export function forgetPrayerMemory(): void {
  dropDraft();
  copies.clear();
  stopListening?.();
  stopListening = null;
}

// ---------------------------------------------------------------------------------------------------------------- the five actions

type Prayers = FriendsHomeResponse["prayers"];
const inPrayers = (change: (prayers: Prayers) => Prayers) =>
  changed((home) => ({ ...home, prayers: change(home.prayers) }));

// A request that is gone, ended or answered meanwhile: the lists are read again.
function readAgainWhenGone(outcome: GroupOutcome<unknown>): void {
  if (outcome.kind === "error" && outcome.code === "NOT_FOUND") void refreshFriends(true);
}

// Shares the draft. `kept` is false when the copy was wanted and the phone could not save it: the request is shared all the same. While
// it is on its way the store says so (`sharing`), on every screen it could be asked from again.
export async function shareRequest(): Promise<GroupOutcome<{ kept: boolean }>> {
  const { setSharing } = useFriendStore.getState();
  setSharing(true);
  try {
    return await shareDraft();
  } finally {
    setSharing(false);
  }
}

async function shareDraft(): Promise<GroupOutcome<{ kept: boolean }>> {
  const { keep, friends: chosen } = draft;
  const text = draft.words.trim();
  const what = JSON.stringify([text, chosen]);
  if (sent?.what !== what) sent = { what, requestId: randomUUID() };
  const { requestId } = sent;
  const outcome = screened(
    await ask(
      () => friends({ action: "share-request", requestId, words: text, ...(chosen === null ? {} : { friends: chosen }) }),
      { offline: lines.offline, failed: lines.failed, limited: lines.limit, gone: lines.nobody },
    ),
  );
  readAgainWhenGone(outcome);
  if (outcome.kind !== "ok") return outcome;
  track("prayer_request_shared", {});
  dropDraft();
  const request: OwnPrayerRequest = {
    requestId,
    words: text,
    sharedAt: new Date().toISOString(),
    shown: true,
    sharedWith: chosen?.length ?? readFriends().home?.friends.length ?? 0,
    prayed: [],
    answeredAt: null,
    answerLine: null,
  };
  inPrayers(({ asked, mine }) => ({ asked, mine: [request, ...mine.filter((other) => other.requestId !== requestId)] }));
  return { kind: "ok", data: { kept: keep ? await keepCopy(requestId, text) : true } };
}

// "I prayed", on this phone's own day (`today`, "2026-12-25"). The person who asked is told; nobody else is.
export async function prayFor(requestId: string, today: string): Promise<GroupOutcome<true>> {
  const outcome = await ask(() => friends({ action: "pray", requestId, today }), { gone: lines.gone });
  readAgainWhenGone(outcome);
  if (outcome.kind !== "ok") return outcome;
  track("prayer_prayed", {});
  inPrayers(({ asked, mine }) => ({
    asked: asked.map((prayer) => (prayer.requestId === requestId ? { ...prayer, prayedOn: today } : prayer)),
    mine,
  }));
  return done(outcome);
}

// "Mark as answered", with a line if they like, which the server screens and checks first. A heavy or refused line leaves the request as
// it was.
export async function answerRequest(requestId: string, line: string | null): Promise<GroupOutcome<true>> {
  const outcome = screened(
    await ask(() => friends({ action: "answer-request", requestId, ...(line === null ? {} : { line }) }), {
      failed: line === null ? undefined : lines.failed,
      gone: lines.gone,
    }),
  );
  readAgainWhenGone(outcome);
  if (outcome.kind !== "ok") return outcome;
  track("prayer_request_answered", {});
  const answeredAt = new Date().toISOString();
  inPrayers(({ asked, mine }) => ({
    asked,
    mine: mine.map((request) =>
      request.requestId === requestId ? { ...request, answeredAt, answerLine: line } : request,
    ),
  }));
  return outcome;
}

// "Remove": it goes for everyone.
export async function removeRequest(requestId: string): Promise<GroupOutcome<true>> {
  const outcome = await ask(() => friends({ action: "remove-request", requestId }));
  if (outcome.kind === "ok") {
    inPrayers(({ asked, mine }) => ({ asked, mine: mine.filter((request) => request.requestId !== requestId) }));
  }
  return done(outcome);
}

// A report about a friend's request. A worry leaves the card where it is; any other takes it from this person's list at once. The
// answer never says what came of it.
export async function reportRequest(requestId: string, reason: GroupReportReason): Promise<GroupOutcome<true>> {
  const outcome = await ask(() => friends({ action: "report-request", requestId, reason }));
  if (outcome.kind === "ok" && reason !== "worried") {
    inPrayers(({ asked, mine }) => ({ asked: asked.filter((prayer) => prayer.requestId !== requestId), mine }));
  }
  return done(outcome);
}
