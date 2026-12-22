# 51 · The verse of the day (release 1.6)

Read AGENTS.md first and follow it strictly.

This is the first of nine prompts, 51 to 59, that bring what people love in the Bible.com app (YouVersion) to GraceHush. The owner sent 24 screenshots of it on 2026-12-20 and asked for GraceHush to do better, not less. On 2026-12-21 the owner approved the roadmap with one change: **everything these prompts add lives in the Bible tab**. Nothing goes on Today. The owner's order is 51, 54, 52, 53 (release 1.6), then 55, 56, 57 (1.7), then 58, 59 (1.8). The agent's memory holds the comparison.

Status: draft, written 2026-12-21 on the owner's instruction "write the prompt 51, 54, 52, 53, then 55, 56, 57, then 58, 59. NOTE: all what we building its in the Bible Tab". It has not been reviewed. As for 45 to 50, the owner asks for the review pass before "Implement it". After that it waits on:
- the lead's yes to the calendar (step 1). The code does not wait for it; the 1.6 build does;
- the owner's yes to the copy (step 5) and to the privacy policy's new words (step 6), then the site's upload;
- the owner's deploy of `read-bible-audio` on development, and the walk-through.

## Changed by the lead's decision of 2026-12-21 (applied in the review pass)

Prompt 43b, implemented before this one, holds four public-domain translations in GraceHush's own storage and reads no outside Bible service at run time; a person chooses a translation (the BSB by default). In this prompt: the verse of the day shows in the person's translation (`readChapter` takes it); the calendar's rules (Decision 2) are measured in every translation, not the BSB alone, with the 320 characters checked in all four, the 16 footnote verses of the BSB avoided and Romans 16:25–27 too (the WEB lacks them); the audio request (`verseOfDay`) carries the translation, so at most 370 files per translation; the picture's foot and the sheet's reference name the translation; the sweep reads 43b's 264 book files in the git-ignored `bible-text/` folder, not the service's.

## The Bible tab through 1.8 (the frame prompts 51 to 59 follow)

This frame lets nine prompts add to one tab without it turning into a second app. Each prompt builds only its own part. The frame is written here and nowhere else; a later prompt that changes it says so and updates this section.

**The Bible home ("For you"), from the top:**
1. The header "Bible" with the avatar, as today. Since prompt 55, while friends are on, two chips sit under it: "For you" and "Friends" (`SegmentedControl`).
2. "Search the Bible", a search pill (53): verses by their words or a reference, and the books; since 54, the plans too.
3. The plan hero (45 to 49), as today: the one painted hero of the screen.
4. The verse of the day (51), with the guided prayer of the day under it (58).
5. "Your reading plans" and "Join a group" (45, 47), as today.
6. "Find a plan" (54): the shelves This season, Short plans, Topics, By book and Whole-Bible journeys, then Saved for later and Finished.
7. "Highlights and saved verses" (52): one row.
8. "Browse the Bible" (43), as today.
9. A gentle count of the year (59).

**"Friends" (55 to 57):** what friends share (57), their prayer requests (56), the friends themselves and People you may know (55), and the bell for the inbox in its header (57).

**Rules every one of these prompts keeps:**
- **One app.** Use the components and tokens already built: `ReadingHeroFrame`, `HeroPill`, the white `card`, `SettingsGroup`, `BottomSheet`, `SegmentedControl` and the play disc. One painted hero per screen, and no new tab.
- **Scripture.** It is always the BSB text the server read. Only references may live in code.
- **Hearable.** Scripture can be heard in the devotional's voice. The audio is made once on the server and shared by everyone, and is only ever for passages the server knows, never a free range (prompt 46's cost rule).
- **Private until shared.** Every word a person writes for others is screened before anyone sees it, by the group machinery of prompts 47 and 50b.
- **Free and gentle.** Free on every plan. No count of what anyone reads, no guilt, and no fake social proof (no like counts, ratings or "1.2M people").
- **Tied to the journal.** "Write about this" opens New Entry, and "Ask Scholar about this" opens Scholar.

## What is there today

