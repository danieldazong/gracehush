import type { SupabaseClient } from "@supabase/supabase-js";

import { bookById, BSB_BOOKS } from "../bible/books.ts";
import { AppError } from "../errors.ts";

// Everything one person has in the database, for the export (step 31): their profile row, every entry oldest first, and each
// entry's affirmations under it, (step 38) every Scholar conversation oldest first, each with its messages in order under
// it, and (prompt 45) every reading plan they follow or have finished, oldest first, each with the readings they marked as
// read under it, by day and position, and (prompt 47) every reading group they are or were in, oldest first, with its name, its
// plan and whether they lead it, and their own posts in it under it, oldest first. The service role bypasses row level security,
// so every query filters by the person: the profile by its id, the other tables by user_id, and the groups by the ids of the
// person's own memberships. No other member's words, name or id is read. The email is never read (Clerk has it; the session
// token does not carry it). Prompt 48: a membership's columns now hold the person's four switches in the group and the facts they
// share, and each group gains the encouragements the person sent and received there, as which way it went, the line and the
// time: never the other person's id or name. Prompt 50: a group the person leads carries its description (no other group's),
// and `groupRequests` holds the requests to join they sent, oldest first: the group's name, when and the answer (null while
// waiting), never another person's name. Prompt 54: the plans they saved for later, oldest first. Prompt 52: the verses they
// highlighted or saved, in the Bible's order, each as its place, its color and when it was saved. Prompt 50c: a post that waits for
// a group's leader, or that the leader did not share, is among the person's own posts, with a post's fields. Prompt 55: the person's
// own name among friends and the day they joined, the date each friendship began and the date of each request they sent: never
// another person's name or id. Prompt 56: what they asked friends to pray for, oldest first, with its answer and the days friends prayed,
// and the days they prayed for a friend's request: never who prayed, or a friend's words, name or id. Prompt 57: what they shared with
// friends, oldest first, as its place or its plan with the dates friends put a heart on it, and the dates of the hearts they gave: never
// whose heart, or what a friend shared. Prompt 59: the dates on which they spent time with the Bible, oldest first; the table holds nothing
// else of a day.

export const ROW_PAGE_SIZE = 500;
const SLOT_ORDER = ["morning", "afternoon", "evening"];

export type UserRow = Record<string, unknown>;
export type UserEntry = UserRow & { affirmations: UserRow[] };
export type UserConversation = UserRow & { messages: UserRow[] };
export type UserJourney = UserRow & { ticks: UserRow[] };
// A membership with what the export says of its group: the name, the plan, the start, whether the person leads it and, when
// they do, its description.
export type UserGroup = UserRow & { posts: UserRow[]; encouragements: UserEncouragement[] };
export type UserEncouragement = { direction: "sent" | "received"; line: unknown; sent_at: unknown };
export type UserGroupRequest = { group: unknown; created_at: unknown; decision: unknown };
export type UserPrayerRequest = {
  words: unknown;
  created_at: unknown;
  answered_at: unknown;
  answer_line: unknown;
  // The days friends prayed for it.
  days: unknown[];
};
// A verse's place or a plan's id, and when it was shared.
export type UserShare = {
  book: unknown;
  chapter: unknown;
  first_verse: unknown;
  last_verse: unknown;
  plan_id: unknown;
  created_at: unknown;
  // When friends put a heart on it.
  hearts: unknown[];
};
export type UserFriends = {
  name: unknown;
  joined_at: unknown;
  friendships: unknown[];
  requests: unknown[];
  prayer_requests: UserPrayerRequest[];
  // The days the person prayed for a friend's request.
  prayed: unknown[];
  shares: UserShare[];
  // When the person put a heart on what a friend shared.
  hearts: unknown[];
};
export type UserData = {
  profile: UserRow | null;
  entries: UserEntry[];
  conversations: UserConversation[];
  readingPlans: UserJourney[];
  planBookmarks: UserRow[];
  readingGroups: UserGroup[];
  groupRequests: UserGroupRequest[];
  bibleMarks: UserRow[];
  friends: UserFriends | null;
  bibleDays: string[];
};

// How many groups, or prayer requests, one read names.
const GROUP_PAGE_SIZE = 100;
// A waiting post with a post's own columns (prompt 50c); whether it was declined is not said.
const WAITING_POST_COLUMNS = "id, group_id, user_id, day, parent_id, body, created_at";

