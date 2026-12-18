# 44 · One entry, two views (release 1.1)

Read AGENTS.md first and follow it strictly.

With prompt 42 on development, the owner tapped Today's orb, poured out worries that were no prayer, and landed on Prayers with a "prayer" he had not meant to make. His question (2026-12-16): "What in a case where the user did not say a prayer but rather poured out their mind and worries, which will take the user to the Prayers tab, when what the user says is not a prayer? How would a top team have built the architecture?" This step is the agent's recommendation, approved by the owner the same day ("Yes, write prompt 44 and build it"): **one primitive, two views, the system suggests, the person corrects with one tap.**

- Everything a person captures is an **entry**: their own words, typed or spoken, saved at once, offline too, with nothing made from it. There is one capture screen, New Entry, wherever it is opened from.
- **Today** is the feed of every entry, newest first: plain entries (words, name, day), entries being saved, and reflections.
- **Prayers** is the list of the entries being watched for an answer: the prayer requests. An entry saved from the Prayers tab is a request by the person's choice. An entry saved from Today is judged by the server, after the safety screening, with one small question: is this a request? The person sees the answer on the card as a chip, and changes it with one tap.
- A reflection is made only when the person asks ("Reflect on this"), from either tab, counted and paywalled as today. A heavy entry still gets its whole heavy reflection at once.

This is release 1.1 with prompt 42. It needs one migration, a change to `process-entry` and `export-data`, and the app build 1.1 already waits on. Nothing of it reaches production before the rest of 1.1.

Status: written and built 2026-12-16 on the owner's instruction. The migration is applied by the owner (Decision 7); the deploys are the owner's (step 10); the phone walk-through follows them.

## What happens today, and why

| What the owner saw | Cause | Where |
| --- | --- | --- |
| Today's orb and pen save a "prayer" and land on Prayers | Since the afternoon of 2026-12-16 every capture opens New Prayer, which always returns to Prayers | `src/screens/journal/JournalFeedScreen.tsx` (`openNewEntry`), `NewEntryScreen.tsx` (`leaveToPrayers`) |
| Words that ask for nothing become a prayer request | A saved prayer is always tracked: the server inserts `is_active_prayer: true` and the row check refuses an untracked prayer row | `process-entry/lifecycle.ts` (`claimPrayer`), `supabase/migrations/20261216120000_prayers_of_their_own.sql` (`prayer_row_shape`) |
| A saved entry never shows on Today | Today lists only ready rows and reflections being made; the outbox's prayers never show there | `src/data/entriesRemote.ts` (`TODAY_ROWS`), `src/data/selectors.ts` (`isListedEntry`), `journalRepository.listPendingItems` |
| "Remove from Prayers" is missing for a saved prayer | Decision 14 of prompt 42: it "lives nowhere else" | `src/utils/prayerMenu.ts` |

## Goal

Today's orb, pen and capture bar, and the mic and pen on Prayers, all open New Entry. The person types or speaks, may name it, and taps Save. They are back on the tab they started from within about three seconds, and the entry is at the top of Today: words, name, day, and a "Prayer request" chip when it is on Prayers. From the Prayers tab it is a request at once. From Today the server decides after the screening, with one question, and the person corrects it with one tap in the card's menu ("Add to Prayers" / "Remove from Prayers"). An entry removed from Prayers stays on Today. "Reflect on this" works from both tabs. The week dot lights for any entry.

The screens this touches are Today, New Entry, Prayers and the export. Reflection is unchanged.

## Decisions

The product:

