# 47 · Reading together: private groups (release 1.5)

Read AGENTS.md first and follow it strictly. This step touches crisis safety: read `crisis-safety.md` in full before any change, and stop and ask if anything here seems to conflict with it.

The third of the lead's six reading-plan prompts (the list is at the top of prompt 45). The drafts let a person "Read together" (draft 5), create a group with privacy and joining choices (draft 6), and meet in a group space with Today, Discussion and Members, where members post what stood out to them, heart and reply (draft 8).

Until now nobody in GraceHush could see anything of anybody else. Groups change that, so this step is built the way large companies ship social features: the closed circle first, strangers last. A group here is private and joined only by an invitation link or code; every post is screened before anyone sees it; a heavy post is never published; and reporting, blocking and a person who answers reports come with the first post, as Apple's rule for apps with user content requires (App Review Guidelines 1.2). Groups anyone can find are prompt 50, after moderation has run here.

This step needs one migration, two new Edge Functions, a change to the safety screening's callers (not to the screening), new versions of `export-data` and `delete-account`, a new native capability (Associated Domains, for the invitation link), changes to the website, and an app build.

Status: draft, written 2026-12-17 on the owner's instruction "Go with all your recommendations and write the prompts". Before "Implement", it waits on:
- prompts 45 and 46 being built;
- the owner's yes to the migration, the deploys, the server switch, the copy, the new Terms of Use and privacy policy, and the daily report check (Decision 13);
- the readers' review of the heavy-post sheet and of the moderation evaluation (Decisions 8 and 9), before the switch goes on in production.

## What is there today

| What | Where |
| --- | --- |
| Reading plans with journeys and ticks; the calendar in one place | Prompt 45: `reading_journeys`, `reading_progress`, `src/utils/planCalendar.ts` |
| The wizard's three steps (pace, order, start) | Prompt 45: `ReadingPlanStartScreen.tsx` |
| The safety screening: the phrase list, then the model, with the help line's kind; "uncertain" and a safety block count as heavy | `_shared/safety/screen.ts` (`phraseVerdict`, `askModel`, `interpret`), `_shared/safety/helpKind.ts` |
| One quiet help line, chosen by the screening's kind and the phone's region | `src/components/HelpLine.tsx`, `src/constants/crisisResources.ts` |
| The person's picture or initials | `src/components/UserAvatar.tsx` |
| The support address | `SUPPORT_EMAIL` in `src/constants/app.ts` |
| The website, built from the app's facts, with the company's facts in a git-ignored file | `docs/site/build.cjs`, `docs/site/facts.json` (git-ignored), hosted on Cloudflare Pages |

## Goal

A person following a plan can read it with others. They create a private group on a plan, share its invitation link, and the people who tap it join after seeing what members will see. The group's space has three parts: **Today** (the day's reading, to read or hear), **Discussion** (one conversation per reading day, where members share what stood out, heart and reply) and **Members**. Everyone in a group is on the same day, because the plan follows the calendar. Every post is screened before anyone sees it. A post that carries a heavy moment is kept private and answered with care. Any post or member can be reported or blocked, and GraceHush answers reports within a day.

## Decisions

The product:

