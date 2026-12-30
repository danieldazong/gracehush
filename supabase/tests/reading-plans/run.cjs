// The lead's fifteen reading plan files (prompt 45). They live in reading-plans/ at the repo root, one {plan_id}.json each,
// copied from the lead's zip: the folder is git-ignored (Decision 8: the files are served from a private bucket, never from
// the public repository), so this suite FAILS, and never skips, when the folder is missing or holds anything else. It checks
// every file against the guide's rules (the calendar, the books, the coverage of all 1,189 chapters, the order of each
// arrangement, the labels), the app's book list, the server's limits, and that the catalog is one list in the app
// (src/constants/readingPlans.ts), on the server (_shared/plans/catalog.ts) and in the migrations' rows. Since prompt 54 the
// folder and the catalog also hold the 34 short plans, whose files short.cjs checks.
//
//   node supabase/tests/reading-plans/run.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { makeEnv } = require("../profile-sync/loader.cjs");

const repo = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const ts = require(path.join(repo, "node_modules", "typescript"));
const PLANS_DIR = path.join(repo, "reading-plans");
const APP_CATALOG = path.join(repo, "src", "constants", "readingPlans.ts");
const SERVER_CATALOG = path.join(repo, "supabase", "functions", "_shared", "plans", "catalog.ts");
const MIGRATION = path.join(repo, "supabase", "migrations", "20261217130000_reading_plans.sql");
const SHORT_MIGRATION = path.join(repo, "supabase", "migrations", "20261223180000_short_plans.sql");
const APP_BOOKS = path.join(repo, "src", "constants", "bibleBooks.ts");
const WHERE_FROM =
  "reading-plans/ (git-ignored, at the repo root) must hold the lead's fifteen plan files, one {plan_id}.json each, copied from the lead's zip (prompt 45, Decision 8), and the 34 short plans, built by the script of prompt 54. Fill the folder on this machine; the suite never skips.";

// The server's limits (_shared/plans/validate.ts), kept in step here so a file that passes this suite is served.
const MAX_READINGS_A_DAY = 31;
const MAX_LABEL_LENGTH = 80;
const CHAPTERS_IN_THE_BIBLE = 1189;
const DAYS_BY_SPAN = { "6_months": 181, "1_year": 365, "2_years": 730, "3_years": 1095, "4_years": 1460 };
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// A TypeScript module that imports nothing, read as CommonJS.
function loadTs(file) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function("exports", "module", "require", outputText)(module.exports, module, () => {
    throw new Error(`${path.basename(file)} must import nothing`);
  });
  return module.exports;
}

// The guide's calendar: day 1 is January 1, there is no February 29, and a multi-year plan's day 366 is January 1 of year two.
function calendarOf(dayNumber) {
  const year = Math.floor((dayNumber - 1) / 365) + 1;
  let rest = (dayNumber - 1) % 365;
  let month = 0;
  while (rest >= MONTH_DAYS[month]) {
    rest -= MONTH_DAYS[month];
    month += 1;
  }
  return { year, month: month + 1, dayOfMonth: rest + 1 };
}

const kindOf = (id) => (id.startsWith("traditional") ? "traditional" : id.startsWith("chronological") ? "chronological" : "balanced");
const catalogRows = (list) =>
  [...list].map(({ id, arrangement, span, totalDays }) => ({ id, arrangement, span, totalDays })).sort((a, b) => a.id.localeCompare(b.id));
const ofKind = (list, kind) => list.filter((plan) => plan.kind === kind);