| What | Where |
| --- | --- |
| The Bible home: the header, the plan hero (or the invitation, or the finish), a notice, "Your reading plans", "Join a group", "Browse the Bible" | `screens/bible/BibleScreen.tsx` |
| A chapter by book and number. The kept copy comes at once; otherwise the server's is fetched and kept (the 300 read last, offline afterwards). A reference ("Psalm 46:10") opens its chapter with the verses marked | `data/bibleRepository.ts` (`readChapter`, `readReference`), `db/bibleChapters.ts`, `read-bible` |
| The verse sheet: the verse's reference and one action, "Ask Scholar about this" (`prefill`, the Pro chip rule) | `components/bible/VerseSheet.tsx` (`VerseSheetContent = { reference, showPro }`), `hooks/useVerseSheet.ts` |
| A plan reading read aloud. The script is the name, a pause, then the verses, in parts. The devotional's Google voice makes each part once; it is kept in the private `bible-audio` bucket and reached by a signed link. A request names a plan reading, never a range. The switch is `BIBLE_AUDIO_ENABLED` (off answers `AUDIO_OFF`) | `read-bible-audio/handler.ts`, `_shared/bible/audioScript.ts` (`buildReadingScript`, `ReadingPlace`) |
| Short sounds that belong to a screen: they stop when the app leaves the front and have no lock screen | `services/samplePlayer.ts` (`playSample`, `stopSample`) |
| Two voices never speak at once | `readingPlayer.ts` (`quietOthers`), `quietBeforeTalk` |
| Today's word card shared as a picture: Skia on the iPhone, the text share elsewhere. The picture is the painted scene, the headline, the verse and the reference | `services/wordCardShare.ts` (`makeWordPicture`, `canShareWordPicture`), `services/wordCardImage.ts`, `utils/wordCardLayout.ts` (`WordPicture`), `hooks/useWordShare.ts`, `images.playerScenes` (20 scenes) |
| "Write about this reading": New Entry with the name filled in, back to the screen after Save | `ReadingDayScreen` (`navigate("NewEntry", { mode: "write", origin: "today", title, returnTo: "back" })`) |
| The 66 books, generated from the server's list and kept equal to it by a test | `constants/bibleBooks.ts`, `supabase/tests/bible-books/run.cjs` |
| Verse helpers | `utils/bible.ts` (`verseReference`: "Psalm 23:1" in the Psalms), `utils/format.ts` (`quoteVerse`, `flowVerse`) |
| Scripture styles | `global.css` (`text-scripture`, `text-scripture-ref`, `eyebrow`) |

## Goal

Every day the Bible tab offers one verse, the same for everyone on that date. It is read from the Berean Standard Bible, can be heard in the devotional's voice, can be shared as a painted picture, and is one tap from its chapter, from Scholar and from the journal.

## Decisions

1. **Where.** The verse of the day lives in the Bible tab only, as a card under the plan hero (the frame, item 4). The hero stays the one painted card. Today keeps its word card. No notification: the affirmations and the reading reminder are already the app's daily notifications.
2. **The calendar.** One verse for each of the 366 days of the year, February 29 included. Four movable days take the fixed day's place in their year: Palm Sunday, Good Friday, Easter Sunday and Pentecost. Their dates come from the date of Easter, Gregorian computus; for 2026 to 2040 Easter falls on 2026-04-05, 2027-03-28, 2028-04-16, 2029-04-01, 2030-04-21, 2031-04-13, 2032-03-28, 2033-04-17, 2034-04-09, 2035-03-25, 2036-04-13, 2037-04-05, 2038-04-25, 2039-04-10 and 2040-04-01. Christmas Day and New Year's Day are fixed days.
   - **What the list holds.** Each entry is a reference only: a book, a chapter and a first and last verse. No word of Scripture is in the code.
   - **The rules for each reference** (all tested):
     - one chapter, one to three verses;
     - at most 320 characters of BSB text, measured by a script over the Bible service's own file, never typed;
     - no verse the BSB keeps only in a footnote (the 16 of prompt 45), and not Romans 16:25–27, which the WEB lacks (prompt 43b);
     - no psalm verse 1 that carries the psalm's title (the translation keeps the title inside verse 1: prompt 43's vendor note);
     - no reference used twice among the 370.
   - **The mix.** Comfort, hope, trust, praise, wisdom and the Gospel. Both testaments. Seasons where the calendar has them: Advent in December, Easter's four days, the new year in January. Never a verse that reads as a threat or a curse out of its setting.
   - **Who writes it.** The implementing agent drafts the list by these rules and the lead approves it in a review pack (step 1), as the lead's plans set the reading.
