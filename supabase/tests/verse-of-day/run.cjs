// The verse of the day's calendar (prompt 51). The server's list (supabase/functions/_shared/bible/verseOfDay.ts) is the source:
// one passage for each of the 366 days of the year and one for each of the four days that move with Easter, references only.
// This script writes the phone's copy (src/constants/verseOfDay.ts, the two tables) from it and checks the calendar and both
// halves' date rules. Change the server's list, then write the phone's again; never edit the phone's by hand.
//
//   node supabase/tests/verse-of-day/run.cjs           checks the calendar (a second, no network)
//   node supabase/tests/verse-of-day/run.cjs --write   writes src/constants/verseOfDay.ts from the server's list, then checks it
//
// What it cannot see is the text: _shared/bible/verse_of_day_sweep.ts reads every passage in the four translations.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { makeEnv } = require("../profile-sync/loader.cjs");

const repo = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const ts = require(path.join(repo, "node_modules", "typescript"));
const SERVER_FILE = path.join(repo, "supabase", "functions", "_shared", "bible", "verseOfDay.ts");
const PHONE_FILE = path.join(repo, "src", "constants", "verseOfDay.ts");

// The server's module, read from its own TypeScript (it imports a type alone).
function serverModule() {
  const { outputText } = ts.transpileModule(fs.readFileSync(SERVER_FILE, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function("exports", "module", outputText)(module.exports, module);
  return module.exports;
}

const place = (row) => `book: ${JSON.stringify(row.book)}, chapter: ${row.chapter}, first: ${row.first}, last: ${row.last}`;

function phoneSource({ VERSE_OF_DAY, MOVABLE }) {
  return [
    "// The verse of the day's calendar (prompt 51): one passage for each of the 366 days of the year, and one for each of the four",
    "// days that move with Easter (utils/verseOfDay.ts says which a date has). References only: every word of scripture comes from",
    "// the server. Written by `node supabase/tests/verse-of-day/run.cjs --write` from the server's list",
    "// (supabase/functions/_shared/bible/verseOfDay.ts), which the same script checks it against: change the server's list and",
    "// write this one again, never by hand.",
    "",
    "export type VersePlace = { book: string; chapter: number; first: number; last: number };",
    'export type Feast = "palmSunday" | "goodFriday" | "easter" | "pentecost";',
    "",
    "export const VERSE_OF_DAY: readonly ({ month: number; day: number } & VersePlace)[] = [",
    ...VERSE_OF_DAY.map((row) => `  { month: ${row.month}, day: ${row.day}, ${place(row)} },`),
    "];",
    "",
    "export const MOVABLE: readonly ({ feast: Feast } & VersePlace)[] = [",
    ...MOVABLE.map((row) => `  { feast: ${JSON.stringify(row.feast)}, ${place(row)} },`),
    "];",
    "",
  ].join("\n");
}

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

const server = serverModule();
if (process.argv.includes("--write")) {
  fs.writeFileSync(PHONE_FILE, phoneSource(server));
  console.log(`wrote ${path.relative(repo, PHONE_FILE)} (${server.VERSE_OF_DAY.length} days, ${server.MOVABLE.length} movable)`);
}
if (!fs.existsSync(PHONE_FILE)) {
  console.log("FAIL src/constants/verseOfDay.ts is missing: run this script with --write");
  process.exit(1);
}

const env = makeEnv();
const phone = env.use("@/constants/verseOfDay");
const phoneDates = env.use("@/utils/verseOfDay");
const books = new Map(env.use("@/constants/bibleBooks").BIBLE_BOOKS.map((book) => [book.id, book]));
const all = [...server.VERSE_OF_DAY, ...server.MOVABLE];
const name = (row) => `${row.book} ${row.chapter}:${row.first}-${row.last}`;
const placeOf = ({ book, chapter, first, last }) => ({ book, chapter, first, last });

// Easter in the fifteen years the lead's review checked (Decision 2).
const EASTERS = [
  "2026-04-05", "2027-03-28", "2028-04-16", "2029-04-01", "2030-04-21", "2031-04-13", "2032-03-28", "2033-04-17",
  "2034-04-09", "2035-03-25", "2036-04-13", "2037-04-05", "2038-04-25", "2039-04-10", "2040-04-01",
];
const DAY_MS = 86_400_000;
const plusDays = (iso, days) => new Date(Date.parse(iso) + days * DAY_MS).toISOString().slice(0, 10);

test("the phone's calendar is the server's, exactly as the script writes it (written, never edited by hand)", () => {
  assert.deepEqual(phone.VERSE_OF_DAY, server.VERSE_OF_DAY);
  assert.deepEqual(phone.MOVABLE, server.MOVABLE);
  // Git may check the file out with Windows line endings; the text is what counts.
  assert.equal(fs.readFileSync(PHONE_FILE, "utf8").replace(/\r\n/g, "\n"), phoneSource(server));
});

test("366 days, each month and day exactly once and in order, February 29 included, and the four movable days once each", () => {
  const days = [];
  for (let time = Date.UTC(2028, 0, 1); time < Date.UTC(2029, 0, 1); time += DAY_MS) {
    const date = new Date(time);
    days.push(`${date.getUTCMonth() + 1}/${date.getUTCDate()}`);
  }
  assert.equal(days.length, 366);
  assert.deepEqual(server.VERSE_OF_DAY.map((row) => `${row.month}/${row.day}`), days);
  assert.deepEqual(server.MOVABLE.map((row) => row.feast), ["palmSunday", "goodFriday", "easter", "pentecost"]);
});

test("every passage is a place in one chapter the Bible has, one to three verses long, and holds no word of Scripture", () => {
  for (const row of all) {
    const book = books.get(row.book);
    assert.ok(book, `${name(row)}: no such book`);
    assert.ok(Number.isInteger(row.chapter) && row.chapter >= 1 && row.chapter <= book.chapters, `${name(row)}: no such chapter`);
    assert.ok(Number.isInteger(row.first) && row.first >= 1, name(row));
    assert.ok(Number.isInteger(row.last) && row.last >= row.first && row.last - row.first <= 2, `${name(row)}: one to three verses`);
    const own = Object.keys(row).filter((key) => !["month", "day", "feast"].includes(key));
    assert.deepEqual(own, ["book", "chapter", "first", "last"], name(row));
  }
});

test("no passage is used twice among the 370, nor any verse of one", () => {
  const seen = new Map();
  for (const row of all) {
    for (let verse = row.first; verse <= row.last; verse += 1) {
      const key = `${row.book} ${row.chapter}:${verse}`;
      assert.ok(!seen.has(key), `${key} is in ${seen.get(key)} and in ${name(row)}`);
      seen.set(key, name(row));
    }
  }
  assert.equal(all.length, 370);
});

test("Easter falls on the fifteen dates checked, 2026 to 2040, on the server and on the phone, and the two agree from 1900 to 2199", () => {
  for (const easter of EASTERS) {
    const year = Number(easter.slice(0, 4));
    assert.equal(server.easterSunday(year), easter);
    assert.equal(phoneDates.easterSunday(year), easter);
  }
  for (let year = 1900; year <= 2199; year += 1) {
    const easter = server.easterSunday(year);
    assert.equal(phoneDates.easterSunday(year), easter, String(year));
    assert.equal(new Date(Date.parse(easter)).getUTCDay(), 0, `${easter} is a Sunday`);
    assert.ok(easter.slice(5) >= "03-22" && easter.slice(5) <= "04-25", easter);
  }
});

test("the four movable days take their date's place in their year and nothing else, every day of 2026 to 2040", () => {
  const offsets = { palmSunday: -7, goodFriday: -2, easter: 0, pentecost: 49 };
  for (const easter of EASTERS) {
    const year = Number(easter.slice(0, 4));
    const moved = new Map(server.MOVABLE.map((row) => [plusDays(easter, offsets[row.feast]), placeOf(row)]));
    for (let date = `${year}-01-01`; Number(date.slice(0, 4)) === year; date = plusDays(date, 1)) {
      const fixed = server.VERSE_OF_DAY.find((row) => row.month === Number(date.slice(5, 7)) && row.day === Number(date.slice(8)));
      const expected = moved.get(date) ?? placeOf(fixed);
      assert.deepEqual(phoneDates.verseOfDayFor(date), expected, `the phone, ${date}`);
      assert.deepEqual(server.verseOfDayFor(date), expected, `the server, ${date}`);
    }
  }
  // 2027, as the prompt gives it: March 21, March 26 and May 16; and the day after Easter is its own again.
  const feast = (id) => placeOf(server.MOVABLE.find((row) => row.feast === id));
  assert.deepEqual(phoneDates.verseOfDayFor("2027-03-21"), feast("palmSunday"));
  assert.deepEqual(phoneDates.verseOfDayFor("2027-03-26"), feast("goodFriday"));
  assert.deepEqual(phoneDates.verseOfDayFor("2027-03-28"), feast("easter"));
  assert.deepEqual(phoneDates.verseOfDayFor("2027-05-16"), feast("pentecost"));
  assert.deepEqual(
    phoneDates.verseOfDayFor("2027-03-29"),
    placeOf(server.VERSE_OF_DAY.find((row) => row.month === 3 && row.day === 29)),
  );
});

test("the server knows the calendar's 370 passages and no other", () => {
  for (const row of all) assert.equal(server.isVerseOfDay(placeOf(row)), true, name(row));
  const [first] = all;
  for (const other of [
    { ...placeOf(first), last: first.last + 1 },
    { ...placeOf(first), first: first.first - 1 },
    { ...placeOf(first), chapter: first.chapter + 1 },
    { ...placeOf(first), book: "GEN" },
  ]) {
    assert.equal(server.isVerseOfDay(other), false, name(other));
  }
});

test("a date's day of the year chooses the picture's scene: 1 on January 1, 366 on the last day of a leap year", () => {
  assert.equal(phoneDates.dayOfYear("2027-01-01"), 1);
  assert.equal(phoneDates.dayOfYear("2027-03-01"), 60);
  assert.equal(phoneDates.dayOfYear("2028-03-01"), 61);
  assert.equal(phoneDates.dayOfYear("2027-12-31"), 365);
  assert.equal(phoneDates.dayOfYear("2028-12-31"), 366);
});

console.log(`${passed} of ${passed + failures.length} checks of the verse of the day's calendar pass`);
if (failures.length > 0) {
  console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
  process.exit(1);
}
