// Friends (prompt 55): the numbers the server holds, and the server's switch. The app holds none of them. The migration holds the
// same numbers (ask_friend, answer_friend_request, friends_home and make_friend_link), kept equal by supabase/functions/friends/handler_test.ts.
export const FRIENDS = {
  // The name friends see, in characters (the migration's check counts the same way).
  nameMax: 40,
  // How many friends a person may have, how many of their requests may wait at a time, and for how long one waits.
  friends: 150,
  requests: 20,
  requestDays: 30,
  // How many of the people who ask are listed at once, the oldest first.
  requestsShown: 50,
  // How many links a person makes in 24 hours, and for how long one waits to be accepted (2026-12-31).
  linksPerDay: 20,
  linkDays: 30,
  // How many times a code is drawn before giving up (one another person holds is drawn again).
  codeDraws: 3,
} as const;

export const REQUEST_MS = FRIENDS.requestDays * 24 * 60 * 60 * 1000;
export const LINK_MS = FRIENDS.linkDays * 24 * 60 * 60 * 1000;

// Prayer requests (prompt 56): their words and an answer's line, in characters, and how many a person shares in 24 hours. The migration
// holds the same numbers (prayer_requests and share_prayer_request), and alone how long friends see a request and how many are listed.
export const PRAYERS = { wordsMin: 10, wordsMax: 500, lineMax: 200, perDay: 5, dayMs: 24 * 60 * 60 * 1000 } as const;

// FRIENDS_ENABLED, exactly "true". Anything else, or nothing, is off, and every action but `status` answers FRIENDS_OFF.
export function friendsEnabled(): boolean {
  return Deno.env.get("FRIENDS_ENABLED") === "true";
}