3. **In the code, like the book list.** The calendar is public data: references, no Scripture. The server's copy is the source (`_shared/bible/verseOfDay.ts`). The app's copy (`constants/verseOfDay.ts`) is written from it by a script and kept equal to it by a test. So the card works offline from the first launch and needs no new call to learn the day's verse. If the owner wants the list out of the public repo like the plan files, it moves to the private `reading-plans` bucket and `read-plan` serves it; that costs a call before the card can show.
4. **The day.** The phone's own calendar date. Everyone sees the same verse on the same date wherever they are, and the card turns over at local midnight. It is read again when the screen gains focus and when GraceHush comes back to the front.
5. **The text.** Always the server's, through `readChapter` (kept on the phone, so offline afterwards). The card shows the verses of the reference from the chapter's blocks, flowed into one paragraph and quoted (`flowVerse`, `quoteVerse`). While online, the phone also reads tomorrow's chapter, so tomorrow's card opens offline. With nothing kept and no connection, the card shows the reference alone and "Connect to the internet to read today’s verse."; Scripture that was not read from the server is never shown.
6. **Listen.** The verse read aloud by the devotional's voice, made once on the server and shared:
   - `read-bible-audio` accepts a second request, `{ verseOfDay: { book, chapter, first, last } }`. It is answered only when that passage is one of the calendar's 370 (the server's copy); anything else is `NOT_FOUND`. So the cost has a ceiling: at most 370 files ever, each made once.
   - The script is a plan reading's (`buildReadingScript` with a `ReadingPlace` of that range): the name ("Psalm 46, verse 10."), a short pause, the verses. It is always one part: 320 characters fit under the first part's 400.
   - The file goes in the same bucket under the same path scheme. `BIBLE_AUDIO_ENABLED` covers it: while the switch is off the disc answers with a toast, "This verse can’t be read aloud right now.".
   - On the phone it plays like a sample: it belongs to the screen, stops when GraceHush leaves the front, and has no lock screen. It quiets the devotional, the readings, the ambient bed and Scholar's audio first, and they quiet it (`stopSample` is already in their lists).
   - The request carries the reference, not the date. An older app whose calendar differs still hears what its card shows, as long as the server knows the passage.
7. **Share as a picture.** The word card's picture, with "Verse of the day" as its headline, the verse, "Psalm 46:10 · BSB" and the scene of the date (the day of the year, modulo the 20 scenes). That is the iPhone path (Skia); elsewhere, the text share panel as for the word card. The picture is made on the phone; nothing is sent.
8. **More.** The verse sheet, with its reference ("Psalm 46:10"; "Philippians 4:6–7" for a range) and three actions:
   - "Read the whole chapter": `BibleChapter` with the reference, so the server marks the verses.
   - "Ask Scholar about this": as today, with its Pro chip rule.
   - "Write about this verse": New Entry, `{ mode: "write", origin: "today", title: <the reference>, returnTo: "back" }`, as "Write about this reading".

   "Write about this verse" also joins the chapter's own verse sheet, so every verse in the Bible tab can start an entry. The chapter's sheet has no "Read the whole chapter".
9. **Save comes with prompt 52.** Its saved verses add a heart to this card and "Save" to the sheet. This prompt ships no heart.
10. **Nothing counted.** No event, no count and no server record of who read or heard the verse. Analytics still sees the screen's name alone (`Bible`). Free on every plan.
11. **The look.** A white `card` under the hero, 24 padding, in this order:
    - "Verse of the day" (`eyebrow`, rosewood);
    - the verse (`text-scripture`, plum-deep);
    - the reference (`text-scripture-ref`, rosewood);
    - a row of three controls: the 44 plum play disc (Listen, Pause while it plays, a spinner while the file comes), then Share and More as 44 icon buttons (`square.and.arrow.up` / `share`, `ellipsis` / `more_horiz`).

    While the chapter loads: two `Skeleton` lines. The whole card reads as "Verse of the day. {verse}. {reference}." It holds up at 320 wide and font scale 1.3.

