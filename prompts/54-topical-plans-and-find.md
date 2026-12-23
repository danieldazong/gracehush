# 54 · Short plans on what you carry, and Find a plan (release 1.6)

Read AGENTS.md first and follow it strictly.

The second of the nine prompts from the Bible.com comparison. The owner's order is 51, 54, 52, 53; the frame of the Bible tab is in prompt 51 ("The Bible tab through 1.8"). Bible.com's Plans tab is its most used feature: thousands of short plans on topics, a Find page, Saved and Completed. GraceHush has only the lead's fifteen whole-Bible journeys. This prompt adds 34 short plans: on what people carry, on their life, on faith, on single books and on the seasons. Every one can be heard, leads to the journal, and is free. It does better, not less: a few plans made with care, that wait for the person, instead of thousands of uneven ones with ratings and missed days.

Status: drafted 2026-12-21; reviewed 2026-12-23 against the app as prompts 43b and 51 and the text repairs left it. It waits on:
- the owner's yes to the migration (step 1), to the nine places of step 10, and to the decisions marked "the owner" below; the build follows these decisions until the owner says otherwise;
- the lead's yes to the plans (step 2), before the 1.6 build: the long wait, so it starts first;
- the owner's yes to the copy (step 8) and to the privacy policy's words (step 9);
- the owner's seven paintings (step 7), which the build does not wait for.

## What is there today

| What | Where |
| --- | --- |
| The fifteen plans: three orders in five paces. The catalog is in three places kept equal by a test | `src/constants/readingPlans.ts` (`READING_PLANS`, `planFor`, `planById`, `DAYS_BY_SPAN`), `supabase/functions/_shared/plans/catalog.ts` (`PLAN_CATALOG`, `planInfo`), the rows of `reading_plans` (`20261217130000_reading_plans.sql`, whose checks allow only those orders, paces and 181, 365, 730, 1095 or 1460 days), `supabase/tests/reading-plans/run.cjs` |
| A plan's file: its days and their readings, each a whole chapter or a verse range. Read from the private `reading-plans` bucket by `read-plan`, checked, kept on the phone and checked again. On this machine the files are in the git-ignored `reading-plans/` folder | `supabase/functions/_shared/plans/load.ts`, `supabase/functions/_shared/plans/validate.ts` (`parsePlanFile`: each day has its calendar date), `src/utils/planFile.ts` (`readPlanResponse`), `PlanDay` in `supabase/functions/process-entry/contracts.ts` and `src/types/index.ts` |
| The calendar of the fifteen: day 1 is January 1, no February 29, a six-month plan runs twice, a multi-year plan comes round again. A calendar plan has no last date | `src/utils/planCalendar.ts` (`dayOn`, `cameRound`, `dateOfDay`, `isStartDate`, `nextStartDate`, `firstReadingDayFrom`, `dayTitle`) |
| Journeys and ticks, on the phone first and queued for the server; at most three running plans, checked on the phone and by a trigger (`23514`). The phone's queue takes five kinds of change and no other: its table has a CHECK | `src/data/readingRepository.ts`, `src/db/readingDb.ts`, `src/db/readingChanges.ts`, `src/data/readingSync.ts`, `src/db/schema.ts` (version 8; the local database is at version 10) |
| The wizard, a plan's page, a day, the finish, Earlier journeys, the reminder, the player | `src/screens/reading/`, `src/components/reading/`, `src/hooks/useReadingPlans.ts`, `src/utils/readingReminder.ts`, `src/services/readingPlayer.ts` |
| The finish says "You’ve read the whole Bible." with 66 books and 1,189 chapters | `src/components/reading/FinishCard.tsx`, `journeyGlance` in `src/utils/planProgress.ts` |
| The lock screen's second line is "GraceHush • {plan name}", and the reminder's words are the day's title | `src/services/readingPlayer.ts`, `src/utils/readingReminder.ts` |
| A reading group takes any plan of the catalog | `supabase/functions/reading-group/handler.ts` (`newPlan`), `create_reading_group` |
| The pictures: the hero's painting, a square and a banner per order, a square per pace, and the twenty painted scenes of people in ordinary moments, each as 1290 by 968 and as a 1024 square | `src/constants/images.ts` (`readingPictures`, `playerScenes`, `playerSceneSquares`), `src/components/reading/ReadingPicture.tsx` |
| The passages kept from a heavy moment | `supabase/functions/process-entry/heavy.ts` (`DENIED_PASSAGES`, `isDeniedPassage`) |
| The date of Easter | `src/utils/verseOfDay.ts` (`easterSunday`) |
| The export, at schema version 8 | `supabase/functions/export-data/archive.ts`, `supabase/functions/_shared/account/userData.ts` |

## Goal

In the Bible tab, a person finds a plan for what they carry this week, saves it or starts it today, and reads, hears and finishes it at their own speed, with nothing missed and nothing said to anyone about its topic.

## Decisions

