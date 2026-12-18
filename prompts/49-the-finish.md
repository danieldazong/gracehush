# 49 · The finish: a journey completed (release 1.4)

Read AGENTS.md first and follow it strictly.

The fifth of the lead's six reading-plan prompts (the list is at the top of prompt 45). Draft 10 shows the moment a person finishes the Bible: "What a beautiful journey.", the next journey and its date, "Your journey at a glance" with three totals, "View previous journey" and "Pause my participation". Prompt 45 marks a journey finished and says simply "You’ve read the whole plan."; this step makes the moment worthy of it. It ships beside prompt 46 in 1.4, before the first people can finish: a six-month plan started on January 1 ends on June 30.

It needs no migration and no Edge Function: an app build only.

Status: draft, written 2026-12-17 on the owner's instruction "Go with all your recommendations and write the prompts". Before "Implement", it waits on prompt 45 being built, the owner's yes to the copy, and one painted picture (step 4; the build does not wait for it).

## What is there today

| What | Where |
| --- | --- |
| A journey's `finished_at`, set when every day is complete; a finished plan's days open read-only | Prompt 45: `reading_journeys`, `readingRepository.finishJourney`, `ReadingDayScreen` |
| "You’ve read the whole plan." and "Start another plan" on the hero; "Complete" on the plan's row | Prompt 45: `BibleScreen`, `ReadingCard` |
| The wizard's start step (today or the beginning) | Prompt 45: `ReadingPlanStartScreen` |
| A member's posts in a group | Prompt 47: `reading_group_posts` |

## Goal

When the last day of a plan is read, the Bible tab and Today show a quiet celebration: what the person has done, in true numbers, and the way to the next journey. Earlier journeys stay, to look back on.

## Decisions