// Every row of the person in one table, in pages of ROW_PAGE_SIZE, ordered by `order` (each column ascending), so no row is
// read twice or skipped between pages. The default order fits the tables with a creation time and an id; a tick of a reading
// plan, a marked verse and a day with the Bible have neither, so each is ordered by its own key. `columns`: every column, unless the export keeps
// fewer (prompt 50's requests, prompt 52's marks).
async function readAll(
  admin: SupabaseClient,
  table: string,
  userId: string,
  order: readonly string[] = ["created_at", "id"],
  columns = "*",
): Promise<UserRow[]> {
  const rows: UserRow[] = [];
  for (let from = 0;; from += ROW_PAGE_SIZE) {
    let query = admin.from(table).select<string, UserRow>(columns).eq("user_id", userId);
    for (const column of order) query = query.order(column, { ascending: true });
    const { data, error } = await query.range(from, from + ROW_PAGE_SIZE - 1);
    if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:export_read");
    rows.push(...(data as UserRow[]));
    if (data.length < ROW_PAGE_SIZE) return rows;
  }
}

// The groups of the person's memberships: only what the export says of them, never the code or another member's id. The groups
// they asked to join: their names alone (prompt 50).
async function readGroups(
  admin: SupabaseClient,
  ids: string[],
  columns = "id, name, plan_id, starts_on, leader_id, description",
): Promise<UserRow[]> {
  const rows: UserRow[] = [];
  for (let from = 0; from < ids.length; from += GROUP_PAGE_SIZE) {
    const { data, error } = await admin.from("reading_groups").select<string, UserRow>(columns)
      .in("id", ids.slice(from, from + GROUP_PAGE_SIZE));
    if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:export_read");
    rows.push(...(data as UserRow[]));
  }
  return rows;
}

// The encouragements the person sent (sender_id) or received (recipient_id), oldest first: the group, the line and the time,
// never the other person's id.
async function readEncouragements(
  admin: SupabaseClient,
  userId: string,
  column: "sender_id" | "recipient_id",
): Promise<UserRow[]> {
  const rows: UserRow[] = [];
  for (let from = 0;; from += ROW_PAGE_SIZE) {
    const { data, error } = await admin.from("group_encouragements").select("group_id, line, sent_at").eq(
      column,
      userId,
    )
      .order("sent_at", { ascending: true }).order("id", { ascending: true }).range(from, from + ROW_PAGE_SIZE - 1);
    if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:export_read");
    rows.push(...(data as UserRow[]));
    if (data.length < ROW_PAGE_SIZE) return rows;
  }
}

// The person among friends, or null when they are not in Friends. The other person's id only finds the row: what is read of a
// friendship or of a request is its date.
async function readFriends(admin: SupabaseClient, userId: string): Promise<UserFriends | null> {
  const { data: mine, error } = await admin.from("friend_profiles").select("display_name, created_at").eq(
    "user_id",
    userId,
  ).maybeSingle();
  if (error) throw new AppError("INTERNAL", "db:export_read");
  if (mine === null) return null;
  const datesOf = async (table: string, columns: readonly string[]): Promise<unknown[]> => {
    const dates: unknown[] = [];
    for (const column of columns) {
      const { data, error: readError } = await admin.from(table).select("created_at").eq(column, userId)
        .limit(ROW_PAGE_SIZE);
      if (readError || !Array.isArray(data)) throw new AppError("INTERNAL", "db:export_read");
      dates.push(...(data as UserRow[]).map((row) => row.created_at));
    }
    return dates.sort((a, b) => timeOf(a) - timeOf(b));
  };
  return {
    name: (mine as UserRow).display_name,
    joined_at: (mine as UserRow).created_at,
    friendships: await datesOf("friendships", ["user_low", "user_high"]),
    requests: await datesOf("friend_requests", ["from_id"]),
    prayer_requests: await readPrayerRequests(admin, userId),
    prayed: (await readAll(admin, "prayer_responses", userId, ["day", "request_id"], "day")).map((row) => row.day),
    shares: await readShares(admin, userId),
    hearts: (await readAll(admin, "friend_share_hearts", userId, ["created_at", "share_id"], "created_at"))
      .map((row) => row.created_at),
  };
}

