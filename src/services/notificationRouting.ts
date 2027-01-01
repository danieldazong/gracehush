import { navigationRef } from "@/navigation/navigationRef";
import { readTapData, type AffirmationTapData } from "@/services/affirmationPlanner";
import { track } from "@/services/analytics";
import {
  addArrivalListener,
  addTapListener,
  showNotificationsQuietly,
  takeLastTap,
  type NotificationTap,
} from "@/services/notifications";
import { useFriendStore, type FriendPart } from "@/store/friendStore";
import { useReadingStore } from "@/store/readingStore";
import { readReadingTap } from "@/utils/readingReminder";
import { isTrialReminderTap } from "@/utils/trialReminder";

// A tapped affirmation notification opens its reflection on the Affirmations tab (step 28), and never starts the devotional or
// the ambient sound. A tap is held until the signed-in screens are up and the account is known: when the app was closed the
// tap arrives before the fonts, Clerk and the navigator have loaded. A tap from another account's notification opens nothing.
// A tapped trial reminder (2026-11-18) opens Profile, where the plan and Manage subscription are; it names no account, so it
// needs only the signed-in screens. Since prompt 43 Profile is a screen on the root stack, no longer a tab.
// A tapped reading reminder (prompt 45) opens the day's readings, when its plan is still on this phone (the reading reminder
// service says, once the account's database is open), and otherwise My plans.
// A tapped group notification (prompt 48, pushed by the server) opens its group, a reply's on that day's Discussion and
// encouragement's on Today, only when the group is one of the signed-in account's groups (the push registration says, once the
// account's database is open); otherwise nothing opens. Prompt 50: a request to join opens the leader's group with its Members over
// it (a page of their own since 2026-12-31, so back from them is the group), and a welcome opens the group on Today once the
// account's groups were read again (the phone does not keep the group yet). Prompt 50c: a post that waits opens the leader's group
// on the Discussion.
// A tapped notification of Friends (prompt 55) opens the Plans tab on "Friends", read again at once: its data names nobody. Once that read
// has answered, the view goes to the part the notification is about (prompt 57). One that arrives while the app is open has the friends
// read again at once, untapped and opening nothing (2027-01-01): someone who accepts a link shows on a Friends view already in front.

let tapUser: string | null = null; // the signed-in account's hash (database.ts userHash), set by the scheduler
let pending: AffirmationTapData | null = null;
let pendingProfile = false; // a trial reminder was tapped
let pendingReading: { journeyId: string; day: number } | null = null; // a reading reminder was tapped
let readingLookup: ((journeyId: string) => Promise<boolean>) | null = null;
let pendingGroup: GroupTap | null = null; // a group notification was tapped
let groupLookup: ((groupId: string) => Promise<boolean>) | null = null;
let groupRefresh: (() => Promise<void>) | null = null; // reads the account's groups again, for a welcome
let pendingFriends: FriendPart | null = null; // a notification of Friends was tapped
let friendRefresh: (() => Promise<void>) | null = null; // reads the account's friends again
const handled: string[] = []; // the listener and the last response can both report one tap: it is acted on once

// Once, when the app starts (App.tsx). The tap that opened the app is read here; later taps come through the listener.
export function startNotificationRouting(): () => void {
  showNotificationsQuietly();
  const stopTaps = addTapListener(receive);
  const stopArrivals = addArrivalListener((data) => {
    if (readFriendTap(data) !== null) void friendRefresh?.();
  });
  const opening = takeLastTap();
  if (opening !== null) receive(opening);
  return () => {
    stopTaps();
    stopArrivals();
  };
}

function receive(tap: NotificationTap): void {
  if (handled.includes(tap.key)) return;
  handled.push(tap.key);
  if (handled.length > 20) handled.shift();
  if (isTrialReminderTap(tap.data)) {
    pendingProfile = true;
    openPendingTap();
    return;
  }
  const reading = readReadingTap(tap.data);
  if (reading !== null) {
    pendingReading = reading;
    openPendingTap();
    return;
  }
  const group = readGroupTap(tap.data);
  if (group !== null) {
    pendingGroup = group;
    openPendingTap();
    return;
  }
  const friends = readFriendTap(tap.data);
  if (friends !== null) {
    pendingFriends = friends;
    openPendingTap();
    return;
  }
  const data = readTapData(tap.data);
  if (data === null) return;
  pending = data;
  openPendingTap();
}

