# 50 · Groups anyone can find (a later release, after 1.5)

Read AGENTS.md first and follow it strictly. This step touches crisis safety and what strangers can see: read `crisis-safety.md` and `privacy-and-analytics.md` before any change.

The last of the lead's six reading-plan prompts (the list is at the top of prompt 45). Draft 06, "Create a reading group" (`06-create-reading-group.png` in the lead's draft screens, kept outside the repository), offers a group two ways to be found, "Private" or "Discoverable", and three ways to be joined, "Invitation only", "Request to join" or "Anyone can join". Prompt 47 built private groups only, because a group of strangers needs moderation that has been proven first. This step lets a leader open their group to people who do not know each other. No draft shows finding a group: that screen is built from the app's own patterns, named below.

It needs one migration, changes to `reading-group`, `group-post`, `export-data` and `delete-account`, and app code. No new Edge Function, no dependency and no native change: the development build of prompt 48 runs it.

Status: drafted 2026-12-17 on the owner's instruction "Go with all your recommendations and write the prompts"; reviewed and rewritten on 2026-12-20, at the owner's request, against what prompts 47, 48 and 49 built (on development, their walk-throughs passed, pushed 2026-12-20) and the rules since. **It is built now, on development, behind its own server switch, and opened in production only when all of these are true and the owner says so in their own words:**
- private groups (prompt 47) have run in production, with `READING_GROUPS_ENABLED` on, for at least eight weeks;
- every report in that time was answered within a day;
- the kindness check's refusals and the reports were reviewed together, and the check's instruction was corrected where they disagree;
- the readers and the owner say yes to opening groups to strangers.

**Changed on 2026-12-20, after this step was built and walked through (prompt 50b).** The owner and the co-founder decided that `DISCOVERABLE_GROUPS_ENABLED` goes on in production together with `READING_GROUPS_ENABLED`, and that no report waits for a person: the database answers every report the moment it is kept (`20261220180000_report_actions.sql`, `report_in_group`; the rules are in "Backend / Edge Function Rules" and "Database Rules"). The four conditions above no longer hold, nothing is read daily, and `supabase/moderation.sql` is the appeals tool for a message to the support address. Where this prompt says "upheld", "the daily answer" or "until we have looked at it", the rules' automatic actions replace it; the Terms and the privacy policy already carry the result.

What the review changed, and why:
- **Built now, opened later.** The draft could not be implemented before eight weeks of production, and the owner asked to implement it now. It is built behind `DISCOVERABLE_GROUPS_ENABLED`, off in production, as 46's audio and 47's groups were: the four conditions now gate the switch, not the code.
- **No new function.** Finding, asking and answering are actions of `reading-group` (in a new `reading-group/discover.ts`), so the door, the switch, the bar and the log are 47's. A report about a group is a third target of `group-post`'s `report`.
- **A stranger reaches a group by its id, never its code.** Find never carries the invitation code, so making a group private again closes the door that Find opened.
- **"Welcome" puts the person in**, as in other apps: 47's join runs for them in the same transaction, on their own day (their time zone). A request they can no longer take lapses. The draft left this open.
- **"Upheld" is recorded on the person.** Reports have only `resolved_at`, nothing says whether one was upheld, and closing a group deletes its reports: a new `users_profile.groups_upheld_at`, stamped from `moderation.sql`, makes the rule of Decision 5 hold.
- **Blocks reach Find and requests**: a leader and a person who blocked each other never meet through Find.
- **The member cap is the database's**: `join_reading_group` counts 50 for a private group and 200 for a discoverable one, so two joins at once never pass either.
- **One limit fewer.** The draft's "5 groups joined at once a day" is dropped: such joins count among 47's 10 groups joined a day.
- **Two pushes, under 48's rules**: a request to the leader (at most one an hour a group) and a welcome to the person. A decline is never pushed.
- **The description belongs to a discoverable group**: screened, refused with a link and kindness-checked, as a post.
- **The policy pages go live with the switch, not with the code**, so the website never describes what the app does not do yet ("Copy says only what the app does today").
- **The walk-through's stranger acts from this PC** (48's pattern), so nobody switches accounts on the iPhone.
- **Draft 06's "Invitation only" card and its "Keep discussions visible to members only" switch are not built**: Private already means invitation only (Decision 2), and discussions are for members only (prompt 47, Decision 2).

## What is there today