## Out of scope

- Saving and highlighting (52), search (53), the guided prayer of the day (58) and the count of the year (59).
- A notification or a widget for the verse, and pictures that people design themselves.
- Another translation: the lead engineer's decision, pending (standing instruction of 2026-12-21). Other languages.

## What you do yourself (step by step)

**Before the implementation: nothing.** No new key; `BIBLE_AUDIO_ENABLED` is already on on development.

**A. After the implementation, before the walk-through (about 10 minutes).**
1. The agent writes `owner-deploy-51.cjs` in the `GraceHush-tools` folder of your Downloads, like prompt 50's. Run it in a terminal from the repo: it deploys `read-bible-audio` to development only and sends the four probes (204, 405, 401, 401). Reply with a screenshot of its last lines ("ALL STEPS OK").
2. Keep GraceHush open on the iPhone, in front and connected to the dev server, for the walk-through.

**B. The calendar (the lead, any time before the 1.6 build).** The agent makes a review pack: a Claude Doc with each day's reference and its BSB text (read by a script from the Bible service's file, never typed), and an Approve / Change / Question choice on every row. The lead answers in the doc, and the agent applies the changes and runs the checks again.

**C. Production (on the owner's word).** Deploy `read-bible-audio` to production, upload the rebuilt site, and the 1.6 build only on the owner's own words.

## Steps

### 0. Baseline

Before changing anything, run Part A (lint, typecheck, the Deno suite for `read-bible-audio` and `_shared/bible`, the Node suites `bible-books`, `share-card`, `playback`, `listen`), and write the counts down.

### 1. The calendar

- `supabase/functions/_shared/bible/verseOfDay.ts` (the source):
  - `VERSE_OF_DAY`: 366 rows of `{ month, day, book, chapter, first, last }`, in date order;
  - `MOVABLE`: four rows of `{ feast, book, chapter, first, last }`;
  - `easterSunday(year)`;
  - `verseOfDayFor(isoDate)`: the movable day's verse in its year, else the fixed one;
  - `isVerseOfDay(place)`: whether a passage is one of the 370, for step 2.
- `src/constants/verseOfDay.ts`: the two tables only, written by `node supabase/tests/verse-of-day/run.cjs --write` (a new suite on the model of `bible-books`), never by hand.
- `src/utils/verseOfDay.ts`: the app's `verseOfDayFor(localDate)` and `easterSunday`.
- **The suite** `supabase/tests/verse-of-day/` checks:
  - the app's tables equal the server's;
  - 366 days, each month and day exactly once, February 29 included;
  - every book id is in `BIBLE_BOOKS` and every chapter exists;
  - one to three verses, and no reference used twice among the 370;
  - both `easterSunday` functions give the 15 dates of Decision 2, and agree with each other for every year from 1900 to 2199;
  - the four movable days override their date and nothing else.
- **The Scripture sweep** `_shared/bible/verse_of_day_sweep.ts`, on the model of `audio_sweep_check.ts`, run over 43b's book files in the git-ignored `bible-text/` folder, in all four translations. It checks, for every reference:
  - the verses exist;
  - the text is at most 320 characters;
  - no verse is footnote-only;
  - no titled psalm verse 1.

  It prints counts only, never a verse.
- **The review pack** for the lead: a script in the scratchpad reads each reference's text from the same file and writes the rows. Publish it as a Claude Doc (prompt 46's pack is the model).

### 2. The server: `read-bible-audio`