// The scheduler sets the account when a user signs in and clears it when the session ends.
export function setTapUser(hash: string | null): void {
  tapUser = hash;
  openPendingTap();
}

// The reading reminder service (prompt 45) says how to tell whether a tapped reminder's plan is still on this phone, once the
// account's database is open, and takes it back when the session ends. A tap waits until it is known.
export function setReadingTapLookup(lookup: ((journeyId: string) => Promise<boolean>) | null): void {
  readingLookup = lookup;
  openPendingTap();
}

// A group notification's data, as the server makes it (supabase/functions/_shared/groups/push.ts): { kind: "group_reply",
// groupId, day }, { kind: "group_encouragement", groupId }, and since prompt 50 { kind: "group_request", groupId } (to the
// leader) and { kind: "group_welcome", groupId } (`fresh`: the account's groups are read again first), and since prompt 50c
// { kind: "group_waiting", groupId } (to the leader: the posts that wait stand at the top of the Discussion). Anything else is not one.
type GroupTap =
  | { groupId: string; section: "discussion"; day?: number }
  | { groupId: string; section: "today" }
  | { groupId: string; section: "today"; fresh: true }
  | { groupId: string; section: "members" };

export function readGroupTap(data: unknown): GroupTap | null {
  if (typeof data !== "object" || data === null) return null;
  const { kind, groupId, day } = data as Record<string, unknown>;
  if (typeof groupId !== "string" || groupId === "") return null;
  if (kind === "group_encouragement") return { groupId, section: "today" };
  if (kind === "group_welcome") return { groupId, section: "today", fresh: true };
  if (kind === "group_request") return { groupId, section: "members" };
  if (kind === "group_waiting") return { groupId, section: "discussion" };
  if (kind !== "group_reply" || typeof day !== "number" || !Number.isInteger(day) || day < 1) return null;
  return { groupId, section: "discussion", day };
}

// The push registration (prompt 48) says how to tell whether a tapped notification's group is one of the account's, once the
// account's database is open, and takes it back when the session ends. A tap waits until it is known.
export function setGroupTapLookup(lookup: ((groupId: string) => Promise<boolean>) | null): void {
  groupLookup = lookup;
  openPendingTap();
}

// The group data (prompt 50) says how to read the account's groups again, for a welcome's tap, and takes it back when the
// session ends. A welcome's tap waits until it is known.
export function setGroupTapRefresh(refresh: (() => Promise<void>) | null): void {
  groupRefresh = refresh;
  openPendingTap();
}

// The notifications of Friends, as the server makes them (supabase/functions/_shared/friends/push.ts): { kind } and nothing more.
// Prompt 55: someone asks to be friends, or said yes. Prompt 56: a friend asked for prayer, prayed, or marked their request answered. Each
// with the part of the Friends view it is about (prompt 57).
const FRIEND_PARTS: ReadonlyMap<unknown, FriendPart> = new Map([
  ["friend_request", "requests"],
  ["friend_accepted", "friends"],
  ["prayer_request", "asked"],
  ["prayer_prayed", "mine"],
  ["prayer_answered", "asked"],
]);
export function readFriendTap(data: unknown): FriendPart | null {
  if (typeof data !== "object" || data === null) return null;
  return FRIEND_PARTS.get((data as Record<string, unknown>).kind) ?? null;
}

// The friend data (prompt 55) says how to read the account's friends again, and takes it back when the session ends. A tap waits
// until it is known.
export function setFriendTapRefresh(refresh: (() => Promise<void>) | null): void {
  friendRefresh = refresh;
  openPendingTap();
}

