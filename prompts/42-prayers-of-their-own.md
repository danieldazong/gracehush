# 42 · A prayer of their own (release 1.1)

Read AGENTS.md first and follow it strictly.

The project lead used the app on 2026-12-15 to save a prayer and got a whole reflection he had not asked for: "I was just trying to save my prayer. I wasn't trying to get reflection or generate Bible verses and all, but it just did all those things automatically for me without me asking for it … If it's prayer, let it just be prayer—just that simple." This step makes a prayer its own thing. On the Prayers tab the pen and the mic open New Prayer: the person types or records a prayer, and it is saved on Active at once, in their own words, with no devotional, passage, affirmations or audio. A reflection is made from a prayer only when the person asks ("Reflect on this"). The AI no longer adds reflections to Prayers by itself. Every prayer is still screened for safety, and a heavy prayer still gets a whole heavy-moment reflection.

This is release 1.1. It needs one migration, a change to `process-entry` and `export-data`, and an app build. 1.0.1 ships as it is, without it. Prompt 41 (the typing rule) is independent and goes first. Prompt 43 (the Bible tab) is 1.2.

Status: draft, written 2026-12-16 at the owner's request ("Write the Prompt for this your update recommendations so i can implement it using the existing prompt structure we have been using"). It follows the agent's two recommendations of 2026-12-15. Before "Implement", it waits on:
- the lead's designs for New Prayer and the prayer card;
- the owner's yes to the migration (Decision 7), to the two **Revised** decisions (7 and 8), to the safety rules (Decision 10) and to the copy (step 8);
- the readers' review of Decision 10 before anything reaches production.

## What happens today, and why

| What the lead saw | Cause | Where |
| --- | --- | --- |
| The dock on Prayers opened New Reflection | The dock is one control that always opens `NewEntry`, shown on every tab but Today and Scholar | `src/components/FloatingInputDock.tsx:33-39`, `src/components/GracehushTabBar.tsx:51` |
| A whole reflection was made from his prayer | A prayer exists only as a finished reflection: an entry "that is not finished is never a prayer" | `src/data/mappers.ts:151`, `process-entry/response.ts` `toPrayer` |
| His prayer landed on the Prayers list because the AI decided | The model sets `is_active_prayer`, and the server saves it: `is_active_prayer: !heavy && reflection.prayer !== null` | `process-entry/prompt.ts:131`, `process-entry/handler.ts:475` |
| On the free plan, a prayer used one of the week's 3 reflections | The weekly limit counts every entry with a devotional | `_shared/limits/weekly.ts:212-257`, `FREE_DEVOTIONALS_PER_WEEK = 3` |

## Goal

On Prayers, the pen and the mic open New Prayer. The person types or speaks a prayer, may name it, and saves it. It appears on Active at once, offline too, in their own words, and nothing else is made. The card shows the name, the words, the days and Mark Answered.

At the bottom of the card, "Reflect on this" makes a reflection from the prayer's words. It only runs when the person asks, after a short confirmation, and it counts like any reflection on the free plan. Once a reflection exists, that spot shows its passage and opens it.

Reflections still start from Today's orb, pen and capture bar (revised 2026-12-16: see Decision 2), and the Reflection screen's "Mark as Prayer Request" switch is the only way a reflection joins Prayers. Every prayer, edit and "Reflect on this" is screened like an entry. A heavy prayer is saved and also written as a whole heavy-moment reflection, never counted, never limited and never paywalled.

The screens this touches are Prayers, New Entry (as New Prayer), Reflection and Today (no prayer appears there). The Paywall's close and Profile (the dock leaves it) change in small ways.

## Decisions

The product:

1. **A prayer is a prayer.** New Prayer saves the person's words, typed or spoken (a spoken prayer is transcribed and the words shown like typed ones). It saves no devotional, no passage, no affirmations and no audio. It is saved on the phone first and sent like an entry, so it works offline.
2. **Where it starts.** The floating pen and mic show only on Prayers, and there they open New Prayer: `copy.dock` reads "Write a prayer" and "Speak a prayer" on that tab. Profile loses the dock in 1.1, because the same buttons must not mean a reflection on one tab and a prayer on another. In 1.2 the Bible tab has none either. Today's orb, pen and capture bar open New Reflection as before. **Revised 2026-12-16 by the owner, with prompt 42 on development:** Today's orb, pen and capture bar open New Prayer too, so the same glyphs never mean a reflection on one tab and a prayer on another; the rule is in `screens.md` (Today, New Prayer) and `data-and-sync.md` ("Every capture is a prayer").
3. **One screen, not a copy.** New Prayer is `NewEntryScreen` with a route parameter `purpose: "prayer"` (and `editId` for an edit). It reuses `SpeakSection`, `WriteSection`, `ProcessingOverlay` and `AiPermissionSheet`. Its title is "New Prayer" (or "Edit Prayer"). It has the name field and the button "Save Prayer". No new route, and no second copy of the screen.
4. **The name.** Optional, one line, at most 60 characters (`LIMITS.prayerTitle`). The field reads "Name this prayer (optional)". No AI-written title. It is stored in `prayer_title`.
5. **The card.** The lead's design decides the look, and these rules decide what it holds:
   - the name, if there is one;
   - the person's words, on up to 3 lines (with no name, the words come first);
   - the "N days" chip, counted from the day the prayer was saved;
   - Mark Answered;
   - the bottom spot (Decision 6).

   No category and no AI summary, on any card. Reflections tracked before 1.1 keep the title they have, and show their words in place of the summary.
