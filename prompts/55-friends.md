# 55 · Friends (release 1.7)

Read AGENTS.md first and follow it strictly.

The fifth of the nine prompts from the Bible.com comparison, and the first of release 1.7 (55, 56, 57). The frame of the Bible tab is in prompt 51; this prompt adds its "Friends" chip. On Bible.com people add friends, see "People you may know" with mutual friends, and follow what friends do. GraceHush does better for this audience:
- friends are mutual and come by invitation or from people who already read together;
- nobody is suggested to strangers;
- every name is screened before anyone sees it;
- reports act at once by the rules of prompt 50b;
- a block ends everything both ways.

Status: draft, written 2026-12-21 on the owner's instruction (prompt 51). It has not been reviewed; the owner asks for the review pass before "Implement it". It needs a new development build (the invitation link's path). After that it waits on:
- the owner's yes to the migration (step 1) and the deploys;
- the readers' yes to the copy, the Terms of Use and the privacy policy (steps 6 and 7);
- the walk-through on two accounts (the owner's and the test account "Test Reader" of prompt 50's walk-through, with the owner's yes to sign in).

Built behind a new server switch, `FRIENDS_ENABLED`, off in production until the owner and the co-founder turn it on, as for groups.

## What is there today

| What | Where |
| --- | --- |
| Reading groups: invitation links and codes (`gracehush.com/join/{code}`, a universal link), members with a screened `display_name` (1 to 40) and an optional Clerk `picture_url`, the rules agreed to on joining | prompt 47's migration (`reading_group_members`), `reading-group`, `utils/groupCode.ts`, `services/groupLinks.ts`, `components/groups/GroupRules.tsx`, `MemberAvatar.tsx`, `docs/site/build.cjs` (the join page) |
| The screening of every name and post: the phrase list, the model's screening (`uncertain` and a safety block count as heavy), the writer's flag; a heavy one never published, its writer alone sees a private sheet with the help line; then links, the day's limit and the kindness check | `group-post`, `_shared/groups/`, `components/groups/GroupHeavySheet.tsx` |
| Blocks between two people, across every group | `user_blocks` (`blocker_id`, `blocked_id`, `blocked_name`), `components/groups/BlockedPeopleSheet.tsx` |
| Reports acted on at once by fixed rules: removals, strikes, the bar from groups (`groups_barred_at`, two new voices across groups), the appeals tool | prompt 50b: `report_in_group`, `bar_from_reading_groups`, `supabase/moderation.sql`, `_shared/groups/constants.ts` (`REPORTS`) |
| Push notifications for groups only: the token only while the account is in a group and notifications are allowed (iPhone builds) | `push_tokens`, `register-push`, `services/pushRegistration.ts`, Notification Rules |
| The segmented control | `components/SegmentedControl.tsx` |

## Goal

In the Bible tab's new "Friends" view, a person adds the people they pray and read with, by a link, a code or a suggestion from their groups. They see who their friends are and can remove, block or report anyone at once. Nobody else can find them unless they choose it.

## Decisions

1. **Friends are mutual.** Both people have said yes: the inviter by making the link or code, the other by opening it and tapping "Add"; or one sends a request and the other accepts. No follow, no public profile.
2. **The Friends chip.** While `FRIENDS_ENABLED` is on, the Bible home shows two chips under its header, "For you" (everything there today) and "Friends" (the frame, item 1). The chip remembers its choice in memory only and opens on "For you". With the switch off, nothing of friends shows. In this prompt the Friends view holds:
   - the invitation card (Decision 4);
   - requests waiting for an answer;
   - People you may know;
   - the friends.

   Prompts 56 and 57 add what friends share.
3. **A name for friends, screened.** Opening Friends the first time asks for:
   - the name friends will see (1 to 40 characters, the first name from the account by default);
   - the picture, from the account or initials only;
   - agreement to the community rules: the group rules, worded for friends too.

   The name goes through the group name's screening: a heavy name is never published, and its writer alone sees the private sheet with the help line; then the kindness check. It is kept in a new `friend_profiles` row (`user_id`, `display_name`, `picture_url`, `findable` false by default, `created_at`), changeable later under the same screening.
4. **Invitations.**
   - A personal link `gracehush.com/friend/{code}` and the same code typed in (8 letters, `utils/groupCode.ts`'s alphabet), made on demand. "New link" retires the old one.
   - Opening it shows the inviter's name and picture and "Add {name} as a friend": one tap makes the friendship.
   - A blocked pair, a barred account, a full list (150) or the inviter's own link says so plainly. The site's `_redirects` and the join page's builder gain the `/friend/` path.
5. **People you may know.** Never from contacts, location or anything outside GraceHush. At most 20 at a time, from:
   - members of a group the person is in now, labeled "Reads with you in {group}", since they already see each other there;
   - friends of friends who turned on "Let friends of my friends find me" (off by default), labeled "2 friends in common", with the number only, never the names.

   Neither side has blocked the other, and neither is barred. "Add" sends a request; "Not now" hides the person for 90 days.
6. **Requests.** The other person sees "{name} would like to be friends" with Accept and Not now. There is no "declined": an unanswered request ends quietly after 30 days. At most 20 waiting requests sent at a time.
7. **A friend's page.** Their name and picture, "Friends since December 2026", then what they share (56, 57), and in a menu:
   - **Remove friend:** quiet, no notice to them.
   - **Block:** `user_blocks`, which ends the friendship, hides everything both ways and stops requests and invitations between them.
   - **Report:** reasons "Unkind or hurtful name", "Pretending to be someone else", "Spam".
8. **Reports act at once** (prompt 50b's principle: no report waits for a person).
   - **At once:** the reporter's friendship with them ends and they are hidden from the reporter.
   - **A name reported by two people with new voices** (Decision 13 of 50b: reporters who are not the same people as before) goes back to the account's first name, and its owner is asked to choose another.
   - **A strike.** Each upheld report counts toward the same record as groups (`groups_upheld_group`'s rules, with friends counted as their own place). The bar (`groups_barred_at`) now bars friends as well: a barred account loses its friendships and cannot add any.
   - **Appeals.** `supabase/moderation.sql` gains the statements to undo each of these.
9. **Limits.** 150 friends. 20 waiting requests sent. 20 suggestions shown.
10. **Notifications.** A request received and a request accepted, pushed only while notifications are allowed and the person agreed to the Friends rules. The token's rule widens: the account is in a group or has a friend or a waiting request (Notification Rules). The push never names anything but the friend's screened name.
11. **Privacy.**
    - Friends see each other's name and picture and nothing else, until prompts 56 and 57's shares, each of which the person chooses.
    - Suggestions never show a stranger who has not chosen to be found.
    - Nothing of friends reaches an AI except names going to the screening, which needs the AI permission (as for group names).
    - Analytics: `friend_added { source: "link" | "code" | "suggestion" }`, never who.
12. **The export and the deletion.** The export (`journal.json` schema version 11) holds the person's friend name, their friends' names with the date of each friendship, and the requests. Everything goes with the account (cascade), and `delete-account`'s table list gains the new tables.

## Out of scope

- Messages between friends (no chat), comments, contacts upload, phone-number search, public profiles, follower counts.
- Prayer requests (56) and the feed and inbox (57).
- Groups made from friends: a later prompt, if asked.

## What you do yourself (step by step)

**Before the implementation: nothing.**

**A. After the implementation, before the walk-through (about 40 minutes, including a new development build).**
1. **The migration on development:** SQL Editor, a new tab, paste the new migration file, Run. Expect "Success. No rows returned".
2. **The self-test:** paste `supabase/selftest.sql` (the agent copies it), Run. Expect every check passed.
3. **The deploy:** `node $HOME/Downloads/GraceHush-tools/owner-deploy-55.cjs` deploys `friends` and `register-push`, sets `FRIENDS_ENABLED=true` on development and generates the types. Reply with "ALL STEPS OK".
4. **The site:** upload the rebuilt `site/` to Cloudflare Pages (the `/friend/` path; the website-hosting recipe).
5. **The development build:** the command the agent gives, with the Apple DNS preload (AGENTS.md, "This machine"). Install it on the iPhone.
6. **The second account:** say yes to the agent signing the test account in, as in prompt 50's walk-through.

**B. Production (on the owner's word).** The migration, the deploys with the switch off, the site, then the switch on only on the owner's and the co-founder's word, and the build only on the owner's own words.

## Steps

### 0. Baseline

Before changing anything, run Part A (lint, typecheck, every Deno suite, the Node suites `reading-groups`, `notifications`, `analytics`, `journal-data`, export and deletion, PGlite with its variants) and write the counts down.

### 1. The migration (after the owner's yes)

- **`friend_profiles`:** the columns of Decision 3; checks on the name's length and the picture's host as in groups. A row is readable by its owner and by the owner's friends, through a security-invoker function or a policy that checks `friendships`.
- **`friendships`:** `user_low`, `user_high` (ordered, so one row per pair) and `created_at`. A row is readable by its two people; there is no direct write, only through the functions.
- **`friend_requests`:** `from_id`, `to_id`, `created_at`, `source` (`suggestion`); a request expires after 30 days.
- **`friend_codes`:** `user_id`, `code`, `created_at`; one live code per person.
- **`friend_hidden`:** `user_id`, `hidden_id`, `until` ("Not now").
- **Server-only functions** (security invoker, empty `search_path`, `service_role` only, answering one word, as in 50b):
  - `add_friend_by_code`;
  - `ask_friend`;
  - `answer_friend_request`;
  - `remove_friend`;
  - `friend_suggestions` (Decision 5's two sources, minus blocks, bars, friends, waiting requests and the hidden);
  - `report_friend` (Decision 8).

  Each checks blocks, bars, the limits and the switch's world. `bar_from_reading_groups` also ends the barred account's friendships and requests.
- **`rls_selftest.sql`:**
  - nobody reads another's friendships, requests or codes;
  - a friend's profile is visible to friends only;
  - a blocked pair cannot become friends by any path;
  - the limits hold;
  - a suggestion never offers a stranger who has not chosen to be found, nor the number of their friends;
  - a report ends the reporter's friendship;
  - two new voices reset a name;
  - a bar ends every friendship;
  - the cascade removes everything.

  The self-test's `service_role` reads count only `selftest_` fixtures.
- **PGlite:** both settings, twice, and broken variants for each guard: a block skipped, a stranger suggested, a limit missed, a direct insert allowed, a policy without `WITH CHECK`, a report that keeps the friendship.

### 2. The server

- **`friends`,** a new Edge Function with the actions:
  - `status` (the switch);
  - `profile` and `set-profile` (screened as a group name);
  - `code` and `new-code`;
  - `preview-code` and `add-by-code`;
  - `suggestions`;
  - `ask`;
  - `requests`;
  - `answer`;
  - `list`;
  - `remove`;
  - `block` (`user_blocks`, shared with groups);
  - `report`;
  - `set-findable`.

  It follows `reading-group`'s patterns: the verified Clerk user only, the AI permission before any name goes to the screening, `FRIENDS_OFF` while the switch is off, and logs with the allow-listed words and counts only, never a name, an id or a code.
- **`register-push`:** the token's rule of Decision 10. The pushes for a request and an acceptance are sent through the existing sender, with the screened name only.
- **Deno tests,** for every action and its refusals:
  - the screening of a heavy name (never kept, the private answer);
  - the AI permission;
  - the switch;
  - the limits;
  - blocks both ways;
  - the bar;
  - the log's fields.

### 3. The app

- **`data/friendRepository.ts`** (online only, like groups' actions; the friends and requests held in memory and read on focus at most once a minute) and `data/friendRemote.ts` (the reads under row level security, with explicit column lists).
- **`store/friendStore.ts`:** the switch's answer and a waiting friend code (memory only), forgotten at sign-out.
- **`screens/friends/`:**
  - the Friends view inside `BibleScreen` (the chips);
  - `FriendSetupScreen` (the name, the picture, the rules);
  - `FriendInviteScreen` (the link and the code, Share, New link, typing a code);
  - `FriendScreen` (a friend's page);
  - `FriendRequestsScreen` when the list is long.

  `components/friends/`: `FriendRow`, `SuggestionRow`, `RequestRow`.
- **`services/groupLinks.ts`** also opens `gracehush.com/friend/{code}` and `gracehush://friend/{code}`. This needs the development build only if the associated domains change; the path is new, so the site's `apple-app-site-association` must list it.
- **The push's taps** open the requests and the friend's page.
- **Navigation Map:** `FriendSetup`, `FriendInvite`, `Friend: { userId }`, `FriendRequests`. Analytics sees their names alone.

### 4. The Terms of Use and the privacy policy

- **Terms:** the community rules cover friends; reports act at once by the same rules; a bar covers groups and friends.
- **Privacy:**
  - what friends see (the name and picture);
  - suggestions only from shared groups or by choice;
  - the push;
  - the export and the deletion.

Rebuild the site.

### 5. Tests

`supabase/tests/friends/app.cjs` (on the model of `reading-groups/app.cjs`) covers:
- the chips with the switch on and off;
- the setup's screening answers (a heavy name opens the private sheet, never the list);
- adding by link and by code;
- a suggestion's labels with no names of mutual friends;
- requests and their end;
- remove, block and report and what each hides at once;
- the push token's rule widened;
- sign-out forgetting everything;
- the one event with no one's id.

Breakages, each caught:
- a suggestion from outside groups without the choice;
- mutual friends named;
- a heavy name published;
- a block that leaves the friendship;
- a report that waits;
- a push with words beyond the name;
- the friend list kept in AsyncStorage.

### 6. Copy (for the owner's approval)

`copy.friends`:
- `chipForYou` "For you", `chipFriends` "Friends"
- `setupTitle` "Your name for friends", `setupBody` "Friends see this name and your picture, and nothing else unless you share it."
- `invite` "Invite a friend", `inviteBody` "Send your link to someone you pray or read with.", `newLink` "New link", `typeCode` "Have a code?"
- `add(name)` "Add {name} as a friend"
- `requestFrom(name)` "{name} would like to be friends", `accept` "Accept", `notNow` "Not now"
- `suggestions` "People you may know", `readsWith(group)` "Reads with you in {group}", `inCommon(n)` "2 friends in common"
- `findable` "Let friends of my friends find me"
- `since(month)` "Friends since December 2026"
- `remove` "Remove friend", `block` "Block", `report` "Report"
- the three report reasons
- `full` "You have 150 friends, the most GraceHush allows."
- `offline` "Connect to the internet to see your friends."

### 7. Verification

- Part A in full: lint and typecheck with 0 warnings; every Deno suite with lint and fmt; the Node suites; PGlite with its variants; the breakages; the bundle export.
- On development: two accounts become friends by link, then by a suggestion from a shared group; a block on one ends it on both.

## Phone walk-through

Before B0:
- The new development build, then `npx expo start -c --dev-client`.
- The owner's account on the iPhone, and the test account through the app's own client in the agent's probe (the owner's yes).
- The site uploaded.
- It costs a few screening calls for the names.
- GraceHush stays open and in front.

- **B0.** **Do:** open the Bible tab. **Expect:** the chips "For you" and "Friends"; the switch on. **Read:** the store's switch and the rendered chips.
- **B1.** **Do:** tap "Friends", enter a name, agree to the rules. **Expect:** a `friend_profiles` row with the name; the setup closed. **Read:** a select the agent pastes (the name's length only).
- **B2.** **Do:** tap "Invite a friend", then Share. **Expect:** the share menu with the link. **Read:** the code's existence (a boolean), and a screenshot.
- **B3.** **Do:** nothing. The agent opens the link as the test account through the app's client. **Expect:** one `friendships` row; the owner's list shows the test account within a minute of focus. **Read:** the row count and the rendered list.
- **B4.** **Do:** open the friend's page, then Block. **Expect:** the friendship gone on both sides; a `user_blocks` row; the test account's code refused for the owner. **Read:** the counts, and the refusal word.
- **B5.** **Do:** nothing. The agent removes the block and the test data through the app's functions. **Expect:** no friends, no requests, no blocks left. **Read:** the counts.

Not verified on this phone: People you may know from friends of friends (the suite covers it); a push from a request (it needs the second account on another phone; the suite covers the sending).

## AGENTS.md updates

- The core `AGENTS.md`: "Project in brief" gains friends in 1.7, and the non-negotiables' push rule widens. Copy it to `prompts/AGENTS.md`.
- `docs/rules/screens.md`, 12d (new): Friends.
- `docs/rules/data-and-sync.md`, "Friend Data Rules" (new).
- `docs/rules/database.md`: the tables, the functions and the bar's wider reach.
- `docs/rules/crisis-safety.md`: names for friends screened as group names.
- `docs/rules/notifications.md`: the token's wider rule and the two pushes.
- `docs/rules/privacy-and-analytics.md`: `friend_added`.
- `docs/rules/backend.md`: `friends`.
- `docs/architecture-tree.md`: the new files. The history goes to `docs/build-log.md`.
