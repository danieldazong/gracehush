// The reading plans' calendar and passages (prompt 45): the pure modules src/utils/planCalendar.ts (which day of a plan a
// date is, what came round, when a plan begins) and src/utils/planPassage.ts (the blocks of a chapter that a reading shows).
// No network, no database: a second.
//
//   node supabase/tests/reading-plans/calendar.cjs
const assert = require("node:assert/strict");

const { makeEnv } = require("../profile-sync/loader.cjs");

const env = makeEnv();
const { READING_PLANS, planFor } = env.use("@/constants/readingPlans");
const calendar = env.use("@/utils/planCalendar");
const { dayOn, cameRound, dateOfDay, dayOneOf, dayTitle, parseIsoDate, isoDate } = calendar;
const { passageBlocks } = env.use("@/utils/planPassage");
const { addDays } = env.use("@/utils/zonedTime");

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

// ------------------------------------------------------------------ read alone (2026-12-28): the days count from the start
test("read alone, day 1 is the day a plan begins, whatever the date, and every date after it is the next day, February 29 too", () => {
  const start = d("2026-12-28");
  for (const plan of READING_PLANS) assert.deepEqual(dayOn(plan, start, start), { kind: "day", day: 1 }, plan.id);
  assert.deepEqual(dayOn(oneYear, start, d("2026-12-29")), { kind: "day", day: 2 });
  assert.deepEqual(dayOn(oneYear, start, d("2027-01-01")), { kind: "day", day: 5 }, "the new year changes nothing");
  assert.deepEqual(dayOn(oneYear, start, d("2027-12-27")), { kind: "day", day: 365 });
  assert.deepEqual(dayOn(twoYears, start, d("2027-12-28")), { kind: "day", day: 366 });
  assert.deepEqual(dayOn(twoYears, start, d("2028-12-26")), { kind: "day", day: 730 }, "over a leap year");
  assert.deepEqual(dayOn(sixMonths, start, d("2027-06-26")), { kind: "day", day: 181 });
  assert.deepEqual(dayOn(oneYear, d("2028-02-28"), d("2028-02-29")), { kind: "day", day: 2 });
  assert.deepEqual(dayOn(oneYear, d("2028-02-28"), d("2028-03-01")), { kind: "day", day: 3 });
  assert.deepEqual(dayOn(oneYear, start, start, null), { kind: "day", day: 1 }, "no day one, or null: read alone");
});

test("read alone, a plan has no rest, and after its last day it goes round again", () => {
  const start = d("2026-07-01");
  for (let date = start, day = 1; day <= 181; date = addDays(date, 1), day += 1) assert.deepEqual(dayOn(sixMonths, start, date), { kind: "day", day });
  assert.deepEqual(dayOn(sixMonths, start, d("2026-12-29")), { kind: "day", day: 1 }, "the day after day 181");
  assert.deepEqual(dayOn(oneYear, start, d("2027-07-01")), { kind: "day", day: 1 });
  assert.deepEqual(dayOn(threeYears, start, d("2029-06-29")), { kind: "day", day: 1095 });
  assert.deepEqual(dayOn(threeYears, start, d("2029-06-30")), { kind: "day", day: 1 });
});

test("read alone, the earlier days are the ones since the start, the newest first, each on the latest date it came round", () => {
  const start = d("2026-03-14");
  let earlier = cameRound(oneYear, start, d("2026-03-20"));
  assert.deepEqual(earlier.map((item) => [item.day, isoDate(item.date)]), [[6, "2026-03-19"], [5, "2026-03-18"], [4, "2026-03-17"], [3, "2026-03-16"], [2, "2026-03-15"], [1, "2026-03-14"]]);
  assert.deepEqual(cameRound(oneYear, start, start), [], "nothing on the first day");
  earlier = cameRound(oneYear, start, d("2027-03-20"));
  assert.equal(earlier.length, 365, "every day has come round once the plan has run a year");
  assert.deepEqual(earlier.find((item) => item.day === 1).date, d("2027-03-14"), "the second time round");
  assert.deepEqual(earlier.find((item) => item.day === 100).date, d("2026-06-21"));
  // The date of a day: the latest it came round on, today's own included, or the next it will.
  assert.deepEqual(dateOfDay(oneYear, start, d("2026-03-20"), 7), d("2026-03-20"));
  assert.deepEqual(dateOfDay(oneYear, start, d("2026-03-20"), 1), start);
  assert.deepEqual(dateOfDay(oneYear, start, d("2026-03-20"), 365), d("2027-03-13"));
  assert.deepEqual(dateOfDay(oneYear, d("2027-01-01"), d("2026-12-28"), 3), d("2027-01-03"), "a plan that has not begun");
});

test("before the start the plan has not begun: not yet, with the date it begins", () => {
  const begins = d("2027-01-01");
  assert.deepEqual(dayOn(oneYear, begins, d("2026-12-31")), { kind: "notYet", startsOn: begins });
  assert.deepEqual(dayOn(oneYear, begins, d("2026-03-14")), { kind: "notYet", startsOn: begins });
  assert.deepEqual(dayOn(oneYear, begins, d("2027-01-01")), { kind: "day", day: 1 });
  assert.deepEqual(cameRound(oneYear, begins, d("2026-12-31")), [], "nothing has come round before the start");
});

// ------------------------------------------------------------------ read with a group (2026-12-30): the days count from the group's start
// A member's journey: its own start (the day they joined, or the group's start when they were there from the first day), and the
// group's start as its day one.
const grouped = (plan, groupStart, date, joined = groupStart) => dayOn(plan, joined, date, groupStart);