- A second request shape, `{ verseOfDay: { book, chapter, first, last } }`, exclusive of the plan shape. `INVALID_REQUEST` when malformed; `NOT_FOUND` before any call when `isVerseOfDay` says no.
- The chapter is read through `_shared/bible/` and the script is `buildReadingScript(blocks, { book, chapter, verses: [first, last] })`, which must give one part. The part is made, kept and signed exactly as a plan reading's (`voicePart`), under the same path scheme and with the same switch.
- The log gains no word about which verse: the outcome, the times and the counts, as today.
- **Deno tests:**
  - a calendar verse is made once, then found;
  - a passage outside the calendar is `NOT_FOUND`, with no call to the Bible service or to Google;
  - a mixed body is `INVALID_REQUEST`;
  - the switch off gives `AUDIO_OFF`;
  - the log holds no book, chapter or verse;
  - the plan shape is unchanged.

### 3. The app

- **`hooks/useVerseOfDay.ts`.**
  - It works out today's place from the local date (`verseOfDayFor`), reads the chapter (`readChapter`) and picks the verses from the blocks.
  - While online, it also reads tomorrow's chapter, with no state of its own.
  - Its states are `loading`, `ready`, `offline` (no kept chapter, no connection) and `error` (with a retry).
  - It reads again on focus and when the app returns to the front, so the card turns over at midnight.
