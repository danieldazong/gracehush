import type { PlanDay, PlanReading, PlanSlot, ReadPlanResponse } from "@/types";
import { bibleBook } from "@/utils/bible";
import { plainRange } from "@/utils/plainWords";

// A reading plan's file as the server sends it (prompt 45), checked field by field: the Edge Function gateway accepts an
// answer only when it has this shape, and the phone's kept copy (db/readingDb.ts) is read through the same check, so a
// damaged row is "not kept" rather than a crash. A day has its calendar date, or (a short plan's, prompt 54) none at all.
// Nothing here reads a word of scripture: a reading is a book, a chapter and, for part of a chapter, the first and last verse.
// The file's ranges ("Genesis 1–3") are read with a short hyphen (utils/plainWords.ts).

const SLOTS: readonly PlanSlot[] = ["old_testament", "new_testament", "psalms", "proverbs"];
const SECOND_SLOTS: readonly string[] = ["new_testament", "psalms", "proverbs"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isInt = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;
const isTextOrNull = (value: unknown, max: number): value is string | null => value === null || isText(value, max);
const rangeOrNull = (text: string | null): string | null => (text === null ? null : plainRange(text));

function readReading(value: unknown): PlanReading | null {
  if (!isRecord(value)) return null;
  const { slot, label, book, chapter, verses } = value;
  if (!SLOTS.includes(slot as PlanSlot) || !isText(label, 80) || !isText(book, 3)) return null;
  const known = bibleBook(book);
  if (known === null || !isInt(chapter, 1, known.chapters)) return null;
  if (verses !== null) {
    if (!Array.isArray(verses) || verses.length !== 2) return null;
    const [start, end] = verses;
    if (!isInt(start, 1, 200) || !isInt(end, start, 200)) return null;
  }
  return { slot: slot as PlanSlot, label: plainRange(label), book, chapter, verses: verses === null ? null : [verses[0], verses[1]] };
}

// A day's month and day of the month: both, or neither.
function readDate(month: unknown, dayOfMonth: unknown): Pick<PlanDay, "month" | "dayOfMonth"> | null {
  if (month === null && dayOfMonth === null) return { month: null, dayOfMonth: null };
  return isInt(month, 1, 12) && isInt(dayOfMonth, 1, 31) ? { month, dayOfMonth } : null;
}

function readDay(value: unknown, index: number, totalDays: number): PlanDay | null {
  if (!isRecord(value)) return null;
  const { day, year, month, dayOfMonth, summary, era, secondSlot, oldTestament, second, readings } = value;
  if (day !== index + 1) return null;
  const date = readDate(month, dayOfMonth);
  if (date === null) return null;
  if (year !== null && !isInt(year, 1, 4)) return null;
  // A year only in a plan of more than one (and always there in one).
  if ((year === null) !== (totalDays <= 365)) return null;
  if (secondSlot !== null && !SECOND_SLOTS.includes(String(secondSlot))) return null;
  if (!isTextOrNull(summary, 120) || !isTextOrNull(era, 80)) return null;
  if (!isTextOrNull(oldTestament, 120) || !isTextOrNull(second, 120)) return null;
  if (!Array.isArray(readings) || readings.length < 1 || readings.length > 31) return null;
  const list: PlanReading[] = [];
  for (const item of readings) {
    const reading = readReading(item);
    if (reading === null) return null;
    list.push(reading);
  }
  return {
    day,
    year,
    ...date,
    summary: rangeOrNull(summary),
    era,
    secondSlot: secondSlot as PlanDay["secondSlot"],
    oldTestament: rangeOrNull(oldTestament),
    second: rangeOrNull(second),
    readings: list,
  };
}

// The response when it has the contract's shape, else null. The days are checked in order (day n at index n - 1), the eras,
// when there are any, name a first day in the plan, ascending from day 1.
export function readPlanResponse(value: unknown): ReadPlanResponse | null {
  if (!isRecord(value)) return null;
  const { planId, version, totalDays, eras, days } = value;
  if (!isText(planId, 64) || !isText(version, 64) || !isInt(totalDays, 1, 1460)) return null;
  if (!Array.isArray(days) || days.length !== totalDays) return null;
  const list: PlanDay[] = [];
  for (let index = 0; index < days.length; index += 1) {
    const day = readDay(days[index], index, totalDays);
    if (day === null) return null;
    list.push(day);
  }
  let eraList: ReadPlanResponse["eras"] = null;
  if (eras !== null) {
    if (!Array.isArray(eras) || eras.length === 0) return null;
    eraList = [];
    let last = 0;
    for (const item of eras) {
      if (!isRecord(item) || !isText(item.name, 80) || !isInt(item.firstDay, 1, totalDays)) return null;
      if (item.firstDay <= last && eraList.length > 0) return null;
      if (eraList.length === 0 && item.firstDay !== 1) return null;
      last = item.firstDay;
      eraList.push({ name: item.name, firstDay: item.firstDay });
    }
  }
  return { planId, version, totalDays, eras: eraList, days: list };
}
