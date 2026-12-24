# 52 · Highlights and saved verses (release 1.6)

Read AGENTS.md first and follow it strictly.

The third of the nine prompts from the Bible.com comparison, in the owner's order 51, 54, 52, 53 (the frame of the Bible tab is in prompt 51, "The Bible tab through 1.8"). On Bible.com people highlight verses in colors, bookmark them and keep notes. GraceHush does better where it counts:
- a note is a journal entry ("Write about this verse"), private and kept with the rest of the person's words;
- a verse, or several in a row, can be shared as a painted picture;
- nothing anyone marks is ever counted, or shown to anyone else.

Status: built 2026-12-24, on development and walked through the same day, B0 to B8 PASS (its entries in `docs/build-log.md` say what was decided on the way); drafted 2026-12-21, reviewed 2026-12-23. It waits on:
- the owner's part A of "What you do yourself", then the walk-through;
- the owner's look at the four colors on the iPhone (Decision 6), at B1 of the walk-through: the build uses these four until then;
- the owner's yes to the copy (step 8) and to the privacy policy's words (step 9), before the 1.6 build.

## What is there today

| What | Where |
| --- | --- |
| A chapter's verses, each one button, drawn by one component for the chapter reader and for a reading plan's day. `highlight` marks a reflection's passage in blush and scrolls to it; a tap calls `onVerse` | `components/bible/ChapterBlocks.tsx`, `screens/bible/BibleReader.tsx`, `screens/bible/BibleChapterScreen.tsx`, `screens/reading/ReadingDayScreen.tsx` |
| A tapped verse opens a sheet: "Ask Scholar about this" (with the "Pro" chip where Scholar's own button has it) and "Write about this verse". The verse of the day's More opens the same sheet for a passage, with "Read the whole chapter" first | `components/bible/VerseSheet.tsx`, `hooks/useVerseSheet.ts` (`openVerse`, `openPassage`, `askScholar`, `writeAbout`) |
| A passage in one chapter, `VersePlace` (`{ book, chapter, first, last }`), its reference ("John 3:16–17") and its words (null when a verse of it is not there) | `constants/verseOfDay.ts`, `utils/bible.ts` (`passageReference`, `passageText`), `utils/format.ts` (`quoteVerse`, `flowVerse`) |
| A chapter: the kept copy at once (the 300 read last), else the server's | `data/bibleRepository.ts` (`readChapter(bookId, chapter, translation?)`) |
| A chapter opened by a reference, with its verses marked. The server reads the reference, and refuses one of more than six verses (`MAX_VERSE_SPAN`); prompt 53 lifts both limits | `navigate("BibleChapter", { reference })`, `readReference`, `_shared/bible/reference.ts` |
| The queue of small changes made on the phone: one row per key, a later change takes the earlier one's place and counts a revision; sent first of all, one at a time, with retries, never held for the AI permission. Since prompt 54 (local version 11) it takes any kind of change, and one with no journey has `journey_id` NULL | `db/readingChanges.ts`, `data/readingSync.ts`, `services/syncEngine.ts` |
| The server's rows read at most once a minute and laid under what waits | `data/readingRepository.ts` (`refreshReading`) |
| The verse of the day's card: the play disc, Share, More | `components/bible/VerseOfDayCard.tsx`, `hooks/useVerseOfDay.ts` |
| Its Share: the word card's picture on the iPhone, else the text in GraceHush's share panel | `hooks/useVerseShare.ts`, `hooks/useWordShare.ts`, `utils/wordCardLayout.ts`, `components/ShareSheet.tsx`, `copy.reflection.share.message` |
| No clipboard package is installed, but React Native 0.88 still carries its own `Clipboard` module, so it is in every build of the app | `node_modules/react-native/React/CoreModules/RCTClipboard.mm` |
| Pieces to reuse: a fade that rises and respects Reduce Motion, a toast, two chips, a sheet, a long list with headings that stick, a pushed screen's header | `components/FadeIn.tsx`, `components/Toast.tsx`, `components/SegmentedControl.tsx`, `components/BottomSheet.tsx`, `screens/journal/EntriesScreen.tsx`, `screens/reading/ReadingHistoryScreen.tsx` |
| The export at schema version 9 after prompt 54, and the deletion's list of tables | `export-data/archive.ts`, `_shared/account/userData.ts`, `delete-account/lifecycle.ts` |

Verse numbers name the same place in all four translations, but for 22 places (counted over the 264 book files): 12 verses only the KJV and the WEB print, 4 only the KJV prints, and Romans 16:25–27, which the WEB prints as 14:24–26.

## Goal

In the Bible tab a person selects one verse or several in a row, and with one more tap highlights them in one of four colors, saves them, asks Scholar, writes about them, shares them as a picture or copies them. They find everything they marked in one place, and nobody else sees any of it.

## Decisions

1. **Select, then act, in no more taps than today.** A tap on a verse selects it and shows a bar at the foot of the screen with everything that can be done. There is no "More" and no second layer. It is the same in the chapter reader and in a plan's day.

   | To | Today | Now |
   | --- | --- | --- |
   | ask Scholar about a verse, or write about it | 2 taps | 2 |
   | highlight, save, share or copy a verse | not possible | 2 |
   | take a color or a save off again | not possible | 2 |
   | take in one more verse beside it | not possible | 1 more |

   `VerseSheet` stays for the verse of the day's More alone.
2. **What a tap does** (`tapVerse`, pure):
   - the verse right after the last selected one, or right before the first, joins the selection;
   - the first or the last selected verse leaves it, and the only selected verse ends it;
   - any other verse, one in the middle included, starts the selection again at that verse.

   So a selection is always verses in a row in one chapter (a `VersePlace`), and holds nothing the person did not tap. "Right after" is by number: at the few numbers a translation leaves out, a tap on the far side starts again.
3. **What ends a selection:** the bar's close; an action, once it is done; another chapter, translation or the books; leaving the screen. Scrolling keeps it. The bar covers the foot of the page, so the page gains the bar's height at its end, and when the tapped line would be under the bar the page scrolls up just enough to show it (with no animation under Reduce Motion).
4. **The bar** (`SelectionBar`), docked at the foot over the page with no scrim, so reading goes on above it: `card` white, the sheet's top corners, petal edge and shadow, clear of the home indicator. From the top:
   - the reference ("John 3:16–17", `text-scripture-ref`, a heading) and a close button;
   - the four colors: circles of 28 in targets of 44, each with a mauve ring (5.7:1 on white), a check on the one every selected verse has. A tap on that one takes the color off;
   - five actions, each a 44 blush circle with a plum icon over one word: **Save** (a bookmark; filled and "Saved" when every selected verse is saved), **Scholar**, **Write**, **Share**, **Copy**.
   - Scholar has the small plum "Pro" pill on the corner of its circle exactly when the sheet's button shows it today: the plan is known and is not Pro, and the account's free conversation is used up or cannot be read. It is then read "Ask Scholar about this, Pro" (`copy.bible.a11y.askScholarPro`), and it does the same thing.

   The actions are one list in this file. They stand in one row while a cell has 48 points for each unit of text size, and otherwise in rows of three; labels stop growing at 1.3. Measured with the app's own fonts, five cells and six fit at every width from 320 to 430 and at text sizes 1 and 1.3, and the bar takes a quarter of a usual screen. **So prompt 57 adds its sixth cell, "Friends", after Share, and changes nothing else here.**

   It appears with `FadeIn`, and at once under Reduce Motion. No haptic.
5. **What an action does.** Highlight and Save show at once in the chapter; Save says "Saved" in a `Toast` (or "Removed from saved"). Copy says "Copied". Share shows a spinner in its cell while the picture is made, and the selection ends when the share menu closes. Scholar opens a new conversation with the question typed and not sent, and Write opens New Entry with the reference as its name, both as today. If the phone could not keep a mark, a `Toast` with `tone="note"` says so and nothing changes.
6. **Four colors** (the owner's to approve on the phone): rose `#F5CCDA`, gold `#F8E3AB`, sage `#CDE0C2`, lavender `#DACFF0`. Ink on them is 9.4:1 or better. They stay apart from each other (6.6 or more, CIEDE2000), from blush and from the page, also for people who do not see red and green, or blue and yellow, apart. Color is never the only sign: a screen reader hears its name, and the list of highlights names each color in words. The small verse number is plum on a color (6.4:1), because rosewood would be under 4.5:1 there.
7. **How marks show in a chapter.** A highlighted verse has its color behind it, in the shape of a reflection's passage. A saved verse has a small rosewood bookmark in the margin beside its first line. A selected verse has a plain plum line under its words, which shows on every color (it was written as a dotted one; the owner chose the plain one at B1, because React Native draws a dotted line through the words on the iPhone). Where a reflection's passage and a highlight meet, **the person's own color is drawn**, so a color they have just chosen always shows; the verse is still read as "marked".
8. **Saved is a bookmark, everywhere in the Bible tab** (a plan in 54, a verse here). In GraceHush a heart is a kept affirmation or a heart on a group post.
9. **One row per verse.** `bible_marks` holds a person's book, chapter, verse, color (or none) and `saved_at` (or none). A row exists only while it has one of the two. Saving stamps every verse of the selection with one moment, so one save is one passage in the list. No verse text and no date of a highlight is stored anywhere.
10. **The phone first, then the server.** A mark is written on the phone at once and queued under `mark:{book}:{chapter}:{verse}` with the verse's whole state; a verse with neither is a delete. So:
    - **offline** it waits, and goes when the phone can send;
    - **two phones** agree within a minute of opening the Bible tab, and the last change made to a verse wins, its color and its save together;
    - **sign-out** takes the marks off the phone with the database, and with them a change that never reached the server, as for a tick;
    - **a new phone** shows every reference at the first refresh, and the words as the rows appear.

    A selection grows one tap at a time, so it stays small, and a person can never have more rows than the Bible has verses.
11. **A mark belongs to a place, not to a translation.** It shows in all four. At one of the 22 places a translation leaves out, the chapter has no verse to draw it on, and the list shows the reference with "Not in the World English Bible." In the BSB a psalm's title is part of verse 1 and is marked, shared and copied with it; the other three keep it as a heading.
12. **Share and Copy.** A selection of up to 500 characters goes as the word card's picture, with "A verse for you" as its headline, the reference and translation at its foot, and the scene of the chapter's book (its place among the 66, modulo the number of `playerScenes`). Over 320 characters it is drawn at text size 1 at most, so it stays a card (1.4 times as tall as wide at the longest, on a 390-point phone). Over the four translations that takes in every single verse but one (Esther 8:9 in the KJV and the ASV), 99% of pairs and four in five passages of three. A longer one, and every selection where no picture can be made, goes as text in the share panel. Copy puts the words, the reference and the translation on the clipboard in one tap, with React Native's own module; if a later version of React Native no longer has it, Copy opens the iPhone's share menu, which has its own Copy.
13. **"Highlights and saved verses"** (`BibleMarks`, a pushed screen) has two chips:
    - **Saved:** the passages, the newest save first;
    - **Highlights:** a heading for each color in use, with its name and its dot, then its passages in the Bible's order; verses in a row in one color are one passage.

    A row is the reference and its words (at most four lines). A tap opens the chapter at the passage; the "⋯" beside it opens a sheet with "Remove from saved" or "Remove highlight". It opens on Highlights when nothing is saved.
14. **The words in the list never flood the server.** References show at once. The words come through `readChapter`, one ask per chapter and visit, two at a time (`READING_PASSAGES_AT_ONCE`), and only for rows on or near the screen (`windowSize={3}`); a row scrolled past before its turn is not asked for. Offline, rows whose chapter is not on the phone show their reference, under one line at the top of the list. Once prompt 53 keeps the whole Bible, `readChapter` finds the words on the phone and this list fills at once, offline too, with no change here.
15. **The way in** (the frame, item 7): one row on the Bible home, above "Browse the Bible", in that row's look with a bookmark. It is there only while something is marked.
16. **The verse of the day gains Save:** a bookmark on its card, before Share. Its four controls fit at 320 wide. The card's sheet does not change.
17. **Private, and never counted.** Row level security makes marks the person's alone. No event, and `BibleMarks` is not added to `TRACKED_SCREENS`: like Your Entries and Earlier journeys it lists the person's own things. No log line names a verse or a color. Marks are in the export and go with the account. Free on every plan.
18. **Nothing is installed,** no switch is added, and the development build on the iPhone is enough.

## Out of scope

- Notes apart from the journal: "Write" is the note. Listening to a saved passage (prompt 46's cost rule), and sharing with friends (57).
- Colors chosen freely, highlights in a reflection's Scripture card, searching the list, and verses that are not in a row.

## What you do yourself (step by step)

**Before the implementation: one yes,** to the migration of step 1. It adds one table, which holds only which verses a person marked, the color and when they saved one. Your yes to implementing this prompt, given after reading this line, counts as that yes. Nothing else: no new key, account or switch is needed (both `.env.local` files were checked by name on 2026-12-23).

**A. After the implementation, before the walk-through (about 10 minutes).** The agent tells you when, one step at a time. The order matters: the export and the deletion fail if they are deployed before the table is there.
1. **The table, on development (2 minutes).**
   1. Open the Supabase dashboard and choose the development project.
   2. Open **SQL Editor** and press **+** for a new tab.
   3. Paste (the agent has put the migration on your clipboard) and press **Run**.

   Expect "Success. No rows returned". Reply "done".
2. **The two checks (3 minutes).** The agent puts each file on your clipboard in turn; paste it in a new tab of the same editor and press **Run**.
   1. `supabase/tests/rls_selftest.sql`. Expect `true` in the `passed` column of every row. (On a day the app has not been opened three rows may be empty: their name then says “skipped”.) Reply "done", or send a screenshot of any row that says something else.
   2. `supabase/tests/preflight.sql`, which only reads. Expect its row "highlights and saved verses (prompt 52)" to begin with "exists, row level security on". Send a screenshot of that row.
3. **The deploy (2 minutes).** In PowerShell, in the repo's folder, run `node $HOME/Downloads/GraceHush-tools/owner-deploy-52.cjs`. The agent writes this tool during the implementation, on the model of `owner-deploy-51.cjs` beside it. It checks that the table is there, deploys `export-data` and `delete-account` to development, sends the four probes to each and saves the database types for the agent. Expect "ALL STEPS OK" at the end. Reply "done": the agent reads the summary itself.
4. **The dev server.** Restart it with `npx expo start -c --dev-client`, or tell the agent to run its own on 8082. Then force-quit GraceHush and open it again.
5. Keep GraceHush open on the iPhone, in front and connected to the dev server.

**B. Production (on the owner's word),** after the production parts of 43b and 54:
1. The migration and the two checks, as in A1 and A2, in the production project.
2. The deploy of `export-data` and `delete-account`, taken from the commit of this release; the agent gives you the command. The tool stops before anything when production lacks a table they read (`backend.md`).
3. The rebuilt site, uploaded with the 1.6 release.
4. The 1.6 build, only on your own words. Until it is out nobody sees anything new, so there is no switch.

## Steps

### 0. Baseline

Before changing anything, run Part A and write the counts down: lint, typecheck, the Node suites `verse-of-day`, `reading-plans`, `journal-data`, `offline`, `share-card`, `analytics` and `account`, the Deno suites with `export-data`'s own, and PGlite with its negative variants.

### 1. The migration (after the owner's yes)

A new file in `supabase/migrations/`, after prompt 54's, for the new table `bible_marks`. It was tried for this review in PGlite on the repository's own migrations, twice, under both settings of "Automatically expose new tables".
- Columns: `user_id` (text, not null, default `public.requesting_user_id()`, references `users_profile` on delete cascade), `book` (text), `chapter` and `verse` (integer), all not null; `color` (text) and `saved_at` (timestamptz), both nullable. Primary key `(user_id, book, chapter, verse)`.
- Checks: `book` matches `^[1-3A-Z][A-Z]{2}$`; `chapter` from 1 to 150; `verse` from 1 to 176; `color` one of the four; and `color` or `saved_at` is set.
- Row level security with four policies for the owner, on the model of `reading_journeys`: select, insert (`WITH CHECK`), update (`USING` and `WITH CHECK`) and delete.
- Grants to `authenticated`: select and delete on the table; insert **and update** on `book, chapter, verse, color, saved_at`. The update must name the key's columns too: the app writes with an upsert, and PostgREST sets every column it was sent. Without them every such write is refused (`42501`), a verse's first one too. `user_id` is granted to nobody.
- `supabase/tests/rls_selftest.sql` gains checks for: a mark made and changed by the very upsert the app sends; another account that sees, changes and deletes nothing; `user_id` never written by the app; a row with neither, an unknown color and a wrong book, chapter or verse, each refused; a visitor refused; the cascade.
- `supabase/tests/preflight.sql` gains a row for the table: whether it is there, its row level security, and what the app and a visitor may touch.
- `supabase/tests/run-in-pglite.mjs`: `bible_marks` in the list of rows left behind, and the broken variants: no `WITH CHECK`, the update grant without the key's columns, no color check, the row with neither allowed, no cascade, `user_id` granted.

### 2. The app's data

- **Types:** `MarkColor` and `BibleMark` (`{ book, chapter, verse, color, savedAt }`) in `types/index.ts`; the table in `types/supabase.ts` (compared with the generated file after the deploy) and in `types/database.ts`, with only the five granted columns to write.
- **`constants/app.ts`:** `MARK_COLORS` in the bar's order, and `VERSE_PICTURE_MAX_CHARS` (500).
- **`db/schema.ts`, version 12:** `bible_marks` on the phone (`book`, `chapter`, `verse`, `color`, `saved_at`; the primary key is the place). Places and a time, no words: not sealed. A new `db/bibleMarks.ts` reads and writes it.
- **The queue:** `db/readingChanges.ts` gains the kind `mark`, `markKey` and `enqueueMark`, and `readValue` its value (the place, the color and the time). `data/readingSync.ts` gains its request: an upsert, or a delete when both are gone. `services/syncEngine.ts` does not change. A mark the server refuses for good leaves the queue silently, as a tick does, and the next refresh shows what the server has.
- **`data/marksRemote.ts`** (new) is the only code that queries `bible_marks`: `selectMarks` (pages of `READING_TICKS_PAGE_SIZE`, the column list `MARK_COLUMNS` in `data/columns.ts`, filtered by the user), `upsertMark` (`onConflict: "user_id,book,chapter,verse"`) and `deleteMark`.
- **`data/marksRepository.ts`** (new): `readMarks()`, `readChapterMarks(book, chapter)`, `highlightVerses(place, color | null)`, `saveVerses(place, saved)` (both answer whether the phone kept it), `refreshMarks(force?)` and `subscribeMarks(listener)`.
- **The refresh** runs when the Bible home, a chapter, a plan's day or the list takes focus, at most once a minute (`READING_PLAN_REFRESH_MS`). **A verse that waited when the server was asked, or that was changed on the phone since, keeps what the phone has.** Reading what waits only after the answer, as the reading refresh does, is not enough: a mark sent while the answer was on its way would vanish from the phone until the next refresh.
- **`utils/marks.ts`** (new, pure): `tapVerse(selected, { book, chapter }, verse)`; `savedPassages(marks)` (the verses of a chapter with the same `savedAt`, in a row, newest first); `highlightedPassages(marks)` (by color, in the Bible's order); `markedText(blocks, place)` (the words of the verses that are there, or null for none).

### 3. Selecting, and drawing the marks

- **`hooks/useVerseSelection.ts`** (new) holds the selection for a screen: `passage` (`{ place, text, translation }` or null), `rangeIn(book, chapter)` for the drawing, `tap(chapter, verse, pageY)`, `clear()`, the bar's height, and what the screen's `ScrollView` needs (its ref and `onScroll`) to keep the tapped line above the bar.
- **`hooks/useChapterMarks.ts`** (new): a chapter's marks by verse, read again when `subscribeMarks` says so.
- **`ChapterBlocks`** takes the marks and the selected range, and draws them as Decision 7 says. `onVerse` also gives the touch's `pageY`. A selected verse has `accessibilityState.selected`.
- **`BibleReader`, `BibleChapterScreen` and `ReadingDayScreen`** use both hooks and render one `<SelectionBar selection={…} />` in place of `VerseSheet`. `openVerse` leaves `useVerseSheet`.
- **VoiceOver.** The bar comes after the page in the tree, so it is the last thing on the screen. A new selection is announced: "John 3:16 selected. The actions are at the bottom of the screen."

### 4. The bar and its actions

- **`components/bible/SelectionBar.tsx`** (new) owns the bar, its toast and its share panel, so a screen adds one line and prompt 57 one cell. `Toast` keeps clear of a tab bar and a dock these screens do not have, so it stands just above the bar. Icons: `bookmark` and `bookmark.fill` (Android `bookmark_border` and `bookmark_added`, whose symbols have no filled form).
- **`hooks/useAskScholar.ts`** (new): the question and the "Pro" chip's rule, moved out of `useVerseSheet`, which then uses it too.
- **`hooks/useVerseShare.ts`** now takes what it shares (`{ headline, text, reference, translation, scene }`) and chooses the picture or the text. The verse of the day passes its own headline and its date's scene, as before.
- **`services/clipboard.ts`** (new): `copyText(text)`, through `TurboModuleRegistry.get("Clipboard")` as `services/wordCardShare.ts` looks for Skia, never `import { Clipboard } from "react-native"`, which warns. It answers false when the module is not there, and the bar then calls `openSystemShare`.
- **Colors:** `--color-mark-rose`, `--color-mark-gold`, `--color-mark-sage` and `--color-mark-lavender` in `global.css`, and `markColors` in `constants/theme.ts`. Write each class name whole (`bg-mark-rose`), or Tailwind does not see it.

### 5. The list, the home and the card

- **`screens/bible/BibleMarksScreen.tsx`** (new), route `BibleMarks: undefined` in `navigation/types.ts` and `RootNavigator`: Decisions 13 and 14. States: two `Skeleton` rows; empty, with a line for each chip; offline.
- A row opens `BibleChapter` with `{ reference: passageReference(…) }`. Until prompt 53, a passage of more than six verses opens by its first verse, because the server refuses a longer reference.
- **`BibleScreen`:** the row of Decision 15.
- **`VerseOfDayCard`:** `saved` and `onSave` as props, a bookmark in the row before Share. The screen reads the state with `useChapterMarks` and saves with `saveVerses(verse.place, …)`.

### 6. The export and the deletion

- `_shared/account/userData.ts` reads the marks in the order of their place. `export-data/archive.ts`: schema version 10. `journal.json` gains `bibleMarks` (book, chapter, verse, color, `saved_at`). `journal.md` ends with "Highlights and saved verses", one line for each verse in the Bible's order ("John 3:16: highlighted in rose, saved on December 23, 2026"), never its words. The README names the section.
- `delete-account/lifecycle.ts`: `bible_marks` in the list of tables counted after the cascade.
- Only these two functions import what changes, and no contract file does, so the functions and the app may be separate commits.

### 7. Tests

A new suite, `supabase/tests/bible-marks/app.cjs`, on the model of `supabase/tests/verse-of-day/app.cjs`, with `bible_marks` in the fake server of `supabase/tests/journal-data/world.cjs` (its grants and checks as the migration's). It covers:
- `tapVerse`: joining at both ends, leaving, the middle, a verse far away, a number the translation leaves out, another reading of the same day;
- the selection ended by the close, an action, a new chapter, a new translation and a lost focus, and kept while scrolling;
- a highlight and a save made offline, changed twice, sent once each; the last state wins; neither left is one delete; a verse that keeps its color when its save goes;
- a refresh whose answer is older than a mark: sent before, during and after the answer;
- a second phone's mark arriving, and all marks coming back to an empty phone;
- the passages of both lists, in each translation, at the 22 places and at Romans 16:25–27;
- the list asking for each chapter once, two at a time, and only for rows drawn;
- the picture up to 500 characters and the text beyond; Copy, and its way out with no module;
- the bar's words, states and order, with five cells and with six;
- no event, no log line with a verse or a color, no words of Scripture in the database.

Tests that change with this step:
- `offline/run.cjs` and `journal-data/run.cjs` pin the local version, and the second drops tables by name: both gain version 12 and `bible_marks`;
- `verse-of-day/app.cjs`: the chapter's and the day's sheet (now the bar), `openVerse`, `useVerseShare`'s argument, the card's controls and its list of words;
- `reading-plans/app.cjs`: the new files in its list of files with no raw color, call or log;
- the export's tests (`archive_test.ts`, `groups_test.ts`, `reading_test.ts`): schema version 10; `lifecycle_test.ts`: the list of tables; the tables in `process-entry/testing/fakes.ts`.

The breakages, each caught by a named check:
- a tap that opens the sheet, a far tap that extends the selection, a selection kept in a new translation;
- a color hidden by a reflection's passage;
- a row left with neither, the words of a verse written to the database, `select("*")`;
- what waits read only after the server's answer;
- every chapter of the list asked for at once;
- a picture of 501 characters, a share without its reference;
- the update grant without the key's columns, the export writing a verse's words;
- an event about a mark, or `BibleMarks` in `TRACKED_SCREENS`.

### 8. Copy (for the owner's approval)

`copy.bible.marks`:
- `colors` "Rose", "Gold", "Sage", "Lavender"
- `save` "Save", `saved` "Saved", `scholar` "Scholar", `write` "Write", `share` "Share", `copy` "Copy"
- toasts: "Saved", "Removed from saved", "Copied", and "We couldn’t save that. Please try again."
- `pictureHeadline` "A verse for you"
- what Copy puts on the clipboard: the quoted verse, then on its own line "John 3:16–17 (BSB)"
- `title` "Highlights and saved verses" (the home's row and the screen), the chips "Saved" and "Highlights"
- `empty` "Verses you highlight or save will be here."; for one chip, "Verses you save will be here." and "Verses you highlight will be here."
- `offline` "Connect to the internet to read the verses that aren’t on this phone yet."
- `notIn(name)` "Not in the World English Bible."
- `removeSaved` "Remove from saved", `removeHighlight` "Remove highlight"

For a screen reader:
- "Verse 16, highlighted rose, saved." before the verse's words, with "marked" for a reflection's passage; the hint "Selects this verse", in place of "Shows Ask Scholar about this";
- the announcement of step 3; "Highlight rose" and "Rose, chosen"; "Clear selection"; "More for John 3:16–17";
- the actions in full: "Ask Scholar about this", "Write about this verse", "Share", "Copy", "Save", "Saved";
- "Save the verse of the day" and "Saved, the verse of the day".

### 9. The privacy policy and the site

`docs/privacy-policy.md`:
- 1.1, after the reading plans: "**Your highlights and saved verses.** Which Bible verses you highlight or save: the verse’s place, the color, and when you saved it. No one else sees them."
- 1.5: they are kept on the phone so they show offline, and signing out removes them; and the sentence about sharing a picture also names a Bible verse.
- 2 and Supabase's row in 3: "highlights and saved verses" beside the reading plans.
- 7: kept until the person removes them or deletes the account.
- 8: in the export, by their place in the Bible; and in what deleting the account deletes.

Do not write "the verse of the day" there: a check counts it. Rebuild the site with `node docs/site/build.cjs "<the date>"`; it is uploaded with the 1.6 release.

## Verification

- Part A in full: lint and typecheck with 0 warnings; every Node suite of step 0 and `bible-marks`; the Deno check, lint, fmt (at 120) and tests; PGlite with its negative variants; every breakage caught; the bundle export, alone, with `NODE_OPTIONS=--max-old-space-size=3072`.
- End to end on development: a highlight and a save made on the phone reach the server, and come back to a phone that has none.

## Phone walk-through

Before B0:
- The steps of "What you do yourself" A are done, the restart included: this step adds files and changes `global.css`.
- The owner's development account, on the BSB. It costs nothing.
- GraceHush stays open and in front for the whole run.

The agent opens the screens, presses the app's own controls through their handlers and reads every result. The owner has two short turns, at B1 and B4.

- **B0.** **Do** (the agent): open the Bible tab. **Expect:** signed in; local version 12; no marks on the phone or the server, and no row for them on the home. **Read:** `PRAGMA user_version`, `readMarks()`, `selectMarks()` and the rendered home.
- **B1.** **Do** (the owner): in John 3, which the agent has opened, tap verse 16, then verse 17. **Expect:** both underlined, the bar with "John 3:16–17", four colors and five actions, and nothing of verse 17 under the bar. **Read:** the bar's rendered words, and its place and the verse's in points. The agent then colors four verses, one in each color. **The owner looks and says yes to the four colors, or which one to change**, with a screenshot.
- **B2.** **Do** (the agent): highlight verses 16 and 17 in rose, save them, take the save off 17. Then clear these rows from the phone alone and ask the server again. **Expect:** two rows on the server (16 rose and saved, 17 rose); after the refresh the phone has the same two, as a new phone would. **Read:** the local rows and `selectMarks()`, before and after (counts, colors and booleans).
- **B3.** **Do** (the agent): with a verse selected, press Scholar, go back, select again, press Write. **Expect:** a new conversation with the question typed and not sent; New Entry in write mode named by the reference; the selection gone each time. **Read:** the routes and their params. Nothing is sent or saved.
- **B4.** **Do:** the agent presses Copy; then the owner selects John 3:16 and taps Share. **Expect:** the clipboard holds the quoted verse and "John 3:16 (BSB)"; the iPhone's share menu shows one picture ("A verse for you", the verse, "John 3:16 · BSB"). Close the menu. **Read:** whether the clipboard equals the expected text (yes or no only); a screenshot of the menu.
- **B5.** **Do** (the agent): open "Highlights and saved verses" from the home; look at both chips; choose the King James Version in a chapter and come back; remove the highlight of verse 17; choose the BSB again. **Expect:** each row's words equal the kept chapter's, in the BSB and then in the KJV; the removed row gone here, in the chapter and on the server. **Read:** the rendered lists, the chapters asked for, and the rows.
- **B6.** **Do** (the agent): open today's day of a plan the account follows and select a verse. **Expect:** the same bar. **Read:** its rendered words. With no running plan the suite covers it, and the report says so.
- **B7.** **Do** (the agent): press Save on the verse of the day, then again. **Expect:** its verses saved, the bookmark filled, then both gone. **Read:** the rows and the card's label.
- **B8.** **Do** (the agent): remove the test marks through the app's own functions. **Expect:** no marks on the phone or the server, and the home's row gone. **Read:** as B0.

Not verified on this phone: what VoiceOver says (the agent reads the labels, states and order), a second phone and an offline day (the suite covers both).

## AGENTS.md updates

- `AGENTS.md`, "Project in brief": the 1.6 sentence gains highlights and saved verses. Copy the file to `prompts/AGENTS.md`; the two are identical and under 40,000 characters.
- `docs/rules/screens.md`, 12 and 12b: select then act, the bar, the marks in a chapter, the home's row, `BibleMarks`, the card's bookmark; `VerseSheet` is the verse of the day's alone.
- `docs/rules/navigation.md`: `BibleMarks`.
- `docs/rules/data-and-sync.md`: "Bible marks" (one row per verse, the queue's key, the last state wins, the refresh rule, no text) and local version 12.
- `docs/rules/database.md`: `bible_marks`, its policies and why the update grant names the key.
- `docs/rules/ui-and-design.md`: the four mark colors, plum numbers on them, the bookmark for saved, and that marks make no haptic.
- `docs/rules/privacy-and-analytics.md`: `BibleMarks` is not tracked and no event is about a mark.
- `docs/rules/backend.md`: the export's schema version 10 and `bibleMarks`.
- `docs/rules/testing-and-release.md`: the new suite. `docs/vendor-notes.md`: React Native's own `Clipboard`, and what to do when it goes.
- `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
