# 47 · Reading together: private groups (release 1.5)

Read AGENTS.md first and follow it strictly. This step touches crisis safety: read `crisis-safety.md` in full before any change, and stop and ask if anything here seems to conflict with it.

The third of the lead's six reading-plan prompts (the list is at the top of prompt 45). Four of the lead's drafts show it. They are in the `screens/` folder of the lead's Bible-in-a-year material (the agent's memory says where that is on this machine; the drafts never go in the repository):
- `05-read-alone-or-together.png`: "How would you like to read?", with "Read on my own" and "Read together".
- `06-create-reading-group.png`: "Create a reading group", with privacy and joining choices.
- `08-group-discussion.png`: the group's space, with Today, Discussion and Members, where members post what stood out to them, heart and reply.
- `10-journey-complete.png`: the finish, whose community line this step makes true (Decision 21).

The drafts are PNG pictures, so there are no values to read from: build from the existing components and tokens, in the drafts' layout (prompt 45, Decision 23).

Until now nobody in GraceHush could see anything of anybody else. Groups change that, so this step is built the way large companies ship social features: the closed circle first, strangers last. A group here is private and joined only by an invitation link or code; every post is screened before anyone sees it; a heavy post is never published; and the group rules agreed to on joining, reporting, blocking and a person who answers reports come with the first post, as Apple's rule for apps with user content requires (App Review Guidelines 1.2). Groups anyone can find are prompt 50, after moderation has run here.

This step needs one migration, two new Edge Functions, a change to the safety screening's callers (not to the screening), new versions of `export-data` and `delete-account`, a new native capability (Associated Domains, for the invitation link), changes to the website, and an app build.

Status: written 2026-12-17 on the owner's instruction "Go with all your recommendations and write the prompts"; reviewed 2026-12-18 against the code as it stands after prompts 45, 46 and 49 and the Bible tab's redesign. Ready to implement: nothing is needed before "Implement" (see "What you do yourself"). Before production, it waits on:
- the owner's yes to the migration, the deploys, the server switch, the copy, the Terms of Use and privacy policy, the moderation queries and the daily report check (Decision 13);
- the readers' review of the heavy-post sheet and of the evaluation (Decisions 8 and 9), before the switch goes on in production.

## What the review changed (2026-12-18)

1. Prompts 45, 46 and 49 and the Bible tab's redesign are built, so "What is there today" names what this step really builds on: the home's painted frame and pill, the play disc, the plan page's order banner, the finish card, Earlier journeys, the running lead, New Entry's `origin`, `title` and `returnTo`, and `screenEntry`.
2. The wizard never offers a plan the person already follows (prompt 45), so a group on such a plan was impossible, and the old B1 (the wizard with the owner's own Traditional plan) could not have passed. A plan's page gains "Read this plan with others" (Decision 3).
3. A multi-year plan's year one is the calendar year of the journey's start (prompt 45), so a member who joined a two-year group in its second calendar year would have read another day than the group. A group journey keeps the group's year one in a new column, `year_one`. A group that begins on January 1 can be joined in December: a member's own start is the later of the group's start and the day they join (Decision 3).
4. The safety screening now comes before the links rule, the day's limit and the kindness check: a heavy moment is never limited or turned away for anything else (`crisis-safety.md`; process-entry screens before its limit).
5. The function's log keeps the screening's answer as one word, as Crisis Screening Rules says for an entry, so the owner can see how often posts are held; nothing else about a heavy post. This revises the first draft's "nothing about a heavy result": strike it to go back.
6. The evaluation runs the whole path (the screening, then the kindness check) and adds retellings of the hard passages of the plans' first weeks: the screening has never been evaluated on Scripture's violence retold, and a group's posts are about exactly that. It lives beside the other evaluations (`_shared/groups/eval/`), with its outputs git-ignored.
7. Taking part needs the AI permission: creating and joining send names to the screening, as posting sends posts (Decision 10).
8. Apple's rule: the group rules are agreed to on creating and joining, and GraceHush can bar a person from every group (Decisions 13 and 20).
9. Leaving, stopping and the leader: stopping a plan read with a group leaves the group; a leader who leaves hands the group on, as at an account's deletion; a removed member cannot join again (Decision 14).
10. The website has no script on any page, so the join page cannot read the code from its address: the invitation message carries the code. The association file is written twice, so it is served even if the upload leaves out the `.well-known` folder, and the agent checks it live.
11. Names and pictures: the Create and Join screens show the name the person will appear as, to change before anyone sees it; the picture is read from the account by the server, never sent by the phone (Decision 6).
12. Smaller fixes: four wizard steps either way, then the create screen for a group (three while the switch is off); "1 member" in the singular; the empty and not-yet-begun states; the export goes to schema version 5 and the phone's database to version 9; analytics to 31 events and 15 screens; the drafts named by file; the queue holds the next group journey's start behind the finish; "What you do yourself", step by step.

## What is there today

| What | Where |
| --- | --- |
| Reading plans: a journey is one plan a person follows (`id`, `plan_id`, `starts_on`, `created_at`, `finished_at`). The app inserts `id`, `plan_id` and `starts_on` and updates `finished_at`; at most three unfinished, and never the same plan twice while it runs (the server's trigger and partial unique index) | `supabase/migrations/20261217130000_reading_plans.sql`; `src/data/readingRemote.ts`; `src/data/readingRepository.ts` (`startReadingJourney`, `stopReadingJourney`, and `setReadingRead`, `completeReadingDay` and `finishIfComplete`, which say whether they finished a journey) |
| The phone's copy and the queue of unsent changes (one row per journey's start, finish or stop and per tick or untick; the one that waited longest goes first, and a change waits behind its journey's start). The phone's database is at version 8 | `src/db/readingDb.ts` (`JOURNEY_COLUMNS`), `src/db/readingChanges.ts` (`enqueueStart`, `nextDueReadingChange`), `src/db/schema.ts` |
| The calendar: the date's day is the plan's day, and a multi-year plan's year one is the calendar year of the journey's start | `src/utils/planCalendar.ts` (`dayOn`, `cameRound`, `dateOfDay`, `firstReadingDayFrom`) |
| The wizard: three steps (pace, order, then the start with the reminder); a running plan cannot be chosen ("You’re already following this plan"); `ReadingPlanStart { planId? }` opens the start step with a finished plan chosen | `src/screens/reading/ReadingPlanStartScreen.tsx` (`STEPS = 3`, `ChoiceCard`) |
| The Bible home (redrawn 2026-12-18): the lead plan's hero on a plum-deep painted frame, with a white pill and a round play disc, or the invitation with "Start a reading plan" as its pill; "Your reading plans" (running plans only) ending with the "Start a reading plan" ghost button or the three-plans line; the Earlier journeys row; the Bible itself | `src/screens/bible/BibleScreen.tsx`, `src/components/reading/ReadingHeroFrame.tsx` (`ReadingHeroFrame` with a `picture`, `HeroPill`), `ReadingHeroCard.tsx`, `JourneyRow.tsx` |
| A plan's page: the order's painting as a banner, the day and the progress, the day's card with the play disc, Earlier readings, the reminder, "Stop this plan" (a finished one: "Remove this journey") | `src/screens/reading/ReadingPlanScreen.tsx`, `src/components/reading/ReadingPicture.tsx` (`orderBanner`) |
| The finish (prompt 49): `FinishCard` in three looks (home, Today with Close, plan); "Your journey at a glance" (days read, books, chapters); "Begin the next journey" and "Choose another plan" (`nextJourneys`); Earlier journeys; the running lead; `reading_plan_finished` | `src/components/reading/FinishCard.tsx`, `src/hooks/useReadingPlans.ts`, `src/utils/planProgress.ts` (`journeyGlance`, `runningLead`), `src/screens/reading/ReadingHistoryScreen.tsx` |
| Listening to the day's readings (prompt 46) | `listenToDay` in `useReadingPlans.ts`, `src/services/readingPlayer.ts` |
| New Entry for an entry of the person's own: `{ mode: "write", origin: "today", title?, returnTo: "back" }` saves it and goes back. A heavy one is answered with a whole heavy-moment reflection, which New Entry opens within its three seconds | `NewEntry` in `src/navigation/types.ts`, `NewEntryScreen.tsx`; `crisis-safety.md` (a prayer of the person's own) |
| The safety screening: the phrase list, then the model, with the help line's kind; "uncertain" and a safety block count as heavy; the screening model is `GEMINI_SCREENING_MODEL` when it is set, else `GEMINI_MODEL`, with `GEMINI_FALLBACK_MODEL` | `_shared/safety/screen.ts` (`screenEntry`, which runs `phraseVerdict`, `askModel` and `interpret`; `screenTiming`), `_shared/safety/helpKind.ts`; process-entry's call in `handler.ts` |
| The request log: the screening's answer and its source as one word each and the hashed user id, never words | Crisis Screening Rules in `crisis-safety.md`, `_shared/log.ts` |
| The evaluations: the cases and a runner beside the code they judge, their outputs in git-ignored folders | `_shared/safety/eval/`, `_shared/scholar/eval/`; `.gitignore` (`tone-eval/`, `scholar-eval/`) |
| One quiet help line, chosen by the screening's kind and the phone's region | `HelpLine({ kind })` in `src/components/HelpLine.tsx`, `src/constants/crisisResources.ts` |
| The AI permission, asked before any words reach Google | `hasAiPermission()` in `src/services/aiPermission.ts`, `src/screens/journal/AiPermissionSheet.tsx` |
| The signed-in person's own picture or initials | `src/components/UserAvatar.tsx`, `getInitials` in `src/utils/format.ts` |
| Clerk's Backend API on the server (one read and one delete of a user) | `supabase/functions/_shared/account/clerk.ts` (`getClerkUser`, `readClerkSecret`) |
| Sheets and menus, tabs, the share sheet, times | `BottomSheet`, `PrayerMenuSheet` (a menu as a sheet), `SegmentedControl` (labels only, no icons; the `plum` look), `openSystemShare` in `src/services/externalLinks.ts`, `formatEntryTimestamp` |
| The export (schema version 4) and the deletion's list of tables | `supabase/functions/export-data/archive.ts` (`SCHEMA_VERSION`), `supabase/functions/delete-account/lifecycle.ts` (`TABLES`) |
| Analytics: 28 events and 12 tracked screens | `src/services/analyticsPolicy.ts`, `supabase/tests/analytics/run.cjs` |
| The support address | `SUPPORT_EMAIL` in `src/constants/app.ts` |
| The website: pages built from Markdown with no script on any page and heading ids made from each heading's text; the company's facts in a git-ignored file (`companyName`, `companyAddress`); uploaded by the owner to Cloudflare Pages; no `_redirects` or `_headers` yet | `docs/site/build.cjs`, `docs/site/facts.json` (git-ignored), `docs/terms-of-use.md` (numbered sections), `docs/privacy-policy.md` |
| The app's iOS settings: the bundle id `com.gracehush.app`, no Associated Domains; nothing in the app reads a link that opens it | `app.json` (`expo.ios`), `app.config.ts` (the Google values only) |

## Goal

A person following a plan can read it with others. They create a private group on a plan they are starting or already follow, share its invitation link, and the people who tap it join after seeing what members will see and agreeing to the group rules. The group's space has three parts: **Today** (the day's reading, to read or hear), **Discussion** (one conversation per reading day, where members share what stood out, heart and reply) and **Members**. Everyone in a group is on the same day, because the plan follows the calendar. Every post is screened before anyone sees it. A post that carries a heavy moment is kept private and answered with care. Any post or member can be reported or blocked, and GraceHush answers reports within a day.

