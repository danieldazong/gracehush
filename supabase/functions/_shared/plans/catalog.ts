// The fifteen Bible reading plans (prompt 45): the lead's three arrangements in five spans. The app holds the same list
// (src/constants/readingPlans.ts), and so do the migration's rows (reading_plans); supabase/tests/reading-plans/run.cjs
// keeps the three equal. read-plan serves a plan the catalog names and nothing else; the plan files live in the private
// reading-plans bucket, one {id}.json each, never in the repository.

export type PlanArrangement = "traditional" | "chronological" | "balanced";
export type PlanSpan = "6_months" | "1_year" | "2_years" | "3_years" | "4_years";

export type PlanInfo = { id: string; arrangement: PlanArrangement; span: PlanSpan; totalDays: number };

export const PLAN_CATALOG: readonly PlanInfo[] = [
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

export function planInfo(id: string, catalog: readonly PlanInfo[] = PLAN_CATALOG): PlanInfo | null {
  return catalog.find((plan) => plan.id === id) ?? null;
}
