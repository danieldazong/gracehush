# 50 · Groups anyone can find (later release)

Read AGENTS.md first and follow it strictly. This step touches crisis safety and what strangers can see: read `crisis-safety.md` and `privacy-and-analytics.md` before any change.

The last of the lead's six reading-plan prompts (the list is at the top of prompt 45). Draft 6 offers a group three ways to be found and joined: "Private" or "Discoverable", and "Invitation only", "Request to join" or "Anyone can join". Prompt 47 built the private groups only, because a group of strangers needs moderation that has been proven first. This step opens groups to people who do not know each other, and only after that proof.

It needs one migration, one new Edge Function and changes to prompt 47's, and an app build.

Status: draft, written 2026-12-17 on the owner's instruction "Go with all your recommendations and write the prompts". **It is not implemented until all of these are true**, and the owner says so in their own words:
- private groups (prompt 47) have run in production, with the switch on, for at least eight weeks;
- every report in that time was answered within a day;
- the kindness check's refusals and the reports were reviewed together, and the check's instruction was corrected where they disagree;
- the readers and the owner say yes to opening groups to strangers.

## What is there today

| What | Where |
| --- | --- |
| Private groups by link or code; screened posts and names; heavy posts never published; report, block, the daily answer; the server switch | Prompt 47 |
| Pushes for replies and encouragement; what a member shares | Prompt 48 |

## Goal

A leader can make their group discoverable, and choose whether people ask to join or join at once. Anyone signed in to GraceHush can find discoverable groups by plan or by name, see what a group is about, and ask to join or join. Members of a discoverable group are as safe as in a private one: screened posts, report and block, and leaders and GraceHush who can act quickly.

## Decisions

1. **Draft 6's choices, with one rule**: a private group is joined by invitation only; a discoverable group is joined by request (the default) or by anyone. A leader can make a discoverable group private again at any time: it leaves the listing, and its members stay.
2. **What a stranger sees**: the group's name, a short description (0 to 200 characters, screened like a post), its plan, its number of members, and its leader's name in groups. Never the members' names, pictures or posts until they are in.
3. **Requests**: "Ask to join" sends a request the leader answers in the group's "Requests" ("Welcome" or "Decline"); the person learns the answer in the app (and by push, prompt 48). A declined person cannot ask the same group again for 30 days.
4. **Who can make a group discoverable**: an account at least 7 days old, with no report against it upheld. A discoverable group holds at most 200 members.
5. **Finding** ("Find a group", from "Join a group" on the Bible tab): the groups of the plan the person chooses, or a search by name; ordered by how recently their members posted; groups with an open report are left out until it is answered.
6. **Reporting a group** joins the four reasons of prompt 47: a group can be reported for its name, its description or what happens in it. GraceHush can close a group; its members keep their journeys.
7. **Limits the server keeps**: 10 requests a day; 5 groups joined at once by "anyone can join" a day; the 200 members.
8. **The safety rules do not change**: every post, name and description is screened first, a heavy post is never published, and the kindness check runs after the screening (prompt 47, Decisions 8 and 9).
9. **Analytics**: the screen `ReadingGroupFind` and the event `group_join_requested`, with no properties.
10. **The age rating and the Terms**: the owner answers App Store Connect's questions for content shared between strangers before the build is submitted, and the Terms' "Reading groups" section gains discoverable groups.

Ask-first items: the migration; the new function and the changed ones; the copy, the Terms and the privacy policy; the conditions above. No dependency. A store build only on the owner's own instruction.

## Out of scope

- Recommending groups to people, or ranking by anything but recent posts.
- Groups of more than 200, public pages for groups on the website, and sharing a group outside GraceHush other than by its invitation link.

## Steps

### 0. Baseline

`git status`, `git log -1` (prompts 47 and 48 built); every gate with the counts; read prompt 47's functions, rules and the eight weeks' reports (the counts only); write the new tests first.

### 1. The migration (after the owner's yes)

