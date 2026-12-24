# 50c · Leaders approve posts first (release 1.7)

Read AGENTS.md first and follow it strictly. This step touches what a heavy post meets: read `crisis-safety.md` ("Reading groups' heavy moments") before any change.

The owner's idea (2026-12-23): the person who runs a community should be able to check what is posted before the others see it, as the owner of a YouTube channel can. Some leaders see safety differently from others, so it is a choice, and it is off until a leader turns it on.

It is a **second layer**. GraceHush's own checks come first and stay on for everyone: a leader can be stricter than GraceHush, never looser. A leader is not trained for someone in danger and may be asleep, and Apple holds the app itself responsible for filtering, reports and blocks (App Store Review Guideline 1.2).

It needs one migration, two new actions (`group-post`, `reading-group`), a new version of `export-data` and `delete-account`, and app code. No dependency, no native change, no new development build, no new switch on the server.

Status: built 2026-12-24, on development and walked through the same day, B0 to B5 PASS (its entries in `docs/build-log.md` say what was decided on the way); the owner approved the words of steps 5 and 6 the same day; written 2026-12-23, after the review of prompts 52 to 59. One step of release 1.7. The readers see them on prompt 57's page. Production waits for release 1.7.

## What is there today

| What | Where |
| --- | --- |
| The path of a post: the token, the fields, the switch and the bar, a current member, the parent of a reply; **the screening** (a heavy post answers `{ heavy, helpKind }`, is saved nowhere, and its writer alone sees `GroupHeavySheet`); then the links rule and the day's limit (30 posts in 24 hours); then the kindness check (`{ refused: true }`); only then is it saved, and the writer of the post it answers gets a push | `supabase/functions/group-post/handler.ts` (`post`, `refusePostedToday`), `_shared/groups/request.ts` (`screenAndCheck`), `_shared/groups/constants.ts` (`GROUP_LIMITS`) |
| What a leader can do: remove any post or member, welcome or decline people who ask to join, make the group private again, hand over the lead, delete the group. When the leader leaves, the member who joined first leads | the menus of `ReadingGroupScreen`, `leave_reading_group` |
| A day's thread, read again every 30 seconds while the Discussion is open | `hooks/useReadingGroups.ts` (`useGroupThread`), `data/groupRepository.ts` (`loadThread`, `sendPost`), `data/groupRemote.ts` |
| The rows "Asking to join" with Welcome and Decline: the model for a post that waits | `screens/reading/ReadingGroupScreen.tsx` |
| The push to a leader about a request: at most one an hour a group | `_shared/groups/push.ts` (`askerName`), `_shared/push/words.ts` |
| What a tapped notification opens: a group, at the part it is about (`section`) | `services/notificationRouting.ts` |
| A person's own posts in the export; the deletion's list of the groups' tables | `_shared/account/userData.ts`, `export-data/archive.ts`, `delete-account/lifecycle.ts` (`GROUP_TABLES`) |

## Goal

A leader who wants to can read each post before the group does, and answers it with one tap. A person whose post waits knows it, and their words are never lost.

## Decisions

1. **One switch for each group, the leader's alone, off to begin with:** "Approve posts first", in the group's menu. It asks before it turns on, and says what it does. It covers posts and replies of every member but the leader.
2. **GraceHush's checks come first, exactly as today.** A heavy post never waits: its writer alone sees the private sheet with the help line, and the leader neither sees it nor learns of it. A refused post, a link and the day's limit are answered as today. So a leader is only ever asked about words that passed.
3. **A waiting post is seen by two people:** its writer, and the leader. It is in no thread, has no hearts and no replies, and does not move the group in Find.
4. **The leader answers with "Approve" or "Decline".** The posts that wait stand at the top of the Discussion, the oldest first, each with the writer, the day, what it answers and its words; five show, then "Show all". The Discussion's tab carries their number.
   - **Approve:** the post joins its day as the newest one, with the time of the approval, so nobody misses it. A reply then tells the writer of the post it answers, as every reply does.
   - **Decline:** nobody but its writer sees it again. No reason is asked, because a reason would be words to check too. It is no strike and counts against nobody.
