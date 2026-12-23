import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import { FIXTURE_CATALOG, fixtureJson } from "./fixtures/catalog.ts";
import { MAX_DAY_TITLE, MAX_LABEL_LENGTH, MAX_READINGS_A_DAY, MAX_SHORT_READINGS, parsePlanFile } from "./validate.ts";

// A plan file (prompt 45) is checked before it is served: the schema, the plan id, the day count against the catalog, the
// calendar (days in order, real dates, no February 29, a year only in a multi-year plan), each reading's slot, label, book,
// chapter and verse range (within the chapter's last verse from the file's own books table), and the books table against
// the server's list. A short plan (prompt 54) is read by its kind: days in order, a title of its own for each, one to three
// readings, and no date anywhere. A fault is a short reason word, never a label, a book or the plan's id.

const info = (id: string) => FIXTURE_CATALOG.find((plan) => plan.id === id)!;
type Day = Record<string, unknown> & { readings: Record<string, unknown>[] };
const daysOf = (plan: Record<string, unknown>) => plan.days as Day[];
const clone = (name: string) => structuredClone(fixtureJson(name));

Deno.test("the whole-chapter fixture parses: three days, their readings in order, no eras, the day's titles carried as the app needs them", () => {
  const result = parsePlanFile(fixtureJson("three-day-whole"), info("fixture-whole"));
  assert(result.ok, "ok");
  assertEquals(result.plan.totalDays, 3);
  assertEquals(result.plan.eras, null);
  assertEquals(result.plan.days.length, 3);
  assertEquals(result.plan.days[0], {
    day: 1,
    year: null,
    month: 1,
    dayOfMonth: 1,
    summary: "Genesis 1–2",
    era: null,
    secondSlot: null,
    oldTestament: null,
    second: null,
    readings: [
      { slot: "old_testament", label: "Genesis 1", book: "GEN", chapter: 1, verses: null },
      { slot: "old_testament", label: "Genesis 2", book: "GEN", chapter: 2, verses: null },
    ],
  });
  assertEquals(result.plan.days[2].readings.map((reading) => reading.slot), ["old_testament", "psalms"]);
});

Deno.test("the range fixture parses: a verse range is carried as a pair, a whole chapter as null", () => {
  const result = parsePlanFile(fixtureJson("three-day-range"), info("fixture-range"));
  assert(result.ok, "ok");
  assertEquals(result.plan.days.map((day) => day.readings[0].verses), [[1, 13], [14, 27], null]);
  assertEquals(result.plan.days[1].readings[0].label, "Matthew 17:14–27");
});

Deno.test("the chronological fixture parses: the eras with their first days, and each day's era", () => {
  const result = parsePlanFile(fixtureJson("three-day-chronological"), info("fixture-chronological"));
  assert(result.ok, "ok");
  assertEquals(result.plan.eras, [{ name: "Beginnings", firstDay: 1 }, { name: "The patriarchs", firstDay: 3 }]);
  assertEquals(result.plan.days.map((day) => day.era), ["Beginnings", "Beginnings", "The patriarchs"]);
});

