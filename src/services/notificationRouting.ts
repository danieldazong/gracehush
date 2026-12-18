import { navigationRef } from "@/navigation/navigationRef";
import { readTapData, type AffirmationTapData } from "@/services/affirmationPlanner";
import { track } from "@/services/analytics";
import { addTapListener, showNotificationsQuietly, takeLastTap, type NotificationTap } from "@/services/notifications";
import { readReadingTap } from "@/utils/readingReminder";
import { isTrialReminderTap } from "@/utils/trialReminder";

// A tapped affirmation notification opens its reflection on the Affirmations tab (step 28), and never starts the devotional or
// the ambient sound. A tap is held until the signed-in screens are up and the account is known: when the app was closed the
// tap arrives before the fonts, Clerk and the navigator have loaded. A tap from another account's notification opens nothing.
// A tapped trial reminder (2026-11-18) opens Profile, where the plan and Manage subscription are; it names no account, so it
// needs only the signed-in screens. Since prompt 43 Profile is a screen on the root stack, no longer a tab.
// A tapped reading reminder (prompt 45) opens the day's readings, when its plan is still on this phone (the reading reminder
// service says, once the account's database is open), and otherwise the Bible tab.

let tapUser: string | null = null; // the signed-in account's hash (database.ts userHash), set by the scheduler
let pending: AffirmationTapData | null = null;
let pendingProfile = false; // a trial reminder was tapped
let pendingReading: { journeyId: string; day: number } | null = null; // a reading reminder was tapped
let readingLookup: ((journeyId: string) => Promise<boolean>) | null = null;
const handled: string[] = []; // the listener and the last response can both report one tap: it is acted on once

// Once, when the app starts (App.tsx). The tap that opened the app is read here; later taps come through the listener.
export function startNotificationRouting(): () => void {
  showNotificationsQuietly();
  const stop = addTapListener(receive);
  const opening = takeLastTap();
  if (opening !== null) receive(opening);
  return stop;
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

async function openReading(tap: { journeyId: string; day: number }, lookup: (journeyId: string) => Promise<boolean>) {
  let kept = false;
  try {
    kept = await lookup(tap.journeyId);
  } catch {
    // The database closed: the Bible tab, then.
  }
  if (!navigationRef.isReady() || !navigationRef.getRootState()?.routeNames.includes("MainTabs")) return;
  if (kept) navigationRef.navigate("ReadingDay", { journeyId: tap.journeyId, day: tap.day });
  // The plan is gone (stopped, or finished on another phone): the Bible tab, in place of whatever is in front.
  else navigationRef.navigate("MainTabs", { screen: "Bible" }, { pop: true });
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
  if (pending === null || tapUser === null || !routeNames?.includes("Reflection")) return;
  const tap = pending;
  pending = null;
  if (tap.userHash !== tapUser) return;
  // The slot only: never the entry, the account or the words (step 34). A crisis entry never has a notification.
  track("affirmation_notification_opened", { slot: tap.slot });
  navigationRef.navigate("Reflection", { entryId: tap.entryId, tab: "affirmations" });
}
