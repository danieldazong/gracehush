import { AppState } from "react-native";

import { planById } from "@/constants/readingPlans";
import { getDeviceTimezone } from "@/data/mappers";
import { readJourney, readJourneys, readTicks, subscribeReading } from "@/data/readingRepository";
import { userHash } from "@/db/database";
import { getKeptPlan } from "@/db/readingDb";
import { setReadingTapLookup } from "@/services/notificationRouting";
import {
  cancelScheduled,
  dismissPresented,
  ensureAffirmationChannel,
  getNotificationPermission,
  listPresentedIds,
  listScheduledIds,
  notificationsAvailable,
  requestNotificationPermission,
  scheduleAt,
} from "@/services/notifications";
import { useReadingStore } from "@/store/readingStore";
import { runningLead } from "@/utils/planProgress";
import { isReadingReminderId, planReadingReminders, type ReadingReminderItem } from "@/utils/readingReminder";

// The reading plans' daily reminder on the phone (prompt 45): one local notification a day at the person's time, about the
// plan opened last while it runs (since prompt 49, the newest running plan once that one is finished or gone), planned a week
// ahead (utils/readingReminder.ts) and planned again whenever something it depends on changes: the app starts or comes to the
// front, the lead plan, the time or the switch changes, or a reading is ticked (today's reminder goes once today's readings
// are all read). Local only, with no server: it names a place in the Bible and nothing about the person. Nothing here throws,
// and the development log says a step that failed and nothing else: never an identifier, a date or the text. It talks to the
// notifications through services/notifications.ts alone.

function warn(step: string): void {
  if (__DEV__) console.warn(`[reading reminder] ${step}_failed`);
}

// What the screens need of a switch turned on: it is on; the person has not allowed notifications (the switch stays off and the
// screen points to Settings); or this build cannot show notifications at all.
export type ReadingReminderEnable = "on" | "denied" | "unavailable";

// The signed-in account, while the service follows one.
let account: string | null = null;

// A permission never asked is asked once, in context (the person has just asked to be reminded). Anything but a yes is a no; a
// quiet (provisional) permission counts as given.
async function allowed(): Promise<boolean> {
  let permission = await getNotificationPermission();
  if (permission === "undetermined") permission = await requestNotificationPermission();
  return permission === "granted";
}

// "Remind me each day" turned on: the permission first, then the switch, then the week's notifications.
export async function enableReadingReminder(): Promise<ReadingReminderEnable> {
  if (!notificationsAvailable()) return "unavailable";
  if (!(await allowed())) {
    useReadingStore.getState().setReminderOn(false);
    return "denied";
  }
  useReadingStore.getState().setReminderOn(true);
  await replanReadingReminder();
  return "on";
}

// Cancels the waiting notifications of ours that `keep` does not name and dismisses the shown ones, and answers which of the
// kept ones are already scheduled.
async function removeReminders(keep: ReadonlySet<string>): Promise<string[]> {
  let scheduled: string[] = [];
  try {
    scheduled = (await listScheduledIds()).filter(isReadingReminderId);
    for (const identifier of scheduled) {
      if (!keep.has(identifier)) await cancelScheduled(identifier);
    }
  } catch {
    warn("clear");
  }
  try {
    for (const identifier of (await listPresentedIds()).filter(isReadingReminderId)) {
      if (!keep.has(identifier)) await dismissPresented(identifier);
    }
  } catch {
    warn("clear");
  }
  return scheduled.filter((identifier) => keep.has(identifier));
}

// Removes every reading reminder of ours, waiting or shown. Sign-out ends here.
export async function clearReadingReminder(): Promise<void> {
  await removeReminders(new Set());
}

let replanning: Promise<void> | null = null;
let replanAgain = false;

// Plans the week again from what the phone holds now: the lead plan, its kept file, its ticks, the time and the switch. One at a
// time; a call while one runs makes it go round again. With the switch off, no plan running, or a plan whose file is not kept
// yet, every reminder of ours goes.
export function replanReadingReminder(): Promise<void> {
  if (replanning !== null) {
    replanAgain = true;
    return replanning;
  }
  replanning = (async () => {
    do {
      replanAgain = false;
      await replanOnce();
    } while (replanAgain);
  })().finally(() => {
    replanning = null;
  });
  return replanning;
}

async function wanted(): Promise<ReadingReminderItem[]> {
  const { reminderOn, leadJourneyId, reminderTime } = useReadingStore.getState();
  if (!reminderOn || account === null) return [];
  // The lead while it runs; when it is finished or gone, the newest running plan; with none running, no reminder (prompt 49,
  // Decision 7). It never names a finished plan.
  const journey = runningLead(await readJourneys(), leadJourneyId);
  const plan = journey === null ? null : planById(journey.planId);
  if (journey === null || plan === null) return [];
  let kept = null;
  try {
    kept = await getKeptPlan(journey.planId);
  } catch {
    // The database is closed: nothing to plan from.
  }
  if (kept === null) return [];
  return planReadingReminders({
    journey,
    plan,
    file: kept.file,
    ticks: await readTicks(journey.id),
    accountId: account,
    time: reminderTime,
    nowMs: Date.now(),
    timeZone: getDeviceTimezone(),
    hash: userHash,
  });
}

async function replanOnce(): Promise<void> {
  if (!notificationsAvailable()) return;
  let items: ReadingReminderItem[];
  try {
    items = await wanted();
  } catch {
    warn("plan");
    return;
  }
  const held = new Set(await removeReminders(new Set(items.map((item) => item.identifier))));
  const missing = items.filter((item) => !held.has(item.identifier));
  if (missing.length === 0) return;
  try {
    await ensureAffirmationChannel();
    for (const item of missing) {
      await scheduleAt({ identifier: item.identifier, fireAt: item.fireAt, title: item.title, body: item.body, data: item.data });
    }
  } catch {
    warn("schedule");
  }
}

// Follows the signed-in account until the session ends: plans on start and on every return to the app, and again when the
// store or the plans change. The tap routing learns how to tell whether a tapped reminder's plan is still on this phone.
export function startReadingReminder(signedInUserId: string): () => void {
  account = signedInUserId;
  setReadingTapLookup(async (journeyId) => (await readJourney(journeyId)) !== null);
  void replanReadingReminder();
  const appState = AppState.addEventListener("change", (status) => {
    if (status === "active") void replanReadingReminder();
  });
  const stopStore = useReadingStore.subscribe((state, previous) => {
    if (
      state.reminderOn !== previous.reminderOn ||
      state.reminderTime !== previous.reminderTime ||
      state.leadJourneyId !== previous.leadJourneyId
    ) {
      void replanReadingReminder();
    }
  });
  const stopReading = subscribeReading(() => void replanReadingReminder());
  return () => {
    appState.remove();
    stopStore();
    stopReading();
    setReadingTapLookup(null);
    account = null;
  };
}