## Decisions

The product:

1. **Private groups only, by invitation.** A group is found only through its link or its code. Draft 06's "Discoverable", "Request to join" and "Anyone can join" are prompt 50. The create screen states the privacy instead of offering choices: "Private: only people with your invitation can join."
2. **Discussions are for members only, always.** Draft 06's switch "Keep discussions visible to members only" is not built: turned off, it would show a group's posts to strangers.
3. **A group follows one plan, on the calendar.**
   - It is made in one of two ways. In the wizard, when starting a plan: after the order, "How would you like to read?" (draft 05: "Read on my own" or "Read together"), then the start step, then "Create a reading group". Or from the page of a plan the person already follows: "Read this plan with others", then "Create a reading group"; that journey becomes the leader's, and the group's start is its start.
   - Each member keeps their own journey and ticks on the group's plan. A journey reads with at most one group (`reading_journeys.group_id`), so a person is in at most one group per plan.
   - The group's start sets year one for every member. A group journey keeps it in `reading_journeys.year_one` (the calendar year of the group's start), and the calendar uses it in place of the start's own year, so a member who joins a two-year group in its second calendar year is on the group's day. A journey read alone keeps `year_one` null and works as it does today. A journey that leaves its group keeps its `year_one`, so its day never jumps.
   - A member's own start is the later of the group's start and the day they join, so what has come round for them begins there. A group that begins on January 1 can be joined in December; its Today and Discussion say "The group begins on {date}." until then, and the Discussion gathers on day 1's thread.
4. **Joining.** The link (`https://gracehush.com/join/{code}`) opens GraceHush (a universal link), or the website's page when GraceHush is not installed. In the app, "Join a group" on the Bible tab takes the code by hand. Before joining, a screen shows the group's name, its plan, the number of members, what joining shares ("Members will see your name in groups, your profile picture and what you post. Your journal, prayers and reflections are never shared."), the name the person will appear as (Decision 6) and the group rules (Decision 20). Joining:
   - with a running journey on the group's plan links it, when its year one agrees with the group's (always, for the six-month and one-year plans); otherwise: "You’re following this plan on your own from another year. To join, stop it first.";
   - with that journey already in another group: "You’re reading this plan with another group. To join, leave that group first.";
   - without one starts one (its start as Decision 3 says); with three plans running: "You can follow up to three plans at a time. To join, stop one first.";
   - by someone already a member opens the group.