- **`components/bible/VerseOfDayCard.tsx`** (Decision 11). Listen, Share and More are props; the card holds no audio or share code.
- **Listen.**
  - `samplePlayer.playSample` also takes a file on the phone (a `{ uri }` source with a key, so `getPlayingSample` can tell the verse apart). Before playing, it quiets the devotional, the readings, the ambient bed and Scholar's audio.
  - The verse's file is asked for once a day through `readBibleAudio({ verseOfDay })` (`api/journalApi.ts`, the type in `types/index.ts`). It is downloaded to `Paths.cache/verse/` and only today's file is kept; the folder is cleared at sign-out with the reading audio (`clearReadingAudio`'s place).
  - `AUDIO_OFF` and `NOT_FOUND` give the toast of Decision 6; `NETWORK` gives "Connect to the internet to hear this verse.".
- **Share.** `makeWordPicture({ headline: copy.bible.verseOfDay.pictureHeadline, detail, reference, scene, width, fontScale })` on the iPhone, else the text share panel. Use `useWordShare`'s pattern, or the hook itself if it takes a picture as is.
- **More.**
  - `VerseSheet` gains two optional actions, `onReadChapter` and `onWrite`. The chapter's sheet passes `onWrite` (for the tapped verse); the card passes both.
  - `useVerseSheet` gains a way to open the sheet for a range, with `{ reference }` built by a new `passageReference(bookId, chapter, first, last)` in `utils/bible.ts`, which writes an en dash in a range ("Philippians 4:6–7"), as reflections do.
- **`BibleScreen`.** The card goes under the hero, before "Your reading plans", in every hero state (plan, invitation, finish, loading).
- **No event.** `analyticsPolicy.ts` is unchanged.

### 4. Tests for the app

Extend the app suites the area already has (`supabase/tests/reading-plans/app.cjs`, or a new `verse-of-day/app.cjs` on its model). Check:
- the card's states;
- the local date (a phone at 23:30 on December 31 in UTC−5 shows December 31's verse, not January 1's);
- tomorrow's chapter read while online;
- no Scripture without the server's text;
- the verse's own audio file kept for today alone and cleared at sign-out;
- Listen quiets the devotional and readings;
- the sheet's three actions and their params;
- `passageReference`;
- no analytics event.

Then the breakages, each caught by a named check:
- the card shows a typed verse;
- the date is taken in UTC;
- the audio is asked for by date;
- the server makes a passage outside the calendar;
- a movable day is ignored;
- the share text loses the reference;
- the log names the verse;
- the sheet's "Write about this verse" opens New Reflection instead of an entry of their own.

### 5. Copy (`src/constants/copy.ts`, for the owner's approval)

`copy.bible.verseOfDay`:
- `eyebrow` "Verse of the day"
- `pictureHeadline` "Verse of the day"
- `listen` "Listen to the verse of the day"; `pause` "Pause the verse of the day"
- `share` "Share the verse of the day"
- `more` "More for this verse"
- `offline` "Connect to the internet to read today’s verse."
- `unavailable` "We couldn’t open today’s verse." with `retry` "Try again"
- `audioUnavailable` "This verse can’t be read aloud right now."
- `audioOffline` "Connect to the internet to hear this verse."

`copy.bible.sheet` gains:
- `readChapter` "Read the whole chapter"
- `write` "Write about this verse"

### 6. The privacy policy and the site

Three phrases in `docs/privacy-policy.md` gain "and the verse of the day":
- the listening paragraph ("When you choose to listen to a day’s readings…");
- the purpose "To read a day’s Bible passages aloud…";
- the Google Cloud Text-to-Speech row.

Nothing else changes: the verse of the day records nothing about anyone. Rebuild the site with `node docs/site/build.cjs "<the date>"`; the owner uploads it with the release.

## Verification

- Part A:
  - lint and typecheck with 0 warnings;
  - the Deno suite, lint and fmt (at 120);
  - the Node suites `verse-of-day`, `bible-books`, `share-card`, `playback`, `listen`, `reading-plans`;
  - the Scripture sweep with 0 failures;
  - the breakages all caught;
  - the bundle export.
- End to end on development: the card shows today's verse from the server, Listen makes the file once and finds it after, Share makes the picture, and the sheet's three actions open the right screens.

## Phone walk-through

Before B0:
- No restart beyond `npx expo start -c --dev-client` and a force-quit of GraceHush: the step adds files.
- The owner's development account.
- It costs one Text-to-Speech call (today's verse, about 20 seconds of speech), once.
- GraceHush stays open and in front for the whole run.

- **B0.** **Do:** open the Bible tab. **Expect:** signed in, the dev server's code (a constant this step adds reads as expected), today's local date and its reference from `verseOfDayFor`. **Read:** an inspector probe of the date, the reference and the hook's state.
- **B1.** **Do:** nothing. **Expect:** the card shows "Verse of the day", the verse and the reference under the hero. Its words equal the kept chapter's verses for that range, and tomorrow's chapter is kept too. **Read:** a probe compares the card's rendered text with `getKeptChapter`, and checks tomorrow's book and chapter in the cache (counts and booleans only).
- **B2.** **Do:** tap the play disc. **Expect:** "Psalm …, verse …" then the verse in the devotional's voice; one file in `bible-audio` for that passage; the sample player says it plays the verse. Tap again: it pauses. **Read:** the sample player's state, and the function's outcome `made` in the dev server's log. Ask the owner one word: heard or not.
- **B3.** **Do:** go to the Home Screen while it plays, then come back. **Expect:** it stopped and did not resume by itself. **Read:** the sample player's state before and after.
- **B4.** **Do:** tap Share. **Expect:** the iPhone's share menu with the picture (the scene, "Verse of the day", the verse, the reference, the GraceHush mark). **Read:** a screenshot from the owner.
- **B5.** **Do:** tap More, then "Read the whole chapter". **Expect:** the chapter opens with the verses marked and scrolled into view. **Read:** the route's params and the screen's marked verses.
- **B6.** **Do:** back, More, "Write about this verse". **Expect:** New Entry in write mode with the reference as its name. Cancel. **Read:** the route and its params.
- **B7.** **Do:** nothing. **Expect:** `verseOfDayFor("2027-03-28")` gives Easter's verse, and `verseOfDayFor("2027-03-29")` gives the fixed March 29. **Read:** a probe of the pure function.

Not verified on this phone: the card turning over at midnight (the suite covers it), the text share on Android.

## AGENTS.md updates

- `docs/rules/screens.md`, 12 (the home): the verse of the day card under the hero; the frame of prompts 51 to 59, in a few lines.
- `docs/rules/data-and-sync.md`, Reading Plan Data Rules or a new "Verse of the day" paragraph: the calendar in code (server's copy the source, the app's written from it), the local date, the text always the server's, tomorrow read ahead.
- `docs/rules/backend.md`, `read-bible-audio`'s contract: the second request shape, only the calendar's passages.
- `docs/rules/audio.md`: the verse plays like a sample (the screen's, stops in the background, no lock screen) and quiets the others.
- `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
