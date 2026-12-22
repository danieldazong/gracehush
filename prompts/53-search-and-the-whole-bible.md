# 53 · Search the Bible, and the whole Bible on the phone (release 1.6)

Read AGENTS.md first and follow it strictly.

The fourth of the nine prompts from the Bible.com comparison, in the owner's order 51, 54, 52, 53 (the frame of the Bible tab is in prompt 51, item 2). On Bible.com a person types a word or a reference and finds it at once, and can download a version to read offline. GraceHush reads a chapter from the server and keeps the 300 read last, so it cannot search, and a chapter never opened cannot be read offline. This prompt keeps the whole Berean Standard Bible on the phone, built once by our server from the same parser as every chapter. It also adds a search that runs on the phone: nothing typed is sent, kept or counted.

Status: draft, written 2026-12-21 on the owner's instruction (prompt 51). It has not been reviewed; the owner asks for the review pass before "Implement it". After that it waits on:
- the owner's yes to the new private bucket (step 1);
- the owner's upload of the Bible file and the deploy (What you do yourself);
- the copy (step 6) and the privacy policy's words (step 7).

## Changed by the lead's decision of 2026-12-21 (applied in the review pass)

Prompt 43b, implemented before this one, keeps one file per book per translation (264) in the private `bible-text` bucket (built by the agent with `_shared/bible/build_text.ts` through the app's own parser, uploaded by the owner) and reads no outside Bible service at run time. In this prompt: there is no new bucket and no new parser: `build_text.ts` gains a second output, one compact whole-translation file per translation (about 6 MB each), uploaded beside the book files, and this prompt's migration raises the bucket's limit from 1 MiB to 8 MiB (step 1 and step 2 shrink to that); `read-bible`'s `{ whole: true }` takes the translation and signs that translation's file; the phone keeps the whole Bible per translation (`bible_text` and `bible_search` keyed by it; the chosen translation downloaded first, another when it is chosen); the search runs in the kept translation; local schema version 13 (after 43b's 10, 54's 11 and 52's 12).

## What is there today

