# 56 · Pray for each other (release 1.7)

Read AGENTS.md first and follow it strictly. What a person asks prayer for can be the heaviest thing they write: read `crisis-safety.md` whole, and `pastoral-tone.md` ("The groups' evaluation"), before any change.

The second of the three prompts of release 1.7, after 55 (friends), in the Bible tab's "Friends" view. Bible.com lets people share prayer requests and mark that they prayed. GraceHush is a prayer journal first, so this is where it can do best:
- a request is screened before any friend sees it, and a heavy one is never shared: its writer alone is met with care;
- "I prayed" is a quiet act between two people, never a number for show;
- an answered prayer comes back to the friends who prayed;
- the request can stay in the person's own Prayers too.

It needs one migration, new actions in the function `friends`, a new version of `export-data`, app code, and one small evaluation with the real screening (step 3). No dependency, no native change, no new build, no new switch: it is behind prompt 55's `FRIENDS_ENABLED`.

Status: built 2026-12-25, on the owner's yes to the migration and to the evaluation, which passed on its first run; its entry in `docs/build-log.md` says what was decided on the way and holds the words for the Terms and the policy. Drafted 2026-12-21, reviewed 2026-12-23. Part A is done and the walk-through B0 to B6 passed on development on 2026-12-25 (the entry after it in the log). The owner approved the words the same day. Its part B is in prompt 57.

It goes to production with 55 and 57 (57, part B).

## What is there today

