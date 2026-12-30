import { groupPost, readingGroup, type FunctionResult } from "@/api/journalApi";
import {
  GROUP_ENCOURAGEMENT_SHOWN_MS,
  GROUP_SEARCH_MIN_LENGTH,
  GROUPS_STATUS_MAX_AGE_MS,
  READING_PLAN_REFRESH_MS,
  SUPPORT_EMAIL,
} from "@/constants/app";
import { copy } from "@/constants/copy";
import {
  countDayPosts,
  countMyPosts,
  deleteBlock,
  deleteHeart,
  insertHeart,
  myUserId,
  selectBlocks,
  selectEncouragements,
  selectGroups,
  selectListing,
  selectMembers,
  selectMyMemberships,
  selectThread,
  selectWaitingPosts,
  type GroupListing,
} from "@/data/groupRemote";
import { getDataSource } from "@/data/mock/scenario";
import {
  detachGroupJourneys,
  journeyStartWaits,
  keepServerJourney,
  readJourneys,
  refreshReading,
  stopReadingJourney,
} from "@/data/readingRepository";
import * as groupDb from "@/db/groupDb";
import { isDatabaseOpen } from "@/db/database";
import { track } from "@/services/analytics";
import { forgetSentFacts, shareGroupFacts } from "@/services/groupFacts";
import { pushAfterJoin, pushGroupsRead } from "@/services/pushRegistration";
import { syncNow } from "@/services/syncEngine";
import { selectGroupsOpen, useGroupStore } from "@/store/groupStore";
import { useLeftAnswerStore } from "@/store/leftAnswerStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type {
  DiscoverableJoinRule,
  GroupEncouragement,
  GroupEncouragementLine,
  GroupFindArrangement,
  GroupJoinRequest,
  GroupJourney,
  GroupMember,
  GroupReportReason,
  GroupThreadPost,
  GroupWaitingPost,
  HelpKind,
  ReadingGroupFindResponse,
  ReadingGroupInfo,
  ReadingGroupPreviewResponse,
  ReadingGroupSharingResponse,
  ReadingJourney,
  UserBlock,
} from "@/types";
import { isoDate } from "@/utils/planCalendar";
import type { CalendarDay } from "@/utils/zonedTime";

// Reading groups on the phone (prompt 47). Three kinds of data, kept three ways:
// - the person's own groups (id, name, plan, start, whether they lead), read from the server and kept in the database with the
//   name sealed (db/groupDb.ts), so "With {group name}" shows offline;
// - an open group's members and threads (what other members wrote), read on demand and held in memory for this session only,
//   never written to the phone's disk; a group already opened in this session shows offline from that memory;
// - every write goes through reading-group or group-post (screened there), except a heart (the person's own row under row level
//   security) and an unblock (the person's own block row).
// A write answers a small outcome: done, a heavy moment (the screening's help line, for the private sheet: nothing else is
// done with it here, no haptic, sound, event or log), a refusal, or the line of copy to show. Everything needs the internet. On
// the mock data source nothing is asked and groups stay closed. The three group events (a group created, a group joined, a post
// published) are sent here, once the server has done the thing, and never for anything else. Prompt 48: an open group also holds
// the person's encouragement of the last 24 hours (sent and received), the person's switches are read and written here, an
// encouragement is sent here (its event once the server took it), and the push registration and the phone's facts are told of
// the moments they follow (services/pushRegistration.ts, services/groupFacts.ts). Prompt 50: groups anyone can find, behind the
// server's second switch. Find's list and a group's page by its id are answered here and kept nowhere (the screens hold them in
// memory while they are open); a leader's listing is read live when its sheet opens; a request to join and the leader's answers
// go through reading-group. `group_join_requested` goes once the server took a request. Prompt 50c: a group's leader may read posts
// before the group does. A post that waits is an outcome of its own ("waiting"), is held in memory only like every group post, and
// is read again with the thread; the leader's answer goes through group-post and their switch through reading-group.

export type GroupOutcome<T> =
  | { kind: "ok"; data: T }
  | { kind: "heavy"; helpKind: HelpKind }
  | { kind: "refused" }
  | { kind: "error"; code: string; message: string };

// `sent`: the person's encouragement of the last 24 hours in the group, with whom it went to; `received`: what they received,
// with whom it came from (prompt 48).
type GroupSpace = {
  group: ReadingGroupInfo;
  members: GroupMember[];
  sent: GroupEncouragement[];
  received: GroupEncouragement[];
};

export type GroupOpenState =
  | ({ kind: "ready" } & GroupSpace)
  | { kind: "gone"; message: string }
  | { kind: "offline" }
  | { kind: "failed" };

const groupListeners = new Set<() => void>();

function emitGroups(): void {
  for (const listener of [...groupListeners]) {
    try {
      listener();
    } catch {
      // A listener's failure must not stop the others.
    }
  }
}