5. **Seven days.** A post nobody answers in 7 days leaves the leader's list and is not shared.
6. **The writer always knows.** Their post stands at its day with "Waiting for your leader". Declined, or after 7 days, it says so, says that only they can see it, and offers "Keep it in my journal" (New Entry opened with `words`, as the groups' private sheet does). It stays until they delete it, leave the group or delete their account.
7. **Members are told before they write:** while the switch is on, a line under the composer says "Your leader reads posts before the group sees them."
8. **One new notification,** to the leader: "A post is waiting for you in {group}.", with no name and no words, at most one an hour a group, under the group's own notifications switch. A tap opens the Discussion. The writer gets none: the group's screen tells them.
9. **When the lead passes on, the switch goes off,** by "Hand over" or because the leader left: otherwise posts would wait for someone who never chose this. What already waits stays, and the new leader answers it. Turning the switch off by hand also leaves what waits to be answered.
10. **A member who leaves, is removed or is barred takes their waiting posts with them.** Between two people who blocked each other a waiting post is not shown to the leader, and ends after its 7 days.
11. **Older versions of the app keep working.** The answer to a post that waits is today's `{ post }` with `waiting: true` beside it. Release 1.5 or 1.6 shows it to its writer as posted until the next refresh, and nothing breaks.
12. **Analytics:** nothing new. `group_post_sent {}` is sent as today, also for a post that waits.
13. **The export:** a waiting or declined post is listed among the person's own posts, with the same fields. So the export's shape and its schema version do not change, and neither do the numbers of prompts 55 to 59.

**Why it is off to begin with:** with it on, a group is quiet whenever its leader is busy, and a thought on today's reading may show two days late.

## Out of scope

- A list of blocked words: it stops innocent sentences ("my father died"), and people easily write around it. The kindness check reads the meaning.
- Trusted members whose posts never wait, co-leaders, approving a new member's first post only, a reason for a decline, editing a waiting post.
- Friends and prayer requests (55 to 57): there each person already decides whom they accept, remove, block and report.

## What you do yourself (step by step)

**Before the implementation: one yes,** to the migration of step 1. It adds one table for the posts that wait, and one on/off field to each group. Your yes to implementing this prompt, given after reading this line, counts as that yes. There is nothing else to set up: no key, account or switch is missing or needed.

**A. After the implementation, before the walk-through (about 12 minutes).** The agent tells you when, one step at a time.
1. **The migration on development (3 minutes).** Open https://supabase.com/dashboard, click the development project, then **SQL Editor** and the **+** for a new query. The agent has put the migration on your clipboard, with a line at its top that stops anywhere but development: press **Ctrl+V**, then **Run**. Only this file, never an older one again. It worked when it says "Success. No rows returned". Reply "done".
2. **The two self-tests (3 minutes).** The same way, each in a new query: `supabase/tests/rls_selftest.sql`, then `supabase/tests/preflight.sql`. The agent's copy of the first ends in one row (how many checks, passed and skipped); none may have failed. Send a screenshot of each.
3. **The deploy (4 minutes).** In PowerShell, in the repository's folder: `node $HOME/Downloads/GraceHush-tools/owner-deploy-50c.cjs`. The agent writes it during the implementation. It stops when the migration is not there, deploys `group-post`, `reading-group`, `export-data` and `delete-account` to development, checks them from outside and saves the database types. It worked when the last line is "ALL STEPS OK". Reply "done".
4. **The dev server (2 minutes).** **Ctrl+C** in its terminal, `npx expo start -c --dev-client`, then close GraceHush fully on the iPhone and open it again.
5. **The second account.** Your yes to the agent signing in "Test Reader" from this PC. Your iPhone stays signed in as you.

**B. Production (on your own words),** with release 1.7, before part B of prompt 57, whose deploy reads this table too:
1. The migration and the two self-tests, as in A1 and A2, in the production project.
2. The agent's production tool deploys the same four functions, taken from the commit of the release (`backend.md`). Nobody notices anything until a leader has 1.7 and turns the switch on.
3. The new words of the Terms and the policy go up with prompt 57's website.

## Steps

### 0. Baseline

Run Part A before changing anything and write the counts down: lint; typecheck; the Deno suites and `export-data`'s; the Node suites `reading-groups`, `notifications`, `analytics`, `account` and `deletion`; PGlite with and without `--negative`. Write the new tests first and see each fail for its reason.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_group_post_approval.sql`, last in the folder, ending with `notify pgrst, 'reload schema'`. This shape was proven in PGlite on the repository's migrations, run twice, under both settings of "Automatically expose new tables": 43 checks each; 13 of 14 broken variants caught, and the fourteenth opens nothing (the function runs with its caller's rights).

- **`reading_groups.approve_posts`** (boolean, not null, false). Members read it through the table's grant; only the server writes it.
- **`reading_group_waiting_posts`:** `id`, `group_id` and `user_id` (cascading), `day`, `parent_id` (cascading from `reading_group_posts`, so a deleted post takes the replies that wait), `body`, `created_at`, `declined_at`. The same checks as a post, and the same reply rule: `reading_group_posts_reply_check()` as its trigger before an insert. Indexes on `(group_id, created_at)`, `(user_id, created_at)` and `parent_id`.
- **Row level security,** one policy to read: one's own rows always; the leader of the group the rows that are not declined and not older than 7 days, unless the two blocked each other. `authenticated` gets select alone. `service_role` gets all four.
- **`answer_waiting_post(p_leader, p_post, p_approve)`** (`security invoker`, empty `search_path`, `service_role` alone): the row held `for update`; `gone` when it is not there, declined, older than 7 days, not in a group this person leads, or the two blocked each other; `declined`; or `approved`: a row in `reading_group_posts` under the same id, with the present time, and the waiting row deleted.
- **Two triggers.** After `left_at` is set on a membership, the person's waiting posts in that group go. Before a group's `leader_id` changes, `approve_posts` becomes false.
- **`rls_selftest.sql`** continues, `selftest_` fixtures only, with each rule above; `run-in-pglite.mjs` gets the broken variants and the table among the rows left behind; `preflight.sql` gets a row.

### 2. The server

- **`group-post`, `post`:** after the checks, when the group's `approve_posts` is on and the writer is not its leader, the row goes into `reading_group_waiting_posts` and the answer is `{ post, waiting: true }`. No reply push. The day's limit counts both tables.
- **`group-post`, new `answer-post` `{ postId, approve }`:** the switch, the bar, then `answer_waiting_post`; `{ state: "approved" }` or `{ state: "declined" }`, `NOT_FOUND` for `gone`. An approved reply sends the usual `group_reply` push, from its writer.
- **`group-post`, `delete`:** finds the person's own waiting post too.
- **`reading-group`, new `set-approval` `{ groupId, on }`:** the leader alone, as `set-listing`; `{ ok: true }`.
- **`_shared/groups/push.ts`** gains `group_waiting`, to the leader: none when another post of the group that still waits began to wait less than an hour before (as built, on the model of the join requests: once the leader has answered the earlier ones, the next is told); the group's switch and a block are respected as for every push. Its sentence goes in `_shared/push/words.ts`, its data is `{ kind, groupId }`.
- **The log:** `GroupAction` gains `answer-post` and `set-approval`. Never a word of a post, a name or an id.
- **`export-data`:** Decision 13. **`delete-account`:** the table first in `GROUP_TABLES`.
- **The contract** (`process-entry/contracts.ts`, `src/types/index.ts`, `contractParity.ts`) changes, so the functions and the app go in **one commit**. **Deployed:** the four functions, after the migration.
- **Deno tests:** the order (a heavy post with the switch on is saved nowhere, waits nowhere and tells the leader nothing; a refused one the same); a member's post and reply waiting, the leader's own at once; the limit over both tables; each answer and refusal; the push to the leader once an hour, and the reply's push only once approved; the export and the deletion; the log.

### 3. The app

- **`data/groupRemote.ts`:** `approve_posts` in the group's columns; `selectWaitingPosts(groupId)`. **`data/groupRepository.ts`:** a post that waits is an outcome of its own (`waiting`); `answerPost` and `setApproval`. The waiting posts are read with the thread, only while the group's switch is on or the last read held one. In memory only, as every group post.
- **`components/groups/WaitingPostCard.tsx`** (new): the writer, the day's title, "Reply to {name}" for a reply, the words, and the two buttons of the "Asking to join" rows. For one's own post: the words, the line of its state, "Keep it in my journal" once it was not shared, and a menu with Delete.
- **`ReadingGroupScreen`:** the leader's list at the top of the Discussion, under "Waiting for you"; the number on the Discussion's chip (`SegmentedControl`'s `count`); one's own waiting posts at the end of their day's thread; the line under the composer; the menu's item after "Rename", with a `ConfirmDialog` for on and for off.
- **`notificationRouting.ts`:** `group_waiting` opens the Discussion.
- **States.** An answer whose post is gone meanwhile (its writer deleted it or left) reads the list again and says so. Offline: "Connect to the internet to do this." One answer at a time, with a spinner in its button. No haptic.
- **VoiceOver:** a waiting post reads as one (the writer, the day, the words), its buttons with the writer's name ("Approve the post by Anna").

### 4. Tests for the app

`supabase/tests/reading-groups/app.cjs` gains:
- the switch in the leader's menu alone, its two dialogs, and off after the lead passed on;
- a post that waits: its line, its words kept, no reply push, the event once; an old answer without `waiting` as today;
- the leader's list, five and then all, the number on the chip, Approve and Decline, one answered on another phone meanwhile;
- a declined and an unanswered post: only its writer sees it, "Keep it in my journal" with its words, Delete;
- a heavy post with the switch on: the private sheet and nothing else, exactly as without it;
- the tap; sign-out; no log line with a word, a name or an id.

Breakages, each caught by a named check: a heavy post in the leader's list; a waiting post in the thread; approval before the screening; the leader's own post waiting; the reply's push before the yes; a second push within the hour; a declined post the leader can approve later; the switch kept by a new leader; the words lost when a post waits; the line under the composer missing.

### 5. Copy (`copy.groups.approval`; for the owner, and the readers on 57's page)

- **The menu:** "Approve posts first"; "Stop approving posts".
- **Turning it on:** "Read every post before the group does?" "New posts wait for your answer, for up to 7 days. GraceHush still checks every post first, and helps anyone who may be in danger." "Turn on"; "Not now".
- **Turning it off:** "Stop approving posts?" "New posts show at once. The ones already waiting still need your answer." "Stop"; "Keep it on".
- **The leader's list:** "Waiting for you"; "Approve"; "Decline"; "Show all"; "This post isn’t waiting anymore."
- **The writer:** "Waiting for your leader"; "Your leader didn’t share this one. Only you can see it."; "No one answered in time, so this wasn’t shared. Only you can see it."; "Keep it in my journal"; "Delete".
- **The composer:** "Your leader reads posts before the group sees them."
- **On the server:** "A post is waiting for you in {group}."

### 6. The Terms and the privacy policy

- **Terms, section 7, "Leaders":** "The leader can also choose to read posts before the group does. A post then waits for the leader’s answer for up to 7 days, and only you and the leader see it. If it is declined or not answered, it is not shared, and only you see it." And the sentence on a new leader: the choice ends when the lead passes on.
- **Privacy policy, 1.7:** who sees a waiting post; how long it is kept (Decision 6); the one new notification. The export and the deletion name it.

They go into the two files with this step, and online with 1.7. Rebuild the site once with `node docs/site/build.cjs "<the date>"` to see that it builds, and ask for no upload.

## Verification

- Part A in full: lint and typecheck with 0 warnings; every Deno check, lint, fmt (at 120) and suite; the Node suites; PGlite with and without `--negative`; the breakages; the bundle export, run alone.
- On development, the walk-through.

## Phone walk-through

Before B0: A1 to A5 done. The owner's account leads a reading group in which Test Reader is a member: one there is already, or one the agent makes on a plan the owner already follows alone (their yes) and deletes at the end. Every text below is made up. Cost: five short posts checked, about one cent. GraceHush stays open and in front, but for B2.

- **B0. The start.** **Do** (agent): open the group. **Expect:** this step's code, the switch off, nothing waiting, the thread as before. **Read:** the group's row, `selectWaitingPosts`, the rendered thread.
- **B1. On.** **Do** (agent): the group's menu, "Approve posts first", "Turn on". **Expect:** the dialog's words; then the menu says "Stop approving posts". **Read:** the rendered dialog; `approve_posts` true.
- **B2. A post waits.** **Do:** the owner locks the phone; the agent, as Test Reader, posts "This reading helped me today."; the owner takes a screenshot of the lock screen and taps the notification. **Expect:** "A post is waiting for you in {group}." and none of its words; the Discussion with "Waiting for you" and the post; the chip's 1. **Read:** the screenshot; the rendered list; the day's thread without it.
- **B3. Approve, decline.** **Do** (agent): "Approve"; then Test Reader posts a second one, and "Decline". **Expect:** the first in the thread as its newest post; the second in nobody's thread. **Read:** the thread; Test Reader's own rows (one declined).
- **B4. The other side.** **Do** (agent): "Hand over" the group to Test Reader; as Test Reader turn the switch on; on the phone post "Thank you all for this week."; as Test Reader decline it. **Expect:** the switch off right after the hand-over; the line under the composer; "Waiting for your leader"; then "Your leader didn’t share this one. Only you can see it." and "Keep it in my journal". **Read:** `approve_posts` at both moments; the rendered lines. The agent opens "Keep it in my journal", sees the words there and closes it without saving.
- **B5. Off, and clean up.** **Do** (agent): Test Reader hands the lead back; delete the test posts; undo the group if it was made for this. **Expect:** the switch off; nothing waiting; the account as at B0. **Read:** the group's row and both accounts' rows.

Not verified on the phone: a heavy post with the switch on (nobody is asked to write one; the Deno tests, the suite and the screening's own evaluation carry it); the 7 days; an older version of the app; what VoiceOver says.

## AGENTS.md updates

- The core `AGENTS.md`: "Project in brief" gains "a leader may read posts before the group does". Copy it to `prompts/AGENTS.md` and check the size.
- In `docs/rules/`:
  - `standing-instructions.md`: the owner's decision of 2026-12-23: a leader can be stricter than GraceHush, never looser.
  - `crisis-safety.md`, "Reading groups' heavy moments": a heavy post never waits, and the leader neither sees it nor learns of it.
  - `screens.md`, 12c: the switch, "Waiting for you", the writer's lines, the composer's line.
  - `data-and-sync.md`, "Reading Group Data Rules": waiting posts, in memory only; who sees them.
  - `database.md`: the table, `approve_posts`, the function's words, the two triggers.
  - `backend.md`: `answer-post`, `set-approval`, `{ post, waiting }`, the deploy order.
  - `notifications.md`: `group_waiting`, once an hour.
  - `testing-and-release.md`: 57's readers' page also shows `copy.groups.approval`.
- `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
