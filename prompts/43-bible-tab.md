# 43 · The Bible tab (release 1.2)

Read AGENTS.md first and follow it strictly.

The project lead wants a Bible in the app: "that Bible app we are going to add is going to make a meaningful contribution to the app. And we have our scholar, so let's not mess up the scholar." This step adds a Bible tab where a person reads the Berean Standard Bible chapter by chapter. The tab takes Profile's place in the tab bar, and Profile opens from the profile picture at the top of every screen. A reflection's passage gets "Read the whole chapter", and a verse gets "Ask Scholar about this". Scholar itself does not change.

This is release 1.2, after 1.1 (prompt 42). It needs one new Edge Function, no migration, and an app build.

Status: draft, written 2026-12-16 at the owner's request ("Write the Prompt for this your update recommendations so i can implement it using the existing prompt structure we have been using"). It follows the agent's recommendation 2 of 2026-12-15, point 1. Before "Implement", it waits on:
- the lead's designs for the Bible tab, the reader and the book and chapter picker (in `prompt_material/`);
- the owner's yes to the decisions and the copy;
- 1.1 being built, because this step's local database migration follows prompt 42's.

## What is there today

| What | Where |
| --- | --- |
| Four tabs, in the order Today (`Journal`), Scholar, Prayers, Profile | `src/navigation/MainTabs.tsx:25-28` |
| The tab bar adapts to the number of tabs (nothing assumes four); each tab has its label and icon pair in one record, typed over the tabs | `src/components/GracehushTabBar.tsx:61-83`, `:199-200` |
| The header avatar is already a button to Profile on Today, Scholar and Prayers (`avatar="link"`) | `src/components/ScreenHeader.tsx:12`, `:38` |
| The server already reads the Berean Standard Bible: `fetchChapter` with a cache per instance, `tidyVerse`, `parseReference`, the 66 books with their chapter counts | `supabase/functions/_shared/bible/` |
| The chapter format the API gives holds headings and paragraph breaks besides the verses; today's parser keeps only the verses | `_shared/bible/helloao.ts:49-65`, `_shared/bible/fixtures/DEU_31.simple.json` |
| A stored passage is one display string (`scripture_reference`, for example "Philippians 4:6–7"); the server parses it back | `journal_entries`; `_shared/bible/reference.ts:68` |
| Scholar finds a passage the person names in their message and leads with it | `_shared/scholar/prompt.ts:25-27`, `_shared/scholar/passages.ts` `namedReferences` |

## Goal

The tab bar reads **Today · Prayers · Bible · Scholar**.
- **The Bible tab** opens on the chapter the person read last (the first time, on the list of books). It shows the chapter as the Berean Standard Bible gives it: the verse numbers, the section headings, the paragraphs and the poetry lines. A picker reaches any book and chapter, and the previous and next chapter follow at the end.
- **Offline**, chapters read before open again.
- **From a reflection**, "Read the whole chapter" opens the passage's chapter with the passage marked.
- **Tapping a verse** offers "Ask Scholar about this", which opens a conversation with the question ready to send.
- **Profile** opens from the profile picture on every tab, as a screen with a back button.
- **Everyone**: the Bible is free on every plan.

## Decisions

1. **The order: Today · Prayers · Bible · Scholar** (recommendation 2). Once prayers are their own daily list (1.1), they belong next to Today, so the person's own words sit on the left. The Bible sits next to Scholar, because reading a verse often leads to a question. Scholar, the Pro feature, comes last, after the three free tabs.
2. **Profile leaves the tab bar.**
   - It opens from the profile picture at the top of every tab, as Apple's App Store and Google's apps open an account. It is a screen pushed on the root stack, with a back chevron and the title "Profile".
   - Everything in it stays: the plan card, the settings, sign out, the export and the deletion.
   - The bar stays at four tabs.