1. **One capture.** `NewEntryScreen` keeps one route, `NewEntry`, with `origin: "today" | "prayers"` in place of prompt 42's `purpose: "prayer"` (and `editId` for an edit, as before). A route without `origin` is still New Reflection (Journal's "Edit and resend" of a refused reflection, and a reflection still waiting in the outbox). The title is "New Entry" ("Edit Entry" for an edit), the name field reads "Name this entry (optional)", and the one button reads "Save" in both modes. The writing and speaking lines fit a prayer and a pouring-out alike (step 8).
2. **Where the person lands.** They go back to the tab they came from, with the card already there: "Saving…" for up to three seconds, then saved. Today's notice says what the server decided: "Saved." or "Saved and added to Prayers.". Prayers' notice says "Saved to your prayers.". A heavy entry lands on Reflection within the three seconds, as a heavy prayer does since prompt 42.
3. **Today lists every entry.** Newest first by `created_at`: a plain entry (status `prayer`), an entry being saved (an outbox item of kind `prayer`, with its state: "Saving…", "Waiting to sync", "Waiting for your permission in Profile", or a failure with "Try again"), a reflection being made, and a reflection. A plain entry's card holds the name if there is one, the words on up to three lines, the day, the chip "Prayer request" when it is tracked, a ⋯ menu, and "Reflect on this" at the bottom (the passage once a reflection exists, as on Prayers). A reflection's card is unchanged.
4. **Prayers = requests being watched.** Prayers keeps its lists: tracked or answered entries (`selectPrayerRows`), plus the outbox's entries from the Prayers tab. An entry saved from Today waits on Today only, until the server has judged it.
5. **The server suggests, from Today only.** After a clear screening, an entry with `origin: "today"` is judged by one small model call on the screening's model, with one boolean: does the person ask God for something, or commit a need, a person or a situation to Him, that they could later see answered? A thanksgiving alone, a thought, a worry written out with nothing asked, a note or a description of the day is no request. True → tracked. False → not tracked. Unsure, a failed call, a slow one or an unusable reply → tracked: the person removes it with one tap, and a request missed on the list is the worse miss. The call sees the same words the screening already read and nothing else. An entry from Prayers is tracked with no call. An edit keeps the entry's tracking as it is (the person's state wins). A heavy entry from Today is not tracked and never judged (its whole reflection is written; the Reflection screen's switch stays its way onto Prayers).
6. **One tap corrects it.** The entry card's menu on Today: "Reflect on this" is the card's bottom spot; the menu holds "Add to Prayers" or "Remove from Prayers", "Edit entry" and "Delete entry…" for a plain entry (a reflected entry keeps the Reflection screen's switch and today's cards). Prayers' menu for a saved prayer gains "Remove from Prayers" (Active and Answered; Answered asks first as today, because the note goes with it). Both tabs use the existing tracked patch (`setPrayerTracked`), which works offline and is sent later. Removing never deletes: the entry stays on Today, and Prayers' notice says so: "Removed from Prayers. It’s still on Today.".
7. **The database (needs the owner's yes).** One migration, `20261217120000_one_entry_two_views.sql`:
   - `prayer_row_shape` loses `and (is_active_prayer or is_answered)`: a saved entry may be on no list.
   - `reflection_streak_days` counts a day with a saved entry (status `prayer`) as well as a finished reflection, by `created_at` as before.
   - No new column, status, index, grant, RLS or storage change. The app still cannot insert, and still updates only the five prayer columns.
8. **The week.** The week dots and the streak count a day with any saved entry or finished reflection (the app offline, the server online). The strip's spoken label becomes "N days in a row". Nothing else about the streak changes.
9. **The name travels with the entry.** `JournalEntry` gains `name: string | null` (from `prayer_title` when the row has `prayed_at`), so an entry on no list keeps its name on Today. The contract changes on both sides, with the parity fixtures.
10. **The origin travels with the request.** `ProcessEntryRequest` with `kind: "prayer"` gains `origin?: "today" | "prayers"`; absent means Prayers (the prompt 42 phone). The outbox keeps it (v7, `origin TEXT`, null = Prayers), the sync engine sends it, and the `finished` event carries it with whether the entry was tracked, so the right tab shows its notice.
11. **The log** gains no field. `reason` gains `entry` (a Today entry saved, not a request) and `entry_request` (a Today entry saved as a request); `prayer` stays for Prayers. The judge's call adds to the Gemini counts as every call does. Nothing about the words is logged.
12. **Analytics.** `prayer_saved` becomes `entry_saved` with `{ input: "text" | "voice", source: "today" | "prayers", tracked: boolean }`, sent once when the server has saved a clear entry, never for a heavy one or an edit. `prayer_tracked_changed { tracked }` is sent from Today's menu as from the Reflection screen's switch, and `prayer_removed` as from Prayers. The count of events stays 24.
13. **Export.** A saved entry's heading is its name or "Entry" (was "Prayer"); "**Prayer request**" still marks a tracked one. The schema version stays 3.
14. **Prompt 42's decisions this revises:** Decision 2 (where it starts: one screen, one origin), Decision 3 (the names: "New Entry" and "Save"), Decision 9 (the server judges a Today entry's request state, and never a reflection's), Decision 14 (a saved prayer can be removed from Prayers; the row check no longer refuses it), the step 7.2 rule "Today: no prayer ... ever shows there" (every entry shows there), and the notices of step 8.

Ask-first items:
- The migration (Decision 7): the owner approves the file, applies it on development and later on production.
- No RLS, grant or storage-policy change, no dependency, no auth or RevenueCat change.
- Two Edge Function deploys (`process-entry`, `export-data`), the owner's.
- The copy (step 8).
- A store build only on the owner's own instruction.

## Out of scope

- A chip or a menu on a reflection's card (the Reflection screen's switch is its one tap).
- Judging older rows, or a reflection's request state (the model's prayer object stays ignored, prompt 42 Decision 9).
- Reminders, sharing, groups, categories, AI titles or summaries.
- Android.