test("with a group, day 1 is the day the group begins, whatever the date, for every member; there is no rest, and the year changes nothing", () => {
  const start = d("2026-12-19");
  for (const plan of READING_PLANS) assert.deepEqual(grouped(plan, start, start), { kind: "day", day: 1 }, plan.id);
  assert.deepEqual(grouped(oneYear, start, d("2026-12-30")), { kind: "day", day: 12 }, "never day 364");
  assert.deepEqual(grouped(oneYear, start, d("2027-01-01")), { kind: "day", day: 14 });
  assert.deepEqual(grouped(oneYear, start, d("2027-12-18")), { kind: "day", day: 365 });
  assert.deepEqual(grouped(oneYear, start, d("2027-12-19")), { kind: "day", day: 1 }, "after the last day it goes round again");
  assert.deepEqual(grouped(oneYear, d("2028-02-28"), d("2028-02-29")), { kind: "day", day: 2 }, "February 29 is a day like any other");
  assert.deepEqual(grouped(sixMonths, d("2026-07-01"), d("2026-12-28")), { kind: "day", day: 181 });
  assert.deepEqual(grouped(sixMonths, d("2026-07-01"), d("2026-12-29")), { kind: "day", day: 1 }, "no rest at the year's end");
  assert.deepEqual(grouped(twoYears, start, d("2027-12-19")), { kind: "day", day: 366 });
  assert.deepEqual(grouped(threeYears, d("2026-01-01"), d("2028-12-30")), { kind: "day", day: 1095 }, "over a leap year");
  // Nothing rests any more, in a group or out of one.
  for (let date = d("2028-01-01"), n = 0; n < 800; date = addDays(date, 1), n += 1) assert.equal(grouped(sixMonths, d("2028-01-01"), date).kind, "day");
});

test("with a group, a member who joins later is on the group's day, and nothing before their own start has come round for them", () => {
  const start = d("2026-12-19"); // the group's
  const joined = d("2026-12-28"); // the member's own start
  assert.deepEqual(grouped(oneYear, start, joined, joined), { kind: "day", day: 10 }, "the group's day, not day 1");
  assert.deepEqual(grouped(oneYear, start, d("2026-12-30"), joined), grouped(oneYear, start, d("2026-12-30")), "the same day as someone there from the start");
  assert.equal(grouped(oneYear, start, d("2026-12-27"), joined).kind, "notYet", "nothing before the member's own start");
  // What has come round for the member begins at their own start, on the group's days, the newest first.
  assert.deepEqual(cameRound(oneYear, joined, d("2026-12-31"), start).map((item) => [item.day, isoDate(item.date)]), [[12, "2026-12-30"], [11, "2026-12-29"], [10, "2026-12-28"]]);
  assert.deepEqual(cameRound(oneYear, joined, joined, start), [], "nothing on the day of joining");
  // The date of a day, for them: the latest it came round on, or the next it will (a day from before they joined comes next year).
  assert.deepEqual(dateOfDay(oneYear, joined, d("2026-12-31"), 11, start), d("2026-12-29"));
  assert.deepEqual(dateOfDay(oneYear, joined, d("2026-12-31"), 13, start), d("2026-12-31"));
  assert.deepEqual(dateOfDay(oneYear, joined, d("2026-12-31"), 20, start), d("2027-01-07"));
  assert.deepEqual(dateOfDay(oneYear, joined, d("2026-12-31"), 3, start), d("2027-12-21"), "day 3 was before they joined");
});

test("with a group that has not begun, the plan waits for the group's start; a journey that left its group keeps its day one, and so its day", () => {
  const begins = d("2027-01-10");
  assert.deepEqual(grouped(oneYear, begins, d("2026-12-30")), { kind: "notYet", startsOn: begins });
  assert.deepEqual(grouped(oneYear, begins, begins), { kind: "day", day: 1 });
  // What a journey carries: its day one as a date, or none.
  assert.deepEqual(dayOneOf({ dayOne: "2026-12-19" }), d("2026-12-19"));
  assert.equal(dayOneOf({ dayOne: null }), null);
  assert.deepEqual(dayOn(oneYear, d("2026-12-28"), d("2026-12-30"), dayOneOf({ dayOne: "2026-12-19" })), { kind: "day", day: 12 });
  assert.deepEqual(dayOn(oneYear, d("2026-12-28"), d("2026-12-30"), dayOneOf({ dayOne: null })), { kind: "day", day: 3 });
});

test("the guide's calendar is gone: no rest day, no start dates of its own, nothing that reads a year", () => {
  for (const name of ["nextStartDate", "isStartDate", "firstReadingDayFrom"]) assert.equal(calendar[name], undefined, name);
  const source = require("node:fs").readFileSync(require("node:path").join(process.env.GRACEHUSH_REPO ?? require("node:path").resolve(__dirname, "..", "..", ".."), "src/utils/planCalendar.ts"), "utf8");
  for (const word of ["yearOne", '"rest"', "MONTH_DAYS", "dayOfYear"]) assert.ok(!source.includes(word), word);
});

test("a day's title: the summary, or the two Balanced titles joined with a middle dot", () => {
  assert.equal(dayTitle({ summary: "Genesis 1-3", oldTestament: null, second: null }), "Genesis 1-3");
  assert.equal(dayTitle({ summary: null, oldTestament: "Genesis 1-2", second: "Matthew 1" }), "Genesis 1-2 · Matthew 1");
  assert.equal(dayTitle({ summary: null, oldTestament: "Genesis 1-2", second: null }), "Genesis 1-2");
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