// Listens for a change to the person's groups on this phone, to an open group held in memory, or to a day's comments made from here
// (one the server has shared or deleted: 2026-12-30, so it counts and shows also when its writer has left the group's page).
export function subscribeGroups(listener: () => void): () => void {
  groupListeners.add(listener);
  return () => {
    groupListeners.delete(listener);
  };
}

const canAsk = (): boolean => getDataSource() !== "mock" && selectCanSend(useOfflineStore.getState());

// ---------------------------------------------------------------------------------------------------------------- the switch

let statusAsk: Promise<void> | null = null;

// The server's switch, asked at most once a day (or when forced: a session's start, an invitation link). Until the first answer the store
// holds null, and nothing of groups shows. Offline or on the mock, nothing is asked. Prompt 50: the answer carries the second
// switch too; while it is not known (a copy kept before prompt 50, or an action's answer that said only the first), the next
// look asks at once.
export function refreshGroupStatus(force = false): Promise<void> {
  if (statusAsk !== null) return statusAsk;
  const { checkedAt, discoverable } = useGroupStore.getState();
  const fresh = checkedAt !== null && discoverable !== null && Date.now() - checkedAt < GROUPS_STATUS_MAX_AGE_MS;
  if (!force && fresh) return Promise.resolve();
  if (!canAsk()) return Promise.resolve();
  statusAsk = readingGroup({ action: "status" })
    .then((result) => {
      if (result.ok) useGroupStore.getState().setStatus(result.data.enabled, Date.now(), result.data.discoverable);
    })
    .finally(() => {
      statusAsk = null;
    });
  return statusAsk;
}

// ---------------------------------------------------------------------------------------------------------------- my groups

export type MyGroup = groupDb.KeptGroup;

// The person's groups kept on this phone. A closed database is no group.
export async function readMyGroups(): Promise<MyGroup[]> {
  try {
    return await groupDb.listGroups();
  } catch {
    return [];
  }
}

let groupsAsk: Promise<void> | null = null;
let groupsAskedAt = 0;

// The server's list of the person's groups (the ones they are in) takes the place of the kept one: on a screen's focus at most
// once a minute, as the plans are, and at once after a change (`force`). Nothing offline.
export function refreshMyGroups(force = false): Promise<void> {
  if (groupsAsk !== null) return groupsAsk;
  if (!force && Date.now() - groupsAskedAt < READING_PLAN_REFRESH_MS) return Promise.resolve();
  if (!canAsk() || !isDatabaseOpen()) return Promise.resolve();
  groupsAskedAt = Date.now();
  groupsAsk = (async () => {
    const memberships = await selectMyMemberships();
    if (!memberships.ok) return;
    const current = memberships.data.filter((row) => row.leftAt === null).map((row) => row.groupId);
    const groups = await selectGroups(current);
    if (!groups.ok) return;
    const me = myUserId();
    try {
      await groupDb.keepGroups(
        groups.data.map((group) => ({
          id: group.id,
          name: group.name,
          planId: group.planId,
          startsOn: group.startsOn,
          isLeader: group.leaderId === me,
        })),
      );
    } catch {
      return;
    }
    // The push token follows the account's groups (prompt 48, Decision 10).
    pushGroupsRead(groups.data.length);
    emitGroups();
  })().finally(() => {
    groupsAsk = null;
  });
  return groupsAsk;
}

// Once a session (a sign-in or an app start: components/SupabaseAuthBridge), as soon as the account's database is open: the
// switch, then, while groups are open, the account's groups, so the push token follows them from the start (prompt 48, Decision
// 10) and not only once a screen that shows groups takes focus. The switch is asked at every start, however recent its last answer,
// as Friends' is (2026-12-28): groups switched on are there at the next start, not a day later. Offline, on the mock or while groups
// are closed nothing more is read: a screen's focus reads them later. The answer stops the wait when the session ends.
export function readGroupsAtSessionStart(): () => void {
  let started = false;
  const read = (): void => {
    if (started || !useOfflineStore.getState().dbReady) return;
    started = true;
    void refreshGroupStatus(true).then(() => (selectGroupsOpen(useGroupStore.getState()) ? refreshMyGroups(true) : undefined));
  };
  const stopWaiting = useOfflineStore.subscribe((state, previous) => {
    if (state.dbReady && !previous.dbReady) read();
  });
  read();
  return () => {
    started = true;
    stopWaiting();
  };
}

// A tapped "You're in {group}." (prompt 50) names a group the phone does not keep yet: the notification routing reads the
// person's groups, and their plans, again before it looks the group up (components/SupabaseAuthBridge hands it this for the
// session).
export async function refreshGroupsForTap(): Promise<void> {
  await refreshMyGroups(true);
  void refreshReading(true);
}

// ---------------------------------------------------------------------------------------------------------------- an open group

// What other members wrote, for this session only. Gone at sign-out (forgetGroupMemory).
const spaces = new Map<string, GroupSpace>();
const threads = new Map<string, GroupThreadPost[]>();
// The posts that wait in a group, as the person may see them (prompt 50c), and how often this phone changed them itself.
const waiting = new Map<string, GroupWaitingPost[]>();
let waitingChanges = 0;
const threadKey = (groupId: string, day: number): string => `${groupId}:${day}`;