let passed = 0;
const failures = [];
function test(name, work) {
  try {
    work();
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n      ${String(error.message).split("\n").slice(0, 14).join("\n      ")}`);
  }
}

// ------------------------------------------------------------------ the catalog, three times
let appCatalog = null;
let shortCatalog = null;
test("the catalog is one list in the app, on the server and in the migration's rows", () => {
  appCatalog = loadTs(APP_CATALOG).READING_PLANS;
  const serverCatalog = ofKind(loadTs(SERVER_CATALOG).PLAN_CATALOG, "calendar");
  assert.ok(Array.isArray(appCatalog) && appCatalog.length === 15, "the app lists fifteen plans");
  assert.deepEqual(catalogRows(serverCatalog), catalogRows(appCatalog), "the server's catalog is the app's");
  const sql = fs.readFileSync(MIGRATION, "utf8");
  const rows = [...sql.matchAll(/\('([a-z0-9-]+)', '(traditional|chronological|balanced)', '([0-9]_(?:months|years?))', (\d+)\)/g)].map(
    (m) => ({ id: m[1], arrangement: m[2], span: m[3], totalDays: Number(m[4]) }),
  );
  assert.deepEqual(catalogRows(rows), catalogRows(appCatalog), "the migration's fifteen rows are the app's catalog");
  for (const plan of appCatalog) {
    assert.equal(plan.arrangement, kindOf(plan.id), `${plan.id}: the arrangement matches the id`);
    assert.equal(plan.kind, "calendar", plan.id);
    assert.equal(plan.totalDays, DAYS_BY_SPAN[plan.span], `${plan.id}: the span's day count`);
  }
});

test("the 34 short plans are one list in the app, on the server and in their migration's rows, in order, and the server's titles are the app's", () => {
  shortCatalog = loadTs(APP_CATALOG).SHORT_PLANS;
  assert.equal(shortCatalog.length, 34);
  const { copy } = makeEnv().use("@/constants/copy");
  const server = loadTs(SERVER_CATALOG).PLAN_CATALOG;
  assert.equal(server.length, 49, "nothing else is in the server's catalog");
  assert.deepEqual(
    ofKind(server, "short"),
    shortCatalog.map((plan) => ({ kind: "short", id: plan.id, title: copy.reading.find.plans[plan.id].title, totalDays: plan.totalDays })),
  );
  const sql = fs.readFileSync(SHORT_MIGRATION, "utf8");
  const rows = [...sql.matchAll(/^ {2}\('(short-\d\d)', 'short', 'days', (\d+)\)/gm)].map((m) => ({ id: m[1], totalDays: Number(m[2]) }));
  assert.deepEqual(rows, shortCatalog.map(({ id, totalDays }) => ({ id, totalDays })), "the migration's 34 rows");
  assert.deepEqual(Object.keys(copy.reading.find.plans).sort(), shortCatalog.map((plan) => plan.id), "words for each plan and no other");
});

// ------------------------------------------------------------------ the folder
const expectedIds = appCatalog && shortCatalog ? [...appCatalog, ...shortCatalog].map((plan) => plan.id).sort() : [];
let files = [];
test("reading-plans/ holds exactly the 49 files, one for each plan of the catalog, and nothing else", () => {
  assert.equal(expectedIds.length, 49, "the catalog could not be read (see the first tests)");
  assert.ok(fs.existsSync(PLANS_DIR) && fs.statSync(PLANS_DIR).isDirectory(), WHERE_FROM);
  const names = fs.readdirSync(PLANS_DIR);
  assert.deepEqual(names.map((name) => name.replace(/.json$/, "")).sort(), expectedIds, WHERE_FROM);
  // The checks below are the lead's fifteen's; short.cjs has the short plans'.
  files = names.filter((name) => !name.startsWith("short-")).sort().map((name) => path.join(PLANS_DIR, name));
});

// ------------------------------------------------------------------ the app's book list
const appBooks = [...fs.readFileSync(APP_BOOKS, "utf8").matchAll(/\{ id: "(\w+)", name: "([^"]+)", chapters: (\d+), testament: "(old|new)"/g)].map(
  (m) => ({ id: m[1], name: m[2], chapters: Number(m[3]), testament: m[4] }),
);

