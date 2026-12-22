# 59 · Milestones and a gentle count of the year (release 1.8)

Read AGENTS.md first and follow it strictly.

The last of the nine prompts from the Bible.com comparison, in the Bible tab (the frame, item 9, in prompt 51). Bible.com counts streaks ("you’ve read 12 days in a row") and gives badges, and a broken streak is the moment many people feel they failed and leave. GraceHush does better for people carrying weight:
- it counts the days a person spent with the Bible this year, never in a row;
- a number only ever goes up;
- it marks a few true milestones quietly, in place, with no badge wall, no push and no comparison with anyone.

As the copy rules already say: "5 days of reflection", never "You broke your streak."

Status: draft, written 2026-12-21 on the owner's instruction (prompt 51). It has not been reviewed; the owner asks for the review pass before "Implement it". After that it waits on:
- the owner's yes to the migration (step 1);
- the copy (step 5) and the privacy policy's words (step 6).

## What is there today

| What | Where |
| --- | --- |
| Ticks of reading plans, on the phone first and on the server, by day and position | `reading_progress`, `data/readingRepository.ts` |
| A finished plan, with its true totals and Earlier journeys (prompt 49) | `FinishCard.tsx`, `ReadingHistoryScreen.tsx`, `utils/planProgress.ts` |
| Reading a chapter in the Bible tab creates nothing on the server and counts against nothing | `docs/rules/screens.md`, 12 |
| The verse of the day heard (51), the guided prayer heard (58) | `samplePlayer`, the prayer's player |
| Today's week strip says "5 days of reflection" in its spoken sentence; the copy rule against streak guilt | `docs/rules/data-and-sync.md` ("days of reflection"), `docs/rules/ui-and-design.md` (Copy & Tone Rules) |
| The phone's calendar day | `utils/zonedTime.ts` |

## Goal

The Bible home shows, near its end, a calm line ("41 days with the Bible this year") and, when one is reached, a quiet milestone card ("You’ve spent 30 days with the Bible this year."), shown once and closed with a tap. Nothing ever says what was missed.

## Decisions

