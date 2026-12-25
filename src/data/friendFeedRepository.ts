import { friends } from "@/api/journalApi";
import { copy } from "@/constants/copy";
import type { ReadingPlanInfo } from "@/constants/readingPlans";
import type { VersePlace } from "@/constants/verseOfDay";
import { ask, changed, done, readFriends, refreshFriends, showChange } from "@/data/friendRepository";
import type { GroupOutcome } from "@/data/groupRepository";
import { track } from "@/services/analytics";
import type { FriendPart } from "@/store/friendStore";
import type { FriendsHomeResponse, InboxKind } from "@/types";

// What friends share, and the bell (prompt 57). Both come with the friends (`home`) and are held as the friends are, in memory for this
// sign-in alone. A share is a place in the Bible or a plan, never words: each phone reads the verse in its own translation. So nothing here
// is screened and nothing goes to Google. Everything needs the internet.

const lines = copy.friends.feed.errors;

export type Shareable = { kind: "verse"; place: VersePlace } | { kind: "plan"; plan: ReadingPlanInfo };

// What there was to share with or to answer is gone (no friend left, a share that ended): the view is read again.
function readAgainWhenGone(outcome: GroupOutcome<unknown>): void {
  if (outcome.kind === "error" && outcome.code === "NOT_FOUND") void refreshFriends(true);
}

// Shares a verse's place or a plan with every friend. It is sent field by field, so nothing else can go with it.
export async function shareWithFriends(what: Shareable): Promise<GroupOutcome<true>> {
  const outcome = await ask(
    () => {
      if (what.kind === "plan") return friends({ action: "share", planId: what.plan.id });
      const { book, chapter, first, last } = what.place;
      return friends({ action: "share", verse: { book, chapter, first, last } });
    },
    { offline: lines.offline, failed: lines.failed, gone: lines.nobody },
  );
  readAgainWhenGone(outcome);
  if (outcome.kind === "ok") {
    track("friend_share_sent", { kind: what.kind });
    void refreshFriends(true);
  }
  return done(outcome);
}

// "Remove": it goes for everyone.
export async function removeShare(shareId: string): Promise<GroupOutcome<true>> {
  const outcome = await ask(() => friends({ action: "remove-share", shareId }));
  if (outcome.kind === "ok") {
    changed((home) => ({ ...home, shares: home.shares.filter((share) => share.shareId !== shareId) }));
  }
  return done(outcome);
}

// The hearts on their way: a second tap on one does nothing until its answer has come, as in a group.
const hearting = new Set<string>();

// A heart on what a friend shared, given or taken back: shown at once, and undone when it could not be sent.
export async function heartShare(shareId: string, on: boolean): Promise<GroupOutcome<true>> {
  if (hearting.has(shareId)) return { kind: "ok", data: true };
  const set = (hearted: boolean) => (home: FriendsHomeResponse) => ({
    ...home,
    shares: home.shares.map((share) => (share.shareId === shareId ? { ...share, hearted } : share)),
  });
  hearting.add(shareId);
  showChange(set(on));
  const outcome = await ask(() => friends({ action: "heart", shareId, on }), {
    offline: lines.heart,
    failed: lines.heart,
  });
  hearting.delete(shareId);
  if (outcome.kind === "ok") {
    if (on) track("friend_reaction_sent", {});
    changed(set(on));
  } else {
    showChange(set(!on));
    readAgainWhenGone(outcome);
  }
  return done(outcome);
}

// ---------------------------------------------------------------------------------------------------------------- the bell

export type BellLine = { kind: InboxKind; userId: string; name: string; pictureUrl: string | null; at: string };

// The part of the Friends view a line is about: where a tap on it goes.
export const BELL_PARTS: Record<InboxKind, FriendPart> = {
  request: "requests",
  friend: "friends",
  asked: "asked",
  answered: "asked",
  prayed: "mine",
  hearted: "shared",
};

// The lines the bell shows, the newest first: of friends, and of the people who ask, who are listed in the view by the same names. A kind
// this app does not know is left out.
export function bellLines(home: FriendsHomeResponse): BellLine[] {
  const people = new Map([...home.requests, ...home.friends].map((person) => [person.userId, person]));
  return home.inbox.items.flatMap(({ kind, userId, at }) => {
    const person = people.get(userId);
    return person === undefined || !(kind in BELL_PARTS) ? [] : [{ kind, userId, name: person.displayName, pictureUrl: person.pictureUrl, at }];
  });
}

export const isNewLine = (line: BellLine, seenAt: string | null): boolean =>
  seenAt === null || Date.parse(line.at) > Date.parse(seenAt);

// The bell was opened: every line it shows is seen, up to the newest of them and no further, so one that comes meanwhile is still new.
export async function seeBell(): Promise<void> {
  const { home } = readFriends();
  const newest = home === null ? undefined : bellLines(home)[0];
  if (home === null || newest === undefined || !isNewLine(newest, home.inbox.seenAt)) return;
  const seen = (now: FriendsHomeResponse) => ({ ...now, inbox: { ...now.inbox, seenAt: newest.at } });
  showChange(seen);
  if ((await ask(() => friends({ action: "see-inbox", at: newest.at }))).kind === "ok") changed(seen);
}
