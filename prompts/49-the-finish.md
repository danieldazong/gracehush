# 49 · The finish: a journey completed (release 1.4)

Read AGENTS.md first and follow it strictly.

The fifth of the lead's six reading-plan prompts (the list is at the top of prompt 45). The lead's draft `10-journey-complete.png` (in the `screens/` folder of the lead's Bible-in-a-year material; the agent's memory says where that is on this machine; the drafts never go in the repository) shows the moment on the home screen:
- a plum card over a sunrise painting (a cross on a rock in it): "What a beautiful journey." and "You’ve completed your journey through the Bible.", then a line for a group's members;
- "Your next Bible journey begins January 1, 2028." with "You’re already part of it." and "View next journey";
- "Your journey at a glance": three tiles, each an icon in a circle, a number and its label (730 days completed, 66 books read, 284 reflections shared);
- "View previous journey" and "Pause my participation".

Prompt 45 marks a journey finished and says only "You’ve read the whole plan." with "Start another plan". This step makes the moment worthy of it. It ships with prompt 46 in 1.4, before anyone can finish: a six-month plan started on January 1 ends on June 30.

This step needs no migration, no Edge Function, no new key and no dependency: an app build, one painted picture and two sentences in the privacy policy.

Status: draft, written 2026-12-17 on the owner's instruction "Go with all your recommendations and write the prompts", and reviewed on 2026-12-18 against prompts 45 and 46 as built and the Bible tab's redesign of 2026-12-18 (see "What the review changed"). It can be implemented now. After that, it waits on:
- the owner's yes to the copy (step 6) and to the privacy policy's new words (step 7), then the site's upload;
- the owner's painting (step 5); the build does not wait for it;
- the owner's yes to the walk-through's test data.

## What the review changed (2026-12-18)

1. **A group's finish moved to prompt 47** (its Decision 21). This prompt ships in 1.4, before groups (1.5), so nothing here reads a group, a post or `group_id`. The draft's community line, "Thoughts shared", "You’re already part of it." and "Open the group" went with it.
2. **The card is built on the redesign of 2026-12-18.** It has the hero's three looks: the Bible home's plum-deep `ReadingHeroFrame`, Today's white card and a plan's blush card. It uses `HeroPill` and `FadeIn`.
3. **The real names.** The finish is decided by the private `finishIfComplete` in `readingRepository.ts`, reached from `setReadingRead` and `completeReadingDay`; there is no `finishJourney`. No new repository function is needed: `readJourneys` already holds the finished journeys, and `nextStartDate` is in `utils/planCalendar.ts`.
4. **The event changes a rule on purpose.** `reading_plan_finished { arrangement, span }` takes "a plan finished" out of the list of things nothing is sent about (`privacy-and-analytics.md`). Only the phone that finishes sends it, never a refresh or another phone, and the privacy policy says so.
5. **The picture.**
   - No birds (the rule is no animals) and no cross.
   - 16:9 like the hero, at 1290 by 726, with the light in the upper half and a calm lower third for the words.
   - Until it comes, the card uses the hero painting, not a 384 square stretched three times.
   - Its source and asset paths are named.
6. **Four gaps in the code as built:**
   - the reminder goes silent when the plan it follows finishes, even with another plan running;
   - opening a finished plan's screen, or one of its days, makes it the lead again;
   - "Stop this plan" on a finished plan would take its history away under the wrong name;
   - "Your reading plans" mixes finished plans with running ones.

   Also, the lead's fallback could bring back an old plan's celebration after the newest is removed.
7. **Next journey and earlier journeys.** "Begin the next journey" opens the wizard's last step with the plan chosen, through a new route param. The earlier journeys are a pushed screen.
8. **The numbers come from the data:** the days from the plan, and the books and chapters from the book list (66 and 1,189). None is typed.
9. **"What you do yourself"** lists the owner's part step by step. The walk-through can run in December: its test plan starts on January 1, 2026.

## What is there today