1. **A day with the Bible.** A calendar day (the phone's) on which the person did at least one of these:
   - ticked a plan reading (by hand or by listening);
   - kept a chapter open in the reader for 60 seconds;
   - heard the verse of the day to its end;
   - heard the guided prayer to its end.

   Only the date is recorded, never what was read.
2. **Kept on the phone first, then the server.** A local table of dates (schema version 14, after prompt 53's 13) and a server table `bible_days` (`user_id`, `day` as a date, primary key both), so the count survives a new phone. The day is queued like a tick (`bible_day:{date}`): one row per date and one write a day at most. No words, no book, no chapter. The first time it runs, the days of the plan ticks already on the account (each tick's `read_at`, as a date on the phone's clock) are added, so the count starts true.
3. **The count.** "41 days with the Bible this year", where the year is the calendar year on the phone. It shows from the first day and only goes up. On January 1 it starts again at that day: the line reads "Your first day with the Bible this year" until there are two. It is never "in a row", never a streak, never "you missed", and never a comparison.
4. **Milestones** (a short list, each shown once, in place):
   - **Days this year:** 7, 30, 100, 200, 365. "You’ve spent 30 days with the Bible this year."
   - **Plans:** the first plan finished, then the fifth. The finish card (prompt 49) already celebrates each plan, so this is only the count: "You’ve finished five reading plans."
   - **The New Testament and the whole Bible** read through plans: every chapter of the testament ticked in any plans, worked out from the plan files on the phone. "You’ve read the whole New Testament."

   A milestone card sits where the count is, with a soft painted corner (the hero painting's crop), the words and "Close". It never pushes a notification, never plays a sound and never asks to share. Closing it records that it was seen, on the phone (an AsyncStorage key per milestone, through `safeStorage`: ids only).
5. **Where.** The Bible home, after "Browse the Bible" (the frame, item 9). A row: a small leaf icon in a blush circle and the count; a tap opens a short sheet with the year's milestones reached ("This year" and their dates) and one line: "Every day you spend with the Bible counts. There’s no such thing as behind." Nothing on Today.
6. **Heavy moments are never counted against.** This counts reading, never reflections. It does not change Today's "days of reflection" in any way.
7. **No event per day.** One event, `bible_milestone_reached { kind: "days" | "plans" | "testament" }`, sent once per milestone, with no number of days and no date. This changes the analytics rule on purpose: the privacy policy says so.
8. **The export and the deletion.** The export holds the dates (`bibleDays`, schema version 14, after prompt 57's 13). They go with the account.

## Out of scope

- Streaks, badges to collect, levels, leaderboards, shared milestones (friends see a finished plan only through 57's choice), push reminders about a count, minutes counted.

## What you do yourself (step by step)

**Before the implementation: nothing.**

**A. After the implementation (about 10 minutes).**
1. The migration on development (paste, Run: "Success. No rows returned").
2. The self-test (paste `supabase/selftest.sql`, Run: every check passed).
3. `node $HOME/Downloads/GraceHush-tools/owner-deploy-59.cjs` deploys `export-data` and `delete-account` and generates the types. Reply with "ALL STEPS OK".

**B. Production (on the owner's word):** the migration, the deploys, the site, and the build only on the owner's own words.

## Steps

### 0. Baseline

Run Part A first (`reading-plans`, `listen`, `finish`, `analytics`, export and deletion, PGlite) and write the counts down.

### 1. The migration (after the owner's yes)

- **`bible_days`:**
  - `user_id` defaults to the requesting user, with the cascade;
  - `day` as a date, not more than one day after the server's UTC date (a phone ahead in UTC+14);
  - primary key `(user_id, day)`;
  - row level security with `USING` and `WITH CHECK`;
  - grants of select and insert only.
- **`rls_selftest.sql`:** the owner's alone; no future dates past the margin; the cascade.
- **PGlite** with variants: no `WITH CHECK`, no date check, an update allowed.

### 2. The app

- **`db/schema.ts` version 14:** `bible_days` on the phone.
- **`data/bibleDaysRepository.ts`:** `markBibleDay()` (once a day; a call on a day already marked does nothing), `countThisYear()`, `readMilestones()`. The engine sends due days with the reading changes, never held for the AI permission.
- **The four sources call `markBibleDay`:**
  - `setReadingRead` on a tick;
  - the reader after 60 seconds on one chapter (a timer that pauses in the background);
  - the verse's player at its end;
  - the prayer's player at its end.
- **`utils/milestones.ts`** (pure): the list of Decision 4 from the dates, the finished journeys and the plan files kept on the phone; a testament read through when every chapter of it is ticked in some plan.
- **`components/bible/YearCountRow.tsx`, `MilestoneCard.tsx`** and the sheet. Placed on `BibleScreen`.
- **The event** in `analyticsPolicy.ts`, sent once per milestone.

### 3. Tests

`supabase/tests/reading-plans/milestones.cjs` covers:
- the four sources each mark once a day;
- 59 seconds marks nothing;
- the count on fixed dates across a new year;
- each milestone once;
- a closed card never shows again;
- a testament from ticks across two plans;
- the count's words never "in a row";
- the event's fields.

Breakages, each caught:
- a consecutive-days count;
- a day marked twice;
- the reader's timer counting in the background;
- a milestone shown twice;
- the event carrying the number;
- a chapter written to `bible_days`.

### 4. The export and the deletion

`bibleDays` in `journal.json` (schema version 14), and a line in `journal.md` ("Days with the Bible: 41 in 2026"). The deletion's table list gains `bible_days`. Deno tests for both.

### 5. Copy (for the owner's approval)

`copy.bible.year`:
- `count(n)` "41 days with the Bible this year", `first` "Your first day with the Bible this year"
- `days(n)` "You’ve spent 30 days with the Bible this year."
- `plans(n)` "You’ve finished five reading plans.", `firstPlan` "You’ve finished your first reading plan."
- `newTestament` "You’ve read the whole New Testament.", `wholeBible` "You’ve read the whole Bible."
- `sheetTitle` "This year"
- `sheetLine` "Every day you spend with the Bible counts. There’s no such thing as behind."
- `close` "Close"

### 6. The privacy policy and the site

The days you spend with the Bible: the date only, never what you read; on your phone and our server; in your export; removed with your account. The milestone event. Rebuild the site.

## Verification

- Part A in full, the breakages and the bundle export.
- On development: a tick marks today once, and the count shows it.

## Phone walk-through

Before B0:
- `npx expo start -c --dev-client` and a force-quit.
- The owner's account.
- It costs nothing.
- GraceHush stays open and in front.

- **B0.** **Do:** open the Bible tab. **Expect:** the count row with this year's days (the plan ticks already on the account counted in, Decision 2). **Read:** `countThisYear()` and the rendered line.
- **B1.** **Do:** open a chapter and stay 65 seconds. **Expect:** today marked once (if it was not), a row in `bible_days`. **Read:** the local and server rows for today.
- **B2.** **Do:** tap the count row. **Expect:** the sheet with this year's milestones and the line. **Read:** the rendered sheet.
- **B3.** **Do:** nothing. The agent shows a milestone card through a dev probe that sets the count's source to 30 days on the phone only, then puts it back. **Expect:** the card's words, then "Close" records it seen. **Read:** the rendered card and the stored key.

Not verified on this phone: the new year's turn (the suite's clock covers it).

## AGENTS.md updates

- `docs/rules/data-and-sync.md`: "Days with the Bible" (the four sources, dates only, the queue key, never a streak).
- `docs/rules/database.md`: `bible_days`.
- `docs/rules/ui-and-design.md`, Copy & Tone: the count's words and the milestones, never a streak.
- `docs/rules/privacy-and-analytics.md`: `bible_milestone_reached`.
- `docs/rules/screens.md`, 12: the row, the card and the sheet.
- `docs/architecture-tree.md`. The history goes to `docs/build-log.md`.
