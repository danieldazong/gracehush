// The short plans' files (prompt 54): the 34 in reading-plans/ (git-ignored, at the repo root), over the Bible's own text in
// bible-text/ (git-ignored too, in all four translations). It holds every file to the rules a script can keep: the server
// serves it and the phone reads it, every verse is there, a day is long enough to be one and short enough to hear, a title is
// our own words, and what someone in a dark hour should not be handed is in no plan about what a person carries. What a passage
// says to someone who is being hurt, who wants to die, who blames themselves or who waits for something that may never come is
// the rule only reading keeps (docs/rules/pastoral-tone.md).
//
//   node --no-warnings supabase/tests/reading-plans/short.cjs        (a few seconds, no network, no device)
//   GRACEHUSH_REPO=<a copy of the repo>                              to run it against that copy
//
// The folder and the three catalogs are run.cjs's to check. This suite fails, and never skips, without the two folders.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { makeEnv } = require("../profile-sync/loader.cjs");

const repo = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const env = makeEnv();
const server = (module) => env.use(`../supabase/functions/${module}`);
const { PLAN_GROUPS, READING_PLANS, SHORT_PLANS } = env.use("@/constants/readingPlans");
const { BIBLE_BOOKS } = env.use("@/constants/bibleBooks");
const { copy } = env.use("@/constants/copy");
const { passageBlocks } = env.use("@/utils/planPassage");
const { readPlanResponse } = env.use("@/utils/planFile");
const { DENIED_PASSAGES } = server("process-entry/heavy");
const { parsePlanFile } = server("_shared/plans/validate");
const { readingVerses } = server("_shared/bible/audioScript");
const { cleanScripture } = server("_shared/tts/script");

const CODES = ["BSB", "KJV", "WEB", "ASV"];
// The devotional's voice reads about 14.7 characters a second (docs/build-log.md, prompt 46).
const CHARS_A_SECOND = 14.7;
// About 45 seconds: a day shorter than this is not a day.
const SHORTEST_DAY = 650;
const LONGEST_MINUTES = 10;
// Seven more that someone who wants to die could hear as an invitation: kept out of the plans on what people carry and of Psalms
// for hard days, beside DENIED_PASSAGES, which is the app's one list.
const SEVEN = [
  { book: "ROM", chapter: 8, from: 38, to: 39 },
  { book: "JHN", chapter: 11, from: 25, to: 26 },
  { book: "1CO", chapter: 15, from: 20, to: 20 },
  { book: "2CO", chapter: 4, from: 17, to: 18 },
  { book: "PSA", chapter: 4, from: 8, to: 8 },
  { book: "PSA", chapter: 127, from: 2, to: 2 },
  { book: "PSA", chapter: 116, from: 7, to: 7 },
];
const HARD_DAYS = "short-28";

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

// ------------------------------------------------------------------ what is read
const planFile = (id) => JSON.parse(fs.readFileSync(path.join(repo, "reading-plans", `${id}.json`), "utf8"));
const books = new Map(BIBLE_BOOKS.map((book) => [book.id, book]));
const chapters = new Map();
function chapterBlocks(code, book, chapter) {
  const key = `${code}-${book}`;
  if (!chapters.has(key)) chapters.set(key, JSON.parse(fs.readFileSync(path.join(repo, "bible-text", `${key}.json`), "utf8")).chapters);
  return chapters.get(key)[chapter - 1].blocks;
}
const versesOf = (code, book, chapter) =>
  new Map(chapterBlocks(code, book, chapter).filter((block) => block.type === "verse").map((block) => [block.number, block.text.replace(/\s+/g, " ").trim()]));

const plans = SHORT_PLANS.map((info) => ({ info, words: copy.reading.find.plans[info.id], file: planFile(info.id) }));
const everyReading = plans.flatMap(({ info, file }) =>
  file.days.flatMap((day) => day.readings.map((reading) => ({ info, day, reading, where: `${info.id} day ${day.day}, ${reading.label}` }))),
);
const lead = planFile("traditional-order");
const leadBooks = new Map(lead.books.map((book) => [book.code, book]));

// The faults of one rule over many places, the first dozen shown.
function none(faults) {
  assert.deepEqual(faults.slice(0, 12), [], `${faults.length} fault(s)`);
}

