// The Bible reading plans: the lead's fifteen journeys through the whole Bible (prompt 45, release 1.3; three arrangements in
// five spans, fixed to the calendar) and the short plans (prompt 54, release 1.6; a few days on what a person carries, their
// life, faith, a single book or a season, which wait for the person). The same list is on the server
// (supabase/functions/_shared/plans/catalog.ts) and in the migrations' rows (reading_plans); the suites
// supabase/tests/reading-plans/run.cjs and short.cjs keep them equal. A plan's days (its readings) are never in the app:
// read-plan serves the plan's file to a signed-in account and the phone keeps it. Names and numbers only.

export type PlanArrangement = "traditional" | "chronological" | "balanced";
export type PlanSpan = "6_months" | "1_year" | "2_years" | "3_years" | "4_years";
// Where Find lists a short plan, and the season a seasonal one is offered in (utils/planShelf.ts).
export type PlanGroup = "feelings" | "life" | "faith" | "books" | "seasons";
export type PlanSeason = "advent" | "christmas" | "new_year" | "lent" | "holy_week" | "easter";

export type CalendarPlan = {
  kind: "calendar";
  id: string;
  arrangement: PlanArrangement;
  span: PlanSpan;
  totalDays: number;
};

export const PLAN_ARRANGEMENTS: readonly PlanArrangement[] = ["traditional", "chronological", "balanced"];
export const PLAN_SPANS: readonly PlanSpan[] = ["6_months", "1_year", "2_years", "3_years", "4_years"];
// The groups in the order Find lists them.
export const PLAN_GROUPS: readonly PlanGroup[] = ["feelings", "life", "faith", "books", "seasons"];

// Days in a span: the guide's calendar has no February 29, so a year is 365 days and six months are 181 (January 1 to June 30).
export const DAYS_BY_SPAN: Readonly<Record<PlanSpan, number>> = {
  "6_months": 181,
  "1_year": 365,
  "2_years": 730,
  "3_years": 1095,
  "4_years": 1460,
};

// The lead's fifteen.
export const READING_PLANS: readonly CalendarPlan[] = [
  { kind: "calendar", id: "traditional-order-6-month", arrangement: "traditional", span: "6_months", totalDays: 181 },
  { kind: "calendar", id: "traditional-order", arrangement: "traditional", span: "1_year", totalDays: 365 },
  { kind: "calendar", id: "traditional-order-2-year", arrangement: "traditional", span: "2_years", totalDays: 730 },
  { kind: "calendar", id: "traditional-order-3-year", arrangement: "traditional", span: "3_years", totalDays: 1095 },
  { kind: "calendar", id: "traditional-order-4-year", arrangement: "traditional", span: "4_years", totalDays: 1460 },
  { kind: "calendar", id: "chronological-6-month", arrangement: "chronological", span: "6_months", totalDays: 181 },
  { kind: "calendar", id: "chronological-1-year", arrangement: "chronological", span: "1_year", totalDays: 365 },
  { kind: "calendar", id: "chronological-2-year", arrangement: "chronological", span: "2_years", totalDays: 730 },
  { kind: "calendar", id: "chronological-3-year", arrangement: "chronological", span: "3_years", totalDays: 1095 },
  { kind: "calendar", id: "chronological-4-year", arrangement: "chronological", span: "4_years", totalDays: 1460 },
  { kind: "calendar", id: "balanced-6-month", arrangement: "balanced", span: "6_months", totalDays: 181 },
  { kind: "calendar", id: "balanced-1-year", arrangement: "balanced", span: "1_year", totalDays: 365 },
  { kind: "calendar", id: "balanced-2-year", arrangement: "balanced", span: "2_years", totalDays: 730 },
  { kind: "calendar", id: "balanced-3-year", arrangement: "balanced", span: "3_years", totalDays: 1095 },
  { kind: "calendar", id: "balanced-4-year", arrangement: "balanced", span: "4_years", totalDays: 1460 },
];

