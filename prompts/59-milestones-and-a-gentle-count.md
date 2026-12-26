# 59 · Milestones and a gentle count of the year (release 1.8)

Read AGENTS.md first and follow it strictly.

The last of the nine prompts from the Bible.com comparison (51 to 59), at the end of the Bible tab's home (the frame, item 9, in `prompts/51-verse-of-the-day.md`). Bible.com counts days in a row and gives badges, and a broken streak is the moment many people feel they failed and leave. GraceHush does better for people carrying weight:
- it counts the days a person spent with the Bible this year, never in a row;
- the number only goes up, and nothing ever says what was missed;
- a milestone is one kind line in the same quiet row: no badge, no push, nothing to close and nobody to compare with.

Status: built 2026-12-25, on the owner's yes to the migration, and on development since 2026-12-26: part A done and the walk-through B0 to B4 all passed. The owner approved the copy (step 5) and the privacy policy's words (step 6) the same day. Its two entries in `docs/build-log.md` say what was decided on the way and where it differs from this text. Drafted 2026-12-21; reviewed 2026-12-23 against the app as prompts 43b and 51 and the text repairs left it. It waits on production with release 1.8, on the owner's own words: the migration first, then `export-data` and `delete-account` from the release's commit, the site and the build.

No switch, key, route or dependency is added, and no new development build is needed. The review tried steps 2 and 3 in a scratch copy of the app's real code, on the repository's own fakes, and step 4 over the fifteen real plan files.

## What is there today

| What | Where |
| --- | --- |
| A plan's ticks, each with the time it was made. A stopped plan and a removed journey take theirs with them | `data/readingRepository.ts` (`setReadingRead`, `completeReadingDay`, `stopReadingJourney`), `db/readingDb.ts` |
| A reading heard to its end: `tick()` runs for every one, and does nothing when the plan is finished or the reading was read before | `services/readingPlayer.ts` |
| A guided prayer heard to its end: one place, `finishPrayer()` (new in 58) | the same file |
| The verse of the day's Listen. At its end the sample player stops and tells nobody | `services/samplePlayer.ts` (`onStatus`), `services/verseAudio.ts` (`playVerse`) |
| A chapter, and a plan's day with its passages. That somebody has one open is recorded nowhere | `screens/bible/BibleChapterScreen.tsx`, `screens/reading/ReadingDayScreen.tsx` |
| The queue of small changes made on the phone. Since 54 it takes any kind of change; one with no journey has `journey_id` NULL | `db/readingChanges.ts`, `data/readingSync.ts`, `services/syncEngine.ts` |
| Every plan of the person on the Bible home, with its file, its ticks and the date it was finished | `hooks/useReadingPlans.ts` (`JourneyView`) |
| Whether an entry on this phone is a heavy moment | `isCrisis` of the kept entries, `db/cache.ts` (`listEntriesSince`) |