Deno.test("every fault is refused with its reason, and the reason names no plan, book or label", () => {
  const faults: [string, string, (plan: Record<string, unknown>) => void][] = [
    ["schema version 2", "schema_version", (plan) => void (plan.schema_version = 2)],
    ["another plan's id", "plan_id", (plan) => void (plan.plan_id = "traditional-order")],
    ["a missing day", "day_count", (plan) => void daysOf(plan).pop()],
    ["a day numbered twice", "day_order", (plan) => void (daysOf(plan)[2].day = 2)],
    ["a day dated February 29", "date", (plan) => Object.assign(daysOf(plan)[2], { month: 2, day_of_month: 29 })],
    ["a day on the wrong date", "date", (plan) => void (daysOf(plan)[1].day_of_month = 3)],
    ["a year in a plan of one year", "year", (plan) => void (daysOf(plan)[0].year = 1)],
    ["a day with no readings", "readings", (plan) => void (daysOf(plan)[1].readings = [])],
    [
      `a day with ${MAX_READINGS_A_DAY + 1} readings`,
      "readings",
      (plan) => {
        const day = daysOf(plan)[1];
        day.readings = Array.from({ length: MAX_READINGS_A_DAY + 1 }, (_, index) => ({
          slot: "old_testament",
          label: `Genesis ${index + 1}`,
          book: "GEN",
          chapter: index + 1,
        }));
      },
    ],
    ["an unknown slot", "slot", (plan) => void (daysOf(plan)[0].readings[0].slot = "gospels")],
    ["an empty label", "label", (plan) => void (daysOf(plan)[0].readings[0].label = "")],
    [
      "a label too long",
      "label",
      (plan) => void (daysOf(plan)[0].readings[0].label = "G".repeat(MAX_LABEL_LENGTH + 1)),
    ],
    ["an unknown book", "book", (plan) => void (daysOf(plan)[0].readings[0].book = "XYZ")],
    ["a chapter past the book", "chapter", (plan) => void (daysOf(plan)[0].readings[0].chapter = 51)],
    ["a chapter of zero", "chapter", (plan) => void (daysOf(plan)[0].readings[0].chapter = 0)],
    [
      "a book table with the wrong chapter count",
      "books",
      (plan) => void ((plan.books as Record<string, unknown>[])[0].chapters = 49),
    ],
    ["a book table that is not a list", "books", (plan) => void (plan.books = "none")],
    [
      "an eras list whose first day is not in the plan",
      "eras",
      (plan) => void (plan.eras = [{ name: "Beginnings", first_day: 4 }]),
    ],
    ["a day whose era is not a string", "era", (plan) => void (daysOf(plan)[0].era = 7)],
    ["a summary that is not a string", "title", (plan) => void (daysOf(plan)[0].summary = ["Genesis 1"])],
  ];
  for (const [what, reason, fault] of faults) {
    const plan = clone("three-day-whole");
    fault(plan);
    const result = parsePlanFile(plan, info("fixture-whole"));
    assert(!result.ok, `${what} is refused`);
    assertEquals(result.reason, reason, what);
    assert(!/fixture|GEN|Genesis|XYZ|gospels/.test(result.reason), `the reason for ${what} names nothing of the file`);
  }
});

Deno.test("a verse range is checked against the file's own verse counts: past the chapter's last verse, backwards, or in a book the table lacks", () => {
  for (
    const [what, reason, fault] of [
      [
        "past the last verse",
        "range",
        (plan: Record<string, unknown>) => void (daysOf(plan)[1].readings[0].verses = [14, 28]),
      ],
      ["backwards", "range", (plan: Record<string, unknown>) => void (daysOf(plan)[1].readings[0].verses = [27, 14])],
      [
        "from verse zero",
        "range",
        (plan: Record<string, unknown>) => void (daysOf(plan)[0].readings[0].verses = [0, 13]),
      ],
      ["one number", "range", (plan: Record<string, unknown>) => void (daysOf(plan)[0].readings[0].verses = [13])],
      ["a book the table lacks", "books", (plan: Record<string, unknown>) => void (plan.books = [])],
    ] as const
  ) {
    const plan = clone("three-day-range");
    fault(plan);
    const result = parsePlanFile(plan, info("fixture-range"));
    assert(!result.ok, `${what} is refused`);
    assertEquals(result.reason, reason, what);
  }
});

Deno.test("short: the fixture parses: its days in order, each with its own title, no date, no era, and its readings checked as any", () => {
  const result = parsePlanFile(fixtureJson("three-day-short"), info("fixture-short"));
  assert(result.ok, "ok");
  assertEquals([result.plan.totalDays, result.plan.eras], [3, null]);
  assertEquals(result.plan.days.map((day) => [day.day, day.summary]), [
    [1, "A made-up first day"],
    [2, "Two readings"],
    [3, "The last one"],
  ]);
  assertEquals(result.plan.days[1], {
    day: 2,
    year: null,
    month: null,
    dayOfMonth: null,
    summary: "Two readings",
    era: null,
    secondSlot: null,
    oldTestament: null,
    second: null,
    readings: [
      { slot: "new_testament", label: "Matthew 17:22–27", book: "MAT", chapter: 17, verses: [22, 27] },
      { slot: "old_testament", label: "Psalm 46", book: "PSA", chapter: 46, verses: null },
    ],
  });
});

