import { readingGroup } from "@/api/journalApi";
import { GROUP_FACTS_DELAY_MS } from "@/constants/app";
import { loadPlanFile, readJourneys, readTicks } from "@/data/readingRepository";
import * as groupDb from "@/db/groupDb";
import { todayCalendar, viewOf } from "@/hooks/useReadingPlans";
import { subscribe } from "@/services/syncEngine";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { isoDate } from "@/utils/planCalendar";

// The phone's two facts in each of the account's reading groups (prompt 48, Decision 6), taken from the group journey's view as
// the plan's page makes it (viewOf): whether today's day of the plan is complete (`finishedOn`, the phone's own date, else null)
// and how many days are read (`daysRead`, the page's number: a day ticked ahead of its date is not counted). They go with
// reading-group's `progress` after the server confirms a tick or an untick (GROUP_FACTS_DELAY_MS after the last one), after a
// sharing switch is turned on, and when a group opens; only when they differ from what this session last sent for the group. The
// server keeps only the facts whose switch is on. A failure waits for the next of those moments. Nothing here is logged.

let live = false;
// What this session last sent for each group: "finishedOn|daysRead".
const lastSent = new Map<string, string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;

async function shareOnce(): Promise<void> {
  if (!live || !selectCanSend(useOfflineStore.getState())) return;
  let groups: groupDb.KeptGroup[];
  try {
    groups = await groupDb.listGroups();
  } catch {
    return;
  }
  if (groups.length === 0) return;
  const journeys = await readJourneys();
  const today = todayCalendar();
  for (const group of groups) {
    // The journey read with the group: the one that runs, else the newest.
    const mine = journeys.filter((journey) => journey.groupId === group.id);
    const journey = mine.find((item) => item.finishedAt === null) ?? mine.at(-1);
    if (journey === undefined) continue;
    const file = await loadPlanFile(journey.planId);
    if (!file.ok) continue;
    const view = viewOf(journey, await readTicks(journey.id), { status: "ready", file: file.data }, today);
    if (view === null) continue;
    const finishedOn = view.todayComplete ? isoDate(today) : null;
    const key = `${finishedOn ?? ""}|${view.daysRead}`;
    if (lastSent.get(group.id) === key || !live) continue;
    const result = await readingGroup({ action: "progress", groupId: group.id, finishedOn, daysRead: view.daysRead });
    if (result.ok && live) lastSent.set(group.id, key);
  }
}

// Sends the facts that changed, in every group of the account. One run at a time: a call during a run runs once more after it.
export function shareGroupFacts(): Promise<void> {
  if (running !== null) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      try {
        await shareOnce();
      } catch {
        // The phone's plans could not be read (the session is ending): the next moment tries again.
      }
    } while (again && live);
  })().finally(() => {
    running = null;
  });
  return running;
}

// A sharing switch was turned on: the group's facts go again, even if this session sent the same ones before the switch went off
// (turning it off cleared them on the server).
export function forgetSentFacts(groupId: string): void {
  lastSent.delete(groupId);
}

// Once a session (services/SupabaseAuthBridge): the facts follow each reading change the server confirmed, two seconds after
// the last one. The session's memory goes when it ends.
export function startGroupFacts(): () => void {
  live = true;
  const stopListening = subscribe((event) => {
    if (event.type !== "reading") return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void shareGroupFacts();
    }, GROUP_FACTS_DELAY_MS);
  });
  return () => {
    stopListening();
    if (timer !== null) clearTimeout(timer);
    timer = null;
    live = false;
    lastSent.clear();
  };
}
