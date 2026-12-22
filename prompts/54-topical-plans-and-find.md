# 54 · Short plans on what you carry, and Find a plan (release 1.6)

Read AGENTS.md first and follow it strictly.

The second of the nine prompts from the Bible.com comparison. The owner's order is 51, 54, 52, 53; the frame of the Bible tab is in prompt 51 ("The Bible tab through 1.8"). Bible.com's Plans tab is its most used feature: thousands of short plans on topics, a Find page of shelves, Saved and Completed. GraceHush has only the lead's fifteen whole-Bible journeys. This prompt adds about thirty short plans on what people carry, every one of them hearable, tied to the journal, and free. It also puts all the plans on shelves in the Bible tab. It does better, not less: a few plans made with care for this audience, read in the devotional's voice, instead of thousands of uneven ones with ratings.

Status: draft, written 2026-12-21 on the owner's instruction (prompt 51). It has not been reviewed; the owner asks for the review pass before "Implement it". After that it waits on:
- the owner's yes to the migration (step 1);
- the lead's yes to the plans (step 2), before the 1.6 build;
- the owner's pictures (step 6), which the build does not wait for;
- the copy (step 7) and the privacy policy's words (step 8).

## What is there today

| What | Where |
| --- | --- |
| The fifteen plans: three orders in five paces. The catalog is in three places kept equal by a test | `constants/readingPlans.ts` (`READING_PLANS`, `PlanArrangement`, `PlanSpan`), `_shared/plans/catalog.ts`, the rows of `reading_plans` (prompt 45's migration, whose checks allow only those arrangements, spans and `total_days` of 181, 365, 730, 1095 or 1460), `supabase/tests/reading-plans/run.cjs` |
| A plan's file: its days and their readings (each a whole chapter or a verse range), read from the private `reading-plans` bucket by `read-plan`, kept on the phone, checked by one shape. The files are out of the public repo (prompt 45, Decision 8: the git-ignored `reading-plans/` folder) | `read-plan`, `_shared/plans/load.ts`, `utils/planFile.ts` (`readPlanResponse`), `types/index.ts` (`ReadPlanResponse`, `PlanDay`, `PlanReading`) |
| The calendar: day 1 is January 1, there is no February 29, and the six-month plans run again from July 1. Every rule is in one pure file | `utils/planCalendar.ts` (`dayOn`, `cameRound`, `dateOfDay`, `isStartDate`, `nextStartDate`, `firstReadingDayFrom`) |
| Journeys and ticks, on the phone first and queued for the server. At most three running plans (the trigger's `23514`, checked first on the phone). Which plan leads | `data/readingRepository.ts`, `db/readingDb.ts`, `db/readingChanges.ts`, `data/readingSync.ts`, `store/readingStore.ts`, `hooks/useReadingPlans.ts` |
| The wizard (pace, order, when), a plan's show page, its day, the finish, Earlier journeys, the reminder, listening | `screens/reading/` (`ReadingPlanStartScreen`, `ReadingPlanScreen`, `ReadingDayScreen`, `ReadingHistoryScreen`), `components/reading/`, `services/readingReminder.ts`, `services/readingPlayer.ts`, `read-bible-audio` |
| The pictures: the hero painting, one banner per order, and a square per order | `constants/images.ts` (`readingPictures`), `components/reading/ReadingPicture.tsx` |
| The movable days of the church year, from the date of Easter | prompt 51's `utils/verseOfDay.ts` (`easterSunday`) |
| The event `reading_plan_started { arrangement, span, start }` | `services/analyticsPolicy.ts` |
| The export: `journal.json` at schema version 8 since prompt 43b, with the reading journeys and the group data | `export-data/archive.ts`, `_shared/account/userData.ts` |

## Goal

In the Bible tab, a person finds a plan for what they carry this week (worry, grief, waiting, marriage, a book of the Bible, Advent), saves it for later or starts it today, and reads, hears and finishes it the way they read a whole-Bible journey.

## Decisions

1. **Short plans on topics.** About thirty plans of 3 to 40 days. Each has a title, one sentence, a picture of its group, and days. A day is a short title of its own (at most 40 characters, plain speech: "Cast your cares on Him") and one to three passages, each a whole chapter or a verse range.
   - Scripture is never typed: references only, and the text always the server's.
   - They are files like the fifteen: read by `read-plan` from the private bucket, kept on the phone, and out of the public repo in the git-ignored `reading-plans/` folder.
2. **The list (for the lead's approval).**
   - Feelings: Worry and peace (7), Grief and comfort (7), Lonely (5), Fear and courage (7), Anger and forgiveness (7), Tired and rest (5), Waiting on God (7), Doubt and faith (7), Shame and grace (5), Thankful (7).
   - Life: Marriage (7), Raising children (7), Work and calling (5), Friendship (5), Money and enough (5), Making a decision (5).
   - Faith: Learning to pray (7), Who Jesus is (7), The Holy Spirit (7), Hearing God (5), New to faith (10).
   - Books: John (21), Philippians (4), James (5), Ruth (4), Jonah (4), The Sermon on the Mount (7), Psalms for hard days (14).
   - Seasons: Advent (24), Christmas (12), New year (7), Lent (40), Holy Week (8), Easter (7).

   The implementing agent drafts every file by the rules of step 2. The readers review the day titles as copy, and the lead approves the plans in a review pack.
3. **A short plan follows its own days, not the calendar.** Day 1 is the day it starts, and day N is that day plus N − 1. There is no rest day and no February 29 rule.
   - "Earlier readings" works as for the fifteen, with no count and no red.
   - A season's plan can start any day. Its shelf offers it when its season is near (Decision 6).
   - Ticks, listening, the reminder, "Write about this reading", the finish and Earlier journeys are the fifteen's.
   - The finish's totals are the plan's own: days and readings. A short plan never claims the whole Bible.
4. **Start today, from the plan's page.** A short plan has no wizard: its page's "Start this plan" begins it today. The whole-Bible journeys keep the wizard.
5. **The limit stays three running plans**, short plans included (prompt 45, Decision 6). With three running, the page says "You can follow up to three plans at a time." in place of the button, and offers "Save for later".
6. **The shelves on the Bible home** (the frame, item 6), headed "Find a plan":
   - **This season.** The season plans whose window holds today. The windows: Advent from November 24 to December 24; Christmas from December 20 to January 5; New year from December 26 to January 15; Lent from seven days before Ash Wednesday to Palm Sunday; Holy Week from the Monday before Palm Sunday to Easter; Easter from Easter Sunday to the Sunday after. The movable dates come from `easterSunday`. The shelf is hidden when no window holds today.
   - **Short plans**, seven days or fewer.
   - **For what you carry** (Feelings), **Your life**, **Faith**.
   - **By book**.
   - **The whole Bible**: the three orders, which open the wizard with the order chosen.
   - **Saved for later**, while something is saved.
   - **Finished**, while a journey is finished; it opens Earlier journeys.

   A shelf is a horizontal row of cards (the picture 140 square, the title in two lines, "7 days"), with "See all" opening Find (`ReadingPlanFind`, pushed on the root stack). Find has chips for the groups and one list. Nothing on a shelf counts people, rates or ranks.
7. **A plan's page before it starts** (`ReadingPlanPreview`, pushed, params `{ planId }`):
   - its group's banner (160 high, as the plan show page);
   - the title (`text-headline`) and "7 days · about 10 minutes a day";
   - the sentence;
   - "Start this plan" (the plum `HeroPill`) and "Save for later" (a bookmark, its state in its label);
   - then the days: "Day 1 · Cast your cares on Him" and their passages, read-only.

   A plan already running opens its own show page instead.
8. **Saved for later.** `plan_bookmarks` keeps `user_id`, `plan_id` and `created_at`, one row per plan, the owner's alone under row level security.
   - It is kept on the phone and written through the reading queue, offline first, like a tick.
   - Starting a plan removes its bookmark. Removing a bookmark is a tap on the same control.
   - It goes in the export (`journal.json` schema version 9, after 43b's 8; `planBookmarks`: the plan and when) and with the account.
9. **The invitation** (the hero with no plan) becomes "Begin with a few minutes a day" with "Short plans on what you carry, or the whole Bible at your pace." and the pill "Find a plan", which opens Find. "Start a reading plan" under "Your reading plans" opens Find too; Find's "The whole Bible" opens the wizard.
10. **Groups keep the fifteen.** A group reads a whole-Bible plan, as today. Short plans with others wait for friends (prompt 55), and a later prompt.
11. **One event, no topic.** `reading_plan_started` gains `arrangement: "topical"` and `span: "days"`. It never names the plan or its topic: a topic like grief says something about a person. No event for saving.
12. **Pictures.** Seven paintings, one per group: feelings, life, faith, books, Advent and Christmas, Lent and Easter, new year. Each is 16:9 at 1290 by 726, in the hero's style, with a square crop for the shelves. The owner makes them from the prompts in step 6. Until they come, the hero painting stands in.

## Out of scope

- Group reading of a short plan; plans in other languages; ratings, reviews, counts of readers.
- Partners' and churches' plans; plans a person writes; a model writing plans at run time.
- Another translation: the lead engineer's decision, pending.

## What you do yourself (step by step)

**Before the implementation: nothing.**

**A. After the implementation, before the walk-through (about 20 minutes).**
1. **The migration on development.** Supabase, the development project, SQL Editor, a new tab. Paste the whole file `supabase/migrations/<the new file>.sql` and press Run. Expect "Success. No rows returned".
2. **The self-test.** Paste `supabase/selftest.sql` (the agent copies it for you) and press Run. Expect every check passed.
3. **The plans' files.** Run `node $HOME/Downloads/GraceHush-tools/owner-deploy-54.cjs`. It uploads the thirty files from `reading-plans/` to the bucket, deploys `read-plan`, `read-bible-audio`, `export-data` and `delete-account`, sends the probes and generates the types. Reply with a screenshot of "ALL STEPS OK".
4. Keep GraceHush open on the iPhone, in front and connected to the dev server.

**B. The lead (before the 1.6 build).** A review pack (a Claude Doc): each plan's title, sentence and days, each day's title and passages, with an Approve / Change / Question choice on every row. The day titles are copy, so the readers review them too.

**C. The pictures (the owner, any time).** Generate the seven paintings from the prompts of step 6 and put them in `Images/Reading-plans/`. The agent sizes them and wires them in.

**D. Production (on the owner's word).** The migration, the files, the deploys, the site's upload, then the 1.6 build only on the owner's own words.

## Steps

### 0. Baseline

Before changing anything, run Part A (lint, typecheck, the Deno suites for `read-plan`, `read-bible-audio` and `_shared/plans`, the five `reading-plans` suites, `ai-permission`, the export's tests, PGlite with its negative variants) and write the counts down.

### 1. The migration (after the owner's yes)

- `reading_plans` gains `kind` (`'calendar'` for the fifteen, `'topical'`, not null). The checks become per kind:
  - a calendar plan keeps today's arrangements, spans and day counts;
  - a topical plan is `arrangement 'topical'`, `span 'days'` and `total_days` between 3 and 40.
- The thirty rows are added with `on conflict do update`, like the fifteen.
- `plan_bookmarks`:
  - `user_id` (the requesting user's, references `users_profile` on delete cascade), `plan_id` (references `reading_plans`), `created_at`, primary key `(user_id, plan_id)`;
  - row level security with `USING` and `WITH CHECK` for the owner;
  - grants of select, insert and delete only.
- The open-plan trigger and the one-open-per-plan index are unchanged: they already count every plan.
- `rls_selftest.sql`:
  - a bookmark is the owner's alone; another account sees and changes nothing;
  - a topical row passes its checks, and a calendar row with a topical count fails;
  - the three-plan limit counts a topical journey;
  - a bookmark goes with its account.
- PGlite: both settings of the dashboard option, every migration twice, and broken variants that drop each new guard. The self-test's `service_role` reads count only `selftest_` fixtures (`testing-and-release.md`).

### 2. The plans' files

- **The format** is the fifteen's, with these changes:
  - `kind: "topical"`, `title`, `sentence`, `group` (`feelings`, `life`, `faith`, `books`, `seasons`) and `season` (`advent`, `christmas`, `new_year`, `lent`, `holy_week`, `easter` or null);
  - each day has `day`, `title` and `readings`, and no calendar fields. `PlanDay` becomes a union of the calendar day and the topical day, or gains a nullable `title` and null calendar fields; the review picks the smaller change.
- **`_shared/plans/load.ts` checks a topical file:**
  - days 1 to `total_days`, each once;
  - one to three readings a day, each in `BIBLE_BOOKS` with its chapter;
  - a range inside its chapter, and no footnote-only verse alone;
  - a day title of 1 to 40 characters.

  The catalog in all three places gains the thirty, kept equal by `reading-plans/run.cjs`.
- **The drafting rules for the agent:**
  - references only, chosen for the plan's topic, read in order;
  - about 10 minutes of reading a day, measured with the BSB file by a script: about 1,500 words at most;
  - each day's title in plain speech that a nine-year-old understands ("Pastoral Tone Rules", "Plain speech");
  - nothing that promises an outcome ("God will heal you"), and no verse chosen to scare.

  A script measures every day over `complete.simple.json` and prints counts only.

### 3. The calendar and the repository

- `utils/planCalendar.ts`: every function takes the plan's kind. A topical plan's `dayOn` is `daysBetween(startsOn, date) + 1`, before the start or after the last day as for the fifteen; `isStartDate` is always true; `nextStartDate` is today. The suite `reading-plans/calendar.cjs` adds the topical cases, and the fifteen's cases stay exactly as they are.
- `utils/planName.ts`: a topical plan is named by its title.
- `utils/planProgress.ts`: the finish's totals for a topical plan are its days and readings.
- `readingRepository.ts` gains `readBookmarks`, `setBookmark(planId, saved)` (the phone first, queued under `bookmark:{planId}`) and the bookmark's removal on a start. `readingRemote.ts` reads `plan_bookmarks` with an explicit column list. Local schema version 11 (after 43b's 10) adds `plan_bookmarks` (no words: a plan id and a time).

### 4. The screens

- **The Bible home**, under "Your reading plans": "Find a plan" and its shelves (Decision 6), as a `components/reading/PlanShelf.tsx` of `PlanCard`s. A shelf reads as "Short plans, list" with each card "Worry and peace, 7 days".
- **`ReadingPlanFind`**: the chips (All, For what you carry, Your life, Faith, By book, Seasons, The whole Bible), then a list of plan rows (`JourneyRow`'s look: the square, the title, "7 days"). It works offline from the kept catalog; the files load only when a plan opens.
- **`ReadingPlanPreview`** (Decision 7). Offline with the file not kept, it shows "Connect to the internet to load this plan." and "Try again". "Start this plan" starts the journey (`startReadingJourney`, kind topical, `starts_on` today) and replaces the page with the plan's show page.
- **The plan's show page, its day, the hero and Today's card** show a topical plan with its title. A day shows its own title above its readings in place of the calendar's.
- **The invitation** (Decision 9).
- **Navigation Map:** `ReadingPlanFind: undefined` and `ReadingPlanPreview: { planId: string }`; analytics sees their names alone.
- **The export and the deletion:** `planBookmarks` in `journal.json` (schema version 9) and a line per saved plan in `journal.md`; `delete-account`'s table list gains `plan_bookmarks`. Deno tests for both.

### 5. Tests

- `reading-plans/app.cjs`, `finish.cjs` and `listen.cjs` gain the topical cases:
  - a short plan's days, ticks, finish and listening;
  - a bookmark saved offline then sent;
  - a start that removes the bookmark;
  - the three-plan limit with a short plan;
  - the shelves' seasons on fixed dates (2027-12-03 shows Advent, 2027-03-22 shows Holy Week, 2027-07-01 shows no season);
  - no event names a plan.
- The breakages, each caught:
  - a topical plan read by the calendar;
  - the season window from a fixed Easter;
  - a bookmark sent before its write on the phone;
  - the start keeping the bookmark;
  - the event carrying the plan id;
  - the shelf showing a count of readers;
  - `load.ts` taking a day with four readings.

### 6. The pictures (prompts for the owner)

Seven paintings, 16:9 (1290 × 726), in the hero's painterly style: soft light, warm plum and rose, no people's faces, no text, no animals, no cross. The light sits in the upper half and the lower third is calm for the words.
1. Feelings: a window seat at dawn, a folded blanket and a cup.
2. Life: a kitchen table with two chairs and bread.
3. Faith: an open path through a meadow toward morning light.
4. Books: an old open book on a wooden desk by a window.
5. Advent and Christmas: a single candle in a window on a winter evening.
6. Lent and Easter: an olive grove at first light with an empty garden path.
7. New year: a sunrise over a calm lake.

The agent makes the 16:9 banners and the square crops with the script used for the reading pictures (`gracehush-tools/reading-pictures/make_reading.py`).

### 7. Copy (for the owner's approval)

`copy.reading.find`:
- `title` "Find a plan"
- the shelf names: "This season", "Short plans", "For what you carry", "Your life", "Faith", "By book", "The whole Bible", "Saved for later", "Finished"
- `seeAll` "See all"
- `days(n)` "7 days"
- `minutes` "about 10 minutes a day"
- `start` "Start this plan"
- `save` "Save for later" and `saved` "Saved"
- `limit` "You can follow up to three plans at a time."
- `offline` "Connect to the internet to load this plan."

The invitation:
- `inviteTitle` "Begin with a few minutes a day"
- `inviteBody` "Short plans on what you carry, or the whole Bible at your pace."
- `findPlan` "Find a plan"

The thirty titles, sentences and day titles are in the plans' files and go through the review pack, not `copy.ts`.

### 8. The privacy policy and the site

"Your reading plans" in `docs/privacy-policy.md` gains: the plans you save for later (which plan and when). The analytics list gains that a started plan may be a short plan, never which one. Rebuild the site.

## Verification

- Part A in full:
  - lint and typecheck with 0 warnings;
  - the Deno suites, lint and fmt (at 120);
  - the reading-plans suites, `ai-permission`, export and deletion;
  - PGlite with the negative variants;
  - the breakages all caught;
  - the bundle export.
- The day-length script over all thirty files, with 0 days over the limit.

## Phone walk-through

Before B0:
- `npx expo start -c --dev-client` and a force-quit: the step adds files and pictures.
- The owner's development account.
- It costs nothing new, unless the owner listens (Text-to-Speech, once per reading).
- GraceHush stays open and in front.

- **B0.** **Do:** open the Bible tab. **Expect:** signed in; schema version 11; the catalog of 45 plans. **Read:** a probe of the database version and the catalog length.
- **B1.** **Do:** scroll to "Find a plan". **Expect:** the shelves in Decision 6's order. In December, "This season" shows Advent, Christmas and New year. **Read:** the rendered shelf names and the season keys from the inspector.
- **B2.** **Do:** open "Worry and peace". **Expect:** the page with seven days and their titles, from the file `read-plan` sent. **Read:** the kept file's `kind` and day count, and the rendered day titles.
- **B3.** **Do:** tap "Save for later". **Expect:** a row in `plan_bookmarks` for the account; the "Saved for later" shelf shows it. **Read:** the owner runs one select (the agent pastes it), and a probe of the shelf.
- **B4.** **Do:** tap "Start this plan". **Expect:** a journey with today as day 1; the bookmark gone on the phone and on the server; the show page open. **Read:** the journey's `starts_on` and `dayOn(today)`, the bookmark count, and the route.
- **B5.** **Do:** open day 1, then tap the play disc. **Expect:** the readings heard and ticked at their end, as for the fifteen. **Read:** the player's state and the ticks.
- **B6.** **Do:** stop the plan (the plan's page, "Stop this plan"). **Expect:** the journey gone on the phone and the server; the invitation or the next lead in the hero. **Read:** the journeys' count. This puts the account back as it was.

Not verified on this phone: a season's window on another date (the suite covers it), and a short plan's finish (the suite covers it; finishing needs seven days).

## AGENTS.md updates

- `docs/rules/data-and-sync.md`, Reading Plan Data Rules: the two kinds of plan, the topical calendar, bookmarks and their queue key, the finish's totals per kind.
- `docs/rules/database.md`: `reading_plans.kind` and its per-kind checks, `plan_bookmarks` and its policy.
- `docs/rules/screens.md`, 12 and 12b: the shelves, Find, the plan's page and the invitation's new words.
- `docs/rules/privacy-and-analytics.md`: `reading_plan_started`'s new values, never the plan.
- `docs/architecture-tree.md`: the new files. The history goes to `docs/build-log.md`.
