import { copy } from "@/constants/copy";
import type { ReadingPlanInfo, ShortPlan } from "@/constants/readingPlans";
import { formatCalendarDate } from "@/utils/format";
import { isoDate } from "@/utils/planCalendar";
import type { CalendarDay } from "@/utils/zonedTime";

// A plan's name as the screens and the stop sheet say it (prompt 45): "Traditional order · 1 year", or a short plan's title
// (prompt 54). Inside the app alone: a short plan's title says what a person carries.
export function planName(plan: ReadingPlanInfo): string {
  if (plan.kind === "short") return copy.reading.find.plans[plan.id].title;
  const names = copy.reading.names;
  return names.plan(names.arrangement[plan.arrangement], names.span[plan.span]);
}

// The same name in two parts, for a card with a title and a line under it (2026-12-28): "Traditional order" and "1 year". A short
// plan has its title alone.
export function planNameParts(plan: ReadingPlanInfo): { title: string; pace: string | null } {
  if (plan.kind === "short") return { title: planName(plan), pace: null };
  const names = copy.reading.names;
  return { title: names.arrangement[plan.arrangement], pace: names.span[plan.span] };
}

// How long a short plan is, before it starts: "7 days · about a minute a day". The minutes are measured, plan by plan.
export function planLength(plan: ShortPlan): string {
  return `${copy.reading.find.days(plan.totalDays)} · ${copy.reading.find.minutes(plan.minutes)}`;
}

// What a plan has read, in words (2026-12-18): "2 of 3 days read" once a day of those that have come round is read, and
// "Complete" when the whole plan is. Before the first day is read it says nothing: a count of what is not done is never shown
// (Decision 3). The plan's rows, its screen, the hero of My plans, Today's card and a day's bar all say it this way.
export function planReadLine(progress: { finished: boolean; daysRead: number; daysDue: number }): string | null {
  if (progress.finished) return copy.reading.numbers.complete;
  return progress.daysRead > 0 ? copy.reading.numbers.daysRead(progress.daysRead, progress.daysDue) : null;
}

// What a listen says of its plan on the lock screen, which anyone can see: a calendar plan's name, and for a short plan the day
// alone ("Day 3 of 7"), never its title (prompt 54, Decision 4).
export function planOnLockScreen(plan: ReadingPlanInfo, day: number): string {
  return plan.kind === "short" ? copy.reading.numbers.dayOf(day, plan.totalDays) : planName(plan);
}

// What "About this plan" says: the order's line, then the pace's; a short plan's sentence.
export function planAbout(plan: ReadingPlanInfo): string {
  if (plan.kind === "short") return copy.reading.find.plans[plan.id].body;
  return `${copy.reading.wizard.order[plan.arrangement]} ${copy.reading.wizard.pace[plan.span].body}`;
}

// When a finished journey ran (prompt 49): "From January 1, 2026 to June 30, 2026." Its first day, and the day it was finished
// on the phone's calendar. The finish card and Earlier journeys say it; a journey not finished has no dates.
export function journeyDates(view: { journey: { startsOn: string }; finishedOn: CalendarDay | null }): string | null {
  if (view.finishedOn === null) return null;
  return copy.reading.finish.dates(formatCalendarDate(view.journey.startsOn), formatCalendarDate(isoDate(view.finishedOn)));
}
