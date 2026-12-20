import { copy } from "@/constants/copy";
import type { ReadingPlanInfo } from "@/constants/readingPlans";
import { formatCalendarDate } from "@/utils/format";
import { isoDate } from "@/utils/planCalendar";
import type { CalendarDay } from "@/utils/zonedTime";

// A plan's name as the screens, the export and the stop sheet say it (prompt 45): "Traditional order · 1 year".
export function planName(plan: Pick<ReadingPlanInfo, "arrangement" | "span">): string {
  const names = copy.reading.names;
  return names.plan(names.arrangement[plan.arrangement], names.span[plan.span]);
}

// What a plan has read, in words (2026-12-18): "2 of 3 days read" once a day of those that have come round is read, and
// "Complete" when the whole plan is. Before the first day is read it says nothing: a count of what is not done is never shown
// (Decision 3). The plan's rows, its screen, the Bible home's hero, Today's card and a day's bar all say it this way.
export function planReadLine(progress: { finished: boolean; daysRead: number; daysDue: number }): string | null {
  if (progress.finished) return copy.reading.numbers.complete;
  return progress.daysRead > 0 ? copy.reading.numbers.daysRead(progress.daysRead, progress.daysDue) : null;
}

// What "About this plan" says: the order's line, then the pace's.
export function planAbout(plan: Pick<ReadingPlanInfo, "arrangement" | "span">): string {
  return `${copy.reading.wizard.order[plan.arrangement]} ${copy.reading.wizard.pace[plan.span].body}`;
}

// When a finished journey ran (prompt 49): "From January 1, 2026 to June 30, 2026." Its first day, and the day it was finished
// on the phone's calendar. The finish card and Earlier journeys say it; a journey not finished has no dates.
export function journeyDates(view: { journey: { startsOn: string }; finishedOn: CalendarDay | null }): string | null {
  if (view.finishedOn === null) return null;
  return copy.reading.finish.dates(formatCalendarDate(view.journey.startsOn), formatCalendarDate(isoDate(view.finishedOn)));
}
