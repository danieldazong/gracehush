// The plain statements the Bible's search shows the quiet help line for (prompt 53, Decision 9; the owner's yes, 2026-12-23). The
// list is the server's (supabase/functions/_shared/safety/phrases.ts, which imports nothing); this script writes the phone's one
// copy, src/constants/heavyPhrases.ts, and checks that it is exactly what the server's file says. It prints none of the statements.
//
//   node supabase/tests/bible-search/phrases.cjs           checks the phone's copy (a second, no network)
//   node supabase/tests/bible-search/phrases.cjs --write   writes it from the server's file, then checks it
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { makeEnv } = require("../profile-sync/loader.cjs");

const repo = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const ts = require(path.join(repo, "node_modules", "typescript"));
const SERVER_FILE = path.join(repo, "supabase", "functions", "_shared", "safety", "phrases.ts");
const PHONE_FILE = path.join(repo, "src", "constants", "heavyPhrases.ts");
// Git may check a file out with Windows line endings; the text is what counts.
const read = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");

// The server's file with its opening words (they are about the server) replaced by the phone's.
function phoneSource() {
  const server = read(SERVER_FILE);
  const body = server.slice(server.indexOf("\n\n") + 2);
  return [
    "// The plain statements about ending one's life, hurting oneself or hurting someone else, for the Bible's search alone (prompt 53,",
    "// Decision 9; the owner's yes, 2026-12-23): what is typed there is compared with them on the phone, and when it holds one about the",
    "// person themselves the app's own quiet help line stands above the results, which do not change. Nothing typed is sent, kept, logged",
    "// or counted, and neither is a match. Every entry, message, post and name is still screened by the server.",
    "//",
    "// Written by `node supabase/tests/bible-search/phrases.cjs --write` from the server's list",
    "// (supabase/functions/_shared/safety/phrases.ts), which the same script checks it against: change the server's list and write this",
    "// one again, never by hand. The list is never shown or logged, and it holds no method or means of any kind.",
    "",
    body,
  ].join("\n");
}

let passed = 0;
const failures = [];
function test(name, work) {
  try {
    work();
    passed += 1;
  } catch (error) {
    // The name alone when the text of a statement could be in the message.
    failures.push(name);
    if (process.env.SHOW) console.log(error);
  }
}

if (process.argv.includes("--write")) {
  fs.writeFileSync(PHONE_FILE, phoneSource());
  console.log(`wrote ${path.relative(repo, PHONE_FILE)}`);
}

test("the phone's copy is exactly what the script writes from the server's list", () => {
  assert.ok(read(PHONE_FILE) === phoneSource(), "the two differ");
});

test("both read the same statements the same way: every one of each group, and none for a verse's everyday words", () => {
  const { outputText } = ts.transpileModule(read(SERVER_FILE), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const server = { exports: {} };
  new Function("exports", "module", outputText)(server.exports, server);
  const phone = makeEnv().use("@/constants/heavyPhrases");
  assert.ok(server.exports.CRISIS_PHRASES.length > 40, "the list was read");
  for (const phrase of server.exports.CRISIS_PHRASES) {
    assert.ok(phone.matchCrisisGroup(phrase) !== null && phone.matchCrisisGroup(phrase) === server.exports.matchCrisisGroup(phrase), "a statement is read apart");
  }
  for (const text of ["peace", "jn 3 16", "the valley of the shadow of death", "to live is christ and to die is gain", ""]) {
    assert.equal(phone.matchCrisisGroup(text), null);
  }
});

test("the server's file says where its one copy is", () => {
  assert.ok(read(SERVER_FILE).slice(0, 2000).includes("src/constants/heavyPhrases.ts"));
});

console.log(`${passed} of ${passed + failures.length} checks of the phone's list of plain statements pass`);
if (failures.length > 0) {
  console.log(failures.map((name) => `  FAIL ${name}`).join("\n"));
  process.exit(1);
}
