# 51 · The verse of the day (release 1.6)

Read AGENTS.md first and follow it strictly.

This is the first of nine prompts, 51 to 59, that bring what people love in the Bible.com app (YouVersion) to GraceHush. The owner sent 24 screenshots of it on 2026-12-20 and asked for GraceHush to do better, not less. On 2026-12-21 the owner approved the roadmap with one change: **everything these prompts add lives in the Bible tab** (a standing instruction since). Nothing goes on Today. The owner's order is 51, 54, 52, 53 (release 1.6), then 55, 56, 57 (1.7), then 58, 59 (1.8). The agent's memory holds the comparison.

Status: written 2026-12-21 on the owner's instruction "write the prompt 51, 54, 52, 53, then 55, 56, 57, then 58, 59. NOTE: all what we building its in the Bible Tab"; reviewed on 2026-12-23 against the app as prompt 43b left it (four translations, the chapter chip and its sheet with the King James Version first), and the review's findings are written into this text. What it waited on, and where each stands:
- the lead's yes to the calendar (step 1): given on 2026-12-23, with the owner's, for all 370 passages;
- the owner's yes to the copy (step 5) and to the privacy policy's new words (step 6): given on 2026-12-23; the site's upload goes with the release;
- the owner's deploy of `read-bible-audio` on development ("What you do yourself" A), and the walk-through: done on 2026-12-23, B0 to B8 passed. One more run of the owner's tool is owed, for the thirteen days changed after the walk-through and the repaired texts.

## The Bible tab through 1.8 (the frame prompts 51 to 59 follow)

This frame lets nine prompts add to one tab without it turning into a second app. Each prompt builds only its own part. The frame is written here and nowhere else; a later prompt that changes it says so and updates this section.

**The Bible home ("For you"), from the top:**
1. The header "Bible" with the avatar (`ScreenHeader`), as today. Since prompt 55, while friends are on, two chips sit under it: "For you" and "Friends" (`SegmentedControl`).
2. "Search the Bible", a search pill (53): verses by their words or a reference, and the books; since 54, the plans too.
3. The plan hero (45 to 49), as today: the one painted hero of the screen.
4. The verse of the day (51), with the guided prayer of the day under it (58), on the days that have one: a row of its own under the card.
5. "Your reading plans" and "Join a group" (45, 47), as today. Since 54, "Find a plan" right below it takes the place of "Start a reading plan".
6. "Find a plan" (54): one shelf of at most 12 cards: the plans saved for later, then the season's, then the plans on what people carry, then the whole Bible as the last card; each plan once, and never one that is running. "See all" opens Find, which holds every plan by group.
7. "Highlights and saved verses" (52): one row, there while something is marked.
8. "Browse the Bible" (43), as today.
9. The year's count (59): one last row, "41 days with the Bible this year", there from a person's seventh day of the year on. For a week after a milestone the same row says so. Nothing else on the home changes.

**"Friends" (55 to 57), from the top:** the person, the bell (57) and their options; the people waiting for an answer (55); what friends asked prayer for, "Ask friends to pray" and one's own requests (56); what friends shared (57); the friends, the people from one's groups and the invitation (55). Each list shows five, then "Show all".

**Rules every one of these prompts keeps:**
- **One app.** Use the components and tokens already built: `ReadingHeroFrame` and `HeroPill` (`components/reading/ReadingHeroFrame.tsx`), the white `card`, `SettingsGroup`, `BottomSheet`, `SegmentedControl`, `Skeleton` and the play disc. One painted hero per screen, and no new tab.
- **Scripture.** It is always text the server read from GraceHush's own store (prompt 43b), in the person's translation (the BSB by default; a heavy moment's passage stays in the BSB). Only references may live in code.
- **Hearable.** Scripture can be heard in the devotional's voice. The audio is made once on the server and shared by everyone, per translation, and is only ever for passages the server knows, never a free range (prompt 46's cost rule).
- **Private until shared.** Every word a person writes for others is screened before anyone sees it, by the group machinery of prompts 47 and 50b.
- **Free and gentle.** Free on every plan. No count of what anyone reads: the one number is a person's own days with the Bible this year (59), which nobody else sees. No guilt, and no fake social proof (no like counts, ratings or "1.2M people").
- **Tied to the journal.** "Write about this" opens New Entry, and "Ask Scholar about this" opens Scholar.

