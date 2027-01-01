import { friends, type FunctionResult } from "@/api/journalApi";
import { GROUPS_STATUS_MAX_AGE_MS, READING_PLAN_REFRESH_MS, SUPPORT_EMAIL } from "@/constants/app";
import { copy } from "@/constants/copy";
import { myUserId, selectGroupPeople } from "@/data/groupRemote";
import { readMyGroups, refreshMyGroups, type GroupOutcome } from "@/data/groupRepository";
import { getDataSource } from "@/data/mock/scenario";
import { track } from "@/services/analytics";
import { pushAfterJoin, pushFriendsRead } from "@/services/pushRegistration";
import { useFriendStore } from "@/store/friendStore";
import { selectGroupsOpen, useGroupStore } from "@/store/groupStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type {
  FriendAsker,
  FriendPreviewResponse,
  FriendProfile,
  FriendsHomeResponse,
  FriendSetProfileResponse,
  FriendsStatusResponse,
  GroupReportReason,
} from "@/types";

// Friends on the phone (prompt 55; what they ask prayer for is data/friendPrayerRepository.ts, and what they share, with the bell,
// data/friendFeedRepository.ts). Everything is asked of the friends function and nothing is read from its tables, which are
// closed to the app. The names and the pictures it answers are other people's: they are held in memory for this sign-in alone and
// never written to the phone, as a group's members are not. What the phone keeps is two flags (store/friendStore.ts). Everything
// needs the internet; offline, what this session loaded still shows. On the mock data source nothing is asked and Friends stays
// closed.
//
// A write answers the groups' small outcome: done, a heavy moment (a name's, for the private sheet: nothing else is done with it
// here, no haptic, sound, event or log), a refused name, or the line of copy to show. `friend_added` is sent here, by the phone whose
// tap made two people friends (the server says so in `made`), and nothing else about friends ever is.

// Someone who reads in one of the person's groups, by their name there.
export type GroupFellow = { userId: string; displayName: string; pictureUrl: string | null; groupName: string };

export type FriendsSeen = {
  // Everything the Friends view shows, null until this session has read it.
  home: FriendsHomeResponse | null;
  // The people in the person's groups, for "People you may know": the view leaves out who is a friend or has asked.
  fellows: GroupFellow[];
  // Why the last read brought nothing: its line, and whether trying again could change it. The view shows it only while it has
  // nothing else to show.
  problem: { message: string; retry: boolean } | null;
};

const NOTHING: FriendsSeen = { home: null, fellows: [], problem: null };
let seen: FriendsSeen = NOTHING;
// Whose friends these are. An answer that lands while its account is signing out is shown to nobody after it.
let seenBy: string | null = null;

const listeners = new Set<() => void>();

function show(next: Partial<FriendsSeen>): void {
  seen = { ...readFriends(), ...next };
  seenBy = myUserId();
  for (const listener of [...listeners]) listener();
}

export function readFriends(): FriendsSeen {
  return seenBy === myUserId() ? seen : NOTHING;
}

