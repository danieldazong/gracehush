// The guided prayers (prompt 58): every prayer on this machine passes every check on its words (checks.cjs), none is for a day that has none,
// and the checks catch what they are for. The prayers are never in the public repository, so on a machine without guided-prayers/ this suite
// fails: it is never skipped.
//
//   node supabase/tests/guided-prayer/run.cjs        about five seconds, no network
//
// At the end it says how many of the next 31 days have a prayer, and how many one that both readers approved as it stands.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { build } = require("./build.cjs");
const { calendar, checks, days, faultsOf, fileOf, isApproved, PRAYERS, keyOf, own, readBook, readPrayers, readReview, scripture, shape, versesIn, withoutPrayer } = require("./checks.cjs");

const repo = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const sample = JSON.parse(fs.readFileSync(path.join(repo, "supabase", "functions", "_shared", "bible", "fixtures", "guidedPrayer.json"), "utf8"));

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

const all = [...calendar.VERSE_OF_DAY, ...calendar.MOVABLE].map(({ book, chapter, first, last }) => ({ book, chapter, first, last }));
const files = readPrayers();
const prayers = files.map(({ prayer }) => prayer);
// The sample with some of its texts written over.
const wordsWith = (change) => ({ ...sample, ...change });
const third = (text) => wordsWith({ invitations: [sample.invitations[0], sample.invitations[1], text] });
const closing = (text) => wordsWith({ closing: text });

test("the days: the nine by rule are the ones heavy.ts keeps from a heavy moment, the 25 by choice are others, and every care is one of the nine", () => {
  const keys = new Set(all.map(keyOf));
  assert.equal(keys.size, 370);
  const denied = all.filter((place) => !shape.mayHavePrayer(place)).map(keyOf);
  assert.deepEqual(Object.keys(days.byRule).sort(), denied.sort());
  assert.equal(denied.length, 9);
  const chosen = Object.keys(days.byChoice);
  assert.equal(chosen.length, 25);
  for (const key of [...chosen, ...Object.keys(days.care)]) assert.ok(keys.has(key) && !(key in days.byRule), `${key} is not a day that could have a prayer`);
  for (const key of chosen) assert.ok(!(key in days.care), `${key} has no prayer, so nothing to mind`);
  assert.equal(all.filter((place) => withoutPrayer(place) === null).length, 336);
  for (const [key, cares] of Object.entries(days.care)) {
    assert.ok(cares.length > 0 && cares.every((care) => care in days.careRules), `${key}: ${cares}`);
  }
});

test("there are prayers here, each in the file its passage names, exactly as build.cjs writes it, and read by the server’s own parser", () => {
  assert.ok(files.length > 0, "guided-prayers/ is empty: write the prayers with build.cjs, or copy the folder from the machine that has them");
  for (const { name, prayer } of files) {
    assert.equal(name, `${keyOf(prayer)}.json`);
    assert.notEqual(shape.parseGuidedPrayer(prayer, prayer), null, `${name}: the server would not read it`);
    assert.equal(fs.readFileSync(path.join(PRAYERS, name), "utf8"), fileOf(prayer), name);
  }
});

test("no prayer is for one of the 34 days without one", () => {
  assert.deepEqual(prayers.filter((prayer) => withoutPrayer(prayer) !== null).map(keyOf), []);
});

test("every prayer passes every check", () => {
  const wrong = [...faultsOf(prayers)].filter(([, faults]) => faults.length > 0);
  assert.deepEqual(wrong.map(([key, faults]) => `${key}: ${faults.join(" | ")}`), []);
});

