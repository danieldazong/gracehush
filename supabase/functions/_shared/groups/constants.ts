// Reading groups (prompt 47): the numbers the server holds, and the server's switch. The app holds none of them: it shows
// what the functions answer.

// The day's limits (Decision 17), each counted from the rows of the last 24 hours (a rolling window, no table of its own):
// groups created, groups joined (memberships in groups the person does not lead) and posts (replies included). A group holds
// at most `members` current members; join_reading_group enforces it with the group's row locked.
export const GROUP_LIMITS = {
  createdPerDay: 3,
  joinedPerDay: 10,
  postsPerDay: 30,
  members: 50,
  windowMs: 24 * 60 * 60 * 1000,
} as const;

// How many plans a person may follow at once (prompt 45); create_reading_group and join_reading_group hold the same number.
export const PLANS_AT_ONCE = 3;

// What a name and a post may hold, in characters (the migration's checks count the same way).
export const GROUP_TEXT = { nameMax: 60, displayNameMax: 40, bodyMax: 1_000 } as const;

// An invitation code (Decision 5): eight characters, none of them 0, O, 1, I or L, so a code read aloud or typed is not
// mistaken. The migration's check holds the same alphabet.
export const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_LENGTH = 8;

// A request ends within requestMs (the app waits 90 s): the screening has its own 60 s (screenTiming), and the kindness check
// two attempts of 20 s at most, within what is left.
export const groupTiming = { requestMs: 80_000, kindnessAttemptMs: 20_000, kindnessAttempts: 2 };

// The server's switch (Decision 16): READING_GROUPS_ENABLED, exactly "true". Anything else, or nothing, is off, and every
// action but `status` (and `leave`, so a plan read with a group can always be stopped) answers GROUPS_OFF.
export function groupsEnabled(): boolean {
  return Deno.env.get("READING_GROUPS_ENABLED") === "true";
}