1. **The list (the lead).** 34 plans, 293 days. The lead can strike or change any of them; one that goes leaves all three catalogs.
   - What you carry (`feelings`): Worry and peace (7), Grief and comfort (7), Lonely and loved (5), Fear and courage (7), Anger and forgiveness (7), Tired and rest (5), Waiting on God (7), Doubt and faith (7), Shame and grace (5), Thankful (7).
   - Your life (`life`): Marriage (7), Raising children (7), Work and calling (5), Friendship (5), Money and enough (5), Making a decision (5).
   - Faith (`faith`): New to faith (10), Who Jesus is (7), Learning to pray (7), Hearing God (5), The Holy Spirit (7).
   - Books (`books`): John (21), Philippians (4), James (5), Ruth (4), Ephesians (6), The Sermon on the Mount (7), Psalms for hard days (14). Ephesians takes the place of Jonah, whose last chapter twice has a wish to die: which books we offer is our choice.
   - Seasons (`seasons`): Advent (24), Christmas (12), New year (7), Lent (40), Holy Week (8), Easter (7).

   A day has a title of its own, in our words, and one to three passages, each a whole chapter or a verse range. Scripture is never typed: a file holds references, and the text is always the server's.
2. **A short plan waits for the person (the owner; recommended).** A date for each day would leave missed days behind after one busy week. So its day for today is **the first day not fully read**. Nothing is ever missed, there is no "Earlier readings", and any day can be opened from the plan's page. The whole-Bible plans keep their calendar.
3. **After today's day is finished,** the next one does not open by itself. The hero and Today's card say "You’ve read today’s passages." and under it "Day 2 is ready when you are."; the button stays "Open your plan". On the next date the hero shows day 2.
   - "Finished today" means every reading of the day is ticked and its last tick (`readAt`) falls on today's date on this phone; of several, the highest day counts. If day 2 is finished on the same date, the words are the same with day 3.
   - A second phone shows the plan as it last knew it until the refresh brings the ticks, at once when online. Reading a day again there does no harm: a tick the server already has counts as saved.
4. **The topic is private.** A plan on grief or shame says something about the person. Its topic never appears in an id, a log, an event, a file name, a request's address, a notification or on the lock screen:
   - the ids are `short-01` to `short-34`, in the order of Decision 1; an id is never used again for another plan;
   - the reminder names the day's passages ("1 Peter 5:6–7 · Psalm 62:5–8"), never its title;
   - the lock screen's second line is "GraceHush • Day 3 of 7".

   Inside the app the title shows, on Today's card too.
5. **Start from the plan's page.** A short plan has no wizard: "Start this plan" begins it today. The limit stays three running plans, short ones included; with three running, the page says "You can follow up to three plans at a time." in the button's place, and saving still works.
6. **One shelf on the Bible home (the owner; recommended),** so the home stays calm; Find holds the rest. Under "Your reading plans", the heading "Find a plan" with "See all", and one row of at most 12 cards (`PLAN_SHELF_MAX`), each plan once and never a running one:
   1. saved for later, the 4 newest, each with a small bookmark on its picture;
   2. the season's, while its window holds today (Decision 7);
   3. what people carry, filling what is left;
   4. "The whole Bible", always the last card, which opens the wizard; it is gone while a whole-Bible plan runs.

   With nothing saved and no season near, that is the ten plans on what people carry and the whole Bible. "Start a reading plan" under "Your reading plans" goes, because the shelf is right below it; the three-plans line and "Join a group" stay. Finished plans keep their "Earlier journeys" row.
7. **The seasons' windows** are the days on which starting still makes sense, not the whole season:

   | Season | Offered from | To |
   | --- | --- | --- |
   | Advent | November 24 | December 10 |
   | Christmas | December 11 | December 30 |
   | New year | December 26 | January 15 |
   | Lent | 7 days before Ash Wednesday (Easter − 53 days) | 13 days after it (Easter − 33) |
   | Holy Week | Palm Sunday (Easter − 7) | the day before Easter |
   | Easter | Easter Sunday | 7 days later |

   Checked by a script for every day of 2027 to 2030: at most two at once (December 26 to 30). Lent begun on Ash Wednesday ends on Palm Sunday, and Holy Week begun on Palm Sunday ends on Easter. All six are in Find all year.