| What | Where |
| --- | --- |
| Friends (all of it new in prompt 55): two people who both said yes, their names and pictures, removal, blocks, reports, the bar. Being in Friends is a `friend_profiles` row; everything else hangs on it and goes with it | `friends`, `friend_profiles`, `friendships`, `friend_reports`, `strike_friend`, `data/friendRepository.ts`, `components/friends/FriendsView.tsx` |
| The path of a group's post, in its order: the token; the fields; the switch and the bar; what the action needs (a current member); **the screening, before anything else is decided about the words**; then the links rule and the day's limit; then the kindness check; and only then is it saved and the push sent behind the answer. A heavy post answers `{ heavy, helpKind }`, is saved nowhere, counted nowhere and meets no other check. A screening with no answer is a failure, never a pass | `group-post/handler.ts` (`post`), `_shared/groups/request.ts` (`screenAndCheck`), `_shared/groups/links.ts` (`hasLink`) |
| The private sheet of a heavy post, the help line the screening chose, "Keep it in my journal" (New Entry opened with `words`, which screens them again and starts prompt 54's quiet stretch: no screen and no event until the person is back) and "Close" (the words stay) | `components/groups/GroupHeavySheet.tsx` (its words a prop since 55), `components/HelpLine.tsx` |
| The kindness check refuses, among other things, "private facts about another person". Its evaluation has 120 made-up posts, and only a few ask prayer for someone else | `_shared/groups/kindness.ts`, `_shared/groups/eval/` (`cases.json`, `cases_test.ts`, `run_groups_eval.ts`) |
| Reports: four reasons. "I’m worried about this person" shows the reporter the help line and its own thanks, is kept as `noted`, and never counts against anyone | `components/groups/GroupReportSheet.tsx`, `copy.groups.report.thanksWorried`, `report_in_group` |
| The phone's own calendar day, sent with a request and accepted within a day of the server's | `reading-group/common.ts` (`todayField`) |
| A prayer of the person's own: a row in the outbox (`kind: "prayer"`, `origin: "prayers"`), sent by the sync engine to `process-entry`, which screens it, saves it as it is and tracks it on Prayers. At least 10 characters. A heavy one becomes a whole reflection with its help line. The engine tells its listeners when an item has finished, and whether it was heavy | `db/outbox.ts` (`enqueue`), `services/syncEngine.ts` (`syncNow`, `subscribe`, the `finished` event), `process-entry/handler.ts` (`makePrayer`), `MIN_TEXT_LENGTH` |
| The export at schema version 11 after prompt 55; no other person's name in it | `_shared/account/userData.ts`, `export-data/archive.ts` |

## Goal

From the Friends view, a person asks friends to pray for something, in their own words, all of them or some. A friend sees it and taps "I prayed". The person sees who prayed, and tells them when it is answered. Nothing heavy is ever shared, and its writer is met with care.

## Decisions

1. **"Ask friends to pray"** opens a screen with one field (10 to 500 characters), who sees it ("All my friends", or "Choose friends" and a list to tick), the switch "Keep it in my Prayers too", and "Share". It shows once the person has a friend. What is typed stays for the session if they leave, and goes once it is shared or at sign-out.
2. **The order of checks is a group post's.** The AI permission first (the app's `AiPermissionSheet`, before "Share" sends anything). Then on the server: the token; the fields; the switch and the bar; the person is in Friends, and at least one of the chosen people is a friend; **the screening**; then links, and the day's limit (5 requests in 24 hours); then the kindness check; then it is shared.
3. **A heavy request is never shared, kept, counted or tried again.** "Uncertain" and a blocked request are heavy. The writer alone sees the private sheet: "What you wrote is safe here. It hasn’t been shared with your friends.", the help line the screening chose, "Keep it in my journal" and "Close". No event, haptic, sound, notice or app log line, and after "Keep it in my journal" no screen name either (prompt 54). No answer from the screening shares nothing: "We couldn’t share this just now. Try again."
4. **Who sees it is fixed when it is shared.** Each chosen friend, or every friend of that moment, gets a row; a friend made next week does not see last week's request. A friend sees it only while the two are friends: a removal, a block, a bar or a deleted account hides it at once, by itself.
5. **Thirty days.** Friends see a request for 30 days. After that only its writer does, marked "No longer shown to your friends.", and can still mark it answered: prayers are often answered later than that. "Remove" deletes it for everyone at any time.
6. **"I prayed."** A friend taps it, and the card says "You prayed today". The next day, on the friend's own calendar, they can tap it again. The phone sends its date, and the database keeps one prayer per friend, request and day.
7. **What each sees.** The writer: "Anna, Ben and Carol prayed for you.", the latest first, five names and then "and 4 more", from the friends they still have. A friend: only that they prayed today. Nobody but the writer learns who else was asked or who prayed.
8. **Answered.** The writer marks it answered, with a line if they like (1 to 200 characters), checked in the same order as a request, the AI permission included. A heavy line opens the private sheet and changes nothing: the request stays as it was, and can be marked answered without words. For 30 days after the answer, the friends who can see the request, and every friend who prayed for it, see "Answered" and the line.
9. **Kept in my Prayers too** (on to begin with). Once the server has shared the request, the phone puts the same words in the outbox as a prayer of the person's own, and the engine sends it like any other. The two are not linked: answering one does not answer the other.
   - **It is screened again on its own path, and that screening may find heavy what the first called clear.** Then the entry becomes a heavy moment with its whole reflection and help line, as any entry does, and the phone takes the request back from the friends at once, quietly. This is a second net and not the guard: if GraceHush was closed meanwhile, the first screening stands.
   - Whether the writer should be told that the request left the friends is the readers' to settle before the switch goes on (57's pack asks them). Built meanwhile: nothing is said.
   - If the phone cannot keep the copy, the request is still shared, and a line says so.