## What is there today

| What | Where |
| --- | --- |
| The Bible home: the header, a notice, the plan hero in four states (`ReadingHeroLoading`, the `FinishCard`, the `ReadingHeroCard`, the invitation in a `ReadingHeroFrame`), "Your reading plans" with "Join a group", "Browse the Bible" | `screens/bible/BibleScreen.tsx` |
| A chapter by book and number, in the person's translation: the kept copy at once, otherwise the server's, fetched and kept (the 300 read last across translations, `BIBLE_CHAPTERS_KEPT`; offline afterwards). A reference ("Psalm 46:10") opens its chapter with the verses marked | `data/bibleRepository.ts` (`readChapter(bookId, chapter, translation = getKnownBibleTranslation())`, `readReference`, `bibleTranslationToRead`), `db/bibleChapters.ts` (`getKeptChapter(translation, bookId, chapter)`), `read-bible` |
| The person's translation (prompt 43b): the setting as this phone knows it, the server's offered list, the chapter screen's chip and its sheet (King James Version first) | `data/journalRepository.ts` (`getKnownBibleTranslation`), `store/bibleStore.ts` (`offered`), `components/bible/TranslationSheet.tsx`, `copy.bible.translations.names` |
| The verse sheet: the verse's reference and one action, "Ask Scholar about this" (`prefill`, the Pro chip rule). Its words are `copy.bible.askScholar`, `copy.bible.pro`, `copy.bible.a11y.askScholarPro` | `components/bible/VerseSheet.tsx` (`VerseSheetContent = { reference, showPro }`, prop `onAskScholar`), `hooks/useVerseSheet.ts` (`openVerse(bookId, chapter, verse)`, `askScholar`, `close`) |
| A plan reading read aloud. The request is `{ planId, day, position, part, translation? }`; the script is the name, a pause, then the verses, in parts (`FIRST_PART_CHARS` 400). The devotional's Google voice makes each part once; it is kept in the private `bible-audio` bucket under `google/{book}/{chapter}/{range}/{part}-{key}.wav`, the key a hash of the voice, the speed and the text, so each translation's parts are their own files. The answer is `{ part, parts, url, durationMs, readingMs, voice, translation }`; whether a part was made or found is in the log only (`outcome`). The switch is `BIBLE_AUDIO_ENABLED` (off answers `AUDIO_OFF`) | `read-bible-audio/handler.ts` (`voicePart`, `partPath`), `_shared/bible/audioScript.ts` (`buildReadingScript`, `ReadingPlace`, `spokenReadingName`) |
| The audio request's type, shared by the server and the app and held equal by a type test | `process-entry/contracts.ts` and `src/types/index.ts` (`ReadBibleAudioRequest`, `ReadBibleAudioResponse`), `src/types/contractParity.ts`, `api/journalApi.ts` (`readBibleAudio`) |
| Short sounds that belong to a screen: a bundled sound (`playSample(sound: number)`), `getPlayingSample(): number \| null`, `subscribeSample`, `stopSample`. A sample stops when the app leaves the front and has no lock screen. Today a sample is stopped by the readings (`quietOthers`) and a live talk (`quietBeforeTalk`), and the readings pause when one starts (`subscribeSample`); the devotional and Scholar's Listen neither stop a sample nor are stopped by one | `services/samplePlayer.ts`, `services/readingPlayer.ts`, `services/talkAudio.ts` |
| Today's word card shared as a picture: Skia on the iPhone, the text share elsewhere. The picture is the painted scene, the headline, the verse and the foot line ("Psalm 4:8 · KJV", `copy.affirmationVerse.reference(reference, translation)`); its file is named by `wordPictureFileName`. The scenes are `playerScenes` in `src/constants/images.ts` (`assets/images/player-scene-1.jpg` to `player-scene-20.jpg`) | `hooks/useWordShare.ts` (`share(picture, fallback)`, `preparing`), `services/wordCardShare.ts` (`makeWordPicture`, `canShareWordPicture`), `utils/wordCardLayout.ts` (`WordPicture = { headline, detail, reference, scene, width, fontScale }`) |
| The text share of a verse: `copy.reflection.share.message(quotedVerse, reference, translation)` ("— Psalm 4:8 (KJV)") in GraceHush's share panel | `components/ShareSheet.tsx` |
| The round play buttons: `ListenButton`, 44 and plum on a plan's today card, 48 and rose on the hero; the day player's `RoundButton`, plum with a spinner while a part comes | `components/reading/ReadingHeroCard.tsx`, `components/reading/ReadingPlayerCard.tsx` |
| "Write about this reading": New Entry with the name filled in, back to the screen after Save | `ReadingDayScreen` (`navigate("NewEntry", { mode: "write", origin: "today", title, returnTo: "back" })`) |
| The 66 books, generated from the server's list and kept equal to it by a test | `constants/bibleBooks.ts`, `supabase/tests/bible-books/run.cjs` |
| Verse helpers | `utils/bible.ts` (`verseReference`: "Psalm 23:1" in the Psalms), `utils/format.ts` (`quoteVerse`, `flowVerse`) |
| Scripture styles | `global.css` (`text-scripture`, `text-scripture-ref`, `eyebrow`) |
| The Bible's four translations as book files, built by prompt 43b and kept out of git, for the sweeps | the repo's `bible-text/` folder (`{code}-{book}.json`), `_shared/bible/bookFile.ts` |

