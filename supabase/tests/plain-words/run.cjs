// How GraceHush's words look (2026-12-28): src/utils/plainWords.ts takes the long dashes out of what the AI wrote and writes a range
// of verses with a short hyphen; the Bible's own words and a person's stay as they are. Pure, no network: a second. The function's
// answers and the phone's kept copies go through the same module (journal-data/run.cjs, "words").
//
//   node supabase/tests/plain-words/run.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { makeEnv } = require("../profile-sync/loader.cjs");

const env = makeEnv();
const { plainRange, plainSentence, plainMessage } = env.use("@/utils/plainWords");
const { toJournalEntry, toAffirmation, toScholarMessage } = env.use("@/data/mappers");
const { readPlanResponse } = env.use("@/utils/planFile");
const { passageReference } = env.use("@/utils/bible");
const { answerShareText } = env.use("@/utils/scholarRows");
const { copy } = env.use("@/constants/copy");
const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");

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

test("a range of verses or chapters has a short hyphen, with or without spaces around the dash; everything else in the reference stays", () => {
  for (const [before, after] of [
    ["Acts 11:19–30", "Acts 11:19-30"],
    ["Genesis 1–3 · Matthew 1:1–17", "Genesis 1-3 · Matthew 1:1-17"],
    ["Psalm 23:1 – 3", "Psalm 23:1-3"],
    ["1 Peter 5:6—7", "1 Peter 5:6-7"],
    ["John 3:16", "John 3:16"],
    ["Acts 11:19-30", "Acts 11:19-30"],
  ]) {
    assert.equal(plainRange(before), after);
  }
  assert.equal(passageReference("ACT", 11, 19, 30), "Acts 11:19-30");
  assert.equal(passageReference("PSA", 46, 10, 10), "Psalm 46:10");
});

test("a long dash in an AI's sentence becomes a comma; beside a mark, at a line's start or end, it goes; a line keeps its break", () => {
  for (const [before, after] of [
    ["He is near — closer than you think.", "He is near, closer than you think."],
    ["He is near—closer than you think.", "He is near, closer than you think."],
    ["Your worry – all of it – can rest here.", "Your worry, all of it, can rest here."],
    ["You came back. — And He was there.", "You came back. And He was there."],
    ["Rest now —", "Rest now"],
    ["— Rest now", "Rest now"],
    ["Rest now —\n\nHe stays.", "Rest now\n\nHe stays."],
    ["He stays.\n— always", "He stays.\nalways"],
    ["You are held (truly — always).", "You are held (truly, always)."],
    ["You are held — .", "You are held."],
    ["Read Acts 11:19–30 — slowly.", "Read Acts 11:19-30, slowly."],
    ["A well-loved, half-hour walk", "A well-loved, half-hour walk"],
    ["Nothing to change here.", "Nothing to change here."],
    ["", ""],
  ]) {
    assert.equal(plainSentence(before), after, JSON.stringify(before));
    assert.equal(plainSentence(after), after, "done twice it changes nothing more");
  }
});

test("words in quotation marks keep their dash, before and after one that goes", () => {
  assert.equal(
    plainSentence("He says it plainly — “The LORD is my light—whom shall I fear?” — and He means it."),
    "He says it plainly, “The LORD is my light—whom shall I fear?”, and He means it.",
  );
  assert.equal(plainSentence("“Come to Me—all of you.” Rest — that is enough."), "“Come to Me—all of you.” Rest, that is enough.");
});

const entryRow = {
  id: "e1",
  client_entry_id: "c1",
  input_type: "text",
  transcript: "I waited — and waited",
  dominant_emotion: "Weary",
  processing_status: "ready",
  created_at: "2026-12-28T09:00:00.000Z",
  updated_at: "2026-12-28T09:00:00.000Z",
  scripture_reference: "Philippians 4:6–7",
  scripture_text: "the stronghold of my life—\nwhom shall I dread?",
  scripture_verified: true,
  devotional_title: "Held — Not Forgotten",
  validation_line: "This is heavy — and you are not alone.",
  devotional_script: "He is near — closer than you think.\n\nRest — that is enough.",
  closing_prayer: "Lord — stay near.",
  is_active_prayer: true,
  prayer_title: "Mum — her surgery",
  prayer_summary: "Peace — for Mum",
};

test("an entry of the server's: the AI's words and the reference are plain; what the person said, the name they gave a prayer and the Bible's words are untouched", () => {
  const entry = toJournalEntry(entryRow);
  assert.deepEqual(
    [entry.devotional.title, entry.devotional.validation, entry.devotional.script, entry.devotional.closingPrayer, entry.prayer.summary],
    ["Held, Not Forgotten", "This is heavy, and you are not alone.", "He is near, closer than you think.\n\nRest, that is enough.", "Lord, stay near.", "Peace, for Mum"],
  );
  assert.deepEqual([entry.scripture.reference, entry.prayer.scriptureReference], ["Philippians 4:6-7", "Philippians 4:6-7"]);
  assert.deepEqual([entry.transcript, entry.prayer.title, entry.scripture.text], [entryRow.transcript, entryRow.prayer_title, entryRow.scripture_text]);
});

