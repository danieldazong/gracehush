// The prompt 59 checks: the count of the year, worked out from dates alone (src/utils/bibleYear.ts). They run the app's real
// TypeScript in Node over the lead's fifteen plan files and GraceHush's own four Bibles, because a testament must never be said to be
// read when it was not. The days' way to the phone and the server, the minute, the row and the sheet are app.cjs's.
//
//   node --no-warnings supabase/tests/bible-days/run.cjs          (from the repo root)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/bible-days/run.cjs
//
// It needs the two git-ignored folders at the repo's root, reading-plans/ and bible-text/: without them it fails, it never skips.
//   ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either).
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
process.env.GRACEHUSH_REPO = REPO;
const { makeEnv } = require("../profile-sync/loader.cjs");
const env = makeEnv({ fakes: {} });
const { bibleYear, testamentsRead } = env.use("@/utils/bibleYear");
const { dayOn, isoDate, parseIsoDate } = env.use("@/utils/planCalendar");
const { addDays } = env.use("@/utils/zonedTime");
const { READING_PLANS, SHORT_PLANS } = env.use("@/constants/readingPlans");
const { BIBLE_BOOKS } = env.use("@/constants/bibleBooks");
const { BIBLE_MILESTONE_DAYS } = env.use("@/constants/app");
const { copy } = env.use("@/constants/copy");

