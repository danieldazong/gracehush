import { type Feast, MOVABLE, VERSE_OF_DAY, type VersePlace } from "@/constants/verseOfDay";

// Which passage a calendar date has (prompt 51), by the server's own rules (_shared/bible/verseOfDay.ts): the four days that move
// with Easter take the fixed day's place in their year. Pure: the caller gives the date ("2027-03-28", the phone's own), so
// nothing here reads a clock.

// How many days after Easter Sunday each movable day falls.
const DAYS_FROM_EASTER: Readonly<Record<Feast, number>> = { palmSunday: -7, goodFriday: -2, easter: 0, pentecost: 49 };
const DAY_MS = 86_400_000;

// Easter Sunday's date, "2027-03-28": the Gregorian computus (Meeus, Jones and Butcher).
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1)).toISOString().slice(0, 10);
}

// The passage of a calendar date: the movable day's in its year, else the fixed day's. The place alone, as read-bible-audio
// takes it.
export function verseOfDayFor(isoDate: string): VersePlace {
  const fromEaster = (Date.parse(isoDate) - Date.parse(easterSunday(Number(isoDate.slice(0, 4))))) / DAY_MS;
  const month = Number(isoDate.slice(5, 7));
  const day = Number(isoDate.slice(8, 10));
  const { book, chapter, first, last } =
    MOVABLE.find((row) => DAYS_FROM_EASTER[row.feast] === fromEaster) ??
    VERSE_OF_DAY.find((row) => row.month === month && row.day === day) ??
    VERSE_OF_DAY[0];
  return { book, chapter, first, last };
}

// 1 on January 1, 365 or 366 on December 31: the shared picture's scene follows it.
export function dayOfYear(isoDate: string): number {
  return (Date.parse(isoDate) - Date.parse(`${isoDate.slice(0, 4)}-01-01`)) / DAY_MS + 1;
}
