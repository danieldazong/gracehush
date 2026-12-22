# 43b · The Bible in GraceHush's own hands: four translations (release 1.6, before prompt 51)

Read AGENTS.md first and follow it strictly.

On 2026-12-21 the lead engineer decided how GraceHush holds Scripture: "We only need public domain translations (like BSB, KJV, WEB, and ASV), we don't actually need to rely on a third-party API at all." This step builds exactly that. Today every verse the app shows is read at run time from the Free Use Bible API (bible.helloao.org), in the Berean Standard Bible only, by `_shared/bible/helloao.ts`. After this step:
- the four public-domain translations live in GraceHush's own private storage, one file per book, built once on this machine from the service's public files through the app's own parser;
- nothing reads the service at run time;
- a person chooses a translation in the Bible tab, the BSB by default. Their chapters and their readings aloud are in it, and so are the passages and verses in what the server makes for them from then on (a reflection, its affirmations, Scholar's cards).

This prompt is numbered 43b because it rebuilds what prompts 20 and 43 read from the service. It is implemented before prompt 51, which builds on it, as do 53 and 58.

## The facts

The licences were verified live on 2026-12-21 and are recorded in `docs/rules/standing-instructions.md` ("The Bible's translations"):
- the BSB is public domain since April 30, 2023;
- the World English Bible and the American Standard Version of 1901 are public domain everywhere;
- the King James Version is public domain everywhere except the United Kingdom, where the Crown's letters patent give Cambridge, Oxford and Collins the exclusive right to print it;
- the Bible in Basic English is public domain in the United States alone, so it is not shipped.

The review of the same day downloaded the service's four complete files (`BSB`, `eng_kjv`, `ENGWEBP`, `eng_asv`). It ran every chapter through the repo's own parsers, the sweeps and the fifteen plans. All four have the 66 books with the chapter counts of `books.ts` (1,189 chapters), and every chapter parses.

| | BSB | KJV | WEB | ASV |
| --- | --- | --- | --- | --- |
| Verses with text | 31,086 | 31,102 | 31,098 | 31,086 |
| Longest verse (characters) | 400 | 528 | 491 | 526 |
| God's name | "the LORD" | "the LORD" ("Jehovah" 3 times) | "the LORD" | "Jehovah" (6,885 times) |
| A psalm's title | inside verse 1 | a heading | a heading | a heading |
| Marks to handle | 62 glued words (Decision 5) | "¶ " opens 2,970 verses (Decision 5) | none | an unclosed "[Selah" in 74 verses; John 7:53–8:11 in brackets |
| Whole text as built | 6.0 MB | 5.9 MB | 5.9 MB | 5.9 MB |

The verses each translation has:
- **KJV:** every BSB verse, plus the 16 the BSB keeps in footnotes. These are Matthew 17:21, 18:11 and 23:14; Mark 7:16, 9:44, 9:46, 11:26 and 15:28; Luke 17:36 and 23:17; John 5:4; Acts 8:37, 15:34, 24:7 and 28:29; and Romans 16:24.
- **ASV:** exactly the BSB's verses. It numbers the 16 but leaves them empty.
- **WEB:** 12 of the 16; it lacks Luke 17:36 and Acts 8:37, 15:34 and 24:7. It prints Romans 16:25–27 as Romans 14:24–26.

So Romans 16:25–27, in the WEB, are the only BSB verses another translation lacks.

A book's file is 2.4 KB to 369 KB (the Psalms), median about 45 KB, and parses in under 2 ms. A whole translation is about 6 MB (1.4 MB compressed); it takes 34 ms to parse and about 10 MB of memory.

## Status

Reviewed on 2026-12-21; the review's findings are written into this text. It waits on:
- the owner's yes to the migration (step 2) and to the upload ("What you do yourself");
- the lead's answer on the KJV in the United Kingdom (Decision 9), before the switch goes on in production;
- the readers' look and listening check (step 6), before the switch goes on in production;
- the owner's approval of the copy (step 7) and of the legal pages' words (step 8).

## What is there today

| What | Where |
| --- | --- |
| The only code that talks to the Bible service. It reads a chapter in the simplified format and parses it into verses (`parseChapter`, for passages) or blocks (`parseChapterBlocks`, for the reader). `tidyVerse` repairs whitespace. It keeps 64 chapters per instance, retries once, and checks `TRANSLATION_ID = "BSB"` on every answer. | `supabase/functions/_shared/bible/helloao.ts` (`fetchChapter`, `fetchChapterBlocks`, `parseAudioLinks`) |
| A passage's exact text, or why it cannot be had: `verified`; `invalid` with a note for the model that names the Berean Standard Bible; `unavailable` when the service could not be read | `_shared/bible/hydrate.ts` (`hydrateScripture`, `MAX_PASSAGE_CHARS` 1,200) |
| Who reads passages: the reflection's passage and its retry, the affirmations' verses, Scholar's cards (typed and live) and the typed-verse guard | `process-entry/scripture.ts`, `confirm-scripture`, `process-entry/verses.ts` (also used by `add-affirmation`), `_shared/scholar/passages.ts` (`PassageCard`, `endsSentence`, `findTypedVerse`) |
| The affirmation verse's rules, tuned on the BSB's text: one verse, at most 140 characters, a whole sentence, speaks of God (`speaksOfGod` reads the BSB's capitalised pronouns), gives no order | `process-entry/verses.ts`, `AFFIRMATION_VERSE_MAX_CHARS` in `process-entry/constants.ts` |
| Heavy moments' passages: the pastor read the list in the BSB | `_shared/scholar/heavyChat.ts`, `process-entry/heavy.ts` (`isDeniedPassage`), `HEAVY_FALLBACK_PASSAGE` (Isaiah 41:10) |
| Who reads chapters: the Bible tab's chapter (and a reflection's reference with its verses marked) and the readings read aloud. The aloud path also has the narrators' MP3s, copied from the service's links while `BIBLE_AUDIO_RECORDED` is on (off in production). | `read-bible/handler.ts`, `read-bible-audio/handler.ts` (`partKey`, `partPath`, `BIBLE_AUDIO_RECORDED`, `BIBLE_AUDIO_NARRATOR`) |
| The whole-Bible sweeps: every chapter of `complete.simple.json` through the real parsers, counts only | `_shared/bible/sweep_check.ts`, `audio_sweep_check.ts` |
| The model's instructions name the Berean Standard Bible as the Bible to choose from. The model names only where a passage is, and the devotional and the closing prayer never quote or point to it. | `process-entry/prompt.ts`, `schema.ts`, `add-affirmation/prompt.ts`, `_shared/scholar/prompt.ts` |
| The profile, read once per request: the plan, the time zone and the plan's expiry | `readProfile` in `process-entry/lifecycle.ts` (a file ten functions bundle) |
| What is stored. A reflection keeps `scripture_reference`, `scripture_text` and `scripture_verified`. An affirmation keeps `verse_reference` and `verse_text`, with a check of 1 to 200 characters. A Scholar message keeps its cards as passage blocks in `scholar_messages.content`. | prompt 17's schema, step 37's migration, step 38's tables |
| The profile settings the app may write (insert and update grants): the reminder times, `timezone`, `affirmations_enabled`, `ambient_sound`, `ambient_volume`. A setting changed offline waits in the queue and goes with `settingColumns`. | `supabase/migrations/20261022120100_gracehush_v1_schema.sql` (the grants), `src/data/profileRemote.ts`, `src/data/mappers.ts` (`toUserProfile`), `src/types/index.ts` (`UserProfile`, `ProfilePatch`), `src/data/journalRepository.ts` (`getProfile`, `updateProfile`) |
| The columns the app selects | `src/data/columns.ts` |
| The phone's chapters: `bible_chapters (book_id, chapter, blocks_json, read_at)`, the 300 read last (`BIBLE_CHAPTERS_KEPT`), schema version 9 | `src/db/schema.ts`, `src/db/bibleChapters.ts`, `src/data/bibleRepository.ts` (`readChapter`, `readReference`), `src/store/bibleStore.ts` (the last chapter) |
| The readings' part files on the phone, `{planId}-{day}-{position}-{part}.wav`, and the player's map of answers | `src/utils/readingAudio.ts` (`partFileName`), `src/services/readingPlayer.ts` (`Voice` is google or recorded) |
| Every place the app names the BSB | `src/constants/copy.ts` (step 7 lists them), `src/utils/wordCardLayout.ts` (the foot and the file name), `src/utils/scholarRows.ts`, `src/components/ScriptureCard.tsx`, `src/screens/bible/BibleReader.tsx`, `src/screens/reading/ReadingDayScreen.tsx`, `src/api/journalApi.ts` (`isScripture` accepts only "BSB"; the voice check accepts google or recorded), `src/data/mappers.ts` (an entry's and a Scholar card's translation set to "BSB") |
| The development check that compares a reflection's text with the service | `src/components/dev/processEntryCheck.ts` |
| A private bucket's files, read once per instance and checked by their shape | `read-plan`, `_shared/plans/load.ts`, the `reading-plans` bucket |
| The privacy policy's lines on the Bible service, and the terms' lines on Scripture | `docs/privacy-policy.md` (lines 41, 43, 45, 53 and the Services row at 102), `docs/terms-of-use.md` (lines 19, 37 and 84) |
| The export at schema version 7 | `export-data/archive.ts` |

## Goal

Every word of Scripture GraceHush shows or speaks comes from the four translations it keeps itself. Nothing is read from an outside service at run time. A person picks a translation in the Bible tab, and their chapters and readings aloud are in it. What the server makes for them from then on shows its passages and verses in it, while what was made before keeps the words it was made with.

## Decisions

1. **The four translations**, with their codes, names and short lines:
   - `BSB`: Berean Standard Bible, "Clear and modern" (the default);
   - `KJV`: King James Version, "The classic of 1611";
   - `WEB`: World English Bible, "Modern and plain";
   - `ASV`: American Standard Version, "The classic of 1901".

   The Bible in Basic English is not shipped. Two things for the readers to hear (step 6): the ASV says "Jehovah" where the others say "the LORD", and the KJV and the ASV say "thee", "thou" and "-eth". Chirp 3 HD reads them as words.
2. **One file per book per translation, in a private bucket.** `bible-text` holds 264 files named `{code}-{book}.json` (`KJV-JHN.json`). Each holds `{ "translation": "KJV", "book": "JHN", "chapters": [{ "chapter": 1, "blocks": [...] }, ...] }`, with the blocks exactly as `read-bible` answers them (`BibleBlock`). Files are per book because a cold function instance then downloads only the book it needs (2 KB to 369 KB), not a whole translation (about 6 MB). That means less memory, less time and less Storage traffic, and the owner still uploads them in one selection. There is no table of verses: the text is public and never changes. Prompt 53 adds whole-translation files for the phone, made by this step's build script.
3. **The one reader: `_shared/bible/store.ts`.** It offers two reads:
   - `readBlocks(translation, bookId, chapter)`;
   - `readVerses(translation, bookId, chapter)`, which takes the verses from the chapter's verse blocks. The build proves on all 4,756 chapters that these equal what `parseChapter` gives (both read each verse's one string through `tidyVerse`), so a passage reads exactly as today.

   How it reads and checks a book:
   - A book's file is downloaded once per instance, with `createAdmin().storage.from("bible-text").download(...)` on `_shared/plans/load.ts`'s pattern.
   - The file is checked strictly: its `translation` and `book` match its name; its chapters run 1 to N, with N from `books.ts`; every block is a `BibleBlock`; every chapter has a verse.
   - Up to 16 parsed books are kept per instance; the one used longest ago goes first.

   When a read fails:
   - A missing file, a failed download or a broken file is `UNAVAILABLE`. A passage becomes `unavailable` and `confirm-scripture` tries again later, as today; `read-bible` answers `BIBLE_UNAVAILABLE`.
   - A chapter the book does not have is `NOT_FOUND`.

   For this machine only, `setBibleSource(folder)` points the store at a local folder of the built files. `process-entry/live_check.ts` and the two evaluations (`process-entry/eval/run_tone_eval.ts`, `_shared/scholar/eval/run_scholar_eval.ts`) call it. Nothing deployed does, and no setting switches it.