async function openGroupTap(
  tap: GroupTap,
  lookup: (groupId: string) => Promise<boolean>,
  refresh: (() => Promise<void>) | null,
) {
  if (refresh !== null) {
    try {
      await refresh();
    } catch {
      // Offline or failed: the groups the phone keeps decide.
    }
  }
  let mine = false;
  try {
    mine = await lookup(tap.groupId);
  } catch {
    // The database closed: nothing opens.
  }
  if (!mine || !navigationRef.isReady() || !navigationRef.getRootState()?.routeNames.includes("ReadingGroup")) return;
  // pop: true goes back to the group's screen when it is already open (one group is one screen: getId) and follows the section
  // there, and otherwise pushes it over whatever is in front.
  if (tap.section === "members") {
    // A request to join: the group, then its Members over it, where the leader answers (one page a group, too).
    navigationRef.navigate("ReadingGroup", { groupId: tap.groupId }, { pop: true });
    navigationRef.navigate("GroupMembers", { groupId: tap.groupId }, { pop: true });
    return;
  }
  navigationRef.navigate(
    "ReadingGroup",
    tap.section === "discussion"
      ? { groupId: tap.groupId, section: "discussion", day: tap.day }
      : { groupId: tap.groupId, section: tap.section },
    { pop: true },
  );
}

async function openReading(tap: { journeyId: string; day: number }, lookup: (journeyId: string) => Promise<boolean>) {
  let kept = false;
  try {
    kept = await lookup(tap.journeyId);
  } catch {
    // The database closed: the plans, then.
  }
  if (!navigationRef.isReady() || !navigationRef.getRootState()?.routeNames.includes("MainTabs")) return;
  if (kept) navigationRef.navigate("ReadingDay", { journeyId: tap.journeyId, day: tap.day });
  // The plan is gone (stopped, or finished on another phone): the person's plans, in place of whatever is in front.
  else {
    useReadingStore.getState().setPlansChip("mine");
    navigationRef.navigate("MainTabs", { screen: "Plans" }, { pop: true });
  }
}

// Also called by the NavigationContainer when it is ready and when its state changes (the signed-in screens mounting).
export function openPendingTap(): void {
  if (!navigationRef.isReady()) return;
  const routeNames = navigationRef.getRootState()?.routeNames;
  if (pendingProfile && routeNames?.includes("MainTabs")) {
    pendingProfile = false;
    // Profile on the root stack (prompt 43). pop: true goes back to a Profile that is already open, and otherwise pushes it over
    // whatever is in front, so its back button returns there (the popTo vendor note).
    navigationRef.navigate("Profile", undefined, { pop: true });
  }
  if (pendingReading !== null && readingLookup !== null && routeNames?.includes("ReadingDay")) {
    const tap = pendingReading;
    pendingReading = null;
    void openReading(tap, readingLookup);
  }
  if (pendingGroup !== null && groupLookup !== null && routeNames?.includes("ReadingGroup")) {
    const tap = pendingGroup;
    const fresh = "fresh" in tap;
    if (!fresh || groupRefresh !== null) {
      pendingGroup = null;
      void openGroupTap(tap, groupLookup, fresh ? groupRefresh : null);
    }
  }
  if (pendingFriends !== null && friendRefresh !== null && routeNames?.includes("MainTabs")) {
    const part = pendingFriends;
    pendingFriends = null;
    useReadingStore.getState().setPlansChip("friends");
    navigationRef.navigate("MainTabs", { screen: "Plans" }, { pop: true });
    void friendRefresh().then(() => useFriendStore.getState().setPart(part));
  }
  if (pending === null || tapUser === null || !routeNames?.includes("Reflection")) return;
  const tap = pending;
  pending = null;
  if (tap.userHash !== tapUser) return;
  // The slot only: never the entry, the account or the words (step 34). A crisis entry never has a notification.
  track("affirmation_notification_opened", { slot: tap.slot });
  navigationRef.navigate("Reflection", { entryId: tap.entryId, tab: "affirmations" });
}
