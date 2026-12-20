# 48 · Group notifications and sharing your reading (release 1.5, with 47)

Read AGENTS.md first and follow it strictly.

The fourth of the lead's six reading-plan prompts (the list is at the top of prompt 45). Draft 9, "Accountability preferences" (`09-accountability-preferences.png` in the lead's draft screens, kept outside the repository), lets a member choose what their group sees: "Share my daily completion", "Share my progress summary", "Allow encouragement notifications" and "Keep private notes private", all four on, with a "Save preferences" button. A group feels alive when a reply or a word of encouragement reaches its member, and that needs push notifications, which GraceHush has never sent: every notification so far is local (`app.json`: `enableRemoteNotifications: false`).

This step needs one migration, one new Edge Function and changes to three existing ones (`reading-group`, `group-post`, `export-data`), push in the app (a native change, so a new development build), Apple's push key in EAS, an optional Expo access token, and changes to the Terms and the privacy policy. It ships with 47 in 1.5.

Status: drafted 2026-12-17 on the owner's instruction "Go with all your recommendations and write the prompts"; reviewed and rewritten on 2026-12-19, at the owner's request, against what prompt 47 built (on development since 2026-12-19, walk-through B0 to B12 passed, not committed) and the changes since the draft. What the review changed, and why:
- **Progress is days read, never a percentage of the plan.** Since the owner's redesign of 2026-12-18 a plan's page says "{read} of {due} days read" of the days that have come round, so that someone who began today is never shown 0% (`utils/planProgress.ts`). The draft's "percentage of the plan read" said the opposite, and a share worked out on a phone goes stale as days come round. A member now shares "{n} days read", the plan page's own number, which changes only when they read (draft 9's own example: "days completed").
- **The phone's facts go through `reading-group`, never a direct table write.** Prompt 47 built every member write through the functions (its migration: "Every other write goes through the reading-group and group-post functions"). The new action `progress` writes them, and the database refuses a fact while its switch is off.
- **No `members` action.** The app already reads members under row level security (`selectMembers`), and it reads the two facts, and whether a member welcomes encouragement, the same way. A member's own switches come from the new `sharing` action, so whether someone muted a group is never readable by others.
- **No consent card.** 47 and 48 reach production in the same 1.5 build, with the groups' switch off until then, so nobody in production ever joined under 47's words. Development's existing members start with sharing off.
- **The Notifications switch moves onto the sharing screen**, beside the three sharing switches, as draft 9 shows four rows on one screen; a switch inside the group's menu sheet fits no pattern of the app. The screen and its menu row are "Sharing and notifications".
- **Push words are made on the server**, and the three encouragement lines are kept equal between the app and the server by a test. `notifications.ts` stays the only file that imports `expo-notifications`. A push goes out behind the answer (`EdgeRuntime.waitUntil`, as process-entry's speech).
- **Receipts work.** Expo's receipts come about 15 minutes after a send, longer than any request lives, so each token keeps its last ticket and the next send to it reads that receipt first.
- **Tokens:** removed at sign-out where possible, moved to the next account that registers the same phone, at most 5 per account, and none for a person in no group.
- **Encouragement once in 24 hours** from one member to another, a rolling window like 47's day limits, under a lock, with two new answer codes.
- **The walk-through's second account acts from this PC.** On one iPhone, signing out to act as the second account removes the owner's token (Decision 10), so the draft's B3 to B5 could never have received a push.
- **The export (schema 6), the Terms and leaving a group** cover the new data, and an optional Expo access token secures the push API.

## What is there today

| What | Where |
| --- | --- |
| Local notifications only: the affirmations, the trial reminder, the reading reminder | `app.json` (`expo-notifications` 58.1.7, `enableRemoteNotifications: false`; the plugin adds the `aps-environment` entitlement only when it is true); `src/services/notifications.ts`, the only file that imports `expo-notifications`; `docs/rules/notifications.md` |
| A tapped notification opens its screen, held until the signed-in screens are up; another account's notification opens nothing | `src/services/notificationRouting.ts` (a reading reminder's tap waits for its plan lookup; Profile's tap navigates with `{ pop: true }`); Navigation Map, "Notification taps" |
| While the app is open a notification shows as a banner, quietly | `showNotificationsQuietly()` in `notifications.ts` |
| Private groups (prompt 47): members, posts, replies, hearts, reports, blocks | migration `20261218120000_reading_groups.sql` (profiles are `public.users_profile`; `leave_reading_group` serves leaving and removal); `reading-group` (actions `status` to `refresh-picture`; its SQL answers mapped in `reading-group/words.ts`), `group-post` (`post`, `delete`, `report`, `block`); `ReadingGroupScreen` (Today, Discussion, Members, opening on Discussion; the group's menu: Invite, Change my name in groups, Leave the group, and the leader's four) |
| Members read by the app under row level security, current and former, in join order; the account's groups | `selectMembers` in `src/data/groupRemote.ts` (`MEMBER_COLUMNS` in `src/data/columns.ts`; the select grant names its columns); `readMyGroups()` in `src/data/groupRepository.ts` |
| Answer codes | `supabase/functions/_shared/errors.ts` (each code's status and message); each function's codes in `process-entry/contracts.ts`, the app's copy in `src/types/index.ts`, kept equal by `src/types/contractParity.ts`; the app's line for each group refusal in `messageFor` (`groupRepository.ts`) |
| A day complete, the days read | `src/utils/planProgress.ts` (`completedDays`; `daysRead`, which never counts a day ticked ahead of its date); the journey's view (`viewOf` in `src/hooks/useReadingPlans.ts`: `daysRead`, `todayComplete`); `src/utils/planCalendar.ts` (`dayOn`) |
| Ticks reach the server through the reading change queue | `src/db/readingChanges.ts` (kinds `start`, `finish`, `stop`, `tick`, `untick`; the local database is at version 9 and does not change in this step), `src/data/readingSync.ts` |
| Sign-out | `signOutCleanup()` in `src/services/account.ts`, before Clerk's `signOut()` |
| Work behind the answer | `EdgeRuntime.waitUntil` (process-entry's speech: a second log line with the same `requestId` and its own `reason`) |
| The EAS project's id | `app.json` `extra.eas.projectId`, read with `expo-constants` (already a dependency) |
| The order's painting on a group | `ReadingHeroFrame` with `orderBanner(plan.arrangement)` (`src/components/reading/ReadingPicture.tsx`): `assets/images/reading-banner-traditional.jpg`, `-chronological.jpg` and `-balanced.jpg` through `readingPictures` in `src/constants/images.ts`. No new picture is needed. |

## Goal

A member gets a notification when someone replies to their post or sends them encouragement, and can turn a group's notifications off. In the group's Members, each member who chooses to share shows "Read today" and how many days they have read, and members who welcome it can be encouraged with one of three short lines. A member's own choices are on one screen, "Sharing and notifications", opened from the group's menu, and apply at once.

## Decisions

1. **Push through Expo's push service.** The app gets an Expo push token after the person allows notifications; the server sends through Expo's API (`https://exp.host/--/api/v2/push/send`), which delivers through Apple. It is the standard way for an Expo app, it holds Apple's credentials through EAS, it reports tokens that no longer work, and it costs nothing ("There is no cost associated with sending notifications through Expo push notification service", Expo's FAQ, read 2026-12-19). Expo's documentation, read the same day: at most 100 messages a request and 600 notifications a second per project; receipts from about 15 minutes after a send, kept 24 hours, at most 1,000 ids a request. Expo's service sees the token and each notification's words, and keeps a notification only until it is delivered, so a notification never carries anything a person wrote (Decision 3), and the privacy policy names Expo. With Expo's "Enhanced Security for Push Notifications" on, a send needs `Authorization: Bearer <EXPO_ACCESS_TOKEN>`: the function sends it when the secret is set, and the owner turns the security on once it is (What you do yourself, A2).
2. **What is pushed, and nothing else**: a published reply to your post, and encouragement sent to you. Not hearts, not every new post, not new members, not reminders (the reading reminder stays local, prompt 45).
3. **The words of a notification**, made on the server: "{name} replied to your post in {group}." and "{name} sent you encouragement: {line}". Never a post's or a reply's words, never a verse. A name and a group's name were screened when they were set (prompt 47). The body only, with no title (iOS heads it with GraceHush); `sound: "default"`, no badge, `threadId` the group's id (iOS stacks a group's notifications); `data` is `{ kind: "group_reply", groupId, day }` or `{ kind: "group_encouragement", groupId }` and nothing else. Nothing is pushed between people who have blocked each other, to a member who left or was removed, to the reply's own writer, for a reply that was not published (a heavy or refused reply is never saved, so it never reaches the push), or for a group the person turned notifications off for.
4. **Sharing and notifications** (draft 9, per group, without its Save button): four switches that apply at once, as Profile's do. "Share when I finish a day’s reading", "Share how many days I’ve read", "Let members encourage me", and under its own heading "Notifications" for this group, then a statement, never a switch: "Your journal, prayers and reflections are never shared." Draft 9's fourth switch ("Keep private notes private") becomes that statement, because nothing private can be shared.
5. **The defaults.** For a person who creates or joins a group, the three sharing switches start on, as draft 9 shows, and the join screen says so: "Members will see your name in groups, your profile picture, what you post and, unless you turn it off, when you finish a day’s reading and how many days you’ve read. Your journal, prayers and reflections are never shared." Notifications start on. A member row that existed before this migration (development only: 47 and 48 reach production in the same build) starts with the three off. If 1.5 ever ships without 48, this decision comes back before 48 ships, with a card for members who joined under 47's words.
6. **How sharing works.** A group journey's days live on the phone (prompt 45), so the phone takes two facts from the journey's view, as the plan's page shows them, and sends them with `reading-group` `progress`: whether today's day of the plan is complete (`finished_on`: the phone's own date when it is, otherwise null) and how many days are read (`days_read`: `daysRead`'s `read`, the number on the plan's page; a day ticked ahead of its date is not counted). The server keeps only the facts whose switch is on; the database refuses a fact while its switch is off, and turning a switch off clears its fact in the same write. Other members read the facts under row level security, like names. "Read today" shows when `finished_on` is the viewer's own date (a viewer in another time zone may see it a few hours early or late); "{n} days read" shows from one day on.
7. **No pressure.** Members stay in join order, as now. Nothing shows for a member who has not read today or does not share: no cross, no count of days missed, no streak, no ranking, never "behind" or "catch up" (prompt 45's rule for Earlier readings).
8. **Encouragement is three fixed lines**, never free text, so it needs no screening: "Keep going. You’re doing well.", "Praying for you today." and "So glad we’re reading together." (keys `keep_going`, `praying`, `together`). At most one from one member to another in 24 hours (a rolling window, as 47's day limits, checked with the sender's membership row locked), only between current members of the group, only to a member who welcomes it, never to yourself, never between people who have blocked each other (a block is never told: the refusal reads as if the member were not found). The receiver sees it as a notification (unless that group's notifications are off) and on the group's Today for 24 hours: "Encouragement from {name}: {line}".
9. **Asking for notifications.** When a person creates or joins a group and the phone has never answered the question (`undetermined`), a `BottomSheet` says one line first ("Get a note when someone in your group replies to you or encourages you."), with "Allow notifications" (the system's question) and "Not now". A "no" is respected: nothing is pushed, and the Notifications row says "Notifications are off for GraceHush." with "Open Settings". A phone that already allowed notifications (for the daily affirmations) is never asked again.
10. **Tokens.** iOS only (Android waits for the App Store, and needs no FCM credentials now). A token is asked for and registered only while the person is in at least one group and has allowed notifications: after a create or a join, once a session when the account's groups are read (after a sign-in or an app start), and when Expo gives a new one (`addPushTokenListener`). When the account's groups are read and there are none, the phone removes its token. The server keeps a token only for an account in a group, at most 5 per account (the oldest goes), and one account per token: a token another account registered moves to the account registering it. At sign-out the phone asks the server to remove its token first, while the session still works, with a 5-second limit; when that fails (offline), sign-out goes on, and the token moves at the next registration on this phone or goes when Expo reports it no longer registered. Account deletion takes every token with the profile.
11. **Receipts.** A send stores each ticket's id on its token. Before the next send to a token whose last ticket is between 15 minutes and 24 hours old, the server reads that receipt: `DeviceNotRegistered`, in a ticket or a receipt, deletes the token. A push that fails never fails the action that caused it.
12. **Analytics**: one event, `encouragement_sent`, with no properties, and the new screen by name in `TRACKED_SCREENS`. Nothing about notifications, tokens or what anyone shares.

Ask-first items (each answered by the owner's yes to this prompt, or struck by them):
- The migration (step 1); `register-push` (new) and the new `reading-group`, `group-post` and `export-data`, deployed by the owner.
- The native change: `enableRemoteNotifications: true` in `app.json` (the plugin then adds the `aps-environment` entitlement), so a new EAS development build; Apple's push key in EAS, set up by the owner.
- The optional `EXPO_ACCESS_TOKEN` secret, created and set by the owner.
- The copy, the Terms and the privacy policy. No dependency (`expo-notifications` and `expo-constants` are installed). A store build only on the owner's own instruction.

## Out of scope

- Pushes for hearts, new posts, new members, removals, a deleted group or reading reminders; a daily digest; a badge count.
- Free-text encouragement or messages between members.
- A push to the other repliers of a thread (only the post's writer).
- Android (after the App Store version).

## What you do yourself (step by step)

**Before the implementation: nothing.** Both `.env.local` files were checked on 2026-12-19, by name only. The app's needs nothing new: the push token uses the EAS project's id already in `app.json`, and no `EXPO_PUBLIC_*` key is added. The functions' file has no `EXPO_ACCESS_TOKEN`; it is optional, and you add it after the implementation (A2). The tests never need it.

**A. After the implementation, before the walk-through (about 40 minutes, plus a build).**
1. **The migration.** In the Supabase dashboard, open the development project, then SQL Editor, New query. In VS Code, open `supabase/migrations/<timestamp>_group_sharing.sql` (the agent gives the exact name), select all, copy, paste it into the query and press Run. Expect "Success. No rows returned". Then run `supabase/tests/rls_selftest.sql` and `supabase/tests/preflight.sql` the same way: every check passes. Send the agent a screenshot of each result.
2. **Expo's push security (recommended, about 5 minutes).**
   1. Open expo.dev and sign in with the account that owns the GraceHush project (the one EAS builds with).
   2. Open the access tokens page (expo.dev/settings/access-tokens: Account settings, then Access tokens). If the project belongs to an organization, open that organization's settings instead.
   3. Click "Create token", name it `gracehush-push`, create it, and copy it: it is shown once.
   4. In VS Code, open `supabase/functions/.env.local`, add a new line `EXPO_ACCESS_TOKEN=` and paste the token right after the `=`. Save. Never paste it into a chat, a prompt or any other file.
   5. In the Supabase dashboard, open the development project, then Edge Functions, then Secrets, and add a secret named `EXPO_ACCESS_TOKEN` with the token as its value. Save.
   6. Back on expo.dev's access tokens page, turn on "Enhanced Security for Push Notifications". Do this only after step 5: from then on Expo refuses a push without the token. Tell the agent "token set".
   7. Skipping this section also works: pushes are sent without the token while the security is off.
3. **The deploys and the types.** In VS Code's terminal, in the repository folder: `npx --yes supabase@2.121.0 functions deploy register-push --project-ref <dev-project-ref> --use-api`, then the same for `reading-group`, `group-post` and `export-data`. Then the database types: in the Supabase dashboard (development project), Integrations, Data API, Docs, then "Generate and download types" under "Generating types"; the file goes to your Downloads folder. The agent can give you all of it as one script that reads the project from `.env.local` and prints no value, as for 47. Tell the agent "deployed". The agent compares the types with `src/types/supabase.ts` and runs the probes itself: 401 with no token and with a made-up one, 405 for a GET, 204 for the preflight, and `register-push` refusing a token of the wrong shape.
4. **Apple's push key and the development build (about 15 minutes, plus the build).**
   1. In VS Code's terminal: `npx eas-cli@27.2.0 build --profile development --platform ios`.
   2. When EAS asks whether to set up Push Notifications for the project, answer yes; when it offers to generate a new Apple Push Notifications service key, answer yes, and sign in to Apple when asked, as for earlier builds. If Apple's sign-in times out from this PC, as it did for 47, tell the agent: the workaround used then still applies.
   3. If Apple says the account already has two push keys (Apple's maximum), choose "Use an existing push key" when EAS lists one; otherwise remove an unused push key at developer.apple.com, Certificates, IDs & Profiles, Keys, and run the build again. The same menu is in `npx eas-cli@27.2.0 credentials --platform ios`, "Push Notifications: Manage your Apple Push Notifications Key".
   4. EAS turns the Push Notifications capability on for the App ID by itself and says so in its output. Check it at developer.apple.com, Certificates, IDs & Profiles, Identifiers, `com.gracehush.app`: "Push Notifications" is ticked. Never paste the key's ID into a chat or a file.
   5. Install the build on the iPhone from the link EAS gives.
5. **The website.** The agent updates `docs/terms-of-use.md` and `docs/privacy-policy.md` and rebuilds the site (`node docs/site/build.cjs "<the effective date>"`). You upload the `site` folder to Cloudflare as before (Workers & Pages, `gracehush-site`, Create deployment, drag the folder in, deploy). The agent checks the live pages.
6. **The second account for the walk-through.** Your yes for the agent to sign the second development account (47's test address, "Test Reader" in groups) in from this PC, through Clerk's development sign-in, and act as it through the functions: join your group with its invitation code, read its members, reply, encourage and leave. Your iPhone stays signed in as you, so the pushes reach it. Nothing about that account is printed but statuses.
7. **The walk-through** (below). Keep GraceHush open on the iPhone, in front and connected to the dev server; the agent gives you one action at a time.

**B. Production (after the walk-through, the readers' answers to prompt 47 and your yes).**
1. The migration and the two self-tests, as in A1, in the production project.
2. `EXPO_ACCESS_TOKEN` in the production project's Edge Functions, Secrets, as in A2 step 5 (the same token), before any push can be sent there.
3. The four deploys as in A3 with `<prod-project-ref>`, with 47's switch `READING_GROUPS_ENABLED` still `false`. The agent probes.
4. The 1.5 build, only on your own instruction. It uses the same push key; Xcode turns the entitlement from `development` into `production` in a store build's archive by itself.
5. App Store Connect: the age rating and App Privacy answers are reviewed with 47's before 1.5 is submitted.

## Steps

### 0. Baseline

1. `git status`, `git log -1`. Prompts 47 and 49 may still be uncommitted in the working tree: leave them, and every other unrelated change, alone (a commit before this step is the owner's choice).
2. Every gate with the counts; PGlite with and without `--negative`; the Deno tests of `reading-group`, `group-post` and `export-data`; the Node suites this step touches (`reading-groups/app.cjs`, `notifications`, `analytics`, `deletion`, `account`).
3. Read `notifications.md`, `notifications.ts`, `notificationRouting.ts`, `services/account.ts` (`signOutCleanup`), 47's migration and functions (`reading-group/handler.ts` and `words.ts`, `group-post/handler.ts`, `_shared/groups/`, `_shared/errors.ts`), `groupRemote.ts`, `groupRepository.ts`, `ReadingGroupScreen.tsx`, `planProgress.ts`, `useReadingPlans.ts` (`viewOf`), `readingSync.ts`, export-data's `archive.ts`, and the expo-notifications notes in `docs/vendor-notes.md`.
4. Write the new tests first, and see each fail for its reason.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_group_sharing.sql`, after `20261218120000_reading_groups.sql`, idempotent, deleting no data, ending with `notify pgrst`:
- `reading_group_members` gains `share_finished_days`, `share_progress` and `welcome_encouragement` (booleans, not null, added with default `false` so the rows already there start off, then their default set to `true` for new rows), `notifications_on` (boolean, not null, default `true`), `finished_on` (date, null) and `days_read` (integer, null, 0 to 1,460, the longest plan), with checks `share_finished_days or finished_on is null` and `share_progress or days_read is null`. A member who leaves or is removed loses the two facts (in `leave_reading_group`, which serves both, or a trigger: a self-test proves it). The app's select grant on the table gains `welcome_encouragement`, `finished_on` and `days_read`, and nothing else: the switches are read through `sharing`, so whether someone turned notifications off is never readable by others. Every write stays the functions'.
- `group_encouragements`: `id`, `group_id` (cascading from the group), `sender_id` and `recipient_id` (cascading from `users_profile`, never equal), `line` (`keep_going`, `praying` or `together`), `sent_at`; indexes for the 24-hour check and the receiver's read. The app selects the rows it sent or received, of a group it is a current member of, with no block either way (the private schema's checks). Rows are inserted only through `send_group_encouragement(p_sender, p_group, p_recipient, p_line)` (`service_role` only), which locks the sender's membership row and answers one word: `sent`, `already`, `not_welcome`, `not_member` (the sender), `no_recipient` (the receiver is not a current member, or is the sender) or `blocked`.
- `push_tokens` (server only: no grant to `anon` or `authenticated`): `token` (primary key), `user_id` (cascading from `users_profile`), `platform` (`ios`), `updated_at`, `last_ticket_id`, `last_ticket_at`; an index on `user_id`.
- `rls_selftest.sql` continues after its last check: a fact cannot be kept while its switch is off; a member's switches are not readable by others; a former member keeps no fact; a non-member, a blocked person and a third member cannot read an encouragement; the app cannot insert an encouragement or touch `push_tokens`; a deleted profile takes its tokens and encouragements. `run-in-pglite.mjs --negative` gets a broken variant for each. A row in `preflight.sql`. The types as Database Rules says (the owner's download, A3).

### 2. The server

1. **`register-push`** (new; POST only, the Clerk token; `{ token, platform: "ios" }` saves, `{ token, remove: true }` removes): a token of the shape Expo's own library accepts (`ExponentPushToken[…]` or `ExpoPushToken[…]`, at most 200 characters), else `INVALID_REQUEST`. Saving keeps nothing for an account in no group; otherwise it upserts by token (the token moves to this account) and keeps the account's newest 5. Removing deletes the row only when it is this account's. Both answer `{ ok: true }`. Not behind the groups' switch. Its request and answer join `process-entry/contracts.ts`, mirrored in `src/types/index.ts` and kept equal by `contractParity.ts`.
2. **`_shared/push/expo.ts`**: given tokens and one message, reads the receipts that are due (Decision 11, at most 1,000 ids a request), sends at most 100 messages a request with a 5-second limit, sends the access token when `EXPO_ACCESS_TOKEN` is set, stores each ticket, and deletes a token Expo reports as `DeviceNotRegistered`. It answers counts only (sent, failed, removed). A general module: prompt 50 adds its own kind (the answer to a request to join).
3. **`_shared/push/words.ts`**: the two sentences of Decision 3 and the three lines of Decision 8 by key, the only server copy of them; a test keeps the lines equal to `copy.ts`.
4. **`group-post` `post`**: after a reply is saved and answered, behind the answer (`EdgeRuntime.waitUntil`), the push to the post's writer under Decision 3's rules. The function reads the blocks both ways itself (the service role does not meet row level security).
5. **`reading-group`**, four new actions behind the switch and the bar, each for a current member of the group (`NOT_MEMBER` otherwise):
   - `sharing` (`{ groupId }`) answers the person's four switches.
   - `set-sharing` (`{ groupId }` with any of `shareFinishedDays`, `shareProgress`, `welcomeEncouragement`, `notificationsOn`) writes them, clears a fact whose switch goes off, and answers the four.
   - `progress` (`{ groupId, finishedOn, daysRead }`; a date no later than the server's date plus one day, or null; a count from 0 to the plan's total days) keeps the facts whose switch is on and ignores the others; answers `{ ok: true }`. Not screened (no words) and not counted.
   - `encourage` (`{ groupId, recipientId, line }`) writes through `send_group_encouragement`, answers `{ ok: true }`, then pushes behind the answer. `words.ts` maps each word to one code: `already` to `ENCOURAGED_RECENTLY` and `not_welcome` to `NOT_WELCOME` (both new, 409, in `_shared/errors.ts` with their messages, "You’ve already encouraged them today." and "They aren’t receiving encouragement right now."), `not_member` to `NOT_MEMBER`, and `no_recipient` and `blocked` to `NOT_FOUND`.
   The requests, answers and the two new codes join `ReadingGroupRequest` and the reading group's codes in `process-entry/contracts.ts`, mirrored in `src/types/index.ts` and kept equal by `contractParity.ts`.
6. **`export-data`** (schema 6): each reading group gains the person's four switches and the encouragements they sent and received (the line and the time; never the other person's id or name). The README says so. Tokens are not exported.
7. **The logs**: the allow-listed fields only. A push writes a second line with the same `requestId`, `reason: "push"`, and the counts `pushSent`, `pushFailed`, `pushRemoved` and `pushMs`, also when nothing was sent. `register-push` logs its action and status. Never a token, a name, a group, a line, a ticket or an id.
8. **Tests**: nothing pushed to the reply's own writer, a blocked person either way, a former or removed member, a group with notifications off, or for a refused or heavy reply; never a post's words in a push; a fact never kept while its switch is off, and cleared when it goes off; `progress` ignores a fact whose switch is off; the encouragement's limits (a second within 24 hours, an unwelcome receiver, yourself, a non-member, a block); a token kept only for an account in a group, moved between accounts and capped at 5; removing another account's token does nothing; a receipt read when due and `DeviceNotRegistered` deleting the token; a failed or slow Expo never failing the action; the access token sent only when set; existing members' sharing off.

### 3. The app

1. `app.json`: `enableRemoteNotifications: true` (no `mode`: `development` is right for development builds, and Xcode switches a store archive to `production`). `npx expo config --type introspect` shows the `aps-environment` entitlement and nothing else new on iOS.
2. **`notifications.ts`** (still the only file that imports `expo-notifications`) gains `getPushToken()` (`getExpoPushTokenAsync` with `projectId` from `Constants.expoConfig?.extra?.eas?.projectId`, iOS only, `null` on any failure) and `addPushTokenChangeListener()`.
3. **`src/services/pushRegistration.ts`**: registers the token while Decision 10 holds (after a create or a join, once a session when the account's groups are read, and on each new token) through `register-push` (`src/api/`, beside the group calls), and removes it when the groups are read and there are none; a failure waits for the next of those moments. `signOutCleanup()` removes the token first, right after the live talk and Realtime end, with a 5-second limit, never blocking sign-out.
4. **Taps** (`notificationRouting.ts`): `group_reply` opens `ReadingGroup` with `{ groupId, section: "discussion", day }`, `group_encouragement` with `{ groupId, section: "today" }`, only when the group is one of the signed-in account's groups (`readMyGroups()`; the tap waits for that answer as a reading reminder's tap waits for its plan lookup); otherwise nothing opens. It navigates with `{ pop: true }`, as Profile's tap does, and `ReadingGroup` gains the two optional params and `getId` by `groupId`, so a tap reaches a group already open without a second copy of its screen (prove it with the repo's `StackRouter`, as the review method does). The group's screen follows a new `section` and `day` when they change.
5. **The phone's facts**: after the server confirms a tick or untick of a group journey (the sync engine's success, two seconds after the last one), after a sharing switch is turned on, and when the group opens, the phone takes the journey's `todayComplete` and `daysRead` from its view (as `viewOf` makes them) and sends them with `progress` when they differ from what it last sent this session. A failure waits for the next of those moments.
6. **"Sharing and notifications"** (`src/screens/reading/GroupSharingScreen.tsx`, pushed, `GroupSharing: { groupId }`; draft 9 without its Save button): the back chevron and the title, the line "Choose what you’d like to share with this group.", a card with the group's name and its plan over the order's painting (`ReadingHeroFrame` with `orderBanner`, as on the group's screen), the three sharing rows and the Notifications row (each an icon tile, a title, a line and a switch; the icons through `Icon.tsx`), then the statement with a lock. It reads `sharing` on opening (online only, and says so offline); a switch changes at once and goes back with "That didn’t go through. Try again." when the write fails. The group's menu gains "Sharing and notifications" after Invite, for every member.
7. **Members** (`MEMBER_COLUMNS` gains the three columns): under a name, "Read today" when the member's `finished_on` is today, and "{n} days read" from one day on, joined with " · ", for every member who shares (you too); "Encourage" for a current member who welcomes it (never yourself), opening a `BottomSheet` with the three lines; once sent, "Encouraged" until 24 hours have passed (from the person's own sent rows). A refusal shows its line (`messageFor` gains the two new codes). The row holds up at 320dp and at font scale 1.3 (measure it).
8. **Today** (the group's): "Encouragement from {name}: {line}" for each encouragement received in the last 24 hours from a current member, under the journey's card.
9. **The notification question** of Decision 9, after a create or a join, when the answer is `undetermined`.
10. **The join screen's** line changes as Decision 5 says.
11. **Analytics**: `encouragement_sent` after `encourage` answers `ok`; `GroupSharing` in `TRACKED_SCREENS`.
12. **Haptics**: the four switches tick when they change (`selection`, as every switch does); nothing else.

### 4. Copy (`src/constants/copy.ts`, for the owner's approval)

"Sharing and notifications"; "Choose what you’d like to share with this group."; "Share when I finish a day’s reading"; "Let the group see when you finish each day’s reading."; "Share how many days I’ve read"; "Let the group see how many days of the plan you’ve read."; "Let members encourage me"; "Receive a short word of encouragement from your group."; "Notifications"; "Replies to your posts and encouragement from this group."; "Your journal, prayers and reflections are never shared."; "Get a note when someone in your group replies to you or encourages you."; "Not now"; "Read today"; `${n} days read` ("1 day read"); "Encourage"; "Encouraged"; `Encourage ${name}`; the three lines of Decision 8; `Encouragement from ${name}: ${line}`; "You’ve already encouraged them today."; "They aren’t receiving encouragement right now."; the join screen's line of Decision 5; the accessibility labels of the switches (with their state) and of Encourage (with the name). Reused: "Allow notifications", "Notifications are off for GraceHush.", "Open Settings", "That didn’t go through. Try again.", "Connect to the internet to do this.". The push sentences live on the server (`_shared/push/words.ts`) and go to the owner with this list. The owner may add the three lines to the readers' review.

### 5. The Terms and the privacy policy (the owner uploads the site)

- **Terms §7**, "Reading groups", under "Private, by invitation": members also see, unless you turn it off, when you finish a day's reading and how many days you've read; a new line on encouragement (three fixed lines, at most one a day from each member, only when you welcome it) and on notifications (a reply to your post and encouragement, turned off per group).
- **Privacy policy**: 1.1 (your sharing choices, the two facts, encouragement, a push token per device); 1.7 (what members see, encouragement, notifications and their words, never what anyone wrote); section 3 (Expo, with its privacy policy: your phone's push token and each notification's words, a member's name in groups and a group's name and, for encouragement, one of three fixed lines, never what anyone wrote, kept only until delivered; Apple delivers it); section 6 (a group's notification may appear on the lock screen with a member's name and the group's name; previews can be hidden in the phone's settings); section 7 (a token until sign-out on that phone, until you are in no group, until Expo reports it gone, or until account deletion; an encouragement until the group or either account is deleted; the facts while shared); 1.4 (the event and the screen); 8 (export and deletion cover them); section 4 unchanged.

### 6. Deploy order (the owner's)

1. Development: the migration and self-tests; `EXPO_ACCESS_TOKEN` (optional); the four deploys and the types; the push key and a development build with the push capability (the owner starts it); the site; the walk-through.
2. Production: the migration, the secret, the deploys (switch off), then 1.5 (with 47) on the owner's own instruction.

## Verification

Part A: every gate with the counts (lint, typecheck, the export for iOS and Android); PGlite checks and variants, with and without `--negative`; the functions' Deno check, lint, fmt and tests; the Node suites; and breakages, each caught by a named test: a post's words in a push; a push to a blocked person; a push to a muted group; a push for an unpublished reply; a fact kept while its switch is off; a day ticked ahead counted in `days_read`; a second encouragement within 24 hours accepted; a token kept for an account in no group; a token in the log; existing members' sharing on by default; the server's three lines different from `copy.ts`; a new code missing from the app's contract; `expo-notifications` imported outside `notifications.ts`.

## Phone walk-through

Before B0:
- **Build**: the development build with the push capability (A4), installed; GraceHush open as the owner, in front and connected to the dev server.
- **The group**: a new group of the owner's (47's walk-through group was deleted in its B12), made from the owner's kept Traditional journey with "Read this plan with others", as 47's B2. If `AiPermissionSheet` shows (a new build may hold no permission on the phone, as in 47's B1), the owner taps "Allow"; the agent drives the rest through the app's own handlers.
- **The second account** acts from this PC (A6), with the owner's yes, and joins with the invitation code.
- **Cost**: a few screened names and posts, less than one cent; Expo's push is free.

B0. The group and the token.
- **Do (agent):** create the group; **(owner)** "Allow" if a sheet asks for the AI permission or for notifications.
- **Expect:** the group opens; the notification question only on a phone that never answered it.
- **Read:** the recorder: `register-push` answered 200 once (the token is never read or printed); then the second account joins, and Members reads "2 members".

B1. Finishing today, shared.
- **Do (agent):** tick today's readings through the day's own handlers.
- **Expect:** in Members, the owner shows "Read today · {n} days read", with {n} the plan page's number.
- **Read:** the second account's read of the owner's member row: `finished_on` today, `days_read` equal to the plan's page.

B2. Sharing and notifications.
- **Do (agent):** open the group's menu, "Sharing and notifications"; turn "Share how many days I’ve read" off, then on.
- **Expect:** each switch applies at once; the statement shows; while off, Members shows "Read today" alone.
- **Read:** the `set-sharing` answers; the second account's read: `days_read` null while off, back after the switch is on again (the phone sends `progress`).

B3. A reply's notification.
- **Do:** the agent posts as the owner on today's thread (a made-up line); the owner locks the phone; the agent replies as the second account.
- **Expect:** on the lock screen "{name} replied to your post in {group}." with none of the reply's words; a tap opens the group's Discussion on that day.
- **Read:** the owner's screenshot of the lock screen; the route after the tap.

B4. Encouragement, both ways.
- **Do:** the agent sends "Praying for you today." to the owner as the second account, then tries again; then, on the phone, presses Encourage on the second account (who welcomes it) and chooses "Keep going. You’re doing well."
- **Expect:** the owner's notification and the line on the group's Today; the second try answers `ENCOURAGED_RECENTLY`; the phone's row shows "Encouraged".
- **Read:** the answers; the second account's received row.

B5. Notifications off.
- **Do:** the agent turns the group's Notifications off on the phone; the second account replies again.
- **Expect:** no notification within a minute (the owner says so).
- **Read:** the `set-sharing` answer; the function's push line in the dashboard's logs (`pushSent: 0`), a screenshot from the owner.

B6. Sign-out.
- **Do (owner):** sign out; the second account replies again; sign back in.
- **Expect:** nothing arrives while signed out; after signing in, the token is registered again.
- **Read:** the recorder: the removal answered 200 before the session ended, then a new registration.

Afterwards: the second account leaves the group; the owner keeps or deletes the group (deleting is the owner's); the recorder is removed.

Not verified on the phone: a token Expo reports as no longer registered (tests); a blocked member's pushes (tests); a store build's production APNs; Android; production.

## AGENTS.md updates

The core `AGENTS.md`: "The stack in brief", Client: `expo-notifications` also remote since 1.5, through Expo's push service, for groups only; "Project in brief", the 1.5 sentence: a note when someone replies or encourages, and what a member chooses to share; the non-negotiable "Nothing leaves the phone without permission": a push token is made and sent only while the person is in a group and has allowed notifications. Copy it to `prompts/AGENTS.md` and check the size as always.

In `docs/rules/`:
1. **`notifications.md`**: "Local notifications only" becomes local for everything but the two group pushes; the pushes, their words and data, the tokens, receipts, the per-group switch, the taps.
2. **`backend.md`**: `register-push`, `_shared/push/`, the four new actions and the two new codes, the reply's push, `EXPO_ACCESS_TOKEN` among the secrets, the log fields.
3. **`database.md`**: the migration.
4. **`data-and-sync.md`** (Reading Group Data Rules): the facts, the switches, encouragement, what is read when.
5. **`screens.md`** (12c): Sharing and notifications, Members, Today's encouragement, the notification question, the join line, and the four switches' tick beside "no haptic".
6. **`navigation.md`**: `GroupSharing`, `ReadingGroup`'s new params and `getId`, the push taps.
7. **`privacy-and-analytics.md`**: the event and the screen, Expo as a processor, the token rule.
8. **`crisis-safety.md`**: a push carries no words, and an unpublished reply is never pushed.
9. **`auth.md`**: `signOutCleanup` removes the token first.
10. **`ui-and-design.md`**: the four switches among the `selection` moments; the copy note.
11. **`stack-and-architecture.md`**: push registration.
12. **`testing-and-release.md`**: the walk-through's second account from this PC.
13. **`docs/vendor-notes.md`** (Expo push: the endpoints, the limits, receipts, the access token, the APNs key through EAS, the entitlement), **`docs/architecture-tree.md`** and **`docs/build-log.md`**.
