# 57 · What friends share, and the bell (release 1.7)

Read AGENTS.md first and follow it strictly.

The last of the three prompts of release 1.7, after 55 (friends) and 56 (praying for each other), in the Bible tab's "Friends" view. On Bible.com friends see what the others highlight and finish, with likes and comments, and a list of notifications. GraceHush keeps the part that does good:
- a person shares one thing at a time, by their own tap: a verse, or a plan they have finished;
- the one answer is a heart, and only the person who shared sees it;
- nothing is ranked, counted or passed on, and no friend can fill the view;
- a bell gathers what friends did for this person.

It needs one migration, four new actions in the function `friends`, a new version of `export-data`, and app code. Nobody writes a word here, so nothing is screened and nothing goes to Google. No dependency, no native change, no new build, no new switch and no new notification.

**It also holds the production part of the whole of release 1.7** (55, 56 and 57): part B below.

Status: built 2026-12-25, on the owner's yes to the migration, and on development since the same day: part A done and the walk-through B0 to B6 all passed (B4 on the friend's side; the test account has no finished plan). Its two entries in `docs/build-log.md` say what was decided on the way and hold the words for the Terms and the policy. Drafted 2026-12-21, reviewed 2026-12-23. It waits on part B, the production of the whole of release 1.7: the readers first, and the build only on the owner's own words.

## What is there today

| What | Where |
| --- | --- |
| Friends (new in 55) and prayer requests (new in 56). One `home` answer holds all the view shows, in memory for the session. One switch for every notification, and one rule for an action against a person. The view, from the top: the person and their options, the people waiting, "Asked of you", "Ask friends to pray" and "Your requests", the friends, the people from one's groups, the invitation; each list shows five rows, then "Show all" | `friends`, `data/friendRepository.ts`, `store/friendStore.ts`, `components/friends/FriendsView.tsx` |
| The bar under a chosen verse (new in 52), in a chapter and in a plan's day. Its actions are one list, measured with room for a sixth at every width from 320. A selection is verses in a row in one chapter (`VersePlace`) | `components/bible/SelectionBar.tsx`, `hooks/useVerseSelection.ts`, `constants/verseOfDay.ts` |
| A verse's words on the phone, in the person's translation: the Bible kept there (53), then the chapters read last, then the server | `data/bibleRepository.ts` (`readChapter`), `utils/marks.ts` (`markedText`, 52) |
| A chapter opened with its verses marked and scrolled to | `navigate("BibleChapter", { reference })`, `utils/bible.ts` (`passageReference`) |
| The finish of a plan: one card on the Bible home (`home`), on a finished plan's page (`plan`) and on Today (`today`), with its ways on under it | `components/reading/FinishCard.tsx`, `screens/bible/BibleScreen.tsx`, `screens/reading/ReadingPlanScreen.tsx`, `components/today/ReadingCard.tsx` |
| A plan's name, for both kinds, and the one way to open any plan (54) | `utils/planName.ts` (`planName`), `constants/readingPlans.ts` (`planById`), `hooks/useReadingPlans.ts` (`useOpenPlan`); on the server `_shared/plans/catalog.ts` (`planInfo`) |
| A heart on a group's post: it fills in rosewood, with no haptic | `components/groups/GroupPostCard.tsx` |
| A confirmation with a spinner in its button; a line that floats, sage for done and white for "could not" | `components/ConfirmDialog.tsx`, `components/Toast.tsx` |
| What a tapped notification opens; a group's opens at the part it is about (`section`) | `services/notificationRouting.ts` |
| The passages a heavy moment never gets, in groups: "Someone asking to die, or a death by their own hand" is the second (prompt 54 adds nine places to it) | `process-entry/heavy.ts` (`DENIED_PASSAGES`, `isDeniedPassage`) |
| The words of 55 and 56 for the Terms and the policy, waiting; the website's friend page and address, written and left out of what the script builds (`FRIENDS_ON_SITE`) | `docs/build-log.md`, `docs/site/build.cjs` |

## Goal

