# 52 · Highlights and saved verses (release 1.6)

Read AGENTS.md first and follow it strictly.

The third of the nine prompts from the Bible.com comparison, in the owner's order 51, 54, 52, 53 (the frame of the Bible tab is in prompt 51). On Bible.com people highlight verses in colors, bookmark them, and keep notes. GraceHush does better where it counts:
- a note is a journal entry ("Write about this verse", prompt 51), private and kept with the rest of the person's words;
- a saved verse can be heard and shared as a painted picture;
- nothing anyone marks is ever counted or shown to others.

Status: draft, written 2026-12-21 on the owner's instruction (prompt 51). It has not been reviewed; the owner asks for the review pass before "Implement it". After that it waits on:
- the owner's yes to the migration (step 1) and to the four highlight colors (Decision 4);
- the copy (step 6) and the privacy policy's words (step 7).

It builds on prompt 51 (the verse sheet's actions, the verse of the day card, `passageReference`). Implement 51 first.

## What is there today

| What | Where |
| --- | --- |
| The chapter: each verse one press target. A tap opens the verse sheet; a reflection's passage is marked in blush | `screens/bible/BibleChapterScreen.tsx`, `BibleReader.tsx`, `components/bible/ChapterBlocks.tsx` |
| The verse sheet: the reference, "Ask Scholar about this", and since prompt 51 "Write about this verse" (and "Read the whole chapter" from the verse of the day) | `components/bible/VerseSheet.tsx`, `hooks/useVerseSheet.ts` |
| The verse of the day card: Listen, Share as a picture, More (prompt 51) | `components/bible/VerseOfDayCard.tsx`, `hooks/useVerseOfDay.ts` |
| Chapters kept on the phone (the 300 read last) | `db/bibleChapters.ts`, `data/bibleRepository.ts` |
| A queue of changes made on the phone first and sent by the sync engine, with retries and a key per item | `db/readingChanges.ts`, `data/readingSync.ts`, `services/syncEngine.ts` |
| The word card's picture share (iPhone) and the text share panel | `services/wordCardShare.ts`, `components/ShareSheet.tsx` |
| No clipboard package is installed. The iPhone's share menu has its own Copy | `package.json` |
| The export at schema version 9 after prompt 54 | `export-data/archive.ts` |

## Goal

In the Bible tab, a person can select one verse or several in a row, highlight them in one of four colors, save them, share them as a picture, ask Scholar or write about them. They find everything they marked in one place, and nobody else sees any of it.

## Decisions

1. **Select, then act.** In the chapter, a tap on a verse selects it: a dotted underline, read as "Verse 16, selected". A tap on the next or the previous verse extends the selection. A tap on a verse that is not next to it starts a new selection, and a tap on a selected verse at either end removes it. While something is selected, a bar sits at the foot of the screen:
   - the reference ("John 3:16–17");
   - four color dots (Highlight);
   - Save, Share and More.

   More opens the verse sheet for the selection, with Copy, "Ask Scholar about this" and "Write about this verse". A tap outside the verses, or the bar's close, clears the selection. This replaces "a tap opens the sheet" (prompt 43); the sheet itself stays.
2. **A mark is per verse.** `bible_marks` holds one row per verse a person marked: `user_id`, `book`, `chapter`, `verse`, `color` (null, or one of four), `saved_at` (null or when), `updated_at`; the primary key is `(user_id, book, chapter, verse)`.
   - A row exists only while it has a color or is saved. Removing both deletes it.
   - Highlighting a selection writes its color on each verse; a verse already highlighted takes the new color. The bar's selected color dot removes the highlight.
   - Saving a selection stamps `saved_at` on each verse, and Save again on a fully saved selection removes it.
   - No text is stored anywhere: the words are always the server's, read from the kept chapter, in the person's translation (prompt 43b); a verse number is the same place in every translation, so a mark shows in any of them (a verse a translation does not have, one of the 16 the BSB keeps in footnotes or Romans 16:25–27 in the WEB, shows its reference alone there).
3. **The phone first, then the server.** Marks are written to a local table (schema version 12, after prompt 54's 11) and queued like a reading tick, under the key `mark:{book}:{chapter}:{verse}`. A later change to the same verse replaces the waiting one. The server's rows are read when the Bible tab or a chapter gains focus, at most once a minute, and laid under the waiting changes (the reading refresh's rule). Two phones agree within a minute of a focus.
4. **Four colors** (for the owner's approval), each a light tint with ink text over 10:1. They differ from the blush that marks a reflection's passage:
   - rose `#F6DCDC`;
   - gold `#F6E7C4`;
   - sage `#DDE8D8`;
   - lavender `#E6DDF0`.

   Tokens `mark-rose`, `mark-gold`, `mark-sage` and `mark-lavender` go in `global.css` and `theme.ts`. A highlighted verse reads as "Verse 16, highlighted rose". A reflection's passage keeps blush and wins where the two meet.
5. **Copy without a new package.** Copy uses the share menu's own Copy: More's "Copy" opens the system share with the text ("“For God so loved…” John 3:16 BSB"). A one-tap copy needs `expo-clipboard` and a new build; it is offered to the owner as a later choice, not installed here.
6. **Share as a picture.** The word card's picture (prompt 51's path) with the selection's verses, its reference and the scene of the chapter's book (`bookIndex % 20`). A selection longer than 320 characters is shared as text only, because the picture is made for a short passage.
7. **Highlights and saved verses** (the frame, item 7): a row on the Bible home, "Highlights and saved verses", showing only while something is marked. It opens `BibleMarks` (pushed), which has two chips:
   - **Saved.** Passages, newest first: adjacent saved verses of one chapter saved within one minute make one passage. Each shows its text from the kept chapter (or the reference alone, with "Connect to the internet to read this passage.", when the chapter is not kept and the phone is offline) and opens the chapter at its first verse.
   - **Highlights.** The four colors as filters, and each highlighted verse with its text, in the Bible's order.

   A long press, or a swipe on a row, offers Remove.
8. **The verse of the day gains Save** (prompt 51, Decision 9). A heart on its card saves its verses, read as "Save the verse of the day" or "Saved, the verse of the day". The sheet's Save does the same.
9. **Private and never counted.** Row level security makes marks the owner's alone. No event, no count, no "most highlighted" anywhere: what someone marks is theirs. Marks go in the export (`journal.json` schema version 10, `bibleMarks`: the reference, the color and when; `journal.md` a section listing references, never text) and go with the account.

## Out of scope

- Notes separate from the journal: "Write about this verse" is the note.
- Listening to a saved passage (a free range: prompt 46's cost rule), sharing marks with friends (prompt 57 may), a "most highlighted" list.
- Colors chosen freely, and highlights inside a reflection's Scripture card.
- Another translation: the lead engineer's decision, pending.

## What you do yourself (step by step)

**Before the implementation:** say yes or change the four colors (Decision 4).

**A. After the implementation, before the walk-through (about 10 minutes).**
1. The migration on development: Supabase, the development project, SQL Editor, a new tab. Paste the whole new migration file and Run. Expect "Success. No rows returned".
2. The self-test: paste `supabase/selftest.sql` (the agent copies it for you) and Run. Expect every check passed.
3. Run `node $HOME/Downloads/GraceHush-tools/owner-deploy-52.cjs`: it deploys `export-data` and `delete-account` and generates the types. Reply with a screenshot of "ALL STEPS OK".
4. Keep GraceHush open on the iPhone, in front and connected to the dev server.

**B. Production (on the owner's word):** the migration, the deploys, the site's upload, then the build only on the owner's own words.

## Steps

### 0. Baseline

Before changing anything, run Part A (lint, typecheck, the Node suites `journal-data`, `offline`, `reading-plans`, `share-card`, the export and deletion tests, PGlite with its variants) and write the counts down.

### 1. The migration (after the owner's yes)

- `bible_marks`:
  - the columns of Decision 2;
  - checks: `color` null or one of the four, a chapter of at least 1, a verse of at least 1, and a row with a color or a `saved_at`;
  - `user_id` defaults to the requesting user and references `users_profile` on delete cascade;
  - row level security with `USING` and `WITH CHECK` for the owner;
  - grants of select, insert, update and delete to `authenticated`, of the columns the app writes only.
- `rls_selftest.sql`:
  - a mark is the owner's alone;
  - another account sees, adds and changes nothing;
  - an empty row (no color, not saved) is refused;
  - an unknown color is refused;
  - the marks go with their account.
- PGlite: both settings, twice, and the broken variants (no `WITH CHECK`, no color check, the empty-row check dropped, no cascade).

### 2. The app's data

- `db/schema.ts` version 11: `bible_marks` on the phone, the same columns; no words, so not sealed.
- `data/marksRepository.ts`:
  - `readMarks(bookId, chapter)` for the reader;
  - `readAllMarks()` for `BibleMarks`;
  - `setHighlight(selection, color | null)` and `setSaved(selection, saved)`, the phone first then queued;
  - `refreshMarks()`, at most once a minute.

  `data/marksRemote.ts` is the only code that queries `bible_marks`, with an explicit column list (`data/columns.ts`). The engine sends mark changes with the reading changes, never held for the AI permission: nothing goes to an AI.
- `utils/marks.ts` (pure):
  - the selection's rules (Decision 1);
  - grouping saved verses into passages (Decision 7);
  - a selection's reference through `passageReference`.

### 3. The screens

- **The reader** (`BibleReader`, `ChapterBlocks`):
  - each verse shows its highlight color and its selected state;
  - the selection bar is a new `components/bible/SelectionBar.tsx`, sitting above the home indicator, 44 targets;
  - the sheet opens from More.

  At 320 wide and font scale 1.3 the bar wraps its dots under the reference. Under Reduce Motion the bar appears with no slide.
- **`VerseSheet`** gains Save (its state in its label) and Copy. Its actions apply to the selection.
- **`VerseOfDayCard`**: the heart (Decision 8).
- **The Bible home**: the row of Decision 7, under "Find a plan", only while a mark exists.
- **`BibleMarks`** (pushed, `BibleMarks: undefined` in the Navigation Map): the two chips and their lists, loading, empty and offline states. Analytics sees the screen's name alone.

### 4. The export and the deletion

- `export-data`: `bibleMarks` in `journal.json` (schema version 10: the book, chapter, verse, color and `saved_at` of each row, oldest first); in `journal.md`, "Highlights and saved verses" with the references grouped as in Decision 7, never text. The README says so.
- `delete-account`: the cascade removes them. The final pass's table list gains `bible_marks`.
- Deno tests for both.

### 5. Tests

`supabase/tests/journal-data` (or a new `bible-marks/app.cjs` on its model) covers:
- the selection rules;
- a highlight changed twice offline sends one change;
- save then unsave sends one delete;
- a verse with both a color and a save keeps its row when one is removed;
- the refresh laid under waiting changes;
- the passages' grouping;
- no text stored;
- no event;
- the bar's labels with their state.

The breakages, each caught:
- a tap opens the sheet without a selection;
- a non-adjacent tap extends the selection;
- the row stays with neither a color nor a save;
- the verse's text written to the database;
- the marks query with `select("*")`;
- the export writing the verse text.

### 6. Copy (for the owner's approval)

`copy.bible.marks`:
- `highlight` "Highlight" and the four color names "Rose", "Gold", "Sage", "Lavender"
- `save` "Save", `saved` "Saved", `unsave` "Remove from saved"
- `copy` "Copy"
- `share` "Share"
- `more` "More"
- `clear` "Clear selection"
- `homeRow` "Highlights and saved verses"
- the chips "Saved" and "Highlights"
- `empty` "Verses you highlight or save will be here."
- `offline` "Connect to the internet to read this passage."
- `remove` "Remove"

The labels:
- "Verse 16, selected"
- "Verse 16, highlighted rose"
- "Save the verse of the day" and "Saved, the verse of the day"

### 7. The privacy policy and the site

`docs/privacy-policy.md` gains, under what GraceHush keeps:
- the verses you highlight or save (which verse, the color, when), never shared with anyone;
- in your export;
- removed with your account.

The data kept on the phone gains them. Rebuild the site.

## Verification

- Part A in full:
  - lint and typecheck with 0 warnings;
  - the Node suites;
  - the Deno suites for export and deletion, with lint and fmt;
  - PGlite with its variants;
  - the breakages all caught;
  - the bundle export.
- End to end on development: a highlight and a save made on the phone reach `bible_marks` and come back after the app is reinstalled.

## Phone walk-through

Before B0:
- `npx expo start -c --dev-client` and a force-quit.
- The owner's development account.
- It costs nothing.
- GraceHush stays open and in front.

- **B0.** **Do:** open the Bible tab. **Expect:** signed in; schema version 12; no marks. **Read:** a probe of the version and the mark count.
- **B1.** **Do:** open John 3 and tap verse 16, then verse 17. **Expect:** both selected; the bar reads "John 3:16–17". **Read:** the selection state and the bar's rendered text.
- **B2.** **Do:** tap the rose dot. **Expect:** both verses highlighted rose on the phone; two rows in `bible_marks` within a minute; the selection cleared. **Read:** the local rows, and the owner runs one select the agent pastes.
- **B3.** **Do:** tap verse 16, then Save. **Expect:** verse 16 has a color and `saved_at`; verse 17 a color only. **Read:** the rows.
- **B4.** **Do:** open "Highlights and saved verses" from the Bible home. **Expect:** Saved shows "John 3:16" with its text; Highlights shows both verses under Rose. **Read:** the rendered lists.
- **B5.** **Do:** in Saved, Remove John 3:16. **Expect:** `saved_at` cleared; the row stays for its color. **Read:** the rows.
- **B6.** **Do:** on the verse of the day, tap the heart. **Expect:** its verses saved. **Read:** the rows.
- **B7.** **Do:** select John 3:16 again and tap Share. **Expect:** the share menu with the picture. **Read:** a screenshot.
- **B8.** **Do:** nothing (the agent removes the test marks through the app's own functions). **Expect:** no marks left. **Read:** the count.

Not verified on this phone: a second phone's view within a minute (the suite covers it).

## AGENTS.md updates

- `docs/rules/data-and-sync.md`: a "Bible Mark Rules" paragraph (per verse, the phone first, the queue key, the refresh, no text).
- `docs/rules/database.md`: `bible_marks` and its policy.
- `docs/rules/screens.md`, 12: select then act, the bar, the sheet's actions, the row and `BibleMarks`.
- `docs/rules/ui-and-design.md`: the four mark colors.
- `docs/rules/backend.md`: the export's schema version 10 and `bibleMarks`.
- `docs/architecture-tree.md`: the new files. The history goes to `docs/build-log.md`.