**What the plans really hold** (measured on the fifteen files, 54's drafts and the four translations):
- Each of the fifteen reads all 1,189 chapters, seven of them some chapters in parts (the four-year Balanced plan 259 of the New Testament's 260).
- All fifteen end with Revelation 22. So whoever starts on January 1 completes the New Testament together with the whole Bible; in the ten Traditional and Chronological plans they complete the Old one before, on October 5 in a one-year plan. Whoever starts one of those ten in the middle of the year mostly completes the New Testament first, on a December 31.

## Goal

At the end of the Bible home, from their seventh day of a year on, a person sees "41 days with the Bible this year". For a week after a milestone the same row says one kind line. A tap shows what counts, and the milestones with their dates. Nothing says what was missed.

## Decisions

1. **A day with the Bible** is a date on which the person did at least one of these:
   - marked a plan's reading as read, or a day as complete;
   - heard a plan's reading to its end, also one read before or in a finished plan;
   - kept the Bible's words on the screen for a minute: a chapter, or a plan's day;
   - heard the verse of the day to its end;
   - heard the guided prayer to its end.

   The date is the phone's own at that moment. Only the date is kept: never what it was, or for how long.
2. **The minute belongs to the screen, not to a chapter,** or three short psalms would never count. Another chapter, a selected verse (52) or a chapter opened from the search (53) does not begin it again. The books, another screen on top, words that cannot be loaded and the app leaving the front do. A plan's day counts the same way, for the person who reads and forgets to tick.
3. **A day is only ever added.** A tick taken back, a stopped plan and a removed journey take none away: the number never goes down. A refresh therefore lays the server's days beside the phone's and removes none, so whatever waited or was marked meanwhile stays. And a milestone's date can only move back, so one that has left the row never comes back.
4. **The phone first, then the server,** so the count works offline and survives a new phone. A date that is there already writes and sends nothing.
5. **The first run.** The count starts true: the dates of the plan ticks go in, once for the account.
   - A phone whose list is empty asks the server first. When the account has no day there, the dates of the ticks on the phone go in as one request, by its present time zone, none before December 1, 2026 (there were no plans) and none after today. Offline the phone does this from its own ticks. With no ticks yet it looks again next time.
   - A second phone, a new one and a sign-in find the server's days and add none of their own old ticks, in another time zone too.
   - No event is sent, and no old milestone comes up as new, because the row looks at dates (Decision 8).
6. **Clocks.** A reading that ends after midnight counts for the new date, and on New Year's Eve for the new year. The server takes a date up to one day after its own in UTC (a phone at UTC+14 is that far ahead) and none before December 2026. A date it refuses, from a clock set wrong, leaves the queue silently, as a tick does, and the phone does not count it before it comes.
7. **The row is there from the person's seventh day of the year,** never earlier: a small number is no gift. It is the last thing on the home, so it pushes nothing down. Its words, tried on the people they could hurt:

   | The person | What the home says |
   | --- | --- |
   | reads most days; today is their 30th | "30 days with the Bible this year", and under it "Each one was time with God." |
   | read on 12 days, then was ill from March to September | "12 days with the Bible this year": what they had is still there, with no word of when it was |
   | comes back in September after a year with nothing | nothing, until their seventh day |
   | opens the app on January 1 | nothing, until the seventh day of the new year. Last year's number never stands beside the new one: that is a comparison |
   | has just lost someone, and wrote about it here | the number alone (Decision 10) |

   Never "in a row", "so far", "keep going", "missed", "behind", a goal, a share of 365 or the date of the last day.
8. **Milestones, said by the row itself, for a week:** on the day one is reached and the six after, the row is blush instead of white and has a second line. Nothing opens, moves, sounds or has to be closed.
   - **Days this year:** 7, 30, 100, 200 and 300. Not 365: one quiet day in January would put it out of reach, and that is a streak by another name. The line is "Each one was time with God."; the first line always has today's number, so it never looks stuck.
   - **A testament** read through plans: "You’ve read the whole New Testament.", or the Old. Of two milestones in one week, the testament is said.
   - **Not the number of finished plans:** the finish card is on the same screen on the same day, and 54 made a short plan's finish quiet.
   - **Not the whole Bible:** the finish card says it. A testament completed on the date on which one of the fifteen was finished is not said either.
9. **Nothing is remembered as seen.** The line is worked out from the dates each time, so it is the same on every phone, and there is nothing to store, send or clear.
10. **After a heavy moment, the number alone.** While this phone holds one from the last seven days, there is no second line and the row stays white. The sheet is as always. This is never logged, sent or explained.
11. **When a testament is read.** It must never be said falsely:
    - in one of the fifteen, a chapter is read when every reading of it in that plan is ticked. Together they are the whole chapter in all four translations (54 mends the one exception, Romans 14 in the WEB);
    - in a short plan, only a reading of a whole chapter counts, never a range;
    - the plans add up, and the date is that of the last tick it needed;
    - a chapter read in the reader does not count: nothing records which one it was, and nothing should.
12. **Private.** No friend, group or notification ever learns of a day, a number or a milestone, and there is no share button. Dates alone can say when a person turned to God, so no log line holds one, and the privacy policy, the export and the deletion name them. Free on every plan. No haptic.
13. **One event,** `bible_milestone_reached {}`: no number, date or plan. It is sent once, by the phone whose own mark made the count 7, 30, 100, 200 or 300; never by a first run, a refresh or a testament. It knows nothing of a heavy moment, so it cannot tell of one.

## Out of scope

- Streaks, badges, levels, goals, minutes, reminders about the count, shared milestones.
- A calendar of the days, last year's number, a switch that hides the row.
- Any change to Today's "days of reflection".

## What you do yourself (step by step)

**Before the implementation: one yes,** to the migration of step 1. It adds one table that holds the dates on which a person spent time with the Bible, and nothing else. Your yes to implementing this prompt, given after reading this line, counts as that yes. There is nothing to set up and nothing to pay: no key is missing and no new one is needed (both `.env.local` files were checked by name on 2026-12-23).

**A. After the implementation, before the walk-through (about 10 minutes).** The agent tells you when, one step at a time. The order matters: the export and the deletion fail if they are deployed before the table is there.
1. **The table, on development (2 minutes).**
   1. Open the Supabase dashboard and choose the development project.
   2. Open **SQL Editor** and press **+** for a new tab.
   3. Paste (the agent has put the migration on your clipboard) and press **Run**.

   Expect "Success. No rows returned". Reply "done". Paste only this file, never an older one again: an older migration run after a newer one brings its old rules back.
2. **The two checks (3 minutes).** The agent puts each file on your clipboard in turn; paste it in a new tab of the same editor and press **Run**.
   1. `supabase/tests/rls_selftest.sql`. Expect `true` in the `passed` column of every row. (On a day the app has not been opened three rows may be empty: their name then says "skipped".) Reply "done", or send a screenshot of any row that says something else.
   2. `supabase/tests/preflight.sql`, which only reads. Expect its row "days with the Bible (prompt 59)" to begin with "exists, row level security on". Send a screenshot of that row.
3. **The deploy (2 minutes).** In PowerShell, in the repo's folder, run `node $HOME/Downloads/GraceHush-tools/owner-deploy-59.cjs`. The agent writes this tool during the implementation, on the model of `owner-deploy-51.cjs` beside it. It checks that the table is there, deploys `export-data` and `delete-account` to development, sends the four probes to each and saves the database types for the agent. Expect "ALL STEPS OK" at the end. Reply "done": the agent reads the summary itself.
4. **The dev server.** Restart it with `npx expo start -c --dev-client`, or tell the agent to run its own on 8082. Then force-quit GraceHush and open it again.
5. Keep GraceHush open on the iPhone, in front and connected to the dev server.

**B. Production (on your own words),** with release 1.8, after the production parts of 1.6 and 1.7:
1. The migration and the two checks, as in A1 and A2, in the production project.
2. The deploy of `export-data` and `delete-account`, taken from the commit of this release; the agent gives you the command. The tool stops before anything when production lacks a table they read (`backend.md`).
3. The rebuilt site, in the same upload as prompt 58's words.
4. The 1.8 build, only on your own words. Until it is out nobody sees anything new, so there is no switch.

## Steps

### 0. Baseline

Before changing anything, run Part A and write the counts down: lint, typecheck, the Node suites `reading-plans` (all), `verse-of-day`, `guided-prayer`, `offline`, `journal-data`, `analytics` and `account`, the Deno suites with `export-data`'s own, and PGlite with its negative variants.

### 1. The migration (after the owner's yes)

A new file in `supabase/migrations/`, after prompt 57's, for the new table `bible_days`. The review proved this shape in PGlite on the repository's own migrations, twice, under both settings of "Automatically expose new tables": 25 checks, and each of nine broken variants caught.
- `user_id` (text, not null, default `public.requesting_user_id()`, references `users_profile` on delete cascade) and `day` (date, not null); primary key `(user_id, day)`. No time, and no other column.
- One check: `day >= date '2026-12-01' and day <= (now() at time zone 'utc')::date + 1`. Not `current_date`: a request can set its own time zone.
- Row level security with two policies for the owner: select, and insert with `WITH CHECK`. Everything revoked, then `authenticated` gets select on the table and insert of `day` alone. No update and no delete. `service_role` gets all four.
- `supabase/tests/rls_selftest.sql` proves each of these, with the very request the app sends (step 2) and a list that holds a known date. `supabase/tests/preflight.sql` gains a row for the table. `supabase/tests/run-in-pglite.mjs`: `bible_days` among the rows left behind, and the broken variants: row level security off, either policy without its person, `user_id` granted, no date check, the check with `current_date`, an update allowed, a delete allowed, no cascade.

### 2. The app's data

- **`constants/app.ts`:** `BIBLE_MINUTE_MS` (60,000), `BIBLE_DAYS_FROM` ("2026-12-01"), `BIBLE_DAYS_ASKED` (400), `BIBLE_MILESTONE_DAYS` and `BIBLE_MILESTONE_SHOWN_DAYS` (7).
- **Types:** the table in `types/supabase.ts` (compared with the generated file after the deploy) and `types/database.ts`, with `day` alone to write; `BIBLE_DAY_COLUMNS` in `data/columns.ts`.
- **`db/schema.ts`, version 13:** `CREATE TABLE bible_days (day TEXT PRIMARY KEY NOT NULL)`, a date as "2027-03-14". Not sealed, like the ticks' times. A new `db/bibleDays.ts` lists, counts and adds; `addBibleDays(days)` is one statement (`INSERT OR IGNORE … SELECT value FROM json_each(?)`) and answers how many were new. `db/readingDb.ts` gains `listTickTimes()`.
- **The queue:** `db/readingChanges.ts` gains the kind `bible_day` and `enqueueBibleDays(days)`: `journey_id` NULL, the value `{ days: string[] }`, nearly always one date, and the key `bible_day:{the first date in it}`.
  - A first run is not keyed by today: today's own mark would then take its place, and the list would be lost.
  - A row holds only dates that were new to the phone's list, and nothing ever leaves that list. So no date is in two rows, and no later row can begin with the first date of one that still waits.
  - `data/readingSync.ts` gains its request; `services/syncEngine.ts` does not change.
- **`data/bibleDaysRemote.ts`** (new) is the only code that queries `bible_days`:
  - `selectBibleDays()`: the newest 400, filtered by the user. That holds any whole year, and an empty answer means the account has none at all;
  - `insertBibleDays(days)`: `upsert` with `onConflict: "user_id,day"` and `ignoreDuplicates: true`. A plain insert of a list is refused whole for one date the server has (`23505`), and the queue would take that for saved.
- **`data/bibleDaysRepository.ts`** (new): `markBibleDay()`, `readBibleDays()`, `refreshBibleDays(force?)` and `subscribeBibleDays(listener)`.
  - `markBibleDay()` never throws, runs one at a time and takes the date before anything else. When the phone's list is empty it waits for `refreshBibleDays(true)`; when it is still empty, the ticks' dates go in with today's, and no event is sent.
  - `refreshBibleDays()` asks at most once a minute (`READING_PLAN_REFRESH_MS`), and nothing on the mock data, offline or with the database closed. It adds the server's days or, when neither side has any, the ticks' dates.
- **`data/journalRepository.ts`** gains `hadHeavyMomentSince(since)`, read as `countDevotionalsSince` reads the week. Only the row asks it.

### 3. The five places that mark a day

| When | Where | The change |
| --- | --- | --- |
| a reading marked, a day complete | `data/readingRepository.ts` | `setReadingRead`, for a tick and never for one taken back, and `completeReadingDay`. `startNextGroupJourney` copies ticks without these two, so it marks nothing |
| a reading heard to its end | `services/readingPlayer.ts` | the first line of `tick()`, before it asks whether the reading was read |
| the guided prayer heard to its end | the same file | in `finishPrayer()` |
| the verse of the day heard to its end | `services/samplePlayer.ts`, `services/verseAudio.ts` | `SampleFile` gains `onEnd?: () => void`. `onStatus` calls it after `stopSample()` when the sound finished by itself; never for an error, a stop or a pause. A verse paused and played on keeps it. `playVerse` passes it; a voice preview has none |
| a minute with the words | `hooks/useBibleMinute.ts` (new) | `useBibleMinute(showing)`: one timer while `showing`, the screen is in focus and the app is active, cleared when one of them ends |

`BibleChapterScreen` passes `step === null && (state.phase === "ready" || state.phase === "loading")`: with "ready" alone, every change of chapter would begin the minute again while the next one opens. `ReadingDayScreen` passes whether at least one passage is ready.

### 4. The year, the row and the sheet

- **`utils/bibleYear.ts`** (new, pure): `testamentsRead(views, zone)`, Decision 11 from the home's `JourneyView`s, and `bibleYear(days, views, today, zone, quiet)`, which answers `count` (this year's dates up to today, or null under seven), `fresh` (this week's milestone or null, and always null when `quiet`) and `milestones` (all, with their dates).
- **`hooks/useBibleYear.ts`** (new) reads the days and `hadHeavyMomentSince`, and asks for a refresh, when the home takes focus and when the app returns to the front. It reads again when `subscribeBibleDays` says so.
- **`components/bible/YearRow.tsx`** (new), on `BibleScreen` after "Browse the Bible", with no heading: that row's look, with a leaf (`leaf`, Android `eco`, as on Prayers) in the 40 disc, the count (`text-label-lg`, ink), the week's line under it (`text-body-sm`, mauve) and the chevron. In a milestone's week the card is blush and the disc white (ink 12:1 and mauve 4.9:1 on blush). In January there can be a testament's line and no count: it then stands alone, as the first line. With neither, and while the days are being read, there is no row. The words wrap at 320 wide and font scale 1.3.
- **`components/bible/YearSheet.tsx`** (new), on `BottomSheet`: the title, the count and the three sentences of step 5, then the milestones in one white card, the newest first: this year's days, and the testaments whenever they were read, each with its date ("January 12"; "December 31, 2026" for another year). Never one that is still to come.
- **VoiceOver:** the row is one button, both lines read together, with a hint. Each milestone in the sheet is one element.
- **`analyticsPolicy.ts`:** the event, with no property.

### 5. Copy (for the owner's approval)

`copy.bible.year`:
- `count(n)` "41 days with the Bible this year"
- `days` "Each one was time with God."
- `testament` "You’ve read the whole Old Testament.", "You’ve read the whole New Testament."
- `hint` "Shows which days count"
- `sheet.title` "Your days with the Bible"; `sheet.count(n)` "41 days this year"
- `sheet.what` "A day counts when you keep a chapter open for a minute, mark a reading as read, or listen to a passage to the end." (The guided prayer reads the verse, so it is in there without naming what may be switched off.)
- `sheet.up` "This number only goes up. A quiet day never takes anything away."
- `sheet.private` "GraceHush keeps the date, never what you read. No one else sees it."
- `sheet.milestone(n)` "30 days"; `sheet.old` "The whole Old Testament"; `sheet.new` "The whole New Testament"

### 6. The privacy policy and the site

This step has no switch, so the words go live with the release. In `docs/privacy-policy.md`:
- 1.1, after the reading plans: "**Your days with the Bible.** The dates on which you spent time with the Bible in GraceHush: you kept a chapter open for a minute, marked a reading as read, or listened to a passage to the end. We keep the date and nothing else: not what you read, not for how long, not which of these it was. No one else sees them."
- 1.4: "that you reached a milestone in your days with the Bible (nothing more: not the number, not the date)".
- 1.5: kept on the phone so the count shows offline; signing out removes them there.
- 2 and Supabase's row in 3: "your days with the Bible" beside the reading plans.
- 4: "The dates on which you spent time with the Bible can say something about your faith too, and we treat them with the same care."
- 7: kept until the account is deleted.
- 8: in the export and in what deleting the account deletes; and under "Stop a reading plan": "Your days with the Bible stay."

The sentence in 1.2 that "our servers keep no record of which passages you listened to" stays true. Rebuild the site with `node docs/site/build.cjs "<the date>"`. A site rebuilt for 1.6 or 1.7 after this step takes the policy from that release's commit.

### 7. The export and the deletion

- `_shared/account/userData.ts` reads the days, oldest first. `export-data/archive.ts`: schema version 14. `journal.json` gains `bibleDays`, the list of dates; `journal.md` ends with "Days with the Bible" and one line for each year ("2027: 41 days"); the README names the section.
- `delete-account/lifecycle.ts`: `bible_days` in the list of tables counted after the cascade.
- Only these two functions import what changes, and no contract file does, so the functions and the app may be separate commits.

### 8. Tests

A new suite, `supabase/tests/bible-days/`, on the model of `verse-of-day/`: `run.cjs` for the pure year, over the fifteen real files in `reading-plans/` (without them it fails, it never skips), and `app.cjs` for the rest, with `bible_days` in the fake server of `supabase/tests/journal-data/world.cjs`. They cover:
- each of the five marks today once, on the phone and on the server, and nothing when it ends early;
- the first run from the home and from a tick on Today, online and offline, on a second phone in another time zone, and with a sending that fails while today and tomorrow come (no date in two rows, no list lost);
- 23:30 in New York on December 31, UTC+14, a clock set wrong, and a day marked while a refresh's answer is on its way;
- the count with gaps and across a new year, each milestone's week, and days that arrive in any order;
- the testaments in each of the fifteen, begun on January 1 and in the middle of the year; one part of a chapter missing, then read whole in a short plan;
- no word of Decision 7's list, and no log line with a date.

Tests that change with this step:
- `offline/run.cjs` and `journal-data/run.cjs` pin the local version, and the second drops tables by name: version 13 and `bible_days`;
- `reading-plans/app.cjs`: two checks count what waits in the queue, and a tick now brings the day's own row;
- `verse-of-day/app.cjs` and `reading-plans/listen.cjs`: the ends of the verse, a reading and a prayer;
- `analytics`: the event; a pinned total takes the number the code then has;
- the export's tests (schema version 14), `lifecycle_test.ts`, and the tables in `process-entry/testing/fakes.ts`.

The breakages, each caught by a named check: days counted in a row; a date in UTC; a day still to come counted; a refresh that takes a day away; a first run at every look, without asking the server, or keyed by today; a plain insert of the list; the minute going on while the app is away, or beginning again at each chapter; a verse stopped half way that counts; a milestone older than a week in the row; a second line after a heavy moment; a row at the sixth day; a range of a short plan taken for a chapter; a testament said beside the finish; the event with a number, or sent by a refresh; a book, a chapter or a plan in `bible_days`.

## Verification

- Part A in full: lint and typecheck with 0 warnings; every Node suite of step 0 and `bible-days`; the Deno check, lint, fmt (at 120) and tests; PGlite with its negative variants; every breakage caught; the bundle export, alone, with `NODE_OPTIONS=--max-old-space-size=3072`.
- End to end on development: a minute in a chapter puts today on the phone and on the server, once.

## Phone walk-through

Before B0:
- The steps of "What you do yourself" A are done, the restart included: this step adds files.
- The owner's development account. The checks may add one date, today, and it is a true one. To see it added, the agent takes today off the phone's own list first; the server keeps it, and the home asks for it again only when it next takes focus.
- It costs at most one verse read aloud (under one cent).
- GraceHush stays open and in front for the whole run. The agent does everything but B3.

- **B0.** **Do** (the agent): open the Bible tab. **Expect:** signed in; local version 13; the first run made: the phone and the server hold the same dates, and every date of a tick on the phone is among them. **Read:** `PRAGMA user_version`, `readBibleDays()`, `selectBibleDays()` and the ticks' dates (counts and booleans only).
- **B1.** **Do** (the agent): in a chapter, take today off the phone's list; wait 40 seconds, open the books, choose the chapter again and wait 40 more. Then go to the next chapter and wait 25. **Expect:** no today after the first two waits, because the books began the minute again; today after the third, because another chapter did not; one row for it on the server. **Read:** the phone's list after each wait, and `selectBibleDays()`.
- **B2.** **Do** (the agent): on the home, take today off again; press the verse of the day's play disc, press it again half way, wait, then play it to its end. **Expect:** nothing after the pause, today after the end. **Read:** the phone's list at both moments.
- **B3.** **Do** (the owner): look at the end of the Bible home three times. The agent gives the row made-up days, in memory alone: 41 days; 30 days with its line; the New Testament alone, as in January. **Expect:** a quiet white row, then a blush one with its second line, then one line, and nothing else on the home has moved. **Read:** the rendered words. **Ask the owner:** yes, or what to change, with one screenshot of the second.
- **B4.** **Do** (the agent): press the row, read the sheet, close it, and take the made-up days away again. (Never a reload through the inspector: if they stay, the owner closes GraceHush and opens it again.) **Expect:** the sheet's sentences and the milestones with their dates; then the home and the lists as at B0, with a row only if the account has seven days this year. **Read:** the rendered sheet and home, and both lists.

Not verified on this phone: the turn of the year, a second phone, a testament and the event (the suites cover them); the row after a heavy moment (nobody is asked to write one); what VoiceOver says; Android.

## AGENTS.md updates

- `AGENTS.md`, "Project in brief": the 1.8 sentence gains the count of the days with the Bible. Copy the file to `prompts/AGENTS.md`; the two are identical and under 40,000 characters.
- `docs/rules/data-and-sync.md`: "Days with the Bible" (what counts, the date alone, only ever added, the first run, the queue's key, what a testament needs) and local version 13. "The verse of the day" no longer says that nothing is recorded: heard to its end, it leaves the date.
- `docs/rules/screens.md`, 12: the row and the sheet; "reading creates nothing on the server" becomes "a minute in a chapter leaves the date, never which chapter"; the frame's line on counts, in prompt 51's words.
- `docs/rules/ui-and-design.md`, Copy & Tone Rules: the row's words and the words it never uses; blush in a milestone's week.
- `docs/rules/crisis-safety.md`: for seven days after a heavy moment the row says no milestone, and nothing tells why.
- `docs/rules/privacy-and-analytics.md`: `bible_milestone_reached {}`; dates, numbers and milestones are never shared.
- `docs/rules/database.md`: `bible_days`, its check in UTC, no update and no delete. `docs/rules/backend.md`: the export's schema version 14 and `bibleDays`.
- `docs/rules/audio.md`: a sample's `onEnd`, and that a reading heard again marks the day though it ticks nothing.
- `docs/rules/testing-and-release.md`: the new suite. `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
