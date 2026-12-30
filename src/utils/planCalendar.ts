import type { CalendarPlan } from "@/constants/readingPlans";
import type { PlanDay } from "@/types";
import { addDays, type CalendarDay } from "@/utils/zonedTime";

// Which day of a plan a date is, for the lead's fifteen alone: a short plan (prompt 54) has no date, and its day for today is
// planProgress.ts's shortPlanDay.
//
// Since 2026-12-28 (the lead) a plan a person reads on their own counts from its start: day 1 is the day it begins, today or a
// date they chose, every date after it is the next day, and after the last day it goes round again.
//
// Since 2026-12-30 (the lead) a plan read with a group counts the same way, from the group's start: a journey read with a group,
// or once read with one, carries that date as its `dayOne`, so every member is on the group's day, and a journey that leaves its
// group keeps its day. Its own start is then only where the plan begins for that person: the day they joined. (Until then a
// group's plan kept the guide's calendar, day 1 on January 1, and someone who made a group on their plan's third day found it on
// day 364.)
//
// Nothing here reads a clock: the caller gives the calendar day of the phone's zone (utils/zonedTime.ts), so every function is pure.

export type PlanDayState =
  | { kind: "day"; day: number }
  // The plan has not begun: it begins on `startsOn`.
  | { kind: "notYet"; startsOn: CalendarDay };

export type CameRoundDay = { day: number; date: CalendarDay };

// "2026-03-04" as a calendar day, and back (a journey's starts_on is kept as this text).
export function parseIsoDate(iso: string): CalendarDay {
  return { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)), day: Number(iso.slice(8, 10)) };
}

export function isoDate(day: CalendarDay): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${day.year}-${two(day.month)}-${two(day.day)}`;
}

export function compareDays(a: CalendarDay, b: CalendarDay): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

export function sameDay(a: CalendarDay, b: CalendarDay): boolean {
  return compareDays(a, b) === 0;
}

// A journey's day 1 when it is not its own start: the start of the group it reads with, or read with.
export function dayOneOf(journey: { dayOne: string | null }): CalendarDay | null {
  return journey.dayOne === null ? null : parseIsoDate(journey.dayOne);
}

// How many days after `from` a date is (UTC has no change of the clock).
function daysBetween(from: CalendarDay, date: CalendarDay): number {
  return Math.round((Date.UTC(date.year, date.month - 1, date.day) - Date.UTC(from.year, from.month - 1, from.day)) / 86_400_000);
}

// Which day of the plan a date is, for a journey that began on `startsOn`. Day 1 is that day, or `dayOne` when the journey has
// one (a group's start, never after the journey's own); before the journey's own start the plan has not begun for the person.
export function dayOn(
  plan: CalendarPlan,
  startsOn: CalendarDay,
  date: CalendarDay,
  dayOne: CalendarDay | null = null,
): PlanDayState {
  if (compareDays(date, startsOn) < 0) return { kind: "notYet", startsOn };
  const since = daysBetween(dayOne ?? startsOn, date) % plan.totalDays;
  return { kind: "day", day: (since < 0 ? since + plan.totalDays : since) + 1 };
}

// The days that have come round since the journey's own start, today excluded, the newest first, each with the latest date it
// came round on. The caller leaves out the ones that are fully read ("Earlier readings", Decision 3).
export function cameRound(
  plan: CalendarPlan,
  startsOn: CalendarDay,
  today: CalendarDay,
  dayOne: CalendarDay | null = null,
): CameRoundDay[] {
  const latest = new Map<number, CalendarDay>();
  for (let date = startsOn; compareDays(date, today) < 0; date = addDays(date, 1)) {
    const state = dayOn(plan, startsOn, date, dayOne);
    if (state.kind === "day") latest.set(state.day, date);
  }
  return [...latest].map(([day, date]) => ({ day, date })).sort((a, b) => compareDays(b.date, a.date));
}

// The calendar date a day of the plan falls on for this journey: the latest date it came round on (today included), or else the
// next date it will. Which day a date is, is `dayOn`'s business, so this asks it day by day; a plan is at most 1460 days, so the
// look ahead stops there.
export function dateOfDay(
  plan: CalendarPlan,
  startsOn: CalendarDay,
  today: CalendarDay,
  day: number,
  dayOne: CalendarDay | null = null,
): CalendarDay {
  let latest: CalendarDay | null = null;
  for (let date = startsOn; compareDays(date, today) <= 0; date = addDays(date, 1)) {
    const state = dayOn(plan, startsOn, date, dayOne);
    if (state.kind === "day" && state.day === day) latest = date;
  }
  if (latest !== null) return latest;
  let date = compareDays(today, startsOn) < 0 ? startsOn : addDays(today, 1);
  for (let ahead = 0; ahead <= 1460; ahead += 1, date = addDays(date, 1)) {
    const state = dayOn(plan, startsOn, date, dayOne);
    if (state.kind === "day" && state.day === day) return date;
  }
  return startsOn;
}

// A day's title: the file's summary ("Genesis 1-3"; a short plan's day has a title of ours), or a Balanced day's two titles
// joined with a middle dot.
export function dayTitle(day: Pick<PlanDay, "summary" | "oldTestament" | "second">): string {
  if (day.summary !== null) return day.summary;
  return [day.oldTestament, day.second].filter((part): part is string => part !== null).join(" · ");
}

// A day's passages by their places in the Bible ("1 Peter 5:6-7 · Psalm 62:5-8"): what a short plan's reminder says in place of
// the day's title, because the title can tell what the plan is about (prompt 54, Decision 4).
export function dayPassages(day: Pick<PlanDay, "readings">): string {
  return day.readings.map((reading) => reading.label).join(" · ");
}

// The year a person looks for a Bible plan for around New Year (2026-12-28, after Bible.com's): the coming one from December 15, this
// one through January 31, and null on any other day.
export function newYearOf({ year, month, day }: CalendarDay): number | null {
  if (month === 12 && day >= 15) return year + 1;
  return month === 1 ? year : null;
}