// Opens a group: the group and its members from the server, or from this session's memory when offline. A group the person can
// no longer see is gone: "You're no longer in this group." when their own member row says they left or were removed, "This
// group was deleted." when there is no row at all. Prompt 48: with the person's encouragement of the last 24 hours (this
// session's copy, or none, when it cannot be read), and the phone's facts go when they changed.
export async function openGroup(groupId: string): Promise<GroupOpenState> {
  const kept = spaces.get(groupId);
  if (!canAsk()) return kept === undefined ? { kind: "offline" } : { kind: "ready", ...kept };
  const groups = await selectGroups([groupId]);
  if (!groups.ok) return kept === undefined ? { kind: "failed" } : { kind: "ready", ...kept };
  const group = groups.data[0];
  if (group === undefined) {
    const memberships = await selectMyMemberships();
    const mine = memberships.ok ? memberships.data.find((row) => row.groupId === groupId) : undefined;
    spaces.delete(groupId);
    waiting.delete(groupId);
    await forgetGroupHere(groupId);
    return { kind: "gone", message: mine === undefined ? copy.groups.post.deleted : copy.groups.post.notMember };
  }
  const members = await selectMembers(groupId);
  if (!members.ok) return kept === undefined ? { kind: "failed" } : { kind: "ready", ...kept };
  const cheer = await selectEncouragements(groupId, new Date(Date.now() - GROUP_ENCOURAGEMENT_SHOWN_MS).toISOString());
  const space: GroupSpace = {
    group,
    members: members.data,
    sent: cheer.ok ? cheer.data.sent : (kept?.sent ?? []),
    received: cheer.ok ? cheer.data.received : (kept?.received ?? []),
  };
  // Another leader, or the switch turned: what waits is read again, even when nothing did before (prompt 50c).
  if (kept?.group.leaderId !== group.leaderId || kept.group.approvePosts !== group.approvePosts) waiting.delete(groupId);
  spaces.set(groupId, space);
  void shareGroupFacts();
  return { kind: "ready", ...space };
}

// The push token goes when the person is in no group any more (left, removed, or the group deleted).
function recheckPush(): void {
  void readMyGroups().then((groups) => pushGroupsRead(groups.length));
}

// The group's journey and kept name go from the phone once the person is no longer in it.
async function forgetGroupHere(groupId: string): Promise<void> {
  try {
    await groupDb.forgetGroup(groupId);
  } catch {
    // The database closed (sign-out).
  }
  await detachGroupJourneys(groupId, false);
  emitGroups();
  recheckPush();
}

// One day's thread: the server's when online (kept in memory), this session's copy when offline. Null when it cannot be had.
export async function loadThread(groupId: string, day: number): Promise<GroupThreadPost[] | null> {
  const key = threadKey(groupId, day);
  if (!canAsk()) return threads.get(key) ?? null;
  const result = await selectThread(groupId, day);
  if (!result.ok) return threads.get(key) ?? null;
  threads.set(key, result.data);
  return result.data;
}

// The posts that wait in an open group (prompt 50c): read when it opens, because a new leader finds what already waited though the
// switch went off with the last one, then with the thread for as long as the switch is on or some are there. This session's
// memory otherwise, when they cannot be read, and when a post was sent or answered while they were: that read is already old.
export async function loadWaiting(groupId: string): Promise<GroupWaitingPost[]> {
  const kept = waiting.get(groupId);
  const on = spaces.get(groupId)?.group.approvePosts === true;
  if (!canAsk() || (kept !== undefined && kept.length === 0 && !on)) return kept ?? [];
  const before = waitingChanges;
  const result = await selectWaitingPosts(groupId);
  if (!result.ok || waitingChanges !== before) return waiting.get(groupId) ?? [];
  waiting.set(groupId, result.data);
  return result.data;
}

function keepWaiting(groupId: string, change: (posts: GroupWaitingPost[]) => GroupWaitingPost[]): void {
  waitingChanges += 1;
  waiting.set(groupId, change(waiting.get(groupId) ?? []));
}

// "Thoughts shared" on a group journey's finish: the person's own posts in the group, or null offline (the card shows the
// chapters then).
export async function countMyGroupPosts(groupId: string): Promise<number | null> {
  if (!canAsk()) return null;
  const result = await countMyPosts(groupId);
  return result.ok ? result.data : null;
}

// How many comments a group's day has, for the day's own page (2026-12-30), or null offline: the button then says "Comment"
// alone. Asked each time, never kept.
export async function countGroupDayPosts(groupId: string, day: number): Promise<number | null> {
  if (!canAsk()) return null;
  const result = await countDayPosts(groupId, day);
  return result.ok ? result.data : null;
}

