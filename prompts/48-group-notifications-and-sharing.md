# 48 · Group notifications and sharing your reading (release 1.5, after 47)

Read AGENTS.md first and follow it strictly.

The fourth of the lead's six reading-plan prompts (the list is at the top of prompt 45). Draft 9, "Accountability preferences", lets a member choose what their group sees: "Share my daily completion", "Share my progress summary", "Allow encouragement notifications", and "Keep private notes private". A group feels alive when a reply or a word of encouragement reaches its member, and that needs push notifications, which GraceHush has never sent: every notification so far is local (`app.json`: `enableRemoteNotifications: false`).

This step needs one migration, one new Edge Function and changes to two of prompt 47's, the push capability in the app (a native change, so a new build), Apple's push key in EAS, and an app build. It ships with 47 in 1.5.

Status: draft, written 2026-12-17 on the owner's instruction "Go with all your recommendations and write the prompts". Before "Implement", it waits on prompt 47 being built, and the owner's yes to the migration, the deploys, the native change, the push key (an Apple-side action, the owner's), the copy and the privacy policy.

## What is there today

| What | Where |
| --- | --- |
| Local notifications only: the affirmations, the trial reminder, the reading reminder | `app.json` (`expo-notifications`, `enableRemoteNotifications: false`); `notifications.md` |
| A tapped notification opens its screen | `services/notificationRouting.ts` |
| Private groups: members, posts, replies, hearts, reports, blocks; members see names and pictures only | Prompt 47: `reading-group`, `group-post`, `ReadingGroupScreen` |
| The reading plan's day and progress, known only on the person's phone (the plan file is there) | Prompt 45: `planCalendar.ts`, `useReadingPlans` |

## Goal

A member gets a notification when someone replies to their post or sends them encouragement, and can mute a group. In the group's Members, each member who chooses to share shows whether they have read today and how far they are through the plan, and members who welcome it can be encouraged with one of three short lines. A member's own choices are in the group's menu, "What I share", and apply at once.

## Decisions

1. **Push through Expo's push service.** The app registers an Expo push token after the person allows notifications; the server sends through Expo's API, which delivers to Apple. It is the standard way for an Expo app, it handles Apple's credentials through EAS, and it reports tokens that no longer work. The cost: Expo's service sees the token and the notification's words, so a notification never carries anything a person wrote (Decision 3), and the privacy policy names Expo.
2. **What is pushed, and nothing else**: a reply to your post, and encouragement sent to you. Not hearts, not every new post, not reminders (the reading reminder stays local, prompt 45).
3. **The words of a notification**: "{name} replied to your post in {group name}." and "{name} sent you encouragement: {line}". Never a post's or a reply's words. A name and a group name were screened when they were set (prompt 47). Nothing is pushed between people who have blocked each other, to a member who left, or for a group the person muted.
4. **What I share** (draft 9, per group): "Share when I finish a day’s reading", "Share my progress through the plan" and "Let members encourage me", three switches that apply at once (as Profile's do; no Save button), and the statement, never a switch: "Your journal, prayers and reflections are never shared."
5. **The defaults, and consent.** For a person who joins or creates a group from this release on, the three are on, and the join screen says so: "Members will see your name in groups, your profile picture, what you post, and, unless you turn it off, when you finish a day’s reading and how far you are." A member who joined under prompt 47 agreed to less: their switches start off, and the group shows them once a card, "You can now share your reading with this group.", with "Choose what I share" and "Not now".
6. **How sharing works.** The plan's days live on the phone, so the phone works out its own day and progress and writes only two facts to its membership: the date it last finished a day's reading, and the percentage of the plan read. Others see them only through the server, which hides each fact while its switch is off. Turning a switch off clears its fact.
7. **Encouragement is three fixed lines**, never free text, so it needs no screening: "Keep going. You’re doing well.", "Praying for you today." and "So glad we’re reading together." At most one from one member to another a day, only to a member who welcomes it and has not blocked the sender. The receiver sees it as a notification (unless the group is muted) and on the group's Today for that day.
8. **Asking for notifications.** On creating or joining a group, when GraceHush has not asked yet: one line first ("Get a note when someone in your group replies to you or encourages you."), then the system's question. A "no" is respected: nothing is pushed, and the group menu's Notifications row says how to allow them in Settings.
9. **Muting**: the group menu's "Notifications" switch, per group, on by default.
10. **Tokens**: kept per device, replaced when Expo gives a new one, removed at sign-out (before the session ends) and when Expo reports one as no longer registered.
11. **Analytics**: one event, `encouragement_sent`, with no properties. Nothing about notifications or what anyone shares.

Ask-first items:
- The migration (step 1); `register-push` and the new `reading-group` and `group-post`, deployed by the owner.
- The native change: `enableRemoteNotifications: true` in `app.json` (the push entitlement), so it needs a new EAS build; Apple's push key added in EAS by the owner (`eas credentials`).
- The copy and the privacy policy. No dependency (`expo-notifications` is installed). A store build only on the owner's own instruction.

## Out of scope

- Pushes for hearts, new posts, new members or reading reminders; a daily digest.
- Free-text encouragement or messages between members.
- Android.

## Steps

### 0. Baseline

`git status`, `git log -1` (prompt 47 built); every gate with the counts; read `notifications.md`, `notificationRouting.ts`, prompt 47's functions and screens; write the new tests first.

### 1. The migration (after the owner's yes)

`<timestamp>_group_sharing.sql`, idempotent, ending with `notify pgrst`:
- `push_tokens` (server only): `user_id` (cascading), `token` (unique), `platform`, `updated_at`.
- `reading_group_members` gains `share_finished_days`, `share_progress`, `welcome_encouragement` and `notifications_on` (booleans; for existing rows the first three false and the fourth true, for new rows the server sets them as Decision 5 says), `last_finished_on` (date, null) and `percent_read` (0 to 100, null). The app updates only `last_finished_on` and `percent_read` on its own membership; the switches go through `reading-group`.
- `group_encouragements`: `sender_id`, `recipient_id`, `group_id` (cascading), `line` (one of three keys), `sent_on` (date), unique `(sender_id, recipient_id, sent_on)`; the receiver selects their own; inserts through `reading-group` only.
- Self-test checks and broken variants for each rule; a row in `preflight.sql`; the types.

### 2. The server

1. **`register-push`** (POST; `{ token, platform }` to save, `{ token, remove: true }` to remove): a valid Expo token shape only; the log holds no token.
2. **`_shared/push/expo.ts`**: send a batch to Expo's push API, read the tickets, then the receipts, and remove a token Expo reports as `DeviceNotRegistered`. A failure never fails the action that caused it.
3. **`group-post`**: after a reply is saved, push to the post's writer under Decision 3's rules.
4. **`reading-group`**: the actions `members` (each member's name, picture and role, with `last_finished_on` and `percent_read` only where shared, and whether they welcome encouragement), `set-sharing`, `set-notifications` and `encourage` (the limits of Decision 7; then the push).
5. **The log**: the allow-listed fields only, and the number of pushes sent and failed. Never a token, a name, a group, a line or an id.
6. **Tests**: nothing pushed to the writer of the reply, a blocked person, a former member or a muted group; never a post's words in a push; a hidden fact while its switch is off, cleared when turned off; the encouragement limits; a token removed on `DeviceNotRegistered`; existing members' defaults off.

### 3. The app

1. `app.json`: `enableRemoteNotifications: true`.
2. **`src/services/pushRegistration.ts`**: after permission, `getExpoPushTokenAsync` with the project's id from the app config, sent with `register-push`; again when the token changes; removed in `signOutCleanup()` before the session ends.
3. **Routing**: a tapped reply opens the group's Discussion on that day; a tapped encouragement opens the group's Today.
4. **The phone's facts**: when a day of a group's plan is completed, and when progress changes, the phone writes `last_finished_on` and `percent_read` for that membership (only while the switches are on), through the reading change queue of prompt 45 (offline-safe).
5. **"What I share"** (`GroupSharingScreen`, pushed from the group's menu; draft 9 without its Save button): the three switches and the statement.
6. **Members**: a check and "Read today" for a member who shared finishing today's reading; their percentage when shared; "Encourage" for a member who welcomes it, opening a `BottomSheet` with the three lines. The receiver's Today shows "Encouragement from {name}: {line}".
7. **The consent card** of Decision 5 for members who joined before this release.
8. **The join screen's** line changes as Decision 5 says.
9. Haptics: the three switches tick when they change (`selection`); nothing else.

### 4. Copy (`src/constants/copy.ts`, for the owner's approval)

"What I share"; "Share when I finish a day’s reading"; "Let the group see when you finish each day’s reading."; "Share my progress through the plan"; "Let the group see how much of the plan you’ve read."; "Let members encourage me"; "Receive a short word of encouragement from your group."; "Your journal, prayers and reflections are never shared."; "Notifications"; "Get a note when someone in your group replies to you or encourages you."; "Read today"; `${percent}% read`; "Encourage"; the three lines of Decision 7; `Encouragement from ${name}: ${line}`; `${name} replied to your post in ${group}.`; `${name} sent you encouragement: ${line}`; "You can now share your reading with this group."; "Choose what I share"; "Not now"; the join screen's line of Decision 5.

### 5. The privacy policy (the owner rebuilds and deploys the site)

Expo's push service as a processor (the token and a notification's words: a name, a group's name, a fixed line; never what anyone wrote); what members see when sharing is on; tokens removed at sign-out and account deletion.

### 6. Deploy order (the owner's)

1. Development: the migration; the functions; the push key in EAS; a development build with the push capability (the owner starts it); the walk-through.
2. Production: the migration, the functions, then 1.5 (with 47) on the owner's own instruction.

## Verification

Part A: every gate with the counts; PGlite checks and variants; the functions' tests; breakages each caught by a named test: a post's words in a push; a push to a blocked person; a shared fact visible while its switch is off; a second encouragement the same day accepted; a token in the log; existing members' sharing on by default.

## Phone walk-through

Before B0:
- **Build**: a development build with the push capability (the owner starts it), installed.
- **Accounts**: the owner's own and the second development account, in one group on the one-year Traditional plan (made in prompt 47's walk-through or again now); switching accounts is the owner's.
- **Cost**: nothing new (Expo's push service is free at this size).

B0. Starting state.
- **Do:** open the build signed in as the owner; allow notifications when asked.
- **Expect:** the group on the Bible tab.
- **Read:** a token row for this device on the server (its existence only).

B1. What I share.
- **Do:** open the group's menu, "What I share"; turn "Share my progress through the plan" off, then on.
- **Expect:** the switches apply at once; the statement shows.
- **Read:** the membership's switches; `percent_read` cleared while off.

B2. Finishing today, shared.
- **Do:** finish today's readings.
- **Expect:** in Members, the owner shows "Read today" and their percentage.
- **Read:** `last_finished_on` and `percent_read`; the `members` answer.

B3. A reply's notification (the owner switches to the second account and replies to the owner's post, then switches back and locks the phone; or the agent sends the reply through the second account's own handler with the owner's yes).
- **Do:** wait for the notification, then tap it.
- **Expect:** "{name} replied to your post in {group}." with no words of the reply; the tap opens the Discussion on that day.
- **Read:** ask the owner for a screenshot; the route after the tap.

B4. Encouragement.
- **Do:** as the second account, tap "Encourage" on the owner and choose "Praying for you today."; then try again.
- **Expect:** the first is sent; the second says it was already sent today.
- **Read:** the row; the push's ticket.

B5. Mute.
- **Do:** as the owner, turn the group's Notifications off; the second account replies again.
- **Expect:** no notification.
- **Read:** no push sent (the log's count).

B6. Sign-out.
- **Do:** sign out.
- **Expect:** the sign-in screen.
- **Read:** this device's token removed from the server.

Not verified on the phone: a token Expo reports as no longer registered (tests); Android; production.

## AGENTS.md updates

The core `AGENTS.md`: "The stack in brief", Client: `expo-notifications` now also remote, through Expo's push service, for groups only. Copy and check as always.

In `docs/rules/`:
1. **`notifications.md`**: push, what is sent and never, the tokens, muting; the line "local only" now says local for everything but the two group pushes.
2. **`backend.md`**: `register-push`, `_shared/push/expo.ts`, the new actions.
3. **`database.md`**: the migration.
4. **`screens.md`** (12c): What I share, Members, encouragement.
5. **`privacy-and-analytics.md`**: the event, Expo as a processor, the policy's lines.
6. **`stack-and-architecture.md`**: push registration.
7. **`docs/architecture-tree.md`** and **`docs/build-log.md`**.