test("an affirmation: its two lines and its verse's reference are plain, the verse's words are the Bible's", () => {
  const item = toAffirmation({ id: "a1", entry_id: "e1", time_slot: "morning", position: 1, headline: "Held — today", affirmation_text: "I am held — today.", is_favorite: false, verse_reference: "Psalm 27:1–2", verse_text: "my salvation—\nwhom shall I fear?" });
  assert.deepEqual([item.headline, item.text, item.verse.reference, item.verse.text], ["Held, today", "I am held, today.", "Psalm 27:1-2", "my salvation—\nwhom shall I fear?"]);
});

test("Scholar's answer is plain, and the message it answers stays as the person wrote it; shared, a passage has its reference on a line of its own", () => {
  const row = (role, blocks) => ({ id: role, conversation_id: "c", role, reply_to: null, input_type: "text", status: "ready", error_code: null, is_heavy: false, created_at: "2026-12-28T09:00:00.000Z", content: { blocks } });
  const words = "Grace — a gift. See Ephesians 2:8–9.";
  const answer = toScholarMessage(row("scholar", [{ type: "text", text: words }, { type: "passage", reference: "Ephesians 2:8–9", text: "it is the gift of God—not by works", translation: "BSB" }]));
  assert.deepEqual([answer.blocks[0].text, answer.blocks[1].scripture.reference, answer.blocks[1].scripture.text], ["Grace, a gift. See Ephesians 2:8-9.", "Ephesians 2:8-9", "it is the gift of God—not by works"]);
  assert.equal(answerShareText(answer), "Grace, a gift. See Ephesians 2:8-9.\n\n“it is the gift of God—not by works”\nEphesians 2:8-9 (BSB)");
  const asked = toScholarMessage(row("user", [{ type: "text", text: words }]));
  assert.equal(asked.blocks[0].text, words);
  assert.equal(plainMessage(asked), asked);
});

test("a plan's file: its days and its readings are named with short hyphens", () => {
  const file = readPlanResponse({
    planId: "p", version: "v", totalDays: 1, eras: null,
    days: [{ day: 1, year: null, month: 1, dayOfMonth: 1, summary: null, era: null, secondSlot: "new_testament", oldTestament: "Genesis 1–3", second: "Matthew 1:1–17",
      readings: [{ slot: "old_testament", label: "Genesis 1–3", book: "GEN", chapter: 1, verses: null }, { slot: "new_testament", label: "Matthew 1:1–17", book: "MAT", chapter: 1, verses: [1, 17] }] }],
  });
  assert.deepEqual([file.days[0].oldTestament, file.days[0].second, ...file.days[0].readings.map((reading) => reading.label)], ["Genesis 1-3", "Matthew 1:1-17", "Genesis 1-3", "Matthew 1:1-17"]);
});

test("no long dash in any word of ours: copy.ts, its comments left out, and the lines it makes from a verse", () => {
  const code = fs.readFileSync(path.join(REPO, "src/constants/copy.ts"), "utf8").split(/\r?\n/).filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line));
  assert.deepEqual(code.filter((line) => /[\u2013\u2014]/.test(line)), []);
  assert.equal(copy.notifications.affirmationVerse("“I shall not want.”", "Psalm 23:1", "BSB"), "“I shall not want.” Psalm 23:1 BSB");
  assert.equal(copy.reflection.share.message("“I shall not want.”", "Psalm 23:1", "BSB"), "“I shall not want.”\nPsalm 23:1 (BSB)\n\nShared from GraceHush");
});

test("the app's name: Bible where the phone shows it, GraceHush for the project and in our own words", () => {
  const { expo } = JSON.parse(fs.readFileSync(path.join(REPO, "app.json"), "utf8"));
  const onPhone = expo.ios.infoPlist.CFBundleDisplayName;
  assert.deepEqual([onPhone, expo.name, copy.header.wordmark.grace + copy.header.wordmark.hush], ["Bible", "GraceHush", "GraceHush"]);
  assert.equal(copy.onboarding.rhythm.sample.app, onPhone, "the sample notification names the app as a real one will");
  assert.equal(copy.reading.notice.allowNotifications, "Allow notifications in Settings.", "Settings lists the app as Bible");
});

for (const failure of failures) console.log(`  FAIL ${failure}`);
console.log(`plain words: ${passed} of ${passed + failures.length} checks passed`);
if (failures.length > 0) process.exit(1);
