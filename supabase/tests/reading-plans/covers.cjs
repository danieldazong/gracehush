// The plans' covers (2026-12-23): the words PlanCover sets over a plan's painting. It reads the two typefaces' own files, so a
// changed title that would run off its cover, touch another line or vanish into a pale painting is caught here and not on a phone;
// and it holds what a cover may say: the plan's own title, large only in what the plan leads to.
//
//   node --no-warnings supabase/tests/reading-plans/covers.cjs       (a second, no network, no device)
//   GRACEHUSH_REPO=<a copy of the repo>                              to run it against that copy
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { makeEnv } = require("../profile-sync/loader.cjs");

const repo = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const env = makeEnv({ fakes: { "react-native": { StyleSheet: { create: (styles) => styles } } } });
const { copy } = env.use("@/constants/copy");
const { SHORT_PLANS, PLAN_SPANS } = env.use("@/constants/readingPlans");
const { coverInk, coverTints, colors } = env.use("@/constants/theme");
const cover = env.use("@/utils/coverLayout");
const read = (file) => fs.readFileSync(path.join(repo, file), "utf8").replace(/\r\n/g, "\n");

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
const none = (faults) => assert.deepEqual(faults.slice(0, 12), [], `${faults.length} fault(s)`);
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`);

// ------------------------------------------------------------------ the typefaces, from their files
// What a TrueType file says of a letter, in ems: how wide it is, and how far its ink goes over and under the baseline.
function typeface(file) {
  const b = fs.readFileSync(path.join(repo, "node_modules/@expo-google-fonts/fraunces", file));
  const tables = {};
  for (let i = 0; i < b.readUInt16BE(4); i += 1) tables[b.toString("latin1", 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(tables.head + 18);
  const long = b.readInt16BE(tables.head + 50) === 1;
  const measured = b.readUInt16BE(tables.hhea + 34);
  let map = null;
  for (let i = 0; i < b.readUInt16BE(tables.cmap + 2); i += 1) {
    const at = tables.cmap + b.readUInt32BE(tables.cmap + 8 + i * 8);
    if (b.readUInt16BE(at) === 4) map = at;
  }
  const double = b.readUInt16BE(map + 6);
  function glyph(code) {
    for (let i = 0; i < double; i += 2) {
      if (code > b.readUInt16BE(map + 14 + i)) continue;
      const start = b.readUInt16BE(map + 16 + double + i);
      if (code < start) return 0;
      const delta = b.readInt16BE(map + 16 + double * 2 + i);
      const at = map + 16 + double * 3 + i;
      const range = b.readUInt16BE(at);
      if (range === 0) return (code + delta) & 0xffff;
      const found = b.readUInt16BE(at + range + (code - start) * 2);
      return found === 0 ? 0 : (found + delta) & 0xffff;
    }
    return 0;
  }
  const place = (g) => (long ? b.readUInt32BE(tables.loca + g * 4) : b.readUInt16BE(tables.loca + g * 2) * 2);
  function letter(character) {
    const g = glyph(character.codePointAt(0));
    assert.ok(g > 0, `the typeface has no ${character}`);
    const wide = b.readUInt16BE(tables.hmtx + Math.min(g, measured - 1) * 4) / em;
    const at = tables.glyf + place(g);
    const empty = place(g) === place(g + 1);
    return { wide, over: empty ? 0 : b.readInt16BE(at + 8) / em, under: empty ? 0 : -b.readInt16BE(at + 4) / em };
  }
  return {
    descent: -b.readInt16BE(tables.hhea + 6) / em,
    gap: b.readInt16BE(tables.hhea + 8),
    letter,
    wide: (text) => [...text].reduce((sum, character) => sum + letter(character).wide, 0),
    over: (text) => Math.max(...[...text].map((character) => letter(character).over)),
    under: (text) => Math.max(...[...text].map((character) => letter(character).under)),
  };
}
const semibold = typeface("600SemiBold/Fraunces_600SemiBold.ttf");
const italic = typeface("400Regular_Italic/Fraunces_400Regular_Italic.ttf");

// ------------------------------------------------------------------ every cover the app draws
// A followed plan; a shelf; and two to a row on Find, on phones 320, 375 and 414 wide.
const SIZES = [80, 140, 138, 161, 181];
const covers = [
  ...SHORT_PLANS.map((plan) => ({
    id: plan.id,
    title: copy.reading.find.plans[plan.id].title,
    words: copy.reading.find.plans[plan.id].cover,
    tint: coverTints[plan.season ?? plan.group],
    group: plan.group,
  })),
  ...PLAN_SPANS.map((span) => ({ id: span, title: copy.reading.names.span[span], words: { word: copy.reading.names.span[span] }, tint: colors.plumDeep })),
  { id: "whole", title: copy.reading.find.wholeBible.title, words: copy.reading.find.wholeBible.cover, tint: colors.plumDeep },
];
const every = covers.flatMap((item) => SIZES.map((points) => ({ ...item, points, where: `${item.id} at ${points}`, ...cover.coverLayout(item.words, points) })));
// A line's ink, in shares of the cover, counted from its foot.
const ink = (line) => {
  const face = line.small ? italic : semibold;
  const tracking = line.small ? 0 : cover.COVER_TRACKING * line.text.length;
  return {
    top: line.baseline + face.over(line.text) * line.size,
    foot: line.baseline - face.under(line.text) * line.size,
    right: cover.COVER_MARGIN + (face.wide(line.text) + tracking) * line.size,
  };
};

test("a line's box ends under its baseline where the typefaces say, and neither adds a gap between lines", () => {
  near(semibold.descent, cover.COVER_DESCENT, 0.0005, "SemiBold's descent");
  near(italic.descent, cover.COVER_DESCENT, 0.0005, "Italic's descent");
  assert.deepEqual([semibold.gap, italic.gap], [0, 0]);
});

test("every word is inside its cover at every size: off the edges, in the lower 40% of the painting, and no line touching another", () => {
  const faults = [];
  for (const { where, lines } of every) {
    const inks = lines.map((line) => ({ text: line.text, ...ink(line) })).sort((a, b) => b.top - a.top);
    for (const line of inks) {
      if (line.right > 0.945) faults.push(`${where}: “${line.text}” ends at ${line.right.toFixed(3)}`);
      if (line.foot < 0.02) faults.push(`${where}: “${line.text}” stands ${line.foot.toFixed(3)} over the edge`);
      if (line.top > 0.4) faults.push(`${where}: “${line.text}” reaches ${line.top.toFixed(3)} up the painting`);
    }
    inks.slice(1).forEach((line, index) => {
      const gap = inks[index].foot - line.top;
      if (gap < 0.004) faults.push(`${where}: “${inks[index].text}” and “${line.text}” are ${gap.toFixed(3)} apart`);
    });
  }
  none(faults);
});

test("the word is one size on every cover and stands on one line, and so is the small line above it, which is there from 100 points up; neither is too small to read", () => {
  const word = every.flatMap(({ lines }) => lines.filter((line) => !line.small));
  const small = every.flatMap(({ lines }) => lines.filter((line) => line.small));
  assert.equal(new Set(word.map((line) => line.size)).size, 1, "the word's size");
  assert.equal(new Set(small.map((line) => line.size)).size, 1, "the small line's size");
  assert.equal(new Set(every.map(({ lines }) => Math.min(...lines.map((line) => line.baseline)))).size, 1, "the line the words stand on");
  assert.equal(new Set(small.map((line) => line.baseline)).size, 1, "the line the small lines stand on");
  const faults = [];
  for (const { where, points, words, lines } of every) {
    const wanted = points < cover.COVER_LINES_FROM || words.above === undefined ? [] : [words.above];
    assert.deepEqual(lines.filter((line) => line.small).map((line) => line.text), wanted, where);
    assert.deepEqual(lines.filter((line) => !line.small).map((line) => line.text), words.word.split("\n"), where);
    for (const line of lines) if (line.size * points < (line.small ? 11.5 : 12)) faults.push(`${where}: “${line.text}” at ${(line.size * points).toFixed(1)} points`);
  }
  none(faults);
});

// ------------------------------------------------------------------ the words read on any painting
test("the words read at 4.5:1 or better even on a white painting, for each group's colour and each season's", () => {
  const channel = (value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
  const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const light = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const faults = [];
  for (const { where, tint, lines, fade } of every) {
    const stops = cover.coverFade(tint).map((color, index) => ({ at: fade[index], alpha: parseInt(color.slice(7), 16) / 255 }));
    assert.ok(cover.coverFade(tint).every((color) => color.startsWith(tint)), where);
    const alpha = (place) => {
      const next = stops.findIndex((stop) => stop.at >= place);
      if (next <= 0) return stops[0].alpha;
      const [a, b] = [stops[next - 1], stops[next]];
      return a.alpha + ((b.alpha - a.alpha) * (place - a.at)) / (b.at - a.at);
    };
    for (const line of lines) {
      const color = light(rgb(line.small ? coverInk.line : coverInk.word));
      const { top } = ink(line);
      const a = alpha(1 - top);
      const behind = light(rgb(tint).map((value) => value * a + 255 * (1 - a)));
      const contrast = (color + 0.05) / (behind + 0.05);
      if (contrast < 4.5) faults.push(`${where}: “${line.text}” at ${contrast.toFixed(2)}`);
    }
  }
  none(faults);
  assert.equal(new Set(["life", "faith", "books", "advent", "christmas", "new_year", "lent", "holy_week", "easter"].map((key) => coverTints[key])).size, 9, "no two of them the same");
});

// ------------------------------------------------------------------ what a cover may say
const TOLD = { "The Gospel of": "short-22", "The letter of": "short-24", "The book of": "short-25", "Twelve days of": "short-30", "Forty days of": "short-32" };
test("a cover says its plan's title and nothing else but what a book is and how many days a season has", () => {
  const faults = [];
  for (const { id, title, words } of covers) {
    const said = [words.above, words.word.replace("\n", " ")].filter((line) => line !== undefined).join(" ");
    if (said.toLowerCase() === title.toLowerCase()) continue;
    const added = TOLD[words.above] === id || (words.above === "The letter to the" && ["short-23", "short-26"].includes(id));
    if (!(added && words.word === title)) faults.push(`${id}: “${said}” for “${title}”`);
  }
  none(faults);
  assert.equal(SHORT_PLANS.find((plan) => plan.id === "short-30").totalDays, 12);
  assert.equal(SHORT_PLANS.find((plan) => plan.id === "short-32").totalDays, 40);
  for (const { id, words } of covers) for (const text of Object.values(words)) assert.ok(!/['"]/.test(text), `${id}: curly quotes`);
});

test("what a person carries is never in large letters, and “God” never stands alone over a person", () => {
  const faults = [];
  for (const { id, title, words, group } of covers) {
    const pair = title.split(" and ");
    if (pair.length === 2 && words.word.toLowerCase() !== pair[1].toLowerCase()) faults.push(`${id}: “${words.word}”`);
    if (group === "feelings" && /worry|grief|lonely|fear|anger|tired|doubt|shame/i.test(words.word)) faults.push(`${id}: “${words.word}”`);
    if (/^god$/i.test(words.word)) faults.push(`${id}: “God” alone`);
  }
  none(faults);
  assert.equal(covers.filter(({ title }) => title.includes(" and ")).length, 10);
});

// ------------------------------------------------------------------ the paintings and where the covers are drawn
test("no two short plans have the same painting, but for the two the books and the seasons borrow until the owner's come", () => {
  const map = read("src/constants/images.ts").match(/export const shortPlanPictures: Record<ShortPlanId, PlanPicture> = \{\n([\s\S]*?)\n\};/);
  const pictures = [...map[1].matchAll(/^ {2}"(short-\d\d)": (.+?),(?: \/\/.*)?$/gm)].map(([, id, picture]) => ({ id, picture }));
  assert.equal(pictures.length, SHORT_PLANS.length);
  const own = pictures.filter(({ picture }) => picture !== "books" && picture !== "season");
  assert.equal(new Set(own.map(({ picture }) => picture)).size, own.length, "each its own");
  for (const { id, picture } of pictures) {
    const { group } = SHORT_PLANS.find((plan) => plan.id === id);
    if (picture === "books") assert.equal(group, "books", id);
    if (picture === "season") assert.equal(group, "seasons", id);
  }
});

test("source: a plan is drawn as its cover wherever plans are listed; the cover is a picture, hidden from a screen reader and of one size whatever the phone's text; a saved plan's bookmark is in the line under the title, never on the cover", () => {
  const component = read("src/components/reading/PlanCover.tsx");
  for (const wanted of [
    "accessibilityElementsHidden",
    'importantForAccessibility="no-hide-descendants"',
    "allowFontScaling={false}",
    "includeFontPadding: false",
    "colors={coverFade(tintOf(plan))} locations={fade}",
    "bottom: (line.baseline - COVER_DESCENT * line.size) * size - SPARE",
    "paddingBottom: SPARE",
    "const SPARE = 2;",
    'picture={plan === "whole" ? "hero" : planSquare(plan)}',
  ]) assert.ok(component.includes(wanted), `PlanCover: ${wanted}`);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(component), "no raw colour");
  const card = read("src/components/reading/PlanCard.tsx");
  assert.ok(card.includes("<PlanCover plan={plan} size={width} />") && card.includes("export const SHELF_CARD_WIDTH = 140;"), "a shelf's card: 140");
  assert.ok(!card.includes("absolute"), "nothing laid over the cover");
  assert.ok(card.indexOf("{saved ? <Icon") > card.indexOf("{title}</Text>"), "the bookmark under the title");
  assert.ok(read("src/components/reading/JourneyRow.tsx").includes("<PlanCover plan={view.plan} size={80} />"), "a followed plan: 80");
  const find = read("src/screens/reading/ReadingPlanFindScreen.tsx");
  assert.ok(find.includes("Math.floor((width - 2 * side - CARD_GAP) / 2)"), "Find: two to a row");
  const home = read("src/screens/bible/BibleScreen.tsx");
  for (const screen of [find, home]) assert.ok(screen.includes("<PlanCard"), "both screens draw the one card");
  assert.ok(find.includes("saved={isSaved.has(plan.id)}") && home.includes("saved={card.saved}"), "and say what is saved");
});

// ------------------------------------------------------------------ report
for (const failure of failures) console.log(`  FAIL ${failure}`);
console.log(`plan covers: ${passed} of ${passed + failures.length} checks passed`);
if (failures.length > 0) process.exit(1);