// What friends did about the person's own rows, by the row it is about: one column of each (a day, a moment), in the order `order` gives.
// Who did it is not read; their id only keeps the order between two pages.
async function readAbout(
  admin: SupabaseClient,
  table: string,
  about: string,
  value: string,
  ids: string[],
  order: readonly string[],
): Promise<Map<unknown, unknown[]>> {
  const found = new Map<unknown, unknown[]>(ids.map((id) => [id, []]));
  for (let start = 0; start < ids.length; start += GROUP_PAGE_SIZE) {
    for (let from = 0;; from += ROW_PAGE_SIZE) {
      let query = admin.from(table).select<string, UserRow>(`${about}, ${value}`)
        .in(about, ids.slice(start, start + GROUP_PAGE_SIZE));
      for (const column of order) query = query.order(column, { ascending: true });
      const { data, error } = await query.range(from, from + ROW_PAGE_SIZE - 1);
      if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:export_read");
      for (const row of data as UserRow[]) found.get(row[about])?.push(row[value]);
      if (data.length < ROW_PAGE_SIZE) break;
    }
  }
  return found;
}

// What the person shared: never more than a few rows, because only the last three stay.
async function readShares(admin: SupabaseClient, userId: string): Promise<UserShare[]> {
  const mine = await readAll(
    admin,
    "friend_shares",
    userId,
    undefined,
    "id, book, chapter, first_verse, last_verse, plan_id, created_at",
  );
  const ids = mine.map((row) => String(row.id));
  const order = ["created_at", "share_id", "user_id"];
  const hearts = await readAbout(admin, "friend_share_hearts", "share_id", "created_at", ids, order);
  return mine.map(({ id, book, chapter, first_verse, last_verse, plan_id, created_at }) => ({
    book,
    chapter,
    first_verse,
    last_verse,
    plan_id,
    created_at,
    hearts: hearts.get(id) ?? [],
  }));
}

// What the person asked friends to pray for, one that reports took away as well: the words are theirs. Of the friends who prayed, the
// days alone are read.
async function readPrayerRequests(admin: SupabaseClient, userId: string): Promise<UserPrayerRequest[]> {
  const mine = await readAll(
    admin,
    "prayer_requests",
    userId,
    undefined,
    "id, words, created_at, answered_at, answer_line",
  );
  const ids = mine.map((row) => String(row.id));
  const order = ["day", "request_id", "user_id"];
  const days = await readAbout(admin, "prayer_responses", "request_id", "day", ids, order);
  return mine.map(({ id, words, created_at, answered_at, answer_line }) => ({
    words,
    created_at,
    answered_at,
    answer_line,
    days: days.get(id) ?? [],
  }));
}

const timeOf = (moment: unknown): number => Date.parse(String(moment)) || 0;

// A book's place in the Bible, 1 to 66; a book the list does not know comes after them all.
const bookPlace = (id: unknown): number => bookById(String(id))?.order ?? BSB_BOOKS.length + 1;