// Sign-out (signOutCleanup): what other members wrote, the switch's answer and a waiting invitation go. The kept groups went
// with the database.
export function forgetGroupMemory(): void {
  spaces.clear();
  threads.clear();
  waiting.clear();
  groupsAskedAt = 0;
  useGroupStore.getState().forget();
  useLeftAnswerStore.getState().forget();
}

// ---------------------------------------------------------------------------------------------------------------- outcomes

function messageFor(code: string, offline: string, failed: string): string {
  switch (code) {
    case "NETWORK":
      return offline;
    case "GROUPS_OFF":
      return copy.groups.join.closed;
    case "BARRED":
      return copy.groups.join.barred(SUPPORT_EMAIL);
    case "INVITE_INVALID":
      return copy.groups.join.invalid;
    case "GROUP_FULL":
      return copy.groups.join.full;
    case "JOURNEY_IN_GROUP":
      return copy.groups.join.otherGroup;
    case "PLAN_LIMIT":
      return copy.groups.join.planLimit;
    case "NOT_MEMBER":
      return copy.groups.post.notMember;
    case "LINK":
      return copy.groups.post.link;
    case "ENCOURAGED_RECENTLY":
      return copy.groups.encourage.already;
    case "NOT_WELCOME":
      return copy.groups.encourage.notWelcome;
    // Prompt 50.
    case "NOT_TAKING_MEMBERS":
      return copy.groups.find.notTaking;
    case "ACCOUNT_TOO_NEW":
      return copy.groups.listing.tooNew;
    case "LISTING_REFUSED":
      return copy.groups.listing.refused;
    default:
      return failed;
  }
}

// Which of the server's switches stands before an action: "groups" (READING_GROUPS_ENABLED) for prompt 47's and 48's,
// "discoverable" (both switches) for prompt 50's, and "none" for `leave`, which the server lets through while groups are
// closed, so a plan read with a group can always be stopped.
type Gate = "groups" | "discoverable" | "none";

function outcomeOf<T, R>(
  result: FunctionResult<T>,
  read: (data: T) => R | null,
  lines: { offline: string; failed: string; limit?: string },
  gate: Gate = "groups",
): GroupOutcome<R> {
  const store = useGroupStore.getState();
  if (!result.ok) {
    if (result.code === "RATE_LIMITED" && lines.limit !== undefined) {
      return { kind: "error", code: result.code, message: lines.limit };
    }
    // GROUPS_OFF to one of prompt 50's actions says only that groups anyone can find are closed: the first switch may be on.
    if (result.code === "GROUPS_OFF" && gate === "discoverable") {
      store.setDiscoverable(false);
      return { kind: "error", code: result.code, message: copy.groups.find.closed };
    }
    if (result.code === "GROUPS_OFF" && gate === "groups") store.setStatus(false, Date.now());
    return { kind: "error", code: result.code, message: messageFor(result.code, lines.offline, lines.failed) };
  }
  // Any answer past the switch says groups are open (an invitation's preview, say, after a day the store still says closed),
  // and an answer to one of prompt 50's actions that both switches are.
  if (gate === "discoverable" && store.discoverable !== true) store.setDiscoverable(true);
  else if (gate === "groups" && store.enabled !== true) store.setStatus(true, Date.now());
  const data = result.data as unknown;
  if (typeof data === "object" && data !== null && "heavy" in data && "helpKind" in data) {
    return { kind: "heavy", helpKind: (data as { helpKind: HelpKind }).helpKind };
  }
  if (typeof data === "object" && data !== null && "refused" in data) return { kind: "refused" };
  const value = read(result.data);
  return value === null ? { kind: "error", code: "UNKNOWN", message: lines.failed } : { kind: "ok", data: value };
}

const offlineOutcome = <T>(message: string): GroupOutcome<T> => ({ kind: "error", code: "NETWORK", message });

const toJourney = (journey: GroupJourney): ReadingJourney => ({ ...journey });

// ---------------------------------------------------------------------------------------------------------------- creating and joining

const CREATE_LINES = { offline: copy.groups.create.offline, failed: copy.groups.join.failed, limit: copy.groups.join.limit };
const JOIN_LINES = { offline: copy.groups.join.offline, failed: copy.groups.join.failed, limit: copy.groups.join.limit };

// A new group's listing (prompt 50, Decisions 2 and 4): discoverable, joined by request or at once, with an optional description.
// Without one the group is private (invitation only), and nothing of prompt 50 is sent.
export type CreateListing = { joinRule: DiscoverableJoinRule; description: string };

