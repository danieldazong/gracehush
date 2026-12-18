import { copy } from "@/constants/copy";
import type { ReadingPlanInfo } from "@/constants/readingPlans";

// A plan's name as the screens, the export and the stop sheet say it (prompt 45): "Traditional order · 1 year".
export function planName(plan: Pick<ReadingPlanInfo, "arrangement" | "span">): string {
  const names = copy.reading.names;
  return names.plan(names.arrangement[plan.arrangement], names.span[plan.span]);
}

// What "About this plan" says: the order's line, then the pace's.
export function planAbout(plan: Pick<ReadingPlanInfo, "arrangement" | "span">): string {
  return `${copy.reading.wizard.order[plan.arrangement]} ${copy.reading.wizard.pace[plan.span].body}`;
}