// ------------------------------------------------------------------ the list
test("34 short plans, short-01 to short-34 in order, 3 to 40 days, each in a group of Find's; a season exactly for the seasons' plans, one plan each", () => {
  assert.deepEqual(SHORT_PLANS.map((plan) => plan.id), Array.from({ length: 34 }, (_, index) => `short-${String(index + 1).padStart(2, "0")}`));
  assert.equal(SHORT_PLANS.reduce((sum, plan) => sum + plan.totalDays, 0), 293, "days in all");
  for (const plan of SHORT_PLANS) {
    assert.ok(plan.totalDays >= 3 && plan.totalDays <= 40, plan.id);
    assert.equal(plan.season !== null, plan.group === "seasons", `${plan.id}: its season`);
  }
  // Listed group by group, so Find's sections and the ids run the same way.
  const groups = SHORT_PLANS.map((plan) => PLAN_GROUPS.indexOf(plan.group));
  assert.deepEqual(groups, [...groups].sort((a, b) => a - b));
  assert.deepEqual(SHORT_PLANS.flatMap((plan) => plan.season ?? []).sort(), ["advent", "christmas", "easter", "holy_week", "lent", "new_year"]);
});

test("the words of a plan are plain: a title of its own, one or two whole sentences, curly quotes, no emoji, nothing that hangs on the time of day", () => {
  const titles = new Set(plans.map(({ words }) => words.title));
  assert.equal(titles.size, 34);
  const faults = [];
  for (const { info, words, file } of plans) {
    if (!/^[A-Z].*[.]$/.test(words.body) || words.body.length > 110) faults.push(`${info.id}: its sentence`);
    for (const text of [words.title, words.body, ...file.days.map((day) => day.summary)]) {
      if (/['"]/.test(text) || /\p{Extended_Pictographic}/u.test(text)) faults.push(`${info.id}: "${text}"`);
      if (/\b(this (morning|afternoon|evening)|tonight|tomorrow|yesterday|good (morning|evening|night)|bedtime|(monday|tuesday|wednesday|thursday|saturday))\b/i.test(text)) {
        faults.push(`${info.id}: "${text}" hangs on a time or a weekday`);
      }
    }
  }
  none(faults);
});

// ------------------------------------------------------------------ the files
test("every file is served by the server's own check, and the phone reads what it answers", () => {
  const faults = [];
  for (const { info, words, file } of plans) {
    if (file.plan_id !== info.id || file.title !== words.title || file.total_days !== info.totalDays) faults.push(`${info.id}: its name, title or days`);
    const checked = parsePlanFile(file, { kind: "short", id: info.id, title: words.title, totalDays: info.totalDays });
    if (!checked.ok) {
      faults.push(`${info.id}: the server refuses it (${checked.reason})`);
      continue;
    }
    const answer = { planId: info.id, version: "0123456789abcdef", ...checked.plan };
    const read = readPlanResponse(JSON.parse(JSON.stringify(answer)));
    if (read === null) faults.push(`${info.id}: the phone refuses it`);
    // The phone shows a range of verses with a short hyphen (src/utils/plainWords.ts).
    else assert.deepEqual(read, JSON.parse(JSON.stringify(answer).replace(/(\d)–(?=\d)/g, "$1-")), info.id);
  }
  none(faults);
});

test("a day has one to three readings and a title of its own; its labels, slots and verse counts are the script's, from the app's books and the lead's file", () => {
  const faults = [];
  for (const { info, file } of plans) {
    const titles = new Set(file.days.map((day) => day.summary));
    if (titles.size !== file.days.length) faults.push(`${info.id}: a title twice`);
    for (const day of file.days) {
      if (Object.keys(day).join() !== "day,summary,readings") faults.push(`${info.id} day ${day.day}: ${Object.keys(day).join()}`);
      if (day.readings.length < 1 || day.readings.length > 3) faults.push(`${info.id} day ${day.day}: ${day.readings.length} readings`);
    }
    const read = new Set(file.days.flatMap((day) => day.readings.map((reading) => reading.book)));
    assert.deepEqual(file.books, lead.books.filter((book) => read.has(book.code)), `${info.id}: the books it reads, as the lead's file counts them`);
    assert.deepEqual(Object.keys(file), ["schema_version", "plan_id", "title", "total_days", "books", "days"], info.id);
  }
  for (const { reading, where } of everyReading) {
    const book = books.get(reading.book);
    const [first, last] = reading.verses ?? [];
    const name = book.id === "PSA" ? "Psalm" : book.name;
    const label = `${name} ${reading.chapter}${reading.verses ? `:${first}${first === last ? "" : `–${last}`}` : ""}`;
    if (reading.label !== label) faults.push(`${where}: not "${label}"`);
    if (reading.slot !== (book.testament === "old" ? "old_testament" : "new_testament")) faults.push(`${where}: ${reading.slot}`);
  }
  none(faults);
});

test("every verse a day asks for has text in all four translations, and a range begins and ends with a sentence (Selah may follow)", () => {
  const faults = [];
  for (const { reading, where } of everyReading) {
    for (const code of CODES) {
      const verses = versesOf(code, reading.book, reading.chapter);
      if (reading.verses === null || reading.verses === undefined) {
        if (verses.size === 0) faults.push(`${where}: no text in the ${code}`);
        continue;
      }
      const [first, last] = reading.verses;
      for (let verse = first; verse <= last; verse += 1) if (!verses.get(verse)) faults.push(`${where}: verse ${verse} has no text in the ${code}`);
      if (code !== "BSB") continue;
      if (!/^[“‘"'(]*[A-Z]/.test(verses.get(first) ?? "")) faults.push(`${where}: begins inside a sentence`);
      if (!/[.!?][”’"')]*$/.test((verses.get(last) ?? "").replace(/ Selah$/, ""))) faults.push(`${where}: ends inside a sentence`);
    }
  }
  none(faults);
});

// Each day's characters in its longest translation.
function dayLengths({ file }) {
  return file.days.map((day) =>
    Math.max(
      ...CODES.map((code) =>
        day.readings.reduce((sum, { book, chapter, verses }) => {
          const [first, last] = verses ?? [1, Infinity];
          return sum + [...versesOf(code, book, chapter)].reduce((total, [number, text]) => total + (number >= first && number <= last ? text.length + 1 : 0), 0);
        }, 0),
      ),
    ),
  );
}

test("a day is long enough to be one (650 characters, about 45 seconds) and short enough to hear (10 minutes); the minutes in the catalog are what an average day measures", () => {
  const faults = [];
  for (const plan of plans) {
    const lengths = dayLengths(plan);
    lengths.forEach((length, index) => {
      if (length < SHORTEST_DAY) faults.push(`${plan.info.id} day ${index + 1}: only ${length} characters`);
      if (length / CHARS_A_SECOND / 60 > LONGEST_MINUTES) faults.push(`${plan.info.id} day ${index + 1}: ${(length / CHARS_A_SECOND / 60).toFixed(1)} minutes`);
    });
    const average = lengths.reduce((sum, length) => sum + length / CHARS_A_SECOND / 60, 0) / lengths.length;
    const minutes = Math.max(1, Math.round(average));
    if (plan.info.minutes !== minutes) faults.push(`${plan.info.id}: the catalog says ${plan.info.minutes} minutes, the files measure ${minutes}`);
  }
  none(faults);
});

test("no passage is read twice in one plan", () => {
  const faults = [];
  for (const { info, file } of plans) {
    const labels = file.days.flatMap((day) => day.readings.map((reading) => reading.label));
    for (const label of new Set(labels)) if (labels.indexOf(label) !== labels.lastIndexOf(label)) faults.push(`${info.id}: ${label}`);
  }
  none(faults);
});

const plain = (text) => text.toLowerCase().replace(/[’‘']/g, "'").replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();

test("a day's title is our own words: one of three words or more never stands in that day's passages, in any translation", () => {
  const faults = [];
  for (const { day, reading, where } of everyReading) {
    const title = plain(day.summary);
    if (title.split(" ").length < 3) continue;
    const [first, last] = reading.verses ?? [1, Infinity];
    for (const code of CODES) {
      const text = [...versesOf(code, reading.book, reading.chapter)].filter(([number]) => number >= first && number <= last).map(([, words]) => words).join(" ");
      if (` ${plain(text)} `.includes(` ${title} `)) faults.push(`${where}: "${day.summary}" is the ${code}'s`);
    }
  }
  none(faults);
});

// ------------------------------------------------------------------ what a heavy heart is not handed
const meets = ({ book, chapter, verses }, range) => {
  if (range.book !== book || range.chapter !== chapter) return false;
  if (range.from === undefined || verses === undefined || verses === null) return true;
  return verses[0] <= (range.to ?? range.from) && verses[1] >= range.from;
};

test("the plans on what people carry, and Psalms for hard days, hold no passage kept from a heavy moment and none of the seven someone who wants to die could hear as an invitation", () => {
  assert.ok(DENIED_PASSAGES.length >= 68, `${DENIED_PASSAGES.length} denied passages were read`);
  const carried = everyReading.filter(({ info }) => info.group === "feelings" || info.id === HARD_DAYS);
  assert.equal(copy.reading.find.plans[HARD_DAYS].title, "Psalms for hard days");
  assert.equal(new Set(carried.map(({ info }) => info.id)).size, 11);
  none(carried.filter(({ reading }) => [...DENIED_PASSAGES, ...SEVEN].some((range) => meets(reading, range))).map(({ where }) => where));
});

test("in the other plans such a passage stands only where the whole book is read", () => {
  const others = everyReading.filter(({ info }) => info.group !== "feelings" && info.id !== HARD_DAYS);
  none(
    others
      .filter(({ info, reading }) => !(info.group === "books" && !reading.verses) && DENIED_PASSAGES.some((range) => meets(reading, range)))
      .map(({ where }) => where),
  );
});

// ------------------------------------------------------------------ Romans 14 in the World English Bible (step 10)
test("Romans 14: the phone shows and the server reads the same verses of every part the plans read, to the chapter's end in the World English Bible", () => {
  const parts = READING_PLANS.flatMap((info) => planFile(info.id).days.flatMap((day) => day.readings.filter((reading) => reading.book === "ROM" && reading.chapter === 14).map((reading) => reading.verses ?? null)));
  const ranges = [...new Set(parts.filter((part) => part !== null).map((part) => part.join("-")))];
  assert.ok(ranges.some((range) => range.endsWith("-23")), "a plan reads it in parts");
  for (const code of CODES) {
    const blocks = chapterBlocks(code, "ROM", 14);
    for (const verses of [null, ...ranges.map((range) => range.split("-").map(Number))]) {
      const place = { book: "ROM", chapter: 14, verses };
      const shown = passageBlocks(blocks, place).filter((block) => block.type === "verse");
      const heard = readingVerses(blocks, place);
      assert.deepEqual(heard, shown.map((block) => cleanScripture(block.text)), `${code} ${verses}`);
      const last = verses === null || verses[1] === 23 ? (code === "WEB" ? 26 : 23) : verses[1];
      assert.equal(shown.at(-1).number, last, `${code} ${verses} ends at verse ${last}`);
    }
  }
});

test("it is the only chapter of the four translations that goes on past the last verse the plans count", () => {
  const longer = [];
  for (const code of CODES) {
    for (const book of BIBLE_BOOKS) {
      for (let chapter = 1; chapter <= book.chapters; chapter += 1) {
        const last = Math.max(...versesOf(code, book.id, chapter).keys());
        if (last > leadBooks.get(book.id).verses[chapter - 1]) longer.push(`${code} ${book.id} ${chapter}`);
      }
    }
  }
  // A chapter read whole is shown whole. Only one read in parts, whose last part names the last verse the plans count, could
  // leave the rest out.
  const inParts = new Set(
    READING_PLANS.flatMap((info) => planFile(info.id).days.flatMap((day) => day.readings.filter((reading) => reading.verses !== undefined).map((reading) => `${reading.book} ${reading.chapter}`))),
  );
  assert.deepEqual(longer.filter((place) => inParts.has(place.slice(4))), ["WEB ROM 14"]);
});

// ------------------------------------------------------------------ report
for (const failure of failures) console.log(`  FAIL ${failure}`);
console.log(`short plans: ${passed} of ${passed + failures.length} checks passed`);
if (failures.length > 0) process.exit(1);
