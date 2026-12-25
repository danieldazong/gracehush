// Writes the guided prayers' files (prompt 58) from drafts:   node supabase/tests/guided-prayer/build.cjs <drafts.json>
//
// The drafts are one prayer in the format of its file, or a list of them. A draft that passes every check (checks.cjs), beside the
// prayers already written, becomes guided-prayers/{passage}.json, a folder that is never committed; for the rest the passage is printed
// with the word of each fault. A passage without a prayer is refused, whatever its words (days.json says why).
const fs = require("node:fs");
const path = require("node:path");

const { PRAYERS, faultsOf, fileOf, keyOf, readPrayers, shape, withoutPrayer } = require("./checks.cjs");

// What is wrong with each draft that was not written, by its passage. An empty list: all of them were.
function build(drafts, folder = PRAYERS) {
  const refused = new Map(drafts.map((draft) => [keyOf(draft), withoutPrayer(draft)]).filter(([, why]) => why !== null));
  const allowed = drafts.filter((draft) => !refused.has(keyOf(draft)));
  const mine = new Set(allowed.map(keyOf));
  if (mine.size !== allowed.length) throw new Error("two drafts for one passage");
  const faults = faultsOf([...allowed, ...readPrayers(folder).map(({ prayer }) => prayer).filter((prayer) => !mine.has(keyOf(prayer)))]);
  fs.mkdirSync(folder, { recursive: true });
  return drafts.flatMap((draft) => {
    const key = keyOf(draft);
    const wrong = refused.has(key) ? [`no prayer: ${refused.get(key)}`] : faults.get(key);
    if (wrong.length === 0 && shape.parseGuidedPrayer(draft, draft) === null) wrong.push("shape: not exactly the file’s keys");
    if (wrong.length === 0) fs.writeFileSync(path.join(folder, `${key}.json`), fileOf(draft));
    return wrong.length === 0 ? [] : [[key, wrong]];
  });
}

if (require.main === module) {
  const [file] = process.argv.slice(2);
  if (file === undefined) {
    console.log("node supabase/tests/guided-prayer/build.cjs <drafts.json>");
    process.exit(2);
  }
  const drafts = [].concat(JSON.parse(fs.readFileSync(file, "utf8")));
  const wrong = build(drafts);
  for (const [key, words] of wrong) console.log(`${key}\n  ${words.join("\n  ")}`);
  console.log(`${drafts.length - wrong.length} of ${drafts.length} written`);
  if (wrong.length > 0) process.exitCode = 1;
}

module.exports = { build };
