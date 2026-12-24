# 53 · Search the Bible, and the whole Bible on the phone (release 1.6)

Read AGENTS.md first and follow it strictly.

The fourth of the nine prompts from the Bible.com comparison, in the owner's order 51, 54, 52, 53 (the frame of the Bible tab is in prompt 51, "The Bible tab through 1.8", item 2). On Bible.com a person types a word or a reference and finds it at once, and can keep a version to read offline. GraceHush reads a chapter from its server and keeps the 300 read last, so it cannot search, and a chapter never opened does not open offline. This prompt keeps the whole Bible on the phone, in the person's translation, from the same book files the server reads, and adds a search that runs on the phone.

Status: built 2026-12-24, on development and walked through the same day, B0 to B7 PASS (its entries in `docs/build-log.md` say what was decided on the way); drafted 2026-12-21, reviewed 2026-12-23. The quiet help line in the search (Decision 9) has the owner's yes of 2026-12-23, and the copy (step 7, with the changes below) and the privacy policy's words (step 8) that of 2026-12-24. Production waits for the 1.6 release.

**Changed on the owner's word at B1 of the walk-through (2026-12-24); where the text below differs, this wins.** The first download was too slow beside Bible.com's search, and a recorder of the test's own had stopped it for four minutes.
- **Earlier** (Decision 4): the whole Bible comes when the Bible tab opens, not only when Search does. The privacy policy's sentence (step 8) begins "When you open the Bible tab, the whole Bible in your translation is downloaded to your phone…".
- **Faster** (Decision 4, step 4): 33 books at a time, not six: 2 seconds for all 66 on the owner's iPhone where six at a time took 13. Psalms and the New Testament come first. The missing ones are asked for in four rounds at most, and 15 seconds without a word from the server end a round, in place of 20 seconds a book.
- **From what is there** (step 6): while it comes, the search answers from the books that have arrived, under the progress.
- **Never stuck:** no "0%"; and a session token is waited for ten seconds, for every request of the app (Clerk itself asks again for 162).
- **The words** (step 7): `offline` "Connect to the internet to search the whole Bible."; `failed` "We couldn’t get the whole Bible ready."; before the first book `progress` is "Getting the Bible ready…".

## What is there today

| What | Where |
| --- | --- |
| The Bible's text: 264 files, one per book per translation (`{code}-{book}.json`: `{ translation, book, chapters: [{ chapter, blocks }] }`), in the private `bible-text` bucket. A repaired book is uploaded over the old one | `_shared/bible/bookFile.ts`, `store.ts` (`readBlocks`, `readVerses`), `books.ts` |
| `read-bible`: a chapter by `{ bookId, chapter }` or by `{ reference }`, with `translation`. It answers the translation served and the ones offered (the BSB alone while `BIBLE_TRANSLATIONS_ENABLED` is off) | `supabase/functions/read-bible/handler.ts`, `ReadBibleRequest` and `ReadBibleResponse` in `process-entry/contracts.ts` and `src/types/index.ts` |
| The server's reference parser: book names and their short forms, a chapter and verses, at most six verses (`MAX_VERSE_SPAN`). `read-bible` refuses a longer passage for that reason | `_shared/bible/reference.ts` (`parseReference`), `books.ts` (`resolveBook`, `normalizeBookName`, `aliases`) |
| A chapter on the phone: the kept copy at once, else the server's. A reference always goes to the server: the app has no parser of its own | `data/bibleRepository.ts` (`readChapter`, `readReference`, `bibleTranslationToRead`), `db/bibleChapters.ts`, `hooks/useBibleChapter.ts` |
| The 66 books on the phone, without their short forms, written from the server's list by a script | `constants/bibleBooks.ts`, `supabase/tests/bible-books/run.cjs` |
| "Find a book": the names filtered as the person types. "jn" finds nothing today | `utils/bible.ts` (`findBooks`), `screens/bible/BiblePicker.tsx` |
| Search fields that send nothing: Your Entries and Conversations | `screens/journal/EntriesScreen.tsx`, `screens/scholar/ScholarHistoryScreen.tsx` |
| The person's database: one connection, and no transaction outside its migrations, on purpose | `db/database.ts` |
| Signed links to files in a private bucket, and a bucket's list with each file's size | `read-bible-audio/handler.ts` |
| FTS5, SQLite's word index, compiled in on both platforms (`expo-sqlite` 58.0.15; the app turns nothing off). Closing a database that uses it was mended in 58.0.9 | `node_modules/expo-sqlite/ios/ExpoSQLite.podspec`, `node_modules/expo-sqlite/android/build.gradle` |
| The verse of the day's calendar: 370 passages the lead approved | `constants/verseOfDay.ts` |
| The quiet help line: it takes a `HelpKind`, and reads the phone's region and the numbers itself | `components/HelpLine.tsx`, `utils/helpLine.ts`, `constants/crisisResources.ts` |
| The list of plain statements that make a heavy moment, on the server alone | `_shared/safety/phrases.ts` (`matchCrisisGroup`), `helpKind.ts` |