// ------------------------------------------------------------------ every file
const plans = new Map();
for (const file of files) {
  const id = path.basename(file, ".json");
  const info = appCatalog.find((plan) => plan.id === id);
  let plan = null;
  test(`${id}: the file parses, names itself and has the catalog's day count`, () => {
    plan = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(plan.schema_version, 1);
    assert.equal(plan.plan_id, id, "plan_id is the file's name");
    assert.equal(plan.total_days, info.totalDays, "total_days is the catalog's");
    assert.equal(plan.days.length, info.totalDays, "the days are all there");
    plans.set(id, plan);
  });
  if (plan === null) continue;
  const kind = kindOf(id);
  const multiYear = info.totalDays > 365;
  const byCode = new Map(plan.books.map((book) => [book.code, book]));
  const canon = new Map(plan.books.map((book, index) => [book.code, index]));

  test(`${id}: the books table is the app's list (codes, names, chapter counts, testaments), with a verse count per chapter`, () => {
    assert.equal(plan.books.length, 66);
    assert.equal(appBooks.length, 66, "src/constants/bibleBooks.ts lists 66 books");
    plan.books.forEach((book, index) => {
      const app = appBooks[index];
      assert.equal(book.code, app.id, `book ${index}`);
      assert.equal(book.name, app.name, `${book.code} name`);
      assert.equal(book.chapters, app.chapters, `${book.code} chapters`);
      assert.equal(book.testament, app.testament === "old" ? "OT" : "NT", `${book.code} testament`);
      assert.equal(book.verses.length, book.chapters, `${book.code} has a verse count for every chapter`);
      assert.ok(book.verses.every((count) => Number.isInteger(count) && count >= 1), `${book.code} verse counts`);
    });
    assert.equal(plan.books.reduce((sum, book) => sum + book.chapters, 0), CHAPTERS_IN_THE_BIBLE);
  });

  // Gathered once, used by the checks below.
  const problems = [];
  const note = (text) => problems.push(text);
  const coverage = new Map(); // "BOOK chapter" -> [{ day, first, end, whole }]
  const sequence = [];
  const slotOrder = {};
  const allReadings = [];
  let readingsTotal = 0;
  let rangeReadings = 0;
  let labelProblems = 0;
  const labelSamples = [];
  plan.days.forEach((day, index) => {
    const number = index + 1;
    if (day.day !== number) note(`day ${number} is numbered ${day.day}`);
    const cal = calendarOf(number);
    if (day.month !== cal.month || day.day_of_month !== cal.dayOfMonth) {
      note(`day ${number} is dated ${day.month}/${day.day_of_month}, expected ${cal.month}/${cal.dayOfMonth}`);
    }
    if (day.month === 2 && day.day_of_month === 29) note(`day ${number} is a February 29`);
    if (multiYear ? day.year !== cal.year : "year" in day) note(`day ${number} year key ${day.year}`);
    if (!Array.isArray(day.readings) || day.readings.length === 0) return note(`day ${number} has no readings`);
    if (day.readings.length > MAX_READINGS_A_DAY) note(`day ${number} has ${day.readings.length} readings (the server takes ${MAX_READINGS_A_DAY})`);
    const booksToday = new Set(day.readings.map((reading) => reading.book));
    if (kind === "balanced" && booksToday.size > 2) note(`day ${number} draws on ${booksToday.size} books`);
    if (kind === "chronological" && typeof day.era !== "string") note(`day ${number} has no era`);
    if (kind !== "balanced" && typeof day.summary !== "string") note(`day ${number} has no summary`);
    if (kind === "balanced" && (typeof day.old_testament !== "string" || typeof day.second !== "string")) note(`day ${number} lacks its two titles`);
    day.readings.forEach((reading, position) => {
      readingsTotal += 1;
      if (!["old_testament", "new_testament", "psalms", "proverbs"].includes(reading.slot)) note(`day ${number} slot ${reading.slot}`);
      if (typeof reading.label !== "string" || reading.label.length === 0 || reading.label.length > MAX_LABEL_LENGTH) note(`day ${number} label length`);
      const book = byCode.get(reading.book);
      if (!book) return note(`day ${number} unknown book ${reading.book}`);
      if (!(Number.isInteger(reading.chapter) && reading.chapter >= 1 && reading.chapter <= book.chapters)) {
        return note(`day ${number} ${reading.book} chapter ${reading.chapter}`);
      }
      const last = book.verses[reading.chapter - 1];
      let first = 1;
      let end = last;
      let whole = true;
      if (reading.verses !== undefined) {
        whole = false;
        rangeReadings += 1;
        if (!Array.isArray(reading.verses) || reading.verses.length !== 2) return note(`day ${number} ${reading.label} verses shape`);
        [first, end] = reading.verses;
        if (!(Number.isInteger(first) && Number.isInteger(end) && first >= 1 && end <= last && first <= end)) {
          note(`day ${number} ${reading.label} range outside 1-${last}`);
        }
        if ((id === "traditional-order-4-year" || id === "chronological-4-year") && day.readings.length !== 1) {
          note(`day ${number} has a range and ${day.readings.length} items`);
        }
      }
      const key = `${reading.book} ${reading.chapter}`;
      if (!coverage.has(key)) coverage.set(key, []);
      coverage.get(key).push({ day: number, first, end, whole, position });
      if (sequence[sequence.length - 1] !== key) sequence.push(key);
      (slotOrder[reading.slot] = slotOrder[reading.slot] || []).push({ book: reading.book, chapter: reading.chapter, first, day: number });
      allReadings.push({ book: reading.book, chapter: reading.chapter, first, day: number });
      // The label, rebuilt from the parts: "Psalm 23", "Genesis 1", "Obadiah", "Genesis 1:1–19", "Jude 1–13".
      const name = reading.book === "PSA" ? "Psalm" : book.name;
      const single = book.chapters === 1;
      const expected = whole
        ? single ? name : `${name} ${reading.chapter}`
        : single
        ? `${name} ${first}–${end}`
        : `${name} ${reading.chapter}:${first}${first === end ? "" : `–${end}`}`;
      if (expected !== reading.label) {
        labelProblems += 1;
        if (labelSamples.length < 6) labelSamples.push(`day ${number}: "${reading.label}" is not "${expected}"`);
      }
    });
    if (id === "traditional-order-4-year" && booksToday.size > 1) note(`day ${number} joins two books`);
  });

  test(`${id}: days 1 to ${info.totalDays} follow the guide's calendar, with no February 29, and every reading is a real place`, () => {
    assert.deepEqual(problems.slice(0, 12), [], `${problems.length} problem(s)`);
  });

  test(`${id}: every label is rebuilt from its parts`, () => {
    assert.deepEqual(labelSamples, [], `${labelProblems} label(s) differ`);
  });

  test(`${id}: the 1,189 chapters are each read once, whole or tiled by ranges on consecutive days`, () => {
    const faults = [];
    for (const book of plan.books) {
      for (let chapter = 1; chapter <= book.chapters; chapter += 1) {
        const key = `${book.code} ${chapter}`;
        const parts = coverage.get(key);
        if (!parts) {
          faults.push(`${key} is never read`);
          continue;
        }
        if (parts.length === 1 && parts[0].whole) continue;
        if (parts.some((part) => part.whole)) {
          faults.push(`${key} is read ${parts.length} times`);
          continue;
        }
        let next = 1;
        let lastDay = null;
        for (const part of parts) {
          if (part.first !== next) faults.push(`${key}: a gap or overlap at verse ${part.first} (expected ${next})`);
          next = part.end + 1;
          if (lastDay !== null && part.day !== lastDay + 1 && part.day !== lastDay) faults.push(`${key}: day ${lastDay} then day ${part.day}`);
          lastDay = part.day;
        }
        if (next - 1 !== book.verses[chapter - 1]) faults.push(`${key} ends at verse ${next - 1} of ${book.verses[chapter - 1]}`);
      }
    }
    assert.equal(coverage.size, CHAPTERS_IN_THE_BIBLE, "every chapter appears");
    assert.deepEqual(faults.slice(0, 12), [], `${faults.length} fault(s)`);
  });

  const inCanonOrder = (items) => {
    for (let i = 1; i < items.length; i += 1) {
      const a = items[i - 1];
      const b = items[i];
      const ca = canon.get(a.book) * 1000 + a.chapter;
      const cb = canon.get(b.book) * 1000 + b.chapter;
      if (cb < ca || (cb === ca && b.first <= a.first)) return `the order breaks at day ${b.day} (${b.book} ${b.chapter} after ${a.book} ${a.chapter})`;
    }
    return null;
  };

  if (kind === "traditional") {
    test(`${id}: Genesis to Revelation in the Bible's order${id === "traditional-order-4-year" ? ", a passage a day" : ", whole chapters only"}`, () => {
      assert.equal(inCanonOrder(allReadings), null);
      if (id !== "traditional-order-4-year") assert.equal(rangeReadings, 0, "no verse ranges");
      else assert.ok(rangeReadings > 0, "the four-year plan reads parts of chapters");
    });
  }

  if (kind === "balanced") {
    test(`${id}: the Old and New Testaments every day with Psalms and Proverbs woven in (the guide's rules 6 to 9)`, () => {
      const faults = [];
      for (const slot of Object.keys(slotOrder)) {
        const broken = inCanonOrder(slotOrder[slot]);
        if (broken) faults.push(`slot ${slot}: ${broken}`);
      }
      const first = plan.days[0];
      const lastDay = plan.days[plan.days.length - 1];
      if (!first.readings.some((reading) => reading.book === "MAT" && reading.chapter === 1)) faults.push("day 1 has no Matthew 1");
      if (!lastDay.readings.some((reading) => reading.book === "REV" && reading.chapter === 22)) faults.push("the last day has no Revelation 22");
      let revelationStarted = false;
      let currentNt = null;
      const finished = new Set();
      let lastNtReading = null;
      plan.days.forEach((day) => {
        const second = day.readings.filter((reading) => reading.slot !== "old_testament");
        const ot = day.readings.filter((reading) => reading.slot === "old_testament");
        if (ot.some((reading) => reading.book === "PSA" || reading.book === "PRO")) faults.push(`day ${day.day} has Psalms or Proverbs in the Old Testament slot`);
        if (ot.length === 0 || second.length === 0) faults.push(`day ${day.day} lacks one of its two readings`);
        if (!["new_testament", "psalms", "proverbs"].includes(day.second_slot)) faults.push(`day ${day.day} second_slot ${day.second_slot}`);
        if (second.some((reading) => reading.slot !== day.second_slot)) faults.push(`day ${day.day} second_slot does not match its readings`);
        if (day.second_slot === "new_testament" && second.length > 0) {
          const book = second[0].book;
          if (book === "REV") revelationStarted = true;
          if (currentNt !== null && book !== currentNt) finished.add(currentNt);
          if (finished.has(book)) faults.push(`day ${day.day} returns to ${book} after a break`);
          currentNt = book;
          lastNtReading = second[second.length - 1];
        } else if (second.length > 0) {
          if (revelationStarted) faults.push(`day ${day.day} has ${day.second_slot} after Revelation began`);
          if (lastNtReading !== null) {
            const lastBook = byCode.get(lastNtReading.book);
            const endsBook = lastNtReading.chapter === lastBook.chapters &&
              (lastNtReading.verses === undefined || lastNtReading.verses[1] === lastBook.verses[lastBook.chapters - 1]);
            if (!endsBook) faults.push(`day ${day.day} (${day.second_slot}) interrupts ${lastNtReading.book}`);
          }
        }
      });
      assert.deepEqual(faults.slice(0, 12), [], `${faults.length} fault(s)`);
    });
  }

  if (kind === "chronological") {
    test(`${id}: the eras are listed in order, each beginning on a day that exists, and every day names its era`, () => {
      assert.ok(Array.isArray(plan.eras) && plan.eras.length > 0, "a top-level eras list");
      let previous = 0;
      plan.eras.forEach((era, index) => {
        assert.ok(typeof era.name === "string" && era.name.length > 0, `era ${index} has a name`);
        assert.ok(Number.isInteger(era.first_day) && era.first_day >= 1 && era.first_day <= info.totalDays, `${era.name} begins on a day of the plan`);
        assert.ok(era.first_day > previous, `${era.name} begins after the era before it`);
        previous = era.first_day;
      });
      assert.equal(plan.eras[0].first_day, 1, "the first era begins on day 1");
      const faults = [];
      plan.days.forEach((day) => {
        const era = [...plan.eras].reverse().find((item) => item.first_day <= day.day);
        if (day.era !== era.name) faults.push(`day ${day.day} says "${day.era}", the list says "${era.name}"`);
      });
      assert.deepEqual(faults.slice(0, 8), [], `${faults.length} day(s) disagree with the eras list`);
      if (id !== "chronological-4-year") assert.equal(rangeReadings, 0, "no verse ranges");
      else assert.ok(rangeReadings > 0, "the four-year plan reads parts of chapters");
    });
    plan.chapterSequence = sequence.join("|");
  }

  test(`${id}: the counts the file states about itself are true`, () => {
    assert.equal(plan.counts.chapters, CHAPTERS_IN_THE_BIBLE);
    assert.equal(plan.counts.checklist_items, readingsTotal, "checklist_items is the number of readings");
  });
}