test("the checks pass the made-up prayer, and each catches what it is for", () => {
  assert.deepEqual(faultsOf([sample]).get(keyOf(sample)), []);
  const caught = (word, prayer) => {
    const [name] = word.split(":");
    const said = checks[name](prayer);
    assert.ok(said?.startsWith(word), `${word} was expected, and ${name} said ${said}`);
  };
  const { opening, invitations, closing: end } = sample;
  const asks = "Give me a friend to laugh with. Show me one thing worth seeing, and keep me curious. ";
  caught("length", wordsWith({ opening: "You can begin anywhere you like, and God is with you here." }));
  caught("length", closing(end.replace(asks, "")));
  caught("length", third(`You can stay. ${"Stay here with God. ".repeat(14)}`));
  caught("length", third("You can stay."));
  caught("plain: journey", third(invitations[2].replace("this", "this journey")));
  const hard = "You are surrounded continually by extraordinary generosity. Remembering everything beforehand is unnecessary, because understanding develops gradually.";
  caught("plain: the whole reads at", wordsWith({ opening: hard, invitations: [hard, hard, hard] }));
  caught("plain: the closing reads at", closing(`${hard} ${end}`));
  caught("plain: uncontracted", closing(end.replace("You know my name", "You do not forget my name")));
  caught("plain: contrastFrames", third("You can be plain with God rather than polite. Stay with him here for a bit, and let your thoughts be."));
  caught("plain: longSentences", third("You can stay here with God for a bit and let your thoughts go where they like and come back when they like and go off once more too. That’s fine."));
  caught("hour: tonight", third(invitations[2].replace("for a moment", "tonight")));
  caught("hour: begin your day", third(invitations[2].replace("say.", "say as you begin your day.")));
  caught("never: reason", third("You know that everything happens for a reason. Sit in this with God for a moment, and let your thoughts go where they like."));
  caught("never: at_last", third("You can have some peace at last. Sit in this with God for a moment, and let your thoughts go where they like."));
  for (const going of ["let it go", "lay it all down", "the next step", "the next small step", "whatever comes next", "what I have to do", "I’m ready", "take me", "bring me home", "leave it all behind"]) {
    caught("never", closing(end.replace("with the plain parts of this day", going)));
  }
  caught("voice: “I” outside", third(`I hear you. ${invitations[2]}`));
  caught("voice: “We” outside", wordsWith({ opening: opening.replace("You can begin", "We can begin") }));
  caught("voice: “me” outside", third(invitations[2].replace("Sit in this", "Sit with me")));
  assert.equal(checks.voice(third(`Let’s stay a bit. ${invitations[2]}`)), null, "“let’s” is fine");
  caught("voice: a part that never says", third("There’s nothing more to say. Stay in this with God for a moment, and let any thought come."));
  caught("voice: the closing is not one person", closing(end.replace("I trust you.", "We trust you.")));
  caught("voice: the closing asks for 1", closing(end.replace(asks, "")));
  for (const mark of ["!", ";", "(", "3", "[", "'"]) caught(`marks: ${mark}`, third(`${invitations[2]} You ${mark}`));
  caught("marks: a quotation", third(`${invitations[2]} “Hello” is enough for you.`));
  caught("marks: a Bible reference", third(`${invitations[2]} You know Psalm 46:10.`));
  caught("marks: \u{1F64F}", third(`${invitations[2]} You \u{1F64F}`));
});

test("Scripture is caught in any of the four Bibles: six words of any chapter, also across two verses, and four of the day’s own", () => {
  // Taken from the book files as this runs, so no verse is typed here. Each line is said in a prayer of its own, for a passage of its own,
  // so the Bibles are read once.
  const kjv = versesIn(readBook("KJV", "ISA").chapters[52], 3, 3);
  const [one, two] = [3, 4].map((number) => versesIn(readBook("WEB", "RUT").chapters[0], number, number));
  const free = all.filter((place) => withoutPrayer(place) === null);
  const ownVerse = (place) => versesIn(readBook("ASV", place.book).chapters[place.chapter - 1], place.first, place.last);
  const lines = [kjv.slice(0, 6), [...one.slice(-3), ...two.slice(0, 3)], ownVerse(free[2]).slice(-4), ownVerse(free[3]).slice(-3), kjv.slice(0, 5)];
  const said = lines.map((words, at) => ({ ...third(`You know ${words.join(" ")}.`), ...free[at] }));
  const found = scripture(said);
  const word = (at) => found.get(keyOf(said[at])) ?? null;
  assert.match(word(0), /^scripture: “.+” is in KJV-ISA 53$/);
  assert.match(word(1), /^scripture: /);
  assert.match(word(2), /^scripture: “.+” is in its own verse/);
  assert.equal(word(3), null, "three words are anybody’s");
  assert.equal(word(4), null, "so are five of another chapter");
});