## Goal

Every day the Bible tab offers one verse, the same reference for everyone on that date. It is read in the person's translation (the BSB by default) from GraceHush's own store, can be heard in the devotional's voice, can be shared as a painted picture, and is one tap from its chapter, from Scholar and from the journal.

## Decisions

1. **Where.** The verse of the day lives in the Bible tab only, as a card under the plan hero (the frame, item 4). The hero stays the one painted card. Today keeps its word card. No notification: the affirmations and the reading reminder are already the app's daily notifications.
2. **The calendar.** One verse for each of the 366 days of the year, February 29 included. Four movable days take the fixed day's place in their year: Palm Sunday, Good Friday, Easter Sunday and Pentecost. Their dates come from the date of Easter, Gregorian computus; for 2026 to 2040 Easter falls on 2026-04-05, 2027-03-28, 2028-04-16, 2029-04-01, 2030-04-21, 2031-04-13, 2032-03-28, 2033-04-17, 2034-04-09, 2035-03-25, 2036-04-13, 2037-04-05, 2038-04-25, 2039-04-10 and 2040-04-01 (checked by the review); Palm Sunday is seven days before, Good Friday two, and Pentecost 49 days after (2027: March 21, March 26, May 16). Christmas Day and New Year's Day are fixed days.
   - **What the list holds.** Each entry is a reference only: a book, a chapter and a first and last verse. No word of Scripture is in the code.
   - **The rules for each reference** (all tested, in all four translations):
     - one chapter, one to three verses;
     - at most 320 characters of text in each of the BSB, the KJV, the WEB and the ASV, measured by a script over 43b's book files, never typed;
     - every verse exists, with text, in all four translations. This leaves out the 16 verses the BSB keeps only in a footnote (Matthew 17:21 and the others of prompt 45), Romans 16:25–27, which the WEB lacks, and the verses the WEB (5) and the ASV (16) number but leave empty;
     - no verse 1 of a psalm whose chapter opens with a heading in the KJV, the WEB or the ASV (117 psalms, Psalm 119 among them for its "ALEPH"). Those three keep a psalm's title as a heading; the BSB keeps it inside verse 1 ("A Psalm of David. The LORD is my shepherd; I shall not want.");
     - one audio part in every translation (`buildReadingScript` gives one part: 320 characters and the longest spoken name fit under the first part's 400);
     - no reference used twice among the 370.
   - **The mix.** Comfort, hope, trust, praise, wisdom and the Gospel. Both testaments. Seasons where the calendar has them: Advent in December, Easter's four days, the new year in January. Never a verse that reads as a threat or a curse out of its setting, in any of the four.
   - **Who writes it.** The implementing agent drafts the list by these rules and the lead approves it in a review pack (step 1), as the lead's plans set the reading.
3. **In the code, like the book list.** The calendar is public data: references, no Scripture. The server's copy is the source (`_shared/bible/verseOfDay.ts`). The app's copy (`constants/verseOfDay.ts`) is written from it by a script and kept equal to it by a test. So the card works offline from the first launch and needs no new call to learn the day's verse. If the owner wants the list out of the public repo like the plan files, it moves to the private `reading-plans` bucket and `read-plan` serves it; that costs a call before the card can show.
4. **The day.** The phone's own calendar date. Everyone sees the same reference on the same date wherever they are, and the card turns over at local midnight. It is read again when the screen gains focus and when GraceHush comes back to the front.
5. **The text.** Always the server's, in the person's translation, through `readChapter` (kept on the phone per translation, so offline afterwards). The card shows the verses of the reference from the chapter's blocks, flowed into one paragraph and quoted (`flowVerse`, `quoteVerse`). A new choice of translation shows the card in it the next time the home is focused. While online, the phone also reads tomorrow's chapter in the same translation, so tomorrow's card opens offline. With nothing kept and no connection, the card shows the reference alone and "Connect to the internet to read today’s verse."; Scripture that was not read from the server is never shown.
6. **Listen.** The verse read aloud by the devotional's voice, made once on the server and shared:
   - `read-bible-audio` accepts a second request, `{ verseOfDay: { book, chapter, first, last }, translation? }`, exclusive of the plan request. It is answered only when that passage is one of the calendar's 370 (the server's copy); anything else is `NOT_FOUND`. The translation is served as for a plan reading (`servedTranslation`: the BSB whatever is asked while 43b's switch is off). So the cost has a ceiling: at most 370 files per translation, 1,480 in all, each made once (about 20 seconds of speech each).
   - The script is a plan reading's (`buildReadingScript` with a `ReadingPlace` of that range): the name ("Psalm 46, verse 10."; "John chapter 3, verse 16."; "Philippians chapter 4, verses 6 through 7."), a short pause, the verses. It is always one part (Decision 2).
   - The answer is a plan part's, with `part: 1, parts: 1`. The file goes in the same bucket under the same path scheme. `BIBLE_AUDIO_ENABLED` covers it: while the switch is off the disc answers with a toast, "This verse can’t be read aloud right now.".
   - On the phone it plays like a sample: it belongs to the screen and has no lock screen. Before it plays it quiets the others: the devotional pauses, the readings pause, the ambient bed, Profile's preview and Scholar's Listen stop. It stops when the Bible home loses focus and when GraceHush leaves the front. And it stops when another voice starts: the readings and a live talk already stop a sample; the devotional starting to play and Scholar's Listen starting gain it (the sample player listens to them, as the readings do with `subscribeSample`). Two voices never speak at once.
   - The request carries the reference and the translation, never the date. An older app whose calendar differs still hears what its card shows, as long as the server knows the passage.
7. **Share as a picture.** The word card's picture, with "Verse of the day" as its headline, the verse, the foot line `copy.affirmationVerse.reference(reference, translation)` ("Psalm 46:10 · KJV" in the translation shown) and the scene of the date (the day of the year, modulo the 20 `playerScenes`). That is the iPhone path (Skia, through `useWordShare`); elsewhere, the text share panel with `copy.reflection.share.message(quotedVerse, reference, translation)`. The picture is made on the phone; nothing is sent.
8. **More.** The verse sheet, with its reference ("Psalm 46:10"; "Philippians 4:6–7" for a range) and three actions:
   - "Read the whole chapter": `BibleChapter` with the reference, so the server marks the verses (in the person's translation).
   - "Ask Scholar about this": as today, with its Pro chip rule.
   - "Write about this verse": New Entry, `{ mode: "write", origin: "today", title: <the reference>, returnTo: "back" }`, as "Write about this reading".

   "Write about this verse" also joins the chapter's own verse sheet, so every verse in the Bible tab can start an entry. The chapter's sheet has no "Read the whole chapter".
9. **Save comes with prompt 52:** a bookmark on this card, before Share. This prompt ships none. (A heart stays what it is in GraceHush: a kept affirmation, or a heart on a group post.)
10. **Nothing counted.** No event, no count and no server record of who read or heard the verse. Analytics still sees the screen's name alone (`Bible`). Free on every plan.
11. **The look.** A white `card` under the hero, 24 padding, in this order:
    - "Verse of the day" (`eyebrow`, rosewood);
    - the verse (`text-scripture`, plum-deep);
    - the foot line, "Psalm 46:10 · BSB" (`text-scripture-ref`, rosewood), with the translation it was read in;
    - a row of three controls: the play disc, 44 and plum as `ListenButton`'s small form (Listen; Pause while it plays; a spinner while the file comes, as `RoundButton`), then Share and More as 44 icon buttons (`square.and.arrow.up` / `share`, `ellipsis` / `more_horiz`, defined in the component as the word card does).

    While the chapter loads: two `Skeleton` lines. The whole card reads as "Verse of the day. {verse} {reference}, {translation's name}." (`copy.affirmationVerse.spoken`'s pattern). It holds up at 320 wide and font scale 1.3.

## Out of scope

- Saving and highlighting (52), search (53), the guided prayer of the day (58) and the count of the year (59).
- A notification or a widget for the verse, and pictures that people design themselves.
- Translations beyond 43b's four (the Bible in Basic English waits for the lead), and other languages.

## What you do yourself (step by step)

**Before the implementation: nothing.** `.env.local` already has every key this step needs (checked by name on 2026-12-23: the app reads no new key). On development, `BIBLE_AUDIO_ENABLED` and `BIBLE_TRANSLATIONS_ENABLED` are already set (prompt 43b's deploy confirmed both by name). There is no new key, account or service.

**A. After the implementation, before the walk-through (about 10 minutes).** The agent tells you when, one step at a time.
1. **The deploy.** In PowerShell, in the repo's folder, run `node $HOME/Downloads/GraceHush-tools/owner-deploy-51.cjs`. The agent writes the tool during the implementation, like 43b's. It:
   - deploys `read-bible-audio` to development only;
   - checks by name that `BIBLE_AUDIO_ENABLED` and `BIBLE_TRANSLATIONS_ENABLED` are set;
   - sends the four probes (OPTIONS 204, GET 405, POST with no token 401, a made-up token 401).

   Expect "ALL STEPS OK" at the end. Reply "done": the agent reads the tool's summary itself.
2. **The dev server.** The step adds files, so restart your dev server with `npx expo start -c --dev-client` (port 8081), or tell the agent to run its own on 8082. Then force-quit GraceHush and open it again from the server.
3. Keep GraceHush open on the iPhone, in front and connected to the dev server, for the walk-through.

**B. The calendar (the lead, any time before the 1.6 build).** The agent makes a review pack: a Claude Doc (or, without the Docs connector, a private page) with each day's reference and its BSB text, read by a script from 43b's book files (never typed), and an Approve / Change / Question choice on every row. The lead answers in it, and the agent applies the changes and runs the checks again.

**C. Production (on the owner's word),** after prompt 43b's production steps (its migration, its 264 files and its deploy), because the verse's audio reads 43b's store:
1. Deploy `read-bible-audio` to production. The verse's audio needs `BIBLE_AUDIO_ENABLED` on there; while it is off the card still shows the verse, and Listen says it can't be read aloud.
2. Upload the rebuilt site.
3. The 1.6 build only on the owner's own words.

## Steps

### 0. Baseline

Before changing anything, run Part A and write the counts down:
- lint and typecheck;
- the Deno suite for `read-bible-audio` and `_shared/bible`;
- the Node suites `bible-books`, `share-card`, `playback`, `scholar`, `journal-data` and `reading-plans` (`listen.cjs`, `app.cjs`).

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
- **The Scripture sweep** `_shared/bible/verse_of_day_sweep.ts`, on the model of `audio_sweep_check.ts`, run over 43b's book files in the git-ignored `bible-text/` folder, in all four translations. It checks, for every reference, in each translation:
  - every verse exists, with text;
  - the text is at most 320 characters;
  - not verse 1 of a psalm that opens with a heading in the KJV, the WEB or the ASV;
  - `buildReadingScript` gives one part.

  It prints counts only, never a verse.
- **The review pack** for the lead: a script in the scratchpad reads each reference's BSB text from the same files and writes the rows ("What you do yourself" B; prompt 46's Claude Doc is the model).

### 2. The server: `read-bible-audio`

- A second request shape, `{ verseOfDay: { book, chapter, first, last }, translation? }`, exclusive of the plan shape. `INVALID_REQUEST` when malformed or mixed; `NOT_FOUND` before any read when `isVerseOfDay` says no.
- The type: `ReadBibleAudioRequest` becomes the union of the two shapes in both `process-entry/contracts.ts` and `src/types/index.ts`, and `contractParity.ts` keeps them equal. The server's and the app's halves therefore go in one commit: either alone fails the typecheck.
- The chapter is read through `_shared/bible/store.ts` in the served translation, and the script is `buildReadingScript(blocks, { book, chapter, verses: [first, last] })`, which must give one part. The part is made, kept and signed exactly as a plan reading's (`voicePart`), under the same path scheme and with the same switch.
- The log gains no word about which verse: the outcome, the times and the counts, as today.
- **Deno tests:**
  - a calendar verse is made once, then found;
  - the same verse in the KJV is made in the KJV, as its own file, and the answer says `KJV`;
  - with 43b's switch off, a KJV request is served in the BSB;
  - a passage outside the calendar is `NOT_FOUND`, with no read of the store and no call to Google;
  - a mixed body is `INVALID_REQUEST`;
  - the audio switch off gives `AUDIO_OFF`;
  - the log holds no book, chapter or verse;
  - the plan shape is unchanged.

### 3. The app

- **`hooks/useVerseOfDay.ts`.**
  - It works out today's place from the local date (`verseOfDayFor`), reads the chapter in the person's translation (`readChapter`) and picks the verses from the blocks.
  - While online, it also reads tomorrow's chapter in the same translation, with no state of its own.
  - Its states are `loading`, `ready` (with the translation served), `offline` (no kept chapter, no connection) and `error` (with a retry).
  - It reads again on focus and when the app returns to the front, so the card turns over at midnight and follows a new choice of translation.
- **`components/bible/VerseOfDayCard.tsx`** (Decision 11). Listen, Share and More are props; the card holds no audio or share code.
- **Listen.**
  - `samplePlayer.playSample` also takes a file on the phone (a `{ uri }` source with a key, so `getPlayingSample` can tell the verse apart; its type widens from `number`).
  - Before the verse plays, the others are quieted as Decision 6 says; the verse stops when the Bible home loses focus; and the sample stops when the devotional starts to play or Scholar's Listen starts (the sample player subscribes to them, as `readingPlayer` subscribes to the sample).
  - The verse's file is asked for once a day through `readBibleAudio({ verseOfDay, translation })` (`api/journalApi.ts`). It is downloaded to `Paths.cache/verse/` and only today's file in today's translation is kept; the folder is cleared at sign-out beside the reading audio (`clearReadingAudio` in `services/account.ts`).
  - `AUDIO_OFF` and `NOT_FOUND` give the toast of Decision 6 (`components/Toast.tsx`); `NETWORK` gives "Connect to the internet to hear this verse.".
- **Share.** `useWordShare().share({ headline: copy.bible.verseOfDay.pictureHeadline, detail, reference, scene, width, fontScale }, fallback)`, with `reference` the foot line of Decision 7 and `fallback` the text share panel.
- **More.**
  - `VerseSheet` gains two optional actions, `onReadChapter` and `onWrite`. The chapter's sheet passes `onWrite` (for the tapped verse); the card passes both.
  - `useVerseSheet` gains a way to open the sheet for a range, with `{ reference }` built by a new `passageReference(bookId, chapter, first, last)` in `utils/bible.ts`, which writes an en dash in a range ("Philippians 4:6–7"), as reflections do.
- **`BibleScreen`.** The card goes under the hero, before "Your reading plans", in every hero state (loading, finish, plan, invitation).
- **No event.** `analyticsPolicy.ts` is unchanged.

### 4. Tests for the app

Extend the app suites the area already has (`supabase/tests/reading-plans/app.cjs`, or a new `verse-of-day/app.cjs` on its model). Check:
- the card's states;
- the local date (a phone at 23:30 on December 31 in UTC−5 shows December 31's verse, not January 1's);
- the card in the person's translation, and in the BSB when the server offers the BSB alone;
- tomorrow's chapter read while online, in the same translation;
- no Scripture without the server's text;
- the verse's own audio file kept for today alone and cleared at sign-out;
- Listen quiets the devotional and the readings, and the devotional or Scholar's Listen starting stops the verse;
- the sheet's three actions and their params;
- `passageReference`;
- no analytics event.

Then the breakages, each caught by a named check:
- the card shows a typed verse;
- the card ignores the person's translation;
- the date is taken in UTC;
- the audio is asked for by date;
- the audio request leaves out the translation;
- the server makes a passage outside the calendar;
- a movable day is ignored;
- the verse keeps playing when a devotional starts;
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

`copy.bible` gains, beside `askScholar` (there is no `copy.bible.sheet`):
- `readChapter` "Read the whole chapter" (the same words as the reading day's and the Scripture card's)
- `writeAbout` "Write about this verse"

### 6. The privacy policy and the site

Three phrases in `docs/privacy-policy.md` gain "and the verse of the day":
- the listening paragraph ("When you choose to listen to a day’s readings in a reading plan…");
- the purpose "To read a day’s Bible passages aloud…";
- the Google Cloud Text-to-Speech row.

Nothing else changes: the verse of the day records nothing about anyone. Rebuild the site with `node docs/site/build.cjs "<the date>"`; the owner uploads it with the release.

## Verification

- Part A:
  - lint and typecheck with 0 warnings;
  - the Deno suite, lint and fmt (at 120);
  - the Node suites `verse-of-day`, `bible-books`, `share-card`, `playback`, `scholar`, `journal-data` and `reading-plans`;
  - the Scripture sweep with 0 failures in all four translations;
  - the breakages all caught;
  - the bundle export, run alone with `NODE_OPTIONS=--max-old-space-size=3072` (AGENTS.md, "This machine").
- End to end on development: the card shows today's verse from the server in the person's translation, Listen makes the file once and finds it after, Share makes the picture, and the sheet's three actions open the right screens.

## Phone walk-through

Before B0:
- The owner's dev server on 8081, restarted with `-c` ("What you do yourself" A2), or the agent's on 8082; then a force-quit of GraceHush.
- The owner's development account, on the BSB.
- It costs two Text-to-Speech calls (today's verse in the BSB and in the KJV, about 20 seconds of speech each), once.
- GraceHush stays open and in front for the whole run.

- **B0.** **Do:** open the Bible tab. **Expect:** signed in, the dev server's code (a constant this step adds reads as expected), today's local date and its reference from `verseOfDayFor`. **Read:** an inspector probe of the date, the reference and the hook's state.
- **B1.** **Do:** nothing. **Expect:** the card shows "Verse of the day", the verse and its foot line under the hero. Its words equal the kept chapter's verses for that range in the BSB, and tomorrow's chapter is kept too. **Read:** a probe compares the card's rendered text with `getKeptChapter("BSB", …)`, and checks tomorrow's book and chapter in the cache (counts and booleans only).
- **B2.** **Do:** tap the play disc. **Expect:** the verse's spoken name (for example "John chapter 3, verse 16."), then the verse, in the devotional's voice; the sample player says it plays the verse. Tap again: it pauses. **Read:** the sample player's state, and the answer's time: a second request for the same verse comes back at once (the file is found, so the first one made it; the server's log is the owner's to read). Ask the owner one word: heard or not.
- **B3.** **Do:** go to the Home Screen while it plays, then come back. **Expect:** it stopped and did not resume by itself. **Read:** the sample player's state before and after.
- **B4.** **Do:** tap Share. **Expect:** the iPhone's share menu with the picture (the scene, "Verse of the day", the verse, the foot line with "BSB", the GraceHush mark). **Read:** a screenshot from the owner.
- **B5.** **Do:** tap More, then "Read the whole chapter". **Expect:** the chapter opens with the verses marked and scrolled into view. **Read:** the route's params and the screen's marked verses.
- **B6.** **Do:** back, More, "Write about this verse". **Expect:** New Entry in write mode with the reference as its name. Cancel. **Read:** the route and its params.
- **B7.** **Do:** choose the King James Version with the chapter screen's chip, then go back to the Bible home and tap the play disc. **Expect:** the card in the KJV (its words equal the kept KJV chapter's, its foot line says "KJV"), and the verse read aloud in the KJV as its own file. Then choose the BSB again. **Read:** the rendered card against `getKeptChapter("KJV", …)`, the audio answer's `translation`, and the setting back to `BSB`.
- **B8.** **Do:** nothing. **Expect:** `verseOfDayFor("2027-03-28")` gives Easter's verse, and `verseOfDayFor("2027-03-29")` gives the fixed March 29. **Read:** a probe of the pure function.

Not verified on this phone: the card turning over at midnight (the suite covers it), the text share on Android.

## AGENTS.md updates

- `AGENTS.md`, "Project in brief": the 1.6 sentence gains the verse of the day in the Bible tab. Copy the file to `prompts/AGENTS.md`, check the two are identical and under 40,000 characters.
- `docs/rules/screens.md`, 12 (the home): the verse of the day card under the hero; the frame of prompts 51 to 59, in a few lines.
- `docs/rules/data-and-sync.md`, Reading Plan Data Rules or a new "Verse of the day" paragraph: the calendar in code (the server's copy the source, the app's written from it), the local date, the text always the server's in the person's translation, tomorrow read ahead.
- `docs/rules/backend.md`, `read-bible-audio`'s contract: the second request shape, only the calendar's passages, per translation, the shared type.
- `docs/rules/audio.md`: the verse plays like a sample (the screen's, stops when the home loses focus or the app leaves the front, no lock screen), quiets the others, and stops when the devotional or Scholar's Listen starts.
- `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