// Creates a group on a plan the person is starting (`planId` and `startsOn`) or already follows (`journeyId`): the server makes
// the group, the leader's membership and the journey together, and the journey it answers takes the phone's copy's place.
export async function createGroup(
  input: { name: string; displayName: string; listing?: CreateListing } & (
    | { planId: string; startsOn: CalendarDay }
    | { journeyId: string }
  ),
): Promise<GroupOutcome<{ groupId: string; journey: ReadingJourney }>> {
  if (!canAsk()) return offlineOutcome(copy.groups.create.offline);
  if ("journeyId" in input && (await journeyStartWaits(input.journeyId))) await syncNow("mutation");
  const description = input.listing?.description.trim() ?? "";
  const listing =
    input.listing === undefined
      ? {}
      : {
          visibility: "discoverable" as const,
          joinRule: input.listing.joinRule,
          ...(description === "" ? {} : { description }),
        };
  const request =
    "journeyId" in input
      ? {
          action: "create" as const,
          name: input.name,
          displayName: input.displayName,
          journeyId: input.journeyId,
          ...listing,
        }
      : {
          action: "create" as const,
          name: input.name,
          displayName: input.displayName,
          planId: input.planId,
          startsOn: isoDate(input.startsOn),
          ...listing,
        };
  const outcome = outcomeOf(
    await readingGroup(request),
    (data) => ("groupId" in data ? { groupId: data.groupId, journey: toJourney(data.journey) } : null),
    CREATE_LINES,
    input.listing === undefined ? "groups" : "discoverable",
  );
  if (outcome.kind === "ok") {
    await settleJoined(outcome.data.journey);
    track("reading_group_created", {});
  }
  return outcome;
}

// The name, plan and member count of the group a code invites to, and the group's id when the person is already in it.
export async function previewGroup(code: string): Promise<GroupOutcome<ReadingGroupPreviewResponse>> {
  if (!canAsk()) return offlineOutcome(copy.groups.join.offline);
  return outcomeOf(await readingGroup({ action: "preview", code }), (data) => data, JOIN_LINES);
}

// Joins the group a code invites to (Decision 4): the server links the person's journey on the group's plan, or starts one.
export async function joinGroup(
  code: string,
  displayName: string,
  today: CalendarDay,
): Promise<GroupOutcome<{ groupId: string; journey: ReadingJourney }>> {
  if (!canAsk()) return offlineOutcome(copy.groups.join.offline);
  // A plan started on this phone and not sent yet goes first, so the server links it instead of starting a second one.
  await syncNow("mutation");
  const outcome = outcomeOf(
    await readingGroup({ action: "join", code, displayName, today: isoDate(today) }),
    (data) => ("groupId" in data ? { groupId: data.groupId, journey: toJourney(data.journey) } : null),
    JOIN_LINES,
  );
  if (outcome.kind === "ok") {
    await settleJoined(outcome.data.journey);
    track("reading_group_joined", {});
  }
  return outcome;
}

// ---------------------------------------------------------------------------------------------------------------- groups anyone can find (prompt 50)

const FIND_LINES = { offline: copy.groups.find.offline, failed: copy.groups.find.failed };
const ASK_LINES = { offline: copy.groups.join.offline, failed: copy.groups.join.failed, limit: copy.groups.find.askLimit };

export type FindFilter = { arrangement: GroupFindArrangement | null; query: string; offset: number };

// Find (Decision 6): 20 discoverable groups at a time, the most recent post first, with what a stranger may see. Online only;
// nothing is kept, and the search's words go to the server alone (never a log, never a model). A search under two characters
// asks for every group.
export async function findGroups(filter: FindFilter): Promise<GroupOutcome<ReadingGroupFindResponse>> {
  if (!canAsk()) return offlineOutcome(copy.groups.find.offline);
  const query = filter.query.trim();
  const request = {
    action: "find" as const,
    ...(filter.arrangement === null ? {} : { arrangement: filter.arrangement }),
    ...(query.length >= GROUP_SEARCH_MIN_LENGTH ? { query } : {}),
    ...(filter.offset > 0 ? { offset: filter.offset } : {}),
  };
  return outcomeOf(await readingGroup(request), (data) => data, FIND_LINES, "discoverable");
}

// A discoverable group's page, by its id (Decisions 3 and 7): its name, plan, members, leader's name in groups, description,
// how it is joined and the person's own request; its id only to a member. NOT_TAKING_MEMBERS when it is not open to them.
export async function previewGroupById(groupId: string): Promise<GroupOutcome<ReadingGroupPreviewResponse>> {
  if (!canAsk()) return offlineOutcome(copy.groups.join.offline);
  return outcomeOf(await readingGroup({ action: "preview", groupId }), (data) => data, JOIN_LINES, "discoverable");
}

// "Join the group" on an "Anyone can join" group's page (Decision 9): 47's join by the group's id, with every rule of an
// invitation join.
export async function joinGroupById(
  groupId: string,
  displayName: string,
  today: CalendarDay,
): Promise<GroupOutcome<{ groupId: string; journey: ReadingJourney }>> {
  if (!canAsk()) return offlineOutcome(copy.groups.join.offline);
  await syncNow("mutation");
  const outcome = outcomeOf(
    await readingGroup({ action: "join", groupId, displayName, today: isoDate(today) }),
    (data) => ("groupId" in data ? { groupId: data.groupId, journey: toJourney(data.journey) } : null),
    JOIN_LINES,
    "discoverable",
  );
  if (outcome.kind === "ok") {
    await settleJoined(outcome.data.journey);
    track("reading_group_joined", {});
  }
  return outcome;
}