8. **Find** (since 2026-12-23, on the owner's yes, the covers lead: a shelf for each group in place of the rows below; `docs/rules/screens.md`, 12b) (`ReadingPlanFind`, `{ saved?: true } | undefined`): the title "Find a plan", chips that filter one list ("All", "Saved" while something is saved, "What you carry", "Your life", "Faith", "Books of the Bible", "Seasons"), then the plans under their headings. Under "All" the first row is "The whole Bible". A row has the picture, the title and "7 days · about a minute a day"; a running plan says "Day 3 of 7" and opens its own page. It works offline: the titles are on the phone. No search field (prompt 53 searches), and nothing counts people, rates or ranks.
9. **A plan's page before it starts** (`ReadingPlanPreview`, `{ planId }`): its picture as a banner, 160 high as on a running plan's page, so starting it moves nothing; "7 days · about a minute a day"; its sentence; "Start this plan"; "Save for later" with a bookmark; then the days with their titles and passages, read only. A running plan's id opens its own page instead.
10. **The minutes are measured, plan by plan.** Aloud, a day takes 0.7 to 8.8 minutes, most about one. Each short plan's `minutes` (its average day in the longest of the four translations, at 14.7 characters a second, rounded, at least 1) is in the catalog, and a test compares it with the files.
11. **Saved for later.** One row per person and plan in `plan_bookmarks`, on the phone first and sent through the one queue. The sign is a bookmark, never a heart. Starting a plan takes its bookmark off; the same button takes it off by hand. A plan saved on two phones is one row (the second is the primary key's own duplicate, which counts as saved). One started on another phone while saved here is left off the shelf because it runs, and its bookmark goes with the next refresh.
12. **The finish of a short plan is quiet.** "What a beautiful journey." does not fit seven days of grief, and "the whole Bible" is not true. The card says "All 7 days read.", the plan's title and its dates, then "Read it again" (its page) and "Choose another plan" (Find). It has no numbers at a glance.
13. **Groups keep the fifteen,** on the server too: `reading-group` refuses a short plan, and a trigger refuses it whoever asks.
14. **Analytics.** No new event, and nothing for saving. `reading_plan_started` and `reading_plan_finished` gain `arrangement: "short"` and `span: "days"`; a short plan's `start` is always `"today"`. Never which plan or group. `ReadingPlanFind` and `ReadingPlanPreview` join `TRACKED_SCREENS` by name alone.
15. **Pictures.** The app already has the right ones: the painted scenes of people for what they carry, and the reading plans' landscapes. 22 plans have a picture of their own today (step 7). The six books share one new painting and each season gets one: seven for the owner, any time. No person is the face of shame.

## Out of scope

- Reading a short plan with a group or a friend, plans a person or a church writes, a model writing plans, ratings, counts of readers, other languages.
- Words of our own under a day's passages (a devotional per day).
- Sharing that a day of a short plan is finished: prompt 57 decides, by the person's own tap alone.

## What you do yourself (step by step)

**No new key, account or service is needed** (both `.env.local` files checked by name on 2026-12-23), and this step has no switch of its own.

**Before the implementation: one yes,** to the migration of step 1. It puts the 34 plans in the catalog, adds the table of the plans a person saves for later, and makes the database refuse a group on a short plan. Your yes to implementing this prompt, given after reading this line, counts as that yes, and as the yes to the nine places of step 10: nine more Bible passages about wanting to die that GraceHush will never give to a person in a dark hour.

**A. The lead's yes to the plans (as soon as the agent has the page ready, during the build).** The agent makes a private page from the files, as for the verse of the day: every plan with its sentence, and every day with its title, its passages and the Bible's own words, with Approve, Change and Question on each.
1. Open the link the agent gives you and press **Share**.
2. Add the lead: **Contributor** if they are in your Claude team, **Editor** if not (nobody else's answers are saved).
3. Tell the agent "shared". It reads the answers itself. The titles are copy, so the readers look at the same page.

**B. After the implementation, before the walk-through (about 15 minutes).** The agent tells you when, one step at a time.
1. **The migration.** Open the Supabase dashboard and choose the development project, then **SQL Editor**, then **+** for a new tab. Paste the migration (the agent puts it on your clipboard) and press **Run**. Expect "Success. No rows returned". Reply "done". Paste only this file, never an older one again: an older migration run after a newer one brings its old rules back.
2. **The two checks.** In a new tab, paste `supabase/tests/rls_selftest.sql` (the agent puts it on your clipboard) and press **Run**: every row says `true` in the `passed` column. (On a day the app has not been opened three rows may be empty: their name then says "skipped".) Then the same with `supabase/tests/preflight.sql`: the row "Reading plans" says "plans in the catalog: 49". Send a screenshot of each.
3. **The files and the deploy.** In PowerShell, in the repo's folder, run `node $HOME/Downloads/GraceHush-tools/owner-deploy-54.cjs` (a few minutes). Expect "ALL STEPS OK". Reply "done": the agent reads the tool's summary itself.
4. **The dev server.** Restart it with `npx expo start -c --dev-client`, or tell the agent to run its own on 8082. Then force-quit GraceHush, open it again, and keep it in front.

**C. The pictures (any time).** Step 7 has a scene for each of the seven, and one style text for all of them. In your image tool, choose square (1:1), at least 2048 by 2048; paste a scene, then the style text under it. Make two or three, keep the best, and save it in `Images/Reading-plans/` under the name given. Tell the agent "pictures ready".

**D. Production (on the owner's word),** after prompt 43b's store is there:
1. The migration and the two checks, as in B1 and B2, in the production project.
2. The agent's production tool: the 34 files, then the five functions of step 5, taken from the commit of this release. It stops before anything when production lacks a table they read (`backend.md`).
3. The rebuilt site, uploaded with the release.
4. The 1.6 build only on the owner's own words, and only with plans the lead has approved.

## Steps

### 0. Baseline

Before changing anything, run these and write the counts down: lint; typecheck; the Deno check, lint, fmt and tests; the Node suites `reading-plans` (all five), `reading-groups`, `offline`, `journal-data`, `ai-permission`, `analytics` and `account`; PGlite with `--negative`.

### 1. The migration (after the owner's yes)

A new file, on the model of the reading plans' own:
- **`reading_plans`**: `arrangement` also allows `'short'` and `span` also allows `'days'`; the day count is 3 to 40 for a short plan, which has the span `'days'`, and today's five numbers for the others, which never have it. The three named checks are dropped and added again. No new column. The 34 rows go in with `on conflict (id) do update`.
- **`reading_groups`**: a trigger before an insert or a change of `plan_id` refuses a short plan (`23514`). It asks only whether the plan is a short one, so an unknown plan stays the foreign key's `23503`.
- **`plan_bookmarks`**: `user_id` (the token's by default, to `users_profile`, on delete cascade), `plan_id` (to `reading_plans`), `created_at` (now by default), primary key `(user_id, plan_id)`. Row level security with a select, an insert and a delete policy for the person's own rows. Everything is revoked, then `authenticated` gets select, delete and insert of `plan_id` alone, and `service_role` all four.

The review proved this shape in PGlite, twice, under both settings: a short plan starts like any other and counts among the three; no group is made on one, from the plan or from a journey. **Only check 106 of the self-test changes** (15 plans become 49).

`rls_selftest.sql` gains checks for each rule above; `run-in-pglite.mjs` gains a broken variant for each guard, and `plan_bookmarks` in "rows left behind". Then the types, as Database Rules says.

### 2. The plans' files

- **Start from the draft.** `$HOME/Downloads/GraceHush-tools/short-plans-54/` holds the review's draft of all 34 plans (`plans.cjs`), its checks (`measure.cjs`), a reader (`read.cjs`) and the list for the lead (`outline.md`). If the folder is missing, draft again by the rules below.
- **The format** is the fifteen's, with less: `schema_version`, `plan_id`, `title`, `total_days`, `books` (only the books it reads, with the verse counts of a lead's file) and `days`, each `day`, `summary` (the day's title) and `readings` (slot, label, book, chapter and, for a range, `verses`). No dates, eras or second slots. A script builds the 34 files from the draft into `reading-plans/`; nobody types a label or a slot.
- **`supabase/functions/_shared/plans/validate.ts`** reads a short plan by its kind: days 1 to `total_days` in order, a title of 1 to 40 characters, one to three readings, no calendar field; the readings are checked as today. The fifteen are checked exactly as today.
- **The rules a script keeps** (a new suite `supabase/tests/reading-plans/short.cjs`, over the built files and `bible-text/`, on the model of `measure.cjs`):
  - every verse exists, with text, in all four translations; a range begins and ends with a sentence ("Selah" may follow);
  - a day is at least 650 characters in its longest translation (about 45 seconds) and at most 10 minutes; no passage twice in one plan;
  - a title is our own words: a title of three words or more never stands in that day's passages, in any translation. It is plain speech, and nothing in it depends on the time of day;
  - in the feelings plans and in Psalms for hard days, no passage of `DENIED_PASSAGES`, and none of the seven that someone who wants to die could hear as an invitation: Romans 8:38–39, John 11:25–26, 1 Corinthians 15:20, 2 Corinthians 4:17–18, Psalm 4:8, Psalm 127:2 and Psalm 116:7;
  - in the other plans a denied passage is fine where the whole book is read, and is marked for the lead otherwise. Today none is.
- **The rule only reading keeps.** Every passage is read whole, asking what it says to someone who is being hurt, who wants to die, who blames themselves, or who waits for something that may never come. The review found by reading alone, and took out: Genesis 16:9 (Hagar told to go back and submit) under loneliness; three stories of a child given to the childless under waiting; a plan on shame that treated all shame as sin; "Bless those who persecute you" under marriage; and Hebrews 13:5 under money, which opens with a warning and which `process-entry/prompt.ts` already keeps from someone short of money. It read What you carry, Your life and Psalms for hard days whole. **Faith, Seasons and the other books still need it: read them before the lead's page goes out.**
- **Anger and forgiveness** keeps its passages on forgiving, and its sentence says that forgiving someone never means staying where they hurt you. Its day on Joseph and his brothers holds no call to go back.
- **`run.cjs`** keeps the lead's fifteen as they are and learns that the folder holds 49 files. The three catalogs are compared with both migrations' rows, and the server's titles with the app's.
- **The lead's page** is built by a script from the files, on the model of `$HOME/Downloads/GraceHush-tools/verse-of-day-51/build_page.cjs`: one row a day, its passages' BSB text folded under it. It says that every passage was read this way, and names what was left out and why.

### 3. The types and the catalog

- **`PlanDay`**: `month` and `dayOfMonth` become `number | null`, both null for a short plan, whose day's title is its `summary`. Both contract files change (`src/types/contractParity.ts` keeps them equal), so the functions and the app go in one commit. Nothing else reads the two fields. `src/utils/planFile.ts` takes a day with both or with neither.
- **`src/constants/readingPlans.ts`**: `ReadingPlanInfo = CalendarPlan | ShortPlan`, told apart by `kind`.
  - `CalendarPlan` is today's row with `kind: "calendar"`; `READING_PLANS` stays the fifteen.
  - `ShortPlan = { kind: "short"; id; group; season; totalDays; minutes }`, listed in `SHORT_PLANS`.
  - `planById(id)` finds either; `calendarPlanById(id)` only the fifteen, for every group screen.
- **The titles and sentences** are `copy.reading.find.plans[id]`, typed so that a plan without them does not compile. The server's catalog has the same union, a short plan with its `title` (the export names it).
- **`planCalendar.ts` takes `CalendarPlan` alone**, and so does `journeyGlance`. The compiler then names every place that treats a plan as a calendar: 36 errors in 14 files when the review tried it, 11 of them calendar sums that would otherwise have gone wrong in silence.

What each place does with a short plan:

| Place | With a short plan |
| --- | --- |
| `planProgress.ts` | a new pure `shortPlanDay(file, ticks, today, timeZone)`: the day finished today, else the first day not fully read (Decision 3) |
| `viewOf`, `heroStateOf` (`useReadingPlans.ts`) | today is `shortPlanDay`; the days read are of all its days ("2 of 7 days read"); with no file yet its day is unknown and no "Day 3 of 7" shows; it is never "rest" or "not yet"; `done` carries the next day |
| `planName.ts` | `planName` is its title and `planAbout` its sentence; a new `planOnLockScreen(plan, day)` gives "Day 3 of 7" to `listenToDay` and `ReadingDayScreen` |
| A plan's page | its own banner; today's card; then "All the days", each with its title, its passages and a check once read, every one opening its day; no "Read this plan with others" |
| A day | no date over the title |
| `src/utils/readingReminder.ts` | every reminder ahead names the first day not fully read, by its passages (a new `dayPassages`); none on a date on which a day was finished |
| The finish | Decision 12. "Again" and "Choose another plan" change for both kinds in `BibleScreen`, `ReadingCard` and `ReadingPlanScreen`: again through `useOpenPlan()`, another to Find |
| The wizard | the fifteen alone; a short plan's `planId` counts as none |
| `year_one`, `startNextGroupJourney` | never: a short plan has no group |
| Listening | as today: `read-bible-audio` finds the reading in the plan's file. All 34 plans in all four translations are 1.53 million characters, about $46 made once, at most about 5 GB in `bible-audio` |
| The two events | Decision 14, by one helper for the screen and the player |

### 4. The phone's data

- **Local version 11** (`src/db/schema.ts`), in this order:
  1. `plan_bookmarks` (`plan_id` primary key, `created_at`);
  2. `reading_changes` is made again: a new table with the same columns, `after_journey_id` included, no closed list of kinds, and `journey_id` allowed to be NULL; `INSERT … SELECT … ORDER BY rowid`; drop the old table; rename the new one; make the index `reading_changes_journey` last, because its name is taken until the old table is gone.

  What waits on a phone stays, in its order (tried on the app's own migrations). Prompts 52 and 59 then add their kinds with no change to this table.
- **The queue.** One new kind, `bookmark`, key `bookmark:{planId}`, value `{ planId, saved }`, in `ReadingChangeKind` and `readValue`; `PendingReadingChange.journeyId` becomes `string | null`. `request()` in `src/data/readingSync.ts` inserts the row or deletes it. A refused bookmark leaves silently, as a tick does. The hold rules and `src/services/syncEngine.ts` do not change.
- **`src/data/readingRepository.ts`** gains `readBookmarks()` and `setBookmark(planId, saved)`, and `startReadingJourney` takes the plan's bookmark off. `src/data/readingRemote.ts` reads (`selectBookmarks`) and writes `plan_bookmarks` with an explicit column list. If that read fails, the journeys and ticks are still laid down.
- **The refresh loses changes today; correct it here.** `reconcileOnce()` lists what waits only after the server has answered. A change made and sent while the answer is on its way is in neither list, so the older answer undoes it on the phone until the next refresh. The review ran it on the real code: a tick, a tick taken back, a plan started, stopped and finished were all lost, 5 of 5. The rule: **a tick, a plan or a saved plan that waited when the server was asked, or that was changed on the phone since, keeps what the phone has.** Read what waits before asking; while the answer is on its way, note each key before the phone's copy is written; look at both when laying the answer down. With it, 5 of 5 were kept.

### 5. The server

- `reading-group`: `newPlan` refuses a short plan (`INVALID_REQUEST`), and so does `create` from a journey on one.
- `export-data`: schema version 9. `planBookmarks` (`plan`, `plan_id`, `saved_at`); each reading plan also carries `plan`, its name, because `short-02` tells the person nothing; the Markdown lists "Plans saved for later" by title; the README names them.
- `delete-account`: `TABLES` in its `lifecycle.ts` gains `plan_bookmarks`.
- **Deploy** `read-plan`, `read-bible-audio`, `export-data`, `delete-account` and `reading-group`. `group-post` imports the catalog too, and nothing it does changes.
- **The tool** `owner-deploy-54.cjs`, on the model of `owner-deploy-51.cjs`: checks this machine's 34 files; checks by name that `BIBLE_AUDIO_ENABLED` is set; uploads them beside the fifteen; reads the 49 back by their names (never "all files": prompt 58 adds a folder to this bucket) and compares each; deploys the five; probes each (204, 405, 401, 401); saves the generated types.

### 6. The screens

- **`src/components/reading/PlanShelf.tsx`** (new): the shelf, a horizontal row as the Scholar tab's starters: a card 140 wide, its picture square, the title in full, "7 days". A card reads "Worry and peace, 7 days, saved". Which cards it holds is one pure function, `planShelf(...)`, in a new `src/utils/planShelf.ts`, beside `seasonsOn(date)`. While the plans load, the heading and four skeleton squares.
- **`ReadingPlanFindScreen` and `ReadingPlanPreviewScreen`** (new, in `src/screens/reading/`), and `PlanRow` for Find's rows. The chips are `ChoiceChip` with `silent`. On the preview the title, picture and sentence show at once; the days wait for the file: skeleton rows, or "Connect to the internet to load this plan." or "We couldn’t load this plan. Try again." with "Try again". The plan can be started and saved meanwhile. Starting replaces the page with the plan's own.
- **`useOpenPlan()`** (new, in `useReadingPlans.ts`) opens the right screen for any plan id: its own page while it runs, the preview for a short plan, the wizard with that plan chosen for the others. Prompt 53's results call it.
- **The invitation** (the hero with no plan) has the words of step 8 and opens Find.
- No haptic anywhere here. Everything holds at 320 wide and font scale 1.3.

### 7. The pictures

`src/constants/images.ts` gains `shortPlanPictures`, a square and a banner for each id; `ReadingPicture` takes one too. A scene serves as both: its square crop, and the 1290 by 968 picture as the banner with `contentPosition` 12% from the top, which keeps every head in the frame at 160 high (checked on all twenty).

| Plans | Picture |
| --- | --- |
| Worry 7, Grief 20, Lonely 4, Fear 6, Anger 2, Tired 12, Waiting 14, Doubt 16, Thankful 3, Raising children 11, Work 10, Money 19, Decision 18, Learning to pray 1, Hearing God 8 | the player scene of that number |
| Shame `pace-4-years`, Marriage `pace-2-years`, New to faith `pace-1-year`, The Holy Spirit `pace-6-months`, Psalms for hard days `pace-3-years`, Friendship `order-balanced`, Who Jesus is `order-chronological` | the reading plans' own paintings |
| The other six books; the six seasons | the owner's paintings. Until they come: `order-traditional` for the books, `hero` for the seasons |

The five paces have no banner yet. Cut one of each from the 2048 square sources in `Images/Reading-plans/`, a band 890 high whose top is at 480 (6 months), 660 (1 year), 560 (2 years), 580 (3 years) and 480 (4 years). The script is `$HOME/.claude/gracehush-tools/reading-pictures/make_reading.py`; it knows only its own files, so it learns the five banners and the seven new paintings (a 384 square and a 1290 by 561 banner each, as the orders').

**Since 2026-12-23 there are twelve, one for each of the six other books and one for each season,** with the subject in the upper half, because a cover's word stands over the lower one (`docs/rules/ui-and-design.md`, "A plan's cover" and "A short plan's pictures"; the prompts are in `Images/Reading-plans/prompts.md`). They replace the seven below.

**The owner's seven,** each saved under its name. The scene, then the style text:
- `reading-books.jpg`: An old open book lying on a dark wooden desk beside a window, its pages softly lit, a pair of folded reading glasses and a small sprig of dried lavender next to it.
- `reading-advent.jpg`: A single lit candle in a simple brass holder on a wooden windowsill on a winter evening, soft snow falling outside the glass, the flame's warm light glowing on the frame.
- `reading-christmas.jpg`: A plain wooden manger filled with clean straw in a quiet stone stable, one warm lantern hanging above it, a deep evening sky with one bright star through the open doorway.
- `reading-new-year.jpg`: A calm lake at sunrise with untouched fresh snow along its shore, the first sun just above the far hills and its light lying across the still water.
- `reading-lent.jpg`: A narrow footpath winding through dry, bare hills toward a faint line of light on the horizon, one small green shoot growing beside the path.
- `reading-holy-week.jpg`: A few fresh palm branches laid across an old stone step in soft evening light, the empty street beyond them fading into shadow.
- `reading-easter.jpg`: A garden at first light with white lilies in bloom beside an old stone wall, the wall's low doorway open and bright morning light pouring through it.

The style text: "One clear subject in the centre of a square frame, everything important inside the middle 40% of the frame's height, because the picture is also cropped to a wide banner; simple enough to read at a glance even as a small thumbnail; a softly painted, simple background, a gentle deep-plum vignette at the edges and the light gathered in the centre. Soft painterly digital illustration in the manner of a gouache painting: visible brush texture, a light film grain, soft edges, no hard outlines; not a photo, not a cartoon or anime, no vector flatness. Muted, warm, dignified palette only: dusty plum #5B3A5E and deep plum #3E2741 in the shadows, dusty rose #D4A5A5 and soft golden amber in the light, warm cream #FBF7F2 in the brightest areas, any greens soft and muted. No people, no hands, no animals. No text, letters, numbers, logos, signs or watermark anywhere. No cross, halo, dove, church or other religious symbol. Avoid harsh contrast, neon, cold blue and pastel pink. The scene fills the whole frame, with no border. Square 1:1."

### 8. Copy (`src/constants/copy.ts`, for the owner's approval)

`copy.reading.find`:
- `title` "Find a plan", `seeAll` "See all", `thisSeason` "This season"
- `groups`: `all` "All", `saved` "Saved", `feelings` "What you carry", `life` "Your life", `faith` "Faith", `books` "Books of the Bible", `seasons` "Seasons"
- `wholeBible`: `title` "The whole Bible", `body` "Your pace, from 6 months to 4 years"
- `days(n)` "7 days"; `minutes(n)` "about a minute a day", "about 3 minutes a day"
- `start` "Start this plan", `save` "Save for later", `saved` "Saved", `theDays` "The days", `day(n)` "Day 1"
- `plans`: the 34 titles and sentences, from the draft, as the lead approves them. For example "Worry and peace": "Seven days for a mind that will not settle."; "Anger and forgiveness": "Seven days for when you are hurt and angry. Forgiving someone never means staying where they hurt you."

`copy.reading` also gains or changes:
- `home.inviteTitle` "Begin with a few minutes a day", `home.inviteBody` "Short plans on what you carry, or the whole Bible at your pace.", `home.findPlan` "Find a plan" in place of `home.startPlan`
- `state.nextReady(day)` "Day 2 is ready when you are."
- `plan.allDays` "All the days"
- `finish.shortTitle(days)` "All 7 days read.", `finish.shortAgain` "Read it again"

### 9. The privacy policy and the site

This step has no switch, so the words go live with the release. In `docs/privacy-policy.md`:
- "Your reading plans": also the plans you save for later (which plan, and when).
- "Usage information": five reading plan screens in place of three; of a short plan you start or finish, only that it is a short one, never which.
- "What stays on your device", "How long we keep information", the export and the deletion name the saved plans: kept until you start the plan, take it off, or delete your account.
- "Your prayers are sensitive": the plans you follow or save can reveal such things too.

The reminder's paragraph stays true: it names the passages by their place in the Bible. Rebuild the site with `node docs/site/build.cjs "<the date>"`.

### 10. Four small corrections that must be in the 1.6 build

**A heavy group post must not show in the analytics.** Its private "Keep it in my journal" opens New Entry with `words`, the only way from a group straight to New Entry, so two screen names in a row reveal it. In `src/services/analytics.ts`:
- From the moment New Entry opens with `words`, nothing is sent, neither a screen nor an event, until the person is back on the screen they came from (not counted again) or on one of the four tabs (counted as usual). The way back can pass through Reflection and Now Playing: both stay quiet.
- The entry saved there never sends `entry_saved` or `entry_failed`, even when the server answers later. `NewEntryScreen` gives its id to a new `keepOutOfAnalytics(clientEntryId)`, held in memory and forgotten at sign-out.
- The rule hangs on `words`, never on a list of screen names: prompts 55 to 57 open New Entry the same way.

**Nine places join `DENIED_PASSAGES`** (`supabase/functions/process-entry/heavy.ts`), after the owner's yes, because it changes what a heavy moment can be given. The list's group "Someone asking to die, or a death by their own hand" lacks nine places of the same kind: Judges 9:54, 2 Samuel 1:9–10, 1 Chronicles 10:4–6, Ecclesiastes 6:3–5, Jeremiah 8:3, Jeremiah 15:10, Jeremiah 20:14–18, Acts 1:18 and Revelation 9:6. All are in the four translations, and none is in the calendar or in the draft plans. `heavy_test.ts` gains a case for each. Step 2's check, and prompts 57 and 58, use this one list: no second list beside it. **Nothing is deployed for it:** the functions that read it (`process-entry`, `scholar-turn`, `scholar-voice-llm`, and whatever imports `verses.ts` or `scripture.ts`) get it with their next deploy, on production with prompt 43b's.

**Three verses of Romans in the World English Bible.** The WEB prints Romans 16:25–27 at the end of Romans 14, as verses 24 to 26, and three Balanced plans (2, 3 and 4 years) read Romans 14 in parts that end at verse 23. So in the WEB those three verses are never shown or read aloud, and the finish says "You’ve read the whole Bible." It is the only such place in the 264 book files and the fifteen plans. A reading of Romans 14 that ends at 23 goes on to the chapter's end, in `passageBlocks` (`src/utils/planPassage.ts`, which today is given the blocks and the range alone, not the place) and in `readingVerses` (`supabase/functions/_shared/bible/audioScript.ts`). In the other three translations nothing changes: their chapter ends at 23. One test holds the phone and the server to the same verses.

**`supabase/functions/.env.example`** lacks six names in use: `BIBLE_AUDIO_ENABLED`, `BIBLE_TRANSLATIONS_ENABLED`, `READING_GROUPS_ENABLED`, `DISCOVERABLE_GROUPS_ENABLED`, `SCHOLAR_TALK_HUM` (`off`, `second_turn` or `first_turn`) and `SCHOLAR_TALK_PIECES`. Add each with a line on what it does.

### 11. Tests

- `short.cjs` (step 2). In the same folder, `app.cjs`, `finish.cjs` and `listen.cjs` gain the short plan's cases:
  - `shortPlanDay` over days read in and out of order, a tick taken back, a day finished just before midnight, another time zone, and no file yet;
  - the hero's words after today's day, for one day and for two on the same date;
  - reminders that hold no title of a day or a plan; the lock screen's line;
  - the shelf: with nothing, saved, in a season, with three plans running, never over 12, no plan twice;
  - the seasons on fixed dates: 2026-12-28 Christmas and New year; 2027-02-23 Lent; 2027-02-24 none; 2027-03-22 Holy Week; 2027-03-28 Easter; 2027-07-01 none; 2027-12-03 Advent;
  - a bookmark saved offline then sent, saved then taken off offline (one request), saved on two phones, taken off by a start;
  - a change of each kind made and sent while a refresh's answer is on its way.
- `supabase/tests/offline/run.cjs`: changes waiting at version 10 survive version 11 whole and in their order. This suite and `supabase/tests/journal-data/run.cjs` name version 10 in several places, and the second rewinds a database by dropping tables by name: `plan_bookmarks` joins that list.
- `supabase/tests/analytics/run.cjs`: the quiet stretch back directly, through Reflection, through Now Playing and to a tab; the late answer; an ordinary New Entry still counts. A test that pins a total of screens takes the number the code then has.
- Deno: a short fixture plan, served, and refused for each rule; `reading-group` refuses one both ways; the export and the deletion.
- **The breakages, each caught by a named check:** a short plan read by the calendar; a reminder with the day's title; the lock screen with the plan's name; a season from a fixed Easter; a plan twice on the shelf; a start that keeps the bookmark; a refresh that lists what waits only after the answer; version 11 losing the order; the finish saying "the whole Bible"; an event with a plan's id; a file with four readings in a day; a denied passage, or one of the seven, under a feeling; one of the nine places missing from `DENIED_PASSAGES`; Romans 14:24–26 left out in the WEB; a group on a short plan; the return from a quiet New Entry counted.

## Verification

- lint and typecheck with 0 warnings; the Deno check, lint, fmt (at 120) and tests;
- the Node suites of step 0, and `short.cjs`;
- `supabase/functions/_shared/bible/audio_sweep_check.ts` in all four translations, which reads every plan of the catalog;
- PGlite under both settings, with every broken variant caught;
- the bundle export, run alone with `NODE_OPTIONS=--max-old-space-size=3072`.

## Phone walk-through

Before B0:
- The dev server restarted with `-c` (B4 of "What you do yourself"), then GraceHush opened again, in front for the whole run.
- The owner's development account. If three plans already run on it, the agent asks before anything is stopped.
- The agent opens the screens and presses the controls itself. The owner looks and listens in B1 and B5.
- Cost: one day's readings read aloud once, about three cents.

- **B0.** **Do** (the agent): open the Bible tab. **Expect:** signed in; the new code; local version 11; 34 short plans; `read-plan` answers all 34 with the catalog's days. **Read:** a probe of each, counts only.
- **B1.** **Do** (the owner): look at the Bible home, and send one screenshot of "Find a plan". **Expect:** one shelf, the cards `planShelf` gives for today, at most 12, the whole Bible last. **Read:** the rendered titles against the function's answer; the season against `seasonsOn` for today's date.
- **B2.** **Do** (the agent): open Find, press each chip, open "Worry and peace". **Expect:** the chips filter; the page has seven days with their titles, and "about a minute a day". **Read:** the rendered rows and days against the kept file.
- **B3.** **Do** (the agent): press "Save for later", then go back. **Expect:** one row on the server and one on the phone; the plan is the shelf's first card. **Read:** `selectBookmarks()` and `readBookmarks()`.
- **B4.** **Do** (the agent): press "Start this plan". **Expect:** the plan's own page, day 1 of 7; the bookmark gone on the phone and on the server; the plan off the shelf; no "Read this plan with others". **Read:** the route, the journey, both bookmark counts, the page's labels.
- **B5.** **Do** (the owner): on day 1, press play, lock the phone, look at the lock screen, unlock it, and let the readings play to the end. **Expect:** the readings are heard; the lock screen says a passage and "GraceHush • Day 1 of 7", and nothing about worry; each reading is ticked at its end. **Read:** the player's state and the ticks; one word and a screenshot from the owner.
- **B6.** **Do** (the agent): go back to the Bible home. **Expect:** "You’ve read today’s passages." and "Day 2 is ready when you are."; the reminders planned ahead begin tomorrow and name day 2's passages, never a title. **Read:** the rendered hero; `planReadingReminders` with this journey, without scheduling anything.
- **B7.** **Do** (the agent): ask `reading-group` to make a group on `short-01`. **Expect:** `INVALID_REQUEST`, and no group. **Read:** the answer and the group count.
- **B8.** **Do** (the agent): stop the plan it started, and name the plan that led before. **Expect:** the account as it was at B0. **Read:** the journeys, the bookmarks and the lead, before and after.

Not verified on this phone: day 2 on the next date, a season on another date, a finished short plan and the refresh race (the suites cover them), and the quiet New Entry (nobody is asked to write something heavy).

## AGENTS.md updates

- `AGENTS.md`, "Project in brief": the 1.6 sentence gains the short plans, Find and saving for later. Copy it to `prompts/AGENTS.md` and check its size.
- `docs/rules/data-and-sync.md`, Reading Plan Data Rules: the two kinds of plan; a short plan's day for today; bookmarks; the queue without a list of kinds; the refresh rule, for every kind of change.
- `docs/rules/database.md`: the checks of `reading_plans`, the trigger on `reading_groups`, `plan_bookmarks`; an older migration is never run again after a newer one.
- `docs/rules/screens.md`, 12 and 12b: the shelf, Find, the plan's page, a short plan's own page, day and finish.
- `docs/rules/navigation.md`: the two routes and `useOpenPlan()`.
- `docs/rules/notifications.md` and `docs/rules/audio.md`: a short plan's reminder and lock screen never say its topic.
- `docs/rules/privacy-and-analytics.md`: the two events' new values; the quiet stretch, which hangs on `words`. `docs/rules/crisis-safety.md`: one line that points to it, and the nine places that joined the denied passages.
- `docs/rules/pastoral-tone.md`: how a plan's passages are chosen (the lists, then the reading with the four questions).
- `docs/rules/backend.md`: `read-plan`'s short files, `reading-group`'s refusal, export schema version 9.
- `docs/rules/ui-and-design.md`: which picture a short plan has.
- `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