In "Friends", a person sees the verses and the finished plans their friends chose to share, and can answer with a heart that only the sharer sees. From a verse or a finished plan, they share it with a tap and a yes. A bell shows what friends did for them.

## Decisions

1. **Two things can be shared, each by the person's own tap.**
   - **A verse,** or verses in a row: a sixth cell, "Friends", in the bar, after Share. It is there while friends are open and the person is in Friends.
   - **A finished plan:** "Share with friends" under the finish card's ways on, on the Bible home and on the finished plan's page, on the same condition. Never on Today's card: everything new lives in the Bible tab. And never for a plan on what a person carries (54's group `feelings`, and "Psalms for hard days"): its finish is quiet on purpose, and one tap there could tell everyone about a grief. For that there is "Ask friends to pray", in their own words.

   The verse of the day's sheet does not offer it. Every friend has the same verse that day, and the view would fill with it; its chapter, and so the bar, is one tap away.
2. **A yes before it goes.** `ConfirmDialog`, headed by the thing itself: "John 3:16", or the plan's name, so a person who finished "Marriage" reads that word before their friends do. Under it, what friends will see and for how long; then "Share with friends" and "Not now". It goes to every friend.
3. **A share is a place or a plan, never words:** the book, the chapter, the first and the last verse; or the plan's id. Each friend's phone reads the verse in its own translation. So nothing is screened, nothing goes to Google, and the AI permission is not asked. **Of a finished plan, a whole-Bible one too, friends see its name and when it was shared, and nothing else:** not when it began, how long it took or what was read. No count and no milestone is ever shared, prompt 59's included.
4. **Three at a time, for thirty days.** Friends see the last three things a person shared, each for 30 days; a fourth takes the oldest's place. The same verse or plan again is the same share, back on top. This keeps the view calm with no daily limit, no mute and no older pages: nobody can fill it.
5. **"What friends shared"** stands between "Your requests" and "Your friends", because prayer comes first. The newest first: at most twenty of their friends', and the person's own among them as "You". It is there only when it holds something. It is only between people who are friends now: a removal, a block, a bar or a deleted account takes it away on both sides at once.
6. **A heart, which only the sharer sees.** On a friend's card the heart fills, and can be taken back. The person who shared reads "Ben and Carol put a heart on this." (names as on a request's card, of the friends they still have). Friends see their own heart alone, and nobody sees a number. No haptic, no notification.
7. **One's own card** has a menu with "Remove": it goes for everyone at once.
8. **"Report" on a friend's card is 55's own, about the person:** it ends the friendship, blocks them and follows 55's Decision 9. There is no report of a share by itself. Its words are the Bible's or ours, so nobody can lose anything for a verse, only for how they treat people.
9. **A few passages show by their reference alone:** the places where someone asks to die or dies by their own hand, the second group of `DENIED_PASSAGES`. On a card, outside their chapter, they could hurt a friend in a dark hour. A tap opens the chapter, as for any verse, and nobody is told anything. The list's other groups show their words: they hold passages people love and share, such as 1 Corinthians 13:4–7 and John 14:1–3, which are only wrong as an answer to a heavy moment.
10. **The bell** stands at the top of the view, beside "Friends options", with a dot while something is new. It opens "From your friends": one line for each friend and kind, with its latest time, for 30 days, the newest first, at most fifty. The kinds: would like to be friends; said yes; asked for prayer; prayed for the person; a prayer they had prayed for was answered; put a heart on what they shared.
    - **Nothing is written for it.** The lines are read from what is there already, so a line goes when its cause goes. Only the time of the newest line seen is kept.
    - Opening the bell marks them seen; the new ones keep a dot until the person leaves the screen. A tap goes back to the view, to the part that holds it.
11. **No new notification.** 55's one switch and the five sentences of 55 and 56 stay. Their taps now open the view at the right part too.
12. **Analytics:** `friend_share_sent { kind: "verse" | "plan" }` and `friend_reaction_sent {}` (a heart given, not one taken back), each once the server has done it. Never which verse, which plan or who. `FriendInbox` does not join `TRACKED_SCREENS`, like every friends' screen.
13. **The export and the deletion.** The export (schema version 13) holds the person's own shares (the reference or the plan's name, when, and the dates friends put a heart on it) and the dates of the hearts they gave: no friend's name. Everything goes with the account, and with "Leave Friends".