`<timestamp>_discoverable_groups.sql`: `reading_groups` gains `visibility` (`private` or `discoverable`, default `private`), `join_rule` (`invite`, `request` or `anyone`, with the rule of Decision 1 as a check) and `description` (0 to 200 characters); `reading_group_requests` (`group_id`, `user_id`, `created_at`, `decided_at`, `decision`), server only; the report table's reasons apply to a group too. Self-tests, broken variants, `preflight.sql`, the types.

### 2. The server

1. **`find-groups`** (POST; the switch; the Clerk token): by plan or by a name search (at most 40 characters), 20 a page, only discoverable groups with no open report, and only the fields of Decision 2. The log holds no search words.
2. **`reading-group`** gains `set-visibility`, `set-description` (screened), `ask`, `answer` and `join-open`; the rules of Decisions 3, 4 and 7.
3. **Tests**: a stranger never receives a member's name, picture or post; a private group never appears; a group with an open report never appears; the 30 days after a decline; the account age; the limits; a heavy description saves nothing.

### 3. The app

1. **Create a group** gains draft 6's two choices, with the rule of Decision 1, and the description.
2. **`ReadingGroupFindScreen`** (pushed): the plan chips, the search field, the list (name, plan, members, the leader's name, the description) and each group's page with "Ask to join" or "Join".
3. **Requests** in the group's menu for its leader; the answer shown to the person who asked.
4. **The group's menu** for its leader: "Who can find this group" and "Who can join".

### 4. Copy (`src/constants/copy.ts`, for the owner's approval)

"Find a group"; "Search by name"; "Who can find your group?"; "Private"; "Only people with your invitation can join."; "Discoverable"; "Anyone on GraceHush can find this group."; "Who can join?"; "People ask, and I welcome them"; "Anyone can join right away"; "Description (optional)"; "Ask to join"; "Join"; "Requests"; "Welcome"; "Decline"; "Your request was sent."; `You’re in ${group}.`; "This group isn’t taking new members right now."

### 5. The Terms of Use and the privacy policy (the owner rebuilds and deploys the site)

What strangers see of a discoverable group; requests; the leader's and GraceHush's actions.

## Verification

Part A: every gate with the counts; PGlite checks and variants; the functions' tests; breakages each caught by a named test: a member's name in `find-groups`' answer; a private group listed; a group with an open report listed; a request accepted within 30 days of a decline; a description not screened.

## Phone walk-through

Before B0: the owner's account and the second development account (switching is the owner's); a development build; nothing new costs money but a few screenings.

B0. Starting state.
- **Do:** open the build as the owner, leader of a private group.
- **Expect:** the group's menu shows "Who can find this group".
- **Read:** the switch on; the group private.

B1. Discoverable.
- **Do:** make the group discoverable with "People ask, and I welcome them", and add a description.
- **Expect:** the choices saved.
- **Read:** `visibility`, `join_rule` and the description on the server.

B2. Finding it (as the second account).
- **Do:** open "Find a group", choose the group's plan, then the group.
- **Expect:** its name, plan, members, the leader's name and the description; no member names.
- **Read:** the `find-groups` answer's fields.

B3. Asking and welcoming.
- **Do:** tap "Ask to join"; switch to the owner; open Requests and tap "Welcome".
- **Expect:** the second account is in.
- **Read:** the request's decision; the membership.

B4. Private again.
- **Do:** as the owner, make the group private.
- **Expect:** it leaves "Find a group"; the members stay.
- **Read:** the listing without it; the memberships.

Not verified on the phone: the account age, the limits and the 30 days (tests); Android.

## AGENTS.md updates

The core `AGENTS.md`: "Project in brief" gains discoverable groups. In `docs/rules/`: `screens.md` (12c), `backend.md`, `database.md`, `crisis-safety.md` (descriptions are screened), `privacy-and-analytics.md`, `navigation.md`, `docs/architecture-tree.md` and `docs/build-log.md`.
