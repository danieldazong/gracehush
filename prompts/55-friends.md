# 55 · Friends (release 1.7)

Read AGENTS.md first and follow it strictly. This step lets people see each other: read `crisis-safety.md` ("Reading groups' heavy moments") and `privacy-and-analytics.md` before any change.

The first of the three prompts of release 1.7: friends (55), praying for each other (56), what friends share and the bell (57). The frame of the Bible tab is in prompt 51; this prompt adds its "Friends" view. On Bible.com people add friends, get suggestions and follow what friends do. GraceHush does it more gently:
- two people are friends only when both say yes, and nobody can be looked up;
- a name is screened before anyone sees it;
- a block ends everything between two people, and reports act at once.

It needs one migration, one new Edge Function (`friends`), changes to `register-push`, `export-data` and `delete-account`, and app code. No dependency, no native change and **no new development build**: the app already claims `gracehush.com` (`app.json`, `applinks:gracehush.com`). A new path under it lives in the website's association file, which an iPhone reads when the app is installed or updated, and again about once a week (Apple, "Supporting associated domains" and TN3155).

Status: built 2026-12-24, on the owner's yes to the migration and to the three choices (Decisions 2, 6 and 9) as written; its entry in `docs/build-log.md` says what was decided on the way and holds the words for the Terms and the policy. Drafted 2026-12-21, reviewed 2026-12-23. Part A is done and the walk-through B0 to B8 passed on development on 2026-12-25 (the entry after it in the log). The owner approved the words the same day. Its part B is in prompt 57.

It is built behind a new server switch, `FRIENDS_ENABLED`, off in production. 55, 56 and 57 go to production together, after 57: its part B holds the order, the website, the readers' look at every word, and the switch.

## What is there today

| What | Where |
| --- | --- |
| How a group's name or post is checked: the phrase list and the model's screening ("uncertain" and a blocked request are heavy), then the action's own rules, then the kindness check. It answers `{ heavy, helpKind }`, `{ refused: true }`, or nothing when the words are clear. The same file has the door, the body's fields and the one log line | `_shared/groups/request.ts` (`screenAndCheck`, `serveGroupRequest`, `readGroupBody`, `textField`, `userIdField`, `timedDb`) |
| The invitation code: 8 characters with no look-alikes, drawn again when taken | `_shared/groups/code.ts` (`makeInviteCode`, `normalizeCode`); on the phone `utils/groupCode.ts` (`readInviteCode`, `inviteCodeFromUrl`, `inviteLink`) |
| The invitation link `https://gracehush.com/join/{code}`. The code waits in memory until the signed-in screens are up, then the join screen opens | `services/groupLinks.ts` (`startGroupLinks`, `openPendingInvite`, called from `App.tsx`) |
| The website, with the association file (it lists `/join/*` alone), the join page and its `_redirects` rule | `docs/site/build.cjs` |
| Where a person's name and picture come from. The phone offers the first name and the last name's initial, the person may change it, and the server screens what they send. The picture's address is read from Clerk by the server (only `reading-group` does); the phone notices a changed picture when a group opens and asks for it again. A name changed at Clerk changes nothing here | `hooks/useReadingGroups.ts` (`useDefaultGroupName`), `_shared/account/clerk.ts` (`getClerkPicture`), `reading-group`'s `refresh-picture` |
| The AI permission: kept on the phone alone, so it is the app that asks before a name leaves it. The server has no record of it | `hooks/useAiPermission.ts`, `screens/journal/AiPermissionSheet.tsx` |
| Blocks: one row, `blocked_name` included, hides two people's posts from each other in every group; undone in Profile, "Blocked people", a row shown while groups are open | `user_blocks`, `group-post`'s `block`, `components/groups/BlockedPeopleSheet.tsx`, `ProfileScreen.tsx` |
| Reports answered by the database at once: a strike (`groups_upheld_at`, `groups_upheld_group`), then the bar from every group (`groups_barred_at`) on two new voices. Only accounts a week old count | `report_in_group`, `bar_from_reading_groups`, `REPORTS` in `_shared/groups/constants.ts`, the appeals tool `supabase/moderation.sql` |
| Push: a token is kept only for an account in a current group; the sender; the sentences; the question on a phone that never answered | `register-push`, `services/pushRegistration.ts`, `_shared/push/expo.ts` (`pushToTokens`), `_shared/push/words.ts`, `_shared/groups/push.ts`, `components/groups/GroupNotifySheet.tsx` |
| A group's members, read by the phone under row level security (a block hides them both ways) | `data/groupRemote.ts`, `reading_group_members` |
| The Bible home: `ScreenHeader`, then one `ScrollView` | `screens/bible/BibleScreen.tsx` |
| The pieces to use again: the control with a count badge, the menu, the confirmation, the avatar, the name field, the private sheet, the name sheet, the report sheet, the rules line | `components/SegmentedControl.tsx`, `components/prayers/PrayerMenuSheet.tsx`, `components/ConfirmDialog.tsx`, and in `components/groups/`: `MemberAvatar.tsx`, `GroupTextField.tsx`, `GroupHeavySheet.tsx`, `GroupNameSheet.tsx`, `GroupReportSheet.tsx`, `GroupRules.tsx` |
| The export (schema version 10 after prompt 52) and the deletion's own lists. The export never holds another person's name or id | `_shared/account/userData.ts`, `export-data/archive.ts`, `delete-account/lifecycle.ts` (`GROUP_TABLES`) |

