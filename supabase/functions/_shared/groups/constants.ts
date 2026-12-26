// Reading groups (prompt 47): the numbers the server holds, and the server's switch. The app holds none of them: it shows
// what the functions answer.

// The day's limits (Decision 17), each counted from the rows of the last 24 hours (a rolling window, no table of its own):
// groups created, groups joined (memberships in groups the person does not lead) and posts (replies included). A group holds
// at most `members` current members; join_reading_group enforces it with the group's row locked. Prompt 50: a discoverable group
// holds `discoverableMembers` (Decision 10), and a person sends at most `requestsPerDay` requests to join (Decision 12).
export const GROUP_LIMITS = {
  createdPerDay: 3,
  joinedPerDay: 10,
  postsPerDay: 30,
  members: 50,
  discoverableMembers: 200,
  requestsPerDay: 10,
  windowMs: 24 * 60 * 60 * 1000,
} as const;

// Groups anyone can find (prompt 50): who may list a group (an account `accountDays` old, Decision 5), a description's length
// (Decision 4), how long a request waits and a decline holds (Decision 7), the hour between two pushes of requests (Decision
// 13), and what one search may ask (Decision 6). The migration holds the same numbers.
export const LISTING = {
  accountDays: 7,
  descriptionMax: 200,
  requestDays: 30,
  declineDays: 30,
  requestPushMs: 60 * 60 * 1000,
  findPage: 20,
  findOffsetMax: 1_000,
  queryMin: 2,
  queryMax: 40,
} as const;

// A leader reads posts before the group does (prompt 50c): the hour between two pushes to the leader about posts that wait. How long a
// post waits is the migration's alone (7 days), and the app's, which tells its writer.
export const WAITING_PUSH_MS = 60 * 60 * 1000;

// Reports answered by the database at once (prompt 50b, 2026-12-20: no report waits for a person). report_in_group counts the
// distinct reporters whose account is at least `reporterDays` old (the bar for listing a group) and acts at the threshold: a
// post is hidden from everyone, a member is removed, a leader is struck, a group is delisted for good; "worried" never counts.
// The person concerned gets a strike; a second in a different group bars them when `barNewReporters` of its counted reporters
// reported nothing in the group of the first (so the same people can never bar someone by following them into another group).
// The migration holds the same numbers; the app holds none of them.
export const REPORTS = {
  reporterDays: 7,
  postRemovedAt: 2,
  memberRemovedAt: 2,
  leaderStruckAt: 2,
  groupDelistedAt: 3,
  barNewReporters: 2,
} as const;

export const DAY_MS = 24 * 60 * 60 * 1000;

// The most current members a group holds: 200 in a discoverable group, 50 in a private one (Decision 10).
export const memberCap = (visibility: string): number =>
  visibility === "discoverable" ? GROUP_LIMITS.discoverableMembers : GROUP_LIMITS.members;

// How many plans through the whole Bible a person may follow at once (prompt 45; a short plan never counts since 2026-12-26);
// create_reading_group and join_reading_group hold the same number.
export const PLANS_AT_ONCE = 3;

// What a name and a post may hold, in characters (the migration's checks count the same way).
export const GROUP_TEXT = { nameMax: 60, displayNameMax: 40, bodyMax: 1_000 } as const;

// An invitation code (Decision 5): eight characters, none of them 0, O, 1, I or L, so a code read aloud or typed is not
// mistaken. The migration's check holds the same alphabet.
export const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_LENGTH = 8;

// A request ends within requestMs (the app waits 90 s): the screening has its own 60 s (screenTiming), and the kindness check
// two attempts at most, within what is left. One attempt of either ends after 8 s, not an entry's 20 (2026-12-24): a person waits at
// the composer, and a model that does not answer hands over to the second one sooner. No answer at all still publishes nothing.
export const groupTiming = {
  requestMs: 80_000,
  screenAttemptMs: 8_000,
  kindnessAttemptMs: 8_000,
  kindnessAttempts: 2,
};

// The server's switch (Decision 16): READING_GROUPS_ENABLED, exactly "true". Anything else, or nothing, is off, and every
// action but `status` (and `leave`, so a plan read with a group can always be stopped) answers GROUPS_OFF.
export function groupsEnabled(): boolean {
  return Deno.env.get("READING_GROUPS_ENABLED") === "true";
}

// Prompt 50 (Decision 1): DISCOVERABLE_GROUPS_ENABLED, exactly "true", read with the groups' own switch: discoverable groups
// exist only while both are on. Every action of this step answers GROUPS_OFF otherwise.
export function discoverableEnabled(): boolean {
  return groupsEnabled() && Deno.env.get("DISCOVERABLE_GROUPS_ENABLED") === "true";
}