export function subscribeFriends(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const canAsk = (): boolean => getDataSource() !== "mock" && selectCanSend(useOfflineStore.getState());

// ---------------------------------------------------------------------------------------------------------------- the switch

let statusAsk: Promise<FunctionResult<FriendsStatusResponse>> | null = null;

// Whether Friends is open, whether the person is in it and how many people wait for their answer. The push token follows.
function askStatus(): Promise<FunctionResult<FriendsStatusResponse>> {
  if (statusAsk !== null) return statusAsk;
  const asked: Promise<FunctionResult<FriendsStatusResponse>> = friends({ action: "status" }).then((result) => {
    // Forgotten meanwhile (a sign-out): it is not this account's answer any more.
    if (statusAsk !== asked) return result;
    statusAsk = null;
    if (result.ok) {
      useFriendStore.getState().setStatus(result.data, Date.now());
      pushFriendsRead();
    }
    return result;
  });
  statusAsk = asked;
  return asked;
}

// On a screen's focus at most once a day, and at once (`force`) when a session starts. Until the first answer nothing of Friends
// shows. Nothing offline.
export async function refreshFriendStatus(force = false): Promise<void> {
  const { checkedAt } = useFriendStore.getState();
  if (!force && checkedAt !== null && Date.now() - checkedAt < GROUPS_STATUS_MAX_AGE_MS) return;
  if (canAsk()) await askStatus();
}

// ---------------------------------------------------------------------------------------------------------------- the Friends view

let homeAsk: Promise<void> | null = null;
let homeAskedAt = 0;
// The newest read: an older one, or one from before the person left or signed out, is let go of when it comes.
let homeTurn = 0;

// Everything the Friends view shows, and the people in the person's groups: on focus at most once a minute, at once (`force`) on
// pull, after every change and for a tapped notification. A forced read takes the place of the one on its way, which may have begun
// before what this phone has just changed and would undo it. Nothing offline.
export function refreshFriends(force = false): Promise<void> {
  if (!force && homeAsk !== null) return homeAsk;
  if (force) homeAskedAt = 0;
  if (Date.now() - homeAskedAt < READING_PLAN_REFRESH_MS || !canAsk()) return Promise.resolve();
  homeAskedAt = Date.now();
  homeTurn += 1;
  const turn = homeTurn;
  homeAsk = readHome(turn).finally(() => {
    if (turn === homeTurn) homeAsk = null;
  });
  return homeAsk;
}

async function readHome(turn: number): Promise<void> {
  const answer = await friends({ action: "home" });
  if (turn !== homeTurn) return;
  if (!answer.ok) {
    const { code, message } = refusal(answer.code, copy.friends.errors);
    show({ problem: { message, retry: code !== "BARRED" } });
    return;
  }
  lay(answer.data);
  pushFriendsRead();
  if (answer.data.me === null) return;
  const fellows = await readFellows();
  if (fellows !== null && turn === homeTurn) show({ fellows });
}

function dropHomeRead(): void {
  homeTurn += 1;
  homeAsk = null;
}

// What the server says now, or what this phone has just changed: the view, the chip's count and the person's place in Friends.
function lay(home: FriendsHomeResponse): void {
  useFriendStore.getState().setPlace({ joined: home.me !== null, waiting: home.waiting });
  show({ home, problem: null });
}

// A change shown at once, before the server has answered.
export function showChange(change: (home: FriendsHomeResponse) => FriendsHomeResponse): void {
  const { home } = readFriends();
  if (home !== null) lay(change(home));
}

// A change this phone made, shown at once and then read again from the server.
export function changed(change: (home: FriendsHomeResponse) => FriendsHomeResponse): void {
  showChange(change);
  void refreshFriends(true);
}

// The same, of the person's own row.
function changedMe(change: Partial<FriendProfile>): void {
  changed((home) => (home.me === null ? home : { ...home, me: { ...home.me, ...change } }));
}

// The current members of the person's groups, but for themselves, each once with the group they read together in. None while groups
// are closed; null when they cannot be read (the ones shown stay).
async function readFellows(): Promise<GroupFellow[] | null> {
  if (!selectGroupsOpen(useGroupStore.getState())) return [];
  await refreshMyGroups();
  const groupNames = new Map((await readMyGroups()).map((group) => [group.id, group.name]));
  const people = await selectGroupPeople([...groupNames.keys()]);
  if (!people.ok) return null;
  const fellows = new Map<string, GroupFellow>();
  for (const { groupId, ...person } of people.data) {
    const groupName = groupNames.get(groupId);
    if (groupName !== undefined && !fellows.has(person.userId)) fellows.set(person.userId, { ...person, groupName });
  }
  return [...fellows.values()];
}

// Sign-out (signOutCleanup): who the friends are, what is on its way, and the two flags.
export function forgetFriendMemory(): void {
  statusAsk = null;
  dropHomeRead();
  homeAskedAt = 0;
  seen = NOTHING;
  seenBy = null;
  unsent = null;
  useFriendStore.getState().forget();
}

// ---------------------------------------------------------------------------------------------------------------- outcomes

// A caller's own lines: offline, a failure, NOT_FOUND (nobody to answer, or to add) and RATE_LIMITED.
type Lines = { offline?: string; failed?: string; gone?: string; limited?: string };

// The line for a refusal. FRIENDS_OFF also closes what is open.
function refusal(code: string, lines: Lines = {}): { kind: "error"; code: string; message: string } {
  const { errors, add, prayer } = copy.friends;
  const failed = lines.failed ?? copy.groups.post.actionFailed;
  const messages: Record<string, string> = {
    NETWORK: lines.offline ?? copy.groups.post.actionOffline,
    FRIENDS_OFF: errors.closed,
    BARRED: errors.barred(SUPPORT_EMAIL),
    INVITE_INVALID: add.invalid,
    FRIENDS_CLOSED: errors.cantAdd(SUPPORT_EMAIL),
    FRIENDS_FULL: errors.full,
    RATE_LIMITED: lines.limited ?? errors.limit,
    LINK: prayer.errors.link,
    NOT_FOUND: lines.gone ?? failed,
  };
  if (code === "FRIENDS_OFF") {
    useFriendStore.getState().setStatus({ enabled: false, joined: false, waiting: 0 }, Date.now());
  }
  return { kind: "error", code, message: messages[code] ?? failed };
}

// One request of the person's. Nothing is sent offline.
export async function ask<T>(send: () => Promise<FunctionResult<T>>, lines?: Lines): Promise<GroupOutcome<T>> {
  if (!canAsk()) return refusal("NETWORK", lines);
  const result = await send();
  return result.ok ? { kind: "ok", data: result.data } : refusal(result.code, lines);
}

export const done = <T>(outcome: GroupOutcome<T>): GroupOutcome<true> =>
  outcome.kind === "ok" ? { kind: "ok", data: true } : outcome;

// Words the server screened and checked before it kept them (a name, a prayer request, the line of an answer): done, or heavy, or
// refused, which kept nothing.
export function screened(outcome: GroupOutcome<FriendSetProfileResponse>): GroupOutcome<true> {
  if (outcome.kind !== "ok") return outcome;
  if ("heavy" in outcome.data) return { kind: "heavy", helpKind: outcome.data.helpKind };
  return "refused" in outcome.data ? { kind: "refused" } : { kind: "ok", data: true };
}

// ---------------------------------------------------------------------------------------------------------------- the person's own place

const askToNotify = (): void => useFriendStore.getState().setAskNotifications(true);

// The name friends see (Decision 4), screened and checked on the server before anything keeps it. The first one puts the person in
// Friends: on a phone that never answered it, the notification question then waits for the Friends view.
export async function saveFriendName(displayName: string): Promise<GroupOutcome<true>> {
  const outcome = screened(await ask(() => friends({ action: "set-profile", displayName })));
  if (outcome.kind !== "ok") return outcome;
  const store = useFriendStore.getState();
  if (store.joined) {
    changedMe({ displayName });
  } else {
    store.setPlace({ joined: true, waiting: store.waiting });
    void refreshFriends(true);
    void pushAfterJoin(askToNotify);
  }
  return outcome;
}

// The person's picture read again from their account by the server, when the one shown is not the one they have now.
export async function refreshFriendPicture(): Promise<void> {
  const outcome = await ask(() => friends({ action: "refresh-picture" }));
  if (outcome.kind === "ok") changedMe({ pictureUrl: outcome.data.pictureUrl });
}

// A link of its own for each share: the first person to accept it is a friend at once. One the person closed the share sheet on is
// offered again at the next tap, so nothing is made for nothing; it is held in memory for its account alone.
let unsent: { account: string | null; code: string } | null = null;

export async function inviteFriend(): Promise<GroupOutcome<string>> {
  const account = myUserId();
  if (unsent !== null && unsent.account === account) return { kind: "ok", data: unsent.code };
  const outcome = await ask(() => friends({ action: "invite-link" }), { limited: copy.friends.invite.limit });
  if (outcome.kind !== "ok") return outcome;
  unsent = { account, code: outcome.data.code };
  return { kind: "ok", data: outcome.data.code };
}

export function inviteSent(): void {
  unsent = null;
}

// A new code: the old one, and every link nobody has accepted yet, stops working at once.
export async function newFriendCode(): Promise<GroupOutcome<true>> {
  const outcome = await ask(() => friends({ action: "new-code" }));
  if (outcome.kind === "ok") {
    unsent = null;
    changedMe({ code: outcome.data.code });
  }
  return done(outcome);
}

// The one switch for both notifications of Friends. Turned on, a phone that never answered the notification question is asked it.
export async function setFriendNotifications(on: boolean): Promise<GroupOutcome<true>> {
  const outcome = await ask(() => friends({ action: "set-notifications", on }));
  if (outcome.kind === "ok") {
    changedMe({ notificationsOn: on });
    if (on) void pushAfterJoin(askToNotify);
  }
  return done(outcome);
}

// "Leave Friends": everything of the person's in Friends goes, and the push token with it when no group needs it.
export async function leaveFriends(): Promise<GroupOutcome<true>> {
  const outcome = await ask(() => friends({ action: "leave" }));
  if (outcome.kind === "ok") {
    dropHomeRead();
    unsent = null;
    useFriendStore.getState().setPlace({ joined: false, waiting: 0 });
    useFriendStore.getState().setAskNotifications(false);
    show(NOTHING);
    pushFriendsRead();
  }
  return done(outcome);
}

// ---------------------------------------------------------------------------------------------------------------- between two people

const without =
  (userId: string) =>
  (home: FriendsHomeResponse): FriendsHomeResponse => {
    const requests = home.requests.filter((asker) => asker.userId !== userId);
    return {
      ...home,
      friends: home.friends.filter((friend) => friend.userId !== userId),
      requests,
      waiting: Math.max(0, home.waiting - (home.requests.length - requests.length)),
      asked: home.asked.filter((id) => id !== userId),
    };
  };

// Two people who have both said yes. The one who had asked is known by the name they have among friends, so their row moves at once;
// anyone else comes with the read that follows.
function nowFriends(userId: string | null, made: boolean): void {
  if (made) track("friend_added", {});
  changed((home) => {
    const asker = home.requests.find((request) => request.userId === userId);
    if (userId === null || asker === undefined) return home;
    const { displayName, pictureUrl } = asker;
    const friend = { userId, displayName, pictureUrl, since: new Date().toISOString() };
    const rest = without(userId)(home);
    return { ...rest, friends: [...rest.friends, friend].sort((a, b) => a.displayName.localeCompare(b.displayName)) };
  });
}

// Whose code it is, before asking. A link may come before this phone knows whether the person is in Friends, so that is asked with
// it: the screen asks for a name only from someone who has none, and never writes over one.
export async function previewFriend(code: string): Promise<GroupOutcome<FriendPreviewResponse>> {
  const [status, preview] = await Promise.all([ask(askStatus), ask(() => friends({ action: "preview", code }))]);
  return status.kind === "ok" ? preview : status;
}

// Asks someone to be friends, by their code or as a member of a group both are in (Decision 2). When they had asked first, or the code
// is a link's (sending it was their yes, 2026-12-31), both have said yes, and the two are friends.
export async function addFriend(by: { code: string } | { userId: string }): Promise<GroupOutcome<"asked" | "friends">> {
  const userId = "userId" in by ? by.userId : null;
  const outcome = await ask(() => friends({ action: "ask", ...by }), { gone: copy.friends.people.cantAdd });
  if (outcome.kind !== "ok") {
    // Nobody to ask any more: they left the group, or one of the two blocked the other. The people are read again.
    if (outcome.kind === "error" && outcome.code === "NOT_FOUND") void refreshFriends(true);
    return outcome;
  }
  if (outcome.data.state === "friends") nowFriends(userId, outcome.data.made);
  else changed((home) => (userId === null ? home : { ...home, asked: [...new Set([...home.asked, userId])] }));
  return { kind: "ok", data: outcome.data.state };
}

// "Accept", or "Not now", which hides the request and tells the asker nothing. A request that is not there any more leaves the list.
export async function answerFriend(asker: FriendAsker, accept: boolean): Promise<GroupOutcome<"friends" | "passed">> {
  const { userId } = asker;
  const outcome = await ask(() => friends({ action: "answer", userId, accept }), {
    gone: copy.friends.requests.gone,
  });
  if (outcome.kind !== "ok") {
    if (outcome.kind === "error" && outcome.code === "NOT_FOUND") changed(without(userId));
    return outcome;
  }
  if (outcome.data.state === "friends") nowFriends(userId, outcome.data.made);
  else changed(without(userId));
  return { kind: "ok", data: outcome.data.state };
}

export async function removeFriend(userId: string): Promise<GroupOutcome<true>> {
  const outcome = await ask(() => friends({ action: "remove", userId }));
  if (outcome.kind === "ok") changed(without(userId));
  return done(outcome);
}

// A block, undone in Profile's "Blocked people": the friendship and the requests between the two go, and each one's posts leave the
// other's groups. Never told to the person blocked.
export async function blockFriend(userId: string): Promise<GroupOutcome<true>> {
  const outcome = await ask(() => friends({ action: "block", userId }));
  if (outcome.kind === "ok") personBlocked(userId);
  return done(outcome);
}

// A report ends the friendship and blocks the person, whatever else it leads to (Decision 9). The answer never says.
export async function reportFriend(userId: string, reason: GroupReportReason): Promise<GroupOutcome<true>> {
  // "Worried" is about a person's words, and nobody has written any here: the sheet does not offer it.
  if (reason === "worried") return refusal("INVALID_REQUEST");
  const outcome = await ask(() => friends({ action: "report", userId, reason }));
  if (outcome.kind === "ok") personBlocked(userId);
  return done(outcome);
}

// Someone blocked, here or in a reading group: gone from every list at once.
export function personBlocked(userId: string): void {
  if (!useFriendStore.getState().joined) return;
  show({ fellows: readFriends().fellows.filter((fellow) => fellow.userId !== userId) });
  changed(without(userId));
}

// Whether blocking this group member may end a friendship, for the question asked before it: they are a friend, or this session has
// not read who the person's friends are.
export function mayBeFriend(userId: string): boolean {
  const { enabled, joined } = useFriendStore.getState();
  if (enabled !== true || !joined) return false;
  const { home } = readFriends();
  return home === null || home.friends.some((friend) => friend.userId === userId);
}