| What | Where |
| --- | --- |
| A journey's `finished_at`, set once on the phone when every day of the plan is complete (by a tick, "Mark as complete" or a reading heard to its end) and queued for the server. A finished plan takes no tick | `data/readingRepository.ts` (`setReadingRead`, `completeReadingDay`, the private `finishIfComplete`), `readingChanges.enqueueFinish` |
| The hero's "finished" state, "You’ve read the whole plan." with "Start another plan", on the Bible home, Today and a plan's today card | `hooks/useReadingPlans.ts` (`heroStateOf`), `components/reading/ReadingHeroCard.tsx` |
| The lead: the store's `leadJourneyId`. It is set when a plan's screen or one of its days opens (a finished plan's too) and when the wizard starts a plan. With none named, the newest unfinished plan, then the newest of all | `store/readingStore.ts`, `useReadingPlans` |
| The daily reminder follows the lead only and plans nothing for a finished plan, so it falls silent when the lead finishes | `services/readingReminder.ts` (`wanted`), `utils/readingReminder.ts` (`planReadingReminders`) |
| "Your reading plans" lists every journey, a finished one with "Complete" | `screens/bible/BibleScreen.tsx`, `components/reading/JourneyRow.tsx`, `utils/planName.ts` (`planReadLine`) |
| The wizard: the pace, the order, then when to begin (today, or the next start date). A running plan cannot be chosen. The route is `ReadingPlanStart: undefined` | `screens/reading/ReadingPlanStartScreen.tsx`, `utils/planCalendar.ts` (`nextStartDate`, `isStartDate`, `firstReadingDayFrom`) |
| "Stop this plan": the journey and its ticks leave the phone at once, and the server when the stop is sent. The server allows the same plan again once it is finished (`reading_journeys_one_open_per_plan` covers unfinished rows only) | `ReadingPlanScreen`, `stopReadingJourney`, prompt 45's migration |
| The pictures: `readingPictures` (12 keys), drawn by `ReadingPicture`. The hero frame always draws `hero` | `constants/images.ts`, `components/reading/ReadingPicture.tsx`, `components/reading/ReadingHeroFrame.tsx` |
| The events `reading_plan_started` (from the wizard) and `reading_day_completed {}` (from the hook and the reading player); 27 names in the policy | `services/analyticsPolicy.ts`, `useReadingDay`, `services/readingPlayer.ts` (`tickOnPhone`) |
| Dates as "January 1, 2026"; a gentle fade that honours Reduce Motion; the book list with each book's chapters | `utils/format.ts` (`formatCalendarDate`), `components/FadeIn.tsx`, `constants/bibleBooks.ts` (`BIBLE_BOOKS`) |

## Goal

When the last day of a plan is read, the Bible tab and Today show a quiet celebration: what the person has done, in true numbers, and the way to the next journey. Finished journeys stay to look back on, apart from the plans that run.

## Decisions

1. **Where and when.**
   - **The Bible home:** the celebration is the hero while the finished plan is the lead. It goes when the person opens another plan or begins the next journey, because either one becomes the lead.
   - **Today:** the celebration takes the reading card's place from the moment the plan finishes until the person closes it. Once it is closed, Today's card follows the newest running plan, or is not drawn.
   - **The plan's own screen:** a finished plan always shows the celebration in place of its today card.
   - **Every phone:** it shows on the phone that finishes, and on the account's other phones once the refresh brings `finished_at` (they send no event; Decision 9).
2. **The words** (draft 10, kept where true):
   - "What a beautiful journey."
   - "You’ve read the whole Bible.": each of the fifteen plans covers all of it, as prompt 45's checks prove.
   - "From {start} to {finish}.": the journey's `starts_on` and its `finished_at` on the phone's calendar, as "January 1, 2026".
3. **"Your journey at a glance": three true numbers,** laid out as the draft's three tiles (a small icon in a blush circle, the number, its label):
   - the plan's days, "days read": 181, 365, 730, 1,095 or 1,460, from `plan.totalDays`;
   - 66 "books", from `BIBLE_BOOKS`;
   - 1,189 "chapters", also from `BIBLE_BOOKS`.

   Numbers have a thousands comma. The draft's "Reflections shared" is not used: in GraceHush a reflection is the devotional, and no plan counts them.
4. **The next journey.** Nothing starts without a tap.
   - **"Begin the next journey"** opens the wizard's last step ("when to begin") with the same plan chosen. It shows while no journey of that plan runs and fewer than three plans run.
   - **"Choose another plan"** opens the wizard at its first step. It shows while fewer than three plans run.
   - **With three plans running,** the existing "You can follow up to three plans at a time." stands in their place.
5. **Earlier journeys.**
   - "Your reading plans" lists only the running plans. While any journey is finished, an "Earlier journeys" row ends the list, and the celebration has "View earlier journeys".
   - The pushed screen "Earlier journeys" lists every finished journey, the latest finish first: its order's picture, its name, its dates and its days read. Each opens its plan's screen.
   - Opening a finished journey (its screen or one of its days) never makes it the lead.
6. **A finished journey's screen.**
   - The celebration's plan look takes the place of the today card, and there is no reminder row (the reminder never names a finished plan).
   - "Stop this plan" becomes "Remove this journey", with its own sheet. The journey and its ticks leave as a stopped plan's do, through the same `stopReadingJourney`.
7. **The lead and the reminder.**
   - The store's named journey stays the lead while it is on the phone, finished or not.
   - With no journey named, the lead is the newest running plan, or none (the invitation): never an old finished one.
   - The reminder follows the lead while it runs. When the lead is finished or gone, it follows the newest running plan, and with no plan running there is no reminder.
8. **No pause.** Draft 10's "Pause my participation" is not built: the calendar never stops, the reminder can be switched off, and a plan can be stopped.
9. **Analytics:** `reading_plan_finished { arrangement, span }`, sent once, by the phone where the last day became complete (by a tick, "Mark as complete" or a reading heard to its end). A refresh or another phone never sends it. It names no day, date, book or plan id.
10. **Gentle.** The card fades in over 500 ms (`FadeIn`), and appears at once under Reduce Motion. There is no confetti, no sound and no haptic beyond the tick's own.
11. **Free on every plan, offline too:** everything here is on the phone.

Ask-first items:
- the copy and the privacy policy's words (the owner's yes);
- the painting (the owner's);
- the walk-through's test data.

There is no migration, no Edge Function, no dependency, no native change and no new key. A store build happens only on the owner's own instruction.

## Out of scope

- A group's finish (prompt 47, Decision 21).
- Sharing the milestone as a picture (a later step, with the word card's share).
- Certificates, badges, streaks, or any total that is not a fact.
- Pausing a plan.
- Android (after the App Store version).

## What you do yourself (step by step)

Nothing here needs a key, a secret, a dashboard setting or a deploy of a function. On 2026-12-18 the agent checked `.env.local` by its names only: nothing is missing, because the app reads no new value and nothing changes on the server.

1. **The copy.** Read the lines in step 6 and reply "yes", or say what to change.
2. **The painting.** The build does not wait for it.
   1. Open your image tool and set the shape to 16:9 (wide landscape), at least 2048 by 1152.
   2. Open `Images/Reading-plans/prompts.md` and copy the whole prompt under "reading-finish". It is the same text as step 5 here. Paste it as it is and make two or three.
   3. Check each one before saving:
      - no people, hands, animals or birds, even small and far away;
      - no writing;
      - no cross, dove, halo or church;
      - the sunrise and the end of the path in the middle of the picture;
      - the lower third calm and darker;
      - only plum, rose, amber and cream (nothing neon or cold blue).
   4. Save the best one in `Images/Reading-plans/` as `reading-finish.png` (or `reading-finish.jpg`). Other tries can stay there as `reading-finish-2.png` and so on.
   5. Tell the agent "the finish painting is in". It makes the app's copy and shows you the card.
3. **The privacy policy.** Read the new words in step 7 and reply "yes". Then put the site live:
   1. The agent runs `node docs/site/build.cjs "<today's date>"` and tells you that the `site` folder is ready.
   2. In the Cloudflare dashboard, open **Workers & Pages**, then the project **gracehush-site**.
   3. Click **Create deployment**. Drag the whole `site` folder onto the page, then click **Save and deploy**.
   4. When it says the deployment succeeded, tell the agent "deployed". The agent reads gracehush.com/privacy/ to check the new words.

   If the site has not been uploaded since prompts 45 and 46, this one upload carries their words too.
4. **The walk-through**, after the agent's checks pass:
   1. Reply "Go" to the test data in "Phone walk-through".
   2. Keep GraceHush open on the iPhone, in front and connected to the dev server.
   3. Press only what the agent asks. The two deletions at the end are yours to press.

Nothing else: no build, no store step and no setting.

## Steps

### 0. Baseline

1. **The tree.** Run `git status` and `git log -1`. The Bible tab's redesign of 2026-12-18 may still be uncommitted: build on it and never revert it.
2. **The gates.** Run every gate and note its counts: lint, typecheck, the export, and the Node suites listed in the last entry of `docs/build-log.md`.
3. **Read** `readingRepository.ts`, `useReadingPlans.ts`, `readingStore.ts`, `services/readingReminder.ts`, `services/readingPlayer.ts` (`tickOnPhone`), `ReadingHeroCard.tsx`, `ReadingHeroFrame.tsx`, `BibleScreen.tsx`, `ReadingCard.tsx`, `ReadingPlanScreen.tsx`, `ReadingDayScreen.tsx` and `ReadingPlanStartScreen.tsx`.
4. **Read the rules:**
   - `screens.md`, 12 and 12b;
   - `data-and-sync.md`, "Which plan leads";
   - `notifications.md`, "The reading reminder";
   - `privacy-and-analytics.md`, "Reading plans".
5. **Write the new checks first** in `supabase/tests/reading-plans/finish.cjs`. They run on the journal-data and notifications worlds, as `app.cjs` and `listen.cjs` do. Watch each one fail for the right reason.

### 1. The data

1. **The finish's return value.**
   - `finishIfComplete` returns `true` when this call set `finished_at`.
   - `setReadingRead` and `completeReadingDay` return `Promise<boolean>`: `true` only from that call, and `false` on every other path, the closed database included.
   - Nothing else in the repository changes.
2. **The event.** When that value is `true`, `reading_plan_finished { arrangement, span }` is sent, after `reading_day_completed {}`, by:
   - `setRead` and `completeDay` in `useReadingDay` (`hooks/useReadingPlans.ts`);
   - `tickOnPhone` (`services/readingPlayer.ts`).
3. **`journeyGlance(plan)`** in `utils/planProgress.ts` (pure) returns `{ days: plan.totalDays, books: BIBLE_BOOKS.length, chapters }`, where `chapters` is the sum of `BIBLE_BOOKS`' chapters. The card formats each with `toLocaleString("en-US")`.
4. **`runningLead(journeys, leadId)`** in `utils/planProgress.ts` (pure) returns the named journey when it runs, else the newest running one by `createdAt`, else `null`. The reminder's `wanted()` uses it over `readJourneys()`, and so does Today.
5. **`useReadingPlans`.**
   - The lead's fallback takes only a running plan (Decision 7).
   - The hook also returns `todayPlan: { view: JourneyView; finish: boolean } | null`:
     - the lead while it runs;
     - the lead with `finish: true` while it is finished and its finish is not closed;
     - otherwise `runningLead`'s view, or `null`.
6. **`readingStore`.**
   - It gains `closedFinishes: string[]` (journey ids, the latest 50) and `closeFinish(journeyId)`.
   - It is persisted. The merge keeps only strings and reads anything else as empty.
   - `forget()` clears it at sign-out.
7. **The lead on opening.** `ReadingPlanScreen` and `ReadingDayScreen` set the lead only once the journey is known to run (`view !== null && !view.finished`).

### 2. The finish card: `src/components/reading/FinishCard.tsx`

One component with three looks, as `ReadingHeroCard` has.

- **Props:**
  - `view` and `variant: "home" | "today" | "plan"`;
  - `again` and `another` (booleans: whether each action shows, from Decision 4). When neither shows, the card says "You can follow up to three plans at a time." (`copy.reading.home.threePlans`);
  - `onAgain` and `onAnother`;
  - `onEarlier?` and `onClose?`.
- **home** (the Bible tab's hero):
  - `ReadingHeroFrame` gains an optional `picture` prop (default `"hero"`); this look sets it to `"finish"`.
  - Inside the frame:
    - the title as a header (`text-headline text-white`);
    - "You’ve read the whole Bible." (`text-body text-white/80`);
    - the dates (`text-body-sm text-white/70`);
    - "Begin the next journey" as `HeroPill tone="dark"`;
    - "Choose another plan" as a 44-tall text button in `text-white/80`.
  - Under the frame, on the page: the glance as a white `card` with the three tiles, then "View earlier journeys" as a card row, like `JourneyRow`: a clock icon (`clock.arrow.circlepath` on iOS, `history` on Android), the words and the chevron.
- **today** (in place of Today's reading card): a white `card card--hero p-0`.
  - The `finish` painting (132 high, `shape="top"`).
  - The close button at the top right over the painting: a 44 target, drawn as a 32 circle in `bg-plum-deep/60` with a white `xmark` (`close` on Android).
  - The words:
    - the title in `text-section text-plum-deep`;
    - "You’ve read the whole Bible." in `text-body text-ink`;
    - the dates in `text-body-sm text-mauve`.
  - The actions: `HeroPill tone="light"`, then the text button.
  - The three tiles in a row with hairline separators.
  - "View earlier journeys" as the card's last row.
- **plan** (on a finished plan's screen): a blush card (`rounded-card bg-blush p-4`) with the words, the three tiles and the actions. It has no painting, no close button and no earlier-journeys row.
- **The tiles:** three equal columns. Each has:
  - a 36 blush circle (white on the blush card) with its icon: `calendar`, `books.vertical` or `book` on iOS, and `calendar_today`, `library_books` or `menu_book` on Android, through `Icon.tsx` (check that each name exists);
  - the number on one line, shrinking to fit;
  - its label (`text-body-sm text-mauve`).
- **Accessibility:**
  - The card's words are one element: "What a beautiful journey. You’ve read the whole Bible. From January 1, 2026 to June 30, 2026."
  - Each tile is one element ("181 days read").
  - Every action is a real button with a hint, and the close button reads "Close".
  - The painting is decorative.
  - The card holds up at 320 wide and at font scale 1.3.
- **Motion:** `FadeIn` with `duration={500}` and no rise, so the card fades in when it first appears. Under Reduce Motion it is there at once; `FadeIn` already does this.

### 3. The screens

1. **The Bible home (`BibleScreen.tsx`).**
   - While the lead is finished, the hero is `FinishCard variant="home"`.
   - "Your reading plans" lists only the running plans. While any journey is finished, an "Earlier journeys" row ends it, before the start button or the three-plans line (as now).
   - With nothing running and only finished journeys, the section holds the row and the start button.
   - The invitation shows when there is no lead.
2. **Today (`ReadingCard.tsx`).** It reads `todayPlan`:
   - `FinishCard variant="today"` while `finish`; Close calls `closeFinish`;
   - otherwise `ReadingHeroCard` for the plan;
   - otherwise nothing.
3. **A plan's screen (`ReadingPlanScreen.tsx`).** For a finished journey:
   - `FinishCard variant="plan"` in place of `ReadingHeroCard variant="plan"`;
   - no reminder row;
   - "Remove this journey" and its sheet in place of "Stop this plan" and its sheet.

   It sets the lead only for a running journey.
4. **A day's screen (`ReadingDayScreen.tsx`).** It sets the lead only for a running journey. A finished plan's day is already read-only.
5. **Earlier journeys (`src/screens/reading/ReadingHistoryScreen.tsx`).** A pushed screen, `ReadingHistory: undefined`.
   - The header is "Earlier journeys" with the back chevron, as Your Entries has.
   - It lists the finished journeys, the latest finish first. Each is a row like `JourneyRow`: the order's picture (64), the name, "From {start} to {finish}" and "{days} days read". Each opens `ReadingPlan`.
   - When the last one is removed while the screen is open, it says "Your finished journeys will show here."
   - It works offline.
6. **The wizard (`ReadingPlanStartScreen.tsx`).**
   - With `planId` naming a known plan that does not run, it opens on the last step with that plan's pace and order chosen. The back chevron still goes a step back.
   - Without it, or for a running or unknown plan, it opens at the first step, as now.
   - Nothing else changes.

### 4. Navigation and analytics

1. **The routes.**
   - `src/navigation/types.ts`: `ReadingPlanStart: { planId?: string } | undefined` and `ReadingHistory: undefined`.
   - `RootNavigator.tsx` registers `ReadingHistory` beside `Entries`.
   - Every existing `navigate("ReadingPlanStart")` still compiles.
2. **The event.**
   - `services/analyticsPolicy.ts` gains `reading_plan_finished { arrangement, span }`, with the same allowed values as `reading_plan_started`.
   - That makes 28 names: update the count check in `supabase/tests/analytics/run.cjs` and its comment.
   - `ReadingHistory` is not a tracked screen, like `Entries`.

### 5. The painting (the owner makes it; the build does not wait)

1. **The files.**
   - **Source:** `Images/Reading-plans/reading-finish.png` (or `.jpg`). It is untracked, like every source.
   - **Asset:** `assets/images/reading-finish.jpg`.
   - **Key:** `finish` in `src/constants/images.ts`, giving `ReadingPictureKey` and `readingPictures` 13 keys. Update the comment above them: ten paintings, and what this one shows.
   - **Fallback:** until the painting comes, `finish` maps to `readingHero` (`assets/images/reading-hero.jpg`). The switch is one line.
2. **Making the asset.**
   - Crop the source to 16:9 around its centre if it is not already, and size it to 1290 by 726.
   - Use the recipe of the reading paintings of 2026-12-18 in `docs/build-log.md`: Lanczos, UnsharpMask(1.0, 60, 2), progressive JPEG at quality 85, optimized, no metadata.
   - Write one-off scripts outside the repo.
3. **Where it shows.**
   - The home look: 180 high in the frame, melting into plum-deep.
   - Today's look: 132 high on the white card.
4. **Check the words over it.** Measure, on the faded painting at the card widths 288, 343 and 408, the contrast of the white words against what lies behind them. It must be at least 4.5:1 for the dates line. If not, the painting goes back to the owner with what to change.
5. **The prompt.** It is in `Images/Reading-plans/prompts.md` under "reading-finish" (added in the review of 2026-12-18), and here, word for word:

```
A wide valley at sunrise seen from a quiet hilltop path, the path's end in the foreground where it reaches the top, soft layered hills fading into the distance, a calm river winding through the valley floor, and the sun just risen above the far hills, its warm golden light spreading across the sky and touching the hilltops. A wide, calm composition: the sunrise and the end of the path in the centre, everything important inside the middle half of the frame's height and the middle half of its width, because the picture is cropped to a wide banner; the brightest light sits in the upper half, and the lower third is calm, soft and darker, because words are laid over it. Soft painterly digital illustration in the manner of a gouache painting: visible brush texture, a light film grain, soft edges, no hard outlines; not a photo, not a cartoon or anime, no vector flatness. Muted, warm, dignified palette only: dusty plum #5B3A5E and deep plum #3E2741 in the shadows, dusty rose #D4A5A5 and soft golden amber in the light, warm cream #FBF7F2 in the brightest areas, any greens soft and muted. No people, no hands, no animals, no birds. No text, letters, numbers, logos, signs or watermark anywhere. No cross, halo, dove, church or other religious symbol. Avoid harsh contrast, neon, cold blue and pastel pink. The scene fills the whole frame, with no border. Wide landscape 16:9.
```

### 6. Copy (`src/constants/copy.ts`, under `copy.reading.finish`, for the owner's approval)

- **The card:**
  - "What a beautiful journey."
  - "You’ve read the whole Bible."
  - `From ${start} to ${finish}.`
- **The actions:**
  - "Begin the next journey", with the hint "Opens the start of a new journey on this plan".
  - "Choose another plan", with the hint "Opens the reading plans".
- **The glance:**
  - "Your journey at a glance"
  - the labels "days read", "books" and "chapters";
  - each tile spoken as `${number} ${label}`.
- **The earlier journeys:**
  - "View earlier journeys", with the hint "Opens the plans you have finished";
  - "Earlier journeys" (the row and the screen's title);
  - `${days} days read` (the screen's rows);
  - "Your finished journeys will show here."
- **Close:** "Close", with the hint "Takes this card off Today".
- **Removing a finished journey:**
  - "Remove this journey"
  - `Remove ${name}?`
  - "It leaves your earlier journeys, with the readings you marked. You can read the plan again at any time."
  - "Remove"
  - "Keep it"

The words that go are "You’ve read the whole plan." and "Start another plan": the finish card replaces their only use. Remove them if nothing else reads them.

### 7. The privacy policy (`docs/privacy-policy.md`, for the owner's yes)

1. **"Usage information"** (the list of events). In place of "that you started a reading plan (its order, its pace and whether you began today or at the plan’s beginning, never the day) and that you completed a day of one (nothing more: not which plan, not which day)", write:

   "that you started a reading plan (its order, its pace and whether you began today or at the plan’s beginning, never the day), that you completed a day of one (nothing more: not which plan, not which day) and that you finished one (its order and its pace, nothing more)"

2. **"Stop a reading plan."** At the end of that paragraph, add:

   "A plan you finished is removed the same way, with Remove this journey, then Remove."

3. **Build and upload.** Rebuild the site with `node docs/site/build.cjs "<the date>"`. The owner uploads it ("What you do yourself", 3).

## Verification

Part A runs every gate, with the counts against the baseline: lint, typecheck, the export for iOS and Android, every Node suite, and the new `finish.cjs`. These checks need no device:

1. **The finish's return value.** `setReadingRead` and `completeReadingDay` give `true` only on the call that finishes the plan. They give `false` for a second tick on a finished plan, when the plan's file is not kept, and when the database is closed.
2. **The event.** Exactly one `reading_plan_finished { arrangement, span }`, after `reading_day_completed {}`, from:
   - a tick;
   - "Mark as complete";
   - the reading player's tick at the end of the last reading.

   None comes from a refresh that brings `finished_at`. The policy refuses a third property or an unknown value, and holds 28 names.
3. **The numbers.** `journeyGlance` gives:
   - 181, 66 and 1,189 for a six-month plan;
   - 365 for one year and 1,460 for four years;
   - formatted, "1,460" and "1,189".
4. **The lead.**
   - Opening a finished journey's screen or day leaves the lead as it was; opening a running one sets it.
   - The fallback never names a finished journey.
   - After the named lead is removed, the lead is the newest running plan, or none.
5. **Today.**
   - `todayPlan` gives the finish until it is closed, and after that the newest running plan, or `null`.
   - It never shows the finish again once closed.
   - `forget()` clears `closedFinishes`. The merge keeps strings only, at most 50.
6. **The reminder.**
   - A finished lead with another plan running: that plan's reminders.
   - A finished lead with nothing running: no reminder.
   - A running lead: the lead's reminders.
   - None ever names a finished plan.
7. **The wizard.** A free plan's `planId` opens the last step with that plan. A running or unknown one opens the first step.
8. **The lists.**
   - The Bible home lists running plans only, with the earlier-journeys row while any journey is finished.
   - The history screen lists finished journeys, the latest finish first.
   - "Remove this journey" removes as a stop does.
9. **The shipped files.**
   - The copy's lines exist.
   - The image key `finish` resolves.
   - `ReadingHistory` is not tracked.
   - No group word appears ("Thoughts shared", "Open the group").

**Breakages,** each caught by a named check, on a scratch copy outside the repo (`GRACEHUSH_REPO`):
- a number typed in place of the data;
- the event sent from a refresh, sent twice, or sent with a third property;
- the next journey started without the wizard;
- the celebration back on Today after Close;
- a finished plan made the lead by opening it;
- the fallback naming a finished journey;
- the reminder silent with another plan running, or naming a finished plan;
- a finished plan in "Your reading plans";
- "Stop this plan" on a finished plan's screen;
- `ReadingHistory` tracked;
- `closedFinishes` kept at sign-out.

## Phone walk-through

**Before B0:**
- **Restart.** There are new files and a new screen, so the dev server starts with `-c` (the owner's) and the owner force-quits GraceHush. No new build.
- **Test data, with the owner's yes.**
  - At B0 the agent picks a six-month plan the account does not run (a free place is needed: fewer than three plans running).
  - It starts that plan through the app's own `startReadingJourney`, on January 1, 2026, so every day has come round.
  - It marks every day complete through `completeReadingDay`, except today's day (on a rest day, the latest day that came round). The server receives the start and the ticks; no event is sent.
  - If the reading reminder is off, the agent switches it on in the store for B3, and puts it back at the end.
- **Recorders.** A recorder of `track` calls and of the lead, installed before B1.
- **Cost:** nothing; no model and no audio.

B0. **The starting state.**
- **Do:** open GraceHush on the Bible tab, signed in.
- **Expect:** the test plan as the hero with today's reading.
- **Read:** the test journey's complete days (one fewer than 181); `finished_at` empty on the phone and the server; the lead; the scheduled reading reminders.

B1. **The last day.**
- **Do:** tap "Read today’s Scripture", then "Mark as complete", then go back to the Bible tab. Send a screenshot.
- **Expect:** the celebration as the hero, faded in: the painting, the words, "From January 1, 2026 to {today}.", and the three tiles 181, 66 and 1,189.
- **Read:**
  - `finished_at` on the phone, then on the server after the sync;
  - one `reading_day_completed {}`, then one `reading_plan_finished` with the plan's order and `6_months`;
  - the screen's text.

B2. **Today.**
- **Do:** open Today and send a screenshot. Then tap the close button at the card's top right, leave Today and come back.
- **Expect:** the celebration in place of the reading card. After Close, the newest running plan's card, or no reading card, and the celebration does not come back.
- **Read:** the screen's text; `closedFinishes` holds the test journey.

B3. **The reminder.**
- **Do:** nothing.
- **Read:** the scheduled reading reminders name the newest running plan, or there are none when no plan runs. None names the finished plan.

B4. **The next journey.**
- **Do:** on the Bible tab, tap "Begin the next journey", then "Start at the beginning", then "Start my plan".
- **Expect:** the wizard opens on its last step with the same plan, then the new plan's screen. It begins on the plan's next start date (January 1, 2027, when run in December 2026).
- **Read:**
  - the new journey's `starts_on` on the phone and the server;
  - the lead is the new journey;
  - one `reading_plan_started` with `start: "beginning"`.

B5. **Earlier journeys.**
- **Do:** on the Bible tab, tap "Earlier journeys" at the end of "Your reading plans", then the finished test plan, then go back twice.
- **Expect:** the list with the test journey (its dates, "181 days read"), then its screen with the blush celebration, "Remove this journey" and no reminder row.
- **Read:** the list's rows; the lead unchanged (still B4's journey).

B6. **Removing, and the cleanup (the owner presses).**
- **Do:** on the finished plan's screen, tap "Remove this journey", then "Remove". On B4's plan, tap "Stop this plan", then "Stop plan".
- **Expect:** both plans gone, and the "Earlier journeys" row gone when no other journey is finished.
- **Read:** both journeys and their ticks gone from the phone and the server; the reminder setting as it was at B0.

**Not verified on the phone:**
- another phone of the account receiving the finish (checks only);
- a reminder actually firing (the schedule is read, not waited for);
- the painting, if it has not come yet (a screenshot once it does);
- a group's finish (prompt 47);
- Android.

## AGENTS.md updates

- **The core.** The "Project in brief" sentence on release 1.4 gains: "and celebrates a finished plan with its true totals, the way to the next journey and the earlier journeys". Then copy AGENTS.md to `prompts/AGENTS.md` and check it stays under 40,000 characters.
- **In `docs/rules/`:**
  - **`screens.md`** (12 and 12b): the finish card's three looks, Today after Close, the Earlier journeys screen, a finished journey's screen, no pause.
  - **`navigation.md`:** `ReadingHistory`; the `planId` param; a finished journey never becomes the lead.
  - **`data-and-sync.md`** ("Which plan leads"): the fallback takes only a running plan; `closedFinishes`; the finish's return value.
  - **`notifications.md`** ("The reading reminder"): it follows the running lead or the newest running plan.
  - **`privacy-and-analytics.md`:** the event, with "a plan finished" taken out of the list of things nothing is sent about; `ReadingHistory` not tracked.
  - **`ui-and-design.md`:** the finish painting and its key.
- **Elsewhere:**
  - `docs/architecture-tree.md` for `FinishCard.tsx`, `ReadingHistoryScreen.tsx`, `finish.cjs` and `reading-finish.jpg`;
  - the step's history at the end of `docs/build-log.md`.
