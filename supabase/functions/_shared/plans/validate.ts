import { bookById } from "../bible/books.ts";
import type { PlanDay, PlanReading, PlanSlot } from "../../process-entry/contracts.ts";
import type { PlanInfo } from "./catalog.ts";

// A plan file (prompt 45) is checked before it is served, so a phone never receives a day it cannot show: the schema, the
// plan's id, the day count against the catalog, the guide's calendar (day 1 is January 1, there is no February 29, a year
// only in a multi-year plan), each reading's slot, label, book, chapter and verse range (within the chapter's last verse as
// the file's own books table gives it), and that table against the server's list of the Bible's books. A short plan (prompt 54) is
// read by its kind: its days in order, a title of our own words for each, one to three readings, and no date at all. A fault is one
// short reason word for the log, never a label, a book or the plan's id. What passes is returned in the shape the app reads.

export const PLAN_SCHEMA_VERSION = 1;
export const MAX_READINGS_A_DAY = 31;
export const MAX_LABEL_LENGTH = 80;
const MAX_TITLE_LENGTH = 120;
// A short plan's day.
export const MAX_SHORT_READINGS = 3;
export const MAX_DAY_TITLE = 40;
// What only a calendar plan's day has: a short plan's day that carries one is not what it says it is.
const CALENDAR_FIELDS = [
  "year",
  "month",
  "day_of_month",
  "date_label",
  "era",
  "second_slot",
  "old_testament",
  "second",
];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const SLOTS: readonly PlanSlot[] = ["old_testament", "new_testament", "psalms", "proverbs"];
const SECOND_SLOTS: readonly PlanDay["secondSlot"][] = ["new_testament", "psalms", "proverbs"];

export type PlanEra = { name: string; firstDay: number };
export type ParsedPlan = { totalDays: number; eras: PlanEra[] | null; days: PlanDay[] };
export type PlanFileCheck = { ok: true; plan: ParsedPlan } | { ok: false; reason: string };

class Fault extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1;

// The guide's calendar for a day number: the year of the plan (1 for the first 365 days), the month and the day of the month.
function calendarOf(dayNumber: number): { year: number; month: number; dayOfMonth: number } {
  const year = Math.floor((dayNumber - 1) / 365) + 1;
  let rest = (dayNumber - 1) % 365;
  let month = 0;
  while (rest >= MONTH_DAYS[month]) {
    rest -= MONTH_DAYS[month];
    month += 1;
  }
  return { year, month: month + 1, dayOfMonth: rest + 1 };
}

// The file's books table: each book's verse counts by chapter, for the ranges. A table may be absent (then no range can be
// checked, and a range is refused); one that is present must agree with the server's list where it names a book.
function readBooks(raw: unknown): Map<string, number[]> {
  const verses = new Map<string, number[]>();
  if (raw === undefined) return verses;
  if (!Array.isArray(raw)) throw new Fault("books");
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.code !== "string") throw new Fault("books");
    const book = bookById(entry.code);
    if (book === null || entry.chapters !== book.chapters) throw new Fault("books");
    if (!Array.isArray(entry.verses) || entry.verses.length !== book.chapters || !entry.verses.every(isCount)) {
      throw new Fault("books");
    }
    verses.set(book.id, entry.verses as number[]);
  }
  return verses;
}

function readText(value: unknown, reason: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.length === 0 || value.length > max) throw new Fault(reason);
  return value;
}

function readReading(raw: unknown, verses: Map<string, number[]>): PlanReading {
  if (!isRecord(raw)) throw new Fault("readings");
  const slot = SLOTS.find((item) => item === raw.slot);
  if (slot === undefined) throw new Fault("slot");
  const label = readText(raw.label, "label", MAX_LABEL_LENGTH);
  if (label === null) throw new Fault("label");
  const book = typeof raw.book === "string" ? bookById(raw.book) : null;
  if (book === null) throw new Fault("book");
  const chapter = raw.chapter;
  if (!isCount(chapter) || chapter > book.chapters) throw new Fault("chapter");
  let range: [number, number] | null = null;
  if (raw.verses !== undefined) {
    const counts = verses.get(book.id);
    if (counts === undefined) throw new Fault("books");
    const last = counts[chapter - 1];
    const pair = raw.verses;
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(isCount)) throw new Fault("range");
    const [first, end] = pair as [number, number];
    if (first > end || end > last) throw new Fault("range");
    range = [first, end];
  }
  return { slot, label, book: book.id, chapter, verses: range };
}