// The short plans, in the order Find lists them. An id says nothing (what a plan is about is private to the person who follows
// it: Decision 4) and is never used again for another plan. `minutes` is what an average day takes aloud, measured over the four
// translations. The titles and sentences are copy.reading.find.plans[id].
const SHORT = [
  { kind: "short", id: "short-01", group: "feelings", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-02", group: "feelings", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-03", group: "feelings", season: null, totalDays: 5, minutes: 2 },
  { kind: "short", id: "short-04", group: "feelings", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-05", group: "feelings", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-06", group: "feelings", season: null, totalDays: 5, minutes: 1 },
  { kind: "short", id: "short-07", group: "feelings", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-08", group: "feelings", season: null, totalDays: 7, minutes: 2 },
  { kind: "short", id: "short-09", group: "feelings", season: null, totalDays: 5, minutes: 2 },
  { kind: "short", id: "short-10", group: "feelings", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-11", group: "life", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-12", group: "life", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-13", group: "life", season: null, totalDays: 5, minutes: 1 },
  { kind: "short", id: "short-14", group: "life", season: null, totalDays: 5, minutes: 1 },
  { kind: "short", id: "short-15", group: "life", season: null, totalDays: 5, minutes: 1 },
  { kind: "short", id: "short-16", group: "life", season: null, totalDays: 5, minutes: 1 },
  { kind: "short", id: "short-17", group: "faith", season: null, totalDays: 10, minutes: 1 },
  { kind: "short", id: "short-18", group: "faith", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-19", group: "faith", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-20", group: "faith", season: null, totalDays: 5, minutes: 1 },
  { kind: "short", id: "short-21", group: "faith", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-22", group: "books", season: null, totalDays: 21, minutes: 5 },
  { kind: "short", id: "short-23", group: "books", season: null, totalDays: 4, minutes: 3 },
  { kind: "short", id: "short-24", group: "books", season: null, totalDays: 5, minutes: 3 },
  { kind: "short", id: "short-25", group: "books", season: null, totalDays: 4, minutes: 4 },
  { kind: "short", id: "short-26", group: "books", season: null, totalDays: 6, minutes: 3 },
  { kind: "short", id: "short-27", group: "books", season: null, totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-28", group: "books", season: null, totalDays: 14, minutes: 1 },
  { kind: "short", id: "short-29", group: "seasons", season: "advent", totalDays: 24, minutes: 1 },
  { kind: "short", id: "short-30", group: "seasons", season: "christmas", totalDays: 12, minutes: 1 },
  { kind: "short", id: "short-31", group: "seasons", season: "new_year", totalDays: 7, minutes: 1 },
  { kind: "short", id: "short-32", group: "seasons", season: "lent", totalDays: 40, minutes: 1 },
  { kind: "short", id: "short-33", group: "seasons", season: "holy_week", totalDays: 8, minutes: 2 },
  { kind: "short", id: "short-34", group: "seasons", season: "easter", totalDays: 7, minutes: 2 },
] as const satisfies readonly {
  kind: "short";
  id: string;
  group: PlanGroup;
  season: PlanSeason | null;
  totalDays: number;
  minutes: number;
}[];

// Every short plan's id, so the copy and the pictures of a plan that lacks them do not compile.
export type ShortPlanId = (typeof SHORT)[number]["id"];

export type ShortPlan = {
  kind: "short";
  id: ShortPlanId;
  group: PlanGroup;
  season: PlanSeason | null;
  totalDays: number;
  minutes: number;
};

export const SHORT_PLANS: readonly ShortPlan[] = SHORT;

// Told apart by `kind`: only a calendar plan has an arrangement, a span and a place in the year.
export type ReadingPlanInfo = CalendarPlan | ShortPlan;

// The plan of an arrangement and a span. Every pair exists.
export function planFor(arrangement: PlanArrangement, span: PlanSpan): CalendarPlan {
  const found = READING_PLANS.find((plan) => plan.arrangement === arrangement && plan.span === span);
  if (found === undefined) throw new Error("no such reading plan");
  return found;
}

// One of the fifteen: what a reading group reads, and what the calendar's sums take.
export function calendarPlanById(id: string): CalendarPlan | null {
  return READING_PLANS.find((plan) => plan.id === id) ?? null;
}

// Whether finishing it may be offered for friends to see (prompt 57, Decision 1): never a plan on what a person carries. Its finish is quiet
// on purpose, and one tap there could tell everyone about a grief. "Psalms for hard days" stands among the Bible's books and is one too.
export function mayShareFinish(plan: ReadingPlanInfo): boolean {
  return plan.kind === "calendar" || (plan.group !== "feelings" && plan.id !== "short-28");
}

// Any plan of the catalog.
export function planById(id: string): ReadingPlanInfo | null {
  return calendarPlanById(id) ?? SHORT_PLANS.find((plan) => plan.id === id) ?? null;
}