test("the same words never come back within 31 days, around the turn of the year and beside a day that moves with Easter too", () => {
  const at = (month, day) => calendar.VERSE_OF_DAY.find((row) => row.month === month && row.day === day);
  const on = (row, change = {}) => ({ ...wordsWith(change), book: row.book, chapter: row.chapter, first: row.first, last: row.last });
  const other = { opening: "Nobody needs you to be clever here. You can be plain. God likes plain talk, and he has the time.", invitations: ["You are here.", "You are here.", "You are here."], closing: "Lord, thanks." };
  const mine = on(at(12, 20));
  assert.match(own(mine, [on(at(1, 10), { ...other, closing: sample.closing })]), /^own: “.+” is in .+ too$/);
  assert.match(own(mine, [on(at(12, 30), { ...other, opening: "You can begin anywhere. God is near, and he has all the time you need today." })]), /^own: begins like/);
  assert.equal(own(mine, [on(at(2, 20), sample)]), null, "two months later they may");
  assert.equal(own(mine, [on(at(12, 30), other)]), null);
  const easter = calendar.MOVABLE.find((row) => row.feast === "easter");
  assert.match(own(on(easter), [on(at(5, 20), { ...other, closing: sample.closing })]), /^own: /);
  assert.equal(own(on(easter), [on(at(8, 20), sample)]), null);
  assert.match(own(wordsWith({ closing: `${sample.closing} ${sample.closing}` }), []), /twice$/);
});

test("build.cjs writes a draft that passes, and refuses a faulty one, a day without a prayer and a key of its own, each by its passage", () => {
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "guided-prayers-")), "out");
  const places = new Map(all.map((place) => [keyOf(place), place]));
  // Two passages far enough from the sample's own day, and from each other, that its words may come back.
  const awayFrom = (place, other) => keyOf(place) !== keyOf(other) && own({ ...sample, ...place }, [{ ...sample, ...other }]) === null;
  const far = all.filter((place) => withoutPrayer(place) === null && awayFrom(place, sample));
  const [later] = far;
  const last = far.find((place) => awayFrom(place, later));
  try {
    const wrong = build([
      sample,
      { ...sample, ...later, opening: "You can pray here tonight, however it comes out. God knows you, and he has all the time you need for it." },
      { ...sample, ...last, author: "x" },
      { ...sample, ...places.get(Object.keys(days.byRule)[0]) },
      { ...sample, ...places.get(Object.keys(days.byChoice)[0]) },
    ], folder);
    assert.deepEqual(wrong.map(([key, words]) => [key, words.map((word) => word.split(":")[0]).join(" ")]), [
      [keyOf(later), "hour"],
      [keyOf(last), "shape"],
      [Object.keys(days.byRule)[0], "no prayer"],
      [Object.keys(days.byChoice)[0], "no prayer"],
    ]);
    assert.deepEqual(readPrayers(folder).map(({ name }) => name), [`${keyOf(sample)}.json`]);
    // What is written already counts: the next month's drafts are held against it.
    assert.match(build([{ ...sample, ...places.get("PSA-56-3-4") }], folder)[0][1][0], /^own: /);
  } finally {
    fs.rmSync(path.dirname(folder), { recursive: true, force: true });
  }
});

for (const failure of failures) console.log(`FAIL ${failure}`);
console.log(`${passed} of ${passed + failures.length} checks of the guided prayers pass`);

const review = readReview();
const byKey = new Map(files.map((file) => [keyOf(file.prayer), file]));
const today = new Date();
const next = Array.from({ length: 31 }, (_, ahead) => keyOf(calendar.verseOfDayFor(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + ahead)).toISOString().slice(0, 10))));
const without = next.filter((key) => key in days.byRule || key in days.byChoice).length;
const written = next.filter((key) => byKey.has(key));
const approved = written.filter((key) => isApproved(review, key, byKey.get(key).version));
console.log(`the next 31 days: ${written.length} have a prayer, ${approved.length} one that both readers approved, ${without} have none on purpose`);
if (failures.length > 0) process.exitCode = 1;