## Out of scope

Left out of the first version, to be added if the owner asks:
- reading shared by a switch ("finished day 12 of …"): friends would learn every day what someone reads, and what a short plan is about is private. People who read together have their group for it;
- a line beside a verse ("This spoke to me today."), and fixed lines as an answer;
- muting a friend, and a switch for each kind of notification;
- a share to some friends only, older shares, a card when two people become friends;
- sharing from the verse of the day's sheet (Decision 1).

Not planned: comments, messages, public feeds, stories, read receipts, ranking, passing on a friend's share.

## What you do yourself (step by step)

**Before the implementation: one yes,** to the migration of step 1. It adds two tables, one for what a person shared (a verse's place or a plan, never words) and one for the hearts, and the time each person last opened the bell. Your yes to implementing this prompt, given after reading this line, counts as that yes. There is nothing to set up and nothing to pay. Both `.env.local` files were checked by name on 2026-12-23: no key is missing, and this step needs no new one.

**A. After the implementation, before the walk-through (about 12 minutes).** The agent tells you when, one step at a time.
1. **The migration on development (3 minutes).** Open https://supabase.com/dashboard, click the development project, then **SQL Editor** and the **+** for a new query. The agent has put the migration on your clipboard, with a line at its top that stops anywhere but development: press **Ctrl+V**, then **Run**. Only this one: an older migration run again would bring old rules back. It worked when it says "Success. No rows returned". If it says "Wrong project", you are in production and nothing happened. Reply "done".
2. **The two self-tests (3 minutes).** The same way, each in a new query: `supabase/tests/rls_selftest.sql`, then `supabase/tests/preflight.sql`. The agent's copy of the first ends in one row (how many checks, passed and skipped); none may have failed. Send a screenshot of each.
3. **The deploy (3 minutes).** In PowerShell, in the repository's folder: `node $HOME/Downloads/GraceHush-tools/owner-deploy-57.cjs`. The agent writes it during the implementation. It stops when the migration is not there, deploys `friends` and `export-data` to development, checks them from outside and saves the database types. It worked when the last line is "ALL STEPS OK". Reply "done".
4. **The dev server (2 minutes).** **Ctrl+C** in its terminal, `npx expo start -c --dev-client`, then close GraceHush fully on the iPhone and open it again.
5. **The second account.** Your yes to the agent signing in "Test Reader" from this PC. Your iPhone stays signed in as you.

**B. Production: the whole of release 1.7.** Only on your own words, after the three walk-throughs, and after the production steps of 1.5 (the reading groups), of 1.6 (prompts 43b, 51, 54, 52 and 53) and of prompt 50c (leaders approve posts first, in this same release), because `export-data` and `delete-account`, deployed below, also read their tables. No new key is needed. People who have GraceHush notice nothing until they install 1.7. The agent guides you one step at a time.

1. **The readers (5 minutes of yours, any time after the walk-through).** The agent sends you the link of a private page, "Friends: every word" (step 4 says what is on it). On the page click **Share**, type a reader's email address, choose **Contributor** for someone in your Claude team or **Editor** for anyone else (nobody else's answers are saved), and send it. The lead gets it too. When they have answered every row, reply "read": the agent reads the answers from the page and makes the changes. Friends is not switched on before that.
2. **The database (10 minutes).** At https://supabase.com/dashboard click the **production** project, then **SQL Editor**. The agent puts three files on your clipboard in turn, each for a new query: the migrations of 55, 56 and 57. For each: **Ctrl+V**, **Run**, "Success. No rows returned", reply "done". Each once, in this order. "Wrong project" means you are in development and nothing happened. Then the two self-tests, as in A2.
3. **The deploy, with Friends still off (5 minutes).** In PowerShell: `node $HOME/Downloads/GraceHush-tools/owner-deploy-57-production.cjs`. It takes the functions from the commit of this release, and stops before anything when production lacks a table they read (`backend.md`), or when one of `CLERK_SECRET_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` and `EXPO_ACCESS_TOKEN` is not there by name. It deploys `friends`, `register-push`, `export-data` and `delete-account`, and no other function. "ALL STEPS OK" at the end; reply "done".
4. **The switch and the website, on the same day, after the readers' yes (15 minutes).**
   1. `node $HOME/Downloads/GraceHush-tools/owner-deploy-57-production.cjs --on`. It says "FRIENDS IS ON".
   2. The agent puts the words of 55, 56 and 57 into the Terms and the privacy policy, sets `FRIENDS_ON_SITE` to true and builds the website again.
   3. Open https://dash.cloudflare.com/?to=/:account/pages/view/gracehush-site and sign in if it asks. Click **Create deployment**, then **folder**, single-click the repository's `site` folder, and check that the Folder box says `site`. Chrome asks to upload its files: click **Upload**. Keep **Production** and click **Save and deploy**. Wait for "Success", then reply "uploaded".
   4. The agent compares every live page with the folder, and waits until Apple's copy of the website's list has the new address (usually within an hour, sometimes a day). **The 1.7 build is installed only after that:** an iPhone reads the list when GraceHush is installed or updated.