// "Ask to join" (Decision 7): the name is screened, and the server checks what a join checks. `sent`: the request waits (sent
// now, or before); `groupId`: the person is in the group already. The event goes once the server took the request.
export async function askToJoin(
  groupId: string,
  displayName: string,
): Promise<GroupOutcome<{ sent: true } | { groupId: string }>> {
  if (!canAsk()) return offlineOutcome(copy.groups.join.offline);
  const outcome = outcomeOf(
    await readingGroup({ action: "ask", groupId, displayName }),
    (data): { sent: true } | { groupId: string } | null =>
      "ok" in data ? { sent: true } : "groupId" in data ? { groupId: data.groupId } : null,
    ASK_LINES,
    "discoverable",
  );
  if (outcome.kind === "ok" && "sent" in outcome.data) track("group_join_requested", {});
  return outcome;
}

// The leader's waiting requests (Decision 8), oldest first: read when Members opens and on pull, held by the screen alone.
export async function readJoinRequests(groupId: string): Promise<GroupOutcome<GroupJoinRequest[]>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  return outcomeOf(
    await readingGroup({ action: "requests", groupId }),
    (data) => data.requests,
    CHANGE_LINES,
    "discoverable",
  );
}

// "Welcome" puts the person in, on their own day; "Decline" tells them nothing. `lapsed`: they can no longer join, and the
// request is gone. A full group (GROUP_FULL) leaves the request waiting.
export async function answerJoinRequest(
  groupId: string,
  requestId: string,
  welcome: boolean,
): Promise<GroupOutcome<"done" | "lapsed">> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  return outcomeOf(
    await readingGroup({ action: "answer", groupId, requestId, welcome }),
    (data): "done" | "lapsed" => ("lapsed" in data ? "lapsed" : "done"),
    CHANGE_LINES,
    "discoverable",
  );
}

export type { GroupListing };

// The leader's listing sheet (Decision 2): who can find the group and how it is joined, read when the sheet opens, online only.
export async function readListing(groupId: string): Promise<GroupOutcome<GroupListing>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const result = await selectListing(groupId);
  if (!result.ok || result.data === null) {
    return { kind: "error", code: result.ok ? "NOT_FOUND" : result.code, message: copy.groups.post.actionFailed };
  }
  return { kind: "ok", data: result.data };
}

// Saves the listing: private (invitation only; its waiting requests lapse), or discoverable with its join rule and description
// (empty clears it). A description is screened like a post when it changed: heavy, refused and LINK answer as for a post, and
// the account's age or an upheld report refuse it (ACCOUNT_TOO_NEW, LISTING_REFUSED).
export async function setListing(
  groupId: string,
  listing: { visibility: "private" } | { visibility: "discoverable"; joinRule: DiscoverableJoinRule; description: string },
): Promise<GroupOutcome<true>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const request =
    listing.visibility === "private"
      ? { action: "set-listing" as const, groupId, visibility: "private" as const }
      : {
          action: "set-listing" as const,
          groupId,
          visibility: "discoverable" as const,
          joinRule: listing.joinRule,
          description: listing.description.trim(),
        };
  const outcome = outcomeOf(await readingGroup(request), done, CHANGE_LINES, "discoverable");
  if (outcome.kind === "ok") emitGroups();
  return outcome;
}

// A group created or joined: the journey and the groups on the phone, then the push token (or, on a phone that never answered,
// the notification question on the group's screen).
async function settleJoined(journey: ReadingJourney): Promise<void> {
  await keepServerJourney(journey);
  await refreshMyGroups(true);
  void refreshReading(true);
  void pushAfterJoin(() => useGroupStore.getState().setAskNotifications(true));
}

// ---------------------------------------------------------------------------------------------------------------- the group's menu

const CHANGE_LINES = { offline: copy.groups.post.actionOffline, failed: copy.groups.post.actionFailed };

const done = (data: { ok: true } | object): true | null => ("ok" in data ? true : null);

// Leaves a group; with `stop` ("Stop this plan") the person's unfinished journey on its plan goes too. Their posts stay. It
// works while groups are closed too (a plan read with a group stopped then), and says nothing about the switch. A person already
// out of the group (removed, or the group deleted: NOT_MEMBER, NOT_FOUND) has left it, and the answer is the same; a plan to stop
// then stops as a plan read alone does, since the server kept it, read alone.
export async function leaveGroup(groupId: string, stop: boolean): Promise<GroupOutcome<true>> {
  if (!canAsk()) return offlineOutcome(stop ? copy.reading.plan.stopOffline : copy.groups.post.actionOffline);
  const outcome = outcomeOf(
    await readingGroup(stop ? { action: "leave", groupId, stop: true } : { action: "leave", groupId }),
    done,
    CHANGE_LINES,
    "none",
  );
  const alreadyOut = outcome.kind === "error" && (outcome.code === "NOT_MEMBER" || outcome.code === "NOT_FOUND");
  if (outcome.kind !== "ok" && !alreadyOut) return outcome;
  spaces.delete(groupId);
  waiting.delete(groupId);
  try {
    await groupDb.forgetGroup(groupId);
  } catch {
    // The database closed (sign-out).
  }
  if (alreadyOut && stop) {
    for (const journey of await readJourneys()) {
      if (journey.groupId === groupId && journey.finishedAt === null) await stopReadingJourney(journey.id);
    }
  }
  await detachGroupJourneys(groupId, stop);
  emitGroups();
  void refreshReading(true);
  recheckPush();
  return { kind: "ok", data: true };
}