## Goal

From the Bible home a person types "peace", "jn 3 16" or "Psalm 23" and finds the verses, the passage, the book or the plan at once, offline too. Once the Bible is on the phone, every chapter opens with no connection. What they type stays with them.

## Decisions

1. **The book files that are there already.** The phone takes the 66 files of one translation from the `bible-text` bucket, by links the server signs. There is no new file, bucket, upload or migration.
   - Measured on the built files: 66 files are 5.8 MB, and 1.4 MB compressed. One file for the whole translation would be no smaller on the way (1.3 MB) and would be a second copy to build, check and upload after every repair.
   - The phone and the server therefore always hold the same words.
2. **`read-bible` signs the links.** A third request, `{ whole: true, translation? }`, answers `{ translation, translations, books: [{ bookId, version, url }] }`, one row for each of the 66 books. `version` is the file's ETag in Storage, which changes when its words change. A link is good for an hour: the text is public, and a slow phone needs the time. A bucket without all 66 is `BIBLE_UNAVAILABLE`.
3. **The Bible has files of its own on the phone**, one SQLite file for each translation, in `Paths.cache/bible/` (`KJV.db`), never in the person's database.
   - That database has one connection and no exclusive transaction. A long write in a transaction there would take in whatever else is saved meanwhile, and a failure would undo an entry the person had just saved.
   - It is public text that can be fetched again, which Apple asks apps to keep in the caches folder, out of the iCloud backup.
   - One translation takes about 8 MB, all four about 32.
4. **When it is fetched.** When Search opens and the translation being read is not all there, or when the person taps "Keep the whole Bible on this phone" in the books. Never by itself.
   - Six books at a time, each stored as it arrives, with "Getting the Bible ready… 40%" (the books stored, of 66). It holds nobody: references, books and plans are found at once, and reading goes on.
   - What is stored stays. When a link has expired or the connection drops, the run asks once more for the books that are missing, then stops. The next opening of Search or of the books goes on from there. So does an app that was in the background.
   - Another translation is fetched the same way, the first time Search opens in it. The first one stays.
   - With the server's switch off, the BSB is what is served, searched and kept.
5. **Repaired words reach the phone.** Once in each run of the app, when Search or the books open online, the phone asks for the versions again and replaces only the books whose version changed, each in one transaction. Until then the old words serve.
6. **Reading.** `readChapter` looks in the kept Bible first, then in `bible_chapters`, then asks the server. Its name, parameters and answer do not change, and neither do `readReference`'s.
   - A chapter read from the kept Bible is also written to `bible_chapters`, so the 300 read last stay on the phone, in their newest words, if iOS empties the caches folder.
   - `readReference` reads the reference on the phone and goes through `readChapter`, so a reflection's passage, the verse of the day's and a saved verse's open offline. Only a reference the phone cannot read goes to the server.
   - Any range inside a chapter opens: `read-bible` and the phone lose the six-verse limit. Passages that a model chooses keep it.