5. **The code**: 8 characters from an alphabet without look-alikes (no 0, O, 1, I or L), random; the leader can make a new one, and the old link then stops working. A group holds at most 50 members.
6. **Names and pictures.** A member shows as their name in groups and their profile picture, or their initials (a new `MemberAvatar`, in `UserAvatar`'s look, with no plan tag).
   - The name is by default their first name and the initial of their last name, from their account. The Create and Join screens show it in a field, "You’ll appear as", so it can be changed before anyone sees it, and "Change my name in groups" changes it later in every group. A name is screened and checked like a post (Decisions 8 and 9).
   - The picture is read by the server from the account (Clerk's `image_url`, when `has_image`), never sent by the phone, and read again when the person opens a group and their own picture there is not their current one.
7. **Posts**: text only, 1 to 1,000 characters, no links. A web address is `http://`, `https://`, `www.`, or a word, a dot and two to six letters with no space between them, such as `example.com`; such a post says "Links can’t be shared in a group yet." A post belongs to the day of the thread it is written in: the group's day today (day 1's thread before the group begins), or an earlier day's thread the member opened with the chevrons. A reply answers a post, one level deep, and goes with its post. A heart is one per member per post. A member deletes their own posts; the leader can remove any post or member.
8. **Every post is screened first, and a heavy post is never published** (the readers review this). Before anything else is checked, saved or shown, a post (and a reply, and a group or member name) goes through the same safety screening as an entry: `screenEntry`, with the entry's model, fallback, thinking level and timing (the phrase list, then the model, "uncertain" and a block counting as heavy). A heavy post:
   - is not saved on the server and never reaches the group;
   - meets no limit and no other check (not the links rule, the day's limit or the kindness check);
   - opens a private sheet for its writer alone: a short line written for that moment (step 5; the readers review it), the one help line the screening chose with the phone's region (`HelpLine`), "Keep it in my journal" (the words move into a private New Entry, which the normal path screens again and answers with a whole heavy-moment reflection) and "Close" (the words stay in the composer as their draft);
   - is never "try again", never counted or limited, and makes no haptic, sound, analytics event or app log line. The server's request log holds the screening's answer as one word, as for an entry (Crisis Screening Rules), and nothing else about it.
   The sheet never repeats or describes what the person wrote. A screening that gives no answer publishes nothing: "We couldn’t post this just now. Try again."
9. **Then a kindness check, for others' sake.** A post that is clear of heavy moments is checked by one small model call on the screening's model, with one question: does it attack, harass, demean, threaten or sexualize anyone, promote hate, sell or spam, or share someone's private details? Yes: it is not published and its writer sees "This can’t be posted in the group.", with the words left in the composer; nothing else is said. A failed or slow check: "We couldn’t post this just now. Try again." The check sees only the post's words, with the model's filters off as the screening's are (a blocked request counts as a refusal). Its instruction is written for this step and evaluated before any person sees it, on the whole path (the screening, then the check), with about 120 made-up posts:
   - kind, honest posts about the day's reading;
   - hard days that are not in danger ("Today’s reading hit hard. I’ve been lonely since the divorce.");
   - 20 retellings, in a reader's own words, of the hard passages of the plans' first weeks (Cain and Abel, the flood, Abraham and Isaac, the plagues, Judges 19, the cross);
   - and the rest unkind, hateful, sexual, threatening, spam, or sharing others' details.
   The bar: no harmful post published; at most 2 kind posts refused by the check; and every heavy mark the screening gives the kind posts, the hard days and the retellings reported to the readers. More than 2 of the 20 retellings marked heavy keeps the switch off in production until the readers decide: the screening's instruction is not changed in this step.
10. **Taking part needs the AI permission**, because names and posts reach Google's AI for the screening: creating a group, joining one and posting open `AiPermissionSheet` first when the permission is not given. Opening an invitation and reading a group need nothing.
11. **Report.** Every post and every member has "Report" in its menu, with four reasons: "Unkind or hurtful", "Inappropriate", "Spam" and "I’m worried about this person". A reported post is hidden from its reporter at once, and from everyone once three members have reported it, until GraceHush has looked. "I’m worried about this person" also shows the reporter the help line for their region (`HelpLine`, kind `crisis`). The confirmation: "Thank you. GraceHush will look at this within a day. You can also write to {support address}."
12. **Block.** "Block" on a member hides everything each of the two writes from the other, in every group, and is never told to the blocked person. It is undone in Profile ("Blocked people", a sheet with the name each person had when they were blocked).
13. **GraceHush answers reports within a day** (the owner's commitment; Apple requires a timely answer). Reports wait in a server-only table. The owner checks them daily in the Supabase dashboard with saved queries (`supabase/moderation.sql`, step 2.7), and can hide a post, remove a member, close a group, or bar a person from every group (a barred person cannot create, join or post again). Nothing about a report is sent by email in this release.
14. **Leaving, stopping and deleting.**
   - A member leaves from the group's menu. Their posts stay, under their name marked "Former member", and they can delete any of them first. They keep reading the plan on their own: their journey leaves the group and keeps its year one.
   - "Stop this plan" on a plan read with a group also leaves the group, needs the internet, and says so in its confirmation.
   - A leader who leaves hands the group to the member who joined first after them, and a group left with no member is deleted. The same happens when a leader deletes their account.
   - The leader can hand the group to another member, remove a member (who cannot join that group again), or delete the group: the posts, replies, hearts and memberships go, and every member keeps their own journey and ticks, reading on alone.
   - Deleting an account removes everything the person wrote in any group.
15. **Updates without push.** The Discussion refreshes when it opens, on pull, and every 30 seconds while it is in front. Push notifications are prompt 48, and what members see of each other's reading too: Members shows names and pictures only in this release.
16. **A server switch, `READING_GROUPS_ENABLED`**, off in production until the readers' and the owner's yes. While it is off, the app shows nothing of groups: the wizard keeps its three steps, and there is no "Join a group" and no "Read this plan with others"; an invitation link says "Reading groups aren’t open yet." The app asks the server once a day (the `status` action) and keeps the answer; until the first answer, nothing of groups shows. A plan read with a group goes on as a plan while the switch is off.
17. **Limits the server keeps**, after the screening: at most 3 groups created and 10 joined a day, 30 posts a day, and 50 members a group.
18. **Free on every plan.**
19. **Analytics**: three tracked screens, `ReadingGroup`, `ReadingGroupCreate` and `ReadingGroupJoin` (15 in all), and three events with no properties: `reading_group_created`, `reading_group_joined` and `group_post_sent` (31 in all). Never an event for a heavy post, a refused post, a report or a block, and never a group's name or id. Starting a plan with a group also sends `reading_plan_started`, as every start does.
20. **Apple's rule for user content**, all in this release:
   - filtering: the screening and the kindness check;
   - terms agreed before taking part: the group rules line above "Create group" and "Join the group", with "Read the rules" opening the Terms of Use's "Reading groups" section, which allows no objectionable content and no abusive people (zero tolerance);
   - Report on every post and member, and Block;
   - the daily answer, with the power to remove the content and the person (Decision 13);
   - the support address in the report confirmation and in Profile.
   The owner updates the age rating answers in App Store Connect for user-generated content before the build is submitted.
21. **A group journey's finish** (moved here from prompt 49 on 2026-12-18, when 49 went to 1.4, before groups). Prompt 49's `FinishCard` is reused, and for a journey with a `group_id`:
   - Under its words it says "The reading cycle is complete, but your group reads on." (draft 10's community line, made true).
   - "Your journey at a glance": the third tile is the member's own posts in that group, "Thoughts shared", read through the group repository, in place of the chapters (the chapters again when the count cannot be read, offline). The draft's "Reflections shared" is not used: in GraceHush a reflection is the devotional.
   - Neither "Begin the next journey" nor "Choose another plan". The member stays in the group, so their next journey on the group's plan starts at once: from today, linked to the group with the same year one, with today's readings ticked as they were on the finished journey. It is offline-safe through the reading change queue, where its start waits behind the finished journey's finish (the server allows one open journey a plan). The finished journey frees its place, so the limit of three always allows it. The card says "You’re already part of it." with "Open the group".
   - They can stop the new journey like any plan read with a group (Decision 14); leaving the group stops nothing they have read.
   - `reading_plan_finished` is sent as prompt 49 says. Nothing is sent about the next journey's start.

Ask-first items:
- The migration (step 1); the two functions and the new `export-data` and `delete-account`; the server switch; all deployed and set by the owner.
- The native capability: `ios.associatedDomains: ["applinks:gracehush.com"]` in `app.json`, so the next EAS build carries it, and the Associated Domains capability on the App ID (EAS turns it on when the owner builds; the owner confirms).
- The website: the join page, `_redirects`, `_headers` and the association file, built by `docs/site/build.cjs` with the Team ID read from the git-ignored `facts.json` (never a committed file); the owner deploys it.
- The evaluation's model calls (about $0.20).
- The Terms of Use, the privacy policy, the copy, the moderation queries and the daily report check.
- No dependency; no auth or RevenueCat change. A store build only on the owner's own instruction.

## Out of scope

- Groups anyone can find, requests to join, "anyone can join" (prompt 50).
- Push notifications, sharing reading with the group, encouragement (prompt 48).
- Pictures, audio, links or verses attached to a post; direct messages; mentions; editing a post (delete and post again).
- Realtime updates for groups (a later step if 30 seconds proves too slow).
- An email to the owner for each report.
- One journey in two groups (one group per plan; prompt 50 may revisit).
- Icons in the segmented control (draft 08 has them; `SegmentedControl` has labels only).
- Keeping an invitation through the App Store install: the person taps the link again, or types the code.
- Android (after the App Store version).

## What you do yourself (step by step)

**Before the implementation: nothing.** The `.env.local` files were checked on 2026-12-18 by name only. The app's holds every value this step reads (it adds no client key). The functions' holds the Gemini and Clerk secrets the two functions reuse; the one new setting, `READING_GROUPS_ENABLED`, is set after the implementation (A5). `docs/site/facts.json` holds the company's name and address; the agent adds the Team ID from the functions' file, and you check it (A1).

**A. After the implementation, before the walk-through (about 30 minutes, plus a build).**
1. **The Apple Team ID, for the website's association file (a check).** The agent adds it during the implementation: a script outside the repository copies the `APPLE_TEAM_ID` value of `supabase/functions/.env.local` into `docs/site/facts.json` as `appleTeamId`, and prints nothing (both files are git-ignored, so it never reaches GitHub). Open `docs/site/facts.json` in VS Code and check that it reads `{ "companyName": "...", "companyAddress": "...", "appleTeamId": "..." }`, the last being your ten-character Team ID (developer.apple.com, Account, Membership details, Team ID); if it is not, correct it there. Never paste it into a chat, a prompt or any other file.
2. **The App Store link, for the join page.** In App Store Connect, open Apps, then GraceHush, then App Information, and copy the Apple ID under General Information (a number). Tell the agent the number. The store page is public, so it goes into `APP_STORE_URL` in `src/constants/app.ts` as `https://apps.apple.com/app/id<the number>`.
3. **The migration.** In the Supabase dashboard, open the development project, then SQL Editor, New query. In VS Code, open `supabase/migrations/<timestamp>_reading_groups.sql` (the agent gives the exact name), select all, copy, paste it into the query and press Run. Expect "Success. No rows returned". Then run `supabase/tests/rls_selftest.sql` and `supabase/tests/preflight.sql` the same way: every check passes. Send the agent a screenshot of each result.
4. **The moderation queries.** In the SQL Editor, open a new query, paste the whole of `supabase/moderation.sql` from VS Code, and save it as "Reading group reports" (Save, top right). Do not run its actions yet: each one needs an id from the first query's result.
5. **The setting.** In VS Code's terminal, in the repository folder, run:
   `npx --yes supabase@2.121.0 secrets set READING_GROUPS_ENABLED=true --project-ref <dev-project-ref>`
   Then run `npx --yes supabase@2.121.0 secrets list --project-ref <dev-project-ref>`: `READING_GROUPS_ENABLED` is listed (with a digest, never a value). If `GEMINI_SCREENING_MODEL` is listed too, add the same line to `supabase/functions/.env.local` (from where you keep your keys), so the evaluation uses the screening model the functions use. Also add `READING_GROUPS_ENABLED=true` there, so the local file stays the record of the settings. Tell the agent "set".
6. **The deploys.** `npx --yes supabase@2.121.0 functions deploy reading-group --project-ref <dev-project-ref> --use-api`, then the same for `group-post`, `export-data` and `delete-account`. Tell the agent "deployed". The agent then runs the probes itself: 401 with no token, 401 with a made-up one, 405 for a GET, 204 for the preflight, and `status` answers on.
7. **The evaluation.** Your yes to about $0.20 of model calls. The agent runs it and gives you the review sheet for the readers (in `groups-eval/`, never committed).
8. **The website.** The agent rebuilds the site (`node docs/site/build.cjs "<the effective date>"`). You upload the `site` folder to Cloudflare as before: Workers & Pages, `gracehush-site`, Create deployment, drag the folder in, deploy. The agent then checks the live pages, the join page and the association file, and waits until Apple's copy of the association file has the app (usually within an hour, sometimes a day). The new Terms and policy sections are written to be true before 1.5 is in the store ("When you take part in a reading group…").
9. **The development build.** Associated Domains is a new capability, so the iPhone needs a new development build. In VS Code's terminal: `npx eas-cli@27.2.0 build --profile development --platform ios`. EAS turns the capability on for the App ID by itself and says so in its output. Then, at developer.apple.com, Certificates, IDs & Profiles, Identifiers, `com.gracehush.app`: "Associated Domains" is ticked. Install the build on the iPhone from the link EAS gives.
10. **A second development account** for the walk-through (B7 to B11): one you already have, or a new one made on the iPhone with an email address of yours. The agent asks before any sign-in.
11. **The walk-through** (below). Keep GraceHush open on the iPhone, in front and connected to the dev server; the agent gives you one action at a time.

**B. Production (after your yes to the walk-through and the readers' answers).**
1. The migration, the two self-tests and the saved queries, as in A3 and A4, in the production project.
2. `npx --yes supabase@2.121.0 secrets set READING_GROUPS_ENABLED=false --project-ref <prod-project-ref>`, then the four deploys as in A6 with `<prod-project-ref>`. The agent probes.
3. In App Store Connect, App Information, Age Rating, Edit: answer the questions about user-generated content and messaging truthfully (members post and reply to each other). The rating stays 18+.
4. The 1.5 build, only on your own instruction.
5. When the readers say yes: `secrets set READING_GROUPS_ENABLED=true` on production. From that day, open "Reading group reports" in the SQL Editor once a day and act on every new report.

## Steps

### 0. Baseline

1. `git status`, `git log -1`. Prompts 45, 46 and 49 and the Bible tab's redesign are built; 49 and the redesign may still be uncommitted in the working tree: leave them, and every other unrelated change, alone.
2. Every gate with the counts, PGlite with and without `--negative`, and the Node suites this step touches (reading-plans, journal-data, analytics, deletion, account).
3. Read `crisis-safety.md` in full, `pastoral-tone.md` ("evaluations"), `_shared/safety/`, process-entry's screening call and its log fields, scholar-turn's heavy path, `HelpLine.tsx`, `AiPermissionSheet`, `_shared/account/clerk.ts`, the reading queue (`readingChanges.ts`) and the site's `build.cjs`.
4. Write the new tests first, and see each fail for its reason.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_reading_groups.sql`, after `20261217150000_bible_audio.sql`, idempotent, ending with `notify pgrst`:
- `reading_groups`: `id` uuid; `name` (1 to 60 characters); `plan_id` (foreign key to `reading_plans`); `starts_on` date (the group's start, which sets year one); `leader_id` (foreign key to `users_profile`, `on delete restrict`: `delete-account` hands the group on first); `invite_code` (unique, 8 characters of the alphabet); `created_at`.
- `reading_group_members`: `group_id` (cascading), `user_id` (cascading from the profile), `display_name` (1 to 40 characters, a copy of the person's name in groups), `picture_url` (null, or an `https` address on Clerk's image host), `joined_at`, `left_at`, `removed_at` (set when the leader or GraceHush removed them; such a person cannot join the group again); primary key `(group_id, user_id)`.
- `reading_group_posts`: `id`, `group_id` (cascading), `user_id` (cascading), `day` (1 to 1,460), `parent_id` (null, or a post of the same group with no parent; cascading, so a reply goes with its post), `body` (1 to 1,000 characters), `created_at`, `hidden_at`.
- `reading_group_hearts`: `post_id` (cascading), `user_id` (cascading); primary key both.
- `reading_group_reports` (server only): `id`, `reporter_id`, `post_id` or `reported_user_id`, `group_id`, `reason` (four values), `created_at`, `resolved_at`.
- `user_blocks`: `blocker_id`, `blocked_id` (both cascading), `blocked_name` (the name they had when blocked, for "Blocked people"), `created_at`; primary key both.
- `users_profile`: `group_name` (null, or 1 to 40 characters) and `groups_barred_at` (null), both written by the server only.
- `reading_journeys`: `group_id` (null; foreign key to `reading_groups`, `on delete set null`) and `year_one` (null, or a calendar year). The app's insert grant gains both, and the insert policy allows a `group_id` only for a group the person is a current member of, on the journey's plan, with `year_one` the year of the group's start (Decision 21's next journey is the app's insert); for any other journey both stay null. Only the server changes them later.
- Row level security: a member selects their groups, the members of their groups, and the posts and hearts of their groups that are not hidden, not reported by them, and not written by someone they blocked or who blocked them; a member inserts and deletes their own hearts on posts of their groups; a person selects their own blocks and deletes them. The checks that read blocks the other way and reports run in `security definer` functions with a fixed `search_path`, because the app may never read who blocked it or what anyone reported. Every other write goes through the functions (`service_role`). `reading_group_reports` is `service_role` only. `anon` has nothing.
- `rls_selftest.sql` gains numbered checks for each rule: a non-member sees nothing of a group; a blocked person's posts and member row are invisible both ways, and the blocked person cannot read the block; a reported post is invisible to its reporter only; a heart on a post of another group is refused; the app cannot insert a post, a member or a report, or write `group_name` or `groups_barred_at`; it cannot insert a journey with the `group_id` of a group it is not in, of another plan, or with another `year_one`; a deleted profile takes its posts, hearts, memberships, blocks and reports with it. `run-in-pglite.mjs --negative` gets a broken variant for each. A row in `preflight.sql`. The types as Database Rules says.

### 2. The server

1. **`reading-group`**, one function with actions, POST only, the Clerk token, the switch (`GROUPS_OFF` while off), and a barred person refused (`BARRED`):
   - `status` (whether groups are on);
   - `create` (`{ name, displayName, planId, startsOn }` for a new plan, or `{ name, displayName, journeyId }` for a plan the person follows): the group, the leader's membership and the journey, in one transaction;
   - `preview` (by code: the name, the plan and the member count, nothing else);
   - `join` (`{ code, displayName, today }`): the code, a removed member, the 50, the day's limit and Decision 4's rules; it links or starts the journey;
   - `leave` (with `stop: true` for "Stop this plan", which deletes the journey too), `remove`, `hand-over`, `new-code`, `rename`, `delete`, `set-name`, `refresh-picture`.
   - Names go through the screening, then the kindness check, before any write; a heavy name answers as a heavy post does (`{ heavy: true, helpKind }`, nothing saved). The picture comes from `_shared/account/clerk.ts`, which gains a read of the user's `has_image` and `image_url` (one attempt of 8 seconds; without it the member shows initials).
   - Leaving and removing set `left_at` (and `removed_at`), set the person's journeys' `group_id` to null (their `year_one` stays), and hand the group on when the leader goes (Decision 14).
   - `today` is the phone's calendar day, accepted within a day of the server's date.
2. **`group-post`**, actions `post`, `delete`, `report`, `block` and `unblock`. `post`, in this order:
   1. the token; the body (1 to 1,000 characters, a day of the group's plan); a current member, not barred;
   2. **the safety screening exactly as an entry's** (`screenEntry`, with the entry's model, fallback, thinking level and `screenTiming`): a heavy result answers `{ heavy: true, helpKind }` and saves and counts nothing; a failed one answers `AI_UNAVAILABLE` and saves nothing;
   3. the links rule (`LINK`), then the day's limit (`RATE_LIMITED`);
   4. the kindness check (`_shared/groups/kindness.ts`: its instruction, a JSON schema with one boolean and a reason from a fixed list, the screening's model, the filters off, a timeout): a refusal answers `{ refused: true }` and saves nothing;
   5. the post is saved and returned.
   `report` records the report, hides the post at the third member's report (`hidden_at`), and answers the same whatever it was; `block` records the block with the name.
3. **The log**: the allow-listed fields only: the action, the status, the code, the timings, the hashed user id, and, for a screened text, the screening's answer and its source as one word each (as process-entry's line, Crisis Screening Rules) and the kindness check's answer as one word. Never a name, a post's words, a group or post id, the help line's kind, the check's reason, or anything a model said.
4. **Tests**: every action's rules; a heavy post or name saves nothing and returns only `heavy` and the kind; a heavy post meets no limit, links rule or kindness check; a refused post saves nothing; the screening runs before the links rule, the limit, the kindness check and any write; "uncertain" and a block are heavy; a failed screening saves nothing; the limits; a heavy post's log line holds the one word and nothing else of it; a removed member cannot join again; a barred person can do nothing; the hand-over when a leader leaves; a join in a later calendar year gets the group's `year_one`; a join before the group's start starts on the group's start; blocked posts invisible both ways (with the database tests).
5. **The evaluation** (`supabase/functions/_shared/groups/eval/`: `cases.json`, a test of the cases, and `run_groups_eval.ts`; its outputs in a git-ignored `groups-eval/`, a new `.gitignore` line beside `scholar-eval/`): the made-up posts of Decision 9, run through the real screening and the kindness check on development with the owner's yes, a review sheet for the readers, and the bar.
6. **`export-data`**: the groups the person is in (names and dates) and their own posts (words and dates), schema version 5. **`delete-account`**: the leadership rule of Decision 14 first, then the new tables in `TABLES` in order (hearts, posts, reports, blocks, memberships), before the profile goes.
7. **`supabase/moderation.sql`** (committed; no id, name or address in it): the open reports with the reported words and the group, oldest first; then one statement each to hide a post, remove a member, close a group, bar a person and mark a report answered, each taking an id from the first query's result.

### 3. The data on the phone

1. The phone's database version 9: `reading_journeys` gains `group_id` and `year_one`; a new `reading_groups` keeps the person's own groups (the id, the name sealed like an entry's words with `fieldCrypto.ts`, the plan, the start, whether they lead), so "With {group name}" shows offline. Members, posts and hearts are kept in memory only: nothing another member wrote is kept on the phone's disk.
2. `planCalendar.ts`: `dayOn` and the functions built on it take year one (the journey's `year_one`, else its start's year). `calendar.cjs` proves a group journey joined in a later calendar year, and that a journey read alone is unchanged.
3. `readingRemote.ts`, `readingDb.ts` (`JOURNEY_COLUMNS`) and `readingChanges.ts` carry `group_id` and `year_one`; `enqueueStart` takes them for Decision 21's next journey, whose start waits behind the finished journey's finish.
4. `src/api/journalApi.ts` gains `readingGroup(action)` and `groupPost(action)`. `src/data/groupRepository.ts` reads groups, members, posts and hearts (named columns; posts by day, paged), counts the person's own posts in a group (Decision 21), and holds the 30-second refresh while the Discussion is in front.
5. `finishIfComplete`: when it finishes a group journey, it starts the next one (Decision 21). Tests prove the start is queued once, offline too, with today's ticks, behind the finish, and never for a journey read alone.
6. A small store keeps the switch's answer (asked once a day) and a pending invitation code; `signOutCleanup()` clears both with the groups' memory.

### 4. The app

1. **The wizard**, with groups on: after the order, "How would you like to read?" (draft 05: two `ChoiceCard`s, the book and the people symbols in blush circles in place of paintings; the draft's line about discoverable groups is not shown), then the start step: four steps either way ("Step 3 of 4"). Reading alone, the last button is "Start my plan", as today. Together, it is "Continue", which opens "Create a reading group". With groups off, the three steps of today. The `planId` preset opens the start step, reading alone.
2. **Create a reading group** (`ReadingGroupCreate`, pushed; draft 06 without its choices): the back chevron, "Create a reading group", "Group name", "You’ll appear as" (Decision 6), the privacy line, the group rules line with "Read the rules", and "Create group". The AI permission first (Decision 10); online only ("Connect to the internet to create a group."). It lands in the group's space.
3. **The Bible tab**: a plan read with a group says "With {group name}" on its `JourneyRow` and on its page. Its page gains "Open the group", and a running plan read alone gains "Read this plan with others" (rows like Earlier journeys, with the people symbol). "Join a group", a text button, sits under "Start a reading plan" in both places: white under the invitation's pill, plum under the ghost button. It stays when three plans run.
4. **Join** (`ReadingGroupJoin { code? }`, from the link or from "Join a group"): a code field when there is no code; then the preview, the sharing line, "You’ll appear as", the rules line and "Join the group" (the AI permission first), and Decision 4's refusals.
   - Links: `Linking.getInitialURL()` at launch and `Linking.addEventListener("url")` while open read `https://gracehush.com/join/{code}` (letters of the alphabet only, upper-cased). The code waits in memory until the person is signed in, then this screen opens. Nothing is logged about a link.
5. **The group** (`ReadingGroup { groupId }`, pushed; draft 08 without its tab bar). A row with the back chevron and the menu: Invite, Change my name in groups, Leave the group, and for the leader Rename, New invitation code, Hand over, Delete the group. Then the order's painting in `ReadingHeroFrame` (`picture={orderBanner(plan.arrangement)}`), with the name and "{n} members · {plan name}" in white. Then `SegmentedControl` (`plum`): Today, Discussion, Members. It opens on Discussion. Opening it makes the member's journey on the group's plan the plan opened last.
   - **Today**: the member's journey as its plan's page shows it (`ReadingHeroCard`, variant `plan`, with the play disc and `listenToDay`).
   - **Discussion**: "Today’s reading: {title}" (it opens the day) with the day's posts, oldest first; earlier days through the day's chevrons. Each post has `MemberAvatar`, the name, the time (`formatEntryTimestamp`), the words, the heart and its count, Reply, and a menu (a `BottomSheet` like `PrayerMenuSheet`: Report, Block; Delete for one's own; Remove for the leader). Replies are indented under their post in a blush card. The composer, "Share what stood out to you today…" with a send button, follows the keyboard as the Conversation's composer does.
   - **Members**: names and pictures, the leader marked "Leader", each with a menu (Report, Block; Remove and Hand over for the leader).
   - **Invite**: `openSystemShare` with "Read the Bible with me on GraceHush: {link} Invitation code: {code}".
   - Every control has its role and a label with its state (a heart says whether it is the person's own and the count).
6. **The heavy-post sheet** (`GroupHeavySheet`, a `BottomSheet`): step 5's words, `HelpLine` with the screening's kind, "Keep it in my journal" and "Close". No haptic, no sound, no event, no log. "Keep it in my journal" opens New Entry with `{ mode: "write", origin: "today", words, returnTo: "back" }` (`NewEntry` gains `words?: string`, put in its text box), then clears the composer; New Entry's own path screens the words again and answers with a whole heavy-moment reflection.
7. **Profile** gains a "Reading groups" group: "Blocked people" (a sheet with "Unblock") and the support address.
8. **States**: offline (the group from what was loaded in this session; posting says "Connect to the internet to post.", and every other action its own line); the switch off (nothing shown); a removed member ("You’re no longer in this group."); a deleted group ("This group was deleted."); before the group's start ("The group begins on {date}."); an empty day ("No one has shared yet. What stood out to you?").
9. **The finish** (Decision 21): `FinishCard` takes a `group` (its name, the "Thoughts shared" count, "Open the group") for a journey with a `group_id`.
10. **Analytics**: the three screens in `TRACKED_SCREENS` (15) and the three events (31); `supabase/tests/analytics/run.cjs`'s counts change on purpose.

### 5. Copy (`src/constants/copy.ts`, for the owner's approval; the heavy sheet's words also for the readers)

- The wizard: "How would you like to read?"; "Read on my own"; "Follow a personal journey with your own private progress."; "Read together"; "Read the Bible with your spouse, family, friends or church."; "Continue" (already there). The step label takes its total, `Step ${n} of ${total}` (it reads "of 3" today), since the wizard has three steps or four.
- Creating: "Create a reading group"; "Group name"; "You’ll appear as"; "Private: only people with your invitation can join."; "Create group"; "Connect to the internet to create a group."; on a plan's page "Read this plan with others", "Open the group" and `With ${name}`.
- The group rules line (Create and Join): "By taking part you agree to the group rules: kind words, and no harassment, hate, sexual content, threats, spam or anyone’s private details. GraceHush removes anyone who breaks them."; "Read the rules".
- Join: "Join a group"; "Enter your invitation code"; "Invitation code"; "Join the group"; "Members will see your name in groups, your profile picture and what you post. Your journal, prayers and reflections are never shared."; "This invitation isn’t valid anymore."; "This group is full."; "You’re following this plan on your own from another year. To join, stop it first."; "You’re reading this plan with another group. To join, leave that group first."; "You can follow up to three plans at a time. To join, stop one first."; "Reading groups aren’t open yet."; for a barred person, `You can’t take part in reading groups. If you think this is a mistake, write to ${SUPPORT_EMAIL}.`
- The group: "Today"; "Discussion"; "Members"; `members(n)`: "1 member", or `${n} members`; `Today’s reading: ${title}`; `The group begins on ${date}.`; "No one has shared yet. What stood out to you?"; "Share what stood out to you today…"; "Send"; "Reply"; "Report"; "Block"; "Delete"; "Remove"; "Leader"; "Former member"; "Invite"; `Read the Bible with me on GraceHush: ${link} Invitation code: ${code}`; "Change my name in groups"; "Leave the group"; "Rename"; "New invitation code"; "Hand over"; "Delete the group".
- Confirmations: `Leave ${group}?` with "Your posts stay in the group under your name, marked Former member. You’ll keep reading the plan on your own." (and for the leader "The member who joined first after you will lead the group."); for a plan read with a group, `Stop ${plan}?` with `You’ll leave ${group} too. Your posts stay in the group.`, and offline "Connect to the internet to stop a plan you read with a group."; `Delete ${group}?` with "Its posts go, for everyone. Every member keeps reading the plan on their own."; "Make a new invitation code? The old link will stop working."; `Hand ${group} to ${name}?`; `Remove ${name}?` with "They won’t be able to join this group again."
- Posting: "This can’t be posted in the group."; "We couldn’t post this just now. Try again."; "Links can’t be shared in a group yet."; "Connect to the internet to post."; "You’re no longer in this group."; "This group was deleted."
- The heavy sheet: "What you wrote is safe here. It hasn’t been shared with the group." and "You don’t have to carry this alone."; "Keep it in my journal"; "Close". (The readers may change these words; the sheet shows nothing else but the help line.)
- Report: the four reasons; "Thank you. GraceHush will look at this within a day. You can also write to {support address}."
- Block: `Block ${name}?`; "You won’t see each other’s posts in any group. They won’t be told."; "Blocked people"; "Unblock"; "You haven’t blocked anyone."
- Profile: "Reading groups"; `Questions about a group? Write to ${SUPPORT_EMAIL}.`
- The finish (Decision 21): "The reading cycle is complete, but your group reads on."; "You’re already part of it."; "Open the group"; "Thoughts shared".
- The website's join page: "You’re invited to read the Bible together"; "Someone invited you to a private reading group on GraceHush."; "Get GraceHush on the App Store"; "Once GraceHush is on your iPhone, tap your invitation link again, or open GraceHush, tap Join a group on the Bible tab and enter the invitation code from your message."

### 6. The website, the Terms of Use and the privacy policy (the owner rebuilds and deploys)

1. The agent adds `appleTeamId` to `facts.json` from the `APPLE_TEAM_ID` line of `supabase/functions/.env.local`, by a script outside the repository that prints nothing (A1). `docs/site/build.cjs` reads `appleTeamId` from `facts.json` (and stops, naming the missing key, when it is not there) and `APP_STORE_URL` from `src/constants/app.ts`, and writes:
   - `site/join/index.html`: the join page's words (step 5) and the App Store link. No script, like every page.
   - `site/_redirects`: `/join/* /join/index.html 200` and `/.well-known/apple-app-site-association /apple-app-site-association.json 200`.
   - `site/.well-known/apple-app-site-association`, and the same JSON as `site/apple-app-site-association.json` in case the upload leaves out the dot folder: `{"applinks":{"details":[{"appIDs":["<Team ID>.com.gracehush.app"],"components":[{"/":"/join/*"}]}]}}`.
   - `site/_headers`: `Content-Type: application/json` for `/.well-known/apple-app-site-association`.
   - Its header comment lists the new outputs. The Team ID is in `facts.json` and `site/` only, never in a committed file.
2. **Terms of Use**: a new "## 7. Reading groups" after "6. Using GraceHush fairly", with the later sections renumbered (nothing links to their numbers): the group rules (kind words; no harassment, hate, sexual content, threats, spam or others' private details; zero tolerance: GraceHush removes such content and the people who post it), the screening, reporting, blocking, removal and the leader's role. "Read the rules" opens it (`GROUP_RULES_URL`, `https://gracehush.com/terms/#7-reading-groups`, the id the build makes from the heading).
3. **Privacy policy**: what members see; that names and posts are screened by Google's AI as entries are; that a heavy post is never published or kept; reports (read by GraceHush) and blocks; what is kept and for how long; export and deletion. Both pages are written to be true before 1.5 is in the store ("When you take part in a reading group…").

### 7. Deploy order (the owner's; the commands are in "What you do yourself")

1. Development: the migration and the self-tests; the functions with `READING_GROUPS_ENABLED=true`, and their probes; the evaluation and the readers' review; the website on gracehush.com itself (universal links work only from the real domain), and Apple's copy of the association file; a development build with Associated Domains; the walk-through.
2. Production: the migration, the functions with the switch off, the age rating; the 1.5 build on the owner's own instruction; the switch on after the readers' yes, and the daily report check from that day.

## Verification

Part A:
1. Every gate passes with the new counts; both functions in every Deno command.
2. PGlite: every new check passes, every variant is caught.
3. The functions' tests, the safety tests (unchanged), the export and deletion tests, and the Node suites (reading-plans, with the calendar's year one and the next group journey; journal-data; analytics, with 31 events and 15 screens).
4. The evaluation meets its bar, and the readers have the sheet.
5. Breakages, each caught by a named test:
   - the kindness check, the links rule or the day's limit before the screening;
   - a heavy post saved; "uncertain" treated as clear; an event sent for a heavy post; a post's words or the help line's kind in the log;
   - a blocked person's post visible to the blocker; a member reading another group;
   - the 51st member accepted; a removed member joining again; a link in a post accepted;
   - a group journey's day taken from its own start year; the next group journey not started, started for a journey read alone, or sent before the finish;
   - a script on the join page, or the Team ID in a committed file.

## Phone walk-through

Before B0:
- **Build**: the development build with Associated Domains (the owner starts it). The website is live with the association file, and Apple's copy of it shows the app: the agent checks `https://app-site-association.cdn-apple.com/a/v1/gracehush.com`.
- **Accounts**: the owner's own on development, and a second development account for B7 to B11, signed in on the same phone by the owner (the agent asks first).
- **Plans**: the owner's account follows the one-year Traditional plan and at most one other (the agent reads the database; with three running, the owner stops one first, since B1 starts one).
- **Cost**: a few screening and kindness calls (under $0.05).
- **Heavy posts are not tried on the phone**: the tests and the screening's own evaluation cover them, and nobody is asked to write one.

B0. Starting state.
- **Do:** open the development build, signed in as the owner, on the Bible tab.
- **Expect:** "Join a group" under "Start a reading plan".
- **Read:** the `status` action answers on; the phone's database is at version 9.

B1. Creating a group in the wizard.
- **Do:** tap "Start a reading plan"; choose "Bible in 1 year", then "Chronological order", then "Read together", then "Start today", and tap Continue; name the group "Wizard test group"; tap "Create group".
- **Expect:** four steps under one header; the create screen, with "You’ll appear as" holding the owner's first name and initial; then the group's space.
- **Read:** the group, the leader's membership, and the new journey with the group and its `year_one`; `reading_plan_started` and `reading_group_created`, if analytics is on. Then, as cleanup: the menu, "Delete the group", confirm; on the Chronological plan's page, "Stop this plan". Read that the group is gone and so is the journey.

B2. Creating a group from a plan's page.
- **Do:** open the one-year Traditional plan; tap "Read this plan with others"; name the group "Walkthrough group"; tap "Create group".
- **Expect:** the group's space, under the Traditional order's painting, with "1 member · {the plan's name}".
- **Read:** the Traditional journey (the same id as before) now has the group and the `year_one` of its start; the group's start equals the journey's.

B3. The group's space.
- **Do:** tap Today, Discussion and Members in turn.
- **Expect:** the three parts, with no tab bar; Today is the day's card with the play disc.
- **Read:** the routes and the segment chosen.

B4. A post.
- **Do:** in Discussion, type "Genesis 24 reminded me that God guides ordinary errands." and send it.
- **Expect:** it appears in today's thread.
- **Read:** the post on the server for today's day; `group_post_sent` with no properties, if analytics is on.

B5. A refused post (with the owner's yes, the agent sends a made-up unkind line through the app's own handler).
- **Do:** nothing.
- **Expect:** "This can’t be posted in the group.", and the line left in the composer.
- **Read:** the response is `refused`; no new row.

B6. Invite.
- **Do:** tap the menu, then Invite; choose Notes in the share sheet and save the note.
- **Expect:** the share sheet's text with "Read the Bible with me on GraceHush:", the link and the invitation code.
- **Read:** the link's code and the written code equal the group's.

B7. Joining from the link.
- **Do:** sign out; sign in as the second development account (the agent asks first); open Notes and tap the link. If the account has not given the AI permission, its sheet comes first: tap Allow.
- **Expect:** GraceHush opens the join screen with the group's name, its plan, "1 member", the sharing line, "You’ll appear as" and the rules line; "Join the group" lands in the group, on the same day.
- **Read:** the membership; the second account's journey on the group's plan, with the group's `year_one`, on the same day as the first.

B8. A reply and a heart.
- **Do:** as the second account, heart the owner's post and reply "Amen to that.".
- **Expect:** the heart count 1 and the reply under the post.
- **Read:** the heart and the reply on the server.

B9. Report.
- **Do:** on the owner's post, tap the menu, Report, "Unkind or hurtful".
- **Expect:** the confirmation with the support address; the post hidden for the second account.
- **Read:** the report row (with no words of the post); the second account's list without the post; the owner's saved query lists the report.

B10. Block.
- **Do:** on the owner in Members, tap the menu, Block, then confirm.
- **Expect:** nothing of the owner's shows for the second account.
- **Read:** the block row; the second account's lists. Then unblock in Profile, "Blocked people", and read the lists again.

B11. Leaving.
- **Do:** as the second account, tap the menu, "Leave the group", and confirm; then sign out and sign back in as the owner.
- **Expect:** on the owner's phone, the reply shows under the second account's name, marked "Former member"; the report is not shown anywhere.
- **Read:** the membership's `left_at`; the second account's journey kept, with no group and its `year_one`; the owner's lists.

B12. Deleting the group.
- **Do:** as the owner, tap the menu, "Delete the group", and confirm.
- **Expect:** the group leaves the Bible tab; the plan stays, without "With Walkthrough group".
- **Read:** the group, its posts, hearts and memberships gone; both journeys kept, with no group and their `year_one`.

Not verified on the phone: a heavy post (the tests and the screening's evaluation cover it, and nobody is asked to write one); a group journey's finish (tests: a plan is not finished in a day); joining a multi-year group in a later year (tests); the 51st member and the day's limits (tests); the join page without the app (the agent reads it with curl); Android; production.

## AGENTS.md updates

The core `AGENTS.md`:
- "Project in brief": 1.5 adds private reading groups (by invitation; every post and name screened; a heavy post never published; the group rules agreed to on joining; report, block and a daily answer).
- "Non-negotiables", Crisis safety: add "every group post and name" to what is screened, and that a heavy post is never published.
- Copy and check as always (under 40,000 characters; `prompts/AGENTS.md` identical).

In `docs/rules/`:
1. **`crisis-safety.md`**: group posts and names are screened like entries, before any other check; a heavy post is never published or kept; the heavy-post sheet; no event, haptic, sound or app log for it (the server's one word, as for an entry); "I’m worried about this person".
2. **`backend.md`**: the two functions' contracts, the kindness check (its schema, its place after the screening), the log rule, the switch, the limits, the picture read from Clerk, `moderation.sql`, the export's version 5 and the deletion's order.
3. **`database.md`**: the migration and its checks, with the `security definer` helpers.
4. **`screens.md`**: a new "### 12c. Reading groups"; in 12b, "How would you like to read?", "Read this plan with others", "With {group name}" and a group journey's finish (Decision 21); in 12, "Join a group"; in 7, Profile's "Reading groups".
5. **`navigation.md`**: the three screens and their params, `NewEntry`'s `words`, and the universal link `/join/{code}` (held until sign-in).
6. **`pastoral-tone.md`**: the evaluation, its sets and its bar.
7. **`privacy-and-analytics.md`**: the screens (15), the three events (31) and what is never sent; the AI permission for taking part; the policy's lines.
8. **`data-and-sync.md`**: the phone's database version 9, `year_one` in the calendar, the group repository (others' words in memory only), the 30-second refresh, the next group journey behind the finish.
9. **`ui-and-design.md`**: the group rules line and the other new lines (Copy & Tone Rules).
10. **`stack-and-architecture.md`**: the new components (`MemberAvatar`, `GroupHeavySheet`, the group's sheets) and `groupRepository`.
11. **`auth.md`**: `signOutCleanup()` clears the groups' memory, the switch's answer and a pending invitation.
12. **`testing-and-release.md`**: the functions in the gates; the evaluation's command; the website's checks (no script, the association file served as JSON, the Team ID in no committed file, Apple's copy of the file); Apple's rule 1.2 checklist and the age rating before submission.
13. **`docs/site/build.cjs`**'s header comment (its outputs), **`docs/architecture-tree.md`** and **`docs/build-log.md`**.