test("chronological: one chapter sequence shared by all five files", () => {
  const ids = [...plans.keys()].filter((id) => kindOf(id) === "chronological");
  assert.equal(ids.length, 5);
  for (const id of ids) assert.equal(plans.get(id).chapterSequence, plans.get(ids[0]).chapterSequence, `${id} follows ${ids[0]}`);
});

// ------------------------------------------------------------------ the app's calendar against the files
test("the app (utils/planCalendar.ts) gives every day of every file its number, counted from day 1 whatever the date: read alone from the plan's start, and with a group from the group's start, for a member who joined on its day 41 too; nobody reads the files' own dates", () => {
  const env = makeEnv();
  const { dayOn } = env.use("@/utils/planCalendar");
  const { addDays } = env.use("@/utils/zonedTime");
  const faults = [];
  const begun = { year: 2026, month: 12, day: 28 };
  const joined = addDays(begun, 40);
  for (const [id, plan] of plans) {
    const info = appCatalog.find((item) => item.id === id);
    for (const day of plan.days) {
      const date = addDays(begun, day.day - 1);
      const alone = dayOn(info, begun, date);
      if (alone.kind !== "day" || alone.day !== day.day) faults.push(`${id} day ${day.day}, read alone: ${JSON.stringify(alone)}`);
      // With a group that began that day: the same number, and for the one who joined later nothing before their own start.
      const member = dayOn(info, joined, date, begun);
      const right = day.day <= 40 ? member.kind === "notYet" : member.kind === "day" && member.day === day.day;
      if (!right) faults.push(`${id} day ${day.day}, with a group: ${JSON.stringify(member)}`);
      if (faults.length > 8) break;
    }
    if (faults.length > 8) break;
  }
  assert.deepEqual(faults, []);
});

// ------------------------------------------------------------------ report
for (const failure of failures) console.log(`  FAIL ${failure}`);
console.log(`reading plans: ${passed} of ${passed + failures.length} checks passed`);
if (failures.length > 0) process.exit(1);