5. **The 1.7 build, only on your own words.** It is a separate instruction; a yes to anything above is not one.
6. **The link, on that build (5 minutes).** In GraceHush: Bible, Friends, "Get started", "Share my link", and send it to yourself in Messages. Tap it there. GraceHush opens and says "This is your own link." Then, with someone who has the same build: they tap your link and ask, your iPhone shows "… would like to be friends.", you tap it and accept. Send a screenshot of each. Development can show neither a link tapped in Messages nor production's notifications. (Someone who still has 1.6 and taps a friend's link may see GraceHush open and nothing more, until they update it.)
7. **App Store Connect, on the day you submit (20 minutes).** At https://appstoreconnect.apple.com click **Apps**, then **GraceHush**.
   1. **App Privacy** (in the list on the left). Beside **Data Types** click **Edit**, tick **Contacts** and continue. Apple counts a "social graph" as contacts, and that is who your friends in GraceHush are; the phone's address book is never read. Click **Contacts** in the list: used for **App Functionality** only; **Yes**, linked to the person's identity; **No**, not used for tracking; **Save**. Then **Publish**, and **Publish** again. The rest of what Friends keeps (name, picture, words, account ID) is in your answers already.
   2. **Age rating:** **App Information** (under General), then **Edit** for the Age Ratings (Apple puts it at the top of the page). **User-Generated Content** and **Messaging and Chat** stay **Yes**, as the groups made them. **Social Media: No**, by Apple's own words ("visibly spreads content to many users"): what a person shares reaches only the friends they said yes to, and nobody can pass it on. If Apple sees it otherwise, change it to Yes: the rating is 18+ either way. Leave the override at **18+**, then **Save**.
   3. **The review note:** on the page of version 1.7, under **App Review Information**, paste the text the agent gives you into **Notes**. It says where Friends is, that both people say yes, that every name and request is checked before anyone sees it, that reports act at once, and where Report and Block are.
   4. **A recording for the reviewer,** who has only one account (5 minutes, made before on the development build). On the iPhone: Settings, Control Center, add **Screen Recording**; swipe down from the top right corner and tap the record button. The agent then drives the app for about a minute with made-up words: a request, "Accept", a prayer request, "I prayed", a verse, and the sheets of "Report" and "Block" opened and closed. Stop, and add the file under **Attachment**, below the notes.
8. **If something goes wrong later:** the same tool with `--off`. Every action stops at once, the chips leave each phone the next time it asks (once a day), and nothing is deleted.

## Steps

### 0. Baseline