## Goal

In the Bible tab's new "Friends" view, a person adds the people they pray and read with: by a link, by a code, or from the people in their reading groups. Both say yes. Friends see each other's name and picture, and nothing else until someone chooses to share it (56, 57). Anyone can be removed, blocked or reported at once.

## Decisions

1. **One machine with the groups.** Used as they are: the screening and the kindness check (unchanged, so their evaluations still hold), the code maker, `user_blocks`, the bar, the push sender, the tokens and the sheets. New: the function `friends`, four tables and the report rules among friends. The groups' SQL functions are not changed, so their tests still prove them: two triggers carry a block and a bar over to Friends, whichever path made them.
2. **Friends when one asks and the other says yes** (waits for the owner's yes; built so meanwhile). A link or a code asks, and so does "Add" beside someone from a group; when each has asked the other, they are friends at once. Opening a link does not make friends by itself: a link is easily forwarded, and from prompt 56 on friends see prayer requests, so the person who shared it says yes to each one.
3. **The chips.** While friends are open, a `SegmentedControl` sits at the top of the Bible home: "For you" (everything the home shows today, unchanged) and "Friends", with the number of people waiting for an answer as its count. It opens on "For you"; the choice lives in memory. With the switch off, unknown or gone off, there are no chips and the home is as today. Choosing "Friends" stops the verse of the day if it is being read (`stopVerse`), because its card has left the screen.
4. **A name for friends.** "Get started" asks for one thing: the name friends will see (1 to 40 characters, `useDefaultGroupName()` to begin with), with what friends see and the group rules above the button. The name goes through `screenAndCheck`, like a name in groups: a heavy one is never kept, and its writer alone sees the private sheet with the help line; a refused one says "This name can’t be used." The picture is the account's, read from Clerk by the server, or initials. It is a separate name from the one in groups, and it can be changed later the same way. Having this row (`friend_profiles`) is what being in Friends means.
5. **The link and the code.** Each person has one code, made with their name, and the link `https://gracehush.com/friend/{code}`. "Share my link" opens the system share with both (the web page has no script and cannot read the code from its address). Opening the link, or typing the code under "Have a code?", shows that person's name and picture and "Add {name} as a friend". "Make a new link" retires the old one. A code nobody has, a block either way and a barred person all give one answer, "This invitation isn’t valid anymore.", so a block is never told.
6. **People you may know are the people in your groups, and nobody else** (waits for the owner's yes; built so meanwhile). They already see each other there. The phone makes the list from the members it can read: not oneself, not a friend, not someone blocked (row level security leaves them out), each with "Reads with you in {group}" and "Add". Five show, then "Show all". No contacts, no location and no search. No friends of friends either: at launch hardly anyone has one here, and it would tell people who knows whom.
7. **Requests.** The other person sees the name and picture with "Accept" and "Not now", and a menu with "Block" and "Report". "Not now" hides the request and tells the asker nothing; if they later ask back, that is a yes. A request ends quietly 30 days after it was sent and can then be sent again. Someone asked who is not in Friends yet sees only that a person is waiting, until they have a name of their own.
8. **The list is the whole of it.** Each friend is a row: picture, name, "Friends since December 2026", and a menu with "Remove friend", "Block" and "Report". "Friends options" holds "Change my name", "Make a new link", "Turn notifications off" (or on) and "Leave Friends", which deletes everything of the person's in Friends.
9. **Reports act by fixed rules, and no report waits for a person** (prompt 50b's principle; the numbers wait for the owner's yes; built so meanwhile).
   - **At once, for the reporter:** the friendship ends and the person is blocked (a `user_blocks` row, undone in Profile). The sheet says so before the reasons. The person is not told.
   - **Two people** with accounts a week old: the person can no longer ask anyone, and their waiting requests end (`users_profile.friends_closed_at`). The friends who said nothing stay.
   - **Two more, who had reported nothing about them before that:** barred from Friends and from every group. The same two people can never do it.
   - **Someone already struck in a group** is barred at the first two, when both reported nothing in that group.
   - Three reasons, the groups' own: "Unkind or hurtful", "Inappropriate", "Spam". "I’m worried about this person" comes with prompt 56, where there are words to worry about.
10. **A block or a bar from anywhere counts here.** Blocking someone in a group ends the friendship and every request between the two. A bar from the groups removes the person from Friends, and a barred person cannot come back in. Lifting a block or a bar does not bring friends back: they ask again.
11. **Limits, held by the server alone:** 150 friends, 20 requests waiting at a time, 30 days a request.
12. **Two notifications:** "{name} would like to be friends." and "{name} is now your friend.", with the screened name and nothing else, and one switch for all of Friends (`notifications_on`, on). A tap opens the Friends view. A phone's token is now kept while the account is in a group **or** in Friends.
13. **Who can learn what.** A friend: your name, your picture, since when. A friend of a friend: nothing, not even that you exist. Someone with your link: your name and picture. Someone in your group: what they already see there; "Request sent" looks the same whether or not you use Friends. GraceHush is for adults (Terms, section 1), here as in the groups, and nothing new asks an age.
14. **The app reads through the function alone.** The four tables are the server's: row level security on, nothing granted to the app, no policy to get wrong. Names and pictures of friends live in the phone's memory for the session, never on its disk, as the groups' members do.
15. **Analytics:** one event, `friend_added {}`, sent by the phone whose tap made two people friends, once the server has done it. No friends' screen joins `TRACKED_SCREENS`. A heavy name's "Keep it in my journal" opens New Entry with `words`, as the groups' sheets do, so prompt 54's quiet stretch covers it: no screen and no event until the person is back.
16. **The export and the deletion.** The export (schema version 11, `friends`) holds the person's name for friends, the day they joined, the date each friendship began and the date of each request they sent: no other person's name. Everything goes with the account, and with "Leave Friends": the person is simply no longer in anyone's list, and nothing says why.

## Out of scope

Left out of the first version, to be added if the owner asks:
- friends of friends among "People you may know", and a switch to be found by them;
- a page for one friend, and a page for requests (the list holds both);
- showing initials in place of the account's picture;
- groups made from friends.

Not planned: messages between friends, public profiles, follower counts, contacts, search. Prayer requests are 56; the feed, reactions and the bell are 57. Android waits for the App Store.

## What you do yourself (step by step)

**Before the implementation: one yes,** to the migration of step 1. It adds four tables (names for friends, who is friends with whom, the requests, the reports), which the app itself cannot read, and one date on a person's profile. Your yes to implementing this prompt, given after reading this line, counts as that yes. When you can, answer the three choices too: Decisions 2, 6 and 9.

There is nothing to set up. Both `.env.local` files were checked by name on 2026-12-23: every key this step uses is there (`CLERK_SECRET_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `EXPO_ACCESS_TOKEN`). **No new key is needed.** The new switch is set for you by the tool in A3.

**A. After the implementation, before the walk-through (about 15 minutes).** The agent tells you when, one step at a time.
1. **The migration on development (3 minutes).**
   1. Open https://supabase.com/dashboard, sign in if it asks, and click the development project.
   2. In the bar on the left click **SQL Editor**, then the **+** for a new query.
   3. The agent has put the migration on your clipboard, with a line at its top that stops anywhere but development. Click in the empty editor, press **Ctrl+V**, then click **Run**. Only this one: an older migration run again would bring old rules back.

   It worked when it says "Success. No rows returned". If it says "Wrong project", you are in production: nothing happened, so go back to 1. Reply "done".
2. **The two self-tests (3 minutes).** The same way, each in a new query, when the agent says it is on your clipboard: first `supabase/tests/rls_selftest.sql`, then `supabase/tests/preflight.sql`. The agent's copy of the first ends in one row: how many checks there are, how many passed, and how many were skipped (0, or 3 on a day the app has not been opened). None may have failed. Send a screenshot of each result; neither shows a secret.
3. **The deploy (5 minutes).** In PowerShell, in the repository's folder, run `node $HOME/Downloads/GraceHush-tools/owner-deploy-55.cjs`. The agent writes this tool during the implementation. It stops before anything when the migration is not there, deploys `friends`, `register-push`, `export-data` and `delete-account` to development, sets `FRIENDS_ENABLED=true` there, checks each function from outside and saves the database types for the agent. It worked when the last line is "ALL STEPS OK". Reply "done": the agent reads the rest itself.
4. **The dev server (2 minutes).** In its terminal press **Ctrl+C**, then run `npx expo start -c --dev-client`. On the iPhone, close GraceHush fully (swipe it away in the app switcher) and open it again.
5. **The second account.** Say yes to the agent signing in the test account ("Test Reader") from this PC, as in the groups' walk-throughs. Your iPhone stays signed in as you.

The website is not uploaded for this step. An upload publishes every page, so the friend page is left out of what the script builds until 57 (step 4), in case the site goes up for 1.6 meanwhile.

**B. Production: nothing here.** It is in prompt 57, part B. One thing for the agent: from this step on, `register-push`, `export-data` and `delete-account` in the repository read tables that production does not have yet, so a production deploy of 1.5 or 1.6 that is still to come takes them from the commit of its own release (`backend.md`).

## Steps

### 0. Baseline

Run Part A before changing anything and write the counts down: lint; typecheck; the Deno suites and `export-data`'s; the Node suites `reading-groups`, `notifications`, `analytics`, `profile-sync`, `journal-data`, `account` and `deletion`; PGlite with and without `--negative`. Read the migrations of 47, 48, 50 and 50b. Write the new tests first and see each fail for its reason.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_friends.sql`, last in the folder, safe to run twice, deleting nothing, ending with `notify pgrst, 'reload schema'`. The review proved this shape in PGlite on the migrated database (79 checks; 19 of 20 broken variants caught, and the twentieth, the app allowed to run `friends_home`, opens nothing because the tables behind it are closed to it).

- **`users_profile.friends_closed_at`** (timestamptz, null). It is on the profile and not on the row below, so leaving Friends and coming back does not clear it. The app reads it on its own row through the table's grant, as `groups_upheld_at`, and never writes it.
- **`friend_profiles`:** `user_id` (primary key, cascading from `users_profile`), `display_name` (1 to 40), `picture_url` (null or Clerk's image host, the groups' check), `code` (unique, the groups' alphabet and length), `notifications_on` (true), `created_at`.
- **`friendships`:** `user_low` and `user_high`, each cascading from `friend_profiles`, `asked_by` (which of the two asked first: 57's bell tells that one alone), `created_at`; primary key the pair, with `user_low collate "C" < user_high collate "C"`, so a pair is one row whoever asked; an index on `user_high`.
- **`friend_requests`:** `from_id` (cascading from `friend_profiles`), `to_id` (cascading from `users_profile`: the person may not be in Friends yet), `created_at`, `passed_at` ("Not now"); primary key `(from_id, to_id)`, never oneself; an index on `(to_id, created_at)`.
- **`friend_reports`:** `id`, `reporter_id` and `reported_user_id` (both cascading from `users_profile`, never the same), `reason` (`unkind`, `inappropriate`, `spam`), `created_at`, `resolution` (`noted`, `closed`, `barred`), `overturned_at`; one report per reporter and person for good.
- **Functions** (`security invoker`, empty `search_path`, `service_role` alone). Every one that changes something between two people first takes both `users_profile` rows `for no key update`, ordered by id, in one helper (`lock_friend_pair`). So two people asking each other at once, two accepts near the 150th friend, or a block during an accept run one after the other, and the second sees what the first did.
  - `ask_friend(p_user, p_code, p_to)`, with exactly one of the last two. In this order: `invalid` (no such code or person), `self`, `no_profile`, `invalid` (a block either way, or the other is barred), `friends` (already), then, if the other had asked first, `made` (or `full`); then the way in (the code is still theirs, or both are current members of one group, else `invalid`), `closed`, `waiting` (already asked), `full` (150), `limit` (20), `asked`. It clears the asker's requests older than 30 days before it counts.
  - `answer_friend_request(p_user, p_from, p_accept)`: `friends`, `gone` (no request waiting: ended, passed, blocked), `passed`, `no_profile`, `full` (either person), `made`.
  - `report_friend(p_user, p_reported, p_reason)`: only a friend or someone who asked the reporter (`invalid` otherwise, nothing kept). It keeps the report (`already` for a second), inserts the block, counts the reporters whose account is 7 days old and whose report was not overturned, and from two on calls `strike_friend`.
  - `strike_friend(p_person, p_voices)`: Decision 9's two levels in one place, because 56 uses it too. A voice is new when it had made no report about the person before `friends_closed_at`; for the first action against someone struck in a group, when it reported nothing in `groups_upheld_group`. It bars through `bar_from_reading_groups`.
  - `friends_home(p_user)` (stable, jsonb): `me` (name, picture, code, notifications; null when not in Friends), `friends` (id, name, picture, since; by name), `requests` (id, name, picture, when; the oldest 50, only for someone in Friends), `waiting` (how many wait), `asked` (the ids of the people asked, passed or not).
- **Two triggers.** After an insert on `user_blocks`: the friendship and the requests between the two go, under the same lock. After an update of `groups_barred_at` from null: the requests to the person and their `friend_profiles` row go, and the rest cascades.
- **Row level security** on for the four tables, everything revoked from `public`, `anon` and `authenticated`, no policy; the tables and functions granted to `service_role`.
- **`supabase/tests/rls_selftest.sql`** continues after its last check, with `selftest_` fixtures only: every word of `ask_friend` and `answer_friend_request`; both asking, and who asked first; "Not now" never shown to the asker; the 30 days; a member who left the group; a block from a group ending a friendship and a request; 20 and 150; the reporter's friendship and block; a new account's report not counted; two close, the same two never bar, two others do; someone struck in a group; the bar from the groups' own path; an overturned report; the account's cascade; `friends_closed_at` read on one's own row and never written by the app, as `groups_upheld_at`; the app and visitors touching none of the four tables.
- **`run-in-pglite.mjs --negative`** gets a broken variant for each guard, and its list of tables left empty the four new ones; `preflight.sql` gets a row.
- **`supabase/moderation.sql`** gains a query of the last 30 days' actions among friends, and one statement that lets a person add friends again (`friends_closed_at` cleared, the reports about them overturned). Its note says a lifted bar brings no friends back.
- **Types:** `src/types/supabase.ts` by hand, compared with the tool's download.

### 2. The server

- **`supabase/functions/friends/`** (new: `index.ts`, `handler.ts`, `words.ts`, `deno.json` as `reading-group`'s, and `[functions.friends] verify_jwt = false` in `supabase/config.toml`): POST only, the verified Clerk user, the body and the log line through `serveGroupRequest`. A new `_shared/friends/constants.ts` holds `friendsEnabled()` (`FRIENDS_ENABLED`, exactly `true`) and the numbers. `supabase/functions/.env.example` gains `FRIENDS_ENABLED`. Every action but `status` first answers `FRIENDS_OFF` while the switch is off, then `BARRED`.

  | Action | What it does |
  | --- | --- |
  | `status` | `{ enabled, joined, waiting }`: whether the person is in Friends, and how many people wait for their answer |
  | `home` | `friends_home`, as it is |
  | `set-profile` `{ displayName }` | the same name as now answers `{ ok: true }` and checks nothing; otherwise `screenAndCheck`, then the first time the row with a new code (three draws, as a group's) and the picture from Clerk (none when it cannot be read), later the name alone. `{ ok: true }`, `{ heavy, helpKind }` or `{ refused: true }` |
  | `refresh-picture` | the picture read from Clerk again: `{ pictureUrl }` |
  | `new-code` | `{ code }` |
  | `preview` `{ code }` | `{ displayName, pictureUrl, state }`, the state `self`, `friends`, `waiting` or `none`; `INVITE_INVALID` for Decision 5's three cases |
  | `ask` `{ code }` or `{ userId }` | `{ state: "asked" }` or `{ state: "friends" }` |
  | `answer` `{ userId, accept }` | `{ state: "friends" }` or `{ state: "passed" }` |
  | `remove` `{ userId }`, `block` `{ userId }`, `report` `{ userId, reason }` | `{ ok: true }`, the same whatever was found; `block` keeps the friend's name in `blocked_name` |
  | `set-notifications` `{ on }`, `leave` | `{ ok: true }` |

- **`words.ts`** maps the database's words: `invalid` to `INVITE_INVALID` (by code) or `NOT_FOUND` (by person), `closed` to `FRIENDS_CLOSED` (403), `full` to `FRIENDS_FULL` (409), `limit` to `RATE_LIMITED`, `gone` to `NOT_FOUND`, `self` and `no_profile` to `INVALID_REQUEST`; a word it does not know is `INTERNAL`. New codes in `_shared/errors.ts`: `FRIENDS_OFF` (503), `FRIENDS_CLOSED`, `FRIENDS_FULL`.
- **`_shared/friends/push.ts`** (new), on the model of `_shared/groups/push.ts`, behind the answer: to the person asked (`friend_request`), and to the one who had asked when the friendship is made (`friend_accepted`). Only to someone in Friends with `notifications_on`; `threadId` "friends", data `{ kind }` alone. The two sentences go in `_shared/push/words.ts`.
- **`register-push`:** `save` keeps the token when the account is in a current group or has a `friend_profiles` row.
- **`export-data`** (`_shared/account/userData.ts`, `archive.ts`): Decision 16, a short "Friends" part in the Markdown, the README's line. **`delete-account`:** before the profile, `friend_requests` by `to_id`, `friend_reports` by both columns, then `friend_profiles`, which takes the rest.
- **The log** holds the allowed words and counts only: `GroupAction` gains `home`, `set-profile` and `set-notifications` (the other words are there), `ReportOutcome` gains `closed` and `barred`. Never a name, a code or an id.
- **The contract** (`process-entry/contracts.ts`, `src/types/index.ts`, `contractParity.ts`): `FriendsRequest`, the answers, the codes. The functions and the app therefore go in **one commit**.
- **Deployed:** `friends`, `register-push`, `export-data` and `delete-account`, after the migration (before it, every export and deletion would fail). No other function's behavior changes.
- **Deno tests** (the fake world, `process-entry/testing/fakes.ts`, learns the tables and the functions' words): each action and each refusal; a heavy name answers only `heavy` and the kind, and keeps nothing; no answer from the screening keeps nothing; the switch and the bar first; `preview` answering a block, a bar and a wrong code alike; the pushes' words and data, none to a person outside Friends, with notifications off or without a token; the token kept for a person in Friends and in no group; the export without another person's name; the log.

### 3. The app

- **`constants/app.ts`:** `FRIEND_INVITE_URL` (`https://gracehush.com/friend/`), the function's timeout (90 seconds, as the groups') and the five rows a list in the Friends view shows before "Show all". `utils/groupCode.ts` gains `friendCodeFromUrl` and `friendLink`.
- **`store/friendStore.ts`** (new, `useFriendStore`): kept on the phone, `enabled`, `joined` and when they were asked (two flags, no name); in memory, the chip's choice, how many wait, a friend's code from a link and the notification question. All forgotten at sign-out.
- **`data/friendRepository.ts`** (new): everything a screen asks of friends, online only, on the model of `groupRepository.ts` and with its `GroupOutcome`. The status once a day, and at once when a link arrives; `home` when the Friends view takes focus, at most once a minute, on pull and after every change, held in memory; for a person in Friends also on the Bible tab's focus, for the chip's count. The people from the groups come from `groupRemote.ts` (one read of the current members of the person's kept groups, at most 200). `friend_added` is sent here. `forgetFriendMemory()` joins `signOutCleanup()` beside `forgetGroupMemory()`.
- **The push token.** `services/pushRegistration.ts` asks "in a group, or in Friends" (`joined`) wherever it asked "in a group", so a person with no group left keeps the token Friends needs. The auth bridge reads the friends' status once a session, beside the groups'. After "Get started", a phone that never answered the question gets `GroupNotifySheet` with the friends' line, once the Friends view is back in front.
- **`screens/friends/FriendSetupScreen.tsx`** (new; `FriendSetup`, no params): the name, what friends see, the rules, "Start".
- **`screens/friends/FriendInviteScreen.tsx`** (new; `FriendInvite: { code?: string }`, one screen a code with `getId`): built as `ReadingGroupJoinScreen` is: the field, or the preview; for someone not yet in Friends the name and the rules on the same screen (the app then sends `set-profile`, and `ask` after it); then "Add {name} as a friend", and the line that says what happened.
- **Both** open `AiPermissionSheet` before a name is sent, and go on after "Allow"; "Not now" sends nothing.
- **`components/friends/FriendsView.tsx`** (new) in `BibleScreen`, under the chips, with its own pull to refresh; `BibleScreen` keeps "For you" as it is. From the top:
  1. the person's own picture and "Friends see you as {name}", with "Friends options" (`PrayerMenuSheet`) on the right;
  2. the requests waiting, when there are any;
  3. "Invite a friend" with "Share my link", the code and "Have a code?", while there is no friend yet;
  4. "Your friends";
  5. "People you may know", when there are any;
  6. the invitation, once there are friends.

  Each list shows five rows, then "Show all", so the view stays short. Not in Friends yet: one card, "Pray and read with friends", with how many people wait, and "Get started".
- **`components/friends/PersonRow.tsx`** (new): the picture, the name, a line, up to two small buttons under them and a menu, laid out as the group's "Asking to join" rows. A request has both; a suggestion has "Add" alone; a friend has the menu alone.
- **The groups' sheets take other words** as optional props, their own the default: `GroupHeavySheet` (its lines), `GroupNameSheet` (the refused line), `GroupReportSheet` (which reasons, a line above them, and what sends the report), `GroupRules` and `GroupNotifySheet` (their line).
- **Links.** `services/groupLinks.ts` reads both addresses; a friend's code waits in `friendStore` and opens `FriendInvite` as a group's opens Join. No custom scheme.
- **Taps.** `friend_request` and `friend_accepted` set the chip to "Friends" and open the Bible tab (`navigate("MainTabs", { screen: "Bible" }, { pop: true })`, as a reading reminder whose plan is gone does in `notificationRouting.ts`), and read `home` at once, however recently it was read: the notification is about something newer.
- **Profile.** "Blocked people" shows while groups or friends are open, and its section says "Groups and friends" while friends are. A block's confirmation, in a group too, says that it also ends a friendship while friends are open. No new row.
- **Analytics:** `friend_added` in `analyticsPolicy.ts`.
- **States.** Loading: `Skeleton` rows. Offline: what this session loaded, else "Connect to the internet to see your friends."; every action says its own line. A failure: the line and "Try again". The switch gone off while the view is open: back to "For you". At 320 wide and font scale 1.3 a row's buttons wrap under the name.
- **VoiceOver.** A row reads as one ("Anna, friends since December 2026"), its buttons with the name ("Accept Anna"), and the chip as "Friends, 2 people are waiting for your answer".

### 4. The website's address (written now, published with 1.7)

In `docs/site/build.cjs`, all of it behind one constant at the top, `FRIENDS_ON_SITE`, false until 57's part B: `/friend/*` beside `/join/*` in the association file; the rule `/friend/* /friend/ 200` (the folder, never its `index.html`); a new page, `friend/index.html`, hidden from search as the join page is: "A friend invited you to GraceHush", the App Store link, and "Once the newest GraceHush is on your iPhone, tap the invitation link again, or open GraceHush, choose Friends on the Bible tab, then Have a code?, and enter the code from the message." Build it once with the constant true and check the three; then with false, and check that the site is what it was. Do not ask for an upload.

### 5. The words for the Terms and the privacy policy (written now, published with the switch)

They wait in this step's entry in `docs/build-log.md` under "Friends: words for the Terms and the policy", and prompt 57 applies them with its own.
- **Terms, "7. Reading groups"** (the heading stays: the app links to it), a bullet "Friends": both people say yes; friends see each other's name and picture, and nothing else unless they share it; the group rules apply; a name is checked before anyone sees it; remove, block and report; what two and then two more reports do (Decision 9); leaving.
- **Privacy policy:** "The short version"; 1.1 (name for friends, code, friendships with their dates, requests, reports); 1.7 (who sees what, people from your groups, the link, the two notifications, blocks and reports); section 3 (Clerk's, Supabase's, Google's and Expo's rows); how long each is kept; the export and the deletion; the event; the California table.

### 6. Tests for the app

A new `supabase/tests/friends/app.cjs`, on the model of `reading-groups/app.cjs` (every call to `friends` queued by the check; no log line with a name, a code, a link or an id):
- the chips with the switch on, off, unknown and going off;
- the name: heavy (the private sheet and nothing else: no event, haptic, notice or log line, and after "Keep it in my journal" no screen and no event either), refused, unchanged, and the AI permission first, with "Not now" sending nothing;
- a link before sign-in, after it and for another code; a typed code; one's own;
- asking, being asked, "Not now", both asking; `friend_added` once, on one phone;
- people from the groups: never oneself, a friend or someone blocked; five, then all;
- remove, block and report, from a friend's row and from a request's, each leaving the list at once; a block made in a group;
- the token kept for a person in Friends with no group left, and taken back when they are in neither;
- the two taps, each reading `home` again; Profile's row; sign-out forgetting everything; nothing about a friend in the database or in AsyncStorage but the two flags.

`notifications/run.cjs` and `profile-sync` change with the token's rule and the sign-out. A suite that pins a number of events is changed by what the code now counts.

Breakages, each caught by a named check: a link that makes friends by itself; "Not now" told to the asker; a block that leaves the friendship; a suggestion from outside the groups; a heavy name kept; a push with more than the name; a report that leaves the friendship; the same two people barring someone; the token dropped with the last group; friends written to the phone's disk; another person's name in the export; a code in a log.

### 7. Copy (`copy.friends`; the readers see it in 57's pack)

- **Chips:** "For you"; "Friends".
- **Start:** "Pray and read with friends"; "Add the people you pray and read with. You both say yes before you are friends."; "Get started"; "1 person would like to be your friend." / "{n} people would like to be your friends."
- **Setup:** "Your name for friends"; "Friends see you as"; "Friends see this name and your profile picture, and nothing else unless you share it. Your journal, prayers and reflections are never shared."; "By adding friends you agree to the group rules: kind words, and no harassment, hate, sexual content, threats, spam or anyone’s private details. GraceHush removes anyone who breaks them."; "Start"; "This name can’t be used."
- **Invite:** "Invite a friend"; "Send your link to someone you pray or read with. When they ask, you say yes."; "Share my link"; "Your code: {code}"; "Have a code?"; the message "Let’s pray and read the Bible together on GraceHush: {link} My friend code: {code}"
- **Adding:** "Add a friend"; "Friend code"; "Find"; "Add {name} as a friend"; "Your request was sent. You’ll be friends when {name} says yes."; "You and {name} are friends."; "This is your own link. Share it with someone you pray or read with."; "This invitation isn’t valid anymore."
- **Requests:** "Would like to be your friend"; "Accept"; "Not now"; "This request isn’t there anymore."
- **People you may know:** "People you may know"; "Reads with you in {group}"; "Add"; "Request sent"; "Show all"; "You can’t add them right now."
- **Your friends:** "Your friends"; "Friends since {month and year}"; "Remove friend"; "Block"; "Report"; "Friends see you as {name}"; "Friends options"; "Change my name"; "Make a new link"; "Turn notifications off"; "Turn notifications on"; "Leave Friends".
- **Confirmations:** "Remove {name}?" "You won’t be friends anymore. They won’t be told."; "Block {name}?" "You won’t be friends anymore, and you won’t see each other’s posts in any group. They won’t be told."; "Make a new link? The old link and code will stop working."; "Leave Friends?" "Your friends, your requests and your link go. Your journal stays as it is."
- **Report:** "Reporting {name} also ends your friendship and blocks them. They won’t be told."
- **A heavy name:** "What you wrote is safe here. It hasn’t been shared with anyone." (the rest as in groups)
- **Notifications:** "Get a note when someone would like to be your friend."; on the server "{name} would like to be friends." and "{name} is now your friend."
- **Refusals:** "Connect to the internet to see your friends."; "Friends isn’t open yet."; "You can’t take part in Friends. If you think this is a mistake, write to {email}."; "You can’t add friends right now. If you think this is a mistake, write to {email}."; "One of you already has all the friends GraceHush allows."; "You have many requests waiting. Try again when someone has answered."
- **Profile:** "Groups and friends".

## Verification

- Part A in full: lint and typecheck with 0 warnings; every Deno check, lint, fmt (at 120) and suite, with `friends` in each command; the Node suites; PGlite with and without `--negative`; the breakages; the bundle export, run alone (AGENTS.md, "This machine").
- On development, the walk-through: two accounts become friends by a code and from a shared group, and a block ends it on both sides.

## Phone walk-through

Before B0: A1 to A5 done. The owner's development account is on the iPhone; Test Reader acts from this PC through the functions. The two share a reading group: one of the owner's if there is one, else one the agent makes on a plan the owner already follows alone (their yes) and deletes at the end. Cost: two names checked, under one cent. GraceHush stays open and in front, but for B3.

- **B0. The start.** **Do** (agent): open the Bible tab. **Expect:** signed in, this step's code, the chips "For you" and "Friends", the home under "For you" as before. **Read:** `status` answers `enabled: true, joined: false`; the rendered chips and home.
- **B1. A name.** **Do** (agent): "Friends", "Get started", leave the name offered, "Start"; (owner) "Allow" if the AI permission or the notification question shows. **Expect:** the Friends view with the name, a code and no friend. **Read:** `home` has `me`; the token is registered (`register-push` 200); the lengths of the name and the code only.
- **B2. The link.** **Do** (owner): tap "Share my link", take a screenshot, close the share menu. **Expect:** the iPhone's share menu with the message, a `gracehush.com/friend/` link and the code. **Read:** the screenshot.
- **B3. Being asked.** **Do:** the owner locks the phone; the agent, as Test Reader, sets its name and asks with the owner's code; the owner takes a screenshot of the lock screen and taps the notification. **Expect:** "Test Reader would like to be friends." and nothing more; the tap opens the Friends view with the request. **Read:** the screenshot; the route, the chip and the rendered request.
- **B4. Yes.** **Do** (agent): "Accept". **Expect:** Test Reader under "Your friends" with this month; no request left. **Read:** `home` of both accounts; `friend_added` once in the recorder.
- **B5. From a group.** **Do** (agent): the row's menu, "Remove friend", confirm; then under "People you may know", "Add" beside Test Reader; then Test Reader asks back. **Expect:** the row gone on both sides; "Reads with you in {group}"; "Request sent"; then friends at once. **Read:** the rendered rows; `home` of both.
- **B6. A block.** **Do** (agent): the menu, "Block", confirm. **Expect:** no friendship on either side; Test Reader's ask with the owner's code answers `INVITE_INVALID`; "Blocked people" in Profile names Test Reader; "Unblock" takes the name away. **Read:** both `home`s, the answer's code, the rendered sheet.
- **B7. An opened link.** **Do** (agent): hand the app the address `https://gracehush.com/friend/{Test Reader's code}` as the system would (the `url` event), then one with a wrong code. **Expect:** Test Reader's name and "Add Test Reader as a friend"; then "This invitation isn’t valid anymore." **Read:** the route and the rendered text.
- **B8. Clean up.** **Do** (agent): "Leave Friends" on the phone and `leave` as Test Reader; undo the group if it was made for this. **Expect:** `joined: false` for both and nothing left. **Read:** both `status` and `home` answers.

Not verified on the phone: the link tapped in Messages (it needs the website's upload; 57 checks it on the release build); reports, because one stays on an account's record for good (the self-tests and the suites carry them); a heavy name (nobody is asked to write one); the limits and the 30 days.

## AGENTS.md updates

- The core `AGENTS.md`: "Project in brief" gains Friends in 1.7; the stack's push line and the non-negotiable read "in a reading group or in Friends"; the crisis-safety non-negotiable names a name for friends. Copy it to `prompts/AGENTS.md` and check the size.
- In `docs/rules/`:
  - `crisis-safety.md`: a name for friends is screened as a group's name is.
  - `screens.md`, 12d (new): Friends; 12: the chips; 7: when "Blocked people" shows.
  - `data-and-sync.md`, "Friend Data Rules" (new): through the function alone, in memory only, what is asked when; sign-out.
  - `database.md`: the tables, the functions' words, the lock, the two triggers, `friends_closed_at`.
  - `backend.md`: `friends`, `FRIENDS_ENABLED`, the three codes, `register-push`'s rule, the deploy order, the log's words.
  - `notifications.md`: the two pushes, the one switch, the token's wider rule, the taps.
  - `navigation.md`: the two routes, the link.
  - `privacy-and-analytics.md`: `friend_added`; no friends' screen is tracked.
  - `auth.md`: sign-out forgets friends. `stack-and-architecture.md`: the new files and the sheets' optional words. `testing-and-release.md`: the new suite, `friends` in the Deno commands, the website's second path and its constant.
- `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