1. **Where and when.** The celebration replaces the plan's hero on the Bible tab while the plan is the lead, and replaces Today's reading card from the moment the plan finishes until the person closes it or begins the next journey. It shows once on Today and stays on the plan's own screen.
2. **The words** (draft 10, kept where true): "What a beautiful journey." and "You’ve read the whole Bible." (every one of the fifteen plans covers all of it), then "From {start date} to {finish date}." The drafts' "The reading cycle is complete, but the community continues" is said only to a member of a group (Decision 4).
3. **"Your journey at a glance": three true numbers**, never invented ones: the days read (the plan's days: 181, 365, 730, 1,095 or 1,460), "66 books" and "1,189 chapters". For a journey read with a group, the third is the person's own posts in that group: "Thoughts shared". The drafts' "Reflections shared" is not used: in GraceHush a reflection is the devotional.
4. **The next journey.**
   - **Alone**: "Begin the next journey" opens the wizard's start step for the same plan (today, or at the beginning with its date), and "Choose another plan" opens the wizard. Nothing starts without the person's tap.
   - **With a group**: the person stays in the group, so their next journey on the group's plan starts at once, from today's day with the group, and the card says "You’re already part of it." with "Open the group" (draft 10). They can stop it like any plan.
5. **Earlier journeys.** "View earlier journeys" lists every finished journey: its plan, its dates and its days read; each opens its plan's screen, read-only.
6. **No pause.** Draft 10's "Pause my participation" is not built: the calendar never stops, a reminder can be switched off, and a group can be muted or left.
7. **Gentle**: a slow fade-in, still under Reduce Motion; no confetti, no sound, no haptic.
8. **Analytics**: `reading_plan_finished` with `{ arrangement, span }`. A finished plan says nothing about which chapters anyone read on which day.
9. **Free on every plan.**

Ask-first items: the copy and the picture. No migration, no Edge Function, no dependency, no native change. A store build only on the owner's own instruction.

## Out of scope

- Sharing the milestone as a picture (a later step, with the word card's share).
- Certificates, badges, streaks, or any total that is not a fact.
- Pausing a plan.

## Steps

### 0. Baseline

`git status`, `git log -1` (prompt 45 built); every gate with the counts; read prompt 45's screens and repository; write the new tests first.

### 1. The data

1. `readingRepository` gains `finishedJourneys()` and `nextStart(journey)` (from `planCalendar`).
2. `src/utils/journeyGlance.ts` (pure): the three numbers of Decision 3 from the plan and, for a group, the person's own post count (read through prompt 47's repository).
3. `readingStore` keeps, per journey, whether its celebration on Today was closed (ids and booleans only).
4. For a group journey that finishes, `finishJourney` also starts the next journey on the group's plan from today, linked to the group (offline-safe, through the reading change queue).

### 2. The screens

1. **`src/components/reading/FinishCard.tsx`** (draft 10): the picture, the words of Decision 2, the next journey's part (Decision 4), "Your journey at a glance" with the three numbers, and "View earlier journeys". Used by the Bible tab's hero, Today (in place of `ReadingCard`, with a close button) and the plan's screen.
2. **`ReadingHistoryScreen`** (pushed, `ReadingHistory: undefined`): the earlier journeys.
3. **Accessibility**: the card reads as one heading with its words, then each number with its label ("365 days read"); the close button reads "Close".

### 3. Copy (`src/constants/copy.ts`, for the owner's approval)

"What a beautiful journey."; "You’ve read the whole Bible."; `From ${start} to ${finish}.`; "The reading cycle is complete, but your group reads on."; "You’re already part of it."; "Open the group"; "Begin the next journey"; "Choose another plan"; "Your journey at a glance"; `${days} days read`; "66 books"; "1,189 chapters"; `${count} thoughts shared`; "View earlier journeys"; "Earlier journeys"; "Close".

### 4. The picture (the owner generates it; the build does not wait)

`reading-finish`, in prompt 45's style block for scenes without people: "Early sunlight breaking over a wide valley at dawn, layered hills and a quiet river, a few birds far off, warm golden light spreading from the horizon." Resized and exported as prompt 45 step 10 says; until it comes, the card uses `reading-pace-6-months`.

### 5. Analytics

`reading_plan_finished` (Decision 8), with its test in `supabase/tests/analytics/run.cjs`. The privacy policy's event list gains it (the owner rebuilds the site).

## Verification

Part A: every gate with the counts; `journeyGlance` and the next start tested without a device (a one-year plan, a six-month plan's second run, a multi-year plan's next year one, a group's journey); breakages each caught by a named test: a number not from the plan; the next journey started alone without a tap; a group's next journey not started; the celebration shown again on Today after closing; the event with a property beyond the two.

## Phone walk-through

Before B0:
- **Restart**: new files, so the dev server with `-c` and a force-quit. No new build.
- **Test data** (with the owner's yes): the agent marks every day of a test journey read through the app's own handlers (a six-month plan, to keep it short), and removes the journey at the end; a group journey for B4 only if prompt 47 is built.
- **Cost**: nothing new.

B0. Starting state.
- **Do:** open the development build, signed in.
- **Expect:** the test plan on the Bible tab with one day left.
- **Read:** the journey's days complete equal its days minus one.

B1. The last day.
- **Do:** open the last day and tap "Mark as complete".
- **Expect:** the celebration on the plan's screen and the Bible tab.
- **Read:** `finished_at` on the phone and the server; the three numbers (181, 66, 1,189).

B2. Today.
- **Do:** go to Today, then close the card.
- **Expect:** the celebration in place of the reading card; after closing, it does not come back.
- **Read:** the card's place; the store's closed flag.

B3. The next journey.
- **Do:** on the Bible tab, tap "Begin the next journey", then "Start at the beginning".
- **Expect:** a new journey of the same plan that begins on its next start date.
- **Read:** the new journey's `starts_on`.

B4. Earlier journeys.
- **Do:** tap "View earlier journeys", then the finished one.
- **Expect:** the list, and the plan's screen read-only.
- **Read:** the list's journeys; no change possible on a tick.

Not verified on the phone: a group's finish (tests, unless prompt 47 is built); Android.

## AGENTS.md updates

None in the core. In `docs/rules/`: **`screens.md`** (12b: the finish, the earlier journeys, no pause); **`privacy-and-analytics.md`** (the event); **`ui-and-design.md`** (the picture); **`navigation.md`** (`ReadingHistory`); `docs/architecture-tree.md` and `docs/build-log.md`.