| What | Where |
| --- | --- |
| Private groups by link or code: screened names and posts, heavy posts never published, the kindness check, report, block, the daily answer, the server switch | Prompt 47: migration `20261218120000_reading_groups.sql`; `reading-group` (actions `status` to `encourage`; its SQL answers mapped in `reading-group/words.ts`); `group-post` (`post`, `delete`, `report`, `block`, `unblock`); `_shared/groups/` (`constants.ts` with `GROUP_LIMITS` and `groupsEnabled()`, `request.ts` with `screenAndCheck`, which screens, runs the action's rules, then the kindness check; `links.ts`; `push.ts`); `supabase/moderation.sql` |
| The member cap of 50 | `GROUP_LIMITS.members` (among `join`'s rules, after the screening) and `join_reading_group`'s own count, with the group's row locked |
| Reports | `reading_group_reports`: a post or a member (`num_nonnulls(post_id, reported_user_id) = 1`), four reasons, open while `resolved_at` is null; nothing records whether a report was upheld, and closing a group deletes its reports |
| Account age, a bar | `users_profile.created_at` (the app has no grant on it), `users_profile.groups_barred_at` |
| A person's day | `users_profile.timezone` (an IANA zone the app writes; process-entry's week uses it) |
| Pushes (prompt 48) | `_shared/push/words.ts` (the only server copy of a notification's words), `_shared/groups/push.ts` (`group_reply`, `group_encouragement`: both people current members, the receiver's group notifications on, no block either way), `src/services/notificationRouting.ts` (the taps); `ReadingGroup`'s `section` is `today` or `discussion` |
| The group screens | `ReadingGroupCreateScreen` ("Private: only people with your invitation can join."), `ReadingGroupJoinScreen` (`{ code? }`: the code field, then the preview), `ReadingGroupScreen` (the group's menu, Members), `GroupReportSheet`, `GroupTextField`, `MemberAvatar`, `GroupHeavySheet`; "Join a group" on the Bible tab opens Join |
| The members a phone reads | `selectGroups` and `selectMembers` in `src/data/groupRemote.ts` under row level security (`reading_groups` is granted whole to members of a group); a group and a journey made on the server (a welcome) arrive through `refreshMyGroups` and `refreshReading` (`src/data/readingRepository.ts`, which lays the server's journeys under the phone's unsent changes), on focus |
| Choice cards | `ChoiceCard` and `SymbolCircle`, local to `src/screens/reading/ReadingPlanStartScreen.tsx` (draft 05's cards: a symbol in a blush circle, a title, a line, a round mark) |
| A search field | `src/screens/scholar/ScholarHistoryScreen.tsx` (the magnifying glass and a `TextInput`); chips: `src/components/ChoiceChip.tsx` |
| Pictures | `ReadingPicture` with `orderPicture(arrangement)` (`src/components/reading/ReadingPicture.tsx`): `assets/images/reading-order-traditional.jpg`, `reading-order-chronological.jpg` and `reading-order-balanced.jpg` through `readingPictures` in `src/constants/images.ts`, as `JourneyRow` draws them (64, square). A group's hero stays `ReadingHeroFrame` with `orderBanner` (`reading-banner-*.jpg`). No new picture is needed. |
| Analytics | 16 tracked screens and 32 events (`src/services/analyticsPolicy.ts`; `supabase/tests/analytics/run.cjs`) |
| Export, deletion | `export-data` schema 6 (`archive.ts`); `delete-account`'s `GROUP_TABLES` (`lifecycle.ts`) |
| Answer codes | `supabase/functions/_shared/errors.ts`; each function's codes in `process-entry/contracts.ts`, the app's copy in `src/types/index.ts`, kept equal by `src/types/contractParity.ts`; the app's line for each refusal in `messageFor` (`groupRepository.ts`) |

## Goal

A leader can make their group discoverable, and choose whether people ask to join or join at once. Anyone signed in to GraceHush can find discoverable groups by plan or by name, see what a group is about, and ask to join or join. Members of a discoverable group are as safe as in a private one: screened words, report and block, and a leader and GraceHush who can act quickly.

## Decisions

1. **Built now, opened later.** A new server switch, `DISCOVERABLE_GROUPS_ENABLED` (exactly `true`; anything else, or nothing, is off), read with 47's: discoverable groups exist only while both are on. `status` answers `{ enabled, discoverable }`. While it is off the app shows nothing of this step (Create keeps its privacy line, Join has no "Find a group", the menu has no listing row), and every new action and the new ways into `preview` and `join` answer `GROUPS_OFF`. Off in production until the four conditions under Status hold and the owner says so.
2. **Draft 06's choices, with one rule.** "Who can find your group?": Private or Discoverable. "Who can join?", shown only for Discoverable: "Request to join" (the default) or "Anyone can join". A private group is joined by invitation only (the database's check: `visibility = 'private'` exactly when `join_rule = 'invite'`). An invitation link or code still works for a discoverable group. The leader can change both at any time: a group made private leaves Find at once, its members stay, and its waiting requests lapse.
3. **What a stranger sees** (Find and the group's page): the group's name, its description, its plan, its number of members and its leader's name in groups. Never a member's name or picture, a post, or the invitation code.
4. **The description**: optional, 1 to 200 characters (empty clears it), set by the leader with the listing (Create and the listing sheet) and shown only by Find, the group's page and the invitation preview. Screened first, refused with a link, then the kindness check, exactly as a post (prompt 47, Decisions 7 to 9). A heavy description is never saved: the leader alone sees `GroupHeavySheet`, as for a post.
5. **Who can list a group**: a leader whose account is at least 7 days old (`users_profile.created_at`), who is not barred, and against whom no report was upheld. GraceHush records an upheld report on the person, `users_profile.groups_upheld_at` (server only), when it marks the report upheld in `moderation.sql`; for a report about a group, on its leader. Find lists a group only while its current leader meets this rule, a hand-over included.
6. **Find a group** (`ReadingGroupFind`, from "Find a group" on Join): the discoverable groups, the most recent post first (`last_post_at`, kept by the database on every published post; then the newest group), 20 at a time ("Show more"). Filtered by order (chips: All, Traditional, Chronological, Balanced) and searched by name (2 to 40 characters, case ignored, `%` and `_` taken literally). Left out: a group with any open report, a full group, a group the person was removed from, and a group whose leader and the person blocked each other, either way. A group the person is in says "Open the group". Online only, held in memory for the screen only.
7. **Asking** (a "Request to join" group): "Ask to join" sends the person's name in groups (screened as a name is) and their picture with the request. The server checks then what a join checks (the plan rules, full, removed, already a member), so a person who could not join learns why at once. One waiting request per person and group; a waiting request lapses after 30 days; after a decline the person cannot ask that group again for 30 days, and its page says "This group isn’t taking new members right now." (never "declined"). An ask between a leader and a person who blocked each other is refused with that same line.
8. **Welcoming puts the person in.** The leader's "Welcome" runs 47's join for the person in one transaction: `join_reading_group` with the name they asked with, their picture read again from Clerk, and today in their own time zone (`users_profile.timezone`). The request is marked `welcomed`. When the person can no longer join (they now follow three plans, read the plan with another group or from another year, or GraceHush barred them), the request lapses and the leader sees "{name} can’t join right now."; a full group says "This group is full." and the request waits. "Decline" tells the person nothing.
9. **Joining at once** (an "Anyone can join" group): "Join the group" on its page is 47's join by the group's id, with every rule of an invitation join: the AI permission, the screened name, the plan rules and the day's limit.
10. **Members**: at most 50 in a private group and 200 in a discoverable one, both counted by `join_reading_group` with the group's row locked. A group made private keeps its members and takes nobody new while it holds 50 or more.
11. **Reporting a group**: "Report this group", on its page for anyone who can find it and in the group's menu for its members, with three reasons: "Unkind or hurtful", "Inappropriate" and "Spam" (for its name, its description or what happens in it). A report about the group itself names neither a post nor a member; one open report per person and group. It takes the group out of Find until it is answered (Decision 6). GraceHush answers within a day (`moderation.sql`) and can close the group; its members keep their journeys, as now.
12. **Limits the server keeps**: 10 requests a day, counted over the last 24 hours as 47's are; a join by "Anyone can join" counts among 47's 10 groups joined a day; a welcome is not limited (its request was).
13. **Pushes**, under prompt 48's rules (the receiver's group notifications on, no block either way, never anyone's words): to the leader, "{name} asked to join {group}.", opening the group on Members, at most one an hour a group (none when another waiting request of the group is less than an hour old); to a welcomed person, "You’re in {group}.", opening the group on Today, when their phone has a push token (it has one only while they are in a group). Nothing else: a decline is never pushed.
14. **The safety rules do not change**: every post, name and description is screened first, a heavy one is never published or kept, and the kindness check runs after the screening (prompt 47, Decisions 8 and 9). A search sends nothing to Google, and no log holds it.
15. **Analytics**: the screen `ReadingGroupFind` (17 screens) and the event `group_join_requested` (33 events), with no properties, after `ask` answers `ok`.
16. **The age rating and the policies**: before the build that carries this step is submitted, the owner reviews App Store Connect's age rating answers about user-generated content and messaging (the rating stays 18+). The Terms of Use's "7. Reading groups" and the privacy policy's "1.7 Reading groups" gain discoverable groups, published when the switch goes on (step 5).

Ask-first items (each answered by the owner's yes to this prompt, or struck by them):
- The migration (step 1); the deploys of `reading-group`, `group-post`, `export-data` and `delete-account`, by the owner.
- The new secret `DISCOVERABLE_GROUPS_ENABLED`, set by the owner (development only, for now).
- The copy, the Terms and the privacy policy.
- The walk-through's second account, signed in from this PC, and, before 2026-12-26 only, one statement on the development database (A5).
- No dependency, no native change, no new build. A store build only on the owner's own instruction.

## Out of scope

- Recommending groups, or ordering them by anything but recent posts.
- Groups of more than 200, a group's public page on the website, and sharing a group outside GraceHush other than by its invitation.
- A message with a request, co-leaders, a group's own rules.
- Android (after the App Store version).

## What you do yourself (step by step)

**Before the implementation: nothing.** Both `.env.local` files were checked on 2026-12-20, by name only. The app's needs nothing new (no `EXPO_PUBLIC_*` key). The functions' file has every setting this step uses (`READING_GROUPS_ENABLED`, `CLERK_SECRET_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `EXPO_ACCESS_TOKEN`) but the new switch, which you add after the implementation (A2). The tests never need it.

**A. After the implementation, before the walk-through (about 20 minutes).**
1. **The migration.** In the Supabase dashboard, open the development project, then SQL Editor, New query. In VS Code, open `supabase/migrations/<timestamp>_discoverable_groups.sql` (the agent gives the exact name), select all, copy, paste it into the query and press Run. Expect "Success. No rows returned". Then run `supabase/tests/rls_selftest.sql` and `supabase/tests/preflight.sql` the same way: every check passes. Send the agent a screenshot of each result.
2. **The switch (about 3 minutes).**
   1. In VS Code, open `supabase/functions/.env.local`, add a new line `DISCOVERABLE_GROUPS_ENABLED=true` and save.
   2. In the Supabase dashboard, open the development project, then Edge Functions, then Secrets. Add a secret named `DISCOVERABLE_GROUPS_ENABLED` with the value `true`, and save.
   3. Do not add it to the production project: there it stays absent, which is off. Tell the agent "switch set".
3. **The deploys and the types.** In VS Code's terminal, in the repository folder: `npx --yes supabase@2.121.0 functions deploy reading-group --project-ref <dev-project-ref> --use-api`, then the same for `group-post`, `export-data` and `delete-account`. Then the database types: in the Supabase dashboard (development project), Integrations, Data API, Docs, then "Generate and download types" under "Generating types"; the file goes to your Downloads folder. The agent can give you all of it as one script that reads the project from `.env.local` and prints no value, as for 47 and 48. Tell the agent "deployed". The agent compares the types with `src/types/supabase.ts` and probes the functions itself: 401 with no token and with a made-up one, 405 for a GET, 204 for the preflight, and `status` answering `discoverable: true`.
4. **The second account.** Your yes for the agent to sign the second development account (47's test address, "Test Reader" in groups) in from this PC, through Clerk's development sign-in, and act as it through the functions: find your group, ask to join it, lead a discoverable group of its own and delete it again, and leave your group at the end. Your iPhone stays signed in as you, so the pushes reach it. Nothing about that account is printed but statuses.
5. **Only if the walk-through runs before 2026-12-26.** Test Reader's account was first used on 2026-12-19, so it can list a group (Decision 5) from 2026-12-26. Before that, with your yes: the agent first sets that account's name in groups to "Test Reader" (`set-name`, one screening), then you open the development project's SQL Editor (never production), New query, paste and Run:
   `update public.users_profile set created_at = created_at - interval '7 days' where group_name = 'Test Reader';`
   Expect "Success. No rows returned". It only moves the test account's first day back a week; the agent checks the result itself (Test Reader can list a group).
6. **The walk-through** (below). Keep GraceHush open on the iPhone, in front and connected to the dev server; the agent gives you one action at a time.

**B. Production (on the owner's word; since 2026-12-20 the four conditions under Status no longer hold, prompt 50b).**
1. The migration and the two self-tests, as in A1, in the production project, then prompt 50b's migration (`20261220180000_report_actions.sql`) and the self-test again.
2. The four deploys as in A3 with `<prod-project-ref>`, with `DISCOVERABLE_GROUPS_ENABLED` absent. The agent probes `status`: `discoverable: false`.
3. The build that carries this step's app code, only on your own instruction. Before it is submitted: in App Store Connect, open Apps, GraceHush, App Information, Age Rating, Edit, and review the answers about user-generated content and messaging (strangers can now find a group, read it and reply in it). The rating stays 18+. Save.
4. **The website.** The agent applies the approved Terms and privacy text (step 5) to `docs/terms-of-use.md` and `docs/privacy-policy.md` and rebuilds the site (`node docs/site/build.cjs "<the effective date>"`). You upload it:
   1. Open https://dash.cloudflare.com/?to=/:account/pages/view/gracehush-site and sign in if asked.
   2. Click **Create deployment**.
   3. Click **folder**, single-click the `site` folder of the repository, and check that the Folder box says `site` (not the whole repository). Chrome asks to upload its files: click Upload.
   4. Keep **Production**, then click **Save and deploy**. Wait for "Success", then tell the agent "uploaded". The agent compares every live page with `site/`.
5. **The switch.** In the production project, Edge Functions, Secrets: add `DISCOVERABLE_GROUPS_ENABLED` with the value `true`, and save. The agent probes `status`: `discoverable: true`. No report waits for a person (prompt 50b): `moderation.sql` is opened only for a message to the support address.

## Steps

### 0. Baseline

1. `git status`, `git log -1` (prompts 47, 48 and 49 are committed). Leave every unrelated change alone.
2. Every gate with the counts; PGlite with and without `--negative`; the Deno tests of `reading-group`, `group-post`, `export-data` and `delete-account`; the Node suites this step touches (`reading-groups/app.cjs`, `notifications`, `analytics`, `deletion`, `account`).
3. Read `crisis-safety.md`, `privacy-and-analytics.md`, `screens.md` (12c), the reading groups' parts of `backend.md`, `database.md` and `data-and-sync.md`; 47's and 48's migrations; `reading-group/handler.ts` and `words.ts`; `group-post/handler.ts` (`report`); `_shared/groups/` (`constants.ts`, `request.ts`, `links.ts`, `push.ts`); `_shared/push/words.ts`; `_shared/log.ts` (`GroupAction`); `moderation.sql`; `groupRepository.ts`, `groupRemote.ts`, `groupStore.ts`; `ReadingGroupCreateScreen`, `ReadingGroupJoinScreen`, `ReadingGroupScreen`, `GroupReportSheet`, `ReadingPlanStartScreen` (`ChoiceCard`); `notificationRouting.ts`; `export-data/archive.ts`; `delete-account/lifecycle.ts`.
4. Write the new tests first, and see each fail for its reason.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_discoverable_groups.sql`, after `20261219120000_group_sharing.sql`, idempotent, deleting no data, ending with `notify pgrst`:
- `reading_groups` gains `visibility` (`private` or `discoverable`, not null, default `private`), `join_rule` (`invite`, `request` or `anyone`, not null, default `invite`) with Decision 2's check, `description` (null, or 1 to 200 characters) and `last_post_at` (null until the first post), kept by an `after insert` trigger on `reading_group_posts`; a partial index for Find on the discoverable groups. Members read them through the whole-table grant of 47; every write stays the functions'.
- `users_profile` gains `groups_upheld_at` (null; no grant).
- `reading_group_requests`, server only (row level security on, no grant to `anon` or `authenticated`): `id`, `group_id` (cascading from the group), `user_id` (cascading from `users_profile`), `display_name` (1 to 40), `picture_url` (Clerk's image host, as members'), `created_at`, `decided_at`, `decision` (`welcomed`, `declined` or `lapsed`; null exactly when `decided_at` is); one waiting request per person and group (a partial unique index); indexes for the leader's list and the 24-hour count.
- `reading_group_reports`: the target check becomes at most one of `post_id` and `reported_user_id` (neither: the group itself), with `worried` only about a post or a member; one open report about a group per reporter (a partial unique index); an index on `group_id` for the open reports.
- `join_reading_group`: Decision 10's two caps.
- New public functions, executable by `service_role` alone, each answering one word or rows, as 47's: `find_reading_groups` (Decision 6's rows and exclusions, Decision 5's rule on the leader, 21 rows so the function knows there is more), `ask_reading_group` (Decision 7, under a lock), `answer_reading_group_request` (Decision 8: a welcome through `join_reading_group` in the same transaction) and `set_reading_group_listing` (Decision 2: a group made private lapses its waiting requests).
- `rls_selftest.sql` continues after its last check: the app cannot read requests or `groups_upheld_at`; Decisions 2 and 10's checks; a welcome makes a member and marks the request in one transaction, and a welcome the person cannot take lapses it; a group made private lapses its requests; the trigger keeps `last_post_at`; a `worried` report about a group is refused; `find_reading_groups` never lists a private group, a group with an open report, a full group, a group the person was removed from, a group whose leader is barred, upheld, too new, or blocked either way. `run-in-pglite.mjs --negative` gets a broken variant for each. Rows in `preflight.sql`. The types as Database Rules says (the owner's download, A3).
- `supabase/moderation.sql`: query 1 shows a report about a group (its name and description); action 6 becomes two statements, "answered, upheld" (it also stamps `groups_upheld_at` on the reported person, or on the group's leader) and "answered, no action"; the header says to mark a report before closing its group, since closing deletes its reports.

### 2. The server

1. **`_shared/groups/constants.ts`**: `discoverableEnabled()` (both switches), `GROUP_LIMITS` gains `discoverableMembers: 200` and `requestsPerDay: 10`, and the listing's numbers (7 days, 200 characters, 30 days).
2. **`reading-group`**, the new and changed actions in `reading-group/discover.ts`; every new action, and `create`, `preview` and `join` when given this step's fields, answer `GROUPS_OFF` unless both switches are on, and `BARRED` to a barred person:
   - `status` answers `{ enabled, discoverable }`.
   - `create` takes `visibility`, `joinRule` and `description` (Decisions 2, 4 and 5); the description is screened with the two names as one text.
   - `set-listing` (the leader): `{ groupId, visibility, joinRule?, description? }`; the description is screened only when it changed.
   - `find`: `{ arrangement?, query?, offset? }` answers `{ groups: [{ groupId, name, planId, members, leaderName, description, joinRule, member }], more }`, and nothing else.
   - `preview` and `join` take `{ groupId }` in place of `{ code }` for a discoverable group (`join` only when it is "Anyone can join"); `preview`, either way in, adds `leaderName`, `description`, `joinRule` and `request` (`waiting`, `declined` or null).
   - `ask` `{ groupId, displayName }`; `requests` `{ groupId }` (the leader: the waiting requests, oldest first, with each one's id, name, picture and time); `answer` `{ groupId, requestId, welcome }`.
   - New codes in `_shared/errors.ts` and both contracts: `NOT_TAKING_MEMBERS` (409), `ACCOUNT_TOO_NEW` (403) and `LISTING_REFUSED` (403); `RATE_LIMITED` for the requests.
3. **`group-post` `report`**: a third target, the group itself (Decision 11), from a current member, or from anyone while the group is discoverable.
4. **Pushes**: `_shared/push/words.ts` gains the two sentences of Decision 13; `_shared/groups/push.ts` gains `group_request` (its sender is a waiting asker, not a member) and `group_welcome`, with data `{ kind, groupId }`, sent behind the answer as 48's are.
5. **`export-data`** (schema 7): the requests the person sent (the group's name, when, the answer) and the description of each group they lead; the README says so. **`delete-account`**: `reading_group_requests` joins `GROUP_TABLES`.
6. **The log**: the allow-listed fields only (`GroupAction` gains the new actions). Never a search's words, a name, a description or an id.
7. **Tests**: `find`'s answer holds Decision 3's fields only (no member's name or picture, no post, no code); each exclusion of Decision 6; `%` and `_` in a search; the 30 days after a decline and a request's 30-day lapse; one waiting request; a welcome on the person's own day, and a welcome they cannot take; 50 and 200; Decision 5 at create and at `set-listing`; a heavy description saves nothing and answers only `heavy` and the kind; a description with a link is refused; both switches; the pushes (never anyone's words, the hour, no push for a decline); a report about a private group from a stranger refused; no log holds a search.

### 3. The app

1. **`ChoiceCard` and `SymbolCircle`** move from `ReadingPlanStartScreen.tsx` to `src/components/reading/ChoiceCard.tsx` (now used in three places), unchanged.
2. **Create** (with the switch on): draft 06's cards replace the privacy line: "Who can find your group?" (Private, the `lock` symbol; Discoverable, `magnifyingglass`) and, for Discoverable, "Who can join?" ("Request to join", `person.badge.plus`; "Anyone can join", `person.3`) and "Description (optional)" (`GroupTextField`, 200). A refusal of Decision 5 shows its line above "Create group", and the choice goes back to Private.
3. **Join** (no code): under "Find the group", a row "Find a group" opens `ReadingGroupFind`.
4. **`ReadingGroupFindScreen`** (pushed, no params): the back chevron and "Find a group"; the search field, as `ScholarHistoryScreen`'s; `ChoiceChip`s All, Traditional, Chronological and Balanced; each row the order's painting (`ReadingPicture`, `orderPicture`, 64, square), the name, "{plan} · {n} members", "Led by {name}" and the description on two lines; "Show more". States: loading (`Skeleton`), none ("No groups found."), offline ("Connect to the internet to find a group.") and failed ("We couldn’t load groups. Try again."). A row opens `ReadingGroupJoin { groupId }`.
5. **`ReadingGroupJoin { groupId }`**: 47's preview with "Led by {name}" and the description, then one of "Ask to join", "Your request was sent." (no button), "This group isn’t taking new members right now.", "Join the group", or "Open the group" for a member; and "Report this group" under the rules. Asking and joining open `AiPermissionSheet` first while the account has not allowed it (47's Decision 10).
6. **The group's menu**: for the leader, "Who can find this group" (`GroupListingSheet`, a `BottomSheet` with the cards, the description and Save); for every member, "Report this group" (`GroupReportSheet` with the three reasons of Decision 11).
7. **Members**, for the leader: "Asking to join" above the members while there are requests, each with `MemberAvatar`, the name, "Welcome" and "Decline"; read through `requests` when Members opens and on pull.
8. **Taps** (`notificationRouting.ts`): `group_request` opens `ReadingGroup { groupId, section: "members" }`, `group_welcome` `{ groupId, section: "today" }`; `ReadingGroup`'s `section` gains `members`.
9. **`groupStore`**: `discoverable` beside `enabled` (kept and cleared as `enabled` is). Find's list and a group's page live in memory only and are gone at sign-out.
10. **Analytics**: `ReadingGroupFind` in `TRACKED_SCREENS` and `group_join_requested`; `supabase/tests/analytics/run.cjs`'s counts change on purpose (17 and 33).
11. **Haptics**: nothing new.

### 4. Copy (`src/constants/copy.ts`, for the owner's approval)

- Create: "Who can find your group?"; "Private"; "Only people with your invitation can find this group."; "Discoverable"; "Anyone on GraceHush can find this group."; "Who can join?"; "Request to join"; "People can ask to join, and you can welcome them."; "Anyone can join"; "Anyone who finds the group can join right away."; "Description (optional)"; "Anyone who finds your group can read this."
- Decision 5's refusals: "You can make a group discoverable once your account is a week old."; "This group can’t be made discoverable."
- Find: "Find a group"; "Search by name"; "All"; `${plan} · ${n} members` ("1 member"); `Led by ${name}`; "Show more"; "No groups found."; "Connect to the internet to find a group."; "We couldn’t load groups. Try again."
- The group's page: "Ask to join"; "Your request was sent."; "This group isn’t taking new members right now."; "Report this group".
- The leader: "Who can find this group"; "Asking to join"; "Welcome"; "Decline"; `${name} can’t join right now.`
- The pushes (server, `_shared/push/words.ts`): `${name} asked to join ${group}.`; `You’re in ${group}.`

Draft 06 differs on purpose in two lines: Private says "your invitation" (a link or a code), where the draft says "an invitation link"; "Request to join" says "welcome", the leader's button, where the draft says "approve their request".

### 5. The Terms of Use and the privacy policy (written now, published with the switch)

The Terms' "7. Reading groups": discoverable groups, requests, what strangers see, reporting a group, and what a leader and GraceHush can do. The privacy policy's "1.7 Reading groups": what strangers see of a discoverable group, the name and picture a request shows its leader, reports about a group, and the export. Written for the owner's approval in this step's build-log entry, and applied to `docs/terms-of-use.md` and `docs/privacy-policy.md` only in production step B4, before the switch goes on.

## Verification

Part A: lint, typecheck and the bundle export; PGlite with and without `--negative`; the Deno check, lint, fmt (`--line-width=120`) and tests of the four functions and `_shared`; the Node suites of step 0. Breakages, each caught by a named test: a member's name or the invitation code in `find`'s answer; a private group listed; a group with an open report listed; a group of a blocked leader listed; a request accepted within 30 days of a decline; a description not screened; a heavy description saved; a 201st member; a welcome that leaves its request waiting; a push carrying a description, or a decline pushed.

## Phone walk-through

Before B0: A1 to A5 done; the agent signs Test Reader in from this PC (A4), checks that your account and Test Reader's follow fewer than three plans, and chooses B3's plan among those you already follow alone, so joining links your own journey and leaves nothing new behind. Nothing costs money but a few screenings.

B0. Starting state.
- **Do:** open GraceHush on the iPhone as yourself. If the agent says you lead no group, create one first (Bible tab, a plan you follow, "Read this plan with others", any name, "Create group").
- **Expect:** your group's menu shows "Who can find this group".
- **Read:** `status` answers `enabled` and `discoverable` for both accounts; the app runs this step's code (a constant read through the inspector); your group is private, with no request.

B1. Discoverable.
- **Do:** in your group, the menu, then "Who can find this group": "Discoverable", leave "Request to join" chosen, write a description, Save.
- **Expect:** the sheet closes.
- **Read:** Test Reader's `find` lists your group with Decision 3's fields only (no member's name or picture, no code), and the description you wrote.

B2. A request, welcomed.
- **Do:** wait for the agent's word: it asks to join as Test Reader. Tap the notification "Test Reader asked to join {group}."; Members opens with "Asking to join". Tap "Welcome".
- **Expect:** the notification; Test Reader moves to the members.
- **Read:** the tap opened `ReadingGroup` on Members (the inspector); Test Reader's membership and journey on the plan; no waiting request left.

B3. A stranger's view, and joining at once.
- **Do:** the agent first makes a group as Test Reader on B3's plan, discoverable with "Anyone can join" and a description. Then on the iPhone: Bible tab, "Join a group", "Find a group", the chip of that plan's order (or search its name), tap the group, read its page, tap "Join the group".
- **Expect:** the page shows its name, plan, members, "Led by Test Reader" and the description, and no member's name; "Join the group" opens the group.
- **Read:** the page's rendered text (the inspector); your membership; your own journey linked to the group.

B4. Reporting a group.
- **Do:** in Test Reader's group, the menu, "Report this group", "Spam".
- **Expect:** the report's thanks line.
- **Read:** the group has left Test Reader's `find`. Then the agent deletes Test Reader's group as its leader (its report goes with it), and your journey goes on alone.

B5. Private again.
- **Do:** your group's menu, "Who can find this group", "Private", Save.
- **Expect:** the sheet closes.
- **Read:** Test Reader's `find` no longer lists your group; Test Reader is still a member. Then Test Reader leaves your group (the agent).

Not verified on the phone (the tests carry them): the account age and an upheld report, the limits, the 30 days, 200 members, a decline, the push's hour; Android.

## AGENTS.md updates

The core `AGENTS.md`: "Project in brief" gains discoverable groups (found by plan or name, joined by request or at once, behind their own switch); the crisis safety non-negotiable reads "group post, name or description". Copy it to `prompts/AGENTS.md` and check the size. In `docs/rules/`:
1. **`crisis-safety.md`**: a description and an asking name are screened first; a heavy description is never kept.
2. **`backend.md`**: `reading-group`'s new actions and codes, `DISCOVERABLE_GROUPS_ENABLED`, `group-post`'s report about a group, the two pushes, the log.
3. **`database.md`**: the migration, its functions and checks, `groups_upheld_at`.
4. **`screens.md`** (12c): Create's choices, Find, a group's page by its id, the listing sheet, Members' requests, "Report this group"; the "Left for later prompts" line.
5. **`navigation.md`**: `ReadingGroupFind`, `ReadingGroupJoin { groupId }`, `section: "members"`, the two taps.
6. **`notifications.md`**: the two pushes.
7. **`data-and-sync.md`** (Reading Group Data Rules): Find in memory only; a welcomed person's group and journey through the existing reads.
8. **`privacy-and-analytics.md`**: the screen (17) and the event (33); what strangers see.
9. **`ui-and-design.md`**: the copy notes.
10. **`stack-and-architecture.md`**: `ChoiceCard` in `components/reading/`, `GroupListingSheet`, `reading-group/discover.ts`.
11. **`auth.md`**: `forget` clears `discoverable`.
12. **`testing-and-release.md`**: the walk-through's stranger from this PC; the age rating before the build.

Then `supabase/moderation.sql`'s header, `docs/architecture-tree.md` and `docs/build-log.md`.
