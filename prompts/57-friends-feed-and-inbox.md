# 57 · What friends share, and the inbox (release 1.7)

Read AGENTS.md first and follow it strictly.

The seventh of the nine prompts from the Bible.com comparison, after 55 (friends) and 56 (prayer requests), in the Bible tab's "Friends" view (the frame is in prompt 51). Bible.com's Community shows what friends highlight, finish and share, with likes and comments, and a notification list. GraceHush does better for people carrying weight:
- a person shares only what they choose, one thing at a time;
- there are no free-text comments, so nothing unkind can be written under someone's verse;
- reactions are a heart or one of three fixed lines, seen only by the person who shared;
- nothing is ranked;
- every item can be reported, muted or blocked, and is acted on at once.

Status: draft, written 2026-12-21 on the owner's instruction (prompt 51). It has not been reviewed; the owner asks for the review pass before "Implement it". It needs 55 and 56 first. After that it waits on:
- the owner's yes to the migration (step 1) and the deploys;
- the readers' yes to the copy and the three lines (Decision 5);
- the walk-through on two accounts.

Behind `FRIENDS_ENABLED`.

## What is there today

| What | Where |
| --- | --- |
| Friends, their names and pictures, blocks, reports acted on at once, the community bar (55); prayer requests with "I prayed", answers and three fixed lines (56) | `friends`, `screens/friends/` |
| Sharing reading with a group: four switches per member (finished days, days read, encouragement, notifications), worked out on the phone and sent as facts | prompt 48, `services/groupFacts.ts`, `GroupSharingScreen.tsx` |
| Three fixed lines of encouragement as keys; pushes with names only | prompt 48, `group_encouragements` |
| The verse sheet's actions (prompts 51 and 52); saved verses and highlights, private | `components/bible/VerseSheet.tsx`, `bible_marks` |
| The finish of a plan (prompt 49) and its event | `FinishCard.tsx`, `reading_plan_finished` |

## Goal

The Friends view shows, newest first, what friends chose to share: a verse, a finished day or plan, a prayer request, an answered prayer, a new friend. A person can react with a heart or a kind line. A bell gathers everything addressed to them: requests, prayers for them, hearts, lines and answers. All of it is private to friends, and all of it is safe.

## Decisions

1. **What can be shared, each by the person's own choice.**
   - **A verse:** the verse sheet's "Share with friends" (52's sheet gains it). It shares the reference, with an optional fixed lead, "This spoke to me today." or none. The text is always read from the Bible by each friend's phone, never stored with the share.
   - **Reading:** "Share my reading with friends", a switch off by default under the Friends view's menu. While it is on, a finished day ("Anna finished day 12 of Worry and peace") and a finished plan are shared as facts from the phone, like 48's group facts.
   - **Prayer requests and answers** (56): they appear in the feed as they already appear in its sections.
   - **A new friend:** "Anna and Ben are now friends" shows to the two of them only, never to others.

   No free text anywhere in the feed: the only words a person writes are 56's request and answer line, already screened.