3. **No floating pen or mic on the Bible tab.** Reading needs the whole screen. The dock shows only on Prayers, as New Prayer (prompt 42).
4. **The first release: read the Berean Standard Bible, chapter by chapter.**
   - The tab: the reader of the current chapter. Its header names the book and chapter and opens the picker.
   - The picker: the books in two groups, Old Testament and New Testament, then the chapter numbers. The lead's design decides whether it is a sheet or a screen.
   - The reader shows the verse numbers, the headings, the paragraphs and the poetry lines as the API gives them, with the previous and next chapter at the end.
   - The chapter read last is remembered on the phone.
   - It has no search, highlights, notes, reading plans, audio Bible, verse pictures or sharing yet.
5. **The Berean Standard Bible only.** It is the translation the app already uses, and it is free to use. NIV, ESV, NLT and NKJV need licences from their publishers, so none is offered.
6. **Every word of scripture comes from the server** (the non-negotiable "always text the server read from the Bible API").
   - A new Edge Function, `read-bible`, reads a chapter from the Free Use Bible API through `_shared/bible/`. The app never calls the API and never ships a verse.
   - The function answers only a signed-in account (the Clerk token, verified as every function does).
   - Its log never names a book, a chapter or a reference: what a person reads is theirs.
   - It has no count or limit in the first release. The function costs no model, and the API is free. Add one if the logs show abuse.
7. **The books list on the phone.** It holds the 66 books' ids, names and chapter counts, so the picker works offline. It is generated by a script from `_shared/bible/books.ts` into `src/constants/bibleBooks.ts`, and a test keeps the two lists equal. It holds names and numbers, never a verse.
8. **Offline.**
   - A chapter the person has read is kept on the phone in the local database (a table of its own, the oldest read dropped past 300 chapters). The text is public, so it is not sealed.
   - The last chapter read is kept in a small store through `safeStorage`.
   - Offline, a chapter never read shows "Connect to the internet to read this chapter." with Try again.
9. **"Read the whole chapter"** sits on the Reflection screen's scripture card, when its passage is verified.
   - It opens the Bible tab at that chapter, with the passage's verses marked by a soft background and scrolled into view.
   - The app sends the stored reference as it is, and the server parses it (`parseReference`), so no parser is copied into the app.
   - Scholar's passage cards do not get it yet, because the recommendation names the reflection's passage only.
10. **"Ask Scholar about this."**
    - Tapping a verse opens a small `BottomSheet` with its reference and the action.
    - The action opens a new conversation with the composer filled in: "What does {reference} mean?". The person can change it, and nothing is sent until they tap Send.
    - Scholar does not change: its server already leads with a passage the message names. Its plan rules, the AI permission and the safety screening apply as they do today.
11. **Free on every plan.** No Pro gate on reading.
12. **The tab's icon and label.** "Bible", with the book pair the app already uses: iOS `book`, filled `book.fill` when active; Android `menu_book`, which changes color when active (Material Symbols are outline only, ui-and-design.md). For VoiceOver: "Bible, tab, 3 of 4".
13. **Analytics.** `TRACKED_SCREENS` gains "Bible", by name only. No event says which book, chapter or verse anyone reads. The privacy policy's list of screens gains "Bible" (step 9). Profile keeps its screen name.
14. **The trial reminder** (a tapped notification) opens Profile on the root stack, in place of the Profile tab.
15. **The look.** The lead's designs decide it, and the HTML wins on values. Until they arrive:
    - the body text is the app's reading size, which holds at font scale 1.3;
    - the verse numbers are small, in the scripture token color;
    - the headings use the eyebrow style;
    - every color comes from the tokens.