// The leader deletes the group: everyone's posts go, and every member reads on alone.
export async function deleteGroup(groupId: string): Promise<GroupOutcome<true>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const outcome = outcomeOf(await readingGroup({ action: "delete", groupId }), done, CHANGE_LINES);
  if (outcome.kind === "ok") {
    spaces.delete(groupId);
    await forgetGroupHere(groupId);
  }
  return outcome;
}

// The leader's other changes, and the person's name in every group. A screened name can answer heavy or refused.
export async function changeGroup(
  request:
    | { action: "remove"; groupId: string; userId: string }
    | { action: "hand-over"; groupId: string; userId: string }
    | { action: "rename"; groupId: string; name: string }
    | { action: "set-name"; displayName: string }
    // Prompt 50c: whether they read posts before the group does.
    | { action: "set-approval"; groupId: string; on: boolean },
): Promise<GroupOutcome<true>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const outcome = outcomeOf(await readingGroup(request), done, CHANGE_LINES);
  if (outcome.kind === "ok") {
    await refreshMyGroups(true);
    emitGroups();
  }
  return outcome;
}

// The leader makes a new invitation code; the old link stops working.
export async function newInviteCode(groupId: string): Promise<GroupOutcome<string>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const outcome = outcomeOf(
    await readingGroup({ action: "new-code", groupId }),
    (data) => data.inviteCode,
    CHANGE_LINES,
  );
  if (outcome.kind === "ok") {
    const space = spaces.get(groupId);
    if (space !== undefined) spaces.set(groupId, { ...space, group: { ...space.group, inviteCode: outcome.data } });
    emitGroups();
  }
  return outcome;
}

// The person's picture in their groups, read again from their account by the server (when the one shown is not their current
// one). Quietly nothing when it cannot be had.
export async function refreshMyPicture(): Promise<void> {
  if (!canAsk()) return;
  const result = await readingGroup({ action: "refresh-picture" });
  if (result.ok) emitGroups();
}

// ---------------------------------------------------------------------------------------------------------------- posts

const POST_LINES = { offline: copy.groups.post.offline, failed: copy.groups.post.failed, limit: copy.groups.post.limit };

// A post, or a reply to a post of the same day. Heavy: the private sheet, nothing published or kept. Refused: the words stay.
// Waiting (prompt 50c): the server keeps it for the group's leader, and no thread holds it.
export async function sendPost(
  groupId: string,
  day: number,
  body: string,
  parentId: string | null,
): Promise<GroupOutcome<GroupThreadPost> | { kind: "waiting"; post: GroupWaitingPost }> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.offline);
  const request =
    parentId === null
      ? { action: "post" as const, groupId, day, body }
      : { action: "post" as const, groupId, day, body, parentId };
  const outcome = outcomeOf(await groupPost(request), (data) => ("post" in data ? data : null), POST_LINES);
  if (outcome.kind !== "ok") return outcome;
  track("group_post_sent", {});
  const { post: saved, waiting: waits } = outcome.data;
  const written = {
    id: saved.id,
    userId: saved.userId,
    day: saved.day,
    parentId: saved.parentId,
    body: saved.body,
    createdAt: saved.createdAt,
  };
  const key = threadKey(groupId, day);
  const thread = threads.get(key) ?? [];
  if (waits === true) {
    const parentUserId = thread.find((item) => item.id === saved.parentId)?.userId ?? null;
    const post: GroupWaitingPost = { ...written, parentUserId, declinedAt: null };
    keepWaiting(groupId, (posts) => [...posts, post]);
    return { kind: "waiting", post };
  }
  const post: GroupThreadPost = { ...written, hearts: 0, hearted: false };
  threads.set(key, [...thread, post]);
  emitGroups();
  return { kind: "ok", data: post };
}

// The leader's answer to a post that waits (prompt 50c): approved, it joins its day as the newest; declined, only its writer sees it.
// NOT_FOUND: it is not waiting any more (its writer deleted it or left, it was answered elsewhere, 7 days are over).
export async function answerPost(
  groupId: string,
  postId: string,
  approve: boolean,
): Promise<GroupOutcome<"approved" | "declined">> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const outcome = outcomeOf(
    await groupPost({ action: "answer-post", postId, approve }),
    (data) => data.state,
    CHANGE_LINES,
  );
  if (outcome.kind === "ok") keepWaiting(groupId, (posts) => posts.filter((post) => post.id !== postId));
  return outcome;
}