2. **The feed.** The newest 50, then "See earlier", from friends who are still friends and not muted or blocked, for 30 days. Chronological only, no ranking, no "popular". Each item shows the friend's picture and name, what they shared and when ("2 hours ago"). A verse item shows the verse's text as each phone reads it (kept chapter, then the server), and opens the chapter at the verse.
3. **No counts for show.** The person who shared sees who reacted ("Anna, Ben"). Friends see only their own reaction. No number appears on an item.
4. **Mute.** "Mute {name}" on a friend's page or an item's menu hides their shares from the feed without ending the friendship and without telling them. Their prayer requests still show in 56's section unless the person chooses "Mute requests too".
5. **Reactions.** A heart (toggled), or one of three fixed lines sent as a key (for the readers' approval: "Thank you for sharing this.", "This encouraged me.", "Praying with you."). A prayer request keeps 56's "I prayed" and lines.
6. **The inbox** (the bell in the Friends view's header, with a dot while something is unseen). Its items, kept on the server for 30 days, with a seen state:
   - friend requests, with Accept and Not now in place;
   - a request accepted;
   - "{name} prayed for you";
   - "{name} asked you to pray";
   - a heart or a line on what you shared;
   - "{name}’s prayer was answered".

   Opening the bell marks them seen. A tap opens the thing itself.
7. **Notifications from friends**, a sheet with one switch per kind:
   - friend requests: on;
   - prayer requests: on;
   - prayers for you: on;
   - answered prayers: on;
   - hearts and lines: off.

   The push names the friend and the kind, never words or a verse. Only while notifications are allowed and the token's rule holds (55).
8. **Reports and blocks.** Every item has Report (reasons "Unkind or hurtful", "Spam", "I’m worried about them") acted on at once by prompt 50b's rules:
   - hidden from the reporter;
   - two new voices remove it for everyone and count a strike;
   - worried shows the help line and never acts against the writer.

   Block (55) hides everything both ways at once.
9. **Analytics.** `friend_share_sent { kind: "verse" | "day" | "plan" }` and `friend_reaction_sent { kind: "heart" | "line" }`. Never who, never which verse or plan.
10. **The export and the deletion.** The export (`journal.json` schema version 13) holds the person's own shares (kinds, references, dates) and the reactions they received (who and when). Everything goes with the account, and a friend's deletion removes their items from every feed.

## Out of scope

- Free-text comments, direct messages, public feeds, sharing outside friends from the feed, stories, read receipts.
- A ranked or "suggested" feed.

## What you do yourself (step by step)

**Before the implementation:** read the three lines (Decision 5) with the readers.

**A. After the implementation, before the walk-through (about 20 minutes).**
1. The migration on development (paste, Run: "Success. No rows returned").
2. The self-test (paste `supabase/selftest.sql`, Run: every check passed).
3. `node $HOME/Downloads/GraceHush-tools/owner-deploy-57.cjs` deploys `friends` and the push sender and generates the types. Reply with "ALL STEPS OK".
4. Your yes to the agent signing the test account in for the second side.

**B. Production (on the owner's word),** with the switch as prompt 55 left it.

## Steps

### 0. Baseline

Run Part A first (Deno, `friends/app.cjs`, `friends/prayer.cjs`, `reading-groups`, `notifications`, `analytics`, `reading-plans`, export and deletion, PGlite) and write the counts down.

### 1. The migration (after the owner's yes)

- **`friend_shares`:**
  - `id`, `user_id`, `kind` (`verse`, `day`, `plan`), `created_at`, `removed_at`, `removed_by`;
  - for a verse: `book`, `chapter`, `first_verse`, `last_verse` and `lead` (null or the one fixed key);
  - for a day or a plan: `plan_id`, `day`.

  Checks per kind: no text column at all.
- **`friend_share_reactions`:** `share_id`, `user_id`, `kind` (`heart` or a line key), `created_at`; one heart and one line per person per share.
- **`friend_mutes`:** `user_id`, `muted_id`, `requests_too`.
- **`friend_inbox`:** `id`, `user_id`, `kind`, `from_id`, `ref_id`, `created_at`, `seen_at`; written only by the server-only functions.
- **The reading switch:** `friend_profiles.share_reading`, boolean, false.
- **Row level security.**
  - Friends read a share while they are friends, not blocked and not muted.
  - The sharer reads every reaction; a friend reads only their own.
  - The inbox is the owner's alone.
  - No direct writes: server-only functions (security invoker, empty `search_path`, `service_role` only): `share_with_friends`, `react_to_share`, `report_share`, `set_friend_mute`, `mark_inbox_seen`.
- **`rls_selftest.sql`:**
  - strangers, muted and blocked see nothing;
  - a friend never sees another's reaction;
  - a share holds no text;
  - the 30 days end the view;
  - the inbox is private;
  - reports act as 50b;
  - the cascade removes everything.
- **PGlite** with broken variants for each guard.

### 2. The server

- **`friends` gains** `feed` (paged by time, 50 a page), `share`, `react`, `unreact`, `report-share`, `mute`, `inbox`, `seen` and `set-share-reading`.
- **Inbox rows are written** by the same functions that make each event (a request, a prayer, a reaction, an answer). The pushes follow Decision 7's switches, which are kept on `friend_profiles` and read by the sender.
- **Deno tests:**
  - every action;
  - the audience and mute rules;
  - no text accepted in a share;
  - the inbox rows per event;
  - the pushes per switch;
  - the log's fields.

### 3. The app

- **The Friends view becomes:**
  - the bell in its header;
  - "Asked of you" (56) when there are requests;
  - the feed;
  - then the invitation, the requests, People you may know and the friends (55), under a "Your friends" row that opens them.
- **`data/friendFeedRepository.ts`:** online only, in memory, refreshed on focus at most once a minute and on pull.
- **`components/friends/FeedItem.tsx`:** each kind's look, built from the white `card`, the name row and the verse's `text-scripture`.
- **`screens/friends/InboxScreen.tsx`** and **`NotificationsFromFriendsSheet.tsx`.**
- **The verse sheet's "Share with friends"** (its lead chooser and a confirmation that names the audience: "All your friends").
- **The reading facts** from the phone: a finished day after the server confirms the tick (48's two-second rule), and a plan's finish, only while the switch is on.
- **Navigation Map:** `FriendInbox`. The pushes' taps open the item.

### 4. The Terms of Use and the privacy policy

What friends see of a person's reading and verses, only by their choice; reactions; the inbox and its 30 days; reports. Rebuild the site.

### 5. Tests

`supabase/tests/friends/feed.cjs` covers:
- the feed's order and paging;
- each kind's item;
- a verse read on the phone, never from the share;
- mute (requests too or not);
- reactions seen only by the sharer;
- the inbox and its seen state;
- the push switches;
- the reading switch off sending nothing;
- sign-out forgetting everything;
- the two events with no ids.

Breakages, each caught:
- a share that stores the verse's text;
- a friend seeing others' reactions;
- a muted friend's share in the feed;
- a ranked order;
- a reading fact sent with the switch off;
- a push with a verse in it.

### 6. Copy (for the owner's approval)

`copy.friends.feed`:
- `shareWithFriends` "Share with friends", `leadNone` "No words", `lead` "This spoke to me today."
- `sharedVerse(name)` "{name} shared a verse", `finishedDay(name, day, plan)` "{name} finished day 12 of {plan}", `finishedPlan(name, plan)` "{name} finished {plan}", `nowFriends` "You and {name} are now friends"
- `heart` "Heart", the three lines, `reactedBy(names)` "Anna, Ben"
- `mute(name)` "Mute {name}", `muteRequests` "Mute their requests too", `unmute` "Unmute"
- `inbox` "Inbox" and each item's line
- `notificationsTitle` "Notifications from friends" and the five switch names
- `shareReading` "Share my reading with friends", `shareReadingBody` "Friends see when you finish a day or a plan. Never what you write."
- `empty` "When friends share a verse or their reading, it shows here."
- `seeEarlier` "See earlier"
- `offline` "Connect to the internet to see what friends share."

### 7. Verification

- Part A in full, the breakages and the bundle export.
- On development, two accounts: a verse shared and seen, a heart seen only by the sharer, a mute hiding it, an inbox item marked seen, a reading fact only with the switch on.

## Phone walk-through

Before B0:
- `npx expo start -c --dev-client` and a force-quit.
- The owner's account on the iPhone and the test account through the app's client (the owner's yes).
- The agent makes the two friends through the app's functions.
- It costs nothing new.
- GraceHush stays open and in front.

- **B0.** **Do:** open Friends. **Expect:** the bell with no dot; an empty feed. **Read:** the counts.
- **B1.** **Do:** in John 3, select verse 16, More, "Share with friends", lead "This spoke to me today.", Share. **Expect:** a `friend_shares` row with no text. **Read:** the row's kind and reference columns.
- **B2.** **Do:** nothing. The agent hearts it as the test account. **Expect:** the bell's dot; the inbox line "Test Reader hearted your verse"; "Test Reader" under the share. **Read:** the rendered inbox and the share's line.
- **B3.** **Do:** open the bell. **Expect:** the item seen; the dot gone. **Read:** `seen_at` and the dot's state.
- **B4.** **Do:** nothing. The agent shares a verse as the test account. **Expect:** it shows in the owner's feed with the verse's text read on the phone. **Read:** the rendered item and the text's source.
- **B5.** **Do:** on that item, "Mute Test Reader". **Expect:** the item gone from the feed; the friendship kept. **Read:** the feed count and the friendship.
- **B6.** **Do:** nothing. The agent removes the test shares, the mute and the friendship. **Expect:** all counts zero. **Read:** the counts.

Not verified on this phone: the pushes for every kind (the suite covers the sender; one push was seen in 56's walk-through).

## AGENTS.md updates

- `docs/rules/screens.md`, 12d: the feed, the inbox and the sheet.
- `docs/rules/data-and-sync.md`, Friend Data Rules: shares without text, reactions, mutes, the inbox, the reading switch.
- `docs/rules/database.md`: the tables and functions.
- `docs/rules/notifications.md`: the five switches.
- `docs/rules/privacy-and-analytics.md`: the two events.
- `docs/architecture-tree.md`. The history goes to `docs/build-log.md`.
