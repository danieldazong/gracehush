import { READING_PLANS_MAX_OPEN } from "@/constants/app";
import { BIBLE_BOOKS } from "@/constants/bibleBooks";
import { type CalendarPlan, calendarPlanById, planById, type ReadingPlanInfo } from "@/constants/readingPlans";
import type { ReadingJourney, ReadingTick, ReadPlanResponse } from "@/types";
import { sameDay } from "@/utils/planCalendar";
import { calendarDayIn, type CalendarDay } from "@/utils/zonedTime";

// How far a journey has come (prompt 45, Decision 7). A day is complete when every reading of it is marked as read, and the plan
// when every day is. Since 2026-12-18 the bar shows the days read of those that have come round since the start, not of the
// whole plan (the owner's redesign: progress says what was done, and someone who began today is never shown 0%). Prompt 49 adds
// a finished journey's numbers, the plan that leads and a plan that may begin again; prompt 54 a short plan's day for today.
// Pure: data in, answers out.

// The positions ticked on each day.
export function ticksByDay(ticks: readonly ReadingTick[]): Map<number, Set<number>> {
  const byDay = new Map<number, Set<number>>();
  for (const tick of ticks) {
    const positions = byDay.get(tick.day) ?? new Set<number>();
    positions.add(tick.position);
    byDay.set(tick.day, positions);
  }
  return byDay;
}

// Whether every reading of a day is ticked. A day the file does not have is never complete.
export function isDayComplete(file: ReadPlanResponse, day: number, ticked: ReadonlySet<number> | undefined): boolean {
  const readings = file.days[day - 1]?.readings;
  if (readings === undefined || ticked === undefined) return false;
  return readings.every((_, position) => ticked.has(position));
}

// The days that are complete.
export function completedDays(file: ReadPlanResponse, ticks: readonly ReadingTick[]): Set<number> {
  const byDay = ticksByDay(ticks);
  const complete = new Set<number>();
  for (const [day, ticked] of byDay) {
    if (isDayComplete(file, day, ticked)) complete.add(day);
  }
  return complete;
}

export type ShortPlanDay = {
  // The plan's day for today: the one finished today, else the first day not fully read (the last day once all are).
  day: number;
  // The day was finished today: the next one waits for another date, and never opens by itself.
  done: boolean;
  // The first day not fully read, or null when every day is.
  next: number | null;
};

// A short plan's day for today (prompt 54, Decisions 2 and 3). It has no dates and waits for the person: today is the first day
// not fully read, so nothing is ever missed. A day is finished today when every reading of it is ticked and the last tick falls
// on today's date in the phone's zone; of several, the highest counts.
export function shortPlanDay(
  file: ReadPlanResponse,
  ticks: readonly ReadingTick[],
  today: CalendarDay,
  timeZone: string,
): ShortPlanDay {
  const complete = completedDays(file, ticks);
  const lastTick = new Map<number, number>();
  for (const tick of ticks) {
    const at = Date.parse(tick.readAt);
    if (at > (lastTick.get(tick.day) ?? -Infinity)) lastTick.set(tick.day, at);
  }
  const finishedToday = [...complete].filter((day) => {
    const at = lastTick.get(day);
    return at !== undefined && sameDay(calendarDayIn(new Date(at), timeZone), today);
  });
  const next = file.days.find((day) => !complete.has(day.day))?.day ?? null;
  if (finishedToday.length > 0) return { day: Math.max(...finishedToday), done: true, next };
  return { day: next ?? file.totalDays, done: false, next };
}

export type DaysRead = { read: number; due: number; percent: number };

// Of the days that have come round (`due`: since the start, today included when it has a reading), how many are complete, and
// that share as a whole percent rounded down, so the bar is full only when every one is read. A day ticked ahead of its date
// is not counted, and before the start nothing has come round.
export function daysRead(due: ReadonlySet<number>, complete: ReadonlySet<number>): DaysRead {
  let read = 0;
  for (const day of due) if (complete.has(day)) read += 1;
  return { read, due: due.size, percent: due.size === 0 ? 0 : Math.floor((read / due.size) * 100) };
}

// A finished journey at a glance (prompt 49, Decision 3): the plan's days, and the Bible's books and chapters as the book list
// counts them (66 and 1,189). True numbers only: none is typed. The card adds the thousands comma. A calendar plan's alone: a
// short plan did not read the whole Bible.
export type JourneyGlance = { days: number; books: number; chapters: number };

export function journeyGlance(plan: CalendarPlan): JourneyGlance {
  return {
    days: plan.totalDays,
    books: BIBLE_BOOKS.length,
    chapters: BIBLE_BOOKS.reduce((sum, book) => sum + book.chapters, 0),
  };
}

// The plan that leads by default (prompt 49, Decision 7): the one named while it runs, else the newest running one by when it
// was started, else none. A finished journey never leads by default: the reminder, Today's card and the Bible home's fallback
// all follow this.
export function runningLead(journeys: readonly ReadingJourney[], leadId: string | null): ReadingJourney | null {
  const runs = journeys.filter((journey) => journey.finishedAt === null);
  const named = runs.find((journey) => journey.id === leadId);
  if (named !== undefined) return named;
  return [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

// The running plans as the Bible home lists them (2026-12-26, when short plans stopped counting toward the three): the one that
// leads, then the ones read or started last, so the few it shows are the few in use.
export function lastReadFirst<T extends { journey: ReadingJourney; ticks: readonly ReadingTick[] }>(
  views: readonly T[],
  leadId: string | null,
): T[] {
  const lastUsed = (view: T) =>
    view.ticks.reduce((last, tick) => Math.max(last, Date.parse(tick.readAt)), Date.parse(view.journey.createdAt));
  const leads = (view: T) => Number(view.journey.id === leadId);
  return [...views].sort((a, b) => leads(b) - leads(a) || lastUsed(b) - lastUsed(a));
}

// Whether one more plan through the whole Bible may start (prompt 45, Decision 6): at most READING_PLANS_MAX_OPEN of them run at a
// time. A short plan never counts, and may always start (2026-12-26): nobody who needs five days on grief is told that they follow
// too many plans.
export function roomForWholeBible(journeys: readonly Pick<ReadingJourney, "planId" | "finishedAt">[]): boolean {
  const running = journeys.filter((journey) => journey.finishedAt === null && calendarPlanById(journey.planId) !== null);
  return running.length < READING_PLANS_MAX_OPEN;
}

// A plan the finish card may begin again, and the wizard open on (Decision 4): one the catalog has and no journey of it runs.
// A finished journey of the same plan does not count.
export function startablePlan(
  planId: string | undefined,
  journeys: readonly Pick<ReadingJourney, "planId" | "finishedAt">[],
): ReadingPlanInfo | null {
  const plan = planId === undefined ? null : planById(planId);
  if (plan === null) return null;
  return journeys.some((journey) => journey.planId === plan.id && journey.finishedAt === null) ? null : plan;
}
