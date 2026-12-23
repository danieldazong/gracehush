import type { CalendarPlan } from "@/constants/readingPlans";
import type { PlanDay } from "@/types";
import { addDays, type CalendarDay } from "@/utils/zonedTime";

// The reading plans' calendar (prompt 45, Decisions 1, 2, 4 and 5), for the lead's fifteen alone: a short plan (prompt 54) has
// no date, and its day for today is planProgress.ts's shortPlanDay. The guide fixes every plan to the calendar: day 1 is
// January 1, day 365 is December 31, and February 29 has no reading (a rest). A six-month plan runs twice a year: the second
// run begins July 1, its day 181 is December 28, and December 29 to 31 rest. A multi-year plan's year one is the calendar year
// the journey started in, or, for a journey read with a group (prompt 47), the journey's `yearOne`: the calendar year of the
// group's start, so every member is on the group's day; after its last year, year one comes round again. Nothing here reads a clock: the caller gives the
// calendar day of the phone's zone (utils/zonedTime.ts), so every function is pure.

export type PlanDayState =
  | { kind: "day"; day: number }
  // No reading today: February 29, or December 29 to 31 of a six-month plan's second run.
  | { kind: "rest" }
  // The plan has not begun: it begins on `startsOn`.
  | { kind: "notYet"; startsOn: CalendarDay };

export type CameRoundDay = { day: number; date: CalendarDay };

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const HALF_YEAR_DAYS = 181;
const YEAR_DAYS = 365;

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

// The day of the year with no February 29: January 1 is 1 and December 31 is 365 whatever the year. Null on February 29.
function dayOfYear(date: CalendarDay): number | null {
  if (date.month === 2 && date.day === 29) return null;
  let ordinal = date.day;
  for (let month = 0; month < date.month - 1; month += 1) ordinal += MONTH_DAYS[month];
  return ordinal;
}

const isSixMonths = (plan: CalendarPlan) => plan.totalDays === HALF_YEAR_DAYS;
const yearsOf = (plan: CalendarPlan) => Math.max(1, Math.round(plan.totalDays / YEAR_DAYS));

// A day a plan can begin on from day 1: January 1, and July 1 for a six-month plan.
export function isStartDate(plan: CalendarPlan, day: CalendarDay): boolean {
  return (day.month === 1 && day.day === 1) || (isSixMonths(plan) && day.month === 7 && day.day === 1);
}

// "Start at the beginning": today when today is a start date, else the next one.
export function nextStartDate(plan: CalendarPlan, today: CalendarDay): CalendarDay {
  if (isStartDate(plan, today)) return today;
  if (isSixMonths(plan) && today.month <= 6) return { year: today.year, month: 7, day: 1 };
  return { year: today.year + 1, month: 1, day: 1 };
}

// Which day of the plan a calendar date is, for a journey that started on `startsOn`, whose year one is `yearOne` when it has one
// (a group journey's) and else its start's year.
export function dayOn(
  plan: CalendarPlan,
  startsOn: CalendarDay,
  date: CalendarDay,
  yearOne: number | null = null,
): PlanDayState {
  if (compareDays(date, startsOn) < 0) return { kind: "notYet", startsOn };
  const ordinal = dayOfYear(date);
  if (ordinal === null) return { kind: "rest" };
  if (isSixMonths(plan)) {
    const day = date.month <= 6 ? ordinal : ordinal - HALF_YEAR_DAYS;
    return day <= HALF_YEAR_DAYS ? { kind: "day", day } : { kind: "rest" };
  }
  const years = yearsOf(plan);
  const yearIndex = (((date.year - (yearOne ?? startsOn.year)) % years) + years) % years;
  return { kind: "day", day: yearIndex * YEAR_DAYS + ordinal };
}

// The days that have come round since the start, today excluded, the newest first, each with the latest date it came round
// on. The caller leaves out the ones that are fully read ("Earlier readings", Decision 3). A rest day never comes round.
export function cameRound(
  plan: CalendarPlan,
  startsOn: CalendarDay,
  today: CalendarDay,
  yearOne: number | null = null,
): CameRoundDay[] {
  const latest = new Map<number, CalendarDay>();
  for (let date = startsOn; compareDays(date, today) < 0; date = addDays(date, 1)) {
    const state = dayOn(plan, startsOn, date, yearOne);
    if (state.kind === "day") latest.set(state.day, date);
  }
  return [...latest].map(([day, date]) => ({ day, date })).sort((a, b) => compareDays(b.date, a.date));
}

// The calendar date a day of the plan falls on for this journey: the latest date it came round on (today included), or else the
// next date it will. A six-month plan's second run and a multi-year plan's later years are `dayOn`'s business, so this asks it
// day by day; a plan is at most 1460 days, so the look ahead stops there.
export function dateOfDay(
  plan: CalendarPlan,
  startsOn: CalendarDay,
  today: CalendarDay,
  day: number,
  yearOne: number | null = null,
): CalendarDay {
  let latest: CalendarDay | null = null;
  for (let date = startsOn; compareDays(date, today) <= 0; date = addDays(date, 1)) {
    const state = dayOn(plan, startsOn, date, yearOne);
    if (state.kind === "day" && state.day === day) latest = date;
  }
  if (latest !== null) return latest;
  let date = compareDays(today, startsOn) < 0 ? startsOn : addDays(today, 1);
  for (let ahead = 0; ahead <= 1460; ahead += 1, date = addDays(date, 1)) {
    const state = dayOn(plan, startsOn, date, yearOne);
    if (state.kind === "day" && state.day === day) return date;
  }
  return startsOn;
}

// The first day with a reading on or after a date: today's day, or on a rest day the next day that has one (the wizard's
// "Start today" names it). Null only when the plan never reaches one from there, which no plan does.
export function firstReadingDayFrom(
  plan: CalendarPlan,
  startsOn: CalendarDay,
  date: CalendarDay,
  yearOne: number | null = null,
): CameRoundDay | null {
  let candidate = compareDays(date, startsOn) < 0 ? startsOn : date;
  for (let ahead = 0; ahead <= 7; ahead += 1, candidate = addDays(candidate, 1)) {
    const state = dayOn(plan, startsOn, candidate, yearOne);
    if (state.kind === "day") return { day: state.day, date: candidate };
  }
  return null;
}

// A day's title: the file's summary ("Genesis 1–3"; a short plan's day has a title of ours), or a Balanced day's two titles
// joined with a middle dot.
export function dayTitle(day: Pick<PlanDay, "summary" | "oldTestament" | "second">): string {
  if (day.summary !== null) return day.summary;
  return [day.oldTestament, day.second].filter((part): part is string => part !== null).join(" · ");
}

// A day's passages by their places in the Bible ("1 Peter 5:6–7 · Psalm 62:5–8"): what a short plan's reminder says in place of
// the day's title, because the title can tell what the plan is about (prompt 54, Decision 4).
export function dayPassages(day: Pick<PlanDay, "readings">): string {
  return day.readings.map((reading) => reading.label).join(" · ");
}