## Steps

### 0. Baseline

1. `git status` and `git log -1`. Leave every unrelated change alone (prompts 41 to 43 are in the tree, not committed).
2. Run the gates and record the counts: `npm run lint`, `npm run typecheck`, the bundle export to a temp folder; the Edge Function gates; `parity.cjs`; PGlite with and without `--negative`; the Node suites `journal-data`, `prayers`, `analytics`, `offline`, `deletion`.
3. Read before changing: the files the table names; `process-entry/{handler,lifecycle,validate,response,contracts}.ts` and `testing/fakes.ts`; `_shared/scholar/judge.ts` (the shape of a small judgment); `export-data/archive.ts`; `src/data/{selectors,mappers,entriesRemote,entriesLive,journalRepository,pendingEntries}.ts`; `src/db/{schema,outbox,cache}.ts`; `src/services/{syncEngine,entryProcessor,analytics,analyticsPolicy}.ts`; `src/store/noticeStore.ts`; `NewEntryScreen.tsx`, `JournalFeedScreen.tsx`, `useJournalHome.ts`, `PrayersScreen.tsx`, `usePrayers.ts`, `PrayerCard.tsx`, `prayerMenu.ts`.

### 1. The migration (after the owner's yes)

`supabase/migrations/20261217120000_one_entry_two_views.sql`, idempotent, ending with `notify pgrst, 'reload schema';`:
- drop and add `prayer_row_shape` without the tracked-or-answered clause;
- `create or replace function public.reflection_streak_days(tz text)` counting `(processing_status = 'ready' and devotional_script is not null) or processing_status = 'prayer'`, the grants restated.

Then `rls_selftest.sql`: check 101's untracked, unanswered prayer row is accepted; check 102's untrack of a saved prayer succeeds; a new check: a saved entry's day counts in the streak. `run-in-pglite.mjs --negative`: a variant of this migration that keeps the old clause (caught by 101 or 102), and one whose streak ignores `prayer` rows (caught by the new check).

### 2. The server (`process-entry`)

1. **The contract** (`contracts.ts` and `src/types/index.ts`): `EntryOrigin = "today" | "prayers"`; the text and audio requests gain `origin?: EntryOrigin`; `JournalEntry` gains `name: string | null`.
2. **Validation:** `origin` is absent or one of the two, only with `kind: "prayer"`; anything else `INVALID_REQUEST`.
3. **`request.ts`**, new: `REQUEST_INSTRUCTION`, `buildRequestSchema()` (`{ request: boolean }`), `parseRequest`, `judgeRequest(text, config): Promise<boolean>`: the screening model, `thinkingLevel: "low"`, one attempt of at most 8 s, true on any failure.
4. **`kind: "prayer"`:** `claimPrayer` inserts `is_active_prayer: origin !== "today"`. After a clear screening and the ceiling, a new entry from Today is judged, then `savePrayer` writes `is_active_prayer` with the words and the name; an edit writes no tracking. The heavy path is unchanged (a Today entry stays untracked). `context.reason` is `entry`, `entry_request`, `prayer` or `prayer_edit`.
5. **`response.ts`:** `name` from `prayer_title` when `prayed_at` is set.
6. **Fakes:** a request whose schema has `request` goes to `requestQueue`/`requestCalls`, `callOrder` gains `"request"`, and an empty queue answers `{ request: true }`.
7. **Tests** (`prayer_test.ts`): a Today entry judged a request is tracked (`callOrder ["screening", "request"]`, reason `entry_request`); judged no request is untracked (reason `entry`); a failed or unusable judgment tracks it; an entry from Prayers makes no judge call; a heavy Today entry is untracked, never judged, and written whole; an edit makes no judge call and keeps the tracking; a bad `origin`, or one on `kind: "reflection"`, is `INVALID_REQUEST`; the answer carries `name`. The parity fixtures gain `name`.
8. `live_check.ts`: the clear prayer is sent from Today, so one judge call is made (about $0.001 more).

