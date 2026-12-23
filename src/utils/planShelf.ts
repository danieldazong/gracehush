import { PLAN_SHELF_MAX, PLAN_SHELF_SAVED_MAX } from "@/constants/app";
import { calendarPlanById, type PlanSeason, SHORT_PLANS, type ShortPlan } from "@/constants/readingPlans";
import { compareDays, parseIsoDate } from "@/utils/planCalendar";
import { easterSunday } from "@/utils/verseOfDay";
import { addDays, type CalendarDay } from "@/utils/zonedTime";

// "Find a plan" on the Bible home (prompt 54, Decisions 6 and 7): which cards the one shelf holds today. Pure: the caller gives
// the date, the saved plans and the plans that run.

type Window = { season: PlanSeason; from: CalendarDay; to: CalendarDay };

// The seasons' windows in a year: the days on which starting still makes sense, not the whole season, both ends included. Two of
// them meet around the turn of the year, so a date is looked for in its own year's windows and the year before's.
function windowsOf(year: number): Window[] {
  const easter = parseIsoDate(easterSunday(year));
  return [
    // From a week before Ash Wednesday (46 days before Easter) to 13 days after it.
    { season: "lent", from: addDays(easter, -53), to: addDays(easter, -33) },
    // From Palm Sunday to the day before Easter.
    { season: "holy_week", from: addDays(easter, -7), to: addDays(easter, -1) },
    { season: "easter", from: easter, to: addDays(easter, 7) },
    { season: "advent", from: { year, month: 11, day: 24 }, to: { year, month: 12, day: 10 } },
    { season: "christmas", from: { year, month: 12, day: 11 }, to: { year, month: 12, day: 30 } },
    { season: "new_year", from: { year, month: 12, day: 26 }, to: { year: year + 1, month: 1, day: 15 } },
  ];
}

// The seasons whose window holds this date, at most two at once (Christmas and New year, December 26 to 30).
export function seasonsOn(date: CalendarDay): PlanSeason[] {
  return [...windowsOf(date.year - 1), ...windowsOf(date.year)]
    .filter((window) => compareDays(date, window.from) >= 0 && compareDays(date, window.to) <= 0)
    .map((window) => window.season);
}

export type ShelfCard = { kind: "plan"; plan: ShortPlan; saved: boolean } | { kind: "whole" };

type ShelfInput = {
  // The plans saved for later, the newest first, by id.
  saved: readonly string[];
  // The plans that run, by id.
  running: ReadonlySet<string>;
  today: CalendarDay;
};

// The shelf's cards, at most PLAN_SHELF_MAX, each plan once and never a running one: the newest saved for later, the season's, what
// people carry, and last the whole Bible, which is gone while one of the fifteen runs.
export function planShelf({ saved, running, today }: ShelfInput): ShelfCard[] {
  const free = SHORT_PLANS.filter((plan) => !running.has(plan.id));
  const savedPlans = saved
    .map((id) => free.find((plan) => plan.id === id))
    .filter((plan): plan is ShortPlan => plan !== undefined)
    .slice(0, PLAN_SHELF_SAVED_MAX);
  const seasons = seasonsOn(today);
  const seasonPlans = seasons.flatMap((season) => free.filter((plan) => plan.season === season));
  const carried = free.filter((plan) => plan.group === "feelings");
  const isSaved = new Set(saved);
  const whole = ![...running].some((id) => calendarPlanById(id) !== null);
  const plans = [...new Set([...savedPlans, ...seasonPlans, ...carried])].slice(0, PLAN_SHELF_MAX - (whole ? 1 : 0));
  const cards: ShelfCard[] = plans.map((plan) => ({ kind: "plan", plan, saved: isSaved.has(plan.id) }));
  return whole ? [...cards, { kind: "whole" }] : cards;
}
