// The database schema as numbered migrations (step 24). database.ts runs the ones a file has not had yet, in one transaction,
// and records how many there are in PRAGMA user_version. A migration that has shipped is never edited: a change is a new
// entry at the end of the list. Each entry is a list of fixed statements, so no value is ever put into SQL text.
//
// What is encrypted is the words. The columns outbox.text, outbox.name (version 5), entries_cache.row_json,
// affirmations_cache.row_json, mutations.patch_json and reading_groups.name (version 9) hold a token made by fieldCrypto.ts,
// never plain text. Everything else is bookkeeping: ids, statuses,
// counts, flags and times (word_calendar holds ids, a slot and times, and no words). bible_chapters (version 6, kept per
// translation since version 10) holds the Bible as the server read it: public text, so it is not sealed; nor are the reading
// plans' tables (version 8, and the saved plans' since version 11), which hold plan ids, days, positions and dates, and the
// highlighted and saved verses (version 12), which are places in the Bible and times, and the days with the Bible (version 13), which
// are dates.
export const MIGRATIONS: readonly (readonly string[])[] = [
  // Version 1.
  [
    // A reflection saved on this phone that has not been prepared yet. The recording of a voice entry is not here: it is the file
    // recordings/{client_entry_id}.m4a (step 23), and its address is rebuilt from the id.
    `CREATE TABLE outbox (
      client_entry_id TEXT PRIMARY KEY NOT NULL,
      input_type TEXT NOT NULL CHECK (input_type IN ('text', 'audio')),
      text TEXT,
      duration_ms INTEGER,
      mime_type TEXT,
      status TEXT NOT NULL CHECK (status IN ('queued', 'sending', 'needs_action', 'limit_reached', 'paused_auth')),
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at INTEGER NOT NULL,
      last_error_code TEXT,
      server_entry_id TEXT,
      limit_resets_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      CHECK (
        (input_type = 'text' AND text IS NOT NULL AND duration_ms IS NULL AND mime_type IS NULL) OR
        (input_type = 'audio' AND text IS NULL AND duration_ms IS NOT NULL AND mime_type IS NOT NULL)
      )
    )`,
    "CREATE INDEX outbox_status_next ON outbox (status, next_attempt_at)",
    // The read cache (step 25 fills it from Supabase). row_json is the mapped JournalEntry, encrypted.
    `CREATE TABLE entries_cache (
      id TEXT PRIMARY KEY NOT NULL,
      client_entry_id TEXT UNIQUE,
      row_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    "CREATE INDEX entries_cache_created ON entries_cache (created_at)",
    `CREATE TABLE affirmations_cache (
      id TEXT PRIMARY KEY NOT NULL,
      entry_id TEXT NOT NULL,
      row_json TEXT NOT NULL
    )`,
    "CREATE INDEX affirmations_cache_entry ON affirmations_cache (entry_id)",
  ],
  // Version 2 (step 25): a recording that is already uploaded is not uploaded again when its reflection is sent again.
  ["ALTER TABLE outbox ADD COLUMN uploaded INTEGER NOT NULL DEFAULT 0"],
  // Version 3 (step 29). mutations: the prayer changes made on this phone that the server has not confirmed yet, one row per
  // entry with every change merged into one patch (db/mutations.ts); patch_json is encrypted, because a gratitude note is the
  // person's words, and revision counts the changes merged in, so the engine removes a row only when nothing was added while
  // it was being sent. entries_cache.is_prayer: 1 for a cached entry that is a prayer, 0 for one that is not, NULL for one
  // cached before this version and not read since. Prayers reads the prayers alone, and the cache trim keeps them.
  [
    `CREATE TABLE mutations (
      entry_id TEXT PRIMARY KEY NOT NULL,
      patch_json TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at INTEGER NOT NULL,
      last_error_code TEXT,
      updated_at INTEGER NOT NULL
    )`,
    "ALTER TABLE entries_cache ADD COLUMN is_prayer INTEGER",
  ],
  // Version 4 (2026-11-17, the Word Deck). word_calendar: which affirmation each reminder carries, one row per slot of a local day
  // (day is yyyymmdd in the zone the phone was in when the row was made). The rows of reminders ahead are dealt again at each plan
  // (db/wordCalendar.ts); a row at or before its time is history: the rotation continues from it and Today's card reads it, so the
  // card and the lock screen agree. Only ids and times: the words themselves stay in affirmations_cache.
  [
    `CREATE TABLE word_calendar (
      day INTEGER NOT NULL,
      slot TEXT NOT NULL CHECK (slot IN ('morning', 'afternoon', 'evening')),
      fire_at INTEGER NOT NULL,
      entry_id TEXT NOT NULL,
      affirmation_id TEXT NOT NULL,
      PRIMARY KEY (day, slot)
    )`,
    "CREATE INDEX word_calendar_fire ON word_calendar (fire_at)",
  ],
  // Version 5 (prompt 42): a prayer of the person's own waits here like a reflection. `kind` says which it is ('reflection' for
  // every item saved before), and `name` is a prayer's name, a token like `text` (null for a reflection and for a prayer with
  // none). An edit of a saved prayer is an item too, under the prayer's own id, with server_entry_id naming the prayer. Two added
  // columns, so every item stays as it was: SQLite tests a new column's check against the rows already there.
  [
    "ALTER TABLE outbox ADD COLUMN kind TEXT NOT NULL DEFAULT 'reflection' CHECK (kind IN ('reflection', 'prayer'))",
    "ALTER TABLE outbox ADD COLUMN name TEXT",
  ],
  // Version 6 (prompt 43): the Bible tab's chapters, so a chapter read once opens again offline (db/bibleChapters.ts). One row
  // per chapter: its blocks as the server sent them (headings, paragraph breaks and verses, as JSON) and when it was last read;
  // the one read longest ago goes past BIBLE_CHAPTERS_KEPT. The text is public and never changes, so it is not sealed.
  [
    `CREATE TABLE bible_chapters (
      book_id TEXT NOT NULL,
      chapter INTEGER NOT NULL,
      blocks_json TEXT NOT NULL,
      read_at INTEGER NOT NULL,
      PRIMARY KEY (book_id, chapter)
    )`,
    "CREATE INDEX bible_chapters_read ON bible_chapters (read_at)",
  ],
  // Version 7 (prompt 44): where an entry of the person's own was saved from, 'today' or 'prayers' (null for a reflection, and
  // for a prayer saved before this version, which reads as Prayers). One added column, so every item stays as it was.
  ["ALTER TABLE outbox ADD COLUMN origin TEXT"],
  // Version 8 (prompt 45, reading plans). reading_plans: a plan's file as read-plan sent it (its days and their readings, as
  // JSON), kept so a plan opens offline and is asked for again only when the kept copy is a week old (db/readingDb.ts).
  // reading_journeys and reading_progress: the person's plans and the readings they marked as read, as the server has them with
  // this phone's unsent changes on top. reading_changes: the changes made on this phone that the server has not confirmed yet
  // (db/readingChanges.ts), one row per journey for its start, finish or stop and one per reading for its tick or untick, with
  // the queue's bookkeeping. Plan ids, days, positions and dates only, no words: nothing here is sealed.
  [
    `CREATE TABLE reading_plans (
      plan_id TEXT PRIMARY KEY NOT NULL,
      version TEXT NOT NULL,
      days_json TEXT NOT NULL,
      fetched_at INTEGER NOT NULL
    )`,
    `CREATE TABLE reading_journeys (
      id TEXT PRIMARY KEY NOT NULL,
      plan_id TEXT NOT NULL,
      starts_on TEXT NOT NULL,
      created_at TEXT NOT NULL,
      finished_at TEXT
    )`,
    `CREATE TABLE reading_progress (
      journey_id TEXT NOT NULL,
      day INTEGER NOT NULL,
      position INTEGER NOT NULL,
      read_at TEXT NOT NULL,
      PRIMARY KEY (journey_id, day, position)
    )`,
    `CREATE TABLE reading_changes (
      key TEXT PRIMARY KEY NOT NULL,
      journey_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('start', 'finish', 'stop', 'tick', 'untick')),
      day INTEGER,
      position INTEGER,
      value_json TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at INTEGER NOT NULL,
      last_error_code TEXT,
      updated_at INTEGER NOT NULL
    )`,
    "CREATE INDEX reading_changes_journey ON reading_changes (journey_id, kind)",
  ],
  // Version 9 (prompt 47, reading groups). A journey keeps the group it reads with and its year one (the calendar year of the
  // group's start). A change can wait for another journey's finish: the next journey of a group journey's finish starts behind it
  // (after_journey_id, db/readingChanges.ts). reading_groups keeps the person's own groups, so "With {group name}" shows offline:
  // the id, the name sealed like an entry's words, the plan, the start and whether they lead it. Nothing another member wrote is
  // kept on the phone.
  [
    "ALTER TABLE reading_journeys ADD COLUMN group_id TEXT",
    "ALTER TABLE reading_journeys ADD COLUMN year_one INTEGER",
    "ALTER TABLE reading_changes ADD COLUMN after_journey_id TEXT",
    `CREATE TABLE reading_groups (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      starts_on TEXT NOT NULL,
      is_leader INTEGER NOT NULL CHECK (is_leader IN (0, 1))
    )`,
  ],
  // Version 10 (prompt 43b, four translations). bible_chapters is made again, empty, keyed by the translation too, so a chapter
  // read in the KJV and the same chapter in the BSB are kept side by side. The BSB chapters it held are read again once, which
  // also brings the server's repaired words (a space the BSB's text left out). BIBLE_CHAPTERS_KEPT counts across translations.
  [
    "DROP TABLE IF EXISTS bible_chapters",
    `CREATE TABLE bible_chapters (
      translation TEXT NOT NULL,
      book_id TEXT NOT NULL,
      chapter INTEGER NOT NULL,
      blocks_json TEXT NOT NULL,
      read_at INTEGER NOT NULL,
      PRIMARY KEY (translation, book_id, chapter)
    )`,
    "CREATE INDEX bible_chapters_read ON bible_chapters (read_at)",
  ],
  // Version 11 (prompt 54, short plans). plan_bookmarks: the plans the person saved for later, by catalog id, and when.
  // reading_changes is made again so it can carry any small change made on the phone: with no closed list of kinds (a new kind is
  // then a new value in db/readingChanges.ts and no migration), and with journey_id NULL for a change that has no journey. What
  // waits is copied in its order (rowid is the order the engine sends in). The index comes last: its name is taken until the old
  // table is gone. Plan ids and times only: nothing sealed.
  [
    `CREATE TABLE plan_bookmarks (
      plan_id TEXT PRIMARY KEY NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE reading_changes_new (
      key TEXT PRIMARY KEY NOT NULL,
      journey_id TEXT,
      kind TEXT NOT NULL,
      day INTEGER,
      position INTEGER,
      value_json TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at INTEGER NOT NULL,
      last_error_code TEXT,
      updated_at INTEGER NOT NULL,
      after_journey_id TEXT
    )`,
    `INSERT INTO reading_changes_new (key, journey_id, kind, day, position, value_json, revision, attempts, next_attempt_at,
       last_error_code, updated_at, after_journey_id)
     SELECT key, journey_id, kind, day, position, value_json, revision, attempts, next_attempt_at,
       last_error_code, updated_at, after_journey_id
     FROM reading_changes ORDER BY rowid`,
    "DROP TABLE reading_changes",
    "ALTER TABLE reading_changes_new RENAME TO reading_changes",
    "CREATE INDEX reading_changes_journey ON reading_changes (journey_id, kind)",
  ],
  // Version 12 (prompt 52, highlights and saved verses). bible_marks: one row for each verse the person highlighted or saved, with
  // its color (or none) and when it was saved (or null), as the server has them with this phone's unsent changes on top
  // (db/readingChanges.ts, the kind "mark"). A place, a color and a time, never a word of scripture: nothing sealed.
  [
    `CREATE TABLE bible_marks (
      book TEXT NOT NULL,
      chapter INTEGER NOT NULL,
      verse INTEGER NOT NULL,
      color TEXT,
      saved_at TEXT,
      PRIMARY KEY (book, chapter, verse)
    )`,
  ],
  // Version 13 (prompt 59, the count of the year). bible_days: the dates on which the person spent time with the Bible, "2027-03-14",
  // the server's and this phone's together (db/bibleDays.ts). A date and nothing else, only ever added: nothing sealed.
  ["CREATE TABLE bible_days (day TEXT PRIMARY KEY NOT NULL)"],
  // Version 14 (2026-12-30, a group's days count from its start). A journey keeps its day one: the start of the group it reads
  // with, or read with, "2026-12-19", as the server gives it. Null on a journey always read alone, and on every journey a phone
  // already had, until the server's list is read again.
  ["ALTER TABLE reading_journeys ADD COLUMN day_one TEXT"],
];