### 3. The export

`archive.ts`: the heading "Entry" for an unnamed saved entry; the test's "## Prayer\n" becomes "## Entry\n".

### 4. The app's data

1. Types: `EntryOrigin`, `JournalEntry.name`, `OutboxItem.origin`, the `finished` event's `origin` and `tracked`, `SavedNote`.
2. `mappers.toJournalEntry` sets `name`; `journalApi.isEntry` accepts a missing `name` as null; `cache.readEntries` normalizes it; `toPendingEntry` carries the outbox item's name and origin.
3. The outbox: `MIGRATIONS` v7 adds `origin TEXT`; `enqueue` and `toItem` carry it; `listPending(kind?)` lists every kind when none is given.
4. `entriesRemote`: `LISTED_STATUSES` gains `"prayer"` and `TODAY_ROWS` goes. `isListedEntry` lists `ready`, `prayer`, and a recent `processing` row with or without `prayed_at`.
5. `selectors`: `toListedEntry(entry: HomeEntry, nowMs)` for a plain entry (its stage from the outbox or `prayerStage`); `getReflectionDays` and `getWeekDots` count `prayer` rows; `filterEntries("prayers")` keeps `prayer !== null`.
6. `journalRepository.listPendingItems()` lists every kind; `listWaitingPrayers()` keeps the Prayers tab's and edits (`origin !== "today" || serverEntryId !== null`).
7. `entryProcessor` sends `origin`; `syncEngine.applySuccess` emits `finished` with `origin` and `tracked` and sets `useNoticeStore.entrySaved` to `{ origin, tracked }`; `analytics` maps it to `entry_saved`.

### 5. New Entry

`origin` replaces `purpose`; `leaveToOrigin(saved)`; the labels of Decision 1; the AI sheet's "Not now" returns to the origin. The journal-data source assertions follow.

### 6. Today

1. `useJournalHome` keeps every pending item and exposes the entry actions (track, reflect, retry, delete) with the notices.
2. `JournalFeedScreen` renders `PrayerCard` (`variant: "entry"`) for a row with `prayedAt` and no reflection, with the shared `PrayerMenuSheet` and `ReflectSheet` (extracted from `PrayersScreen` into `src/components/prayers/`), the `ConfirmDialog` for delete, the saved notice, and the week strip's new label. The copy says "entries" where it said "reflections" for the list.
3. `getPrayerMenu("today", stage, tracked)` gives the menu of Decision 6.

### 7. Prayers

`PrayersScreen` uses the shared sheets; the saved stage's menu gains "Remove from Prayers"; the saved notice reads `entrySaved.origin === "prayers"`.

### 8. Copy (for the owner's approval)

- New Entry: "New Entry", "Edit Entry"; "Name this entry (optional)", "For example, My new job"; writing "What’s on your heart?" and "Write it in your own words: a prayer, a worry, a thank-you."; speaking "Say it out loud" and "Speak freely, in your own words. GraceHush keeps what you say."; the button "Save"; "Discard this entry?"; the overlay "Saving your words…"; the failures worded for an entry.
- Today: "Your Entries", "Filter entries", "Show N entries", "No entries match this filter.", "Loading your entries", "Loading more entries", "We couldn’t load your entries.", "All entries synced", the empty state "Your entries will gather here" / "Prayers, worries and thank-yous, in your own words. Reflect on any of them when you want to."; the chip "Prayer request"; the menu "Add to Prayers", "Remove from Prayers", "Edit entry", "Delete entry…"; the notices "Saved.", "Saved and added to Prayers.", "Added to Prayers.", "Removed from Prayers.", "Entry deleted."; the delete dialog "Delete this entry?" / "This permanently deletes the entry and its recording. This can’t be undone." / "Delete Entry"; the strip's label "N days in a row".
- Prayers: "Saved to your prayers.", "Removed from Prayers. It’s still on Today."; "Remove from Prayers" on a saved prayer.

### 9. The privacy policy

One line: an entry saved from Today is also asked one question by Google's AI, whether it is a prayer request, to place it on Prayers, and the person can change that on the card. The event list says "saved an entry". The owner rebuilds the site.

### 10. Deploy order (the owner's)

1. Development: apply the migration, then deploy `process-entry` and `export-data` with the hash-checked helper (`gracehush-tools/prayers-deploy`, re-recorded for this tree), then the walk-through.
2. Production with the rest of 1.1: the migration, the two deploys, then the 1.1 build on the owner's own instruction.
3. Rollback: the server stays backward compatible (no `origin` is Prayers, no `kind` is 1.0).

