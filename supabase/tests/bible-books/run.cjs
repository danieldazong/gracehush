// The books list on the phone (prompt 43). The Bible tab's picker works offline from src/constants/bibleBooks.ts: the 66
// books' USFM ids, the names shown, the chapter counts, the testament and (prompt 53) the short forms. This script writes that
// file from the server's list (supabase/functions/_shared/bible/books.ts) and checks that the two are the same list: ids, names,
// counts, short forms and order.
// Change the server's list, then write the phone's again; never edit the phone's by hand.
//
//   node supabase/tests/bible-books/run.cjs           checks the phone's list (a second, no network)
//   node supabase/tests/bible-books/run.cjs --write   writes src/constants/bibleBooks.ts from the server's list, then checks it
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { makeEnv } = require("../profile-sync/loader.cjs");

const repo = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
const ts = require(path.join(repo, "node_modules", "typescript"));
const SERVER_FILE = path.join(repo, "supabase", "functions", "_shared", "bible", "books.ts");
const PHONE_FILE = path.join(repo, "src", "constants", "bibleBooks.ts");
const NEW_TESTAMENT_FROM = 40; // Matthew

// The server's list, read from its own TypeScript (it imports nothing).
function serverBooks() {
  const { outputText } = ts.transpileModule(fs.readFileSync(SERVER_FILE, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function("exports", "module", outputText)(module.exports, module);
  return module.exports.BSB_BOOKS;
}

function phoneSource(books) {
  const rows = books.map((book) => {
    const testament = book.order >= NEW_TESTAMENT_FROM ? "new" : "old";
    const aliases = book.aliases.map((alias) => JSON.stringify(alias)).join(", ");
    return `  { id: ${JSON.stringify(book.id)}, name: ${JSON.stringify(book.name)}, chapters: ${book.chapters}, testament: "${testament}", aliases: [${aliases}] },`;
  });
  return [
    "// The 66 books of the Berean Standard Bible for the Bible tab's picker (prompt 43) and its search (prompt 53): the USFM id, the",
    "// name shown, the number of chapters, the testament and the other spellings the server accepts (\"jn\", \"1 cor\"), in the Bible's",
    "// order. Written by `node supabase/tests/bible-books/run.cjs --write` from the server's list",
    "// (supabase/functions/_shared/bible/books.ts), which the same script checks it against: change the server's list and write this",
    "// one again, never by hand. Names and numbers only: every word of scripture comes from the server.",
    "",
    'export type BibleTestament = "old" | "new";',
    "",
    "export type BibleBookInfo = {",
    "  id: string;",
    "  name: string;",
    "  chapters: number;",
    "  testament: BibleTestament;",
    "  aliases: readonly string[];",
    "};",
    "",
    "export const BIBLE_BOOKS: readonly BibleBookInfo[] = [",
    ...rows,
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

const server = serverBooks();
if (process.argv.includes("--write")) {
  fs.writeFileSync(PHONE_FILE, phoneSource(server));
  console.log(`wrote ${path.relative(repo, PHONE_FILE)} (${server.length} books)`);
}

const phone = fs.existsSync(PHONE_FILE) ? makeEnv().use("@/constants/bibleBooks").BIBLE_BOOKS : null;

test("the phone's list exists and is the server's list: ids, names, chapter counts, short forms and order", () => {
  assert.ok(phone, "src/constants/bibleBooks.ts is missing: run this script with --write");
  assert.deepEqual(
    phone.map((book) => [book.id, book.name, book.chapters, [...book.aliases]]),
    server.map((book) => [book.id, book.name, book.chapters, [...book.aliases]]),
  );
});

test("66 books, 1,189 chapters, 39 in the Old Testament and 27 in the New, Malachi before Matthew", () => {
  assert.equal(phone.length, 66);
  assert.equal(phone.reduce((sum, book) => sum + book.chapters, 0), 1189);
  assert.equal(phone.filter((book) => book.testament === "old").length, 39);
  assert.equal(phone.filter((book) => book.testament === "new").length, 27);
  const malachi = phone.findIndex((book) => book.id === "MAL");
  assert.equal(phone[malachi + 1].id, "MAT");
  assert.equal(phone[malachi].testament, "old");
  assert.equal(phone[malachi + 1].testament, "new");
  assert.equal(new Set(phone.map((book) => book.id)).size, 66, "no book twice");
});

test("each book holds its id, its name, its count, its testament and its short forms, and nothing else", () => {
  for (const book of phone) {
    assert.deepEqual(Object.keys(book).sort(), ["aliases", "chapters", "id", "name", "testament"], book.id);
    assert.ok(book.aliases.length > 0 && book.aliases.every((alias) => alias.length <= 24), `${book.id}: names, not verses`);
    assert.ok(/^[1-3]?[A-Z]{2,3}$/.test(book.id), book.id);
    assert.ok(Number.isInteger(book.chapters) && book.chapters >= 1 && book.chapters <= 150, book.id);
    assert.ok(book.name.length <= 20, `${book.id}: a name, not a verse`);
  }
  assert.equal(phone.find((book) => book.id === "PSA").name, "Psalms");
  assert.equal(phone.find((book) => book.id === "SNG").name, "Song of Solomon");
});

test("the file is exactly what the script writes (written, never edited by hand)", () => {
  // Git may check the file out with Windows line endings; the text is what counts.
  assert.equal(fs.readFileSync(PHONE_FILE, "utf8").replace(/\r\n/g, "\n"), phoneSource(server));
});

console.log(`${passed} of ${passed + failures.length} checks of the Bible's books list pass`);
if (failures.length > 0) {
  console.log(failures.map((failure) => `  FAIL ${failure}`).join("\n"));
  process.exit(1);
}