// The person's own post that waits or was not shared (prompt 50c): theirs to delete.
export async function deleteWaitingPost(groupId: string, postId: string): Promise<GroupOutcome<true>> {
  const outcome = await deletePost(postId);
  if (outcome.kind === "ok") keepWaiting(groupId, (posts) => posts.filter((post) => post.id !== postId));
  return outcome;
}

// The person's own post, or (for the leader) any post of the group. Its replies go with it.
export async function deletePost(postId: string): Promise<GroupOutcome<true>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const outcome = outcomeOf(await groupPost({ action: "delete", postId }), done, CHANGE_LINES);
  if (outcome.kind === "ok") emitGroups();
  return outcome;
}

// A heart given or taken back: the person's own row.
export async function setHeart(postId: string, on: boolean): Promise<boolean> {
  if (!canAsk()) return false;
  const result = on ? await insertHeart(postId) : await deleteHeart(postId);
  return result.ok;
}

// A report of a post or a member, or (prompt 50) of the group itself. The answer is the same whatever happened; the post leaves
// the reporter's thread at once. A report of the group has three reasons ("worried" is about a person) and needs both switches.
export async function report(
  target: { groupId: string; postId: string } | { groupId: string; userId: string } | { groupId: string; about: "group" },
  reason: GroupReportReason,
): Promise<GroupOutcome<true>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  if ("about" in target) {
    if (reason === "worried") return { kind: "error", code: "INVALID_REQUEST", message: copy.groups.post.actionFailed };
    return outcomeOf(
      await groupPost({ action: "report", groupId: target.groupId, reason }),
      done,
      CHANGE_LINES,
      "discoverable",
    );
  }
  const request =
    "postId" in target
      ? { action: "report" as const, groupId: target.groupId, postId: target.postId, reason }
      : { action: "report" as const, groupId: target.groupId, userId: target.userId, reason };
  return outcomeOf(await groupPost(request), done, CHANGE_LINES);
}

// A block: each one's posts leave the other's groups. Never told to the blocked person.
export async function blockMember(groupId: string, userId: string): Promise<GroupOutcome<true>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const outcome = outcomeOf(await groupPost({ action: "block", groupId, userId }), done, CHANGE_LINES);
  if (outcome.kind === "ok") emitGroups();
  return outcome;
}

// ---------------------------------------------------------------------------------------------------------------- sharing (prompt 48)

// The person's four switches in a group (Decision 4), read when Sharing and notifications opens: online only.
export async function readSharing(groupId: string): Promise<GroupOutcome<ReadingGroupSharingResponse>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  return outcomeOf(await readingGroup({ action: "sharing", groupId }), (data) => data, CHANGE_LINES);
}

// A switch changed at once; the server answers all four. A sharing switch turned on sends the phone's facts again (turning one
// off cleared its fact on the server).
export async function setSharing(
  groupId: string,
  change: Partial<ReadingGroupSharingResponse>,
): Promise<GroupOutcome<ReadingGroupSharingResponse>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const outcome = outcomeOf(
    await readingGroup({ action: "set-sharing", groupId, ...change }),
    (data) => data,
    CHANGE_LINES,
  );
  if (outcome.kind === "ok" && (change.shareFinishedDays === true || change.shareProgress === true)) {
    forgetSentFacts(groupId);
    void shareGroupFacts();
  }
  return outcome;
}

// An encouragement to a member (Decision 8): one of three fixed lines, never free text. The server keeps the limits: one in 24
// hours to the same member (ENCOURAGED_RECENTLY), only to a member who welcomes it (NOT_WELCOME), and never to yourself, a
// non-member or someone either of you blocked (NOT_FOUND, so a block is never told).
export async function encourage(
  groupId: string,
  recipientId: string,
  line: GroupEncouragementLine,
): Promise<GroupOutcome<true>> {
  if (!canAsk()) return offlineOutcome(copy.groups.post.actionOffline);
  const outcome = outcomeOf(await readingGroup({ action: "encourage", groupId, recipientId, line }), done, CHANGE_LINES);
  if (outcome.kind === "ok") {
    const space = spaces.get(groupId);
    if (space !== undefined) {
      const sentNow: GroupEncouragement = { userId: recipientId, line, sentAt: new Date().toISOString() };
      spaces.set(groupId, { ...space, sent: [sentNow, ...space.sent] });
    }
    track("encouragement_sent", {});
  }
  return outcome;
}

// Profile's "Blocked people": null when it cannot be read (offline).
export async function readBlocks(): Promise<UserBlock[] | null> {
  if (!canAsk()) return null;
  const result = await selectBlocks();
  return result.ok ? result.data : null;
}

export async function unblock(blockedId: string): Promise<boolean> {
  if (!canAsk()) return false;
  const result = await deleteBlock(blockedId);
  if (result.ok) emitGroups();
  return result.ok;
}