let passed = 0;
const failures = [];
function test(name, work) {
  if (process.env.ONLY && !process.env.ONLY.split("|").some((part) => name.includes(part))) return;
  try {
    work();
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${String(error?.stack ?? error).split("\n").slice(0, 8).join("\n    ")}`);
  }
}

// ------------------------------------------------------------------ the plans' real files
const D = parseIsoDate;
const plus = (iso, days) => isoDate(addDays(D(iso), days));
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(REPO, rel), "utf8"));
function fileOf(id) {
  const raw = readJson(`reading-plans/${id}.json`);
  return {
    planId: raw.plan_id,
    version: raw.version ?? "",
    totalDays: raw.total_days,
    eras: null,
    days: raw.days.map(({ day, readings }) => ({
      day,
      readings: readings.map(({ book, chapter, verses }) => ({ book, chapter, verses: verses ?? null })),
    })),
  };
}
const FILES = new Map(READING_PLANS.map((plan) => [plan.id, fileOf(plan.id)]));
const planOf = (id) => READING_PLANS.find((plan) => plan.id === id);
const pad = (n) => String(n).padStart(2, "0");

// Somebody who starts on a date and reads each day's readings on its own date, until another. `days` are the dates they read on. With
// a `dayOne` they read with a group that began on that day, and joined it on `from`: they begin mid-way through the Bible.
function readThrough(id, from, until, dayOne = null) {
  const plan = planOf(id);
  const file = FILES.get(id);
  const ticks = [];
  const days = [];
  const seen = new Set();
  let finishedOn = null;
  for (let date = D(from); isoDate(date) <= until; date = addDays(date, 1)) {
    const state = dayOn(plan, D(from), date, dayOne);
    if (state.kind !== "day" || seen.has(state.day)) continue;
    seen.add(state.day);
    days.push(isoDate(date));
    file.days[state.day - 1].readings.forEach((_, position) =>
      ticks.push({ journeyId: "j", day: state.day, position, readAt: `${isoDate(date)}T12:${pad(position)}:00.000Z` }),
    );
    if (seen.size === file.totalDays) {
      finishedOn = date;
      break;
    }
  }
  return { plan, file, ticks, finishedOn, days };
}
const isRead = (list, kind) => list.find((item) => item.kind === kind)?.on ?? null;
const said = (year) => (year.fresh === null ? null : `${year.fresh.kind}${year.fresh.kind === "days" ? ` ${year.fresh.days}` : ""} ${year.fresh.on}`);
const year = (days, today, { plans = [], quiet = false, zone = "UTC" } = {}) => bibleYear(days, plans, D(today), zone, quiet);
// `howMany` dates from the first, one every `step` days.
const run = (first, howMany, step = 1) => Array.from({ length: howMany }, (_, index) => plus(first, index * step));

// ------------------------------------------------------------------ what the plans hold
test("each of the fifteen plans reads every chapter of the Bible, and the parts it cuts a chapter into are the whole chapter in all four translations", () => {
  assert.equal(READING_PLANS.length, 15);
  const chapters = BIBLE_BOOKS.flatMap((book) => Array.from({ length: book.chapters }, (_, index) => `${book.id} ${index + 1}`));
  assert.equal(chapters.length, 1189);
  const lastVerse = new Map();
  for (const translation of ["BSB", "KJV", "WEB", "ASV"]) {
    for (const book of BIBLE_BOOKS) {
      readJson(`bible-text/${translation}-${book.id}.json`).chapters.forEach((chapter) => {
        const numbers = chapter.blocks.filter((block) => block.type === "verse").map((block) => block.number);
        lastVerse.set(`${translation} ${book.id} ${chapter.chapter ?? chapter.number}`, Math.max(...numbers));
      });
    }
  }
  assert.equal(lastVerse.size, 4 * 1189);
  let inParts = 0;
  const past = new Set();
  for (const plan of READING_PLANS) {
    const parts = new Map();
    for (const { readings } of FILES.get(plan.id).days) for (const { book, chapter, verses } of readings) {
      const key = `${book} ${chapter}`;
      parts.set(key, [...(parts.get(key) ?? []), verses]);
    }
    assert.deepEqual(chapters.filter((key) => !parts.has(key)), [], plan.id);
    for (const [key, list] of parts) {
      if (list.includes(null)) continue;
      inParts += 1;
      let next = 1;
      for (const [first, last] of list.sort((a, b) => a[0] - b[0])) {
        assert.ok(first <= next, `${plan.id}: ${key} has a gap at verse ${next}`);
        next = Math.max(next, last + 1);
      }
      for (const translation of ["BSB", "KJV", "WEB", "ASV"]) if (next <= lastVerse.get(`${translation} ${key}`)) past.add(`${translation} ${key}`);
    }
  }
  assert.ok(inParts > 200, "some plans cut chapters");
  // The one exception (the WEB prints Romans 16:25-27 at the end of Romans 14) is shown and read to the chapter's end since prompt 54.
  assert.deepEqual([...past], ["WEB ROM 14"]);
  const { passageBlocks } = env.use("@/utils/planPassage");
  const blocks = readJson("bible-text/WEB-ROM.json").chapters[13].blocks;
  const cut = [...FILES.values()].flatMap((file) => file.days.flatMap((day) => day.readings)).find((r) => r.book === "ROM" && r.chapter === 14 && r.verses?.[1] === 23);
  assert.equal(Math.max(...passageBlocks(blocks, cut).filter((block) => block.type === "verse").map((block) => block.number)), 26);
});

test("a testament's date is that of the last reading it needed: from January 1 the ten plans that go through the Bible in order finish the Old one before, and the row says it; the Balanced ones finish both with the plan, and the finish card says it", () => {
  for (const plan of READING_PLANS) {
    const reader = readThrough(plan.id, "2027-01-01", "2031-06-01");
    assert.ok(reader.finishedOn !== null, plan.id);
    const end = isoDate(reader.finishedOn);
    const found = testamentsRead([reader], "UTC");
    assert.equal(found.length, 2, `${plan.id}: both are read at its end`);
    const [old, recent] = [isRead(found, "old"), isRead(found, "new")];
    assert.equal(recent, end, `${plan.id}: the New Testament ends with the plan`);
    if (plan.arrangement === "balanced") assert.equal(old, end, plan.id);
    else assert.ok(old < end, plan.id);
    const atTheEnd = year(reader.days, end, { plans: [reader] });
    assert.notEqual(atTheEnd.fresh?.kind, "new", `${plan.id}: the finish card says the whole Bible`);
    assert.deepEqual(atTheEnd.milestones.filter((item) => item.kind !== "days").map((item) => item.kind), plan.arrangement === "balanced" ? ["old", "new"] : ["new", "old"], "the sheet has both, the newest first");
    if (plan.arrangement !== "balanced") assert.equal(said(year(reader.days, old, { plans: [reader] })), `old ${old}`, plan.id);
  }
  assert.equal(isRead(testamentsRead([readThrough("traditional-order", "2027-01-01", "2027-12-31")], "UTC"), "old"), "2027-10-05");
});

test("joined in the middle of March, a group's plan in the Bible's order that began on January 1 ends the New Testament on December 31: said for a week, over the new year too, alone while there is no number, and in the sheet for good", () => {
  for (const id of ["traditional-order", "chronological-1-year"]) {
    const reader = readThrough(id, "2027-03-14", "2028-12-31", D("2027-01-01"));
    // What the phone holds on a date: the ticks made until then.
    const at = (today) => year(reader.days.filter((day) => day <= today), today, { plans: [{ ...reader, ticks: reader.ticks.filter((tick) => tick.readAt.slice(0, 10) <= today) }] });
    assert.equal(said(at("2027-12-30")), null);
    assert.equal(said(at("2027-12-31")), "new 2027-12-31");
    assert.equal(at("2027-12-31").count, reader.days.filter((day) => day < "2028").length);
    assert.deepEqual([said(at("2028-01-03")), at("2028-01-03").count], ["new 2027-12-31", null]);
    assert.equal(said(at("2028-01-06")), "new 2027-12-31");
    const later = at("2028-01-07");
    assert.deepEqual([later.fresh?.kind === "new", isRead(later.milestones, "new")], [false, "2027-12-31"]);
  }
});

test("a chapter read in parts counts when every part is ticked; the whole chapter in a short plan completes it, on that day; a passage of a short plan never does; a plan whose file is not here says nothing", () => {
  const reader = readThrough("balanced-4-year", "2027-01-01", "2031-06-01");
  const where = [];
  for (const { day, readings } of reader.file.days) readings.forEach(({ book, chapter }, position) => {
    if (book === "ROM" && chapter === 8) where.push([day, position]);
  });
  assert.ok(where.length > 1, "Romans 8 is read in parts there");
  const [day, position] = where[1];
  const less = { ...reader, finishedOn: null, ticks: reader.ticks.filter((tick) => tick.day !== day || tick.position !== position) };
  assert.equal(isRead(testamentsRead([less], "UTC"), "new"), null, "one part is missing");
  assert.notEqual(isRead(testamentsRead([less], "UTC"), "old"), null);
  const short = (verses) => ({
    plan: SHORT_PLANS[0],
    file: { planId: SHORT_PLANS[0].id, version: "", totalDays: 1, eras: null, days: [{ day: 1, readings: [{ book: "ROM", chapter: 8, verses }] }] },
    ticks: [{ journeyId: "s", day: 1, position: 0, readAt: "2031-07-01T10:00:00.000Z" }],
    finishedOn: D("2031-07-01"),
  });
  assert.equal(isRead(testamentsRead([less, short(null)], "UTC"), "new"), "2031-07-01");
  assert.equal(said(year([], "2031-07-02", { plans: [less, short(null)] })), "new 2031-07-01", "a short plan's finish does not say it");
  assert.equal(isRead(testamentsRead([less, short([1, 39])], "UTC"), "new"), null, "a passage, even all of it");
  assert.equal(isRead(testamentsRead([less, { ...short(null), ticks: [] }], "UTC"), "new"), null);
  assert.deepEqual(testamentsRead([{ ...reader, file: null }], "UTC"), []);
  assert.deepEqual(testamentsRead([], "UTC"), []);
});

test("plans add up, whichever is first: half of the New Testament in one and half in another is all of it; and the same plan read again brings no second time", () => {
  const whole = readThrough("traditional-order", "2027-01-01", "2027-12-31");
  const isNew = new Map(BIBLE_BOOKS.map((book) => [book.id, book.testament === "new"]));
  let n = 0;
  const half = (which, plusDays) => ({
    ...whole,
    finishedOn: null,
    ticks: whole.ticks.flatMap((tick) => {
      if (!isNew.get(whole.file.days[tick.day - 1].readings[tick.position].book)) return [];
      n += 1;
      return n % 2 === which ? [{ ...tick, readAt: `${plus(tick.readAt.slice(0, 10), plusDays)}${tick.readAt.slice(10)}` }] : [];
    }),
  });
  const [one, two] = [half(0, 0), half(1, 30)];
  assert.deepEqual(testamentsRead([one], "UTC"), []);
  const both = isRead(testamentsRead([one, two], "UTC"), "new");
  assert.ok(both > "2028-01-01", both);
  assert.equal(isRead(testamentsRead([two, one], "UTC"), "new"), both);
  const again = { ...whole, ticks: whole.ticks.map((tick) => ({ ...tick, readAt: tick.readAt.replace("2027", "2029") })) };
  assert.equal(isRead(testamentsRead([whole, again], "UTC"), "new"), "2027-12-31");
  assert.equal(isRead(testamentsRead([again, whole], "UTC"), "new"), "2027-12-31");
});

test("a testament's date is the phone's own, and one from a clock set wrong waits for its date", () => {
  const reader = { ...readThrough("traditional-order", "2027-03-14", "2027-12-31", D("2027-01-01")), finishedOn: null };
  assert.equal(isRead(testamentsRead([reader], "Pacific/Kiritimati"), "new"), "2028-01-01");
  assert.deepEqual(year([], "2027-06-01", { plans: [reader] }).milestones, []);
});

// ------------------------------------------------------------------ the days
test("the count is there from the seventh day of the year, with any gaps between, and never as days in a row", () => {
  assert.deepEqual(year([], "2027-01-06"), { count: null, fresh: null, milestones: [] });
  assert.deepEqual(year(run("2027-01-01", 6), "2027-01-06"), { count: null, fresh: null, milestones: [] });
  const seventh = { kind: "days", days: 7, on: "2027-01-07" };
  assert.deepEqual(year(run("2027-01-01", 7), "2027-01-07"), { count: 7, fresh: seventh, milestones: [seventh] });
  assert.equal(year(run("2027-01-01", 30, 3), "2027-12-31").count, 30);
  assert.equal(year([...run("2027-02-01", 6), "2027-09-20"], "2027-09-20").count, 7, "months away between them");
  assert.deepEqual([year(run("2027-01-01", 12), "2027-09-20").count, year(run("2027-01-01", 12), "2027-09-20").fresh], [12, null], "still there after months away");
});

test("a new year begins with nothing: last year's days are in neither the number nor the milestones", () => {
  const all = run("2027-01-01", 200);
  assert.deepEqual(year(all, "2028-01-01"), { count: null, fresh: null, milestones: [] });
  assert.equal(year([...all, ...run("2028-01-01", 6)], "2028-01-06").count, null);
  assert.equal(year([...all, ...run("2028-01-01", 7)], "2028-01-07").count, 7);
});

test("each milestone is said on its day and the six after, with that day's number beside it, and 365 is not one", () => {
  assert.deepEqual(BIBLE_MILESTONE_DAYS, [7, 30, 100, 200, 300]);
  const every = run("2027-01-01", 365);
  const upTo = (today) => every.filter((day) => day <= today);
  const seen = [];
  for (const today of every) {
    const now = year(upTo(today), today);
    if (now.fresh !== null) seen.push([now.fresh.days, today]);
    assert.equal(now.count, upTo(today).length < 7 ? null : upTo(today).length);
  }
  for (const n of BIBLE_MILESTONE_DAYS) {
    const mine = seen.filter(([days]) => days === n).map(([, today]) => today);
    assert.deepEqual(mine, run(plus("2027-01-01", n - 1), 7), `${n} days`);
  }
  assert.equal(seen.length, 35);
  assert.equal(said(year(run("2027-01-01", 12), "2027-01-13")), "days 7 2027-01-07");
  assert.equal(said(year(run("2027-01-01", 12), "2027-01-14")), null, "a week later the number alone");
});

test("of two milestones in one week the testament is said, whichever came last, and a day's one when the finish card says the Bible", () => {
  const reader = readThrough("traditional-order", "2027-01-01", "2027-12-31");
  const old = "2027-10-05";
  const days = [...run("2027-01-01", 99), "2027-10-07"];
  assert.equal(said(year(days, "2027-10-07", { plans: [reader] })), `old ${old}`);
  assert.equal(said(year(days, "2027-10-12", { plans: [reader] })), "days 100 2027-10-07", "its own week is over");
  const last = [...run("2027-01-01", 99), "2027-12-30"];
  assert.equal(said(year(last, "2027-12-31", { plans: [reader] })), "days 100 2027-12-30");
});

test("in the days after a heavy moment the number stands alone, a testament's line too, and the sheet is as always", () => {
  const quiet = year(run("2027-01-01", 7), "2027-01-07", { quiet: true });
  assert.deepEqual([quiet.count, quiet.fresh, quiet.milestones.length], [7, null, 1]);
  const reader = readThrough("traditional-order", "2027-03-14", "2027-12-31");
  const january = year([], "2028-01-03", { plans: [reader], quiet: true });
  assert.deepEqual([january.count, january.fresh, january.milestones.length], [null, null, 1]);
});

test("a day still to come is not counted before its date; one read after midnight counts on after a flight west, so the number never goes down", () => {
  const seven = run("2027-03-08", 7);
  assert.equal(year([...seven, "2027-05-02"], "2027-03-14").count, 7);
  assert.equal(year([...seven, "2027-05-02"], "2027-03-14").milestones.length, 1);
  assert.equal(year([...seven, "2027-05-02"], "2027-05-02").count, 8);
  // In Kiritimati it is the 15th, and an hour later, over Hawaii, the 14th again.
  const flown = [...seven.slice(1), "2027-03-15"];
  assert.deepEqual([year(flown, "2027-03-15").count, year(flown, "2027-03-14").count], [7, 7]);
  assert.equal(said(year(flown, "2027-03-14")), "days 7 2027-03-15");
  // New Year's Eve, with the new year's first day already read in the east.
  assert.equal(year([...run("2027-12-25", 7), "2028-01-01"], "2027-12-31").count, 7);
});

test("days may arrive in any order, from another phone too: a milestone's date only moves back, and a line that has gone never comes back", () => {
  const late = run("2027-01-10", 30);
  const more = [...late, "2027-01-02", "2027-01-05"];
  const thirtieth = (days) => year(days, "2027-02-10").milestones.find((item) => item.days === 30).on;
  assert.deepEqual([thirtieth(late), thirtieth(more)], ["2027-02-08", "2027-02-06"]);
  for (let seed = 1; seed <= 300; seed += 1) {
    let x = seed;
    const chance = () => (x = (x * 48271) % 2147483647) / 2147483647;
    const all = run("2027-01-01", 120).filter(() => chance() < 0.6);
    const have = [];
    const gone = new Set();
    for (let i = 0; i < 130; i += 1) {
      const today = plus("2027-01-01", i);
      for (const day of all) if (day <= today && !have.includes(day) && chance() < 0.5) have.push(day);
      const { fresh, milestones } = year(have, today);
      for (const item of milestones) if (item.on < plus(today, -6)) gone.add(item.days);
      assert.ok(fresh === null || !gone.has(fresh.days), `seed ${seed}, ${today}`);
    }
  }
});

// ------------------------------------------------------------------ the words
test("the words are the owner's to approve, and none of them counts in a row, sets a goal, or says what was missed or is still to come", () => {
  const { year: words } = copy.bible;
  assert.equal(words.count(41), "41 days with the Bible this year");
  assert.equal(words.days, "Each one was time with God.");
  assert.deepEqual(words.testament, { old: "You’ve read the whole Old Testament.", new: "You’ve read the whole New Testament." });
  assert.equal(words.hint, "Shows which days count");
  assert.equal(words.sheet.title, "Your days with the Bible");
  assert.equal(words.sheet.count(41), "41 days this year");
  assert.equal(words.sheet.what, "A day counts when you keep a chapter open for a minute, mark a reading as read, or listen to a passage to the end.");
  assert.equal(words.sheet.up, "This number only goes up. A quiet day never takes anything away.");
  assert.equal(words.sheet.private, "GraceHush keeps the date, never what you read. No one else sees it.");
  assert.equal(words.sheet.milestone(30), "30 days");
  assert.deepEqual([words.sheet.old, words.sheet.new], ["The whole Old Testament", "The whole New Testament"]);
  const lines = (value) => (typeof value === "string" ? [value] : typeof value === "function" ? [value(41)] : Object.values(value).flatMap(lines));
  assert.equal(lines(words).length, 13);
  for (const line of lines(words)) {
    assert.ok(!/in a row|streak|so far|keep going|missed|miss |behind|goal|365|%|left|more to go|last|yet|'|!/i.test(line), line);
  }
});

if (failures.length > 0) console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
console.log(`bible days: ${passed} of ${passed + failures.length} checks passed`);
process.exit(failures.length === 0 ? 0 : 1);