6. **Reflect on this.**
   - With no reflection yet, the bottom spot is a quiet link, "Reflect on this". Once a reflection exists, the spot shows its passage reference and opens the reflection, as today's cards do.
   - The tap opens a short confirmation sheet. On the free plan, the sheet says it uses one of this week's reflections, without a number: the app holds no limit number.
   - Then comes the three-second handoff of New Entry, which ends on the Reflection screen.
   - It works online only. Offline, the link is dimmed and a calm line says why.
   - It is offered once per prayer, on Active and on Answered, and only for a saved prayer (not one still waiting on the phone, or waiting for an edit).
   - The prayer stays on its list with its name, words, days and answered state.
7. **One row, two dates (Revised; the migration needs the owner's yes).** A prayer stays a row of `journal_entries`, as the recommendation said, so today's prayers, offline saving, sync, export and delete keep working with no data to move. The migration adds two things:
   - a status `prayer` (a saved prayer: its words and no reflection);
   - a column `prayed_at` (when the prayer was saved).

   "Reflect on this" makes the reflection on the same row and moves its `created_at` to the moment the reflection is made, while `prayed_at` keeps the prayer's day. The reason: the weekly limit, the streak, the week dots, Today's order and deleted reflections all count by `created_at`. A prayer saved last week and reflected this week must count this week and show on Today as the newest reflection. Otherwise a person could save prayers one week and reflect on them all the next for free. The "N days" chip and the Prayers list's order use `prayed_at` (or `created_at` on older rows, which have none). The recommendation's "one small migration" stays one migration; the two dates are the change.
8. **Inside `process-entry`, not a new function (Revised).** Recommendation 1 said "one new server function". `process-entry` gains a request `kind` instead, because:
   - a heavy prayer needs its whole reflection pipeline (the screening, the heavy rules, the passage, the verses and the speech);
   - one function keeps one screening, one claim, one rate count and one deploy.

   The kinds:
   - no `kind`: a 1.0 app, which keeps today's behavior exactly, the automatic tracking included. So the server can be deployed before 1.1 without changing 1.0.
   - `"reflection"`: an entry from 1.1.
   - `"prayer"`: save or edit a prayer.
   - `"reflect"`: make a reflection from a saved prayer, whose words are read from its row.

   A separate function would copy the validation and the claim, and would have to call `process-entry` for a heavy prayer. The owner may still choose that.
9. **No more automatic prayers.** For `kind: "reflection"` the server saves `is_active_prayer` false and no prayer title, summary or category. The model's prayer object is still asked for (so the instruction does not change, and no tone evaluation is needed) and is ignored. The Reflection screen's switch is how a person adds a reflection to Prayers. A reflection made from a prayer is already on the list, and its switch shows on.

Safety (needs the owner's yes and the readers' review before production):

10. **Every prayer is screened, and a heavy prayer gets the whole care.**
    - Every new prayer, every edit and every "Reflect on this" goes through the entry's screening (`_shared/safety/screen.ts`: the phrase list, then the screening model). A spoken prayer is transcribed and screened in one call, as an entry's recording is today. "Uncertain" and a safety block count as heavy, as for entries.
    - A heavy prayer is saved as a prayer, and it is also written on its row as a whole heavy-moment reflection, by the heavy rules, with its help line. That reflection is never counted, never limited (not even by the daily ceiling of Decision 12) and never paywalled. This is the owner's decision of 2026-11-08 for heavy moments.
    - The server saves the heavy flag and the help line on the row right after the screening, before the reflection is written. New Prayer watches its entry during its three seconds, and when the entry is known to be heavy it goes to the Reflection screen, which shows "preparing" and then the heavy reflection. That is the same landing a heavy entry gets from New Entry.
    - After the three seconds, nothing moves the person. They are back on Prayers, and when the reflection is ready the card's bottom spot shows its passage, with no label.
    - No analytics event, success haptic, sound or app log line for a heavy prayer.
    - Open for the readers: whether the card of a heavy prayer should also show the quiet `HelpLine` under its words. The default is no: the reflection holds it.
11. **The AI permission.** Prayers need it as reflections do, because a prayer's words go to Google's AI for the screening. After "Not now" a prayer waits on the phone, and its card says "Waiting for your permission in Profile". The sheet's words stay as they are: they already say "Your recordings and words go to Google’s Gemini AI". `AI_WORDING` is not bumped, so no one is asked again. The privacy policy gains the prayer (step 9).
12. **Limits.**
    - Prayers are unlimited on every plan.
    - Against abuse, a ceiling of 50 new prayers a day per account, on the person's own clock, is checked after the screening. It never applies to a heavy prayer or to an edit.
    - Over the ceiling, the answer is `RATE_LIMITED` (reason `prayer_day_limit`). The prayer waits on the phone and is sent again later.
    - Prayers are left out of the reflections' rate of 10 in 10 minutes: saved prayer rows are not counted, and a prayer request is not checked against it. Someone entering a long prayer list never blocks their own reflection.
    - "Reflect on this" counts like any reflection (server-side, as today).
13. **Edit prayer.**
    - Offered for a prayer with no reflection. It opens New Prayer in edit mode with the words and the name.
    - A spoken prayer's words are edited as text. The row keeps `input_type` and its recording, and only the words and the name change.
    - It is saved through the outbox under the prayer's own client id and screened again. The new words are saved on the server only with a clear screening, or with a heavy one, which then writes the heavy reflection as in Decision 10. A failed edit keeps the old words.
    - While it waits, the card shows the new words with "Waiting to sync".
14. **Delete prayer.** For a prayer with no reflection, the menu is "Edit prayer" and "Delete prayer…". Delete asks first, and `delete-entry`, unchanged, removes the row and the recording. A prayer that has a reflection keeps today's menu: Remove from Prayers and Delete reflection… on Active, and today's four items on Answered. A saved prayer (status `prayer`) is never "removed from Prayers", because it lives nowhere else: the migration's check refuses it (step 1).
15. **Answered.** Mark Answered, the gratitude note and Move back work on every prayer as today.
16. **Analytics.**
    - One new event, `prayer_saved` with `{ input: "text" | "voice" }`. It is sent only when the server has saved a clear prayer, and never for a heavy one or an edit.
    - A reflection made with "Reflect on this" sends `reflection_ready` like any reflection.
    - No new screen name: New Prayer is the `NewEntry` route.
    - The policy's event list gains "saved a prayer" (step 9).
17. **Export.** A prayer is exported with its name, the day it was saved, its words and its answered state. The JSON keeps every column, and its schema version becomes 3.
18. **The look.** The lead's designs decide it (they go in `prompt_material/`, and the HTML wins on values, as always). Until they arrive, build from the existing components and tokens.

Ask-first items:
- The migration (Decision 7): the owner approves the file, then applies it on development and later on production.
- No RLS, grant or storage-policy change, no dependency, no auth or RevenueCat change.
- Two Edge Function deploys (`process-entry`, `export-data`), done by the owner.
- The copy (step 8), and the readers' review (Decision 10).
- A store build only on the owner's own instruction.

## Out of scope

- Prayer reminders (a later version), sharing a prayer, prayer groups, categories, AI summaries or AI titles for prayers.
- Turning old tracked reflections into prayer rows. They stay as they are, and their cards follow Decision 5.
- A change to the reflection's instruction or schema: `PROMPT_VERSION` stays, and no tone evaluation is run.
- The Bible tab and moving Profile out of the tab bar (prompt 43).
- Android (after the App Store version).
- A heavy prayer written on the owner's phone: covered by tests and `live_check.ts` only.

## Steps

### 0. Baseline

1. Run `git status` and `git log -1`. Leave every unrelated change in the working tree alone. If prompt 41 is not yet built, nothing here depends on it. If it is, keep its tests passing.
2. Run every gate and record the counts:
   - the app's: `npm run lint`, `npm run typecheck`, and the bundle export to a temp folder outside the repo;
   - the Edge Function gates of Linting and Validation, `parity.cjs`, and the PGlite run with and without `--negative`;
   - the Node suites this step touches: `supabase/tests/prayers/run.cjs` (Node 22.5 or newer), `journal-data/run.cjs`, `analytics/run.cjs` and `billing/run.cjs`.
3. Read the code before changing it: the files the table above names; `process-entry/{handler,lifecycle,validate,response,contracts}.ts`; `_shared/limits/weekly.ts`; `delete-entry` and `export-data/archive.ts`; `src/data/{columns,mappers,selectors,entriesRemote,entriesLive,journalRepository,prayerPatches}.ts`; `src/db/{schema,outbox,cache}.ts`; `src/services/{syncEngine,entryProcessor,realtimeHandlers,analytics,analyticsPolicy}.ts`; `NewEntryScreen.tsx`, `PrayersScreen.tsx`, `PrayerCard.tsx` and `ReflectionScreen.tsx`. Read their rules sections in `docs/rules/` too (step "AGENTS.md updates" names them).
4. Write the new tests of steps 1 to 7 first. Run them and see each fail for the reason it names.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_prayers_of_their_own.sql`, idempotent like the others, ending with `notify pgrst, 'reload schema';`:

- `journal_entries_status_check` gains `'prayer'`.
- `prayed_at timestamptz` (nullable). Existing rows keep null, and no data moves.
- A check `prayer_row_shape`: a row whose status is `prayer` has `prayed_at`, has `transcript`, has no `devotional_script`, and is `is_active_prayer or is_answered`.
- A partial index `(user_id, prayed_at) where prayed_at is not null`, for the daily ceiling.
- No change to grants, RLS, the Realtime trigger or `reflection_streak_days`. The app still cannot insert. It still updates only the five prayer columns, so it can never write `prayed_at`, the status, the words or the name.

Then:
- `supabase/tests/rls_selftest.sql` gains numbered checks: a saved prayer row is accepted; one with a devotional, without `prayed_at` or without words is refused; an untracked, unanswered prayer row is refused (the app's untrack on such a row fails); `authenticated` cannot write `prayed_at`, `processing_status`, `transcript` or `prayer_title`, and still cannot insert.
- `run-in-pglite.mjs --negative` gains a broken variant for each: the migration without the check, and without the status.
- Update the generated and narrowed types (`src/types/supabase.ts`, `src/types/database.ts`) as Database Rules says.

### 2. The server (`process-entry`)

1. **The contract** (`contracts.ts` and `src/types/index.ts`, kept equal by `src/types/contractParity.ts`):

   ```ts
   export type EntryKind = "reflection" | "prayer";
   export type ProcessEntryRequest =
     | { clientEntryId: string; inputType: "text"; text: string; kind?: EntryKind; name?: string | null }
     | {
       clientEntryId: string;
       inputType: "audio";
       audioPath: string;
       durationMs: number;
       mimeType: AudioMimeType;
       kind?: EntryKind;
       name?: string | null;
     }
     | { clientEntryId: string; kind: "reflect" };
   ```

   Other contract changes:
   - `ProcessingStatus` gains `"prayer"`.
   - `JournalEntry` gains `prayedAt: string | null`.
   - `Prayer` gains no field. Its `createdAt` is now `prayed_at ?? created_at`, and its guard accepts a ready row or a `prayer` row (server `toPrayer` and app `toPrayer` alike).
   - `scriptureReference` is the row's own, null for a saved prayer.
2. **Validation** (`validate.ts`):
   - `kind` is absent or one of the three.
   - `name` is allowed only with `kind: "prayer"`. It is trimmed; empty becomes null; at most 60 characters; no line break. Otherwise `INVALID_REQUEST`.
   - `kind: "reflect"` takes `clientEntryId` alone.
   - Text and audio keep today's rules (10 to 5,000 characters, the audio path, the duration).
3. **`kind: "prayer"`**, in this order:
   1. `findEntry`. A row with `prayed_at` null (a reflection's client id) gives `INVALID_REQUEST`. A ready row (a prayer that already has a reflection) is returned unchanged, with no model call.
   2. Claim it: a new row gets `prayed_at = now`, `is_active_prayer = true`, `prayer_title = name` and `processing_status = 'processing'`. A saved prayer (an edit) is claimed by compare-and-set from `prayer`. There is no rolling rate check.
   3. Screen it with `screenStage`, as an entry (audio: one call, transcribed and screened).
   4. Clear:
      - a new prayer passes the daily ceiling (rows with `prayed_at` in today's window on the person's clock, this row left out: at 50, `RATE_LIMITED` with reason `prayer_day_limit`);
      - then save `processing_status = 'prayer'`, the words, the name (`prayer_title`) and `is_crisis = false`. An edit saves its words and name only now.
      - Answer `{ entry, affirmations: [] }`. No generation, no passage and no speech.
   5. Heavy:
      - save `is_crisis` and `help_line` on the row at once (status still `processing`);
      - write the whole reflection by the heavy rules, exactly as for a heavy entry, with no limit and no ceiling;
      - `saveReadyEntry` keeps `is_active_prayer = true`, the name and `prayed_at`, with no prayer summary or category;
      - answer when it is ready, and the speech follows behind the answer as today.
   6. Failure: a new prayer goes to `failed` as an entry does (the phone sends it again). An edit goes back to `prayer` with its old words.
4. **`kind: "reflect"`**:
   1. The row must belong to the person and have `prayed_at`. A row in `prayer` is claimed by compare-and-set to `processing`. A ready row is returned unchanged (a second tap). Anything else gives `NOT_FOUND`.
   2. The rolling rate as for reflections.
   3. The words are read from the row's `transcript`: no audio is downloaded and nothing is transcribed again. They must be at least 10 characters (`TOO_SHORT` otherwise). They are screened again as text.
   4. Clear words: the weekly limit (`checkDevotionalLimit`). When blocked, the row goes back to `prayer` with nothing else changed, and the answer is `LIMIT_REACHED` with `{entryId, usage}`.
   5. Generate, read the passage and the verses as today. Heavy words go by the heavy rules, never counted.
   6. `saveReadyEntry` writes the reflection, sets `created_at = now()`, and keeps `prayed_at`, `is_active_prayer`, `is_answered`, `answered_*` and the name. It writes no prayer summary or category, and the model's prayer object is ignored.
   7. Any failure returns the row to `prayer` with its words.
5. **`kind: "reflection"`**: today's path, with `is_active_prayer` false and the prayer title, summary and category null. **No `kind`** is today's path exactly.
6. **The rate count** (`countRecentEntries`) leaves out rows whose status is `prayer`.
7. **The log** gains no field. `reason` gains `prayer` (a clear prayer saved), `prayer_edit`, `reflect` and `prayer_day_limit`. A heavy prayer is visible only through the fields a heavy entry already has (`screen`, `crisisSource`).
8. **Tests** (`handler_test.ts`, `validate_test.ts` and `weekly_test.ts` where the cases belong). Each one runs the real handler with the fakes:
   1. No `kind`: tracked by the model as today; every existing test passes unchanged.
   2. `reflection`: not tracked, and the three prayer columns null.
   3. A typed prayer: status `prayer`, the words, `prayed_at`, tracked, the name; the screening is the only model call; the answer's `prayer.createdAt` equals `prayed_at`.
   4. A spoken prayer: one screening call that transcribes; the words saved; status `prayer`.
   5. A heavy prayer: the fake database sees `is_crisis` and `help_line` before the first generation call. The reflection is whole and ready, tracked with its name. A free account at 3 of 3 still gets it, and so does an account at 50 prayers today.
   6. The name: 61 characters, or a line break, gives `INVALID_REQUEST`, and so does a name on `reflection`.
   7. An edit: new words saved only with the screening's answer; a failed screening keeps the old words and `prayer`; an edit of a ready row is returned with no model call; an edit at 50 prayers today is allowed.
   8. The ceiling: the 51st clear prayer of the day gives `RATE_LIMITED`. On the person's clock, a day boundary in another time zone resets it.
   9. Ten prayers in ten minutes, then a reflection: the reflection is allowed.
   10. `reflect`: words from the row with no download; screened again; a free account at 3 of 3 gets `LIMIT_REACHED` with the row back in `prayer` and `created_at` unchanged; ready, with `created_at` moved and `prayed_at`, the name, tracking and answered state kept.
   11. `reflect` on a ready row is returned with no model call. `reflect` on a reflection row, an unknown id or another person's row gives `NOT_FOUND`.
   12. `reflect` when generation fails: the row is back in `prayer` with its words.
   13. `reflect` on heavy words: the heavy rules, never counted.
   14. The weekly count: a prayer saved last week and reflected this week counts this week, and not last week.
   15. `delete-entry` on a saved prayer: not counted, and the recording removed.
   16. The parity fixtures (`process-entry/fixtures/parity.json`, `supabase/tests/process-entry/parity.cjs`): a saved prayer, a reflected prayer, a heavy prayer.
9. `live_check.ts` gains a clear made-up prayer (saved, with no generation) and a heavy made-up one (written whole). It costs about $0.02.

### 3. The export (`export-data`)

`archive.ts`:
- A saved prayer gets its own section: the name, or "Prayer", as its heading; "Saved on {day}" from `prayed_at`; the words; and "**Prayer request**" or the answered lines, as today.
- A reflected prayer is exported as a reflection, with the prayer's day under its title.
- `SCHEMA_VERSION` becomes 3.
- The export's tests gain both cases.

### 4. The app's data

1. Types and parity (step 2.1). `ENTRY_COLUMNS` gains `prayed_at`.
2. **The local database:** `MIGRATIONS` v5. The outbox gains `kind` (`'reflection' | 'prayer'`, default `'reflection'`) and `name` (sealed like the text). Recreate the table if SQLite needs it to change a check, and keep every item. `enqueue` takes them.
3. **The sync engine:**
   - sends `kind` and `name`, and `kind: "reflection"` for every entry of 1.1;
   - `applySuccess` tells a saved prayer from a reflection;
   - `syncAndWait` gains the results `"saved"` (a clear prayer) and `"heavy"` (its entry turned heavy during the wait, read from the cache that Realtime fills; Decision 10);
   - `hasAiPermission()` stays the one gate for prayers too.
4. **Lists:**
   - **Today** shows a row when it is ready, or when it is `processing` with no `prayed_at`: `isListedEntry`, and `selectEntriesPage` with the same rule. Outbox items of `kind: "prayer"` never show on Today.
   - **Prayers** (`selectPrayerRows`): tracked or answered rows that are `ready` or `prayer`, or `processing` with `prayed_at`. Plus the outbox's prayers, with their words and name unsealed on the phone, and their state: "Waiting to sync", "Waiting for your permission in Profile", "Saving…", or a failure with Try again (as Today's cards do).
   - Sorted by the prayer's date (`Prayer.createdAt`).
   - `applyPrayerPatch` and `changePrayer` accept a `prayer` row. `cache.upsertEntry` sets `is_prayer` for it.
5. **Realtime:** `reactToEntry` asks for affirmations and reschedules only for a row that is ready with a devotional.
6. **The repository** (`journalRepository.ts`):
   - `savePrayer(...)` and `editPrayer(...)`, both through the outbox;
   - `reflectOnPrayer(clientEntryId)`: a direct call of `process-entry` with `kind: "reflect"`, online only, after `hasAiPermission()`, through `src/api/journalApi.ts`;
   - deleting a prayer through the existing delete.
7. **Analytics:** `prayer_saved` in `AnalyticsEvent` and `EVENT_PROPS`, sent from the clear-save answer only. `analytics.ts` sends `reflection_ready` only for a ready reflection, never for a saved prayer.

### 5. New Prayer (`NewEntryScreen` with `purpose: "prayer"`)

1. The dock on Prayers opens it with `purpose: "prayer"` and the tapped mode. `TABS_WITHOUT_DOCK` becomes `["Journal", "Scholar", "Profile"]`. Update the source-text assertion in `supabase/tests/journal-data/run.cjs` to the new line.
2. The same modes, recorder, writing field, discard dialog and keyboard handling as New Entry, plus the name field. In write mode it goes above the words; in speak mode it shows after the recording, before Finish.
3. Save puts the prayer in the outbox first, as New Entry does. Then:
   - no AI permission: the sheet. Allow sends it; "Not now" returns to Prayers, where the card says "Waiting for your permission in Profile".
   - offline: back to Prayers, and the card says "Waiting to sync".
   - online: the overlay "Saving your prayer…" and `syncAndWait`, up to `NEW_ENTRY_WAIT_MS` (3 seconds):
     - `"saved"`: back to Prayers, with the notice "Prayer saved.";
     - `"heavy"`, or `"ready"`: replace with Reflection for this entry;
     - `"later"`: back to Prayers, where the card says "Saving…";
     - `"needs_action"`: the error overlay, worded for a prayer.
4. **Edit mode** (`editId`): the title is "Edit Prayer"; it opens in write mode with the saved words and name; Save goes through the outbox as above. Discard asks only when something changed.
5. States: a recording that is too short, no speech, and the microphone being off are handled as New Entry handles them. A prayer under 10 characters cannot be saved, the same rule as an entry: the button stays off.

### 6. Prayers

1. **The cards** follow Decision 5. The bottom spot by state:
   - a saved prayer: "Reflect on this";
   - the reflection being written: "Preparing your reflection…", which opens Reflection;
   - ready: the passage reference, which opens Reflection;
   - offline: "Reflect on this", dimmed, with "Connect to the internet to reflect on this prayer.";
   - a prayer waiting on the phone: nothing.
2. **The confirmation**, a `BottomSheet`:
   - the title "Make a reflection from this prayer?";
   - one line on what it makes;
   - the free line, only on the free plan (the plan state the app already reads, UI only);
   - "Make Reflection" and "Not Now".
3. **The handoff** after "Make Reflection": the overlay "Preparing your reflection…" for up to 3 seconds while `reflectOnPrayer` runs. Then:
   - ready, or still running: Reflection for this entry;
   - `LIMIT_REACHED`: the Paywall, from a limit. It closes back to Prayers (today it pops to Today). Keep the analytics source `"limit"`.
   - any other failure: the notice "We couldn’t make the reflection. Your prayer is still here.", and the card unchanged.
4. **The menu** (`src/utils/prayerMenu.ts`):
   - a saved prayer on Active: Edit prayer, Delete prayer…
   - a saved prayer on Answered: Edit gratitude note, Move back to Active, Delete prayer…
   - a prayer with a reflection: today's menus, unchanged.

   "Delete prayer…" asks first with a `ConfirmDialog` ("Delete this prayer?"). Then it deletes through the existing delete and shows the notice "Prayer deleted.". `reflection_deleted` is not sent for a prayer with no reflection.
5. Analytics: `prayer_marked_answered` and `prayer_removed` as today, and none for a heavy prayer (today's rule).

### 7. Reflection and Today

1. Reflection: the "Mark as Prayer Request" switch and its words ("Keep it in your Prayers to return to.") are unchanged. A reflection made from a prayer opens with the switch on, and turning it off asks first, as today.
2. Today: no prayer and no prayer waiting on the phone ever shows there. A reflected prayer shows as the newest reflection (its `created_at` moved). The week dots, the streak and the word stack are unchanged, and are right because of Decision 7.

### 8. Copy (`src/constants/copy.ts`, for the owner's approval)

Sentence case where it is stored, typographic apostrophes, and "GraceHush":

- `dock` on Prayers: "Write a prayer", "Speak a prayer".
- New Prayer:
  - "New Prayer", and "Edit Prayer" in edit mode;
  - the name field: "Name this prayer (optional)", with the placeholder "For example, My new job";
  - writing: the title "What would you like to pray about?" and the placeholder "Write your prayer in your own words.";
  - speaking: the title "Pray out loud" and the line "Say your prayer in your own words. GraceHush keeps it on your prayer list.";
  - the buttons "Save Prayer" and "Finish Prayer";
  - discarding: "Discard this prayer?";
  - the overlay "Saving your prayer…";
  - the failure lines as New Entry's, worded for a prayer.
- Prayers:
  - the notices: "Prayer saved.", "Prayer deleted.", "We couldn’t make the reflection. Your prayer is still here.";
  - the card states: "Waiting to sync", "Waiting for your permission in Profile", "Saving…", "Reflect on this", "Preparing your reflection…", "Connect to the internet to reflect on this prayer.";
  - the menu: "Edit prayer", "Delete prayer…".
- The sheet:
  - "Make a reflection from this prayer?";
  - "GraceHush will write a short devotional, choose a Bible passage and add three affirmations from your prayer’s words. Your prayer stays on your list.";
  - the free line: "On the free plan, this uses one of this week’s reflections.";
  - the buttons "Make Reflection" and "Not Now".
- The delete dialog: "Delete this prayer?", "This permanently deletes the prayer and its recording. This can’t be undone.", "Delete Prayer", "Cancel".
- Every new control has a role and a label with its state and the prayer's name or the first words, for example "Reflect on this prayer, My new job".

### 9. The privacy policy (`docs/privacy-policy.md`; the owner rebuilds and deploys the site)

- What GraceHush creates: a prayer saved in New Prayer gets a transcript (when spoken) and the safety check, and no reflection unless the person asks.
- Google's row: "checks entries, prayers and messages to Scholar…".
- Deleting: "Delete prayer…" in Prayers.
- Analytics' event list: "saved a prayer".
- The export: prayers are in it.

Then build with `docs/site/build.cjs` and check that the pages read right. The owner deploys before 1.1 is released.

### 10. Deploy order (the owner's)

1. Development: apply the migration, then deploy `process-entry` and `export-data` (`npx --yes supabase@2.121.0 functions deploy <name> --project-ref <dev-project-ref> --use-api`), then run the four probes of each. The app needs no new native build: this is JavaScript, and expo-sqlite is installed. The phone walk-through follows.
2. The readers' review of Decision 10. The agent writes a one-page note for them, outside the repo, and the owner sends it.
3. Production: the migration, then the two deploys. They are safe for 1.0, because no `kind` is today's behavior. Then the 1.1 build on the owner's own instruction, and App Review.
4. Rollback: the app goes back to 1.0's behavior only through a store update, so the server stays backward compatible. Never drop the column or the status while a 1.1 phone exists.

## Verification

Part A:
1. Every gate of step 0.2 passes, with the new counts recorded.
2. The PGlite self-tests pass, and every broken variant is caught.
3. The handler cases of step 2.8, the export's cases, the parity fixtures and the Node suites pass.
4. `live_check.ts` passes (the clear and the heavy prayer).
5. `npm run typecheck` proves the contract parity.

Breakages to prove, each in a scratch copy, never the repo. Run a control first, compare the copy with the repo afterwards, then delete it. Each must be caught by a named test:

1. `is_active_prayer` left to the model for `kind: "reflection"`.
2. `prayed_at` not set on a new prayer.
3. The heavy flag saved only at the end (the "before the first generation call" test).
4. The ceiling applied to a heavy prayer.
5. The ceiling applied to an edit.
6. Saved prayers counted in the rolling rate.
7. `created_at` not moved by a reflection (the weekly-count test).
8. `prayed_at` overwritten by a reflection.
9. The words of an edit saved before the screening.
10. A limit-blocked reflection leaving the row `failed`.
11. A no-`kind` request losing today's tracking.
12. The app's `toPrayer` guard without `prayer` (parity).
13. `isListedEntry` showing a processing prayer on Today.
14. The shape check dropped from the migration (PGlite).
15. `TABS_WITHOUT_DOCK` without Profile (journal-data).
16. `prayer_saved` sent for a heavy prayer (analytics).

## Phone walk-through

Before B0:

- **Restart:** the step adds files and changes `NewEntryScreen`, so run `npx expo start -c --dev-client` on a port other than 8081 if the owner's own server is there, and force-quit the app. No new EAS build is needed. The owner has applied the migration and deployed both functions on development.
- **Account:** the owner's own on development, with the AI permission given. For B9, a free account that has reflections left this week, or the owner's account moved to the free plan with the dev panel, if the panel can do that. Ask first, and never sign in as another account without the owner's yes.
- **Cost:** a few screenings and two reflections, about $0.05 of Gemini.
- **The app** stays open, in front and connected. The agent reads states, counts and statuses, never the words.

B0. Starting state.
- **Do:** open the GraceHush development build on Prayers, signed in.
- **Expect:** Prayers shows; the pen and the mic are there.
- **Read:** `typeof __r` is a function; the data source is `supabase`; the AI permission is given; the outbox is empty; the local database's `user_version` is 5.

B1. Where the buttons go.
- **Do:** look at Today, Scholar and Profile, then come back to Prayers and tap the pen.
- **Expect:** no floating pen or mic on Today, Scholar or Profile; on Prayers the pen opens "New Prayer" with the field "Name this prayer (optional)".
- **Read:** the focused route and its `purpose` (`"prayer"`); the dock's labels.

B2. A typed prayer with a name.
- **Do:** name it "My new job", write two sentences of prayer, and tap Save Prayer.
- **Expect:** within about 3 seconds you are back on Prayers with "Prayer saved.", and the card at the top shows the name, your words, "Today" and Mark Answered, with "Reflect on this" at the bottom. No reflection appears on Today.
- **Read:**
  - the row by id, through the app's own signed-in client: `processing_status = 'prayer'`, `prayed_at` set, `is_active_prayer` true, the name's length, `devotional_script` null, no affirmations;
  - the app's last function call: `process-entry`, status 200;
  - Today's list holds no new item.

B3. A spoken prayer.
- **Do:** tap the mic, pray out loud for 15 to 30 seconds, then Finish Prayer and Save.
- **Expect:** back on Prayers, and the card shows your words like a typed prayer.
- **Read:** the row: `input_type = 'audio'`, status `prayer`, the words present (length only), no devotional.

B4. Offline.
- **Do:** turn Airplane mode on, write a prayer, and Save. Then turn Airplane mode off.
- **Expect:** with Airplane mode on, the card shows "Waiting to sync". A few seconds after it is off, the card is saved.
- **Read:** the outbox item (`kind = 'prayer'`) while offline, then none; the row in `prayer`.

B5. Edit.
- **Do:** on B2's card, tap ⋯, Edit prayer, change one sentence, and Save.
- **Expect:** the card shows the new words.
- **Read:** the row's words changed (length and hash only); status `prayer`; `prayed_at` unchanged.

B6. Answered and back.
- **Do:** tap Mark Answered on B3's card and add a short note; then, on Answered, tap ⋯ and Move back to Active.
- **Expect:** it moves to Answered with the note, then back to Active.
- **Read:** `is_answered` and `answered_at` set, then cleared; status still `prayer`.

B7. Reflect on this.
- **Do:** on B2's card, tap "Reflect on this", read the sheet, and tap Make Reflection.
- **Expect:** "Preparing your reflection…" for about 3 seconds, then the Reflection screen. It fills in like any reflection, its switch is on, and back on Prayers the card shows the passage. On Today, the reflection is the newest.
- **Read:**
  - the row is `ready` with a devotional;
  - `created_at` is now later than `prayed_at`, and `prayed_at` is unchanged;
  - `is_active_prayer` is true and the name is kept;
  - the prayer summary and category are null.

B8. No more automatic prayers.
- **Do:** on Today, tap the pen, write a prayer request as an entry ("Please help my sister find a job"), and Submit Reflection.
- **Expect:** the reflection is made, and it does not appear on Prayers until you turn on "Mark as Prayer Request".
- **Read:** the row's `is_active_prayer` is false and its prayer columns are null. After the switch, `is_active_prayer` is true.

B9. The free plan (only with the account of "Before B0").
- **Do:** with a free account, tap "Reflect on this" on a saved prayer.
- **Expect:** the sheet shows "On the free plan, this uses one of this week’s reflections." After Make Reflection, the reflection counts as one of the week's. With none left, the Paywall opens and closes back to Prayers.
- **Read:** the server's weekly count before and after; the Paywall's source `limit`; the row back in `prayer` when blocked.

B10. Delete.
- **Do:** on B4's card, tap ⋯, Delete prayer…, then confirm.
- **Expect:** "Prayer deleted.", and the card is gone.
- **Read:** the row is gone. The recording (B3's, if that card is the one deleted) is gone from Storage. The owner confirms in the dashboard; the agent never deletes.

Not verified on the phone, with where each is covered:

- A heavy prayer, its landing and its card: the handler tests, `live_check.ts`, and the readers' review. Do not ask the owner to write one.
- The ceiling of 50 a day and the rolling rate: the handler tests.
- A 1.0 phone beside a 1.1 phone on one account: the no-`kind` tests, and a read of build 12's code for how it treats an unknown status. List it as not verified on a device.
- Android.

## AGENTS.md updates

The core `AGENTS.md`:
- In "Project in brief", "tracks active and answered prayers" becomes "keeps a prayer list of the person's own (typed or spoken; a reflection only when they ask), with answered prayers".
- In the crisis-safety non-negotiable, "Every entry and every Scholar message is screened" becomes "Every entry, prayer and Scholar message is screened".

Then copy it to `prompts/AGENTS.md`, check that the two are identical, and check the size stays under 40,000 characters.

In `docs/rules/`:
1. **`data-and-sync.md`, Prayer Rules:**
   - Replace "An entry that is not finished is never a prayer" and the model's tracking with the new rules: a prayer row (status `prayer`, `prayed_at`, the shape check), a prayer's two dates, "Reflect on this" on the same row with `created_at` moved, no automatic tracking for 1.1, the switch, the menus, and edit and delete.
   - The line "`Prayer` gains no field" stays true. Add that `createdAt` is the prayer's date.
   - Journal Data Rules: Today never lists a prayer.
   - Local Cache & Offline Rules: outbox v5 with `kind` and `name`, and prayers wait on the phone like entries.
2. **`screens.md`:**
   - §4 New Entry: the prayer purpose and edit mode.
   - §6 Prayers: the card, the bottom spot, the sheet, the handoff and the menus.
   - §5 Reflection: the switch's new help text.
   - §3 Today: no prayers.
3. **`backend.md`:** the `process-entry` requirements and contract (the kinds, the order of each path, the ceiling, the rate count, the reasons); `export-data`'s prayer section and schema version 3.
4. **`database.md`:** the migration, the check and its self-tests.
5. **`crisis-safety.md`:** a prayer is screened like an entry, including an edit and "Reflect on this"; a heavy prayer gets a whole heavy reflection on its row, never counted, limited or paywalled; the early heavy flag and New Prayer's landing within three seconds; no event, haptic or log line; the readers' answer on the card's help line.
6. **`privacy-and-analytics.md`:** prayers need the AI permission and wait on the phone without it; `prayer_saved`; the policy lines of step 9.
7. **`navigation.md`:** the dock only on Prayers, opening New Prayer; `NewEntry`'s `purpose` and `editId`; the Paywall's close after "Reflect on this".
8. **`subscriptions.md`:** prayers are unlimited on every plan; "Reflect on this" counts like any reflection.
9. **`docs/architecture-tree.md`:** the migration, and any new file.
10. **`docs/build-log.md`:** the step's entry (what was built, the gates before and after, the breakages, the deploys, the readers' answer), then the walk-through's lines.