export async function collectUserData(admin: SupabaseClient, userId: string): Promise<UserData> {
  const { data: profile, error } = await admin.from("users_profile").select("*").eq("id", userId).maybeSingle();
  if (error) throw new AppError("INTERNAL", "db:export_read");
  const entries = await readAll(admin, "journal_entries", userId);
  const affirmations = await readAll(admin, "daily_affirmations", userId);
  const conversations = await readAll(admin, "scholar_conversations", userId);
  const messages = await readAll(admin, "scholar_messages", userId);
  const journeys = await readAll(admin, "reading_journeys", userId);
  const ticks = await readAll(admin, "reading_progress", userId, ["journey_id", "day", "position"]);
  const planBookmarks = await readAll(admin, "plan_bookmarks", userId, ["created_at", "plan_id"]);
  const marks = await readAll(
    admin,
    "bible_marks",
    userId,
    ["book", "chapter", "verse"],
    "book, chapter, verse, color, saved_at",
  );
  const days = await readAll(admin, "bible_days", userId, ["day"], "day");
  const memberships = await readAll(admin, "reading_group_members", userId, ["joined_at", "group_id"]);
  // The posts that wait are read first: one the leader approves between the two reads is then in both, and is kept once.
  const waiting = await readAll(admin, "reading_group_waiting_posts", userId, undefined, WAITING_POST_COLUMNS);
  const shown = await readAll(admin, "reading_group_posts", userId);
  const shownIds = new Set(shown.map((row) => row.id));
  const held = waiting.filter((row) => !shownIds.has(row.id)).map((
    { id, group_id, user_id, day, parent_id, body, created_at },
  ): UserRow => ({ id, group_id, user_id, day, parent_id, body, created_at, hidden_at: null }));
  const posts = [...shown, ...held].sort((a, b) => timeOf(a.created_at) - timeOf(b.created_at));
  const sent = await readEncouragements(admin, userId, "sender_id");
  const received = await readEncouragements(admin, userId, "recipient_id");
  const groups = new Map(
    (await readGroups(admin, memberships.map((row) => String(row.group_id)))).map((row) => [row.id, row]),
  );
  const requests = await readAll(admin, "reading_group_requests", userId, undefined, "group_id, created_at, decision");
  const askedGroups = await readGroups(admin, [...new Set(requests.map((row) => String(row.group_id)))], "id, name");
  const asked = new Map(askedGroups.map((row) => [row.id, row.name]));
  const friends = await readFriends(admin, userId);

  const byEntry = new Map<unknown, UserRow[]>();
  for (const row of affirmations) {
    const list = byEntry.get(row.entry_id) ?? [];
    list.push(row);
    byEntry.set(row.entry_id, list);
  }
  const slot = (row: UserRow) => SLOT_ORDER.indexOf(String(row.time_slot));
  const byConversation = new Map<unknown, UserRow[]>();
  for (const row of messages) {
    const list = byConversation.get(row.conversation_id) ?? [];
    list.push(row);
    byConversation.set(row.conversation_id, list);
  }
  const byJourney = new Map<unknown, UserRow[]>();
  for (const row of ticks) {
    const list = byJourney.get(row.journey_id) ?? [];
    list.push(row);
    byJourney.set(row.journey_id, list);
  }
  const byGroup = new Map<unknown, UserRow[]>();
  for (const row of posts) {
    const list = byGroup.get(row.group_id) ?? [];
    list.push(row);
    byGroup.set(row.group_id, list);
  }
  const encouragementsByGroup = new Map<unknown, UserEncouragement[]>();
  for (const [direction, rows] of [["sent", sent], ["received", received]] as const) {
    for (const row of rows) {
      const list = encouragementsByGroup.get(row.group_id) ?? [];
      list.push({ direction, line: row.line, sent_at: row.sent_at });
      encouragementsByGroup.set(row.group_id, list);
    }
  }
  for (const list of encouragementsByGroup.values()) list.sort((a, b) => timeOf(a.sent_at) - timeOf(b.sent_at));
  return {
    profile: (profile as UserRow | null) ?? null,
    entries: entries.map((entry) => ({
      ...entry,
      affirmations: (byEntry.get(entry.id) ?? []).sort((a, b) => slot(a) - slot(b)),
    })),
    // The messages were read oldest first, so each conversation's list is in the order they were sent.
    conversations: conversations.map((row) => ({ ...row, messages: byConversation.get(row.id) ?? [] })),
    // The ticks were read by day and position, so each plan's list is in the order of its readings.
    readingPlans: journeys.map((row) => ({ ...row, ticks: byJourney.get(row.id) ?? [] })),
    planBookmarks,
    // The memberships were read by the day they began, and the posts oldest first. A group deleted between the reads took its
    // membership and the posts in it with it.
    readingGroups: memberships.flatMap(({ group_id, ...own }) => {
      const group = groups.get(group_id);
      if (group === undefined) return [];
      const leader = group.leader_id === userId;
      return [{
        group_id,
        name: group.name,
        plan_id: group.plan_id,
        starts_on: group.starts_on,
        leader,
        description: leader ? group.description ?? null : null,
        ...own,
        posts: byGroup.get(group_id) ?? [],
        encouragements: encouragementsByGroup.get(group_id) ?? [],
      }];
    }),
    // Read oldest first. A group deleted between the reads took its requests with it.
    groupRequests: requests.flatMap(({ group_id, created_at, decision }) =>
      asked.has(group_id) ? [{ group: asked.get(group_id), created_at, decision }] : []
    ),
    // The marks were read by book, chapter and verse, so each book's are in order; the books themselves came in the alphabet's
    // order, which has 1 John before Genesis.
    bibleMarks: marks.sort((a, b) => bookPlace(a.book) - bookPlace(b.book)),
    friends,
    bibleDays: days.map((row) => String(row.day)),
  };
}
