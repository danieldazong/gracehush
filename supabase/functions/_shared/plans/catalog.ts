// The Bible reading plans: the lead's fifteen (prompt 45; three arrangements in five spans, fixed to the calendar) and the short
// plans (prompt 54; 4 to 40 days, which wait for the person). The app holds the same list (src/constants/readingPlans.ts), and so
// do the migrations' rows (reading_plans); supabase/tests/reading-plans/run.cjs and short.cjs keep the three equal. read-plan
// serves a plan the catalog names and nothing else; the plan files live in the private reading-plans bucket, one {id}.json each,
// never in the repository. A short plan's id says nothing, because what it is about is private: its title is here for the export
// alone, and never in a log.

export type PlanArrangement = "traditional" | "chronological" | "balanced";
export type PlanSpan = "6_months" | "1_year" | "2_years" | "3_years" | "4_years";

export type CalendarPlanInfo = {
  kind: "calendar";
  id: string;
  arrangement: PlanArrangement;
  span: PlanSpan;
  totalDays: number;
};
export type ShortPlanInfo = { kind: "short"; id: string; title: string; totalDays: number };
export type PlanInfo = CalendarPlanInfo | ShortPlanInfo;

export const PLAN_CATALOG: readonly PlanInfo[] = [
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
  { kind: "short", id: "short-01", title: "Worry and peace", totalDays: 7 },
  { kind: "short", id: "short-02", title: "Grief and comfort", totalDays: 7 },
  { kind: "short", id: "short-03", title: "Lonely and loved", totalDays: 5 },
  { kind: "short", id: "short-04", title: "Fear and courage", totalDays: 7 },
  { kind: "short", id: "short-05", title: "Anger and forgiveness", totalDays: 7 },
  { kind: "short", id: "short-06", title: "Tired and rest", totalDays: 5 },
  { kind: "short", id: "short-07", title: "Waiting on God", totalDays: 7 },
  { kind: "short", id: "short-08", title: "Doubt and faith", totalDays: 7 },
  { kind: "short", id: "short-09", title: "Shame and grace", totalDays: 5 },
  { kind: "short", id: "short-10", title: "Thankful", totalDays: 7 },
  { kind: "short", id: "short-11", title: "Marriage", totalDays: 7 },
  { kind: "short", id: "short-12", title: "Raising children", totalDays: 7 },
  { kind: "short", id: "short-13", title: "Work and calling", totalDays: 5 },
  { kind: "short", id: "short-14", title: "Friendship", totalDays: 5 },
  { kind: "short", id: "short-15", title: "Money and enough", totalDays: 5 },
  { kind: "short", id: "short-16", title: "Making a decision", totalDays: 5 },
  { kind: "short", id: "short-17", title: "New to faith", totalDays: 10 },
  { kind: "short", id: "short-18", title: "Who Jesus is", totalDays: 7 },
  { kind: "short", id: "short-19", title: "Learning to pray", totalDays: 7 },
  { kind: "short", id: "short-20", title: "Listening to God", totalDays: 5 },
  { kind: "short", id: "short-21", title: "The Holy Spirit", totalDays: 7 },
  { kind: "short", id: "short-22", title: "John", totalDays: 21 },
  { kind: "short", id: "short-23", title: "Philippians", totalDays: 4 },
  { kind: "short", id: "short-24", title: "James", totalDays: 5 },
  { kind: "short", id: "short-25", title: "Ruth", totalDays: 4 },
  { kind: "short", id: "short-26", title: "Ephesians", totalDays: 6 },
  { kind: "short", id: "short-27", title: "The Sermon on the Mount", totalDays: 7 },
  { kind: "short", id: "short-28", title: "Psalms for hard days", totalDays: 14 },
  { kind: "short", id: "short-29", title: "Advent", totalDays: 24 },
  { kind: "short", id: "short-30", title: "Christmas", totalDays: 12 },
  { kind: "short", id: "short-31", title: "New year", totalDays: 7 },
  { kind: "short", id: "short-32", title: "Lent", totalDays: 40 },
  { kind: "short", id: "short-33", title: "Holy Week", totalDays: 8 },
  { kind: "short", id: "short-34", title: "Easter", totalDays: 7 },
];

export function planInfo(id: string, catalog: readonly PlanInfo[] = PLAN_CATALOG): PlanInfo | null {
  return catalog.find((plan) => plan.id === id) ?? null;
}