7. **The caches folder can be emptied by iOS** when the phone is almost full. Nothing of the person's is in it. Any error from these files means "not kept": the file is closed and deleted, and reading goes on to `bible_chapters` and the server. Whether the Bible is kept is read from the file, never from a saved flag. Sign-out and account deletion delete the folder, because a file's name says which translation the person chose. There is no "Remove" button: 8 MB is a few photos.
8. **Search** (`BibleSearch`, opened by the pill at the top of the Bible home). Sections, in this order, each only when it has something:
   - **The passage**, when the text reads as a reference ("jn 3 16", "ps 23", "1cor13", "song 2", "psalm 23 verse 4", "john 3:16-18"; "jude 5" is a verse, because Jude has one chapter): "Go to John 3:16". A chapter the book does not have says "John has 21 chapters." above the book.
   - **Books**, at most four: `findBooks`, which also learns the short forms. A book opens its chapter numbers.
   - **Plans**, at most three (54's `READING_PLANS` and `SHORT_PLANS`), by `planName(plan)` and a short plan's sentence. `useOpenPlan()` opens one.
   - **Verses**, at most 100, in the translation being read, which the heading names. Each is its text with the matched words in semibold, and its reference. A tap opens the chapter with the verse marked.

   How verses are found:
   - Capitals, accents and apostrophes make no difference ("dont" finds "don’t"), nor does "Beth-lehem" for "bethlehem" or "Cæsar" for "caesar": the older translations print them so.
   - A word is found by its beginning ("forgiv"); one of one or two letters only whole, unless it is the last. One letter alone searches no verses.
   - First the verses with the exact phrase, then those with every word whole, then the rest. Within each, a verse of the calendar comes first, then SQLite's own ranking. So the first five for "rest" in the BSB hold Psalm 62:5 and Matthew 11:28, not the verses that repeat the word most.
   - When no verse has every word, "Verses with some of these words" lists those with the most of them. People remember a verse in another translation's words: of 45 such lines, the verse meant is among the first five for 38 in the BSB, 36 in the KJV, 35 in the WEB and 32 in the ASV.
9. **The quiet help line** (the owner's yes, 2026-12-23). When what is typed holds a plain statement about ending one's life or hurting oneself, the app's own `HelpLine` (`kind="crisis"`) stands above the results.
   - The statements are the server's list, `_shared/safety/phrases.ts`, copied to the phone by a script and held equal by a test. Only its group about the person themselves counts here.
   - It is compared on the phone alone. Nothing is sent, kept, logged or counted, there is no haptic and no announcement, and the results do not change.
   - Because of it `BibleSearch` is not added to `TRACKED_SCREENS`, like Reflection and a Scholar conversation.
10. **Nothing typed leaves the phone.** The text lives in the screen's own state: never a route param, a log line, an event or a request. A result's param is the place that opens, never what was typed. Free on every plan.

## Out of scope

- Search on the server, and by meaning ("verses about fear"): that is a question for Scholar. Your Entries has its own search.
- Filters by testament or book, recent searches and suggestions: another word makes the list shorter.
- A file the person can open or share, and the audio of every chapter (prompt 46's cost rule).

## What you do yourself (step by step)

**Before the implementation: nothing.** No new key, account or service is needed. Both `.env.local` files were checked by name on 2026-12-23: the app reads no new name. `BIBLE_TRANSLATIONS_ENABLED`, which decides the translations offered, is set on the development project (the deploys of 43b and 51 confirmed it by name). It is not in the local functions file, and nothing here needs it there. This step adds no switch.

**A. After the implementation, before the walk-through (about 5 minutes).** The agent tells you when.
1. **The deploy.** Open PowerShell, go to the project's folder (`cd $HOME/Desktop/gracehush`) and paste `node $HOME/Downloads/GraceHush-tools/owner-deploy-53.cjs`, then Enter. It takes about a minute. It counts the 264 Bible files in the bucket, puts the new `read-bible` on the development project and checks that it answers. When it worked, the last line says "ALL STEPS OK". Reply "done": the agent reads the tool's own summary. If it says "STOPPED", send that line.
2. **The app.** In the window where your dev server runs, press Ctrl and C, then paste `npx expo start -c --dev-client` and Enter. On the iPhone, swipe GraceHush away and open it again.
3. Leave GraceHush open, in front, for the walk-through.

**B. Two yeses, any time before the 1.6 build:** the words of step 7 and step 8.

**C. Production (on your word),** after prompt 43b's store is on production, because the links point to its 264 files. The agent gives you the same kind of command for `read-bible`; no other function is deployed. The website goes up with the 1.6 release, and the build only on your own words.

## Steps

### 0. Baseline

Before changing anything, run Part A and write the counts down: lint, typecheck, the Deno suites for `read-bible` and `_shared`, and the Node suites `bible-books`, `verse-of-day`, `journal-data`, `offline`, `profile-sync`, `reading-plans`, `analytics` and 52's.

### 1. The server: `read-bible`

- **`_shared/bible/store.ts`** gains `signBooks(translation)`: the bucket's list with `{ limit: 100, search: "KJV-" }`, the 66 names of `books.ts` checked against it, each file's `metadata.eTag` without its quotes, then `createSignedUrls(names, 3600)`. Null when a file, an ETag or a link is missing. The file's first lines say the app has no way into the bucket: they now name these links.
- **`handler.ts`:** `{ whole: true, translation? }`, refused as `INVALID_REQUEST` with a book, a chapter or a reference beside it, or with any other value of `whole`. The log line is today's, with `whole` as its reason: never which translation.
- **`_shared/bible/reference.ts`** gains `parseChapterRange(text)`: what `parseReference` reads, for any range inside the chapter. `parseReference` becomes that plus `validateRefShape`, so it answers exactly as today for `add-affirmation`, `confirm-scripture`, `_shared/scholar/passages.ts` and `script.ts`, `_shared/tts/script.ts` and `live_check.ts`. `read-bible`'s `locate()` alone calls the new one.
- **The types:** `WholeBibleRequest` and `WholeBibleResponse` in `process-entry/contracts.ts` and `src/types/index.ts`, two lines in `contractParity.ts`. The functions and the app go in one commit.
- **The fakes** (`process-entry/testing/fakes.ts`): the bucket's list with an ETag for each file, and the signing of several paths in one request.
- **Deno tests:** 66 books with links and versions; the version changes with the bytes; the KJV is served, and the BSB with the switch off; a missing book, a failed list and a failed signing are `BIBLE_UNAVAILABLE`; mixed bodies are refused; the log holds no translation, book or link; "John 3:1–21" now opens with its verses marked (the test that expects a refusal changes); every existing case of `parseReference` stands.

Only `read-bible` is deployed. No other function behaves differently.

### 2. The books and the reference parser on the phone

- `supabase/tests/bible-books/run.cjs` writes each book's `aliases` into `constants/bibleBooks.ts` and holds them equal.
- `utils/bible.ts`:
  - `findBooks` also takes an exact short form ("jn", "ps", "1 cor").
  - `typedPlace(text)` answers `{ bookId, chapter, first, last }` (`first` null for a whole chapter), `{ bookId, noChapter: true }`, or null. It takes a space, a colon or a dot between the numbers, a hyphen or a dash in a range, and drops the words for chapter and verse. The trap: "1 ch" and "2 ch" are Chronicles, so "ch" is dropped only after letters.
- One list of cases, read by a Deno test and by the new suite: every reference the server writes (each book, its first and last chapter, one verse and a range) reads the same on both sides, a passage of more than six verses among them.

### 3. The Bible's own files (`db/bibleText.ts`, new)

- `openDatabaseAsync("KJV.db", {}, new Directory(Paths.cache, "bible").uri)`, opened when first needed and never made by a question. Keep SQLite's default journal, not WAL: a second file left behind by an emptied folder could bring half a Bible back.
- The tables and the two inserts below are proven on the real files: all 1,189 chapters of each translation read back exactly as their book file has them.

```sql
CREATE TABLE bible_books (book_id TEXT PRIMARY KEY NOT NULL, version TEXT NOT NULL) WITHOUT ROWID;
-- One row a block. id = book order * 1000000 + chapter * 1000 + its place in the chapter.
-- A verse has its number; a heading has text alone; a paragraph break has neither.
CREATE TABLE bible_text (id INTEGER PRIMARY KEY NOT NULL, verse INTEGER, poetic INTEGER, text TEXT);
CREATE VIRTUAL TABLE bible_search USING fts5(words, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2');

INSERT INTO bible_text (id, verse, poetic, text)
  SELECT ? + json_extract(c.value, '$.chapter') * 1000 + b.key, json_extract(b.value, '$.number'), json_extract(b.value, '$.poetic'), json_extract(b.value, '$.text')
  FROM json_each(?, '$.chapters') c, json_each(c.value, '$.blocks') b;
```

- The index takes each verse's words without apostrophes, with "æ" as "ae", and, where a verse has a hyphen, the same words once more with the hyphens gone.
- `keepBook(translation, bookId, version, json)`: in one transaction, the book's version row, index rows and text rows go, the new ones come, the version last. The book's JSON is a bound value, so SQLite reads it on its own thread and JavaScript never parses it. On this PC a book takes about 20 ms, the slowest 270.
- `keptBooks(translation)`, `readBookChapter(translation, bookId, chapter)`, `searchVerses(translation, text)` and `clearBibleText()`. Each one that fails closes and deletes that translation's file and answers "not kept".

### 4. Getting it (`services/wholeBible.ts` and `store/wholeBibleStore.ts`, both new)

- `getWholeBible(translation)`: one run at a time; the links through a new `readWholeBible` in `api/journalApi.ts`; the books that are missing or changed, six at a time, by `fetch(url)` with a 20-second limit; two rounds at most.
- The store, not persisted, says for each translation: not kept, getting (with the books stored), kept, or failed. The answer's `translations` go to `setOffered`, and the books are kept under the translation served.
- `signOutCleanup()` stops the run and calls `clearBibleText()`, beside `clearVerseAudio()`. A book that arrives afterwards is dropped.

### 5. Reading

- `data/bibleRepository.ts`: Decision 6. `useBibleChapter` and the screens that call it do not change.
- `BibleChapterScreen`: `{ bookId }` with no chapter opens that book's chapter numbers, and its chevron goes back to Search. A book of one chapter opens at once.
- `BibleMarksScreen` (52) opens a passage of more than six verses by its whole reference, in place of its first verse.

### 6. The screens

- **The pill** on `BibleScreen`, under the header and above everything else: `BiblePicker`'s field drawn as a button, 46 high, white with a petal border, "Search the Bible".
- **`screens/bible/BibleSearchScreen.tsx`** (new; `BibleSearch: undefined` in the Navigation Map): a back chevron and the title, the field (focused on open, no autocorrect, a clear button, as Your Entries') and one `FlatList`. `hooks/useBibleSearch.ts` (new) finds references, books and plans at once, and the verses 150 ms after the last letter; only the newest search's answer is shown, and the old list stays until it comes. Coming back to the screen reads the translation again.
- **`utils/bibleSearch.ts`** (new, pure): the words of a text (letters and numbers, by the index's own rule), the two queries, and the pieces of a verse with its matched words marked.
  - The first query joins the words with AND: a word of one or two letters before the last is whole, any other is a beginning, and a last word of one letter is left out while others stand. Its order: the exact phrase, every word whole, a verse of the calendar, `rank`.
  - The second runs only when the first finds nothing. It takes the words of three letters or more, without a short fixed list of the commonest ("the", "and", "for"…), eight at most, joined with OR. Its order: how many of them a verse has, a verse of the calendar, `rank`.
  - Every word goes into the query inside double quotes, so nothing typed is read as the index's own language.
  - Tried on the real text: in 48,518 verses found by 28 searches in the four translations, every typed word was marked and the pieces were the verse, letter for letter. While typing 45 lines letter by letter on this PC, half the searches took under 14 ms, 99 in 100 under 120 ms and the slowest 0.4 s, on SQLite's own thread.
- **Nothing typed:** "Try “peace”, “John 3:16” or “Psalms”."
- **Under "Verses":** the progress while the Bible comes; "Connect to the internet to search the Bible’s words." offline and not kept; "We couldn’t get the Bible ready." with "Try again". After 100 verses, "These are the first 100 verses. Add a word to find fewer."
- **Nothing at all:** "Nothing matches “anxiety” in the King James Version." It names the translation, because that word is in the BSB and not in the KJV.
- **In the books,** one row under "Find a book": "Keep the whole Bible on this phone", then its progress, then "The whole Bible is on this phone".
- **VoiceOver:** a result is one button, "John 3:16. {its text}", with no word of the semibold. When the list settles, "12 verses" is said once, and nothing while the help line shows. Every target is at least 44; at 320 wide and font scale 1.3 the rows wrap and nothing is cut.

**The help line.** `supabase/tests/bible-search/phrases.cjs --write` writes `constants/heavyPhrases.ts` (new) from the server's file, which imports nothing. The screen shows `<HelpLine kind="crisis" />` first in the list while `matchCrisisGroup(text) === "self"`, also when nothing else is found, offline, and before the Bible is kept. The first lines of `phrases.ts` say the list never reaches the client: they change to name this one copy. That is a comment, so the paid evaluation is not run.

### 7. Copy (for the owner's approval)

`copy.bible.search`:
- `pill` and `title` "Search the Bible"; `placeholder` "A word, a verse or a book"; `hint` "Try “peace”, “John 3:16” or “Psalms”."
- `goTo(reference)` "Go to John 3:16"; `chapters(book, n)` "John has 21 chapters."
- the headings "Books", "Plans", "Verses", and `some` "Verses with some of these words"
- `none(text, translation)` "Nothing matches “anxiety” in the King James Version."; `first(n)` "These are the first 100 verses. Add a word to find fewer."
- `progress(n)` "Getting the Bible ready… 40%"; `offline` "Connect to the internet to search the Bible’s words."; `failed` "We couldn’t get the Bible ready." with `retry` "Try again"
- `keep` "Keep the whole Bible on this phone"; `kept` "The whole Bible is on this phone"
- `a11y.count(n)` "12 verses"

The help line's words are the app's own (`copy.reflection.help`) and do not change.

### 8. The privacy policy and the site

In `docs/privacy-policy.md`, after "The Bible chapters you read are kept on your phone…":
- "When you search the Bible, or choose to keep it, the whole Bible in your translation is downloaded to your phone, so search and every chapter work offline; signing out removes it."
- "What you type in the Bible’s search is never sent to us and never kept. Your phone compares it with the words of the Bible and, so that it can show a help line to someone who may be in danger, with a short fixed list of plain statements. Nobody is told."

The list of screens in the analytics paragraph does not change. Rebuild the site with `node docs/site/build.cjs "<the date>"`; it goes up with the 1.6 release.

### 9. Tests

`supabase/tests/bible-search/app.cjs`, a new suite on the journal-data world, over Node's own SQLite. The world's `openDatabaseAsync` and `deleteDatabaseAsync` learn the folder, and its server signs links and serves small book files. `db/bibleText.ts` needs `expo-file-system`, which Node cannot load: the worlds that load the repository or `services/account.ts` (`journal-data`, `offline`, `profile-sync`) get a stand-in that keeps nothing, and this suite the real one. It checks:
- the 66 books stored, the progress, and six at a time at most;
- a link refused halfway: what is stored stays, one more round, then a stop, and the next run asks only for the rest;
- a changed version replaces its book alone; a failure in the middle leaves the old book whole;
- `readChapter`'s order, the row written to `bible_chapters`, and the server never asked while the Bible is kept;
- a file that is gone, is not a database, or cannot be written: "not kept", and the chapter still opens;
- `readReference` offline, for one verse, for a range of more than six and for a whole chapter; `typedPlace` on the shared cases;
- every rule of Decision 8, among them "bethlehem" in the ASV and "caesar" in the KJV, one letter, the 100, "some of these words", and the pieces of a verse put together being the verse, letter for letter;
- the switch off, a change of translation, sign-out in the middle of a run;
- the help line for every statement of the list's group about the person, for none of the other group's and for none of the sample searches, with the results the same as without it (the suite reads the statements from the file and prints none);
- no request, log line or param holds what was typed, and `BibleSearch` is not in `TRACKED_SCREENS`.

`phrases.cjs` checks that the phone's copy is exactly what the script writes. The local version and the export version do not change, so no suite that pins them does.

The breakages, each caught by a named check:
- the typed text is sent, logged or put in a param;
- the Bible is written in the person's database;
- a failed book leaves half of itself;
- a repaired book is never replaced;
- `readChapter` prefers `bible_chapters`;
- an error in the Bible's file reaches the reader;
- the text outlives a sign-out;
- a search in the KJV shows the BSB;
- a reference row for text that is not one, and "1 ch 3" read as something else;
- the two parsers drift apart;
- `parseReference` loses its six verses;
- the help line is missing for a statement, shows for the other group, or changes the results;
- the phone's copy of the list differs by one line.

## Verification

- Part A in full: lint and typecheck with 0 warnings; the Deno suite, lint and fmt (at 120); every Node suite of step 0 with `bible-search`; the breakages; the bundle export, alone, with `NODE_OPTIONS=--max-old-space-size=3072`.
- Over the built files in the git-ignored `bible-text/` folder, by a script that prints counts only: the four translations stored, all 4,756 chapters equal to their files, and the 45 remembered lines found as Decision 8 says.

## Phone walk-through

Before B0:
- the deploy and the restarted dev server ("What you do yourself" A), GraceHush open and in front;
- the owner's development account, on the BSB;
- it costs nothing but two downloads of up to 6 MB.

The agent does every check itself through the app's own handlers, except where it says the owner.

- **B0.** **Do:** nothing. **Expect:** signed in, this step's code, local version 12, no `bible` folder, and `ENABLE_FTS5` among SQLite's compile options. **Read:** an inspector probe.
- **B1.** **Do (the owner):** tap "Search the Bible". **Expect:** the keyboard is up, the line counts to the end and goes; 66 books and 31,086 verses are stored; scrolling was never stuck. **Read:** the store with times, the two counts, and the longest gap of a 16 ms timer during the run. Also one link's `content-encoding`: Supabase does not document compression, a public file of the same kind came back compressed on 2026-12-23, and without it the download is 5.8 MB in place of 1.4.
- **B2.** **Do:** type "jn 3 16", then "john 30". **Expect:** "Go to John 3:16"; then "John has 21 chapters." with the book under it. **Read:** the rendered rows.
- **B3.** **Do:** type "peace". **Expect:** at most 100 verses, the word in semibold, each text equal to the kept chapter's; no request left the phone. **Read:** the rows, the time each search took, and a recorder on `fetch`, put in before the first letter. The owner sends one screenshot of the list.
- **B4.** **Do:** press the first verse. **Expect:** its chapter, the verse marked and in view. **Read:** the params and the marked verse.
- **B5.** **Do (the owner):** turn on Airplane Mode; tell the agent; turn it off again when asked. **Expect:** with no connection, Obadiah opens from a search for "obadiah", and a reflection's "Read the whole chapter" opens with its verses marked. **Read:** the two chapters and that no request was made.
- **B6.** **Do:** choose the King James Version with the chapter's chip, then search "charity". **Expect:** the KJV is fetched once and its verses come; back on the BSB, nothing is fetched. **Read:** the store, the rows, the setting back to `BSB`.
- **B7.** **Do:** clear the kept Bible with `clearBibleText()`, then open the last chapter. **Expect:** the row in the books offers to keep it again, and the chapter still opens. **Read:** the row and where the chapter came from. This leaves the phone as it was.

Not verified on this phone: the help line in the search (the suite covers it; nobody types such a statement to test it, and the line itself was checked on the phone in earlier steps); iOS emptying the folder by itself; a repaired book replacing the old one; Android.

## AGENTS.md updates

- `docs/rules/crisis-safety.md`, Crisis Screening Rules: "**The phrase list is server-only:** never sent to the client, shown or logged, and it holds no method or means." becomes "**The phrase list is the server's, with one copy on the phone for the Bible search** (the owner's yes, 2026-12-23, prompt 53): `src/constants/heavyPhrases.ts`, written from `phrases.ts` by `supabase/tests/bible-search/phrases.cjs --write` and held equal by it. In that search alone, what is typed is compared with the list's group about the person themselves, on the phone, and a match shows the app's own `HelpLine` above results that do not change. Nothing typed is sent, kept, logged or counted, and neither is a match. Every entry, message, post and name is still screened by the server. The list is never shown or logged, and it holds no method or means." The rest of the bullet stays.
- `docs/rules/data-and-sync.md`, Local Cache & Offline Rules: the kept Bible (its own files in the caches folder, when it is fetched, the versions, what an error means, sign-out), `readChapter`'s order, and the reference read on the phone, in place of "A reflection's reference always goes to the server".
- `docs/rules/backend.md`: `read-bible`'s third request, `signBooks`, `parseChapterRange`; "A phone never asks again for a chapter it keeps" gains the whole Bible's versions.
- `docs/rules/screens.md`, 12: the pill, `BibleSearch`, the row in the books. `docs/rules/navigation.md`: `BibleSearch`, and `BibleChapter` with a book alone.
- `docs/rules/privacy-and-analytics.md`: `BibleSearch` is not tracked, and why.
- `docs/rules/testing-and-release.md`: the new suite and `phrases.cjs`.
- `AGENTS.md`, "Project in brief": the 1.6 sentence gains the search and the whole Bible on the phone. Copy it to `prompts/AGENTS.md`, check the two are identical and under 40,000 characters.
- `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