| What | Where |
| --- | --- |
| `read-bible`: one chapter, from the Bible service through `_shared/bible/` (`fetchChapterBlocks`: the blocks, verses tidied, headings, paragraph breaks), or one short reference. The app never calls the Bible service and never ships a verse | `supabase/functions/read-bible/handler.ts`, `_shared/bible/helloao.ts`, `hydrate.ts` |
| The chapters kept on the phone: `bible_chapters` (schema version 6, the 300 read last, not sealed: public text), read before the server | `db/bibleChapters.ts`, `data/bibleRepository.ts` (`readChapter`) |
| The whole-BSB sweep: every chapter of `complete.simple.json` through both parsers, matched (prompt 43) | `_shared/bible/sweep_check.ts` |
| "Find a book": the 66 names filtered on the phone as the person types; nothing sent | `utils/bible.ts` (`findBooks`), `BiblePicker.tsx` |
| The reference parser of the server (book names and abbreviations, "Psalm 23", "John 3:16–18") | `_shared/bible/reference.ts` (`parseReference`), `books.ts` (`resolveBook`) |
| SQLite on the phone, with FTS5 compiled in: `expo-sqlite` builds with `SQLITE_ENABLE_FTS5` unless `expo.sqlite.enableFTS` is `false`, and the app does not set it | `node_modules/expo-sqlite/ios/ExpoSQLite.podspec`, `android/build.gradle` |
| The private buckets and the deploy tool's pattern (`reading-plans`, `bible-audio`) | prompts 45 and 46's migrations, the deploy tools in the `GraceHush-tools` folder of the owner's Downloads |
| The plan catalog on the phone (prompt 54 adds the short plans' titles) | `constants/readingPlans.ts` |

## Goal

From the Bible home, a person types "peace", "jn 3 16" or "Psalm 23" and finds the verses, the passage or the plan at once, offline too. Once the Bible is on the phone, every chapter opens with no connection.

## Decisions

1. **The whole Bible, built once by our server's code.** A script runs `fetchChapterBlocks`' parser over the Bible service's whole file (`complete.json`) and writes one file: `{ version, chapters: [{ book, chapter, blocks }] }`, in the blocks of `read-bible`'s answer, compacted (one array per block).
   - It is built on this machine and checked against `read-bible`'s own answers by the sweep: every chapter equal.
   - It is kept in a new private bucket, `bible-text`, uploaded by the owner, as `bsb-{version}.json`, where the version is the first 16 hex characters of its SHA-256.
   - No Scripture enters the repository: the file is built into the scratchpad and uploaded. The app still never calls the Bible service.
2. **`read-bible` hands out the file.** A third request, `{ whole: true }`, answers `{ url, version, bytes }`: a signed link of 300 seconds to the newest `bsb-*.json`. It is `BIBLE_UNAVAILABLE` when there is none. The log says only that the whole file was asked for.
3. **The phone fetches it once, when it is first needed.** That is the first time "Search the Bible" opens, or "Keep the whole Bible on this phone" in the books, whichever comes first.
   - **The download.** It runs in the background with an honest line ("Getting the Bible ready… 40%"), on any connection: it is a few megabytes once. While it runs, the books and chapters work as today and search says "Search will be ready in a moment.".
   - **The store.** The chapters go into a new local table, `bible_text`, with the same row shape as `bible_chapters`, and the verses into an FTS5 table (`bible_search`: book, chapter, verse, text, with the `unicode61` tokenizer and diacritics removed), both in one transaction. That is schema version 13, after 52's 12.
   - **What it replaces.** `readChapter` reads `bible_text` first, then `bible_chapters`, then the server.
   - **Kept until sign-out.** It goes with the user's database, like every kept chapter.
   - **Refresh.** It is checked again at most every 30 days (`read-bible` `{ whole: true }`'s version), and replaced in one transaction only when the version changed.
4. **Search runs on the phone** (`BibleSearch`, pushed from the frame's search pill). The field holds what the person types and nothing leaves the phone.
   - **A reference first.** When the text reads as a reference ("john 3:16", "jn 3 16", "ps 23", "1 cor 13"), the first row is "Go to John 3:16" or "Go to Psalm 23", which opens the chapter with the verse marked. It uses the app's own copy of the reference parser (`utils/bibleReference.ts`), kept equal to the server's on a shared list of cases by a test.
   - **Then the books** whose names match (`findBooks`).
   - **Then the plans** whose titles match (prompt 54's catalog, on the phone).
   - **Then the verses.** FTS5 with each word as a prefix ("forgiv" finds forgive, forgiven, forgiveness), ranked by bm25, at most 100 shown. Each row is the verse's text with the matched words in semibold, and its reference; a tap opens the chapter at that verse, marked.
   - **Filters.** "Old Testament" and "New Testament" chips.
   - **No suggestions from the server** and no "people also searched": nothing typed is sent, kept or counted.
5. **Until the Bible is on the phone**, search finds references, books and plans. The verse search says "Search will be ready in a moment." while the download runs, and "Connect to the internet to search the Bible’s words." offline.
6. **Accessibility.** The field reads as "Search the Bible". Each result reads as "John 3:16, For God so loved the world…". The bold matches are a style only. Typing waits 150 ms before searching, and a drag puts the keyboard away.
7. **No event.** Analytics sees the screen's name alone (`BibleSearch`). Nothing typed is ever an event.
8. **Free on every plan.**

## Out of scope

- A search on the server, and semantic search ("verses about fear" by meaning): Scholar answers questions like that.
- Search inside the journal: Your Entries has its own.
- Other translations: the lead engineer's decision, pending. The Bible's audio for every chapter (prompt 46's cost rule).

## What you do yourself (step by step)

**Before the implementation: nothing.**

**A. After the implementation, before the walk-through (about 15 minutes).**
1. **The bucket.** Supabase, the development project, SQL Editor, a new tab: paste the new migration file (it makes the private `bible-text` bucket and nothing else) and Run. Expect "Success. No rows returned".
2. **The file and the deploy.** Run `node $HOME/Downloads/GraceHush-tools/owner-deploy-53.cjs`. It uploads `bsb-{version}.json` from the scratchpad, deploys `read-bible` and sends the probes. Reply with a screenshot of "ALL STEPS OK".
3. Keep GraceHush open on the iPhone, in front and connected to the dev server.

**B. Production (on the owner's word).** The same three: the bucket, the file, the deploy. Then the site's upload, and the build only on the owner's own words.

## Steps

### 0. Baseline

Before changing anything, run Part A (lint, typecheck, the Deno suites for `read-bible` and `_shared/bible`, the Node suites `offline`, `journal-data`, `bible-books`, `reading-plans`, PGlite) and write the counts down.

### 1. The bucket (after the owner's yes)

- A migration that makes the private `bible-text` bucket, as `bible-audio`'s: no public access, `service_role` only, JSON only, 20 MiB a file.
- `rls_selftest.sql` and PGlite: no other role can list or read it.

### 2. The file

- **`_shared/bible/whole_build.ts`.** A Deno script, run by the agent, that reads `complete.json` (downloaded into the scratchpad from `https://bible.helloao.org/api/BSB/complete.json`) and writes `bsb-{version}.json` there through the same parser `read-bible` uses. It prints the counts: 66 books, 1,189 chapters, 31,086 verses (the BSB without its 16 footnote-only verses: measure and write the real number), and the bytes.
- **The sweep** (`whole_sweep_check.ts`) checks:
  - every chapter of the file equals `parseChapterBlocks` over the same chapter;
  - the chapter count;
  - no empty verse;
  - the file parses with the app's own reader (`readBlocks`).

  It prints counts only.
- **Measure** the file's size and the time to parse it and write it into SQLite in the Node suite's SQLite (a few seconds is the target), and write them in the build log.

### 3. The server: `read-bible`

`{ whole: true }`, exclusive of the other shapes. It lists the bucket and signs the newest file. Deno tests:
- the link and its version;
- an empty bucket gives `BIBLE_UNAVAILABLE`;
- a mixed body gives `INVALID_REQUEST`;
- the log holds only the outcome and the times;
- the chapter and reference shapes are unchanged.

### 4. The app

- **`db/schema.ts` version 13.** `bible_text` (book, chapter, blocks JSON) and `bible_search`, an FTS5 virtual table (book unindexed, chapter unindexed, verse unindexed, text). `db/bibleText.ts`: `hasWholeBible()`, `keepWholeBible(file)` in one transaction, `searchVerses(query, testament)`, and `getWholeChapter`.
- **`services/bibleDownload.ts`.** The one download at a time: the link, the file to `Paths.cache/bible/`, the parse, the write, the file deleted. Its progress lives in a small store (`useBibleDownloadStore`: idle, downloading with a share, ready, failed with a code). It retries on the next opening of search or of the books. A failure never blocks reading.
- **`readChapter`** reads `bible_text` first.
- **`utils/bibleReference.ts`.** The app's reference parser (book names and their common abbreviations, chapter, verse, a range), with a shared list of cases kept in step with `_shared/bible/reference.ts` by a test.
- **`screens/bible/BibleSearchScreen.tsx`** (`BibleSearch: undefined` in the Navigation Map), with the order of Decision 4: the field focused on open, the chips, the sections, and the states (typing, nothing found: "Nothing matches “xyz”.", downloading, offline).
- **The Bible home**: the search pill (the frame, item 2), a white pill 46 high with a petal border, like "Find a book", which opens the screen. **The books** gain the row "Keep the whole Bible on this phone" while it is not kept, with its progress while it runs, and "The whole Bible is on this phone" once it is.

### 5. Tests

`supabase/tests/bible-search/app.cjs`, a new suite, using Node's SQLite with FTS5 against the real schema. It checks:
- the reference parser on its list of cases, equal to the server's;
- the prefix search;
- the testament filter;
- the ranking keeping the verse with every word first;
- the 100 cap;
- the order of the sections;
- the download's one transaction (a failure halfway leaves nothing);
- the replacement on a new version only;
- `readChapter` reading the whole Bible first;
- nothing typed in any log or event.

The breakages, each caught:
- the search sends the query to the server;
- a failed download leaves half the Bible;
- `readChapter` asks the server while the whole Bible is kept;
- a reference row for text that is not a reference;
- the parsers' cases drifting apart;
- the file built by a different parser than `read-bible`'s.

### 6. Copy (for the owner's approval)

`copy.bible.search`:
- `pill` "Search the Bible"
- `placeholder` "A word, a verse or a book"
- `goTo(reference)` "Go to John 3:16"
- the section heads "Books", "Plans", "Verses"
- the chips "Old Testament" and "New Testament"
- `none(q)` "Nothing matches “xyz”."
- `preparing` "Search will be ready in a moment."
- `progress(n)` "Getting the Bible ready… 40%"
- `offline` "Connect to the internet to search the Bible’s words."
- `keep` "Keep the whole Bible on this phone"
- `kept` "The whole Bible is on this phone"
- `failed` "We couldn’t get the Bible ready. Try again."

### 7. The privacy policy and the site

Under what is kept on the phone: the whole Berean Standard Bible, once you search or choose to keep it, removed at sign-out. What you search for stays on your phone and is never sent. Rebuild the site.

## Verification

- Part A in full:
  - lint and typecheck with 0 warnings;
  - the Deno suites, lint and fmt (at 120);
  - `bible-search`, `offline`, `journal-data`, `bible-books`, `reading-plans`;
  - PGlite with its variants;
  - the whole sweep with 0 failures;
  - the breakages all caught;
  - the bundle export.
- On development: the download, then a search for "peace" and for "jn 3 16", then the phone in airplane mode opening a chapter never read before.

## Phone walk-through

Before B0:
- `npx expo start -c --dev-client` and a force-quit.
- The owner's development account.
- It costs one download of a few megabytes.
- GraceHush stays open and in front.

- **B0.** **Do:** open the Bible tab. **Expect:** signed in; schema version 13; the whole Bible not yet kept. **Read:** a probe of `hasWholeBible()` and the version.
- **B1.** **Do:** tap "Search the Bible". **Expect:** the download starts and finishes. The bytes and the time from the download store, then `bible_text` has 1,189 rows and `bible_search` has as many rows as the file's verses. **Read:** the store's states with times, and the two counts.
- **B2.** **Do:** type "jn 3 16". **Expect:** the first row "Go to John 3:16". **Read:** the rendered rows.
- **B3.** **Do:** clear the field and type "peace". **Expect:** verses with "peace" in semibold, at most 100. No request left the phone while typing. **Read:** the result count, and a fetch recorder installed before B2 showing 0 calls.
- **B4.** **Do:** tap the first verse. **Expect:** its chapter opens with the verse marked. **Read:** the route params and the marked verse.
- **B5.** **Do:** turn on Airplane mode, then open Obadiah 1 (a chapter not read before) from the books. **Expect:** it opens with no connection. **Read:** the chapter's source (`bible_text`). Then turn Airplane mode off.

Not verified on this phone: the replacement on a new version (the suite covers it), a download that fails halfway (the suite covers it).

## AGENTS.md updates

- `docs/rules/data-and-sync.md`, Local Cache & Offline Rules: the whole Bible on the phone (when it is fetched, `bible_text` first, the refresh, gone at sign-out), search on the phone only.
- `docs/rules/backend.md`: `read-bible`'s third request, the `bible-text` bucket, the file built by the same parser.
- `docs/rules/database.md`: the bucket.
- `docs/rules/screens.md`, 12: the search pill, `BibleSearch` and the row in the books.
- `docs/architecture-tree.md`: the new files. The history goes to `docs/build-log.md`.
