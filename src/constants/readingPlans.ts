// The fifteen Bible reading plans (prompt 45, release 1.3): the lead's three arrangements in five spans. The same list is on
// the server (supabase/functions/_shared/plans/catalog.ts) and in the migration's rows (reading_plans); the suite
// supabase/tests/reading-plans/run.cjs keeps the three equal. A plan's days (its readings) are never in the app: read-plan
// serves the plan's file to a signed-in account and the phone keeps it. Names and numbers only.

export type PlanArrangement = "traditional" | "chronological" | "balanced";
export type PlanSpan = "6_months" | "1_year" | "2_years" | "3_years" | "4_years";

export type ReadingPlanInfo = { id: string; arrangement: PlanArrangement; span: PlanSpan; totalDays: number };

export const PLAN_ARRANGEMENTS: readonly PlanArrangement[] = ["traditional", "chronological", "balanced"];
export const PLAN_SPANS: readonly PlanSpan[] = ["6_months", "1_year", "2_years", "3_years", "4_years"];

// Days in a span: the guide's calendar has no February 29, so a year is 365 days and six months are 181 (January 1 to June 30).
export const DAYS_BY_SPAN: Readonly<Record<PlanSpan, number>> = {
  "6_months": 181,
  "1_year": 365,
  "2_years": 730,
  "3_years": 1095,
  "4_years": 1460,
};

export const READING_PLANS: readonly ReadingPlanInfo[] = [
  { id: "traditional-order-6-month", arrangement: "traditional", span: "6_months", totalDays: 181 },
  { id: "traditional-order", arrangement: "traditional", span: "1_year", totalDays: 365 },
  { id: "traditional-order-2-year", arrangement: "traditional", span: "2_years", totalDays: 730 },
  { id: "traditional-order-3-year", arrangement: "traditional", span: "3_years", totalDays: 1095 },
  { id: "traditional-order-4-year", arrangement: "traditional", span: "4_years", totalDays: 1460 },
  { id: "chronological-6-month", arrangement: "chronological", span: "6_months", totalDays: 181 },
  { id: "chronological-1-year", arrangement: "chronological", span: "1_year", totalDays: 365 },
  { id: "chronological-2-year", arrangement: "chronological", span: "2_years", totalDays: 730 },
  { id: "chronological-3-year", arrangement: "chronological", span: "3_years", totalDays: 1095 },
  { id: "chronological-4-year", arrangement: "chronological", span: "4_years", totalDays: 1460 },
  { id: "balanced-6-month", arrangement: "balanced", span: "6_months", totalDays: 181 },
  { id: "balanced-1-year", arrangement: "balanced", span: "1_year", totalDays: 365 },
  { id: "balanced-2-year", arrangement: "balanced", span: "2_years", totalDays: 730 },
  { id: "balanced-3-year", arrangement: "balanced", span: "3_years", totalDays: 1095 },
  { id: "balanced-4-year", arrangement: "balanced", span: "4_years", totalDays: 1460 },
];

// The plan of an arrangement and a span. Every pair exists.
export function planFor(arrangement: PlanArrangement, span: PlanSpan): ReadingPlanInfo {
  const found = READING_PLANS.find((plan) => plan.arrangement === arrangement && plan.span === span);
  if (found === undefined) throw new Error("no such reading plan");
  return found;
}

export function planById(id: string): ReadingPlanInfo | null {
  return READING_PLANS.find((plan) => plan.id === id) ?? null;
}
