# 56 · Pray for each other (release 1.7)

Read AGENTS.md first and follow it strictly.

The sixth of the nine prompts from the Bible.com comparison, after prompt 55 (friends), in the Bible tab's "Friends" view (the frame is in prompt 51). Bible.com lets people share prayer requests with friends and mark that they prayed. GraceHush is a prayer journal first, so this is where it can do best:
- a request is screened before any friend sees it, and a heavy one is never shared: its writer alone sees the help line;
- "I prayed" is a quiet act between two people, never a count for show;
- an answered prayer comes back to the friends who prayed;
- the request can be kept in the person's own Prayers.

Status: draft, written 2026-12-21 on the owner's instruction (prompt 51). It has not been reviewed; the owner asks for the review pass before "Implement it". It needs prompt 55 first. After that it waits on:
- the owner's yes to the migration (step 1) and the deploys;
- the readers' yes to the copy, to the three fixed lines (Decision 6), and to the Terms and privacy words;
- the walk-through on two accounts.

Behind prompt 55's switch `FRIENDS_ENABLED`.

## What is there today

| What | Where |
| --- | --- |
| Friends: mutual, screened names, blocks, reports acted on at once, the community bar, the Friends view in the Bible tab, pushes for requests (prompt 55) | `friends`, `friendships`, `friend_profiles`, `data/friendRepository.ts`, `screens/friends/` |
| A group post's path: the phrase list, the model's screening (`uncertain` and a safety block count as heavy), the writer's flag; a heavy post never published or kept, its writer alone sees `GroupHeavySheet` with the help line and "Keep it in my journal"; then links, the day's limit and the kindness check | `group-post`, `_shared/groups/`, `components/groups/GroupHeavySheet.tsx`, Crisis Safety Rules |
| Reports with reasons, `worried` among them (it shows the reporter the help line and never acts against the writer), acted on at once (50b) | `report_in_group`, `components/groups/GroupReportSheet.tsx` |
| Three fixed lines of encouragement, sent as a key and never as words (prompt 48) | `group_encouragements`, `send_group_encouragement`, `components/groups/EncourageSheet.tsx` |
| A prayer of the person's own: New Entry with `origin: "prayers"`, saved in the outbox first, kept on Prayers, marked answered there | prompt 42, `NewEntry`, Prayer Rules |

## Goal

From the Friends view, a person asks friends to pray for something, in their own words, to all their friends or to some. Friends see it, tap "I prayed" or send one of three fixed lines. The person sees who prayed and tells them when it is answered. Nothing heavy is ever shared, and its writer is met with care.

## Decisions

1. **"Ask friends to pray."** A composer in the Friends view: the request (1 to 500 characters) and who sees it, either "All my friends" or chosen friends.
   - **The order of checks.** The request goes through a group post's path: the AI permission, then the screening, then links, the day's limit (5 requests a day) and the kindness check.
   - **A heavy request** ("uncertain" and a safety block included) is never shared or kept. Its writer alone sees the private sheet with the help line chosen by the screening and the phone's region, and "Keep it in my journal" (New Entry with the words, screened again on that path).
   - **No success haptic, sound, analytics event or log line** marks a heavy moment.
2. **Kept in my Prayers too.** A switch in the composer, on by default: once the request is shared, its words are also saved as a prayer of the person's own (`origin: "prayers"`, the outbox first). The two are not linked: answering one does not answer the other, and the composer says "A copy stays in your Prayers.".
3. **Who sees it.** Only the friends chosen, while they remain friends; a removed friend or a block hides it at once. A request shows for 30 days, then only its writer sees it, under "Your requests". The writer can remove it at any time.
4. **"I prayed."** A friend taps "I prayed", read as "I prayed for {name}". They can tap again on a later day ("Prayed again today"), once a day.
   - **What the writer sees:** "Anna prayed · today" and "Ben prayed · 2 times".
   - **What friends see:** only their own "You prayed today".
   - **No count of prayers** shows to anyone but the writer.
5. **Answered.** The writer marks it answered, with an optional line of up to 200 characters, screened and kindness-checked like the request. A heavy line is not shared and opens the private sheet; the answer itself is kept.
   - Friends who prayed see "Answered" with the line, and get a notification if they allowed it.
   - It stays visible for 30 days after the answer.