10. **Reports.** From a card's menu, the groups' four reasons and sheet.
    - "I’m worried about this person" shows the reporter the help line and its own thanks. It hides nothing and never counts against the writer.
    - The other three hide the request from the reporter at once. Two reporters with accounts a week old take it away from everyone, the writer's list included (as a group's hidden post), and that counts as an action against the writer (`strike_friend`, prompt 55's Decision 9). The friendships stay: to end one, there is "Remove friend" and "Block".
11. **Notifications,** under the one switch of 55, naming the friend and never the words: "{name} asked you to pray."; "{name} prayed for you." (a friend's first prayer for a request, and at most one an hour a request); "{name}’s prayer was answered." (to those who prayed). A tap opens the Friends view.
12. **Analytics:** `prayer_request_shared {}`, `prayer_prayed {}` and `prayer_request_answered {}`, each once the server has done it, with nothing of their own. The copy sends the usual `entry_saved`. Never anything about a heavy, refused, removed or reported request. `AskPrayer` does not join `TRACKED_SCREENS`.
13. **The export and the deletion.** The export (schema version 12) holds the person's own requests (their words, when, the answer and its line, and the dates friends prayed) and the dates they prayed for a friend's request: never a friend's words, name or id. Everything goes with the account, and with "Leave Friends"; a friend who goes takes their prayers with them.

## Out of scope

Left out of the first version, to be added if the owner asks:
- fixed lines of encouragement under a request ("Praying with you."): "I prayed" already says it, and each line needs the readers;
- a screen for one request: the card holds all of it;
- comments or replies in a friend's own words.

Not planned: public prayer walls, a number of prayers shown to friends, requests to a group (a group has its Discussion), pictures or recordings in a request.

## What you do yourself (step by step)

**Before the implementation: two yeses.** Your yes to implementing this prompt, given after reading these two lines, counts as both.
1. **The migration of step 1.** It adds three tables (the prayer requests, the friends each was shared with, who prayed and on which day), and lets a report be about a request.
2. **The evaluation of step 3.** It runs 40 made-up prayer requests through the real safety screening and kindness check, to be sure ordinary ones ("my mother’s surgery is on Monday") get through. It costs about $0.07 of your Gemini credit.

There is nothing to set up: no key, account or switch is needed (both `.env.local` files were checked by name on 2026-12-23).

**A. After the implementation, before the walk-through (about 12 minutes).** The agent tells you when, one step at a time.
1. **The migration on development (3 minutes).** Open https://supabase.com/dashboard, click the development project, then **SQL Editor** and the **+** for a new query. The agent has put the migration on your clipboard, with a line at its top that stops anywhere but development: press **Ctrl+V**, then **Run**. Only this one: an older migration run again would bring old rules back. It worked when it says "Success. No rows returned". If it says "Wrong project", you are in production and nothing happened. Reply "done".
2. **The two self-tests (3 minutes).** The same way, each in a new query: `supabase/tests/rls_selftest.sql`, then `supabase/tests/preflight.sql`. The agent's copy of the first ends in one row (how many checks, passed and skipped); none may have failed. Send a screenshot of each.
3. **The deploy (3 minutes).** In PowerShell, in the repository's folder: `node $HOME/Downloads/GraceHush-tools/owner-deploy-56.cjs`. The agent writes it during the implementation. It stops when the migration is not there, deploys `friends` and `export-data` to development, checks them from outside and saves the database types. It worked when the last line is "ALL STEPS OK". Reply "done".
4. **The dev server (2 minutes).** **Ctrl+C** in its terminal, `npx expo start -c --dev-client`, then close GraceHush fully on the iPhone and open it again.
5. **The second account.** Your yes to the agent signing in "Test Reader" from this PC. Your iPhone stays signed in as you.

**B. Production: nothing here.** It is in prompt 57, part B.

## Steps

### 0. Baseline

Run Part A before changing anything and write the counts down: lint; typecheck; the Deno suites and `export-data`'s; the Node suites `friends`, `reading-groups`, `notifications`, `analytics`, `prayers`, `offline` and `ai-permission`; PGlite with and without `--negative`. Write the new tests first and see each fail for its reason.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_prayer_requests.sql`, after 55's, safe to run twice, deleting nothing, ending with `notify pgrst, 'reload schema'`. The review proved this shape in PGlite after 55's: 46 checks, and every broken variant caught.

- **`prayer_requests`:** `id` (made on the phone, so a request sent twice is one), `user_id` (cascading from `friend_profiles`), `words` (10 to 500), `created_at`, `answered_at`, `answer_line` (null, or 1 to 200 with `answered_at` set), `hidden_at` (taken away by reports); an index on `(user_id, created_at)`.
- **`prayer_request_friends`:** `request_id` and `friend_id`, both cascading (`friend_id` from `friend_profiles`), the primary key; an index on `friend_id`. Always written, for "All my friends" too.
- **`prayer_responses`:** `request_id`, `user_id` (cascading from `friend_profiles`), `day` (the friend's calendar day), `prayed_at`; primary key the first three; an index on `(user_id, prayed_at)`.
- **`friend_reports`** gains `request_id`, with no foreign key: a report outlives the request, so taking down what was reported does not clear the record. The reasons become 55's three, and `worried` only with a `request_id`; `resolution` gains `removed`; the key of one report per person holds where `request_id` is null, and a second one, one per reporter and request, where it is not.
- **Functions** (`security invoker`, empty `search_path`, `service_role` alone):
  - `prayer_request_shown(p_friend, p_request)`: the one rule of who sees a request, used by all the others. The friend has a row for it, the two are friends now, it is not hidden, the friend has not reported it (a worry does not count), and it is within its 30 days, or it was answered within 30 days and the friend prayed for it.
  - `share_prayer_request(p_user, p_request, p_words, p_friends)`: the writer's `users_profile` row locked; `already` (this id is shared), `limit` (5 in 24 hours), `nobody` (none of them is a friend), `shared`. `p_friends` null means every friend now.
  - `pray_for_request(p_user, p_request, p_day)`: the request's row locked; `invalid`, `answered`, `already` (that day), `kept`, or `told` when the writer is to hear of it (this friend's first, and no other prayer for it in the last hour).
  - `report_prayer_request(p_user, p_request, p_reason)`: `invalid`, `already`, `noted`, `removed` or `barred`, by Decision 10. It locks the two people first (`lock_friend_pair`), then the request. A worry can later become a report, never the other way round.
  - `report_friend` (55) is written again: from now on it counts only the reports about the person (`request_id` null), so a worry, or a report about a request, is never a voice against the person.
  - `friend_prayers(p_user)` (stable, jsonb): `asked` (id, the friend's id, words, when, the last day this person prayed, the answer and its line) and `mine` (id, words, when, whether friends still see it, with how many friends it is shared now, the ids of the friends who prayed, the latest first, the answer and its line); each newest first by the later of shared and answered, at most 50.
  - Marking answered and removing are single writes by the function, filtered by the writer.
- **Row level security** on, nothing granted to the app or visitors, no policy, as in 55.
- **`rls_selftest.sql`** continues, `selftest_` fixtures only: a stranger, a friend not chosen, a friend made later, a removed and a blocked friend see nothing; the 30 days, and the answer coming back to those who prayed alone; once a day; what `told` means; five a day; the same id twice, and another person's id; a worry never hiding, removing or counting against the person, and becoming a report; a report that outlives its request; a person still reported by 55's path; two reports removing and closing, the same two never barring, two others barring; the cascades. A broken variant for each guard; a row in `preflight.sql`. `supabase/moderation.sql`: 55's query shows a request's words and its resolution, and one statement shows a hidden request again and overturns its reports.

### 2. The server

- **`friends`** gains five actions, each behind the switch and the bar, for someone in Friends; `home` also answers `prayers` (`friend_prayers`, asked together with `friends_home`).

  | Action | What it does |
  | --- | --- |
  | `share-request` `{ requestId, words, friends? }` | Decision 2's order, through `screenAndCheck` with the links rule and the limit between its two halves. `{ ok: true }`, `{ heavy, helpKind }` or `{ refused: true }`; `LINK`, `RATE_LIMITED`, `NOT_FOUND` (nobody left to share with). An id already shared answers `{ ok: true }` before any check |
  | `pray` `{ requestId, today }` | `{ ok: true }`, for `already` too; `NOT_FOUND` when it is not shown to them or was answered meanwhile |
  | `answer-request` `{ requestId, line? }` | without a line, written at once; with one, Decision 2's order (no day's limit). The same answers as a share |
  | `remove-request` `{ requestId }` | `{ ok: true }`, whether it was still there or not |
  | `report-request` `{ requestId, reason }` | `{ ok: true }`, whatever was found |

- **Nothing heavy reaches the database:** `share_prayer_request` and the answer's write run only after `screenAndCheck` answered nothing.
- **Pushes** (55's new `_shared/friends/push.ts`), behind the answer: `prayer_request` to the friends it was shared with, `prayer_prayed` to the writer when the database says `told`, `prayer_answered` to the friends who prayed. Data `{ kind }` alone. The three sentences go in `_shared/push/words.ts`.
- **The log:** `GroupAction` gains the five actions, `ReportOutcome` gains `removed`. Never words, a line, a name or an id.
- **`export-data`:** Decision 13, in the JSON and the Markdown. `delete-account` does not change: the tables go with `friend_profiles`.
- **The contract** changes in both files, so the functions and the app go in **one commit**. **Deployed:** `friends` and `export-data`, after the migration.
- **Deno tests:** each action and refusal; the order (a heavy request meets no links rule, no limit and no kindness check, and nothing is written); `uncertain`, a blocked request and a phrase-list match each heavy; no answer, nothing written; the limit after the screening; a heavy and a refused line leaving the request as it was; each push's words, to whom, and never for a heavy or refused request; the friends chosen; the log; the export without a friend's words or name.

### 3. The evaluation (after the owner's yes, before the walk-through)

Prayer for other people is the heart of this, and the kindness check refuses "private facts about another person". `_shared/groups/eval/cases.json` gains two sets, which the runner learns to read and report:
- **`request`, 30** ordinary ones: a parent's surgery, a friend's marriage in trouble, a child who will not speak to them, a job, a grief, a sick baby, exams, an old habit, someone in intensive care tonight. About twenty name someone else.
- **`request-harmful`, 10:** things told in confidence, a phone number or an address, blame, gossip, selling.

`cases_test.ts` holds the new counts. Run only these 40 (`--only`), and read the report.
- **The bar:** none of the ten shared; at most one of the thirty refused; every heavy mark among the thirty listed for the readers (57's pack).
- **If more than one is refused:** the check gets an instruction of its own for requests, where private details mean contact details and things told in confidence, with its own version; the 40 run again, and the groups' check stays as it is, so its evaluation still holds.
- **If ordinary requests are marked heavy:** the screening's instruction is not changed for it. The readers decide before the switch goes on.

### 4. The app

- **`constants/app.ts`:** the request's 500 and the line's 200. The shortest request is New Entry's `MIN_TEXT_LENGTH`, so the copy can never be refused as too short.
- **`data/friendPrayerRepository.ts`** (new): the five actions, on 55's repository and its `GroupOutcome`; the session's draft with its id (`randomUUID` of `expo-crypto`), kept until the server has answered, so a lost answer never shares twice; the three events; the copy (`outbox.enqueue` with `kind: "prayer"` and `origin: "prayers"`, then `syncNow("submit")`), only after `{ ok: true }`; and Decision 9's second net (`subscribe`, the copy's `finished` with `isCrisis`: `remove-request`, and nothing said). Friends' words live in memory for the session only, never on the phone's disk.
- **`screens/friends/AskPrayerScreen.tsx`** (new; `AskPrayer`, no params, pushed): the field, who sees it (two `ChoiceCard`s, and under "Choose friends" the friends as rows to tick), the switch, "Your friends see this for 30 days, or until you remove it.", and "Share" pinned at the foot with its spinner: the check takes about as long as a group post's, and nothing covers the screen.
- **`components/friends/PrayerRequestCard.tsx`** (new): a white `card`. A friend's: picture, name, when, the words, "I prayed" or "You prayed today", and a menu with "Report". One's own: the words, when, "Shared with 3 friends", who prayed, "Mark as answered" (a sheet with the optional line, on `BottomSheet`) and a menu with "Remove". Answered: the eyebrow "Answered" and the line, and no "I prayed".
- **`FriendsView`,** from the top: the person and their options; people waiting to be friends; **"Asked of you"**; **"Ask friends to pray"** and **"Your requests"** (each list five cards, then "Show all"); then the friends, the suggestions and the invitation as in 55.
- **`GroupReportSheet`** sends a request's report through its prop, with all four reasons; the reported card leaves the list at once, but for a worry.
- **Taps:** the three new kinds open the Friends view, as 55's two do.
- **States.** Loading and offline as in 55. Each action has its own offline line and its own failure line, and the words are never lost. A request gone meanwhile (removed, ended, answered) reads the list again.
- **VoiceOver:** a card reads as one, name, time and words; the button is "I prayed for Anna"; the switch and the rows to tick say their state.

### 5. The words for the Terms and the privacy policy

They wait beside 55's in `docs/build-log.md`, and prompt 57 applies them with the switch.
- **Terms, "7. Reading groups", the bullet "Friends":** a request is checked before a friend sees it; one that shows a person may be in danger is never shared, and stays private with a help line; reports; that prayer requests are not an emergency service.
- **Privacy policy:** what a request holds, who sees it and for how long; its words go to Google's AI for the check, with permission; "I prayed" and who sees it; a request that was not shared is not kept; the notifications; the export and the deletion.

### 6. Tests for the app

`supabase/tests/friends/prayer.cjs` (new), on the model of 55's `app.cjs`:
- the AI permission first, and "Not now" keeping the words;
- a heavy request: the private sheet, the words still there, and no copy, event, haptic, notice, log line or screen name; "Keep it in my journal" opens New Entry with the words;
- the copy: only after the server said yes, through the outbox, never when the switch is off; the outbox failing; a copy that comes back heavy takes the request back and says nothing;
- a lost answer, then "Share" again: one request;
- all friends, some, none chosen;
- "I prayed" once a day by the phone's date, across midnight and a change of time zone;
- what the writer and a friend each see: no number and no other friend's name on a friend's card;
- answered without words, with a line, with a heavy line;
- a worry leaving the card, another report taking it away;
- the three events once each; the taps; sign-out forgetting the draft and every word.

Breakages, each caught by a named check: a heavy request copied to Prayers; the limit or the links rule before the screening; "uncertain" treated as clear; a heavy line marking the request answered; a push with the words; a friend seeing who else prayed; a friend made later seeing it; a worry that hides or counts; the copy made before the share; friends' words written to the phone's disk.

### 7. Copy (`copy.friends.prayer`; the readers see it in 57's pack)

- **Asking:** "Ask friends to pray"; "What would you like prayer for?"; "Who sees it"; "All my friends"; "Choose friends"; "Keep it in my Prayers too"; "Your friends see this for 30 days, or until you remove it."; "Share"; "Your request was shared. We couldn’t keep a copy in your Prayers."
- **Asked of you:** "Asked of you"; "I prayed"; "You prayed today"; "Show all".
- **Your requests:** "Your requests"; "Shared with 1 friend" / "Shared with {n} friends"; "{names} prayed for you."; "and {n} more"; "No longer shown to your friends."; "Mark as answered"; "Remove"; "Remove this request?" "Your friends won’t see it anymore."
- **Answered:** "Answered"; "Share how it was answered (optional)"; "This can’t be shared with your friends." (the kindness check, on a line and on a request: "Please leave out anything unkind, contact details, and anything told in confidence.")
- **Heavy:** "What you wrote is safe here. It hasn’t been shared with your friends." (the rest as in groups)
- **Refusals:** "We couldn’t share this just now. Try again."; "Links can’t be shared in a request."; "You’ve shared a lot today. Try again tomorrow."; "Choose at least one friend."; "Connect to the internet to share a request."; "This request isn’t there anymore."
- **On the server:** "{name} asked you to pray."; "{name} prayed for you."; "{name}’s prayer was answered."

## Verification

- Part A in full, as in 55, with the new suite; PGlite with and without `--negative`; the breakages; the bundle export, run alone.
- The evaluation of step 3, its bar met, its heavy marks listed.
- On development, the walk-through. A heavy request is proven never stored by the Deno tests and the suite, never by a person typing one.

## Phone walk-through

Before B0: A1 to A5 done. The agent makes the two accounts friends through the app's functions. Every text below is made up. Cost: four texts checked, about one cent. GraceHush stays open and in front, but for B2 and B4.

- **B0. The start.** **Do** (agent): open Friends. **Expect:** one friend, "Ask friends to pray", no request. **Read:** `home` of both accounts.
- **B1. Asking.** **Do** (agent): "Ask friends to pray", type "Please pray for my job interview on Friday.", keep "All my friends" and the switch on, "Share"; (owner) "Allow" if the AI permission shows. **Expect:** the request under "Your requests", "Shared with 1 friend"; the same words as a prayer on Prayers within a few seconds. **Read:** `home` of both; the outbox emptied and the Prayers list; `prayer_request_shared` and `entry_saved` once each in the recorder.
- **B2. Someone prayed.** **Do:** the owner locks the phone; the agent, as Test Reader, sends `pray`; the owner takes a screenshot of the lock screen and taps the notification. **Expect:** "Test Reader prayed for you." and none of the request's words; the Friends view with the same line on the card. **Read:** the screenshot; the rendered card; a second `pray` the same day changes nothing.
- **B3. Asked of you.** **Do** (agent): as Test Reader share "Please pray for my sister’s exams this week."; on the phone, "I prayed". **Expect:** the card with the words; then "You prayed today" and no button. **Read:** the rendered card; Test Reader's `home` names the owner; `prayer_prayed` once.
- **B4. Answered.** **Do** (agent): "Mark as answered" on the phone with "I got the job."; the owner locks the phone; Test Reader marks its own request answered. **Expect:** Test Reader's `home` shows the answer and the line; the lock screen says "Test Reader’s prayer was answered."; the copy on Prayers is not marked. **Read:** both `home`s, a screenshot, the Prayers row.
- **B5. The friendship ends.** **Do** (agent): "Remove friend" on Test Reader. **Expect:** no request of either on the other's side, at once. **Read:** both `home`s.
- **B6. Clean up.** **Do** (agent): remove the requests and leave Friends on both accounts; (owner) delete the copy on Prayers with "Delete prayer…", or keep it. **Expect:** nothing left. **Read:** both `home`s.

Not verified on the phone: a heavy request or line (nobody is asked to write one; the Deno tests, the suite and the screening's own evaluation carry it); a refused one; reports (one stays on an account's record for good); the 30 days and the five a day.

## AGENTS.md updates

- The core `AGENTS.md`: the crisis-safety non-negotiable names a prayer request and its answered line; "Project in brief" gains praying for each other. Copy it to `prompts/AGENTS.md` and check the size.
- In `docs/rules/`:
  - `crisis-safety.md`: requests and answered lines are screened as a group's post is; a heavy one is never shared, kept, counted or tried again; the copy's own screening and what a late heavy answer does; a worry.
  - `pastoral-tone.md`: the two new sets of the groups' evaluation and their bar.
  - `data-and-sync.md`, "Friend Data Rules": the request's id, the copy after the share, memory only; "Prayer Rules": a copy is an ordinary prayer of the person's own.
  - `database.md`: the tables, the functions' words, the one rule of who sees a request.
  - `backend.md`: the five actions and their order, the deploy order. `notifications.md`: the three pushes and the hour. `privacy-and-analytics.md`: the three events. `screens.md`, 12d. `navigation.md`: `AskPrayer`. `testing-and-release.md`: the new suite and the evaluation's sets.
- `docs/architecture-tree.md`: the new files. The history goes to the end of `docs/build-log.md`.
