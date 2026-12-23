// The reading plans' calendar and passages (prompt 45): the pure modules src/utils/planCalendar.ts (which day of a plan a
// date is, what came round, when a plan begins) and src/utils/planPassage.ts (the blocks of a chapter that a reading shows).
// No network, no database: a second.
//
//   node supabase/tests/reading-plans/calendar.cjs
const assert = require("node:assert/strict");

const { makeEnv } = require("../profile-sync/loader.cjs");

const env = makeEnv();
const { READING_PLANS, planFor } = env.use("@/constants/readingPlans");
const { dayOn, cameRound, dateOfDay, firstReadingDayFrom, nextStartDate, isStartDate, dayTitle, parseIsoDate, isoDate } =
  env.use("@/utils/planCalendar");
const { passageBlocks } = env.use("@/utils/planPassage");

const d = (iso) => parseIsoDate(iso);
const oneYear = planFor("traditional", "1_year");
const twoYears = planFor("traditional", "2_years");
const threeYears = planFor("chronological", "3_years");
const sixMonths = planFor("balanced", "6_months");

let passed = 0;
const failures = [];
function test(name, work) {
  try {
    work();
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n      ${String(error.message).split("\n").slice(0, 12).join("\n      ")}`);
  }
}

test("the catalog: fifteen plans, one for each arrangement and span, found by planFor", () => {
  assert.equal(READING_PLANS.length, 15);
  assert.deepEqual(oneYear, { kind: "calendar", id: "traditional-order", arrangement: "traditional", span: "1_year", totalDays: 365 });
  assert.deepEqual(sixMonths, { kind: "calendar", id: "balanced-6-month", arrangement: "balanced", span: "6_months", totalDays: 181 });
  assert.equal(planFor("chronological", "4_years").totalDays, 1460);
  assert.equal(new Set(READING_PLANS.map((plan) => plan.id)).size, 15, "every id once");
});

test("ISO dates read and written: 2026-03-04 is March 4, written back with its zeros", () => {
  assert.deepEqual(d("2026-03-04"), { year: 2026, month: 3, day: 4 });
  assert.equal(isoDate({ year: 2026, month: 3, day: 4 }), "2026-03-04");
});

test("day 1 is January 1 and day 365 is December 31, from a start on January 1", () => {
  const start = d("2026-01-01");
  assert.deepEqual(dayOn(oneYear, start, d("2026-01-01")), { kind: "day", day: 1 });
  assert.deepEqual(dayOn(oneYear, start, d("2026-12-31")), { kind: "day", day: 365 });
  assert.deepEqual(dayOn(oneYear, start, d("2026-02-28")), { kind: "day", day: 59 });
  assert.deepEqual(dayOn(oneYear, start, d("2026-03-01")), { kind: "day", day: 60 });
});

test("in a leap year March 1 is the day after February 28, and February 29 rests", () => {
  const start = d("2028-01-01");
  assert.deepEqual(dayOn(oneYear, start, d("2028-02-28")), { kind: "day", day: 59 });
  assert.deepEqual(dayOn(oneYear, start, d("2028-02-29")), { kind: "rest" });
  assert.deepEqual(dayOn(oneYear, start, d("2028-03-01")), { kind: "day", day: 60 });
  assert.deepEqual(dayOn(oneYear, start, d("2028-12-31")), { kind: "day", day: 365 });
  assert.deepEqual(dayOn(twoYears, d("2027-01-01"), d("2028-02-29")), { kind: "rest" }, "year two of a two-year plan");
});

test("a multi-year plan: year one is the calendar year of the start, and after the last year, year one comes round again", () => {
  const start = d("2026-03-14"); // started today, mid-way
  assert.deepEqual(dayOn(twoYears, start, d("2026-03-14")), { kind: "day", day: 73 });
  assert.deepEqual(dayOn(twoYears, start, d("2026-12-31")), { kind: "day", day: 365 });
  assert.deepEqual(dayOn(twoYears, start, d("2027-01-01")), { kind: "day", day: 366 });
  assert.deepEqual(dayOn(twoYears, start, d("2027-12-31")), { kind: "day", day: 730 });
  assert.deepEqual(dayOn(twoYears, start, d("2028-01-01")), { kind: "day", day: 1 }, "year one again");
  assert.deepEqual(dayOn(twoYears, start, d("2028-03-13")), { kind: "day", day: 72 }, "the last day still unread comes round");
  assert.deepEqual(dayOn(threeYears, d("2027-01-01"), d("2029-12-31")), { kind: "day", day: 1095 });
  assert.deepEqual(dayOn(threeYears, d("2027-01-01"), d("2030-01-01")), { kind: "day", day: 1 });
  assert.deepEqual(dayOn(threeYears, d("2027-01-01"), d("2028-06-01")), { kind: "day", day: 365 + 152 });
});

test("a group journey (prompt 47): year one is the group's, so a member who joins a two-year group in its second calendar year is on the group's day", () => {
  // The group began on 2026-01-01; the member joins on 2027-03-14, which is their own start, and keeps the group's year one.
  const joined = d("2027-03-14");
  assert.deepEqual(dayOn(twoYears, joined, d("2027-03-14"), 2026), { kind: "day", day: 365 + 73 }, "the group's day");
  assert.deepEqual(dayOn(twoYears, joined, d("2027-12-31"), 2026), { kind: "day", day: 730 });
  assert.deepEqual(dayOn(twoYears, joined, d("2028-01-01"), 2026), { kind: "day", day: 1 }, "the group's year one comes round again");
  assert.deepEqual(dayOn(twoYears, joined, d("2027-03-13"), 2026).kind, "notYet", "nothing before the member's own start");
  // What has come round for the member begins at their own start, on the group's days, the newest first.
  assert.deepEqual(cameRound(twoYears, joined, d("2027-03-16"), 2026).map((item) => item.day), [365 + 74, 365 + 73]);
  assert.deepEqual(dateOfDay(twoYears, joined, d("2027-03-16"), 365 + 74, 2026), d("2027-03-15"));
  assert.deepEqual(firstReadingDayFrom(twoYears, joined, d("2027-03-14"), 2026), { day: 365 + 73, date: d("2027-03-14") });
  // A three-year group begun in 2026, joined in its third calendar year (2028, a leap year: February 29 rests).
  assert.deepEqual(dayOn(threeYears, d("2028-06-01"), d("2028-06-01"), 2026), { kind: "day", day: 730 + 152 });
  // A one-year group: any year agrees, so a member joining a year later is on the same day.
  assert.deepEqual(dayOn(oneYear, d("2027-03-14"), d("2027-03-14"), 2026), { kind: "day", day: 73 });
});

test("a journey read alone keeps its own start's year: no year one, or year one null, is the start's year", () => {
  const start = d("2027-03-14");
  assert.deepEqual(dayOn(twoYears, start, d("2027-03-14")), { kind: "day", day: 73 });
  assert.deepEqual(dayOn(twoYears, start, d("2027-03-14"), null), { kind: "day", day: 73 });
  assert.deepEqual(dayOn(twoYears, start, d("2028-03-13"), null), { kind: "day", day: 365 + 72 });
  assert.deepEqual(
    cameRound(twoYears, start, d("2027-03-16"), null).map((item) => item.day),
    cameRound(twoYears, start, d("2027-03-16")).map((item) => item.day),
  );
  // A journey that left its group keeps its year one, so its day never jumps (Decision 3): it reads as the group's.
  assert.deepEqual(dayOn(twoYears, start, d("2027-03-14"), 2027), { kind: "day", day: 73 });
});

test("a six-month plan runs twice a year: the second run begins July 1, day 181 is December 28 and December 29 to 31 rest", () => {
  const start = d("2026-07-01");
  assert.deepEqual(dayOn(sixMonths, start, d("2026-07-01")), { kind: "day", day: 1 });
  assert.deepEqual(dayOn(sixMonths, start, d("2026-12-28")), { kind: "day", day: 181 });
  assert.deepEqual(dayOn(sixMonths, start, d("2026-12-29")), { kind: "rest" });
  assert.deepEqual(dayOn(sixMonths, start, d("2026-12-31")), { kind: "rest" });
  assert.deepEqual(dayOn(sixMonths, start, d("2027-01-01")), { kind: "day", day: 1 }, "the first run again");
  assert.deepEqual(dayOn(sixMonths, start, d("2027-06-30")), { kind: "day", day: 181 });
  assert.deepEqual(dayOn(sixMonths, d("2026-01-01"), d("2026-06-30")), { kind: "day", day: 181 }, "the first run ends June 30");
  assert.deepEqual(dayOn(sixMonths, d("2028-01-01"), d("2028-02-29")), { kind: "rest" });
  assert.deepEqual(dayOn(sixMonths, d("2028-01-01"), d("2028-06-30")), { kind: "day", day: 181 }, "a leap year changes nothing");
});

test("a start today in March: the days before it have not come round, and come round next year", () => {
  const start = d("2026-03-14");
  let earlier = cameRound(oneYear, start, d("2026-03-20"));
  assert.deepEqual(earlier.map((item) => item.day), [78, 77, 76, 75, 74, 73], "newest first, today excluded");
  assert.deepEqual(earlier[0].date, d("2026-03-19"));
  assert.deepEqual(cameRound(oneYear, start, d("2026-03-14")), [], "nothing on the first day");
  earlier = cameRound(oneYear, start, d("2027-01-02"));
  assert.equal(earlier[0].day, 1, "January 1 came round");
  assert.deepEqual(earlier[0].date, d("2027-01-01"));
  assert.equal(earlier[1].day, 365);
  assert.ok(!earlier.some((item) => item.day === 72), "March 13 has not come round until next year");
  assert.equal(earlier.length, 365 - 72 + 1, "days 73 to 365, and day 1");
  // A day that came round twice keeps its latest date (a one-year plan into its second year).
  earlier = cameRound(oneYear, start, d("2027-03-20"));
  const day73 = earlier.find((item) => item.day === 73);
  assert.deepEqual(day73.date, d("2027-03-14"));
  assert.equal(earlier.length, 365, "every day has come round once the plan has run a year");
  // Rest days never come round.
  earlier = cameRound(sixMonths, d("2026-07-01"), d("2027-01-01"));
  assert.deepEqual(earlier.slice(0, 2).map((item) => [item.day, isoDate(item.date)]), [[181, "2026-12-28"], [180, "2026-12-27"]]);
});

test("start at the beginning: the next January 1, or July 1 for a six-month plan in its first half; today when today is one", () => {
  assert.deepEqual(nextStartDate(oneYear, d("2026-03-14")), d("2027-01-01"));
  assert.deepEqual(nextStartDate(twoYears, d("2026-12-31")), d("2027-01-01"));
  assert.deepEqual(nextStartDate(oneYear, d("2026-01-01")), d("2026-01-01"), "today");
  assert.deepEqual(nextStartDate(sixMonths, d("2026-03-14")), d("2026-07-01"));
  assert.deepEqual(nextStartDate(sixMonths, d("2026-07-01")), d("2026-07-01"), "today");
  assert.deepEqual(nextStartDate(sixMonths, d("2026-08-01")), d("2027-01-01"));
  assert.equal(isStartDate(oneYear, d("2026-07-01")), false);
  assert.equal(isStartDate(sixMonths, d("2026-07-01")), true);
  assert.equal(isStartDate(sixMonths, d("2026-01-01")), true);
});

test("before the start the plan has not begun: not yet, with the date it begins", () => {
  const begins = d("2027-01-01");
  assert.deepEqual(dayOn(oneYear, begins, d("2026-12-31")), { kind: "notYet", startsOn: begins });
  assert.deepEqual(dayOn(oneYear, begins, d("2026-03-14")), { kind: "notYet", startsOn: begins });
  assert.deepEqual(dayOn(oneYear, begins, d("2027-01-01")), { kind: "day", day: 1 });
  assert.deepEqual(dayOn(sixMonths, d("2026-07-01"), d("2026-06-30")), { kind: "notYet", startsOn: d("2026-07-01") });
  assert.deepEqual(cameRound(oneYear, begins, d("2026-12-31")), [], "nothing has come round before the start");
});

test("a day's title: the summary, or the two Balanced titles joined with a middle dot", () => {
  assert.equal(dayTitle({ summary: "Genesis 1–3", oldTestament: null, second: null }), "Genesis 1–3");
  assert.equal(dayTitle({ summary: null, oldTestament: "Genesis 1–2", second: "Matthew 1" }), "Genesis 1–2 · Matthew 1");
  assert.equal(dayTitle({ summary: null, oldTestament: "Genesis 1–2", second: null }), "Genesis 1–2");
});

// A chapter as read-bible gives it: headings, paragraph breaks and verses. Matthew 17 here has no verse 21 (a footnoted
// verse the Berean Standard Bible leaves out of the text), as the Bible API gives the chapter.
const verse = (number) => ({ type: "verse", number, text: `Verse ${number}.`, poetic: false });
const heading = (text) => ({ type: "heading", text });
const paragraph = { type: "paragraph" };
const chapter = [
  heading("The Transfiguration"),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(verse),
  paragraph,
  ...[9, 10, 11, 12, 13].map(verse),
  heading("The Boy with a Demon"),
  ...[14, 15, 16, 17, 18, 19, 20].map(verse),
  heading("The Second Prediction of the Passion"),
  ...[22, 23].map(verse),
  heading("The Temple Tax"),
  ...[24, 25, 26, 27].map(verse),
];

const passage = (verses) => passageBlocks(chapter, { book: "MAT", chapter: 17, verses });

test("a range shows only its verses: Matthew 17:14–21 gives verses 14 to 20 and no error, a verse the chapter lacks is simply absent", () => {
  const blocks = passage([14, 21]);
  assert.deepEqual(blocks.filter((block) => block.type === "verse").map((block) => block.number), [14, 15, 16, 17, 18, 19, 20]);
  assert.ok(!blocks.some((block) => block.type === "verse" && block.number === 21));
});

test("a heading before the range is dropped and one inside it is kept; paragraph breaks only between its verses", () => {
  let blocks = passage([14, 21]);
  assert.deepEqual(blocks[0], heading("The Boy with a Demon"), "the heading that opens the range is kept");
  assert.ok(!blocks.some((block) => block.type === "heading" && block.text !== "The Boy with a Demon"), "the headings after it are dropped");
  blocks = passage([10, 13]);
  assert.deepEqual(blocks.map((block) => block.type), ["verse", "verse", "verse", "verse"], "no heading before the range, no leading paragraph");
  blocks = passage([1, 13]);
  assert.deepEqual(blocks[0], heading("The Transfiguration"));
  assert.equal(blocks.filter((block) => block.type === "paragraph").length, 1, "the break between verses 8 and 9 stays");
  blocks = passage([5, 8]);
  assert.deepEqual(blocks.map((block) => block.type), ["verse", "verse", "verse", "verse"], "a break after the range's last verse goes");
  blocks = passage([13, 14]);
  assert.deepEqual(blocks.map((block) => (block.type === "verse" ? block.number : block.type)), [13, "heading", 14], "a heading between two verses of the range stays");
});

test("a whole chapter (no range) is given as it is", () => {
  assert.deepEqual(passage(null), chapter);
  assert.deepEqual(passage([1, 27]).length, chapter.length);
});

for (const failure of failures) console.log(`  FAIL ${failure}`);
console.log(`reading plans calendar: ${passed} of ${passed + failures.length} checks passed`);
if (failures.length > 0) process.exit(1);