6. **Three fixed lines** (for the readers' approval), sent as a key, never words: "Praying with you.", "You’re not alone.", "Holding you in prayer today.". No free text between friends.
7. **Reports.** A friend's request or answered line can be reported: "Unkind or hurtful", "Spam", "I’m worried about them".
   - **Worried** shows the reporter the help line card and a gentle line ("You can reach out to them, too."), and never acts against the writer.
   - **The others act at once** by prompt 50b's rules: the request is hidden from the reporter. Two reporters with new voices remove it for everyone, and the removal counts as a strike toward the community bar (prompt 55, Decision 8).
8. **Notifications** (only with the person's permission; each kind a toggle in "Notifications from friends", prompt 57's sheet; until then on by default):
   - "{name} asked you to pray";
   - "{name} prayed for you";
   - "{name}’s prayer was answered".

   Never the request's words on the lock screen: the push names the friend alone.
9. **Analytics.**
   - `prayer_request_shared { audience: "all" | "chosen" }`;
   - `prayer_prayed {}`;
   - `prayer_request_answered {}`.

   Never words, ids or a heavy moment. A heavy request sends nothing.
10. **The export and the deletion.** The export (`journal.json` schema version 12) holds the person's own requests (their words, who they were shared with by name, the answer) and, for each, who prayed and when; the prayers the person made for others are only listed as "You prayed for a friend’s request" with the date, never the friend's words. Everything goes with the account; a friend's deletion removes their prayers from the writer's view.

## Out of scope

- Public prayer walls, prayer requests to groups (groups have their Discussion), free-text replies, a count of prayers on the request.
- Anything about the person's own Prayers tab beyond the copy (Decision 2).

## What you do yourself (step by step)

**Before the implementation:** read the three fixed lines (Decision 6) with the readers.

**A. After the implementation, before the walk-through (about 20 minutes).**
1. The migration on development (SQL Editor, a new tab, paste the file, Run: "Success. No rows returned").
2. The self-test (paste `supabase/selftest.sql`, Run: every check passed).
3. `node $HOME/Downloads/GraceHush-tools/owner-deploy-56.cjs` deploys `friends` and the push sender and generates the types. Reply with "ALL STEPS OK".
4. Your yes to the agent signing the test account in for the second side.

**B. Production (on the owner's word),** with the switch as prompt 55 left it.

## Steps

### 0. Baseline

Run Part A before changing anything (the Deno suites, `friends/app.cjs`, `reading-groups`, `notifications`, `analytics`, `prayers`, export and deletion, PGlite) and write the counts down.

### 1. The migration (after the owner's yes)

- **`prayer_requests`:**
  - `id`, `user_id`, `words` (1 to 500), `audience` (`all` or `chosen`), `created_at`;
  - `answered_at`, `answer_line` (null, or 1 to 200), `removed_at`, `removed_by` (`writer` or `reports`).
- **`prayer_request_audience`:** `request_id`, `friend_id`; one row per chosen friend, or none for "all".
- **`prayer_responses`:**
  - `request_id`, `user_id`, `kind` (`prayed` or a line key), `day` (the friend's calendar day), `created_at`;
  - unique per request, user, kind and day.
- **`prayer_request_reports`:** on the model of the group reports, with `resolution` and `overturned_at`.
- **Row level security.** The writer reads their requests and every response to them. A friend in the audience reads the request while the two are friends and neither has blocked the other, and reads only their own responses. No direct writes: everything goes through server-only functions (security invoker, empty `search_path`, `service_role` only, one word): `share_prayer_request`, `respond_to_prayer_request`, `answer_prayer_request`, `remove_prayer_request`, `report_prayer_request`.
- **`rls_selftest.sql`:**
  - a stranger reads nothing;
  - an unchosen friend reads nothing;
  - a removed or blocked friend reads nothing at once;
  - the 30 days end the friends' view;
  - a friend never reads another friend's responses;
  - a worried report never removes;
  - two new voices remove and strike;
  - the cascade removes everything.
- **PGlite** with broken variants for each guard.

### 2. The server

- **`friends` gains** `share-request`, `requests` (the person's and their friends'), `pray`, `line`, `answer`, `remove-request` and `report-request`.
- **The request and the answer line** go through `_shared/groups/`' screening and kindness check, the same code a group post uses. A heavy result answers the private shape (the help line's key, never the words echoed back), and nothing is stored.
- **The pushes of Decision 8,** through the existing sender, with the friend's screened name only.
- **Deno tests:**
  - every action and refusal;
  - heavy never stored;
  - `uncertain` counts as heavy;
  - the day's limit after the screening;
  - the audience rules;
  - the push's words;
  - the log's fields (no words, no ids).

### 3. The app

- **`data/prayerShareRepository.ts`:** online only, held in memory, refreshed on focus at most once a minute and on pull.
- **`screens/friends/AskPrayerScreen.tsx`:** the composer, the audience chooser, the switch of Decision 2, and the heavy path's sheet (reuse `GroupHeavySheet` with words for friends).
- **The Friends view:**
  - "Asked of you": friends' requests, each with "I prayed" and the three lines;
  - "Your requests": the person's own, with who prayed, Mark answered and Remove.
- **`PrayerRequestScreen`** for one request.
- **The pushes' taps** open the request.
- **Navigation Map:** `AskPrayer`, `PrayerRequest: { requestId }`.

### 4. The Terms of Use and the privacy policy

- **Terms:** requests follow the community rules; reports act at once.
- **Privacy:** a request's words go to Google's AI for the safety check, as a group post's do; who sees a request; how long it shows; the export.

Rebuild the site.

### 5. Tests

`supabase/tests/friends/prayer.cjs` covers:
- the composer's checks in order;
- a heavy request (the private sheet, nothing kept, no event, no haptic);
- the copy to Prayers (through the outbox, after the share succeeds, never for a heavy one);
- "I prayed" once a day;
- what the writer and a friend each see;
- answered and its push;
- the 30 days;
- a block hiding at once;
- reports, with worried never acting;
- sign-out forgetting everything.

Breakages, each caught:
- a heavy request kept;
- the copy to Prayers made for a heavy request;
- a friend seeing the count;
- the push carrying the words;
- a worried report that removes;
- the limit checked before the screening.

### 6. Copy (for the owner's approval)

`copy.friends.prayer`:
- `ask` "Ask friends to pray"
- `placeholder` "What would you like prayer for?"
- `audienceAll` "All my friends", `audienceChosen` "Choose friends"
- `keepCopy` "Keep it in my Prayers too", `copyNote` "A copy stays in your Prayers."
- `share` "Share"
- `askedOfYou` "Asked of you", `yours` "Your requests"
- `prayed` "I prayed", `prayedAgain` "Prayed again today", `youPrayed` "You prayed today"
- `whoPrayed(name, times)` "Anna prayed · 2 times"
- `markAnswered` "Mark as answered", `answerPlaceholder` "Share how it was answered (optional)", `answered` "Answered"
- `remove` "Remove"
- the three lines
- the report reasons
- `worriedBody` "You can reach out to them, too."
- `limit` "You can share 5 requests a day."
- `offline` "Connect to the internet to share a request."

### 7. Verification

- Part A in full, the breakages and the bundle export.
- On development, two accounts:
  - a shared request;
  - prayed twice on two days (the suite's clock);
  - answered;
  - a removed friend no longer sees it.

  A heavy request is proven never stored by the Deno tests and the suite, never by a person typing one.

## Phone walk-through

Before B0:
- `npx expo start -c --dev-client` and a force-quit.
- The owner's account on the iPhone and the test account through the app's client in a probe (the owner's yes).
- The two are friends: the agent makes the friendship through the app's functions.
- It costs a few screening and kindness calls.
- GraceHush stays open and in front.

- **B0.** **Do:** open Friends. **Expect:** one friend; no requests. **Read:** the counts.
- **B1.** **Do:** tap "Ask friends to pray", type "Please pray for my job interview on Friday", keep "All my friends" and the copy switch on, tap Share. **Expect:** a `prayer_requests` row; a prayer of their own in the outbox, then on Prayers; "Your requests" shows it. **Read:** the row count, the outbox, and the rendered list.
- **B2.** **Do:** nothing. The agent taps "I prayed" as the test account. **Expect:** "Test Reader prayed · today" on the owner's request; a push to the iPhone. **Read:** the rendered line, and a screenshot of the notification (the friend's name only).
- **B3.** **Do:** Mark as answered, with "I got the job." **Expect:** `answered_at` set; the line kept. **Read:** the row (lengths and times only).
- **B4.** **Do:** nothing. The agent removes the test request, the friendship and the test data through the app's functions. **Expect:** all counts back to zero. **Read:** the counts.

**Heavy requests are not tried on the phone** (as in prompt 47's walk-through): the suite and the screening's own evaluation cover them, and nobody is asked to write one.

Not verified on this phone: the 30-day end (the suite's clock covers it).

## AGENTS.md updates

- `docs/rules/crisis-safety.md`: prayer requests and answered lines screened as group posts; a heavy request never shared or kept; worried reports.
- `docs/rules/data-and-sync.md`, Friend Data Rules: requests, responses, the 30 days, the copy to Prayers.
- `docs/rules/database.md`: the tables and functions.
- `docs/rules/notifications.md`: the three pushes, never words.
- `docs/rules/privacy-and-analytics.md`: the three events.
- `docs/rules/screens.md`, 12d.
- `docs/architecture-tree.md`. The history goes to `docs/build-log.md`.