## Verification

Part A: every gate of step 0.2; the handler cases of step 2.7; the export's test; the parity fixtures; the PGlite self-tests with every broken variant caught; the Node suites; `npm run typecheck` for the parity.

Breakages to prove in a scratch copy, each caught by a named test:
1. `claimPrayer` tracking a Today entry at once.
2. The judge's answer ignored (every Today entry tracked).
3. A failed judgment leaving the entry untracked.
4. The judge called for a Prayers entry, or for an edit.
5. A heavy Today entry tracked.
6. `isListedEntry` hiding a saved entry from Today.
7. The week dots ignoring a saved entry.
8. `listWaitingPrayers` listing a Today entry on Prayers.
9. The old row-shape clause kept (PGlite).
10. `entry_saved` sent for a heavy entry (analytics).

## Phone walk-through

Before B0: the owner has applied the migration and deployed both functions on development; restart with `npx expo start -c --dev-client` on a port other than 8081 and force-quit the app. The owner's own account, with the AI permission given. Cost: a few screenings and judgments, one reflection, under $0.05.

B0. Starting state: Today in front, signed in; `typeof __r` a function; the data source `supabase`; the outbox empty; `user_version` 7.

B1. One capture: Today's pen opens "New Entry" with "Name this entry (optional)" and "Save"; Prayers' pen opens the same screen. Read: the focused route's `origin`.

B2. A pouring-out from Today: write two sentences that ask for nothing (a tiring day) and Save. Expect: within about 3 s, Today with "Saved." and the card at the top, no chip; Prayers does not list it. Read: the row (`prayer`, `prayed_at`, `is_active_prayer` false, no devotional); the function call 200; the judge was called (the log's `reason` is `entry`).

B3. A request from Today: write a request ("Lord, please help my sister find a job this month") and Save. Expect: "Saved and added to Prayers.", the chip, and Prayers lists it. Read: `is_active_prayer` true; reason `entry_request`.

B4. From Prayers: write anything and Save. Expect: "Saved to your prayers."; both tabs list it. Read: tracked; reason `prayer`.

B5. One tap: on B2's card, ⋯ → Add to Prayers (chip appears, Prayers lists it); on B3's card, ⋯ → Remove from Prayers (chip gone, still on Today). Read: the flag's two changes on the rows.

B6. Offline: Airplane mode on, write from Today, Save; the card says "Waiting to sync"; Airplane mode off; the card is saved. Read: the outbox item (`kind = 'prayer'`, `origin = 'today'`), then none.

B7. Reflect on this from Today's card (B3's): the sheet, Make Reflection, the Reflection screen; back on Today the card is the newest reflection. Read: the row `ready` with a devotional, `created_at` moved, `prayed_at` kept.

B8. Edit from Today (B2's card, ⋯ → Edit entry, change a word, Save): the words change, the tracking stays as it was. Read: the row's hash changed; `is_active_prayer` unchanged.

B9. The week: today's dot is lit and the label says "N days in a row". Read: `getWeekDots` on the home state and the streak rpc.

B10. Delete from Today (B6's card, ⋯ → Delete entry…, confirm; the owner presses). Read: the row gone.

Not verified on the phone: a heavy Today entry (the handler tests and `live_check.ts`); a judgment that fails (the tests); Android.

## AGENTS.md updates

The core `AGENTS.md`: in "Project in brief", "keeps a prayer list of the person's own (typed or spoken; a reflection only when they ask), with answered prayers" becomes "keeps every entry on Today in the person's own words (typed or spoken; a reflection only when they ask) and the prayer requests among them on Prayers, with answered prayers". Copy it to `prompts/AGENTS.md` and check the size.

In `docs/rules/`: `data-and-sync.md` (Prayer Rules: one entry, two views; the judge; the origin; Today lists every entry; the outbox v7), `screens.md` (§3 Today's entry cards and menu; §4 New Entry's origin and labels; §6 Prayers' "Remove from Prayers" on a saved prayer), `navigation.md` (`origin`), `privacy-and-analytics.md` (`entry_saved`; the judge's one question), `database.md` (the migration), `backend.md` (requirement 16: the origin, the judge, the reasons), `crisis-safety.md` (a heavy Today entry: untracked, never judged), `docs/architecture-tree.md` (the migration, `request.ts`, the two components), `docs/build-log.md` (the entry).