4. **Nothing reads the Bible service at run time.**
   - `helloao.ts` keeps only the parsers and `tidyVerse`, for the build script and the sweeps. `parseChapter` and `parseChapterBlocks` take the service's translation id to check. `fetchChapter`, `fetchChapterBlocks`, `parseAudioLinks`, `bibleTiming`, the caches and the network code go.
   - A test fails the suite if the service's host is named by any file under `supabase/functions/` other than `_shared/bible/build_text.ts`, or by any file under `src/`. That includes the comments in `src/data/mock/scripture.ts`, which lose their links but keep their text.
   - The fake world refuses every host it does not serve, and the service is no longer one of them.
   - **The narrators' recordings go too.** They were copied from the service's links, their licence was never confirmed, and they were off in production. Removed:
     - `BIBLE_AUDIO_RECORDED` and `BIBLE_AUDIO_NARRATOR` are retired;
     - the `recorded` voice leaves `read-bible-audio` (whose answer's `voice` is always `"google"`), the app's voice check and `readingPlayer`;
     - `reading_listen_started`'s `voice` keeps only `"google"`.

     The `bible-audio` bucket keeps its settings, and any `recorded/` files already in it stay unused.
5. **The build repairs two things, and only these.**
   - **The BSB's glued words.** 62 places in 62 BSB verses run a word into the next with no space, always a lowercase letter right before a capital. Examples: "gaveHis" (John 3:16), "theOne" (17 times), "amHe" (9 times), "EgyptHis" (Psalm 136), "ThenAbraham" (Luke 16:31) and "LivingOne" (Revelation 1:18). The app shows them today.
     - The fix: `tidyVerse` gains one rule, that a lowercase letter right before a capital gets a space. It still changes only whitespace. The other three translations have no such place.
     - The cost: a reading part that holds one of these verses gets a new key and is made again on its first request. Stored reflections keep their words.
   - **The KJV's paragraph sign.** 2,970 KJV verses open with "¶ " (John 3:16 among them), and the sign never comes mid-verse. The build drops it and starts a new paragraph before the verse: a `paragraph` block, unless one is already there or it is the chapter's first verse. Left in, the voice would meet the sign, because `cleanForSpeech` keeps it.
   - **Everything else is shown as the edition prints it.** That includes the ASV's "[Selah" and its bracketed John 7:53–8:11; the readers' look (step 6) decides whether the unclosed bracket stays.
6. **Chosen in the BSB, shown in theirs.**
   - **Every choice and every rule runs exactly as today, on the BSB's text:**
     - the model's instructions, unchanged: no new instruction version, so no model evaluation;
     - the reflection's passage and its retry (`resolveScripture`);
     - the affirmation verses' five rules (`verses.ts`);
     - Scholar's cards (`endsSentence` and a card's growth to its sentence's end);
     - the heavy lists.
   - **Then the same verses are read in the person's translation.** That text is what is stored, shown and read aloud. It must also pass the rules about showing:
     - it exists in that translation;
     - a passage is at most 1,200 characters;
     - an affirmation's verse is at most 140 characters and a whole sentence.
   - **A verse that fails one of these counts as a verse that broke a rule today.** The reflection's passage is asked for again, an affirmation's verse is asked for again in the one follow-up, and a Scholar card is left out. The note to the model names no translation ("Romans 16:25 cannot be shown; choose another passage"). A shown text that cannot be read right now is `unavailable`, exactly as a BSB text is today.
   - **Measured on 2026-12-21.** Of the 16,427 BSB verses that pass the affirmation rules:
     - in the KJV, 2,047 are longer than 140 characters (12.5%) and 1,446 are not a whole sentence;
     - in the WEB, 1,356 are longer (8.3%) and 1,606 are not whole;
     - in the ASV, 2,017 are longer (12.3%) and 2,605 are not whole.

     Of 117,122 BSB passages of one to four verses, only 3, 1 and 2 pass 1,200 characters.
   - **The typed-verse guard.** `findTypedVerse` compares the reply with each passage in both the BSB and the shown translation, because the model knows the KJV's wording best.
   - Nothing a reflection's rules check reads the passage's words (the devotional and the prayer never quote it, `tone.ts`), so they are unaffected.
7. **Heavy moments stay in the BSB.** The following are read in the BSB whatever the setting:
   - a heavy reflection's passage and its affirmations' verses, and the Isaiah 41:10 fallback;
   - Scholar's cards in a heavy answer;
   - a reading in a heavy live talk.

   Their passages come from the lists the pastor read in the BSB (`heavyChat.ts`, `isDeniedPassage`), and nothing in a heavy moment changes in this step. "Uncertain" counts as heavy, as always. Their footers say BSB. For the owner and the lead: showing them in the chosen translation would first need the pastor to read the lists in each.
8. **The person's translation is a profile setting.**
   - **The column:** `users_profile.bible_translation` (text, not null, default `'BSB'`, checked to be one of the four), granted to the app for insert and update like `ambient_sound`.
   - **On the phone,** it is carried the same way as `ambient_sound`: `UserProfile.bibleTranslation`, `ProfilePatch`, `settingColumns`, `toUserProfile`, the mock path in `journalRepository`, `UserProfileInsert` and the generated types. A choice made offline is kept and goes later.
   - **On the server,** the row is the truth for what the server makes. `readProfile` gains the column, which is still one read, so `process-entry`, `scholar-turn` and `scholar-voice-llm` have it with no extra query. `add-affirmation` and `confirm-scripture` use the entry's stored translation (Decision 10).
   - **`read-bible` and `read-bible-audio` take `translation` in the request,** because they serve what the screen shows now. An absent translation means the BSB (the builds before 1.6); an unknown code is `INVALID_REQUEST`. Each answer says which translation it served (`translation`). `read-bible`'s answer also lists the translations the server offers (`translations`): the four, or `["BSB"]` while the switch is off.
9. **Behind a switch until the readers' yes and the lead's answer.** The switch is `BIBLE_TRANSLATIONS_ENABLED`, read wherever the translation is decided.
   - **While it is off,** everything is read in the BSB whatever the setting says, and the app shows no picker.
   - **The store itself replaces the service from the first deploy,** with the switch on or off and with no visible change.
   - **Development turns the switch on at the deploy.** Production turns it on after two things:
     - the readers' look and listening check (step 6);
     - the lead's answer on the KJV in the United Kingdom, where the Crown's letters patent require Cambridge University Press's permission. The lead either gets that permission, with the acknowledgement line Cambridge gives (never one invented here), or decides the KJV is not offered there. A follow-up builds what the answer needs.
10. **Made once, kept as made.**
    - **The stored translation.** `journal_entries.scripture_translation` and `daily_affirmations.verse_translation` (text, not null, default `'BSB'`, one of the four) say which translation a passage and a verse are in. The server alone writes them (no grant). A Scholar passage block in `scholar_messages.content` carries `translation`; a block without one reads as BSB, as every card before this step does.
    - **`confirm-scripture`** re-reads a passage in the entry's translation, never the profile's. A setting changed later changes nothing already made.
    - **The types widen.** `Scripture.translation` widens from `"BSB"` to `BibleTranslation` in:
      - `contracts.ts` and `src/types/index.ts` (kept equal by `contractParity`);
      - `journalApi.ts`'s `isScripture`;
      - `mappers.ts` (the entry, from `scripture_translation`, and Scholar's card);
      - `process-entry/response.ts` and `scholar-turn/response.ts`.

      `AffirmationVerse` gains `translation`. `src/data/columns.ts` adds the two columns to its select lists.
    - **An older build.** A build before 1.6 accepts only "BSB" in an answer's scripture. Take a person who chose another translation on a 1.6 phone and also uses an older build on another device. That build treats the answer as unreadable, though it still shows the entry from the database. Accepted: it is rare, and an update fixes it.
11. **The picker, in the Bible tab only** (the owner's rule: everything new lives in the Bible tab).
    - **The chip.** A translation chip sits at the right end of the chapter screen's header (`BibleChapterScreen`, after the place button): the code with a down chevron, at least 44 by 44.
    - **The sheet.** The chip opens `components/bible/TranslationSheet.tsx`, a `BottomSheet` titled "Bible translation". It lists the four as rows: the name, the short line, and a check on the chosen one. Under them is one line, "New reflections, verses and Scholar's cards use it too."
    - **Choosing one** writes the setting through `updateProfile`, reads the open chapter again in it, and sends the event.
    - **When the chip shows.** Only when the server offers more than one translation. `bibleStore` keeps `offered` from the last `read-bible` answer (persisted, `["BSB"]` until an answer says more).
    - No row on Profile.
    - **The eyebrows.** The reader's eyebrow (`BibleReader`) and the reading day's (`ReadingDayScreen`) show the served translation's name.
    - **"Read the whole chapter"** under a reflection opens the chapter in the person's current translation, with the passage's verses marked (a verse number is the same place in all four).
12. **The phone keeps chapters per translation.**
    - **The schema.** Version 10 recreates `bible_chapters` empty, with the primary key (translation, book_id, chapter). The BSB chapters it kept are read again once, which also brings the repaired words. `BIBLE_CHAPTERS_KEPT` stays 300 across translations.
    - **The readings' parts.** The part files gain the translation (`{translation}-{planId}-{day}-{position}-{part}.wav` in `partFileName`), and so does the player's map of answers. Both are keyed by the translation the server served.
    - **The server's part path stays** `google/{book}/{chapter}/{range}/{part}-{key}.wav`. The key, a hash of the voice, the rate and the text, already differs per translation, and a new path segment would orphan every BSB part already made.
13. **One event:** `bible_translation_changed { translation }` (one of the four codes), sent when the setting changes. Nothing about what is read, as before.
14. **The export** (schema version 8): `scriptureTranslation` on every entry and `verseTranslation` on every affirmation. The three "(BSB)" places in `archive.ts` use the stored code. Deletion changes nothing: the columns go with their rows.
15. **Free on every plan, and no limit.** A chapter read counts against nothing, as today.

    The cost: a reading part is made once per translation, on its first request. If every part of every translation were asked for, the speech would cost about four times what the BSB's whole set was estimated at in prompt 46.

## Out of scope

- The Bible in Basic English, any licensed translation (NIV, ESV, NLT), other languages, a translation chosen per entry, and two translations side by side.
- The whole translation on the phone, and search: prompt 53, which adds whole-translation files made by this step's build script.
- The chapter narrations (removed, Decision 4).
- Heavy moments in another translation (Decision 7).
- Any change to the model's instructions. Reported, not changed here: three instructions say the model should write God's pronouns in lowercase "as the Berean Standard Bible does" (`process-entry/prompt.ts`, `_shared/scholar/prompt.ts`, `add-affirmation/prompt.ts`), but the BSB capitalises them ("He gave His"). It is left for a prompt that re-evaluates the instructions.

## What you do yourself (step by step)

**Before the implementation: nothing.** `.env.local` already has every key this step needs (checked by name on 2026-12-21). The store is read with the functions' own service role, which Supabase gives every function. There is no new key, account or service.

**A. After the implementation, before the walk-through (about 20 minutes).** The agent tells you when, one step at a time.
1. **The migration on development.**
   1. Open the Supabase dashboard and choose the development project.
   2. Open **SQL Editor** and press **+** for a new tab.
   3. Paste the migration (the agent puts it on your clipboard) and press **Run**.

   Expect "Success. No rows returned". Reply "done".
2. **The self-test.** In a new tab of the same editor, paste `supabase/selftest.sql` (the agent puts it on your clipboard) and press **Run**. Expect every row's `passed` to be `true`. Reply "done".
3. **The 264 files.**
   1. In the dashboard, go to **Storage** and open the `bible-text` bucket (the migration made it).
   2. Press **Upload files**.
   3. In the window that opens, go to the repo's `bible-text` folder and press **Ctrl+A** to choose all 264 files, from `ASV-1CH.json` to `WEB-ZEP.json`.
   4. Press **Open**, and wait until every file shows as uploaded (about 24 MB, a minute or two).

   Reply "uploaded". The agent then reads chapter 1 of every book in every translation through the app (B0), which proves all 264 files are there and whole.
4. **The deploy.** In PowerShell, in the repo's folder, run `node $HOME/Downloads/GraceHush-tools/owner-deploy-43b.cjs`. The agent writes the tool during the implementation. It does five things:
   - deploys the functions on the list in step 3;
   - sets `BIBLE_TRANSLATIONS_ENABLED=true` on development;
   - removes `BIBLE_AUDIO_RECORDED` and `BIBLE_AUDIO_NARRATOR`;
   - sends the probes;
   - generates the types.

   Expect "ALL STEPS OK" at the end. Reply with a screenshot of it.
5. Keep GraceHush open on the iPhone, in front and connected to the dev server.

The files are uploaded before the deploy, so the functions never run without their Bible.

**B. The lead (before the switch goes on in production):** the KJV in the United Kingdom (Decision 9).

**C. The readers (before the switch goes on in production):** step 6.

**D. Production (on the owner's word),** in this order:
1. The migration and the self-test.
2. The 264 files into production's `bible-text` bucket.
3. The deploy, with the switch off. The store replaces the service at once, and nothing visible changes.
4. The switch on, after B and C.

The legal pages go up with the 1.6 release. The 1.6 build waits for the owner's own words.

## Steps

### 0. Baseline

Before changing anything, run Part A and write the counts down:
- lint and typecheck;
- the whole Deno suite, with lint and fmt at 120;
- the Node suites `journal-data`, `affirmations`, `notifications`, `scholar`, `offline`, `profile-sync`, `playback`, `reading-plans` (which holds the listening tests, `listen.cjs`), `bible-books`, `share-card`, `analytics`, `account`, `deletion` and `process-entry`;
- PGlite with its variants;
- the bundle export.

### 1. The build and the sweeps (the agent, on this machine)

- **Download** the four complete files into the scratchpad, never the repo. For each of `BSB`, `eng_kjv`, `ENGWEBP` and `eng_asv`, run `curl -o <id>.json https://bible.helloao.org/api/<id>/complete.simple.json`, with a generic User-Agent. They are about 8, 7, 7 and 7 MB. The 2026-12-21 review counted the facts above from these files, so a count that differs means the service changed its file: stop and report.
- **The build script, `_shared/bible/build_text.ts`.** It is Deno, run on this machine and never deployed, and it is the only function file that may name the service's host (in its help line).
  - It reads one downloaded file.
  - It runs every chapter through `parseChapterBlocks`, with the service's id to check against, and applies Decision 5.
  - It checks the 66 books and their chapter counts against `books.ts`.
  - It proves, for every chapter, that the verses taken from its blocks equal `parseChapter`'s.
  - It writes the 66 book files of Decision 2, compact, into the repo's `bible-text/` folder.
  - It prints counts only.

  `.gitignore` gains `/bible-text/` beside `/reading-plans/`: the text is public, but the repository does not need 24 MB of it.
- **The test fixtures.** The build also writes, from the same downloads and in the service's own format, the chapters the tests need in the three new translations: John 3 and Psalm 23 in each, Romans 16 in the WEB, and Psalm 3 in the ASV. They go in `_shared/bible/fixtures/{code}/` as public-domain text, like the BSB fixtures already there.
- **The sweeps, per translation.** `sweep_check.ts` and `audio_sweep_check.ts` take the translation. The sweep gains:
  - no "¶" left;
  - no lowercase letter right before a capital;
  - the verses-from-blocks equality;
  - a count of every character outside letters, digits, spaces and the marks the BSB uses, by character.
- **What to expect.**
  - Every chapter parses in all four.
  - The fifteen plans tile every chapter in all four (21,830 readings).
  - The audio sweep says ALL GOOD for each. Its part counts, for the build log, are 74,498 (BSB), 77,927 (KJV), 76,163 (WEB) and 77,748 (ASV).
  - The repairs are 62 in the BSB, 2,970 paragraph signs in the KJV, and 0 elsewhere.

### 2. The migration (after the owner's yes)

- **The bucket.** `bible-text`: private, `application/json` only, 1 MiB a file (the largest book is 369 KB; prompt 53 raises the limit for its whole files), on the model of `bible-audio`. No storage policy, so only the service role reads it.
- **`users_profile.bible_translation`** with its check. The app's insert and update grants are written out again with the new column added, as in `20261022120100_gracehush_v1_schema.sql`.
- **`journal_entries.scripture_translation` and `daily_affirmations.verse_translation`,** each with its check and with no grant.
- **The self-tests, `supabase/selftest.sql` and `supabase/tests/rls_selftest.sql`.** They check that:
  - the app writes its own translation and no other row's;
  - a code outside the four is refused on all three columns;
  - all three default to `'BSB'`;
  - the app cannot write the two server columns;
  - the bucket is unreachable to `anon` and `authenticated`.
- **PGlite.** Every migration runs twice. Broken variants are each caught: a check dropped from each column, the grant missing, the bucket public, a server column granted.

### 3. The server

- **`_shared/bible/translations.ts`** (new). It holds:
  - the four codes, `BibleTranslation` and `isBibleTranslation`;
  - the service's id for each, for the build;
  - `translationsOn()`, which reads the switch;
  - `servedTranslation(asked)`: what was asked when the switch is on, the BSB when it is off.

  The runtime values live here, so `contracts.ts` changes only types.
- **`store.ts`** (Decision 3) and **`helloao.ts`** (Decisions 4 and 5).
- **`hydrate.ts`.** It becomes `hydrateScripture(ref, translation)`, read from the store. With the BSB, its notes keep today's words, so the model's follow-ups do not change. The new `readShown(ref, translation)` gives the shown text, and its notes name no translation (Decision 6).
- **Each function:**
  - `process-entry`:
    - the translation is the BSB for a heavy entry, and otherwise `servedTranslation` of the profile's setting;
    - the passage and the affirmation verses follow Decision 6;
    - it writes `scripture_translation` and each `verse_translation`, and puts the translation in the answer.
  - `confirm-scripture` and `add-affirmation`: the entry's translation.
  - `scholar-turn` and `scholar-voice-llm`, through `turn.ts` and `passages.ts`:
    - the translation is the BSB for a heavy answer, and otherwise `servedTranslation` of the profile's;
    - each card carries `translation`;
    - `findTypedVerse` compares with both translations.
  - `read-bible`: `translation` in the request, and `translation` and `translations` in the answer (Decision 8). The log's reason stays `cached` or `fetched`, where `fetched` now means read from the bucket.
  - `read-bible-audio`:
    - `translation` in the request, with the text from the store in the served translation;
    - the narration path is removed;
    - the answer gains `translation`, and its `voice` is always `"google"`.
  - `export-data`: Decision 14.
  - `readProfile`: the column (Decision 8).
- **Logs.** A translation's code may be logged as a word, because it says nothing about a person. Never a book, a chapter or a verse, as today.
- **The deploy list.** Deploy every function whose bundle holds a changed file, worked out from the import graph. On 2026-12-21 that is 13:
  - `add-affirmation`, `confirm-scripture`, `delete-entry`, `export-data`, `process-entry`;
  - `read-bible`, `read-bible-audio`, `reading-group`;
  - `scholar-speak`, `scholar-turn`, `scholar-voice-end`, `scholar-voice-llm`, `scholar-voice-start`.

  `lifecycle.ts` is in ten of these, and `helloao.ts` in seven. `contracts.ts`, imported by eighteen, changes only types, so it adds no function to the list.

### 4. The app

- **The codes.** `BIBLE_TRANSLATIONS` goes in `src/constants/app.ts`, beside `BIBLE_CHAPTERS_KEPT`, and `BibleTranslation` in `src/types/index.ts`.
- **The setting** (Decision 8) and `bibleStore`'s `offered` (Decision 11).
- **The picker** (Decision 11).
- **The reads.** `readChapter` and `readReference` in `bibleRepository.ts` pass the current setting. `db/bibleChapters.ts` is keyed by translation, at schema version 10 (Decision 12).
- **The readings aloud.** `readingPlayer` sends the setting with every part request, and names its files and keys its answers by the translation served. Its `Voice` is `"google"` only, and the mp3 branch goes.
- **The places that name a translation** take the one the words are in (step 7):
  - `ScriptureCard`;
  - `AffirmationVerseBlock` and the affirmation notification's line;
  - the word picture (`WordPicture`, its foot and its file name in `wordCardLayout.ts`);
  - Scholar's card and its share (`scholarRows.ts`);
  - the reflection's share message;
  - the two eyebrows.
- **`journalApi.ts`.** `isScripture` takes the four codes; the voice check takes `"google"` only; `readBible` and `readBibleAudio` take `translation`.
- **The event,** in `analyticsPolicy.ts`.
- **The development check,** `components/dev/processEntryCheck.ts`, compares a reflection's text with `read-bible` in the entry's translation instead of the service.

### 5. Tests

- **Deno.**
  - The fake world (`process-entry/testing/fakes.ts`) serves the `bible-text` bucket. Each book is built by the build's own function from the fixtures: the fixture chapters as the service serves them, and the book's other chapters as a one-verse stand-in. The fake world refuses the service's host.
  - Every function's tests gain the translation cases:
    - the profile's translation, the entry's and the request's;
    - an unknown code;
    - the switch off;
    - a heavy moment in the BSB;
    - a verse missing in the WEB (Romans 16:25);
    - an affirmation verse too long in the KJV.
  - `store.ts`'s own tests: the strict shape check, the 16 books kept, and `UNAVAILABLE` on a missing or broken file.
  - The no-host test (Decision 4).
  - The build's tests on the fixtures: the paragraph sign, the glued word, and the verses-from-blocks equality.
- **Node.** Each suite gains its cases:
  - `journal-data`: the entry's translation, the footers, the setting in the queue;
  - `affirmations` and `notifications`: the verse's code;
  - `scholar`: a card's translation, and old cards as BSB;
  - `offline`: schema version 10 and the chapters kept per translation;
  - `profile-sync`: the setting;
  - `playback` and `reading-plans/listen.cjs`: the parts' names and the map of answers;
  - `share-card`: the foot and the file name;
  - `analytics`: the event, and `voice` with `"google"` only;
  - `account` and `deletion`: the export's fields.
- **Breakages, each caught by a named check:**
  - a function reads the Bible service;
  - a chapter is answered in a translation other than the one asked (switch on);
  - a heavy reflection's passage is shown in the KJV;
  - an affirmation verse is kept although its KJV text is 141 characters;
  - `confirm-scripture` re-reads in the profile's translation;
  - the typed-verse guard compares with the BSB only;
  - an old card with no `translation` is shown as KJV;
  - the switch is off but the KJV is still read;
  - a part file on the phone is named without its translation;
  - the word picture's foot says BSB for a KJV verse;
  - a "¶" is left in a KJV verse;
  - a glued word is left in the BSB;
  - the check is dropped from `bible_translation`;
  - the app is granted `scripture_translation`.

### 6. The readers' look and listening check (before production's switch)

There is no model evaluation: the model's instructions and every rule run on the BSB as today (Decision 6). On development, with the switch on, the agent makes a short pack in each of the KJV, the WEB and the ASV:
- two devotionals;
- one day's readings, read aloud;
- one affirmation notification;
- one Scholar card;
- Psalm 3 in the ASV, with its "[Selah".

The readers listen for the KJV's and the ASV's "thee" and "thou", the ASV's "Jehovah", and anything the voice reads wrong. They answer yes, or what to change. The pass goes to the build log.

### 7. Copy (`src/constants/copy.ts`, for the owner's approval)

**`copy.bible.translations`:**
- `title`: "Bible translation"
- `names`: BSB "Berean Standard Bible", KJV "King James Version", WEB "World English Bible", ASV "American Standard Version"
- `lines`: BSB "Clear and modern", KJV "The classic of 1611", WEB "Modern and plain", ASV "The classic of 1901"
- `note`: "New reflections, verses and Scholar’s cards use it too."
- `chip`:
  - `a11y(name)`: "Bible translation, {name}"
  - `hint`: "Opens the list of translations"
- `row`:
  - `a11y(name, chosen)`: "{name}" or "{name}, chosen"

**The places that take the translation:**
- `notifications.affirmationVerse`: "— Psalm 46:1 KJV" (the verse's code);
- `affirmationVerse.reference`: "Psalm 46:1 · KJV";
- `affirmationVerse.spoken`: "…, King James Version.";
- the reflection's `scripture.translation`: the pill, with the entry's code;
- `scripture.a11y`: the entry's name;
- `share.message`: "(KJV)";
- `bible.translation` (the reader's eyebrow) and `day.translation` (the reading day's eyebrow): the served name;
- `wordCardLayout.ts`: the foot "Psalm 4:8 · KJV" and the file name "GraceHush-Psalm-4-8-KJV.jpg".

**Two lines that speak for every translation:**
- **Profile's `footer.line`.** With one translation offered it reads as today. With more it reads "Scripture quotes from public-domain Bibles: BSB, KJV, WEB and ASV.", with the version before it as today.
- **Scholar's hero `proof`:** "Every passage word for word from the Bible." It is true in every translation and in heavy moments, so it does not depend on the switch.

### 8. The legal pages

- **`docs/privacy-policy.md`:**
  - Line 41 (a reflection's passage, and each affirmation's verse) and line 43 (Scholar's passages): "from the public-domain Bible translation you choose (the Berean Standard Bible unless you choose another)".
  - Line 45: the readings aloud lose "or, when we turn it on, a narrator's recording from the Bible service".
  - Line 53: the analytics line loses the recorded narrator.
  - The Services table loses the Bible service's row (line 102).
  - The settings kept in your profile gain "the Bible translation you choose".
  - A short paragraph, "Where the Bible comes from": "GraceHush keeps public-domain Bible translations on its own servers, and nothing about you reaches any Bible service."
- **`docs/terms-of-use.md`:**
  - Line 19: "a Bible passage from the public-domain Bible translation you choose (the Berean Standard Bible unless you choose another)".
  - Line 37: "matches the text of the translation it is shown in".
  - Line 84: "Scripture comes from public-domain translations GraceHush keeps on its own servers: the Berean Standard Bible, and where the app offers a choice, the King James Version, the World English Bible and the American Standard Version."
  - Each is true with the switch on or off.

Rebuild the site with `node docs/site/build.cjs "<the date>"`. The owner uploads it with the 1.6 release.

## Verification

- **Part A in full:**
  - lint and typecheck with 0 warnings;
  - the whole Deno suite, lint and fmt (at 120);
  - the Node suites of step 5;
  - PGlite with its variants;
  - the four sweeps with 0 failures and their counts written down;
  - every breakage caught;
  - the bundle export.
- **End to end on development,** after "What you do yourself" A:
  - the 264 files read (B0);
  - a reflection in the KJV, with its stored translation and its verses;
  - a Scholar card in the KJV;
  - a reading part made from the KJV's text.

  The switch off is covered by the suite.

## Phone walk-through

Before B0:
- Run `npx expo start -c --dev-client` on a port other than 8081, then force-quit and reopen GraceHush: the step changes the phone's schema.
- Use the owner's development account, on the BSB.
- It costs one reflection (Gemini and Text-to-Speech), one Scholar message and one or two reading parts.
- GraceHush stays open and in front for the whole run.

The checks:
- **B0.** **Do (the agent):** nothing for the owner. **Expect:** signed in; schema version 10; `readBible` (through `journalApi`, never the phone's copy) answers chapter 1 of every book in every translation (264 answers), each in the translation asked, with `translations` listing the four. **Read:** counts only.
- **B1.** **Do:** open John 3 in the Bible tab. **Expect:** the eyebrow "Berean Standard Bible" and the chip "BSB"; verse 16 holds "gave His" (the repaired space). **Read:** the rendered eyebrow, and the verse's text checked for "gave His" (a boolean).
- **B2.** **Do:** tap the chip and choose "King James Version". **Expect:**
  - the sheet shows the four rows, with the check on the BSB first;
  - John 3 comes back in the KJV, with no "¶" in it, and the eyebrow reads "King James Version";
  - the profile's `bible_translation` is `KJV` within a minute.

  **Read:** the rendered verse against the kept `(KJV, JHN, 3)` chapter (a boolean), and the profile through the app's client.
- **B3.** **Do:** write a short reflection (one sentence of thanks) and wait for it. **Expect:**
  - the Scripture card's pill says "KJV", and its text equals the store's KJV verses;
  - `scripture_translation` is `KJV`;
  - each affirmation verse has `verse_translation` `KJV` and is at most 140 characters.

  **Read:** the entry and its affirmations through the repository.
- **B4.** **Do:** ask Scholar one typed question that names a verse ("What does Psalm 23:1 mean?"). **Expect:** the card's text is the KJV's and its `translation` is `KJV`. **Read:** the stored message's card.
- **B5.** **Do:** on a plan's day, tap the play disc. **Expect:** the part is made (the log's outcome `made`) and its file on the phone is named with `KJV`; the owner hears the KJV's wording (one word: heard or not). **Read:** the log line, and the player's state.
- **B6.** **Do:** turn on Airplane mode, open John 3 again, then turn Airplane mode off. **Expect:** it opens from the phone's KJV copy. **Read:** where the chapter came from.
- **B7.** **Do:** choose "Berean Standard Bible" again. **Expect:** John 3 is in the BSB, and B3's reflection still says KJV. **Read:** the rendered eyebrow, and the entry's field.

Not verified on this phone:
- the switch off (the suite covers it);
- a heavy moment, which is never tried on the phone (the suite covers it staying in the BSB);
- the KJV in the United Kingdom (it waits for the lead).

## AGENTS.md updates

- **The core `AGENTS.md`:**
  - The Scripture non-negotiable becomes: "One of the four public-domain translations GraceHush keeps in its own storage (the BSB by default, and always in a heavy moment), always text the server read from that store; no outside Bible service at run time; the model names only where a passage is, chosen in the BSB, and never types a verse; no verse is ever hardcoded; an unverified passage shows its reference only."
  - "Project in brief" and "The stack in brief" lose the Bible service and name the `bible-text` bucket.
  - The translations' standing instruction says 43b is built.
  - Copy it to `prompts/AGENTS.md`, check that the two are identical, and keep the size under 40,000.
- **`docs/rules/backend.md`:**
  - the store;
  - `read-bible`'s and `read-bible-audio`'s requests and answers;
  - the switch;
  - the narration path removed (the `BIBLE_AUDIO_RECORDED` lines);
  - the stored translations;
  - the deploy list by the import graph.
- **`docs/rules/crisis-safety.md`:** heavy moments stay in the BSB (Decision 7).
- **`docs/rules/pastoral-tone.md`:** chosen in the BSB, shown in theirs, with the rules about showing (Decision 6).
- **`docs/rules/database.md`:** the migration, the bucket and the grants.
- **`docs/rules/data-and-sync.md`:** the setting's path, and the chapters kept per translation.
- **`docs/rules/screens.md`:** 12 (the chip and the sheet) and 5 (the footers).
- **`docs/rules/audio.md`:** parts per translation; no narrations (the narrator MP3 lines).
- **`docs/rules/privacy-and-analytics.md`:** `bible_translation_changed`, and `voice` with `"google"` only.
- **`docs/rules/standing-instructions.md`:** the decision, as built.
- **`docs/architecture-tree.md`:** the new and removed files.

The history goes to `docs/build-log.md`.