Ask-first items:
- One new Edge Function (`read-bible`) and its `config.toml` entry (`verify_jwt = false`, because the token is Clerk's, as for the other functions). The owner deploys it.
- No migration, no RLS change, no dependency, no auth or RevenueCat change.
- The copy and the tab order are the owner's to approve.
- A store build only on the owner's own instruction.

## Out of scope

- Other translations, search, highlights, bookmarks, notes, reading plans, an audio Bible, verse pictures or sharing, and a verse of the day.
- "Read the whole chapter" on Scholar's passages or on an affirmation's verse.
- A change to Scholar, to the reflection's instruction or to the screening.
- The whole Bible downloaded for offline use.
- Android (after the App Store version).

## Steps

### 0. Baseline

1. Run `git status` and `git log -1`. Prompt 42 is built (the local database is at version 5). Leave unrelated changes alone.
2. Run every gate and record the counts: lint, typecheck and the bundle export; the Edge Function gates; `parity.cjs`; PGlite; the Node suites this step touches (`journal-data`, `analytics`, `trial-reminder`, `billing`).
3. Read `MainTabs.tsx`, `RootNavigator.tsx`, `navigation/types.ts`, `GracehushTabBar.tsx`, `ScreenHeader.tsx`, `ProfileScreen.tsx`, `DevToolsPanel.tsx:344`, `notificationRouting.ts:55`, `analyticsPolicy.ts:61-72`, `ScriptureCard.tsx`, `ReflectionScreen.tsx:306`, `useConversation.ts` and `ConversationScreen.tsx`, and `_shared/bible/`. Read the sections of `navigation.md`, `screens.md` and `ui-and-design.md` named under "AGENTS.md updates".
4. Write the new tests first, and see each fail for its reason.

### 1. The server: `read-bible`

1. The folder follows the others: `deno.json`, `index.ts`, `handler.ts` and `handler_test.ts`. Add `[functions.read-bible] verify_jwt = false` to `config.toml`, and add the function to the gate commands of Linting and Validation.
2. The contract, beside the others in `process-entry/contracts.ts`, mirrored in `src/types/index.ts` and kept equal by `contractParity.ts`:

   ```ts
   export type ReadBibleRequest = { bookId: string; chapter: number } | { reference: string };
   export type BibleBlock =
     | { type: "heading"; text: string }
     | { type: "paragraph" }
     | { type: "verse"; number: number; text: string; poetic: boolean };
   export interface ReadBibleResponse {
     bookId: string;
     bookName: string;
     chapter: number;
     chapters: number; // in this book
     blocks: BibleBlock[];
     highlight: { start: number; end: number } | null; // the verses of a reference, when one was asked for
   }
   export type ReadBibleErrorCode =
     | "INVALID_REQUEST"
     | "UNAUTHORIZED"
     | "NOT_FOUND"
     | "METHOD_NOT_ALLOWED"
     | "BIBLE_UNAVAILABLE"
     | "INTERNAL";
   ```

3. The handler:
   - POST only;
   - verify the Clerk token;
   - validate: a USFM book id of `BSB_BOOKS` and a chapter within its count, or a reference that `parseReference` reads (otherwise `INVALID_REQUEST`; a reference to no chapter is `NOT_FOUND`);
   - read the chapter;
   - answer.
4. **The blocks.** Add `parseChapterBlocks(json, bookId, chapter)` beside `parseChapter` in `_shared/bible/helloao.ts`, and `fetchChapterBlocks` beside `fetchChapter`, sharing its request, timeout, single retry and reply-size limit:
   - it keeps the headings, the paragraph breaks and the verses in order;
   - each verse is cleaned with `tidyVerse`, the poetic flag is kept, and nothing else changes in the text;
   - a reply that is not the chapter asked for is refused, as `parseChapter` refuses it.

   `parseChapter`, `fetchChapter` and `hydrateScripture` do not change, and their tests pass unchanged: reflections and Scholar depend on them.
5. **The log:** the allow-listed fields of `_shared/log.ts` only. Those are the request id, the hashed user, the status, the code, the timings and whether the chapter came from the instance's cache. Never the book, the chapter, the reference or a word of the text.
6. **Tests:**
   - with the nine fixtures of `_shared/bible/fixtures/`: the blocks of `DEU_31` (heading, paragraph, verses) and of `PSA_23` (poetic lines);
   - a reference ("Philippians 4:6–7") gives `PHP` 4 with the highlight 6 to 7;
   - "Psalm 23" gives no highlight;
   - a chapter past the book's count, and an unknown book, give `NOT_FOUND`;
   - a missing token, a GET, and an oversized body;
   - an API failure gives `BIBLE_UNAVAILABLE` after one retry;
   - the log line holds no book, chapter or text;
   - the answer's verse text is the fixture's text after `tidyVerse`, character for character.

### 2. The books list on the phone

A script outside the repo, or kept in `supabase/tests/` like the other generators, writes `src/constants/bibleBooks.ts`: the 66 books with their USFM id, the name shown ("Psalms", "Song of Solomon"…) and the chapter count, in order, each marked Old or New Testament. A Node test checks that it equals `_shared/bible/books.ts` (ids, names, counts and order) and that the counts add up to 1,189.

### 3. The app's data

1. `src/api/journalApi.ts` gains `readBible(request)`. Screens never call `fetch`.
2. **The local database:** version 6 adds `bible_chapters`:
   - columns: book id, chapter, the blocks as JSON, the time it was last read;
   - the oldest read is dropped past 300 chapters;
   - it is cleared on sign-out with the rest of the cache (`signOutCleanup()`).
3. `src/data/bibleRepository.ts`:
   - `readChapter(bookId, chapter)` returns the kept chapter at once when there is one (the text never changes), and otherwise asks the server and keeps the answer;
   - `readReference(reference)` asks the server, which returns the chapter and the highlight, and keeps the chapter;
   - both return `RepoResult` with `offline`, `notFound` or `unavailable`.
4. `src/store/bibleStore.ts` (Zustand with `safeStorage`) holds the last book and chapter read. No words go into it.
5. `useBibleChapter(bookId, chapter)` holds the loading, ready, offline and error states.

### 4. Navigation

1. **`MainTabs`:** `Journal`, `Prayers`, `Bible` and `Scholar`, in that order. Update the source-text assertions in `supabase/tests/journal-data/run.cjs`.
2. **The types:**
   - `MainTabParamList` loses `Profile` and gains `Bible: { bookId?: string; chapter?: number; reference?: string } | undefined`;
   - `RootStackParamList` gains `Profile: undefined`;
   - `Conversation` gains `prefill?: string`.
3. **`GracehushTabBar`:**
   - the record gains `Bible` (`copy.tabs.bible`, the book pair) and loses `Profile`;
   - `TABS_WITHOUT_DOCK` becomes `["Journal", "Bible", "Scholar"]`;
   - the lens and the widths already follow the number of tabs.
4. **`ScreenHeader`:** the avatar navigates to the root stack's `Profile` on every tab, the Bible tab included. Profile itself shows the back chevron (as `ScholarHistoryScreen` does) and no avatar button.
5. **Profile as a pushed screen** (`ProfileScreen.tsx`):
   - the props type becomes `RootStackScreenProps<"Profile">`;
   - remove `useScrollToTop` and the tab-bar padding hooks;
   - `SafeAreaView` takes the top and bottom edges;
   - the focus cleanup stays.

   `DevToolsPanel` takes the root stack's navigation type.
6. **The trial reminder:** `notificationRouting.ts` opens `Profile` on the root stack. Update `supabase/tests/trial-reminder/run.cjs` to assert the new call.
7. **`analyticsPolicy.ts`:** `TRACKED_SCREENS` gains `"Bible"`. Update the exact list in `supabase/tests/analytics/run.cjs`.

### 5. The Bible tab

1. **`src/screens/bible/BibleScreen.tsx`**, the tab:
   - It opens the chapter in its params when a reflection sent one, otherwise the last chapter read, otherwise the book list.
   - Header: `ScreenHeader` with the book and chapter as a button that opens the picker, and the avatar.
   - The reader: a list of the blocks. Each verse is one text with its number. Poetic verses break their lines as the API gives them. A marked range (the highlight) has the soft background and is scrolled into view.
   - At the end: the previous and next chapter, across books (Malachi 4 leads to Matthew 1).
   - It scrolls under the tab bar with the shared tab layout (`useTabScreenBottomPadding`), and a second tap on the tab scrolls to the top.
2. **The picker:** the books in their two groups, then a grid of chapter numbers. Touch targets are at least 44, and it holds at 320dp wide and at font scale 1.3.
3. **The verse sheet:** tapping a verse opens a `BottomSheet` with the reference, "Ask Scholar about this", and the plan word Scholar's own entry points already show. No copy or share in this release.
4. **States:**
   - loading: a skeleton of lines;
   - offline: the calm line with Try again;
   - unavailable: "We couldn’t open this chapter. Try again.";
   - not found: back to the book list.
5. **Accessibility:** each verse reads as "Verse 16. …" and each heading as a heading. The picker's buttons read "Genesis, 50 chapters" and "Chapter 3". A marked verse says so.

### 6. From a reflection, and to Scholar

1. **`ScriptureCard`** gains an optional `onReadChapter`, shown as a quiet link "Read the whole chapter" under a verified passage. Only `ReflectionScreen` passes it. It navigates to `MainTabs` with `{ screen: "Bible", params: { reference } }`.
2. **`ConversationScreen` and `useConversation`:** with `prefill`, a new conversation opens with that text in the composer, not sent. Everything else (the plan check, the permission, the starters) is as today.

### 7. Copy (`src/constants/copy.ts`, for the owner's approval)

- `copy.tabs.bible`: "Bible".
- The Bible screen:
  - the book groups "Old Testament" and "New Testament";
  - the picker's title "Choose a book";
  - the chapter label (`Chapter ${n}`), and the end-of-chapter buttons "Previous chapter" and "Next chapter";
  - the states "Connect to the internet to read this chapter." and "We couldn’t open this chapter. Try again.";
  - the translation line "Berean Standard Bible".
- The scripture card's link: "Read the whole chapter".
- The verse sheet: "Ask Scholar about this". The composer text: `What does ${reference} mean?`.
- Profile's back button label: "Back". Its title stays `copy.tabs.profile` ("Profile").

### 8. Rules that must still hold

- The scripture card's verse, the reflection's passage and Scholar's passages are read and confirmed as today. The reader adds a way to read a chapter, not a second source.
- The app shows only text the server read; no verse is written into the code.

### 9. The privacy policy (`docs/privacy-policy.md`; the owner rebuilds and deploys the site)

- The list of screens analytics may report gains "Bible". "Profile" stays.
- The HelloAO row: "Supplies Berean Standard Bible text, for your reflections and the chapters you read | Only the book and chapter asked for, nothing about you".
- "What GraceHush creates": nothing new, because reading creates nothing on the server.

### 10. Deploy order (the owner's)

1. Development: deploy `read-bible` (`npx --yes supabase@2.121.0 functions deploy read-bible --project-ref <dev-project-ref> --use-api`), then the four probes: 401 with no token, 401 with a made-up one, 405 for a GET, 204 for the preflight. The app needs a dev-server restart only, because nothing native changes. Then the phone walk-through.
2. Production: the same deploy. It can go before 1.2, because nothing calls it until 1.2. Then the 1.2 build on the owner's own instruction.

## Verification

Part A:
1. Every gate passes, with the new counts recorded. `read-bible` is in every Deno command.
2. `read-bible`'s tests and the unchanged Bible tests pass. The books list test passes.
3. Typecheck proves the new contract.
4. Breakages, each in a scratch copy, each caught by a named test:
   - `parseChapter` changed;
   - `tidyVerse` skipped in the blocks;
   - a book or chapter written to the log;
   - the token check removed;
   - a book missing from `bibleBooks.ts`;
   - `TABS_WITHOUT_DOCK` without Bible;
   - `TRACKED_SCREENS` without Bible;
   - the trial reminder still opening the Profile tab;
   - Profile left in `MainTabParamList`.

## Phone walk-through

Before B0:

- **Restart:** new files, so run `npx expo start -c --dev-client` (on a port other than 8081 if the owner's server is there) and force-quit the app. No new EAS build is needed. The owner has deployed `read-bible` on development.
- **Account:** the owner's own on development, with a reflection whose passage is verified.
- **Cost:** nothing new: no model call, and the Bible API is free.
- **The app** stays open, in front and connected while the agent reads.

B0. Starting state.
- **Do:** open the development build, signed in.
- **Expect:** Today shows.
- **Read:** `typeof __r` is a function; the data source is `supabase`; the local database's `user_version` is 6.

B1. The tab bar.
- **Do:** look at the bar, then tap each tab once.
- **Expect:** Today, Prayers, Bible and Scholar, in that order. Only Prayers has the floating pen and mic.
- **Read:** the tab routes in order; the dock's presence on each.

B2. Profile from the picture.
- **Do:** on each tab, tap the profile picture, then the back button.
- **Expect:** Profile opens with a back button, and returns to the tab it came from.
- **Read:** the root stack's routes after each tap.

B3. The first chapter.
- **Do:** on Bible, choose John, then chapter 3.
- **Expect:** John 3 with its heading, verse numbers and paragraphs.
- **Read:** the answer's block counts (headings, paragraphs, verses: 36 verses) and the last read kept as `JHN` 3.

B4. Next and previous.
- **Do:** at the end of the chapter, tap Next chapter, then Previous chapter.
- **Expect:** John 4, then John 3.
- **Read:** the chapter numbers.

B5. Remembered.
- **Do:** force-quit GraceHush, open it, and tap Bible.
- **Expect:** John 3 opens.
- **Read:** the store's last chapter; the chapter served from the phone (no new call).

B6. Offline.
- **Do:** turn Airplane mode on, open John 3, then choose Romans 8. Then turn it off.
- **Expect:** John 3 opens. Romans 8 shows "Connect to the internet to read this chapter."; after Airplane mode is off, Try again opens it.
- **Read:** the kept chapters; the repository's `offline` result.

B7. Poetry.
- **Do:** open Psalms 23.
- **Expect:** the lines break as poetry.
- **Read:** the count of poetic verses.

B8. From a reflection.
- **Do:** open a reflection, and on its passage tap "Read the whole chapter".
- **Expect:** the Bible tab at that chapter, with the passage marked and in view.
- **Read:** the tab's params; the highlight equals the reflection's verses.

B9. Ask Scholar.
- **Do:** tap a verse, then "Ask Scholar about this".
- **Expect:** a new conversation with "What does … mean?" in the composer, not sent.
- **Read:** the conversation's message count is 0; the composer's text length.

B10. The trial reminder (only if the dev panel can fire it).
- **Do:** fire it with the dev panel, and tap the notification.
- **Expect:** Profile opens with a back button.
- **Read:** the root stack's routes.

B11. VoiceOver.
- **Do:** with VoiceOver on, swipe across the tab bar and into a chapter.
- **Expect:** "Bible, tab, 3 of 4"; each verse read with its number.
- **Read:** ask the owner (it is heard).

Not verified on the phone: Android (no build), and the production function (the owner probes it after the deploy).

## AGENTS.md updates

The core `AGENTS.md`:
- "Project in brief": after "V1 is 12 screens", add that 1.2 adds the Bible tab (13 screens) and what it is.
- The Rules index row for `screens.md` gains "12 Bible".
- Then copy it to `prompts/AGENTS.md`, check that the two are identical and that the size stays under 40,000 characters.

In `docs/rules/`:
1. **`navigation.md`:** the map (the tab order; Profile on the root stack; `Bible`'s and `Conversation`'s params); the dock only on Prayers; the avatar on every tab opening Profile; the tab sizes for four tabs as they are measured, never three; the trial reminder's tap.
2. **`screens.md`:**
   - a new "### 12. Bible";
   - Profile (§7) as a pushed screen;
   - Scholar (§9) is the fourth of four tabs;
   - Reflection (§5) gains "Read the whole chapter";
   - Conversation (§10) gains `prefill`;
   - the heading's count of screens.
3. **`ui-and-design.md`:** the tab bar's labels and icons (Bible in place of Profile, the book pair).
4. **`backend.md`:** the `read-bible` contract, its log rule, and the Bible text it reads with headings and paragraphs (`parseChapterBlocks`, with `parseChapter` unchanged).
5. **`stack-and-architecture.md`:** the books list on the phone and its test; the Bible cache.
6. **`data-and-sync.md`:** the `bible_chapters` table, and the last chapter read.
7. **`privacy-and-analytics.md`:** "Bible" in the screens, no event about what is read, and the policy lines of step 9.
8. **`testing-and-release.md`:** `read-bible` in the gate commands.
9. **`docs/architecture-tree.md`:** every new file and folder.
10. **`docs/build-log.md`:** the step's entry, then the walk-through's lines.
