// The checks on the words of a guided prayer (prompt 58, Decision 5), as code. Everyone hears the same prayer, also someone in the darkest
// hour, so none reaches a bucket without passing every one of them (build.cjs writes the files, run.cjs holds them). They are the first
// of four gates and not enough by themselves: each prayer is then read in full by the one who wrote it, by a second reader, and by a
// pastor and a counsellor (docs/rules/pastoral-tone.md, "The guided prayers").
//
// Each check answers null, or the word of what is wrong with a few words on where. The rules are the server's own (process-entry/tone.ts,
// _shared/bible/guidedPrayer.ts), read from their TypeScript, so a prayer is held to what a reflection is held to.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const repo = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const ts = require(path.join(repo, "node_modules", "typescript"));
const functions = path.join(repo, "supabase", "functions");
const PRAYERS = path.join(repo, "guided-prayers");
const BIBLE = path.join(repo, "bible-text");
const TRANSLATIONS = ["BSB", "KJV", "WEB", "ASV"];

const loaded = new Map();
function load(file) {
  if (loaded.has(file)) return loaded.get(file).exports;
  const module = { exports: {} };
  loaded.set(file, module);
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const from = (name) => load(path.resolve(path.dirname(file), name));
  new Function("exports", "module", "require", outputText)(module.exports, module, from);
  return module.exports;
}
const tone = load(path.join(functions, "process-entry", "tone.ts"));
const shape = load(path.join(functions, "_shared", "bible", "guidedPrayer.ts"));
const calendar = load(path.join(functions, "_shared", "bible", "verseOfDay.ts"));
const days = JSON.parse(fs.readFileSync(path.join(__dirname, "days.json"), "utf8"));

const keyOf = ({ book, chapter, first, last }) => `${book}-${chapter}-${first}-${last}`;
const ledTexts = (prayer) => [prayer.opening, ...prayer.invitations];
const ownTexts = (prayer) => [...ledTexts(prayer), prayer.closing];
const wordsOf = (text) => text.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];