Run Part A before changing anything and write the counts down: lint; typecheck; the Deno suites and `export-data`'s; the Node suites `friends`, `bible-marks`, `reading-plans`, `notifications` and `analytics`; PGlite with and without `--negative`. Write the new tests first and see each fail for its reason.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_friend_shares.sql`, after 56's, safe to run twice, deleting nothing, ending with `notify pgrst, 'reload schema'`. The review proved this shape in PGlite after 56's: 34 checks more, and each of 15 broken variants caught.

- **`friend_shares`:** `id` (made by the database), `user_id` (cascading from `friend_profiles`), `book`, `chapter`, `first_verse`, `last_verse`, `plan_id` (a plan of `reading_plans`), `created_at`. One check: a place or a plan, never both and never neither; the book as `bible_marks` checks it, the chapter 1 to 150, the verses 1 to 176 and running forward. An index on `(user_id, created_at)`. No column could hold words.
- **`friend_share_hearts`:** `share_id` and `user_id` (cascading from `friend_profiles`), both the primary key, `created_at`; an index on `user_id`.
- **`friend_profiles.inbox_seen_at`** (now, to begin with).
- **Functions** (`security invoker`, empty `search_path`, `service_role` alone):
  - `share_with_friends(p_user, p_book, p_chapter, p_first, p_last, p_plan)`: the person's `users_profile` row locked; `nobody` when they have no friend; the same place or plan again takes the present time and keeps its hearts, anything else is a new row; then the person's rows beyond the newest three, and any older than 30 days, are deleted; `shared`.
  - `heart_share(p_user, p_share, p_on)`: the share held `for key share`, so one that is being replaced cannot fail half way; `invalid` when it is gone, past its 30 days or not a friend's; else `ok`, for a heart that was there already too.
  - `friend_feed(p_user)` (stable, jsonb): of the last 30 days, the person's own shares and the newest 20 of their friends', the newest first: the id, who, the place or the plan, when, whether this person put a heart on it, and who did, on their own alone.
  - `friend_inbox(p_user)` (stable, jsonb): `seenAt`, and `items` (`kind`, who, the latest time) of `request`, `friend` (told only to the one who had asked: 55's `asked_by`), `asked`, `prayed`, `answered` and `hearted`. Prayer requests go through 56's `prayer_request_shown`, everything else through the friendship of today.
  - Removing one's own share and moving `inbox_seen_at` forward are single writes by the function, filtered by the person.
- **Row level security** on, nothing granted to the app or visitors, no policy, as in 55.
- **`rls_selftest.sql`** continues, `selftest_` fixtures only: no friend; a stranger; the same verse again with its hearts; the fourth share; the 30 days; a heart seen by the sharer alone; one's own share still there under twenty newer; a passage that runs backward, a verse with a plan; each kind of line, its end, and one line for two prayers of one friend; the yes told to the asker alone; a friendship that ends; the cascades. A broken variant for each guard; a row in `preflight.sql`; the two tables in the list of those left empty.

### 2. The server

- **`friends`** gains four actions, each behind the switch and the bar, for someone in Friends. `home` also answers `shares` (`friend_feed`) and `inbox` (`friend_inbox`), asked together with the rest.

  | Action | What it does |
  | --- | --- |
  | `share` `{ verse: { book, chapter, first, last } }` or `{ planId }` | the book has the chapter (`_shared/bible/books.ts`), or the plan is in the catalog (`planInfo`); `{ ok: true }`, or `NOT_FOUND` when the person has no friend |
  | `remove-share` `{ shareId }` | the person's own; `{ ok: true }`, whether it was still there or not |
  | `heart` `{ shareId, on }` | `{ ok: true }`, or `NOT_FOUND` |
  | `see-inbox` `{ at }` | the time of the newest line that was shown, never later than now; it only moves forward; `{ ok: true }` |

- **`process-entry/heavy.ts`:** the group "Someone asking to die, or a death by their own hand" becomes a constant of its own in that file, `DEATH_PASSAGES`, which `DENIED_PASSAGES` spreads, with `isDeathPassage(ref)` beside `isDeniedPassage(ref)`. It stays one list, and a test holds `DENIED_PASSAGES` equal to what it was, so a heavy moment is unchanged and `process-entry` is not deployed for it. `home` marks a share that touches the group `referenceOnly`.
- **The log:** `GroupAction` gains the four actions. Never a place, a plan, a name or an id.
- **`export-data`:** Decision 13, in the JSON and the Markdown. `delete-account` does not change: the tables go with `friend_profiles`.
- **The contract** changes in both files, so the functions and the app go in **one commit**. **Deployed:** `friends` and `export-data`, after the migration.
- **Deno tests:** each action and refusal, with the switch off and a bar first; a share with words in it, with both kinds, with a chapter the book does not have or a plan nobody has, each refused; `hearts` on one's own share alone; `referenceOnly`, and 1 Corinthians 13:4–7 without it; no push for a share or a heart, and no call to Google; the log; the export without a friend's name.

### 3. The app

- **`data/friendFeedRepository.ts`** (new), on 55's repository and its `GroupOutcome`: share, remove, the heart (shown at once, taken back with a line when it could not be sent), the bell's "seen", and the two events. `home` is read again after a share and a removal.
- **`components/friends/ShareWithFriendsDialog.tsx`** (new): given a verse, a plan or null, it draws Decision 2's `ConfirmDialog`, keeps the spinner in its button while it sends, and hands the line to the screen's `Toast`.
- **`SelectionBar`:** the cell "Friends" (`person.2`, Android `group`) after Share, shown by the two flags `useFriendStore` keeps on the phone (`enabled`, `joined`). The selection ends once the verse is shared; "Not now" keeps it. Nothing else in the bar changes.
- **`FinishCard`:** an optional `onShare`. With it, a text button "Share with friends" follows the ways on, a group's too. `BibleScreen` and `ReadingPlanScreen` pass it, but not for the plans of Decision 1's exception; `ReadingCard` never does.
- **`components/friends/SharedCard.tsx`** (new): a white `card` with the picture, the name or "You", the time (`formatEntryTimestamp`), and "Shared a verse" or "Finished a reading plan" as its eyebrow.
  - **A verse:** its words (`markedText`, at most six lines), the reference and the translation. A tap opens the chapter at the verse.
  - **A plan:** its name (`planName`). A tap opens it through `useOpenPlan()`.
  - Under it, the heart (a friend's) or who put one (one's own), and a menu with "Report" or "Remove".
- **The words** come from `readChapter`, one ask a chapter, one after the other, for the cards on show only, and again when the person changes their translation. With no connection and no chapter on the phone, or for `referenceOnly`, the card shows its reference alone; for a verse the translation leaves out, 52's line.
- **`FriendsView`:** the bell in the first row (`bell`, Android `notifications`, a 44-point target), and "What friends shared" where Decision 5 puts it.
- **`screens/friends/FriendInboxScreen.tsx`** (new; `FriendInbox`, no params, pushed): the lines as rows in one card, each with the picture, the sentence and the time. It is drawn from what `home` answered, so it opens at once, offline too.
- **The part to open at:** one field in `useFriendStore`, set by a line of the bell and by the taps of 55's and 56's five notifications: `request` the people waiting; `asked` and `answered` "Asked of you"; `prayed` "Your requests"; `hearted` "What friends shared"; `friend` "Your friends". The view scrolls there once `home` has answered, at once under Reduce Motion, and forgets it.
- **States.** Loading and offline as in 55. A share or a heart whose cause is gone reads the list again. The switch gone off while the dialog is open: 55's line.
- **VoiceOver:** a card reads as one ("Anna shared a verse. Today, 3:12 PM." then the words and the reference), with the hint "Opens the chapter"; the heart says whose share it is and whether it is given; the bell says "something new" while it has its dot.

### 4. The words that wait, and the readers' page

- **For the Terms and the policy,** beside 55's and 56's in `docs/build-log.md`. Terms, the bullet "Friends": a verse or a finished plan can be shared, all friends see the last three for 30 days, a heart is seen by the sharer. Privacy policy: what a share holds (a place or a plan, and when) and who sees it; hearts; the bell, made from the same records; how long each is kept; the two events; the export and the deletion. Part B4 publishes all three prompts' words. The Terms (section 19) and the policy (section 12) promise to tell people of a significant change: 55's set-up screen does it, with the rules, what friends see and the link to the Terms, before anyone takes part.
- **The readers' page** (the pack that 55 and 56 speak of): a private page built by a script (`$HOME/Downloads/GraceHush-tools/friends-57/build_page.cjs`, on the model of `verse-of-day-51/build_page.cjs` beside it) from the app's own files, never typed, with Approve, Change and Question on every row. It holds, in this order:
  1. every sentence of `copy.friends`, by screen, and prompt 50c's `copy.groups.approval`, the five notifications, the website's friend page and the rules line;
  2. **the four heavy moments, as the person meets them:** a name for friends, a prayer request, the line of an answered prayer, and the copy in one's own Prayers. For the first three the private sheet's words, the help line of each kind (`crisis`, `harm_others`, `abuse`, `emergency`) in the United States and elsewhere, the two buttons and what each does; for the copy, what the writer and the friends see, with the help line of its reflection. No heavy words are shown as an example;
  3. **one question of its own:** when the copy in Prayers is found heavy after the request was shared (56, Decision 9), the request leaves the friends, perhaps after one of them prayed. (a) Nothing is said, as built. (b) One kind line stands in "Your requests", for example "This one is now in your journal alone." The readers choose, and (b) is a small change to the app before the build;
  4. the requests of 56's evaluation that were marked heavy though they are ordinary;
  5. for the lead: the places of Decision 9, by reference, and the words for the Terms and the policy.

### 5. Tests for the app

`supabase/tests/friends/feed.cjs` (new), on the model of 55's `app.cjs`:
- the cell and the button with friends on and off, in Friends and not; never on Today's card, for a plan on what a person carries, or in the verse of the day's sheet;
- the dialog headed by the reference or the plan's name; "Not now" sends nothing and keeps the selection; offline, no friend yet, a failure;
- a request that holds the place or the plan and nothing else;
- the cards: a verse in each translation, the words from the phone's chapter, a chapter asked for once; offline; a passage by its reference alone; a verse left out; a calendar plan's and a short plan's name;
- the heart at once, and back when it fails; names on one's own card alone, five and "and 4 more"; no number anywhere;
- the bell: each sentence equal to the notification's, the dot, seen to the newest line shown and not beyond, one that arrives meanwhile still new; every line and every notification opening the right part;
- the two events once each, with nothing of the verse, the plan or the friend; sign-out forgetting all of it; nothing of a friend on the phone's disk.

`bible-marks/app.cjs` (the bar's sixth cell) and `reading-plans/finish.cjs` (the card's new line, and Today's without it) change with this step.

Breakages, each caught by a named check: the verse's words in the request; a friend who sees who else gave a heart; a share sent without the yes; a plan's name in an event; the button on Today's card, or after "Grief and comfort"; a passage of Decision 9 with its words; a push for a heart; the bell marking a line it never showed; a former friend's card; a fourth share kept.

### 6. Copy (`copy.friends.feed`; the readers see it on their page)

- **Sharing:** the cell "Friends"; "Share with friends"; "Your friends will see this verse for 30 days, or until you share three more things."; "Your friends will see that you finished this plan, for 30 days or until you share three more things."; "Not now"; "Shared with your friends."
- **The cards:** "What friends shared"; "You"; "Shared a verse"; "Finished a reading plan"; "{names} put a heart on this."; "Remove"; "Remove this?" "Your friends won’t see it anymore."
- **The bell:** "From your friends"; "{name} would like to be friends."; "{name} is now your friend."; "{name} asked you to pray."; "{name} prayed for you."; "{name}’s prayer was answered."; "{name} put a heart on what you shared."; "When a friend asks you to pray, prays for you or puts a heart on what you shared, it shows here."
- **Refusals:** "Connect to the internet to share with your friends."; "We couldn’t share this just now. Try again."; "Add a friend first, in Friends on the Bible tab."; "We couldn’t send your heart. Try again."

## Verification

- Part A in full, as in 55, with the new suite; PGlite with and without `--negative`; the breakages; the bundle export, run alone.
- On development, the walk-through.
- In production, part B's own checks: the live pages, Apple's copy of the list, the link on the release build.

## Phone walk-through

Before B0: A1 to A5 done. The agent makes the two accounts friends through the app's functions, Test Reader asking. Cost: two names checked, under one cent. GraceHush stays open and in front.

- **B0. The start.** **Do** (agent): open Friends. **Expect:** one friend, the bell with no dot, no "What friends shared". **Read:** `home` of both accounts; the rendered view.
- **B1. A verse.** **Do** (owner): in John 3, which the agent has opened, tap verse 16 and take a screenshot; then "Friends", then "Share with friends". **Expect:** six actions, none cut; the dialog headed "John 3:16"; "Shared with your friends."; the verse as "You" under "What friends shared". **Read:** the screenshot; Test Reader's `home` holds the place and no words; `friend_share_sent` once, with `verse`.
- **B2. A heart, and the bell.** **Do** (agent): as Test Reader, `heart`; on the phone pull to refresh, open the bell, press its line. **Expect:** "Test Reader put a heart on this."; the dot; one line in "From your friends"; then the view at "What friends shared", and no dot. **Read:** the rendered words, `seenAt`, the view's place.
- **B3. A friend's shares.** **Do** (agent): as Test Reader share Psalm 23:1–3, John 15:5, 1 Kings 19:4 and Philippians 4:6–7, in this order; on the phone refresh, give the newest a heart, press it; choose another translation in the chapter, come back, and choose the first again. **Expect:** three cards of Test Reader's, Psalm 23 gone, 1 Kings 19:4 by its reference alone; the words of the others equal to the chapter's, in each translation; the chapter open at the verses. **Read:** the cards against `readChapter` (equal or not), the route's reference; Test Reader's `home` names the owner on its share; `friend_reaction_sent` once.
- **B4. A finished plan.** **Do** (agent): open a finished plan of the account from "Earlier journeys", press "Share with friends" twice (the button, then the dialog's). **Expect:** the dialog headed by the plan's name; then the card with that name, which opens the plan. **Read:** the rendered dialog and card; Test Reader's `home` holds the plan's id alone. With no finished plan on the account the suite carries this, and the report says so.
- **B5. It ends.** **Do** (agent): "Remove" on one's own verse; then "Remove friend" on Test Reader. **Expect:** the verse gone from Test Reader's `home`; then nothing of either on the other's side, and no line of theirs in the bell. **Read:** both `home`s.
- **B6. Clean up.** **Do** (agent): leave Friends on both accounts. **Expect:** `joined: false` for both and nothing left. **Read:** both `status` and `home` answers.

Not verified on the phone: "Report", which stays on an account's record for good (55's self-tests carry it); the 30 days; what VoiceOver says (the agent reads the labels and the order); the link tapped in Messages and production's notifications (part B6).

## AGENTS.md updates

- The core `AGENTS.md`: "Project in brief" gains what friends share and the bell. Copy it to `prompts/AGENTS.md` and check the size.
- In `docs/rules/`:
  - `screens.md`, 12d: what friends share, the bell, the order of the view; 12: the bar's sixth cell; 12b: the finish card's line, and Today's without it.
  - `data-and-sync.md`, "Friend Data Rules": a share is a place or a plan, three at a time; hearts; the bell read from what is there.
  - `database.md`: the two tables, the functions' words, `inbox_seen_at`.
  - `backend.md`: the four actions, what `home` answers, the deploy order.
  - `crisis-safety.md`: the passages a friend's card shows by their reference alone, and why.
  - `notifications.md`: no push for a share or a heart; the part a tap opens.
  - `privacy-and-analytics.md`: the two events; the bell is not tracked. `navigation.md`: `FriendInbox`.
  - `testing-and-release.md`: the new suite; "Friends, before 1.7 is submitted": guideline 1.2, "Contacts" in App Privacy, the age rating's answers, the note and the recording, the website before the build.
- `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
