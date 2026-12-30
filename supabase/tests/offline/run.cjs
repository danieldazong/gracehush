// The step 24 checks: the encrypted per-user database, the outbox, the read cache, the failure policy, the sync engine and
// the sign-out cleanup, run against the app's real TypeScript with the fakes of world.cjs (real SQL through Node's SQLite).
//
//   node --no-warnings supabase/tests/offline/run.cjs          (needs Node 22.5 or newer for node:sqlite)
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/offline/run.cjs
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const { makeWorld, installClock, uninstallClock, advance, settle, clock } = require("./world.cjs");

let passed = 0;
const failures = [];

// The real timers, taken before any check installs the virtual clock: a check that waits for something that never happens
// (the engine did not run, so nothing ever answers) must fail by name, not leave Node to exit quietly with nothing printed.
const realSetTimeout = setTimeout;
const realClearTimeout = clearTimeout;
const CHECK_LIMIT_MS = 20000;

async function test(name, run) {
  installClock();
  const w = makeWorld();
  let limit;
  try {
    await Promise.race([
      run(w),
      new Promise((_, reject) => {
        limit = realSetTimeout(() => reject(new Error("the check never finished: a promise was never settled")), CHECK_LIMIT_MS);
      }),
    ]);
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 6).join("\n    ")}`);
  } finally {
    realClearTimeout(limit);
    w.close();
    uninstallClock();
  }
}

const sha16 = (id) => crypto.createHash("sha256").update(id).digest("hex").slice(0, 16);
const WORDS = "I am carrying a secret prayer about my sister";
const text = (id, words = WORDS) => ({ clientEntryId: id, inputType: "text", text: words });
const audio = (id) => ({ clientEntryId: id, inputType: "audio", durationMs: 20000, mimeType: "audio/mp4" });

async function openAs(w, userId = "user_a") {
  const database = w.use("@/db/database");
  const db = await database.openUserDatabase(userId);
  return { database, db, outbox: w.use("@/db/outbox"), cache: w.use("@/db/cache") };
}

// The engine, started the way the auth bridge starts it.
async function startEngine(w, userId = "user_a") {
  const session = w.use("@/services/offlineSession");
  await session.startOfflineSession(userId);
  await settle();
  return { session, engine: w.use("@/services/syncEngine") };
}

const row = async (db, id) => db.getFirstAsync("SELECT * FROM outbox WHERE client_entry_id = ?", id);
const count = async (db, table = "outbox") => (await db.getFirstAsync(`SELECT COUNT(*) AS n FROM ${table}`)).n;

// ================================================================== database
async function databaseChecks() {
  await test("the file is named after a hash of the user id, in WAL mode, migrated to version 14, with a key in the keychain", async (w) => {
    const { db } = await openAs(w, "user_secret_id");
    const hash = sha16("user_secret_id");
    assert.deepEqual(w.sqlite.stats.opens, [`gracehush-${hash}.db`]);
    assert.ok(!w.sqlite.files().join(" ").includes("secret"));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 14);
    assert.equal((await db.getFirstAsync("PRAGMA journal_mode")).journal_mode, "wal");
    const tables = (await db.getAllAsync("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).map((r) => r.name);
    for (const name of ["outbox", "entries_cache", "affirmations_cache", "mutations", "word_calendar", "bible_chapters", "reading_plans", "reading_journeys", "reading_progress", "reading_changes", "reading_groups", "plan_bookmarks", "bible_marks"]) assert.ok(tables.includes(name), name);
    assert.ok(w.secure.items.has(`gracehush.dbkey.${hash}`));
    assert.equal(w.secure.options.get(`gracehush.dbkey.${hash}`).keychainAccessible, "when-unlocked-this-device-only");
    assert.ok(!w.logs.some((line) => line.includes("secret")));
  });

  await test("closing and opening again keeps the rows and the version, and opening twice is one connection", async (w) => {
    const { database, outbox } = await openAs(w);
    await outbox.enqueue(text("a"));
    assert.equal(await database.openUserDatabase("user_a"), database.getDb());
    assert.equal(w.sqlite.openCount(), 1);
    await database.closeUserDatabase();
    assert.equal(database.isDatabaseOpen(), false);
    assert.throws(() => database.getDb(), /not open/);
    await database.openUserDatabase("user_a");
    assert.equal((await outbox.get("a")).text, WORDS);
  });

  await test("a database from a newer app is refused and left as it was", async (w) => {
    const { database, db } = await openAs(w);
    await db.execAsync("PRAGMA user_version = 99");
    await database.closeUserDatabase();
    await assert.rejects(() => database.openUserDatabase("user_a"), /newer/);
    assert.equal(database.isDatabaseOpen(), false);
    const raw = w.sqlite.raw(`gracehush-${sha16("user_a")}.db`);
    assert.equal(raw.prepare("PRAGMA user_version").get().user_version, 99);
    raw.close();
  });

  await test("a migration that fails changes nothing", async (w) => {
    const database = w.use("@/db/database");
    const sqlite = w.sqlite.module;
    const db = await sqlite.openDatabaseAsync("scratch.db");
    await assert.rejects(() => database.migrate(db, [["CREATE TABLE ok (a TEXT)", "THIS IS NOT SQL"]]));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 0);
    assert.equal((await db.getAllAsync("SELECT name FROM sqlite_master WHERE name = 'ok'")).length, 0);
    await db.closeAsync();
  });

  await test("version 5 (prompt 42): a database of version 4 keeps every item, each a reflection with no name, and kind takes no other value", async (w) => {
    const database = w.use("@/db/database");
    const { MIGRATIONS } = w.use("@/db/schema");
    const db = await w.sqlite.module.openDatabaseAsync("version4.db");
    await database.migrate(db, MIGRATIONS.slice(0, 4));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 4);
    await db.runAsync(
      "INSERT INTO outbox (client_entry_id, input_type, text, status, next_attempt_at, created_at, updated_at) VALUES (?, 'text', 'v1.sealed', 'needs_action', 1000, 1000, 1000)",
      "kept",
    );
    await database.migrate(db, MIGRATIONS.slice(0, 5));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 5);
    const kept = await db.getFirstAsync("SELECT client_entry_id, text, status, kind, name, server_entry_id FROM outbox");
    assert.deepEqual({ ...kept }, { client_entry_id: "kept", text: "v1.sealed", status: "needs_action", kind: "reflection", name: null, server_entry_id: null });
    await assert.rejects(() => db.runAsync("UPDATE outbox SET kind = 'note'"), /CHECK/);
    await db.closeAsync();
  });

  await test("version 6 (prompt 43): a database of version 5 keeps every item and gains the Bible's kept chapters, one row a chapter", async (w) => {
    const database = w.use("@/db/database");
    const { MIGRATIONS } = w.use("@/db/schema");
    const db = await w.sqlite.module.openDatabaseAsync("version5.db");
    await database.migrate(db, MIGRATIONS.slice(0, 5));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 5);
    await db.runAsync(
      "INSERT INTO outbox (client_entry_id, input_type, text, status, next_attempt_at, created_at, updated_at, kind, name) VALUES (?, 'text', 'v1.sealed', 'queued', 1000, 1000, 1000, 'prayer', 'v1.name')",
      "kept",
    );
    await database.migrate(db, MIGRATIONS.slice(0, 6));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 6);
    const kept = await db.getFirstAsync("SELECT client_entry_id, text, kind, name FROM outbox");
    assert.deepEqual({ ...kept }, { client_entry_id: "kept", text: "v1.sealed", kind: "prayer", name: "v1.name" });
    await db.runAsync("INSERT INTO bible_chapters (book_id, chapter, blocks_json, read_at) VALUES ('JHN', 3, '[]', 1)");
    await assert.rejects(() => db.runAsync("INSERT INTO bible_chapters (book_id, chapter, blocks_json, read_at) VALUES ('JHN', 3, '[]', 2)"), /UNIQUE|PRIMARY/);
    await assert.rejects(() => db.runAsync("INSERT INTO bible_chapters (book_id, chapter, read_at) VALUES ('JHN', 4, 1)"), /NOT NULL/);
    const indexes = (await db.getAllAsync("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'bible_chapters'")).map((r) => r.name);
    assert.ok(indexes.includes("bible_chapters_read"), indexes.join(", "));
    await db.closeAsync();
  });

  // Prompt 44: where an entry of the person's own was saved from. An item from before the version has none, and reads as Prayers
  // (toItem); a reflection never has one.
  await test("version 7 (prompt 44): a database of version 6 keeps every item and gains the outbox's origin, null for what was there", async (w) => {
    const database = w.use("@/db/database");
    const { MIGRATIONS } = w.use("@/db/schema");
    const db = await w.sqlite.module.openDatabaseAsync("version6.db");
    await database.migrate(db, MIGRATIONS.slice(0, 6));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 6);
    await db.runAsync(
      "INSERT INTO outbox (client_entry_id, input_type, text, status, next_attempt_at, created_at, updated_at, kind, name) VALUES (?, 'text', 'v1.sealed', 'queued', 1000, 1000, 1000, 'prayer', 'v1.name')",
      "kept",
    );
    await database.migrate(db);
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 14);
    assert.equal(MIGRATIONS.length, 14);
    const kept = await db.getFirstAsync("SELECT client_entry_id, text, kind, name, origin FROM outbox");
    assert.deepEqual({ ...kept }, { client_entry_id: "kept", text: "v1.sealed", kind: "prayer", name: "v1.name", origin: null });
    await db.runAsync("UPDATE outbox SET origin = 'today' WHERE client_entry_id = 'kept'");
    assert.equal((await db.getFirstAsync("SELECT origin FROM outbox")).origin, "today");
    await db.closeAsync();
  });

  // Prompt 47: a journey can read with a group, a waiting change can wait behind another journey's finish, and the person's own
  // groups are kept, their names sealed. What was there reads alone and waits behind nothing.
  await test("version 9 (prompt 47): a database of version 8 keeps its journeys and waiting changes, each read alone and waiting behind nothing, and gains the kept groups", async (w) => {
    const database = w.use("@/db/database");
    const { MIGRATIONS } = w.use("@/db/schema");
    const db = await w.sqlite.module.openDatabaseAsync("version8.db");
    await database.migrate(db, MIGRATIONS.slice(0, 8));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 8);
    await db.runAsync(
      "INSERT INTO reading_journeys (id, plan_id, starts_on, created_at, finished_at) VALUES ('j1', 'traditional-order-1-year', '2026-01-01', '2026-01-01T09:00:00.000Z', NULL)",
    );
    await db.runAsync(
      "INSERT INTO reading_changes (key, journey_id, kind, value_json, next_attempt_at, updated_at) VALUES ('start:j1', 'j1', 'start', '{}', 1000, 1000)",
    );
    await database.migrate(db);
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 14);
    assert.equal(MIGRATIONS.length, 14);
    const journey = await db.getFirstAsync("SELECT id, plan_id, group_id, year_one FROM reading_journeys");
    assert.deepEqual({ ...journey }, { id: "j1", plan_id: "traditional-order-1-year", group_id: null, year_one: null });
    const change = await db.getFirstAsync("SELECT key, kind, after_journey_id FROM reading_changes");
    assert.deepEqual({ ...change }, { key: "start:j1", kind: "start", after_journey_id: null });
    await db.runAsync(
      "INSERT INTO reading_groups (id, name, plan_id, starts_on, is_leader) VALUES ('g1', 'v1.sealed', 'traditional-order-1-year', '2026-01-01', 1)",
    );
    await assert.rejects(
      () => db.runAsync("INSERT INTO reading_groups (id, name, plan_id, starts_on, is_leader) VALUES ('g2', 'v1.sealed', 'x', '2026-01-01', 2)"),
      /CHECK/,
    );
    await assert.rejects(() => db.runAsync("INSERT INTO reading_groups (id, plan_id, starts_on, is_leader) VALUES ('g3', 'x', '2026-01-01', 0)"), /NOT NULL/);
    await assert.rejects(
      () => db.runAsync("INSERT INTO reading_groups (id, name, plan_id, starts_on, is_leader) VALUES ('g1', 'v1.sealed', 'x', '2026-01-01', 0)"),
      /UNIQUE|PRIMARY/,
    );
    await db.closeAsync();
  });

  // Prompt 43b: the chapters are kept per translation. Version 10 makes the table again, empty, so the BSB chapters kept before
  // are read again once (which also brings the server's repaired words); nothing else changes.
  await test("version 10 (prompt 43b): a database of version 9 keeps its outbox and journeys, and its kept chapters are made again, empty, keyed by translation", async (w) => {
    const database = w.use("@/db/database");
    const { MIGRATIONS } = w.use("@/db/schema");
    const db = await w.sqlite.module.openDatabaseAsync("version9.db");
    await database.migrate(db, MIGRATIONS.slice(0, 9));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 9);
    await db.runAsync("INSERT INTO bible_chapters (book_id, chapter, blocks_json, read_at) VALUES ('JHN', 3, '[]', 1)");
    await db.runAsync(
      "INSERT INTO outbox (client_entry_id, input_type, text, status, next_attempt_at, created_at, updated_at, kind, name) VALUES (?, 'text', 'v1.sealed', 'queued', 1000, 1000, 1000, 'prayer', 'v1.name')",
      "kept",
    );
    await db.runAsync(
      "INSERT INTO reading_journeys (id, plan_id, starts_on, created_at, finished_at) VALUES ('j1', 'traditional-order-1-year', '2026-01-01', '2026-01-01T09:00:00.000Z', NULL)",
    );
    await database.migrate(db);
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 14);
    assert.equal(MIGRATIONS.length, 14);
    assert.equal(await count(db, "bible_chapters"), 0, "the kept chapters are read again once");
    assert.equal(await count(db, "outbox"), 1, "the outbox is kept");
    assert.equal(await count(db, "reading_journeys"), 1, "the journeys are kept");
    await db.runAsync("INSERT INTO bible_chapters (translation, book_id, chapter, blocks_json, read_at) VALUES ('BSB', 'JHN', 3, '[]', 1)");
    await db.runAsync("INSERT INTO bible_chapters (translation, book_id, chapter, blocks_json, read_at) VALUES ('KJV', 'JHN', 3, '[]', 1)");
    await assert.rejects(
      () => db.runAsync("INSERT INTO bible_chapters (translation, book_id, chapter, blocks_json, read_at) VALUES ('KJV', 'JHN', 3, '[]', 2)"),
      /UNIQUE|PRIMARY/,
    );
    await assert.rejects(() => db.runAsync("INSERT INTO bible_chapters (book_id, chapter, blocks_json, read_at) VALUES ('JHN', 4, '[]', 1)"), /NOT NULL/);
    const indexes = (await db.getAllAsync("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'bible_chapters'")).map((r) => r.name);
    assert.ok(indexes.includes("bible_chapters_read"), indexes.join(", "));
    await db.closeAsync();
  });

  // Prompt 54: the plans saved for later, and a queue that takes any small change: no closed list of kinds, and a change with no
  // journey. What waits on a phone when it updates is kept whole and in its order, which is the order it is sent in: here an order
  // its keys do not sort in, with a hole where a change was sent, a merged one, one that was refused and one that waits behind
  // another journey's finish.
  await test("version 11 (prompt 54): changes waiting at version 10 are kept whole and in their order, and the queue takes a change of a new kind with no journey; the saved plans have their table", async (w) => {
    const database = w.use("@/db/database");
    const { MIGRATIONS } = w.use("@/db/schema");
    const db = await w.sqlite.module.openDatabaseAsync("version10.db");
    await database.migrate(db, MIGRATIONS.slice(0, 10));
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 10);
    const add = (key, journey, kind, fields = {}) => {
      const row = { day: null, position: null, value_json: "{}", revision: 1, attempts: 0, next_attempt_at: 1000, last_error_code: null, updated_at: 1000, after_journey_id: null, ...fields };
      return db.runAsync(
        "INSERT INTO reading_changes (key, journey_id, kind, day, position, value_json, revision, attempts, next_attempt_at, last_error_code, updated_at, after_journey_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        key, journey, kind, row.day, row.position, row.value_json, row.revision, row.attempts, row.next_attempt_at, row.last_error_code, row.updated_at, row.after_journey_id,
      );
    };
    await add("tick:j2:9:0", "j2", "tick", { day: 9, position: 0, value_json: '{"readAt":"2026-12-20T07:00:00.000Z"}', revision: 3 });
    await add("tick:j9:1:0", "j9", "tick", { day: 1, position: 0 });
    await add("journey:j1", "j1", "start", { value_json: '{"planId":"traditional-order","startsOn":"2026-12-20"}' });
    await add("tick:j1:354:0", "j1", "tick", { day: 354, position: 0, attempts: 2, next_attempt_at: 9000, last_error_code: "NETWORK" });
    await add("finish:j2", "j2", "finish", { value_json: '{"finishedAt":"2026-12-21T07:00:00.000Z"}' });
    await add("journey:j3", "j3", "start", { value_json: '{"planId":"balanced-1-year","startsOn":"2027-01-01"}', after_journey_id: "j2" });
    await add("journey:j4", "j4", "stop", { last_error_code: "UNAUTHORIZED" });
    await db.runAsync("DELETE FROM reading_changes WHERE key = 'tick:j9:1:0'");
    await assert.rejects(() => add("bookmark:short-01", "j1", "bookmark"), /CHECK/, "version 10 takes the five kinds alone");
    await assert.rejects(() => add("tick:x", null, "tick"), /NOT NULL/, "version 10 wants a journey");
    const waiting = async () => (await db.getAllAsync("SELECT * FROM reading_changes ORDER BY rowid")).map((row) => ({ ...row }));
    const before = await waiting();
    assert.equal(before.length, 6);
    await database.migrate(db);
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 14);
    assert.deepEqual(await waiting(), before, "every column of every change, in the order they wait");
    await add("bookmark:short-01", null, "bookmark", { value_json: '{"planId":"short-01","saved":true}' });
    await add("a-kind-of-later", null, "something");
    assert.deepEqual((await waiting()).slice(-2).map((row) => [row.key, row.journey_id]), [["bookmark:short-01", null], ["a-kind-of-later", null]], "new changes go last");
    await assert.rejects(() => add("journey:j1", "j1", "stop"), /UNIQUE|PRIMARY/, "one change a key");
    const names = (await db.getAllAsync("SELECT type, name, tbl_name FROM sqlite_master WHERE name LIKE 'reading_changes%' AND name NOT LIKE 'sqlite%'")).map((row) => `${row.type} ${row.name} ${row.tbl_name}`);
    assert.deepEqual(names.sort(), ["index reading_changes_journey reading_changes", "table reading_changes reading_changes"], "the index is on the new table, and the old one is gone");
    await db.runAsync("INSERT INTO plan_bookmarks (plan_id, created_at) VALUES ('short-01', '2026-12-23T07:00:00.000Z')");
    await assert.rejects(() => db.runAsync("INSERT INTO plan_bookmarks (plan_id, created_at) VALUES ('short-01', '2026-12-24T07:00:00.000Z')"), /UNIQUE|PRIMARY/);
    await db.closeAsync();
  });

  // Prompt 52: the highlighted and saved verses, one row a verse, with no words. What waits in the queue and the saved plans stay.
  await test("version 12 (prompt 52): a database of version 11 keeps its waiting changes and saved plans, and gains the marks: one row a place, with a color, a save or both, and nothing but a place, a color and a time", async (w) => {
    const database = w.use("@/db/database");
    const { MIGRATIONS } = w.use("@/db/schema");
    const db = await w.sqlite.module.openDatabaseAsync("version11.db");
    await database.migrate(db, MIGRATIONS.slice(0, 11));
    await db.runAsync("INSERT INTO plan_bookmarks (plan_id, created_at) VALUES ('short-01', '2026-12-23T07:00:00.000Z')");
    await db.runAsync("INSERT INTO reading_changes (key, kind, value_json, next_attempt_at, updated_at) VALUES ('bookmark:short-01', 'bookmark', '{}', 1000, 1000)");
    await database.migrate(db);
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 14);
    assert.deepEqual([await count(db, "plan_bookmarks"), await count(db, "reading_changes"), await count(db, "bible_marks")], [1, 1, 0]);
    const columns = (await db.getAllAsync("PRAGMA table_info(bible_marks)")).map((row) => `${row.name} ${row.type}${row.notnull ? " NOT NULL" : ""} ${row.pk}`);
    assert.deepEqual(columns, ["book TEXT NOT NULL 1", "chapter INTEGER NOT NULL 2", "verse INTEGER NOT NULL 3", "color TEXT 0", "saved_at TEXT 0"]);
    await db.runAsync("INSERT INTO bible_marks (book, chapter, verse, color) VALUES ('JHN', 3, 16, 'rose')");
    await assert.rejects(() => db.runAsync("INSERT INTO bible_marks (book, chapter, verse, color) VALUES ('JHN', 3, 16, 'gold')"), /UNIQUE|PRIMARY/);
    await db.closeAsync();
  });

  // 2026-12-30: a group's days count from its start, which a journey read with one carries. What was there has none, and counts
  // from its own start until the server's list is read again.
  await test("version 14 (2026-12-30): a database of version 13 keeps its journeys, read alone or with a group, and each gains a day one that is empty", async (w) => {
    const database = w.use("@/db/database");
    const { MIGRATIONS } = w.use("@/db/schema");
    const db = await w.sqlite.module.openDatabaseAsync("version13.db");
    await database.migrate(db, MIGRATIONS.slice(0, 13));
    await db.runAsync(
      "INSERT INTO reading_journeys (id, plan_id, starts_on, created_at, finished_at, group_id, year_one) VALUES ('j1', 'traditional-order', '2026-12-19', '2026-12-19T09:00:00.000Z', NULL, 'g1', 2026), ('j2', 'balanced-1-year', '2026-12-28', '2026-12-28T09:00:00.000Z', NULL, NULL, NULL)",
    );
    await db.runAsync("INSERT INTO reading_progress (journey_id, day, position, read_at) VALUES ('j1', 353, 0, '2026-12-19T10:00:00.000Z')");
    await database.migrate(db);
    assert.equal((await db.getFirstAsync("PRAGMA user_version")).user_version, 14);
    const journeys = (await db.getAllAsync("SELECT id, starts_on, group_id, year_one, day_one FROM reading_journeys ORDER BY id")).map((row) => ({ ...row }));
    assert.deepEqual(journeys, [
      { id: "j1", starts_on: "2026-12-19", group_id: "g1", year_one: 2026, day_one: null },
      { id: "j2", starts_on: "2026-12-28", group_id: null, year_one: null, day_one: null },
    ]);
    assert.equal(await count(db, "reading_progress"), 1, "the ticks stay where they are");
    const column = (await db.getAllAsync("PRAGMA table_info(reading_journeys)")).find((row) => row.name === "day_one");
    assert.deepEqual([column.type, column.notnull], ["TEXT", 0]);
    // The repository's own write keeps it: a journey as the server gives it, with its group's start.
    await db.runAsync("UPDATE reading_journeys SET day_one = '2026-12-19' WHERE id = 'j1'");
    assert.equal((await db.getFirstAsync("SELECT day_one FROM reading_journeys WHERE id = 'j1'")).day_one, "2026-12-19");
    await db.closeAsync();
  });

  await test("a missing key for an existing file starts again with a new key and logs one code", async (w) => {
    const { database, outbox } = await openAs(w);
    await outbox.enqueue(text("a"));
    await database.closeUserDatabase();
    w.secure.items.clear();
    await database.openUserDatabase("user_a");
    assert.equal(await outbox.get("a"), null);
    assert.equal(w.sqlite.stats.deletes.length, 1);
    assert.ok(w.secure.items.has(`gracehush.dbkey.${sha16("user_a")}`));
    assert.ok(w.logs.includes("[db] db_key_reset"));
  });

  await test("a keychain that cannot be read does not delete anything", async (w) => {
    const { database, outbox } = await openAs(w);
    await outbox.enqueue(text("a"));
    await database.closeUserDatabase();
    w.secure.state.failRead = true;
    await assert.rejects(() => database.openUserDatabase("user_a"));
    assert.equal(w.sqlite.stats.deletes.length, 0);
    assert.equal(database.isDatabaseOpen(), false);
    w.secure.state.failRead = false;
    await database.openUserDatabase("user_a");
    assert.equal((await outbox.get("a")).text, WORDS);
  });

  await test("deleting a user's database removes the file, the sidecars and the key, and never throws", async (w) => {
    const { database } = await openAs(w);
    const name = `gracehush-${sha16("user_a")}.db`;
    await database.deleteUserDatabase("user_a");
    assert.equal(database.isDatabaseOpen(), false);
    assert.equal(w.sqlite.exists(name), false);
    assert.ok(!w.sqlite.files().some((file) => file.startsWith(name)));
    assert.equal(w.secure.items.size, 0);
    await database.deleteUserDatabase("user_a");
    await database.deleteUserDatabase("someone_never_seen");
  });

  await test("another user gets their own file and cannot see the first user's rows", async (w) => {
    const { database, outbox } = await openAs(w, "user_a");
    await outbox.enqueue(text("a"));
    await database.openUserDatabase("user_b");
    assert.equal(w.sqlite.openCount(), 1);
    assert.equal(await outbox.get("a"), null);
    assert.equal((await outbox.listPending()).length, 0);
    await database.openUserDatabase("user_a");
    assert.equal((await outbox.get("a")).text, WORDS);
    assert.equal(w.sqlite.files().filter((f) => f.endsWith(".db")).length, 2);
  });

  await test("opens, closes and deletes that overlap run one at a time and end consistent", async (w) => {
    const database = w.use("@/db/database");
    await Promise.all([
      database.openUserDatabase("user_a"),
      database.closeUserDatabase(),
      database.openUserDatabase("user_b"),
      database.deleteUserDatabase("user_a"),
      database.openUserDatabase("user_b"),
    ]);
    assert.equal(database.isDatabaseOpen(), true);
    assert.equal(w.sqlite.openCount(), 1);
    assert.equal(w.sqlite.exists(`gracehush-${sha16("user_a")}.db`), false);
    assert.equal(w.sqlite.exists(`gracehush-${sha16("user_b")}.db`), true);
  });
}

// ================================================================== field encryption
async function cryptoChecks() {
  await test("words are sealed with AES-GCM: a v1 token, never the same twice, and a changed or foreign token opens as nothing", async (w) => {
    const fieldCrypto = w.use("@/db/fieldCrypto");
    await assert.rejects(() => fieldCrypto.encryptText("x"), /not loaded/);
    assert.equal(await fieldCrypto.decryptText("v1.AAAA"), null);
    assert.equal(await fieldCrypto.loadFieldKey("h1", false), false);
    assert.equal(await fieldCrypto.loadFieldKey("h1", true), true);
    const a = await fieldCrypto.encryptText(WORDS);
    const b = await fieldCrypto.encryptText(WORDS);
    assert.ok(a.startsWith("v1.") && a !== b && !a.includes("secret"));
    assert.equal(await fieldCrypto.decryptText(a), WORDS);
    const emoji = "Lord, été ❤ 你好";
    assert.equal(await fieldCrypto.decryptText(await fieldCrypto.encryptText(emoji)), emoji);
    assert.equal(await fieldCrypto.decryptText(await fieldCrypto.encryptText("")), "");
    const tampered = a.slice(0, -4) + (a.endsWith("AAAA") ? "BBBB" : "AAAA");
    assert.equal(await fieldCrypto.decryptText(tampered), null);
    assert.equal(await fieldCrypto.decryptText("not a token"), null);
    // The right payload under another prefix is not one of ours either.
    assert.equal(await fieldCrypto.decryptText("v2." + a.slice(3)), null);
    assert.equal(await fieldCrypto.decryptText("v1.%%%"), null);
    // The same key is loaded again from the keychain, and a token made with it still opens.
    fieldCrypto.unloadFieldKey();
    assert.equal(await fieldCrypto.decryptText(a), null);
    assert.equal(await fieldCrypto.loadFieldKey("h1", false), true);
    assert.equal(await fieldCrypto.decryptText(a), WORDS);
    // Another user's key opens nothing of the first user's.
    await fieldCrypto.loadFieldKey("h2", true);
    assert.equal(await fieldCrypto.decryptText(a), null);
    await fieldCrypto.deleteStoredFieldKey("h1");
    assert.equal(w.secure.items.has("gracehush.dbkey.h1"), false);
  });
}

// ================================================================== outbox
async function outboxChecks() {
  await test("a written reflection is stored sealed, a double tap changes nothing, and a recording keeps no text", async (w) => {
    const { db, outbox } = await openAs(w);
    await outbox.enqueue(text("a"), 1000);
    await outbox.enqueue(text("a", "other words"), 2000);
    assert.equal(await count(db), 1);
    const stored = await row(db, "a");
    assert.ok(stored.text.startsWith("v1.") && !stored.text.includes("secret"));
    assert.equal(stored.status, "queued");
    assert.equal(stored.created_at, 1000);
    assert.equal((await outbox.get("a")).text, WORDS);
    await outbox.enqueue(audio("b"), 3000);
    const item = await outbox.get("b");
    assert.deepEqual([item.inputType, item.text, item.durationMs, item.mimeType], ["audio", null, 20000, "audio/mp4"]);
  });

  await test("a prayer (prompt 42) waits like a reflection: its kind, its name sealed like its words, the prayer an edit names, where it came from (prompt 44), and each list its kinds", async (w) => {
    const { db, outbox } = await openAs(w);
    await outbox.enqueue({ ...text("p", "Lord, guide my sister at her new job"), kind: "prayer", name: "Her new job" }, 1000);
    await outbox.enqueue({ ...text("e", "Lord, hold my sister close"), kind: "prayer", name: null, editOf: "server-e", origin: "today" }, 2000);
    await outbox.enqueue({ ...audio("v"), kind: "prayer", name: "Spoken for her", origin: "prayers" }, 3000);
    await outbox.enqueue({ ...text("r"), name: "a name on a reflection", editOf: "server-r", origin: "today" }, 4000);
    const stored = await row(db, "p");
    assert.equal(stored.kind, "prayer");
    assert.ok(stored.name.startsWith("v1.") && !stored.name.includes("Her new job"), "the name is sealed");
    const p = await outbox.get("p");
    assert.deepEqual([p.kind, p.name, p.text, p.serverEntryId], ["prayer", "Her new job", "Lord, guide my sister at her new job", null]);
    const e = await outbox.get("e");
    assert.deepEqual([e.kind, e.name, e.serverEntryId], ["prayer", null, "server-e"], "an edit names the prayer it changes");
    const v = await outbox.get("v");
    assert.deepEqual([v.kind, v.name, v.text], ["prayer", "Spoken for her", null]);
    const r = await outbox.get("r");
    assert.deepEqual([r.kind, r.name, r.serverEntryId], ["reflection", null, null], "a reflection keeps no name and names no prayer");
    // Prompt 44: an entry of the person's own says where it was saved from; one that does not say reads as Prayers; a reflection
    // has no origin, whatever it was given.
    assert.deepEqual([p.origin, e.origin, v.origin, r.origin], ["prayers", "today", "prayers", null]);
    assert.deepEqual([(await row(db, "p")).origin, (await row(db, "r")).origin], ["prayers", null], "stored as given, none for a reflection");
    await db.runAsync("UPDATE outbox SET origin = NULL WHERE client_entry_id = 'p'");
    assert.equal((await outbox.get("p")).origin, "prayers", "an item from before prompt 44 reads as Prayers");
    // Prompt 44: Today and Profile list every kind; Prayers reads the prayers.
    assert.deepEqual((await outbox.listPending()).map((one) => one.clientEntryId), ["r", "v", "e", "p"], "every kind, newest first");
    assert.deepEqual((await outbox.listPending("reflection")).map((one) => one.clientEntryId), ["r"]);
    assert.deepEqual((await outbox.listPending("prayer")).map((one) => one.clientEntryId), ["v", "e", "p"], "newest first");
    await db.execAsync("PRAGMA wal_checkpoint(TRUNCATE)");
    for (const name of w.sqlite.files()) {
      const bytes = fs.readFileSync(require("node:path").join(w.sqlite.dir, name));
      assert.ok(!bytes.includes("new job") && !bytes.includes("Spoken for her"), name);
    }
  });

  await test("a refused prayer (prompt 42) goes back with its new words and name, Try again moves only what needs the person, and a reflection's item never becomes a prayer's", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue({ ...text("p"), kind: "prayer", name: "First name" }, 1000);
    await outbox.markNeedsAction("p", "TOO_SHORT", 1500);
    await outbox.enqueue({ ...text("p", "a longer prayer for my sister"), kind: "prayer", name: "Second name" }, 2000);
    const again = await outbox.get("p");
    assert.deepEqual([again.status, again.text, again.name, again.createdAt], ["queued", "a longer prayer for my sister", "Second name", 1000]);
    assert.equal(await outbox.requeue("p", 3000), false, "a queued item is left as it is");
    await outbox.markNeedsAction("p", "AI_UNAVAILABLE", 3500);
    assert.equal(await outbox.requeue("p", 4000), true);
    const moved = await outbox.get("p");
    assert.deepEqual([moved.status, moved.attempts, moved.lastErrorCode, moved.nextAttemptAt], ["queued", 0, null, 4000]);
    assert.equal(await outbox.requeue("missing", 4000), false);
    await outbox.enqueue(text("r"), 5000);
    await outbox.markNeedsAction("r", "TOO_SHORT", 5500);
    await outbox.enqueue({ ...text("r", "now a prayer with other words"), kind: "prayer", name: "x" }, 6000);
    const still = await outbox.get("r");
    assert.deepEqual([still.kind, still.status, still.text, still.name], ["reflection", "needs_action", WORDS, null]);
  });

  await test("nothing the person wrote is readable in the database files", async (w) => {
    const { db, outbox, cache } = await openAs(w);
    await outbox.enqueue(text("a"));
    const entry = { id: "e1", clientEntryId: "a", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", inputType: "text", transcript: WORDS, dominantEmotion: null, status: "ready", isCrisis: false, scripture: null, devotional: null, prayer: null, failureCode: null, isLocalOnly: false };
    await cache.upsertEntry(entry);
    await db.execAsync("PRAGMA wal_checkpoint(TRUNCATE)");
    for (const name of w.sqlite.files()) {
      const bytes = fs.readFileSync(require("node:path").join(w.sqlite.dir, name));
      assert.ok(!bytes.includes("secret prayer"), name);
      assert.ok(!bytes.includes("my sister"), name);
    }
  });

  await test("a refused written reflection goes back in the queue with new words, and nothing else is rewritten", async (w) => {
    const { db, outbox } = await openAs(w);
    await outbox.enqueue(text("t"), 1000);
    await outbox.enqueue(audio("r"), 1000);
    await outbox.markNeedsAction("t", "TOO_SHORT", 1500);
    await outbox.markNeedsAction("r", "NO_SPEECH", 1500);
    await outbox.enqueue(text("t", "a longer prayer now"), 2000);
    const t = await outbox.get("t");
    assert.deepEqual([t.status, t.attempts, t.lastErrorCode, t.text, t.createdAt, t.nextAttemptAt], ["queued", 0, null, "a longer prayer now", 1000, 2000]);
    await outbox.enqueue(audio("r"), 2000);
    assert.equal((await outbox.get("r")).status, "needs_action");
    await outbox.enqueue(text("q"), 1000);
    await outbox.enqueue(text("q", "changed while queued"), 2000);
    assert.equal((await outbox.get("q")).text, WORDS);
    assert.equal(await count(db), 3);
  });

  await test("the oldest due reflection goes first; one that is not due, or not queued, never does", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue(text("c"), 3000);
    await outbox.enqueue(text("a"), 1000);
    await outbox.enqueue(text("b"), 2000);
    assert.equal((await outbox.nextDue(5000)).clientEntryId, "a");
    await outbox.markQueued("a", 9000, "NETWORK", 5000);
    assert.equal((await outbox.nextDue(5000)).clientEntryId, "b");
    assert.equal((await outbox.nextDue(500)), null);
    assert.equal(await outbox.nextAttemptAt(), 2000);
    await outbox.markNeedsAction("b", "NO_SPEECH", 5000);
    await outbox.markPausedAuth(5000);
    assert.equal(await outbox.nextDue(99999), null);
    assert.deepEqual((await outbox.listPending()).map((i) => i.clientEntryId), ["c", "b", "a"]);
  });

  await test("taking a reflection for sending counts the attempt once and only when it is queued", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue(text("a"), 1000);
    assert.equal(await outbox.markSending("a", 2000), true);
    assert.equal(await outbox.markSending("a", 2000), false);
    const item = await outbox.get("a");
    assert.deepEqual([item.status, item.attempts], ["sending", 1]);
    await outbox.resetSending(3000);
    assert.equal((await outbox.get("a")).status, "queued");
    assert.equal(await outbox.markSending("zzz", 2000), false);
  });

  await test("each way a reflection can stop keeps what the next step needs", async (w) => {
    const { outbox } = await openAs(w);
    for (const id of ["a", "b", "c", "d"]) await outbox.enqueue(text(id), 1000);
    await outbox.markLimitReached("a", "srv-1", 99000, 2000);
    await outbox.markNeedsAction("b", "TOO_SHORT", 2000);
    await outbox.markQueued("c", 8000, "NETWORK", 2000);
    const a = await outbox.get("a");
    assert.deepEqual([a.status, a.serverEntryId, a.limitResetsAt, a.lastErrorCode], ["limit_reached", "srv-1", 99000, "LIMIT_REACHED"]);
    assert.equal(await outbox.earliestLimitReset(), 99000);
    assert.equal((await outbox.get("b")).lastErrorCode, "TOO_SHORT");
    assert.equal(await outbox.exists("c"), true);
    assert.equal(await outbox.exists("nope"), false);
    await outbox.markPausedAuth(3000);
    assert.deepEqual((await outbox.listPending()).map((i) => [i.clientEntryId, i.status]).sort(), [["a", "limit_reached"], ["b", "needs_action"], ["c", "paused_auth"], ["d", "paused_auth"]]);
    assert.equal(await outbox.resumePausedAuth(4000), 2);
    assert.equal((await outbox.get("c")).attempts, 0);
    assert.equal(await outbox.resumeLimitReachedDue(98000), 0);
    assert.equal(await outbox.resumeLimitReachedDue(99000), 1);
    assert.equal((await outbox.get("a")).limitResetsAt, null);
    await outbox.markLimitReached("b", null, null, 5000);
    assert.equal(await outbox.resumeLimitReached(6000), 1);
    assert.deepEqual(await outbox.countsByStatus(), { queued: 4 });
  });

  await test("the unsent count leaves out what the free limit holds (the server has it)", async (w) => {
    const { outbox } = await openAs(w);
    for (const id of ["a", "b", "c"]) await outbox.enqueue(text(id));
    await outbox.markLimitReached("a", "srv", null, 1);
    await outbox.markNeedsAction("b", "NO_SPEECH", 1);
    assert.equal(await outbox.countUnsent(), 2);
  });

  await test("an id that looks like SQL is data, and the table constraints hold", async (w) => {
    const { db, outbox } = await openAs(w);
    const evil = "x'); DROP TABLE outbox;--";
    await outbox.enqueue(text(evil, "it's a \"quoted\" prayer; --"));
    assert.equal((await outbox.get(evil)).text, "it's a \"quoted\" prayer; --");
    assert.equal(await count(db), 1);
    await assert.rejects(() => db.runAsync("INSERT INTO outbox (client_entry_id, input_type, text, status, next_attempt_at, created_at, updated_at) VALUES ('x', 'text', 't', 'bogus', 1, 1, 1)"));
    await assert.rejects(() => db.runAsync("INSERT INTO outbox (client_entry_id, input_type, text, duration_ms, status, next_attempt_at, created_at, updated_at) VALUES ('y', 'text', 't', 5, 'queued', 1, 1, 1)"));
    await assert.rejects(() => db.runAsync("INSERT INTO outbox (client_entry_id, input_type, status, next_attempt_at, created_at, updated_at) VALUES ('z', 'audio', 'queued', 1, 1, 1)"));
  });

  await test("words that cannot be opened come back as null, and a damaged cache row is dropped without breaking the list", async (w) => {
    const { db, outbox, cache } = await openAs(w);
    await outbox.enqueue(text("a"));
    await db.runAsync("UPDATE outbox SET text = 'v1.AAAA' WHERE client_entry_id = 'a'");
    assert.equal((await outbox.get("a")).text, null);
    const make = (id, at) => ({ id, clientEntryId: null, createdAt: at, updatedAt: at, inputType: "text", transcript: null, dominantEmotion: null, status: "ready", isCrisis: false, scripture: null, devotional: null, prayer: null, failureCode: null, isLocalOnly: false });
    await cache.upsertEntry(make("e1", "2026-01-01T00:00:00.000Z"));
    await cache.upsertEntry(make("e2", "2026-01-02T00:00:00.000Z"));
    await db.runAsync("UPDATE entries_cache SET row_json = 'v1.garbage' WHERE id = 'e1'");
    assert.deepEqual((await cache.listEntries()).map((e) => e.id), ["e2"]);
    assert.equal(await count(db, "entries_cache"), 1);
    assert.ok(w.logs.includes("[db] cache_row_invalid"));
    const fieldCrypto = w.use("@/db/fieldCrypto");
    await db.runAsync("UPDATE entries_cache SET row_json = ? WHERE id = 'e2'", await fieldCrypto.encryptText('{"id": 5}'));
    assert.equal(await cache.getEntry("e2"), null);
    assert.equal(await count(db, "entries_cache"), 0);
  });
}

// ================================================================== read cache
async function cacheChecks() {
  await test("the cache keeps the newest entries, their affirmations, and nothing that was not stored", async (w) => {
    const { db, cache } = await openAs(w);
    const { entryFor, affirmationsFor } = require("./world.cjs");
    for (let i = 1; i <= 5; i += 1) {
      const entry = entryFor({ clientEntryId: `c${i}`, inputType: "text" }, { id: `e${i}`, createdAt: `2026-01-0${i}T00:00:00.000Z`, updatedAt: `2026-01-0${i}T00:00:00.000Z` });
      await cache.upsertEntry(entry);
      await cache.upsertAffirmations(entry.id, affirmationsFor(entry.id));
    }
    assert.deepEqual((await cache.listEntries(2)).map((e) => e.id), ["e5", "e4"]);
    assert.equal((await cache.getEntryByClientId("c3")).id, "e3");
    assert.equal((await cache.getEntry("missing")), null);
    assert.deepEqual((await cache.listAffirmationsForEntry("e2")).map((a) => a.slot), ["morning", "afternoon", "evening"]);
    await cache.upsertEntry({ ...(await cache.getEntry("e3")), status: "failed" });
    assert.equal(await count(db, "entries_cache"), 5);
    assert.equal((await cache.getEntry("e3")).status, "failed");
    assert.equal(await cache.pruneEntries(2), 3);
    assert.deepEqual((await cache.listEntries()).map((e) => e.id), ["e5", "e4"]);
    assert.equal(await count(db, "affirmations_cache"), 6);
    await cache.removeEntry("e5");
    assert.equal(await count(db, "affirmations_cache"), 3);
    await cache.clearAll();
    assert.equal(await count(db, "entries_cache") + (await count(db, "affirmations_cache")), 0);
  });
}

// ================================================================== policy, stores, pending cards, connectivity
async function pureChecks() {
  await test("every error code has one action, an unknown code is retried, and the delays grow with jitter and minimums", async (w) => {
    const { classify, retryDelayMs, BACKOFF_MS } = w.use("@/services/syncPolicy");
    const expected = { NETWORK: "retry", AI_UNAVAILABLE: "retry", INTERNAL: "retry", RATE_LIMITED: "retry", ALREADY_PROCESSING: "retry", UNKNOWN: "retry", LIMIT_REACHED: "limit", UNAUTHORIZED: "pause_auth", TOO_SHORT: "needs_action", NO_SPEECH: "needs_action", PAYLOAD_TOO_LARGE: "needs_action", INVALID_REQUEST: "needs_action", AUDIO_NOT_FOUND: "needs_action", METHOD_NOT_ALLOWED: "needs_action", UNREADABLE: "needs_action" };
    for (const [code, action] of Object.entries(expected)) assert.equal(classify(code), action, code);
    assert.equal(classify("SOMETHING_NEW"), "retry");
    assert.deepEqual([...BACKOFF_MS], [5000, 15000, 60000, 300000, 900000, 3600000]);
    const mid = () => 0.5;
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 40].map((n) => retryDelayMs("NETWORK", n, mid)), [5000, 15000, 60000, 300000, 900000, 3600000, 3600000, 3600000]);
    assert.equal(retryDelayMs("NETWORK", 0, mid), 5000);
    assert.equal(retryDelayMs("NETWORK", 1, () => 0), 4000);
    assert.equal(retryDelayMs("NETWORK", 1, () => 1), 6000);
    assert.equal(retryDelayMs("RATE_LIMITED", 1, mid), 60000);
    assert.equal(retryDelayMs("RATE_LIMITED", 3, mid), 60000);
    assert.equal(retryDelayMs("RATE_LIMITED", 4, mid), 300000);
    assert.equal(retryDelayMs("ALREADY_PROCESSING", 1, mid), 30000);
    assert.equal(retryDelayMs("ALREADY_PROCESSING", 3, mid), 60000);
  });

  await test("offline facts: unknown counts as online for sending and shows no banner, and a failed request clears with the next network event", async (w) => {
    const store = w.use("@/store/offlineStore");
    const { useOfflineStore, selectIsOnline, selectCanSend } = store;
    const s = (netConnected, netReachable, unreachable = false) => ({ netConnected, netReachable, unreachable });
    assert.equal(selectIsOnline(s(null, null)), null);
    assert.equal(selectCanSend(s(null, null)), true);
    assert.equal(selectIsOnline(s(true, null)), true);
    assert.equal(selectIsOnline(s(true, true)), true);
    assert.equal(selectIsOnline(s(false, null)), false);
    assert.equal(selectIsOnline(s(true, false)), false);
    assert.equal(selectCanSend(s(true, false)), false);
    assert.equal(selectIsOnline(s(true, true, true)), false);
    assert.equal(selectCanSend(s(true, true, true)), true);
    useOfflineStore.getState().setUnreachable(true);
    useOfflineStore.getState().setNet(true, true);
    assert.equal(useOfflineStore.getState().unreachable, false);
    useOfflineStore.getState().setDatabase("failed");
    assert.deepEqual([useOfflineStore.getState().dbReady, useOfflineStore.getState().dbFailed], [false, true]);
    useOfflineStore.getState().setDatabase("ready");
    assert.deepEqual([useOfflineStore.getState().dbReady, useOfflineStore.getState().dbFailed], [true, false]);
  });

  await test("connectivity: one listener, the first answer is kept as unknown, and a failed request marks the network until it answers", async (w) => {
    const connectivity = w.use("@/services/connectivity");
    const { useOfflineStore } = w.use("@/store/offlineStore");
    connectivity.startConnectivity();
    connectivity.startConnectivity();
    assert.equal(w.net.count(), 1);
    assert.deepEqual([useOfflineStore.getState().netConnected, useOfflineStore.getState().netReachable], [null, null]);
    w.net.emit({ isConnected: true, isInternetReachable: false });
    assert.deepEqual([useOfflineStore.getState().netConnected, useOfflineStore.getState().netReachable], [true, false]);
    connectivity.markUnreachable();
    assert.equal(useOfflineStore.getState().unreachable, true);
    connectivity.markReachable();
    assert.equal(useOfflineStore.getState().unreachable, false);
    connectivity.markUnreachable();
    w.net.emit({ isInternetReachable: true });
    assert.equal(useOfflineStore.getState().unreachable, false);
    connectivity.stopConnectivity();
    assert.equal(w.net.count(), 0);
  });

  await test("an outbox item is listed as an entry-shaped card without its words, and a server copy of it never shows twice", async (w) => {
    const { toPendingEntry, mergePending } = w.use("@/data/pendingEntries");
    const item = (id, status, createdAt, extra = {}) => ({ clientEntryId: id, inputType: "text", text: WORDS, durationMs: null, mimeType: null, status, attempts: 0, nextAttemptAt: 0, lastErrorCode: null, serverEntryId: null, limitResetsAt: null, kind: "reflection", name: null, origin: null, createdAt, ...extra });
    const shown = (s) => toPendingEntry(item("a", s, 1_700_000_000_000));
    assert.deepEqual(["queued", "sending", "needs_action", "limit_reached", "paused_auth"].map((s) => shown(s).status), ["pending", "processing", "failed", "pending", "pending"]);
    const card = shown("queued");
    assert.deepEqual([card.id, card.clientEntryId, card.transcript, card.isLocalOnly, card.isCrisis, card.devotional, card.scripture, card.prayer], ["a", "a", null, true, false, null, null, null]);
    assert.ok(!JSON.stringify(card).includes("secret"));
    assert.equal(toPendingEntry(item("b", "limit_reached", 1_700_000_000_000, { limitResetsAt: Date.UTC(2026, 9, 26) })).pending.resetsAt, "2026-10-26T00:00:00.000Z");
    // Prompt 44: an entry of the person's own is a card with its words, its name and its day (Prayers' waiting card on Today), and
    // its pending part says which tab it came from; a reflection's card still shows no words.
    const own = toPendingEntry(item("p", "queued", 1_700_000_000_000, { kind: "prayer", name: "Mum", origin: "today" }));
    assert.deepEqual([own.prayedAt, own.name, own.transcript, own.pending.origin, own.status], ["2023-11-14T22:13:20.000Z", "Mum", WORDS, "today", "pending"]);
    assert.deepEqual([card.prayedAt, card.name, card.pending.origin], [null, null, null], "a reflection's card has no day, no name and no origin");
    const server = (id, clientEntryId, at) => ({ id, clientEntryId, createdAt: new Date(at).toISOString() });
    const merged = mergePending([server("s1", null, 1000), server("s2", "a", 3000), server("s3", "z", 2000)], [toPendingEntry(item("a", "queued", 4000)), toPendingEntry(item("b", "queued", 500))]);
    assert.deepEqual(merged.map((e) => e.id), ["a", "s3", "s1", "b"]);
  });
}

// ================================================================== sync engine
async function engineChecks() {
  await test("reflections are prepared one at a time, oldest first, and a prepared one is cached, dequeued and its recording deleted, in that order", async (w) => {
    const { outbox, cache, db } = await openAs(w);
    const order = [];
    const spy = (target, name, label) => {
      const original = target[name];
      target[name] = async (...args) => {
        order.push(label);
        return original(...args);
      };
    };
    spy(cache, "upsertEntry", "cache");
    spy(cache, "upsertAffirmations", "affirmations");
    spy(outbox, "remove", "remove");
    spy(w.recordings.module, "deleteRecording", "recording");
    await outbox.enqueue(audio("a"), 1000);
    await outbox.enqueue(text("b"), 2000);
    await outbox.enqueue(audio("c"), 3000);
    for (const id of ["a", "c"]) w.recordings.files.set(id, clock.now);
    await startEngine(w);
    assert.deepEqual(w.processor.calls.map((c) => c.id), ["a", "b", "c"]);
    assert.equal(w.processor.maxConcurrent, 1);
    assert.equal(await count(db), 0);
    assert.equal(w.recordings.files.size, 0);
    assert.deepEqual(order.slice(0, 4), ["cache", "affirmations", "remove", "recording"]);
    assert.deepEqual((await cache.listEntries()).map((e) => e.id).sort(), ["entry-a", "entry-b", "entry-c"]);
    assert.equal((await cache.listAffirmationsForEntry("entry-b")).length, 3);
  });

  await test("a mock processor's entries are not written to the cache", async (w) => {
    const { outbox, cache, db } = await openAs(w);
    w.processor.isMock = true;
    await outbox.enqueue(text("a"));
    await startEngine(w);
    assert.equal(w.processor.calls.length, 1);
    assert.equal(await count(db), 0);
    assert.equal((await cache.listEntries()).length, 0);
  });

  await test("a failed call is tried again at about 5 s, then 15 s, then success, and never while the app is in the background", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue(text("a"));
    w.processor.script = [{ ok: false, code: "NETWORK" }, { ok: false, code: "NETWORK" }];
    const t0 = clock.now;
    const { engine } = await startEngine(w);
    let item = await outbox.get("a");
    assert.deepEqual([item.status, item.attempts, item.lastErrorCode], ["queued", 1, "NETWORK"]);
    assert.ok(item.nextAttemptAt >= t0 + 4000 && item.nextAttemptAt <= t0 + 6000, String(item.nextAttemptAt - t0));
    await advance(3000);
    assert.equal(w.processor.calls.length, 1);
    await advance(3200);
    assert.equal(w.processor.calls.length, 2);
    item = await outbox.get("a");
    assert.equal(item.attempts, 2);
    const t2 = w.processor.calls[1].at;
    assert.ok(item.nextAttemptAt >= t2 + 12000 - 1 && item.nextAttemptAt <= t2 + 18000 + 1, String(item.nextAttemptAt - t2));
    w.appState.emit("background");
    await engine.syncNow("manual");
    await advance(120000);
    assert.equal(w.processor.calls.length, 2);
    w.appState.emit("active");
    await settle();
    assert.equal(w.processor.calls.length, 3);
    assert.equal(await outbox.get("a"), null);
  });

  await test("a busy server and a rate limit wait at least 30 and 60 seconds", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue(text("a"), 1000);
    await outbox.enqueue(text("b"), 2000);
    w.processor.script = [{ ok: false, code: "ALREADY_PROCESSING" }, { ok: false, code: "RATE_LIMITED" }];
    const t0 = clock.now;
    await startEngine(w);
    assert.ok((await outbox.get("a")).nextAttemptAt >= t0 + 24000);
    assert.ok((await outbox.get("b")).nextAttemptAt >= t0 + 48000);
  });

  await test("the free limit holds a reflection until the plan is paid or the week ends, and never retries it by itself", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue(text("a"));
    const resets = new Date(clock.now + 3_600_000).toISOString();
    w.processor.script = [{ ok: false, code: "LIMIT_REACHED", entryId: "srv-1", resetsAt: resets }];
    const { engine } = await startEngine(w);
    let item = await outbox.get("a");
    assert.deepEqual([item.status, item.serverEntryId, item.limitResetsAt], ["limit_reached", "srv-1", Date.parse(resets)]);
    await advance(1_800_000);
    assert.equal(w.processor.calls.length, 1);
    await engine.resumeAfterUpgrade();
    await settle();
    assert.equal((await outbox.get("a")).status, "limit_reached");
    w.world.tier = "pro";
    await engine.resumeAfterUpgrade();
    await settle();
    assert.equal(w.processor.calls.length, 2);
    assert.equal(await outbox.get("a"), null);
  });

  await test("a held reflection goes again when its week resets, by the timer", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue(text("a"));
    w.processor.script = [{ ok: false, code: "LIMIT_REACHED", resetsAt: new Date(clock.now + 3_600_000).toISOString() }];
    await startEngine(w);
    await advance(3_599_000);
    assert.equal(w.processor.calls.length, 1);
    await advance(3000);
    await settle();
    assert.equal(w.processor.calls.length, 2);
    assert.equal(await outbox.get("a"), null);
  });

  await test("a refused session pauses everything without sending the rest, and the next visit asks again once", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue(text("a"), 1000);
    await outbox.enqueue(text("b"), 2000);
    w.processor.script = [{ ok: false, code: "UNAUTHORIZED" }];
    await startEngine(w);
    assert.deepEqual(w.processor.calls.map((c) => c.id), ["a"]);
    assert.deepEqual((await outbox.listPending()).map((i) => i.status), ["paused_auth", "paused_auth"]);
    await advance(3_600_000);
    assert.equal(w.processor.calls.length, 1);
    w.appState.emit("background");
    w.appState.emit("active");
    await settle();
    assert.deepEqual(w.processor.calls.map((c) => c.id), ["a", "a", "b"]);
    assert.equal(await count((await openAs(w)).db), 0);
  });

  await test("a refusal only the person can fix is never retried, tells the waiting screen, and a rewritten one is sent again", async (w) => {
    const { outbox } = await openAs(w);
    const { engine } = await startEngine(w);
    await outbox.enqueue(text("a", "hi"));
    w.processor.script = [{ ok: false, code: "TOO_SHORT" }];
    const result = await engine.syncAndWait("a");
    assert.deepEqual(result, { kind: "needs_action", code: "TOO_SHORT" });
    await advance(3_600_000);
    assert.equal(w.processor.calls.length, 1);
    await outbox.enqueue(text("a", "a longer prayer for you"));
    const again = await engine.syncAndWait("a");
    assert.equal(again.kind, "ready");
    assert.equal(w.processor.calls.length, 2);
    assert.equal(await outbox.get("a"), null);
  });

  await test("nothing is sent while the phone is offline, and the first answer of NetInfo (unknown) does not stop it", async (w) => {
    const { outbox } = await openAs(w);
    const connectivity = w.use("@/services/connectivity");
    connectivity.startConnectivity();
    w.net.emit({ isConnected: false, isInternetReachable: false });
    await outbox.enqueue(text("a"));
    const { engine } = await startEngine(w);
    await engine.syncNow("manual");
    await advance(60000);
    assert.equal(w.processor.calls.length, 0);
    w.net.emit({ isConnected: true, isInternetReachable: true });
    await settle();
    assert.equal(w.processor.calls.length, 1);
  });

  await test("a reflection left in 'sending' by a closed app is queued again and sent once, with the same id", async (w) => {
    const { outbox, db } = await openAs(w);
    await outbox.enqueue(text("a"));
    await db.runAsync("UPDATE outbox SET status = 'sending', attempts = 1 WHERE client_entry_id = 'a'");
    await startEngine(w);
    assert.deepEqual(w.processor.calls.map((c) => c.id), ["a"]);
    assert.equal(await count(db), 0);
  });

  await test("an answer that arrives after sign-out is ignored: nothing is written and nothing is deleted", async (w) => {
    const { outbox, cache } = await openAs(w);
    await outbox.enqueue(audio("a"));
    w.recordings.files.set("a", clock.now);
    let release;
    w.processor.script = [() => new Promise((resolve) => (release = () => resolve(w.processor.ok({ clientEntryId: "a", inputType: "audio" }))))];
    let wrote = 0;
    const original = cache.upsertEntry;
    cache.upsertEntry = async (...args) => {
      wrote += 1;
      return original(...args);
    };
    const { session } = await startEngine(w);
    assert.equal(w.processor.concurrent, 1);
    await session.endOfflineSession();
    release();
    await settle();
    assert.equal(wrote, 0);
    assert.equal(w.recordings.files.has("a"), true);
    assert.equal(w.use("@/db/database").isDatabaseOpen(), false);
  });

  // Since 2026-11-09 New Entry waits NEW_ENTRY_WAIT_MS (3 s since 2026-11-10): a reflection that takes longer, the usual case,
  // goes to Journal, where its card shows the progress, and the engine goes on without the screen.
  await test("the waiting screen is told how it ended, gives up after 3 seconds, and the engine goes on without it", async (w) => {
    const { outbox } = await openAs(w);
    const { engine } = await startEngine(w);
    await outbox.enqueue(text("a"));
    const crisis = await engine.syncAndWait("a");
    assert.equal(crisis.kind, "ready");
    assert.equal(crisis.isCrisis, false);
    await outbox.enqueue(text("b"));
    w.processor.script = [(item) => Promise.resolve(w.processor.ok(item, { isCrisis: true }))];
    const second = await engine.syncAndWait("b");
    assert.deepEqual([second.kind, second.entryId, second.isCrisis], ["ready", "entry-b", true]);
    await outbox.enqueue(text("c"));
    w.processor.script = [{ ok: false, code: "LIMIT_REACHED", entryId: "srv-c", resetsAt: new Date(clock.now + 1e6).toISOString() }];
    assert.deepEqual(await engine.syncAndWait("c"), { kind: "limit", entryId: "srv-c" });
    await outbox.enqueue(text("d"));
    let finish;
    w.processor.script = [() => new Promise((resolve) => (finish = () => resolve(w.processor.ok({ clientEntryId: "d", inputType: "text" }))))];
    const stages = [];
    let outcome = null;
    engine.syncAndWait("d", { onStage: (s) => stages.push(s) }).then((value) => (outcome = value));
    assert.equal(engine.WAIT_MS, 3_000, "the handoff is three seconds");
    await advance(2_900);
    assert.equal(outcome, null);
    await advance(200);
    assert.deepEqual(outcome, { kind: "later" });
    assert.deepEqual(stages, ["receiving"]);
    finish();
    await settle();
    assert.equal(await outbox.get("d"), null);
    w.use("@/services/offlineSession").endOfflineSession();
    await settle();
    assert.deepEqual(await engine.syncAndWait("zzz"), { kind: "later" });
  });

  await test("a call that never answers counts as no answer after 200 seconds, and one that throws is tried again", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue(text("a"), 1000);
    await outbox.enqueue(text("b"), 2000);
    w.processor.script = [() => new Promise(() => undefined), () => Promise.reject(new Error("boom with secret words"))];
    await startEngine(w);
    assert.equal(w.processor.calls.length, 1);
    await advance(199_000);
    assert.equal((await outbox.get("a")).status, "sending");
    await advance(2000);
    await settle();
    assert.equal((await outbox.get("a")).lastErrorCode, "NETWORK");
    assert.equal(w.processor.calls.filter((c) => c.id === "b").length, 1);
    assert.equal((await outbox.get("b")).lastErrorCode, "UNKNOWN");
    assert.ok(!w.logs.some((line) => line.includes("secret")));
  });

  await test("a reflection saved while another is being prepared is prepared after it, in the same run", async (w) => {
    const { outbox } = await openAs(w);
    await outbox.enqueue(text("a"), 1000);
    let release;
    w.processor.script = [() => new Promise((resolve) => (release = () => resolve(w.processor.ok({ clientEntryId: "a", inputType: "text" }))))];
    const { engine } = await startEngine(w);
    await outbox.enqueue(text("b"), 2000);
    await engine.syncNow("submit");
    release();
    await settle();
    assert.deepEqual(w.processor.calls.map((c) => c.id), ["a", "b"]);
    assert.equal(w.processor.maxConcurrent, 1);
  });

  await test("words that cannot be read are never sent: the reflection needs the person", async (w) => {
    const { outbox, db } = await openAs(w);
    await outbox.enqueue(text("a"));
    await db.runAsync("UPDATE outbox SET text = 'v1.AAAA' WHERE client_entry_id = 'a'");
    await startEngine(w);
    assert.equal(w.processor.calls.length, 0);
    const item = await outbox.get("a");
    assert.deepEqual([item.status, item.lastErrorCode], ["needs_action", "UNREADABLE"]);
  });

  await test("discarding a reflection removes the item and its recording and tells the lists", async (w) => {
    const { outbox } = await openAs(w);
    const { engine } = await startEngine(w);
    await outbox.enqueue(audio("a"));
    w.recordings.files.set("a", clock.now);
    let changed = 0;
    engine.subscribe((event) => event.type === "changed" && (changed += 1));
    await engine.discardItem("a");
    assert.equal(await outbox.get("a"), null);
    assert.equal(w.recordings.files.has("a"), false);
    assert.ok(changed >= 1);
  });

  await test("a recording with no queue item that is over a week old goes, and every other recording stays", async (w) => {
    const { outbox } = await openAs(w);
    const { cleanOldRecordings } = w.use("@/services/recordingCleanup");
    const day = 86_400_000;
    const now = clock.now;
    w.recordings.files.set("old-orphan", now - 8 * day);
    w.recordings.files.set("old-queued", now - 8 * day);
    w.recordings.files.set("young-orphan", now - day);
    w.recordings.files.set("unknown-age", 0);
    await outbox.enqueue(audio("old-queued"));
    assert.equal(await cleanOldRecordings(now), 1);
    assert.deepEqual([...w.recordings.files.keys()].sort(), ["old-queued", "unknown-age", "young-orphan"]);
    w.use("@/services/offlineSession");
    assert.equal(await cleanOldRecordings(now), 0);
  });

  await test("the session starts the engine once the database is ready, fails visibly, and a stale open never starts anything", async (w) => {
    const { session } = { session: w.use("@/services/offlineSession") };
    const store = w.use("@/store/offlineStore").useOfflineStore;
    const engine = w.use("@/services/syncEngine");
    w.sqlite.stats.failOpen = true;
    await session.startOfflineSession("user_a");
    assert.deepEqual([store.getState().dbReady, store.getState().dbFailed, engine.isSyncEngineStarted()], [false, true, false]);
    w.sqlite.stats.failOpen = false;
    await session.startOfflineSession("user_a");
    assert.deepEqual([store.getState().dbReady, store.getState().dbFailed, engine.isSyncEngineStarted()], [true, false, true]);
    await session.endOfflineSession();
    assert.deepEqual([store.getState().dbReady, engine.isSyncEngineStarted(), w.use("@/db/database").isDatabaseOpen()], [false, false, false]);
    const opening = session.startOfflineSession("user_b");
    const ending = session.endOfflineSession();
    await Promise.all([opening, ending]);
    assert.deepEqual([store.getState().dbReady, engine.isSyncEngineStarted(), w.use("@/db/database").isDatabaseOpen()], [false, false, false]);
  });

  await test("nothing in the log is a word the person wrote, an id, a user, a path or a key", async (w) => {
    const { outbox } = await openAs(w, "user_secret_id");
    await outbox.enqueue(text("entry-id-1"));
    await outbox.enqueue(audio("entry-id-2"));
    w.processor.script = [{ ok: false, code: "NETWORK" }, { ok: false, code: "LIMIT_REACHED", resetsAt: new Date(clock.now + 1e6).toISOString() }];
    await startEngine(w, "user_secret_id");
    await advance(10000);
    assert.ok(w.logs.length > 0);
    for (const line of w.logs) {
      for (const bad of ["secret", "entry-id", "recordings", ".db", "gracehush.dbkey", "sister"]) assert.ok(!line.includes(bad), `${bad} in: ${line}`);
    }
  });
}

// ================================================================== sign out
async function accountChecks() {
  await test("signing out stops the engine first, then deletes the database file, its key and every recording, and clears the affirmations", async (w) => {
    const order = [];
    const extra = {
      "@/data/journalRepository": { __esModule: true, getKnownTier: () => "free", simulateWrite: async () => undefined },
      "@/services/profileSync": { __esModule: true, cancelProfileSync: () => order.push("cancel profile sync") },
      "@/services/supabaseClient": { __esModule: true, getSupabaseUserId: () => "user_a" },
      "@/store/onboardingStore": { __esModule: true, useOnboardingStore: { getState: () => ({ discardUnsyncedReminders: () => order.push("reminders") }) } },
      "@/store/playerStore": { __esModule: true, usePlayerStore: { getState: () => ({ stop: () => order.push("player") }) } },
      // Step 26: the devotionals downloaded to the phone go too (expo-file-system cannot load in plain Node).
      "@/services/devotionalAudio": { __esModule: true, deleteAllDevotionalAudio: async () => void order.push("devotional audio") },
      "@/store/profilePrefsStore": { __esModule: true, useProfilePrefsStore: { getState: () => ({ forgetUser: () => undefined }) } },
      // Step 28: the affirmation notifications go too (expo-notifications cannot load in plain Node).
      "@/services/affirmationScheduler": { __esModule: true, clearAffirmations: async () => void order.push("affirmations") },
      // 2026-11-18: the trial-end reminder goes too (expo-notifications cannot load in plain Node).
      "@/services/trialReminder": { __esModule: true, clearTrialReminder: async () => void order.push("trial reminder") },
      // Prompt 45: the reading plans daily reminder goes too (expo-notifications cannot load in plain Node).
      "@/services/readingReminder": { __esModule: true, clearReadingReminder: async () => void order.push("reading reminder") },
      // Step 30: the plan watch stops and RevenueCat logs out (react-native-purchases and expo cannot load in plain Node).
      "@/services/subscriptionSync": { __esModule: true, stopPlanWatch: () => void order.push("plan watch") },
      "@/services/revenuecat": { __esModule: true, endRevenueCatSession: async () => void order.push("revenuecat") },
      // Step 33: Realtime stops first, before the database and the token go (the service needs react-native and a socket).
      "@/services/realtime": { __esModule: true, stopRealtime: async () => void order.push("realtime stopped") },
      // Prompt 48: the phone's push token goes next, while the session still works (expo-notifications cannot load here).
      "@/services/pushRegistration": { __esModule: true, removePushTokenAtSignOut: async () => void order.push("push token removed") },
      // Prompt 48: the groups' facts follow the reading plans' screens, which plain Node cannot load (react-navigation).
      "@/services/groupFacts": { __esModule: true, shareGroupFacts: async () => undefined, forgetSentFacts: () => undefined },
      // Step 34: analytics resets last, with nothing queued for the account that left (PostHog cannot load in plain Node).
      "@/services/analytics": { __esModule: true, resetAnalytics: async () => void order.push("analytics reset"), track: () => undefined },
      // Step 38: Scholar's voice stops and its parts go, and the session's turns are forgotten (expo-audio cannot load here).
      "@/services/scholarPlayer": { __esModule: true, clearScholarAudio: () => void order.push("scholar audio"), stopScholarAudio: () => undefined },
      "@/data/scholarRepository": { __esModule: true, forgetScholarSession: () => void order.push("scholar session") },
      // 2026-11-20: the picture of the word card made for the last share goes too (expo-file-system cannot load in plain Node).
      "@/services/wordCardShare": { __esModule: true, deleteWordPictures: () => void order.push("word picture") },
      // Step 39: a live talk ends first, while the session still works (the talk service needs expo-keep-awake and expo-audio).
      "@/services/scholarTalk": { __esModule: true, endLiveTalk: async () => void order.push("talk ended") },
      // Prompt 46: the day's readings stop and the parts downloaded to this phone go (expo-audio's playlist cannot load here).
      "@/services/readingPlayer": { __esModule: true, clearReadingAudio: async () => void order.push("reading audio") },
      // Prompt 58: then the guided prayer's words and parts go.
      "@/services/guidedPrayer": { __esModule: true, forgetGuidedPrayer: () => void order.push("guided prayer") },
      // Prompt 51: the verse of the day's voice stops and its file goes (expo-audio and expo-file-system cannot load here).
      "@/services/verseAudio": { __esModule: true, clearVerseAudio: () => void order.push("verse audio") },
      // Prompt 53: what is on its way of the whole Bible stops, then its files go (supabase/tests/bible-search runs the real ones).
      "@/services/wholeBible": { __esModule: true, stopWholeBible: () => void order.push("whole Bible stopped") },
      "@/db/bibleText": { __esModule: true, clearBibleText: async () => void order.push("whole Bible") },
    };
    const mod = makeWorld2(w, extra);
    const database = mod.use("@/db/database");
    const engine = mod.use("@/services/syncEngine");
    await mod.use("@/services/offlineSession").startOfflineSession("user_a");
    await settle();
    await mod.use("@/db/outbox").enqueue(text("a"));
    w.recordings.files.set("a", clock.now);
    // Prompt 43: the Bible tab's last chapter is this account's too (the real store, over the loader's AsyncStorage).
    const bible = mod.use("@/store/bibleStore").useBibleStore;
    bible.getState().setLast({ bookId: "JHN", chapter: 3 });
    const originalStop = engine.stopSyncEngine;
    engine.stopSyncEngine = () => {
      order.push("engine stopped");
      return originalStop();
    };
    const originalDelete = database.deleteUserDatabase;
    database.deleteUserDatabase = async (id) => {
      order.push("database deleted");
      return originalDelete(id);
    };
    await mod.use("@/services/account").signOutCleanup();
    assert.ok(order.indexOf("engine stopped") < order.indexOf("database deleted"), order.join(" > "));
    assert.equal(order[0], "talk ended", `a live talk ends before anything else: ${order.join(" > ")}`);
    assert.equal(order[1], "realtime stopped", `Realtime stops next: ${order.join(" > ")}`);
    assert.equal(order[2], "push token removed", `the push token goes first after them, while the session works: ${order.join(" > ")}`);
    assert.equal(order.filter((step) => step === "push token removed").length, 1, "the push token is removed once");
    assert.equal(engine.isSyncEngineStarted(), false);
    assert.equal(database.isDatabaseOpen(), false);
    assert.equal(w.sqlite.exists(`gracehush-${sha16("user_a")}.db`), false);
    assert.equal(w.secure.items.size, 0);
    assert.equal(w.recordings.files.size, 0);
    assert.ok(order.includes("player") && order.includes("reminders") && order.includes("cancel profile sync"));
    assert.ok(order.indexOf("player") < order.indexOf("devotional audio"), `the player stops before its files go: ${order.join(" > ")}`);
    assert.ok(
      order.includes("scholar audio") && order.includes("scholar session"),
      `Scholar's voice, its parts and its session go too: ${order.join(" > ")}`,
    );
    assert.equal(order.filter((step) => step === "word picture").length, 1, `the picture of the word card made for the last share goes too, once: ${order.join(" > ")}`);
    assert.ok(
      order.indexOf("devotional audio") < order.indexOf("reading audio"),
      `the day's readings stop and their parts go after the devotional's files: ${order.join(" > ")}`,
    );
    assert.equal(order.filter((step) => step === "reading audio").length, 1, "the readings' parts go once");
    assert.equal(order.filter((step) => step === "guided prayer").length, 1, "the guided prayer's words and parts go once");
    assert.ok(order.indexOf("reading audio") < order.indexOf("guided prayer"), `the prayer stops before its files go: ${order.join(" > ")}`);
    assert.equal(order.filter((step) => step === "verse audio").length, 1, "the verse of the day's file goes once");
    assert.deepEqual(order.filter((step) => step.startsWith("whole Bible")), ["whole Bible stopped", "whole Bible"], "the whole Bible stops coming, then its files go, once");
    assert.equal(order.filter((step) => step === "affirmations").length, 1, "the affirmation notifications are cleared once");
    assert.equal(order.filter((step) => step === "trial reminder").length, 1, "the trial reminder is cleared once");
    assert.equal(order.filter((step) => step === "reading reminder").length, 1, "the reading reminder is cleared once");
    assert.ok(
      order.indexOf("trial reminder") < order.indexOf("reading reminder") && order.indexOf("reading reminder") < order.indexOf("plan watch"),
      `the reading reminder is cleared after the trial reminder and before the plan watch stops: ${order.join(" > ")}`,
    );
    assert.ok(
      order.indexOf("affirmations") < order.indexOf("trial reminder") && order.indexOf("trial reminder") < order.indexOf("plan watch"),
      `the trial reminder is cleared after the affirmations and before the plan watch stops: ${order.join(" > ")}`,
    );
    assert.ok(order.indexOf("plan watch") >= 0 && order.indexOf("plan watch") < order.indexOf("revenuecat"), `the plan watch stops before RevenueCat logs out: ${order.join(" > ")}`);
    assert.equal(order[order.length - 1], "analytics reset", `analytics resets last: ${order.join(" > ")}`);
    assert.equal(bible.getState().last, null, "the Bible's last chapter is forgotten, so the next account opens at the books");
    await mod.use("@/services/account").signOutCleanup();
  });
}

// A second module environment that shares this world's fakes and adds fakes of its own.
function makeWorld2(w, extra) {
  const { makeEnv } = require("../profile-sync/loader.cjs");
  const fakes = {
    "expo-sqlite": w.sqlite.module,
    "expo-crypto": require("./world.cjs").makeCrypto(),
    "expo-secure-store": w.secure.module,
    "@react-native-community/netinfo": w.net.module,
    "react-native": w.appState.module,
    "@/services/recordingFiles": w.recordings.module,
    "@/services/entryProcessor": w.processor.module,
    ...extra,
  };
  return makeEnv({ fakes });
}

(async () => {
  await databaseChecks();
  await cryptoChecks();
  await outboxChecks();
  await cacheChecks();
  await pureChecks();
  await engineChecks();
  await accountChecks();
  const total = passed + failures.length;
  if (failures.length > 0) {
    console.error(`\n${failures.length} of ${total} FAILED:\n`);
    for (const failure of failures) console.error(` - ${failure}\n`);
    process.exit(1);
  }
  console.log(`${passed} of ${total} passed`);
})();
