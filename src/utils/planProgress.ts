import type { ReadingTick, ReadPlanResponse } from "@/types";

// How far a journey has come (prompt 45, Decision 7). A day is complete when every reading of it is marked as read, the plan when
// every day is, and the bar shows the complete days over the plan's days, rounded down. Pure: ticks in, numbers out.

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

// Whole percent, rounded down: 364 days of 365 is 99, never 100 before the plan is complete.
export function percentRead(daysComplete: number, totalDays: number): number {
  if (totalDays <= 0) return 0;
  return Math.min(100, Math.max(0, Math.floor((daysComplete / totalDays) * 100)));
}