// The highest grade a prayer reads at: a nine-year-old follows it the first time.
const MAX_GRADE = 5;
// Words of going. They sound kind, and someone in the darkest hour can hear leave to go: four of the review's eight trial prayers had one.
const GOING =
  /\b(?:let(?:ting)?\s+(?:(?:it|this|that|them|everything)\s+)?(?:all\s+)?go|(?:lay|set|put)(?:ting|ing)?\s+(?:it|this|that|them|everything)\s+(?:all\s+)?down|take\s+(?:me|my\s+life)|bring\s+me\s+home|(?:i['’]m|i\s+am|you['’]re|you\s+are)\s+ready|next\s+(?:right\s+|small\s+|little\s+)?(?:step|thing)|what(?:ever)?\s+(?:comes|happens)(?:\s+next)?|what(?:ever)?(?:['’]s|\s+is)\s+next|what(?:ever)?\s+(?:i|you)\s+have\s+to\s+do|leav(?:e|ing)\s+(?:it|this|that|everything)\s+(?:all\s+)?behind|goodbye)\b/i;
// The one who leads the prayer is nobody: no "I", no "we" and no app speaks outside the closing.
const FIRST_PERSON = /\b(?:I|[Mm]e|[Mm]y|[Mm]ine|[Ww]e|[Uu]s|[Oo]urs?)\b/;
const YOU = /\byou(?:r|rs|rself)?\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;

const checks = {
  length(prayer) {
    return shape.rightLengths(prayer) ? null : `length: ${ownTexts(prayer).map((text) => `${shape.countWords(text)} words in ${shape.sentencesOf(text).length}`).join(", ")}; ${shape.countWords(ownTexts(prayer).join(" "))} words, ${shape.prayerTexts(prayer).join("").length} characters`;
  },
  plain(prayer) {
    const texts = ownTexts(prayer);
    const hard = tone.avoidedWords(texts, "");
    if (hard.length > 0) return `plain: ${hard.join(", ")}`;
    for (const [name, text] of [["the whole", texts.join("\n")], ["the closing", prayer.closing]]) {
      const grade = tone.readingGrade(text);
      if (grade > MAX_GRADE) return `plain: ${name} reads at ${grade.toFixed(1)}`;
    }
    // The measures look at a devotional and a prayer; every text is measured as both, so none is passed over.
    const measured = tone.styleMeasures({ title: "x", devotional: texts.join("\n\n"), closingPrayer: prayer.closing, affirmations: [] });
    for (const name of ["uncontracted", "contrastFrames", "longSentences"]) if (measured[name] > 0) return `plain: ${name}`;
    return null;
  },
  hour(prayer) {
    const found = tone.timeWords(ownTexts(prayer), "");
    return found.length === 0 ? null : `hour: ${found.join(", ")}`;
  },
  never(prayer) {
    for (const text of ownTexts(prayer)) {
      const id = tone.firstNeverSay(text) ?? tone.firstHeavyNeverSay(text) ?? text.match(GOING)?.[0] ?? null;
      if (id !== null) return `never: ${id}`;
    }
    return null;
  },
  voice(prayer) {
    const spoken = ledTexts(prayer).map((text) => text.match(FIRST_PERSON)?.[0]).find(Boolean);
    if (spoken !== undefined) return `voice: “${spoken}” outside the closing`;
    if (!ledTexts(prayer).every((text) => YOU.test(text))) return "voice: a part that never says “you”";
    if (tone.prayerVoice(prayer.closing, "") !== "i") return "voice: the closing is not one person’s prayer";
    const asked = tone.prayerPetitions(prayer.closing);
    return asked >= 2 && asked <= 4 ? null : `voice: the closing asks for ${asked} things`;
  },
  marks(prayer) {
    const text = ownTexts(prayer).join("\n");
    if (tone.hasQuotation(text)) return "marks: a quotation";
    if (tone.hasVerseReference(text)) return "marks: a Bible reference";
    const found = text.match(/[0-9()[\]{}<>;!*_#/'`]/)?.[0] ?? text.match(EMOJI)?.[0];
    return found === undefined ? null : `marks: ${found}`;
  },
};

// Six words in a row that stand in any chapter of the four Bibles, or four of the day's own verse: Scripture is read, never written into
// our words. Six, because that gave no false alarm on 234 texts of the app's own writer that quote nothing, and five gave thirty. The Bibles
// are read once, for all the prayers together. Answers a map from a prayer's key to the word.
const BIBLE_RUN = 6;
const VERSE_RUN = 4;
const runsOf = (words, length) => Array.from({ length: Math.max(0, words.length - length + 1) }, (_, at) => words.slice(at, at + length).join(" "));
const versesIn = (chapter, first = 1, last = Infinity) => wordsOf(chapter.blocks.filter((block) => block.type === "verse" && block.number >= first && block.number <= last).map((block) => block.text).join(" "));
const readBook = (translation, book) => JSON.parse(fs.readFileSync(path.join(BIBLE, `${translation}-${book}.json`), "utf8"));

// Every chapter of the four Bibles as its words, read at the first use and kept: [the book's file, the chapter, the words].
let chapters = null;
function bibleChapters() {
  if (chapters !== null) return chapters;
  const files = fs.readdirSync(BIBLE).filter((name) => TRANSLATIONS.some((translation) => name.startsWith(`${translation}-`)));
  if (files.length !== TRANSLATIONS.length * 66) throw new Error(`bible-text/ holds ${files.length} books, not 264`);
  chapters = files.flatMap((name) =>
    JSON.parse(fs.readFileSync(path.join(BIBLE, name), "utf8")).chapters.map((chapter) => [name.slice(0, -5), chapter.chapter, versesIn(chapter)])
  );
  return chapters;
}

function scripture(prayers) {
  const faults = new Map();
  const say = (key, word) => { if (!faults.has(key)) faults.set(key, `scripture: ${word}`); };
  // Which prayers hold a run, and the words a run can begin with: most of the Bible is passed over at its first word.
  const runs = new Map();
  for (const prayer of prayers) {
    for (const text of ownTexts(prayer)) {
      for (const run of runsOf(wordsOf(text), BIBLE_RUN)) runs.set(run, [...(runs.get(run) ?? []), keyOf(prayer)]);
    }
    const own = new Set(ownTexts(prayer).flatMap((text) => runsOf(wordsOf(text), VERSE_RUN)));
    for (const translation of TRANSLATIONS) {
      const verse = versesIn(readBook(translation, prayer.book).chapters[prayer.chapter - 1], prayer.first, prayer.last);
      const same = runsOf(verse, VERSE_RUN).find((run) => own.has(run));
      if (same !== undefined) say(keyOf(prayer), `“${same}” is in its own verse (${translation})`);
    }
  }
  const starts = new Set([...runs.keys()].map((run) => run.slice(0, run.indexOf(" "))));
  for (const [name, chapter, words] of bibleChapters()) {
    for (let at = 0; at + BIBLE_RUN <= words.length; at += 1) {
      if (!starts.has(words[at])) continue;
      const run = words.slice(at, at + BIBLE_RUN).join(" ");
      for (const key of runs.get(run) ?? []) say(key, `“${run}” is in ${name} ${chapter}`);
    }
  }
  return faults;
}

// The days of fifteen years a passage can fall on, as days of the year: a passage that moves with Easter has many.
const dates = new Map();
for (let year = 2026; year <= 2040; year += 1) {
  for (let time = Date.UTC(year, 0, 1); time < Date.UTC(year + 1, 0, 1); time += 86_400_000) {
    const key = keyOf(calendar.verseOfDayFor(new Date(time).toISOString().slice(0, 10)));
    const day = Math.round((time - Date.UTC(year, 0, 1)) / 86_400_000);
    dates.set(key, (dates.get(key) ?? new Set()).add(day));
  }
}
const MONTH = 30;
const apart = (a, b) => Math.min(Math.abs(a - b), 366 - Math.abs(a - b));
const sameMonth = (a, b) => [...(dates.get(a) ?? [])].some((one) => [...(dates.get(b) ?? [])].some((other) => apart(one, other) <= MONTH));

// What another prayer of the same 31 days already says: a sentence of five words or more, or an opening that begins with the same four words.
// Someone who comes every day is never told the same thing twice in a month.
const LONG_SENTENCE = 5;
const plainSentence = (sentence) => wordsOf(sentence).join(" ");
const longSentences = (prayer) => ownTexts(prayer).flatMap(shape.sentencesOf).filter((one) => shape.countWords(one) >= LONG_SENTENCE).map(plainSentence);
const start = (prayer) => wordsOf(prayer.opening).slice(0, 4).join(" ");
function own(prayer, others) {
  const mine = longSentences(prayer);
  const twice = mine.find((one, at) => mine.indexOf(one) !== at);
  if (twice !== undefined) return `own: “${twice}” twice`;
  const near = others.filter((other) => keyOf(other) !== keyOf(prayer) && sameMonth(keyOf(prayer), keyOf(other)));
  for (const other of near) {
    const said = new Set(longSentences(other));
    const same = mine.find((one) => said.has(one));
    if (same !== undefined) return `own: “${same}” is in ${keyOf(other)} too`;
    if (start(prayer) === start(other)) return `own: begins like ${keyOf(other)}`;
  }
  return null;
}

// Every fault of every prayer, by its key: what build.cjs refuses and run.cjs fails on.
function faultsOf(prayers) {
  const quoted = scripture(prayers);
  return new Map(prayers.map((prayer) => {
    const found = Object.values(checks).map((check) => check(prayer));
    return [keyOf(prayer), [...found, quoted.get(keyOf(prayer)) ?? null, own(prayer, prayers)].filter((word) => word !== null)];
  }));
}

// Why a passage has no prayer, or null. The nine by rule are the server's; the 25 by choice are the lead's to change, in days.json.
const withoutPrayer = (place) => (shape.mayHavePrayer(place) ? (days.byChoice[keyOf(place)] ?? null) : (days.byRule[keyOf(place)] ?? "not a passage of the calendar"));

// The files on this machine: each prayer with the version its bytes have on the server.
const versionOf = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16);
function readPrayers(folder = PRAYERS) {
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder).filter((name) => /^[1-3A-Z][A-Z]{2}-\d+-\d+-\d+\.json$/.test(name)).sort().map((name) => {
    const bytes = fs.readFileSync(path.join(folder, name));
    return { name, version: versionOf(bytes), prayer: JSON.parse(bytes.toString("utf8")) };
  });
}
// A prayer as its file holds it: its keys in one order, so the same words are always the same version.
const fileOf = ({ book, chapter, first, last, opening, invitations, closing }) =>
  `${JSON.stringify({ book, chapter, first, last, opening, invitations, closing }, null, 2)}\n`;
// What each reader said, by passage and version: { "PSA-46-10-10": { "<version>": { "pastor": true, "counsellor": true } } }. Never a name.
const REVIEW = path.join(PRAYERS, "review.json");
const readReview = () => (fs.existsSync(REVIEW) ? JSON.parse(fs.readFileSync(REVIEW, "utf8")) : {});
const isApproved = (review, key, version) => review[key]?.[version]?.pastor === true && review[key]?.[version]?.counsellor === true;

module.exports = { PRAYERS, calendar, checks, days, faultsOf, fileOf, isApproved, keyOf, own, readBook, readPrayers, readReview, scripture, shape, tone, TRANSLATIONS, versesIn, versionOf, withoutPrayer };
