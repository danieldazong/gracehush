import { READING_REMINDER_DAYS } from "@/constants/app";
import { copy } from "@/constants/copy";
import type { ReadingPlanInfo } from "@/constants/readingPlans";
import type { ReadingJourney, ReadingTick, ReadPlanResponse } from "@/types";
import { dayOn, dayOneOf, dayPassages, dayTitle, parseIsoDate } from "@/utils/planCalendar";
import { completedDays, shortPlanDay } from "@/utils/planProgress";
import { addDays, type CalendarDay, calendarDayIn, instantAt, isTimeZone } from "@/utils/zonedTime";

// The reading plans' daily reminder, worked out (prompt 45, Decision 15). Pure: no phone, no clock of its own, and the hash is
// handed in. One local notification a day at the person's time, about the plan opened last, for today and the next
// READING_REMINDER_DAYS - 1 days: only on a day that has a reading (never February 29 or a six-month plan's rest days), never
// before the plan begins, not for a day whose readings are all marked as read, and none at all once the plan is complete or
// while the switch is off. The title is "Today’s reading" and the body the day's title, a place in the Bible ("Genesis 1–3"):
// never a word of scripture, and nothing about the person. A short plan (prompt 54) waits for the person: every reminder ahead is
// about the first day not fully read, by its passages ("1 Peter 5:6–7 · Psalm 62:5–8"), because the day's title can tell what the
// plan is about; on a date on which a day was finished there is none. services/readingReminder.ts schedules what this plans.

// Everything of ours starts with the prefix, so a clean-up never touches an affirmation ("aff-…") or a trial reminder ("trial-…").
export const READING_REMINDER_PREFIX = "read-";
// Its tap data, and what the tap routing looks for.
export const READING_REMINDER_KIND = "reading_reminder";
// iOS refuses a time that has passed: a reminder due within a minute is left out.
const MIN_LEAD_MS = 60_000;
// How much of the hash an identifier carries.
const HASH_LENGTH = 8;

export type ReadingReminderItem = {
  identifier: string;
  fireAt: Date;
  title: string;
  body: string;
  data: { kind: typeof READING_REMINDER_KIND; journeyId: string; day: number };
};

export type ReadingReminderInput = {
  journey: ReadingJourney;
  plan: ReadingPlanInfo;
  file: ReadPlanResponse;
  ticks: readonly ReadingTick[];
  // The signed-in account's id: in the hash, so another account's reminder is never taken for this one's.
  accountId: string;
  // "HH:mm" on the phone's clock.
  time: string;
  nowMs: number;
  timeZone: string;
  // A hex digest of a text (the phone's SHA-256, db/database.ts userHash; a fake in a check).
  hash: (text: string) => Promise<string>;
};

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const two = (n: number) => String(n).padStart(2, "0");

// The reminders to hold, the earliest first. Empty when the plan is complete, the time is not a time, or no day ahead has a
// reading left to read. An identifier is "read-{yyyymmdd}-{hhmm}-{hash}", the hash over the time, the words, the journey and
// the account: a reminder already scheduled with the same identifier is left alone, and one whose words or time changed is not.
export async function planReadingReminders(input: ReadingReminderInput): Promise<ReadingReminderItem[]> {
  const { journey, plan, file, nowMs, time } = input;
  if (journey.finishedAt !== null || !TIME.test(time) || !Number.isFinite(nowMs)) return [];
  const zone = isTimeZone(input.timeZone) ? input.timeZone : "UTC";
  const today = calendarDayIn(new Date(nowMs), zone);
  const complete = completedDays(file, input.ticks);
  const short = plan.kind === "short" ? shortPlanDay(file, input.ticks, today, zone) : null;
  // The day a date's reminder is about, or null for none.
  const dayFor = (date: CalendarDay, ahead: number): number | null => {
    if (plan.kind === "short") return short === null || (ahead === 0 && short.done) ? null : short.next;
    const state = dayOn(plan, parseIsoDate(journey.startsOn), date, dayOneOf(journey));
    return state.kind === "day" && !complete.has(state.day) ? state.day : null;
  };
  const items: ReadingReminderItem[] = [];
  for (let ahead = 0; ahead < READING_REMINDER_DAYS; ahead += 1) {
    const date = addDays(today, ahead);
    const day = dayFor(date, ahead);
    const planDay = day === null ? undefined : file.days[day - 1];
    if (day === null || planDay === undefined) continue;
    const fireAt = instantAt(date, time, zone);
    if (fireAt.getTime() < nowMs + MIN_LEAD_MS) continue;
    const title = copy.notifications.readingReminder.title;
    const body = plan.kind === "short" ? dayPassages(planDay) : dayTitle(planDay);
    const digest = await input.hash(`${input.accountId}|${journey.id}|${time}|${title}|${body}`);
    items.push({
      identifier: `${READING_REMINDER_PREFIX}${date.year}${two(date.month)}${two(date.day)}-${time.replace(":", "")}-${
        digest.slice(0, HASH_LENGTH)
      }`,
      fireAt,
      title,
      body,
      data: { kind: READING_REMINDER_KIND, journeyId: journey.id, day },
    });
  }
  return items;
}

export function isReadingReminderId(identifier: string): boolean {
  return identifier.startsWith(READING_REMINDER_PREFIX);
}

// The journey and the day a tapped reading reminder names, or null for any other notification. Expo Go adds keys of its own to
// a notification's data, so only ours are read.
export function readReadingTap(data: unknown): { journeyId: string; day: number } | null {
  if (typeof data !== "object" || data === null) return null;
  const record = data as Record<string, unknown>;
  if (record.kind !== READING_REMINDER_KIND) return null;
  const { journeyId, day } = record;
  if (typeof journeyId !== "string" || journeyId === "" || typeof day !== "number" || !Number.isInteger(day) || day < 1) {
    return null;
  }
  return { journeyId, day };
}