function readDay(raw: unknown, number: number, multiYear: boolean, verses: Map<string, number[]>): PlanDay {
  if (!isRecord(raw)) throw new Fault("days");
  if (raw.day !== number) throw new Fault("day_order");
  const calendar = calendarOf(number);
  if (raw.month !== calendar.month || raw.day_of_month !== calendar.dayOfMonth) throw new Fault("date");
  if (multiYear ? raw.year !== calendar.year : raw.year !== undefined) throw new Fault("year");
  const secondSlot = raw.second_slot === undefined ? null : SECOND_SLOTS.find((item) => item === raw.second_slot);
  if (secondSlot === undefined) throw new Fault("slot");
  if (!Array.isArray(raw.readings) || raw.readings.length === 0 || raw.readings.length > MAX_READINGS_A_DAY) {
    throw new Fault("readings");
  }
  return {
    day: number,
    year: multiYear ? calendar.year : null,
    month: calendar.month,
    dayOfMonth: calendar.dayOfMonth,
    summary: readText(raw.summary, "title", MAX_TITLE_LENGTH),
    era: readText(raw.era, "era", MAX_LABEL_LENGTH),
    secondSlot,
    oldTestament: readText(raw.old_testament, "title", MAX_TITLE_LENGTH),
    second: readText(raw.second, "title", MAX_TITLE_LENGTH),
    readings: raw.readings.map((reading) => readReading(reading, verses)),
  };
}

function readShortDay(raw: unknown, number: number, verses: Map<string, number[]>): PlanDay {
  if (!isRecord(raw)) throw new Fault("days");
  if (raw.day !== number) throw new Fault("day_order");
  if (CALENDAR_FIELDS.some((field) => raw[field] !== undefined)) throw new Fault("date");
  const summary = readText(raw.summary, "title", MAX_DAY_TITLE);
  if (summary === null) throw new Fault("title");
  if (!Array.isArray(raw.readings) || raw.readings.length === 0 || raw.readings.length > MAX_SHORT_READINGS) {
    throw new Fault("readings");
  }
  return {
    day: number,
    year: null,
    month: null,
    dayOfMonth: null,
    summary,
    era: null,
    secondSlot: null,
    oldTestament: null,
    second: null,
    readings: raw.readings.map((reading) => readReading(reading, verses)),
  };
}

// The eras of a chronological plan: names in the order they begin, each on a day of the plan, the first on day 1.
function readEras(raw: unknown, totalDays: number): PlanEra[] | null {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw) || raw.length === 0) throw new Fault("eras");
  let previous = 0;
  const eras: PlanEra[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) throw new Fault("eras");
    const name = readText(entry.name, "eras", MAX_LABEL_LENGTH);
    const firstDay = entry.first_day;
    if (name === null || !isCount(firstDay) || firstDay > totalDays || firstDay <= previous) throw new Fault("eras");
    if (eras.length === 0 && firstDay !== 1) throw new Fault("eras");
    previous = firstDay;
    eras.push({ name, firstDay });
  }
  return eras;
}

export function parsePlanFile(raw: unknown, expected: PlanInfo): PlanFileCheck {
  try {
    if (!isRecord(raw)) throw new Fault("shape");
    if (raw.schema_version !== PLAN_SCHEMA_VERSION) throw new Fault("schema_version");
    if (raw.plan_id !== expected.id) throw new Fault("plan_id");
    if (!Array.isArray(raw.days)) throw new Fault("days");
    if (raw.days.length !== expected.totalDays) throw new Fault("day_count");
    const verses = readBooks(raw.books);
    if (expected.kind === "short") {
      if (raw.eras !== undefined) throw new Fault("eras");
      const days = raw.days.map((day, index) => readShortDay(day, index + 1, verses));
      return { ok: true, plan: { totalDays: expected.totalDays, eras: null, days } };
    }
    const multiYear = expected.totalDays > 365;
    const days = raw.days.map((day, index) => readDay(day, index + 1, multiYear, verses));
    const eras = readEras(raw.eras, expected.totalDays);
    return { ok: true, plan: { totalDays: expected.totalDays, eras, days } };
  } catch (error) {
    if (error instanceof Fault) return { ok: false, reason: error.reason };
    throw error;
  }
}