1. **Private groups only, by invitation.** A group is found only through its link or its code. Draft 6's "Discoverable", "Request to join" and "Anyone can join" are prompt 50. The create screen states the privacy instead of offering choices: "Private: only people with your invitation can join."
2. **Discussions are for members only, always.** Draft 6's switch "Keep discussions visible to members only" is not built: turned off, it would show a group's posts to strangers.
3. **A group follows one plan, on the calendar.** The leader picks the plan with the wizard: the third step becomes "How would you like to read?" (draft 5: "Read on my own" or "Read together"), and "Read together" leads to "Create a reading group" (the name) and then the start step, which sets the group's start. Each member keeps their own journey and ticks on the group's plan; the group's start sets year one for every member (prompt 45, Decision 5), and each member's own join date decides what has come round for them.
4. **Joining.** The link (`https://gracehush.com/join/{code}`) opens GraceHush (a universal link), or the website's page with the App Store badge and the code when GraceHush is not installed. In the app, "Join a group" on the Bible tab takes the code by hand. Before joining, a screen shows the group's name, its plan, the number of members, and what joining shares: "Members will see your name in groups, your profile picture and what you post. Your journal, prayers and reflections are never shared." A person already following the group's plan alone joins with that journey, when its year one agrees with the group's (otherwise: "You’re following this plan on your own from another year. To join, stop it first.").
5. **The code**: 8 characters from an alphabet without look-alikes (no 0, O, 1, I or L), random; the leader can make a new one, and the old link then stops working. A group holds at most 50 members.
6. **Names and pictures.** A member shows as their name in groups (by default their first name and the initial of their last name, from their account, changed in the group's menu: "Change my name in groups") and their profile picture, or initials. A name is checked like a post (Decision 9).
7. **Posts**: text only, 1 to 1,000 characters, no links (a post with a web address says "Links can’t be shared in a group yet."). A post belongs to a reading day: the day of the group's plan on the poster's date. A reply answers a post, one level deep. A heart is one per member per post. A member deletes their own posts; the leader can remove any post or member.
8. **Every post is screened first, and a heavy post is never published** (the readers review this). Before anything is saved or shown, a post (and a reply, and a group or member name) goes through the same safety screening as an entry: the phrase list, then the model, "uncertain" and a block counting as heavy. A heavy post:
   - is not saved on the server and never reaches the group;
   - opens a private sheet for its writer alone: a short line written for that moment (step 4; the readers review it), the one help line the screening chose with the phone's region (`HelpLine`), "Keep it in my journal" (the words move into a private New Entry, which the normal path screens again and answers with a whole heavy reflection) and "Close" (the words stay in the composer as their draft);
   - is never "try again", never counted or limited, and makes no haptic, sound, analytics event or app log line.
   The sheet never repeats or describes what the person wrote.
9. **Then a kindness check, for others' sake.** A post that is clear of heavy moments is checked by one small model call on the screening's model, with one question: does it attack, harass, demean, threaten or sexualize anyone, promote hate, sell or spam, or share someone's private details? Yes: it is not published and its writer sees "This can’t be posted in the group." with the words left in the composer; nothing else is said. A failed or slow check: "We couldn’t post this just now. Try again." The check sees only the post's words. Its instruction is written for this step and evaluated before any person sees it: about 100 made-up posts (most of them kind, honest posts about the day's reading and about hard days, and the rest unkind, spam or sharing others' details), with the bar: no harmful post published, and at most 2 kind posts refused. The readers review the results.
10. **Writing needs the AI permission**, because a post's words reach Google's AI for the screening: without it, posting opens `AiPermissionSheet` first. Reading the group needs nothing.
11. **Report.** Every post and every member has "Report" in its menu, with four reasons: "Unkind or hurtful", "Inappropriate", "Spam" and "I’m worried about this person". A reported post is hidden from its reporter at once, and from everyone once three members have reported it, until GraceHush has looked. "I’m worried about this person" also shows the reporter the help lines for their region. The confirmation: "Thank you. GraceHush will look at this within a day. You can also write to {support address}."
12. **Block.** "Block" on a member hides everything each of the two writes from the other, in every group, and is never told to the blocked person. It is undone in Profile ("Blocked people").
13. **GraceHush answers reports within a day** (the owner's commitment; Apple requires a timely answer). Reports wait in a server-only table; the owner checks them daily from the dashboard with a saved query, and can hide a post, remove a member or close a group. Nothing about a report is sent by email in this release.
14. **Leaving and deleting.** A member leaves from the group's menu; their posts stay, under their name marked "Former member", and they can delete any of them first. The leader can hand the group to another member, or delete it: the posts, replies, hearts and memberships go, and every member keeps their own journey and ticks. Deleting an account removes everything the person wrote in any group; a group they led passes to its longest-standing member, or is deleted when no one is left.
15. **Updates without push.** The Discussion refreshes when it opens, on pull, and every 30 seconds while it is in front. Push notifications are prompt 48, and what members see of each other's reading too: Members shows names and pictures only in this release.
16. **A server switch, `READING_GROUPS_ENABLED`**, off in production until the readers' and the owner's yes. While it is off, the app shows nothing of groups (the app asks the server once a day).
17. **Limits the server keeps**: at most 3 groups created and 10 joined a day, 30 posts a day, and 50 members a group.
18. **Free on every plan.**
19. **Analytics**: the screens `ReadingGroup`, `ReadingGroupCreate` and `ReadingGroupJoin`, and three events with no properties: `reading_group_created`, `reading_group_joined` and `group_post_sent`. Never an event for a heavy post, a refused post, a report or a block, and never a group's name or id.
20. **Apple's rule for user content**, all in this release: the screening and the kindness check (filtering), Report on every post and member, Block, the daily answer, the support address in the report confirmation and in Profile, and Terms of Use with a "Reading groups" section that allows no objectionable content and no abusive people (zero tolerance). The owner updates the age rating answers in App Store Connect for user-generated content before the build is submitted.

Ask-first items:
- The migration (step 1); the two functions and the new `export-data` and `delete-account`; the server switch; all deployed and set by the owner.
- The native capability: `ios.associatedDomains: ["applinks:gracehush.com"]` in the app config, so the next EAS build carries it; the Associated Domains capability on the App ID (EAS syncs it; the owner confirms).
- The website: the `/join/` page, the `_redirects` rule and `/.well-known/apple-app-site-association`, built by `docs/site/build.cjs` with the Team ID read from the git-ignored `facts.json` (never a committed file); the owner deploys it.
- The kindness check's instruction and evaluation (a model call: about $0.20 for the evaluation).
- The Terms of Use, the privacy policy, the copy, and the daily report check.
- No dependency; no auth or RevenueCat change. A store build only on the owner's own instruction.

## Out of scope

- Groups anyone can find, requests to join, "anyone can join" (prompt 50).
- Push notifications, sharing reading with the group, encouragement (prompt 48).
- Pictures, audio, links or verses attached to a post; direct messages; mentions; editing a post (delete and post again).
- Realtime updates for groups (a later step if 30 seconds proves too slow).
- An email to the owner for each report.
- Android (after the App Store version).

## Steps

### 0. Baseline

1. `git status`, `git log -1`; prompts 45 and 46 are built. Leave unrelated changes alone.
2. Every gate with the counts, PGlite with and without `--negative`, and the Node suites this step touches.
3. Read `crisis-safety.md` in full, `pastoral-tone.md` ("evaluations"), `_shared/safety/`, `process-entry`'s screening call, `scholar-turn`'s heavy path, `HelpLine.tsx`, `AiPermissionSheet`, and the site's `build.cjs`.
4. Write the new tests first, and see each fail for its reason.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_reading_groups.sql`, idempotent, ending with `notify pgrst`:
- `reading_groups`: `id` uuid; `name` (1 to 60 characters); `plan_id` (foreign key to `reading_plans`); `starts_on` date (the group's start, which sets year one); `leader_id` (foreign key to `users_profile`); `invite_code` (unique, 8 characters of the alphabet); `created_at`.
- `reading_group_members`: `group_id` (cascading), `user_id` (cascading from the profile), `display_name` (1 to 40 characters, a copy of the person's name in groups), `picture_url` (null, or an address on the account picture host), `joined_at`, `left_at`; primary key `(group_id, user_id)`.
- `reading_group_posts`: `id`, `group_id` (cascading), `user_id`, `day` (1 to 1,460), `parent_id` (null, or a post of the same group with no parent), `body` (1 to 1,000 characters), `created_at`, `hidden_at`.
- `reading_group_hearts`: `post_id` (cascading), `user_id`; primary key both.
- `reading_group_reports` (server only): `id`, `reporter_id`, `post_id` or `reported_user_id`, `group_id`, `reason` (four values), `created_at`, `resolved_at`.
- `user_blocks`: `blocker_id`, `blocked_id`, `created_at`; primary key both.
- `users_profile.group_name` (null, 1 to 40 characters), written by the server only.
- `reading_journeys.group_id` (null; foreign key to `reading_groups`, `on delete set null`).
- Row level security: a member selects their groups, the members of their groups, and the posts and hearts of their groups that are not hidden and not written by someone they blocked or who blocked them; a member inserts and deletes their own hearts on posts of their groups; a person selects their own blocks and deletes them. Every other write goes through the functions (`service_role`). `reading_group_reports` is `service_role` only. `anon` has nothing.
- `rls_selftest.sql` gains numbered checks for each rule (a non-member sees nothing of a group; a blocked person's posts are invisible both ways; a heart on a post of another group is refused; the app cannot insert a post, a member or a report, or write `group_name`; a deleted profile takes its posts, hearts, memberships, blocks and reports with it), and `run-in-pglite.mjs --negative` a broken variant for each. A row in `preflight.sql`. The types as Database Rules says.

### 2. The server

1. **`reading-group`**, one function with actions, POST only, the Clerk token, the switch (`GROUPS_OFF` while off): `status` (whether groups are on), `create`, `preview` (by code: the name, the plan and the member count, nothing else), `join`, `leave`, `remove`, `hand-over`, `new-code`, `rename`, `delete`, `set-name`. Names go through the screening and the kindness check (a heavy name answers as a heavy post does). `join` checks the code, the 50, the day's limit and the journey rule of Decision 4, and links or starts the member's journey. Leaving and removing set `left_at`.
2. **`group-post`**, actions `post`, `delete`, `report` and `block`/`unblock`. `post`: the member and the day's limit; the links rule; then **the safety screening exactly as an entry's** (`phraseVerdict`, `askModel`, `interpret`, with the same timing and the same "uncertain is heavy"); a heavy result answers `{ heavy: true, helpKind }` and saves nothing; a clear one goes to the kindness check (`_shared/groups/kindness.ts`: its instruction, a JSON schema with one boolean and a reason from a fixed list, the screening's model, a timeout); a refusal answers `{ refused: true }` and saves nothing; then the post is saved and returned.
3. **The log**: the allow-listed fields only: the action, the status, the code, the timings. Never a name, a post's words, a group or post id, a reason for a refusal, or anything about a heavy result (the response's status is all).
4. **Tests**: every action's rules; a heavy post saves nothing and returns only `heavy` and the kind; a refused post saves nothing; the screening runs before the kindness check and before any write; "uncertain" is heavy; the limits; the log line for a heavy post equals the line for a clear one in its fields; blocked posts invisible both ways (with the database tests).
5. **The kindness evaluation** (`supabase/tests/groups-eval/`, its outputs git-ignored like `scholar-eval/`): the made-up posts of Decision 9, run against the real model on development by the owner's yes, a review sheet for the readers, and the bar.
6. **`export-data`**: the groups the person is in (names and dates) and their own posts (words and dates), schema version 5. **`delete-account`**: the new tables in `TABLES` in order (hearts, posts, reports, blocks, memberships), and the leadership rule of Decision 14 before the profile goes.

### 3. The app

1. `src/api/journalApi.ts` gains `readingGroup(action)` and `groupPost(action)`; `src/data/groupRepository.ts` reads groups, members, posts and hearts (named columns; posts by day, paged), and holds the 30-second refresh while the Discussion is in front.
2. **The wizard**: the third step "How would you like to read?" (draft 5), then for "Read together" the step "Create a reading group" (the name; the privacy statement), then the start step. The step dots count four steps for a group and three alone.
3. **The Bible tab**: a plan read with a group says "With {group name}"; its plan screen gains "Open the group"; "Join a group" sits under "Start a reading plan".
4. **Join** (`ReadingGroupJoinScreen`, from the link or the code): the preview, the sharing line of Decision 4, "Join the group". Universal links: `Linking` reads `/join/{code}` at launch and while open, and opens this screen once the person is signed in.
5. **The group** (`ReadingGroupScreen`, pushed; draft 8 without its tab bar): the header (the name, "{n} members · {plan name}", the back chevron, a menu: Invite, Change my name in groups, Leave, and for the leader Rename, New invitation code, Hand over, Delete); the `SegmentedControl` Today, Discussion, Members.
   - **Today**: the day's card (prompt 45's hero with Read and Listen).
   - **Discussion**: "Today’s reading: {title}" with the day's posts, oldest first; earlier days through the day's chevrons; each post with the name, picture, time, words, the heart and its count, Reply, and a menu (Report, Block; Delete for one's own; Remove for the leader); replies indented under their post; the composer "Share what stood out to you today…".
   - **Members**: names and pictures, the leader marked, each with a menu (Report, Block; Remove for the leader).
   - **Invite**: the system share sheet with the link and a line: "Read the Bible with me on GraceHush: {link}".
6. **The heavy-post sheet** (`GroupHeavySheet`, a `BottomSheet`): step 4's words, the `HelpLine`, "Keep it in my journal" and "Close". No haptic, no sound, no event, no log. "Keep it in my journal" opens New Entry in write mode with the words already in its text box (`NewEntry` gains `words?: string`, from Today, `returnTo: "back"`), then clears the composer; New Entry's own path screens them again and answers with a whole heavy reflection.
7. **Profile** gains "Blocked people" (unblock) and the support address under "Reading groups".
8. **States**: offline (reading the group from what was loaded; posting says "Connect to the internet to post."), the switch off (nothing shown), a removed member ("You’re no longer in this group."), a deleted group.

### 4. Copy (`src/constants/copy.ts`, for the owner's approval; the heavy sheet's words also for the readers)

- The wizard: "How would you like to read?"; "Read on my own"; "Follow a personal journey with your own private progress."; "Read together"; "Read the Bible with your spouse, family, friends or church."; "Create a reading group"; "Group name"; "Private: only people with your invitation can join."
- Join: "Join a group"; "Enter your invitation code"; "Join the group"; "Members will see your name in groups, your profile picture and what you post. Your journal, prayers and reflections are never shared."; "This invitation isn’t valid anymore."; "This group is full."; "You’re following this plan on your own from another year. To join, stop it first."
- The group: "Today"; "Discussion"; "Members"; `${n} members`; `Today’s reading: ${title}`; "Share what stood out to you today…"; "Reply"; "Report"; "Block"; "Delete"; "Remove"; "Former member"; "Invite"; "Read the Bible with me on GraceHush: {link}"; "Change my name in groups"; "Leave the group"; "Rename"; "New invitation code"; "Hand over"; "Delete the group".
- Posting: "This can’t be posted in the group."; "We couldn’t post this just now. Try again."; "Links can’t be shared in a group yet."; "Connect to the internet to post."
- The heavy sheet: "What you wrote is safe here. It hasn’t been shared with the group." and "You don’t have to carry this alone."; "Keep it in my journal"; "Close". (The readers may change these words; the sheet shows nothing else but the help line.)
- Report: the four reasons; "Thank you. GraceHush will look at this within a day. You can also write to {support address}."
- Block: `Block ${name}?`; "You won’t see each other’s posts in any group. They won’t be told."; "Blocked people"; "Unblock".

### 5. The website, the Terms of Use and the privacy policy (the owner rebuilds and deploys)

1. `docs/site/build.cjs` builds `/join/index.html` (the invitation, the App Store badge, the code read from the address, "Open GraceHush and tap Join a group"), a `_redirects` rule (`/join/* /join/index.html 200`) and `/.well-known/apple-app-site-association` (the app's id from `facts.json`'s Team ID and the bundle id, the path `/join/*`), served as JSON.
2. **Terms of Use**: a "Reading groups" section: the community rules (kind words, no harassment, hate, sexual content, threats, spam or others' private details; zero tolerance), screening, reporting, blocking, removal, and the leader's role.
3. **Privacy policy**: what members see; that a post's words are screened by Google's AI as entries are; that a heavy post is never published or kept; reports and blocks; what is kept and for how long; export and deletion.

### 6. Deploy order (the owner's)

1. Development: the migration and self-tests; the website on a preview address; the functions, with `READING_GROUPS_ENABLED=true`; their probes; the kindness evaluation and the readers' review; a development build with Associated Domains (an EAS build of the development profile, the owner's to start); the walk-through.
2. Production: the migration, the functions with the switch off, the website; the 1.5 build on the owner's own instruction; the switch on after the readers' yes.

## Verification

Part A:
1. Every gate passes with the new counts; both functions in every Deno command.
2. PGlite: every new check passes, every variant is caught.
3. The functions' tests, the safety tests (unchanged), the export and deletion tests.
4. The kindness evaluation meets its bar, and the readers have the sheet.
5. Breakages, each caught by a named test: the kindness check before the screening; a heavy post saved; "uncertain" treated as clear; an event sent for a heavy post; a post's words in the log; a blocked person's post visible to the blocker; a member reading another group; the 51st member accepted; a link in a post accepted; the invitation page or the association file holding a committed Team ID.

## Phone walk-through

Before B0:
- **Build**: a development build with Associated Domains (the owner starts it); the website's preview deployed.
- **Accounts**: the owner's own on development, and a second development account for B6 to B9, signed in on the same phone by the owner (the agent asks first).
- **Cost**: a few screening and kindness calls (under $0.05).
- **Heavy posts are not tried on the phone**: the tests and `live_check.ts` cover them, and nobody is asked to write one.

B0. Starting state.
- **Do:** open the development build, signed in as the owner, following the one-year Traditional plan.
- **Expect:** the Bible tab shows "Start a reading plan" and "Join a group".
- **Read:** the `status` action answers on; the local database's version is current.

B1. Creating a group.
- **Do:** tap "Start a reading plan"; choose "Bible in 1 year" and "Traditional order"; choose "Read together"; name the group "Walkthrough group"; choose "Start today"; tap "Start my plan".
- **Expect:** four steps under one header, then the group's space.
- **Read:** the group, the leader's membership and the journey's `group_id` on the server; the existing Traditional journey was linked, not duplicated.

B2. The group's space.
- **Do:** tap Today, Discussion and Members in turn.
- **Expect:** the three parts, with no tab bar.
- **Read:** the routes and the segment chosen.

B3. A post.
- **Do:** in Discussion, type "Genesis 24 reminded me that God guides ordinary errands." and send it.
- **Expect:** it appears in today's thread.
- **Read:** the post on the server for today's day; `group_post_sent` with no properties, if analytics is on.

B4. A refused post (with the owner's yes, the agent sends a made-up unkind line through the app's own handler).
- **Do:** nothing.
- **Expect:** "This can’t be posted in the group.", and the line left in the composer.
- **Read:** the response is `refused`; no new row.

B5. Invite.
- **Do:** tap the menu, then Invite.
- **Expect:** the share sheet with "Read the Bible with me on GraceHush:" and the link.
- **Read:** the link's code equals the group's.

B6. Joining from the link.
- **Do:** copy the link into Notes; sign out; sign in as the second development account; tap the link in Notes.
- **Expect:** GraceHush opens the join screen with the group's name, its plan, "1 member" and the sharing line; "Join the group" lands in the group on the same day.
- **Read:** the membership; the second account's journey on the group's plan, on the same day as the first.

B7. A reply and a heart.
- **Do:** as the second account, heart the owner's post and reply "Amen to that.".
- **Expect:** the heart count 1 and the reply under the post.
- **Read:** the heart and the reply on the server.

B8. Report.
- **Do:** on the owner's post, tap the menu, Report, "Unkind or hurtful".
- **Expect:** the confirmation with the support address; the post hidden for the second account.
- **Read:** the report row (with no words of the post); the second account's list without the post.

B9. Block.
- **Do:** on the owner in Members, tap the menu, Block, then confirm.
- **Expect:** nothing of the owner's shows for the second account.
- **Read:** the block row; the second account's lists. Then unblock in Profile, "Blocked people", and read the lists again.

B10. Leaving.
- **Do:** as the second account, tap the menu, "Leave the group"; then sign out and sign back in as the owner.
- **Expect:** on the owner's phone, the reply shows under "Former member"; the report is not shown anywhere.
- **Read:** the membership's `left_at`; the owner's lists.

B11. Deleting the group.
- **Do:** as the owner, tap the menu, "Delete the group", and confirm.
- **Expect:** the group leaves the Bible tab; the plan stays.
- **Read:** the group, its posts, hearts and memberships gone; both journeys kept, with `group_id` null.

Not verified on the phone: a heavy post (the tests and `live_check.ts` cover it, and nobody is asked to write one); the 51st member and the day's limits (tests); Android; production.

## AGENTS.md updates

The core `AGENTS.md`:
- "Project in brief": 1.5 adds private reading groups (by invitation; every post screened; a heavy post never published; report, block and a daily answer).
- "Non-negotiables", Crisis safety: add "and every group post and name" to what is screened, and that a heavy post is never published.
- Copy and check as always.

In `docs/rules/`:
1. **`crisis-safety.md`**: group posts and names are screened like entries; a heavy post is never published or kept; the heavy-post sheet; no event, haptic, sound or log for it; "I’m worried about this person".
2. **`backend.md`**: the two functions' contracts, the kindness check (its schema, its place after the screening), the log rule, the switch, the limits.
3. **`database.md`**: the migration and its checks.
4. **`screens.md`**: a new "### 12c. Reading groups"; the wizard's fourth step.
5. **`navigation.md`**: the three screens, `NewEntry`'s `words`, and the universal link `/join/{code}`.
6. **`pastoral-tone.md`**: the kindness check's evaluation and its bar.
7. **`privacy-and-analytics.md`**: the screens, the three events and what is never sent; the policy's lines.
8. **`data-and-sync.md`**: the group repository and the 30-second refresh.
9. **`testing-and-release.md`**: the functions in the gates; the evaluation; Apple's rule 1.2 checklist and the age rating before submission.
10. **`docs/site/`'s rules** (wherever the site's build is described): the join page and the association file, with the Team ID only from `facts.json`.
11. **`docs/architecture-tree.md`** and **`docs/build-log.md`**.
