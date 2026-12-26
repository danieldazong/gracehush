import { BIBLE_MILESTONE_DAYS, BIBLE_MILESTONE_SHOWN_DAYS } from "@/constants/app";
import { BIBLE_BOOKS, type BibleTestament } from "@/constants/bibleBooks";
import type { ReadingPlanInfo } from "@/constants/readingPlans";
import type { ReadingTick, ReadPlanResponse } from "@/types";
import { isoDate } from "@/utils/planCalendar";
import { addDays, calendarDayIn, type CalendarDay } from "@/utils/zonedTime";

// The count of the year (prompt 59): how many days of this year a person spent with the Bible, and its milestones, worked out from the
// dates each time. Nothing is remembered as seen, so it is the same on every phone. Pure: the caller gives the days, the plans and
// today. Never a count in a row, and never a word of what was missed.

// What is needed of a plan: a JourneyView (hooks/useReadingPlans.ts) has it.
export type PlanRead = {
  plan: ReadingPlanInfo;
  file: ReadPlanResponse | null;
  ticks: readonly ReadingTick[];
  finishedOn: CalendarDay | null;
};

export type BibleMilestone = { kind: "days"; days: number; on: string } | { kind: BibleTestament; on: string };

export type BibleYear = {
  // This year's days, or null before the seventh: a small number is no gift.
  count: number | null;
  // The milestone reached this week, which the row says for BIBLE_MILESTONE_SHOWN_DAYS days, or null.
  fresh: BibleMilestone | null;
  // Every milestone reached, the newest first: this year's days, and the testaments whenever they were read.
  milestones: BibleMilestone[];
};

// The chapters read in one plan ("ROM 8"), each with the time of the tick that completed it. In one of the fifteen a chapter is read when
// every reading of it is ticked: seven of them read some chapters in parts, and together the parts are the whole chapter. A short
// plan reads passages, so there only a reading of the whole chapter counts.
function chaptersRead({ plan, file, ticks }: PlanRead): Map<string, string> {
  const times = new Map(ticks.map((tick) => [`${tick.day}:${tick.position}`, tick.readAt]));
  const read = new Map<string, string>();
  const unread = new Set<string>();
  for (const { day, readings } of file?.days ?? []) {
    readings.forEach(({ book, chapter, verses }, position) => {
      const key = `${book} ${chapter}`;
      const time = times.get(`${day}:${position}`);
      const known = read.get(key);
      if (plan.kind === "short") {
        if (verses === null && time !== undefined && (known === undefined || time < known)) read.set(key, time);
      } else if (time === undefined) unread.add(key);
      else if (known === undefined || time > known) read.set(key, time);
    });
  }
  for (const key of unread) read.delete(key);
  return read;
}

// The testaments read through plans, each with the date of the last tick it needed. The plans add up. A chapter opened in the Bible does
// not count: nothing records which one it was.
export function testamentsRead(plans: readonly PlanRead[], zone: string): BibleMilestone[] {
  const read = new Map<string, string>();
  for (const plan of plans) {
    for (const [key, time] of chaptersRead(plan)) {
      const known = read.get(key);
      if (known === undefined || time < known) read.set(key, time);
    }
  }
  return (["old", "new"] as const).flatMap((kind) => {
    const last = lastRead(read, kind);
    return last === null ? [] : [{ kind, on: isoDate(calendarDayIn(new Date(last), zone)) }];
  });
}

// When the last chapter of a testament was read, or null while one of them is not.
function lastRead(read: ReadonlyMap<string, string>, kind: BibleTestament): string | null {
  let last = "";
  for (const book of BIBLE_BOOKS) {
    if (book.testament !== kind) continue;
    for (let chapter = 1; chapter <= book.chapters; chapter += 1) {
      const time = read.get(`${book.id} ${chapter}`);
      if (time === undefined) return null;
      if (time > last) last = time;
    }
  }
  return last;
}

// `quiet`: there was a heavy moment in the last days, so the row says the number alone.
export function bibleYear(
  days: readonly string[],
  plans: readonly PlanRead[],
  today: CalendarDay,
  zone: string,
  quiet: boolean,
): BibleYear {
  // A date still to come is from a clock once set wrong, and waits. Tomorrow's day is not: whoever read after midnight and then flew west
  // has it already, and the number never goes down.
  const now = isoDate(today);
  const tomorrow = isoDate(addDays(today, 1));
  const year = days.filter((day) => day.slice(0, 4) === String(today.year) && day <= tomorrow).sort();
  const reached = BIBLE_MILESTONE_DAYS.filter((n) => year.length >= n).map((n): BibleMilestone => ({ kind: "days", days: n, on: year[n - 1] }));
  const testaments = testamentsRead(plans, zone).filter((item) => item.on <= now);
  const milestones = [...testaments, ...reached].sort((a, b) => b.on.localeCompare(a.on));

  // Of two milestones in one week the testament is said, unless one of the fifteen was finished that day: the finish card, on the same
  // screen, says the whole Bible.
  const from = isoDate(addDays(today, 1 - BIBLE_MILESTONE_SHOWN_DAYS));
  const week = milestones.filter((item) => item.on >= from);
  const finishes = new Set(
    plans.map(({ plan, finishedOn }) => (plan.kind === "calendar" && finishedOn !== null ? isoDate(finishedOn) : null)),
  );
  const said = week.find((item) => item.kind !== "days" && !finishes.has(item.on)) ?? week.find((item) => item.kind === "days");
  return {
    count: year.length >= BIBLE_MILESTONE_DAYS[0] ? year.length : null,
    fresh: quiet ? null : (said ?? null),
    milestones,
  };
}