Deno.test("short: every rule of a short plan refuses what breaks it, by a reason that names nothing", () => {
  assertEquals([MAX_DAY_TITLE, MAX_SHORT_READINGS], [40, 3], "the prompt's two numbers");
  const reading = { slot: "old_testament", label: "Psalm 1", book: "PSA", chapter: 1 };
  const faults: [string, string, (plan: Record<string, unknown>) => void][] = [
    ["a missing day", "day_count", (plan) => void daysOf(plan).pop()],
    ["a day numbered twice", "day_order", (plan) => void (daysOf(plan)[2].day = 2)],
    ["a day with no title", "title", (plan) => void delete daysOf(plan)[0].summary],
    ["a day with an empty title", "title", (plan) => void (daysOf(plan)[0].summary = "")],
    ["a title too long", "title", (plan) => void (daysOf(plan)[0].summary = "a".repeat(MAX_DAY_TITLE + 1))],
    ["a day with no readings", "readings", (plan) => void (daysOf(plan)[1].readings = [])],
    [
      `a day with ${MAX_SHORT_READINGS + 1} readings`,
      "readings",
      (plan) => void (daysOf(plan)[1].readings = Array.from({ length: MAX_SHORT_READINGS + 1 }, () => reading)),
    ],
    ["a month", "date", (plan) => void (daysOf(plan)[1].month = 1)],
    ["a day of the month", "date", (plan) => void (daysOf(plan)[1].day_of_month = 2)],
    ["a year", "date", (plan) => void (daysOf(plan)[1].year = 1)],
    ["a date's label", "date", (plan) => void (daysOf(plan)[1].date_label = "Jan 2")],
    ["an era on a day", "date", (plan) => void (daysOf(plan)[1].era = "Beginnings")],
    ["a second slot", "date", (plan) => void (daysOf(plan)[1].second_slot = "psalms")],
    ["the list of eras", "eras", (plan) => void (plan.eras = [{ name: "Beginnings", first_day: 1 }])],
    ["a range past the chapter", "range", (plan) => void (daysOf(plan)[1].readings[0].verses = [22, 28])],
    ["a book the table lacks", "books", (plan) => void (plan.books = [])],
    ["an unknown book", "book", (plan) => void (daysOf(plan)[0].readings[0].book = "XYZ")],
    ["another plan's id", "plan_id", (plan) => void (plan.plan_id = "short-01")],
  ];
  for (const [what, reason, fault] of faults) {
    const plan = clone("three-day-short");
    fault(plan);
    const result = parsePlanFile(plan, info("fixture-short"));
    assert(!result.ok, `${what} is refused`);
    assertEquals(result.reason, reason, what);
    assert(!/fixture|short|PSA|Psalm|XYZ|Two/.test(result.reason), `the reason for ${what} names nothing of the file`);
  }
  // The longest title and three readings are allowed.
  const plan = clone("three-day-short");
  daysOf(plan)[0].summary = "a".repeat(MAX_DAY_TITLE);
  daysOf(plan)[0].readings = Array.from({ length: MAX_SHORT_READINGS }, () => reading);
  assert(parsePlanFile(plan, info("fixture-short")).ok);
});

Deno.test("short: a file is read by the kind the catalog gives its plan, never by what it looks like", () => {
  const dated = parsePlanFile(fixtureJson("three-day-whole"), {
    kind: "short",
    id: "fixture-whole",
    title: "A dated file",
    totalDays: 3,
  });
  assert(!dated.ok);
  assertEquals(dated.reason, "date");
  const undated = parsePlanFile(fixtureJson("three-day-short"), {
    kind: "calendar",
    id: "fixture-short",
    arrangement: "balanced",
    span: "1_year",
    totalDays: 3,
  });
  assert(!undated.ok);
  assertEquals(undated.reason, "date");
});

Deno.test("what is not a plan at all is refused as a shape", () => {
  for (const raw of [null, 7, "plan", [], { schema_version: 1 }]) {
    const result = parsePlanFile(raw, info("fixture-whole"));
    assert(!result.ok);
    assert(["shape", "schema_version", "plan_id", "days"].includes(result.reason), result.reason);
  }
});
