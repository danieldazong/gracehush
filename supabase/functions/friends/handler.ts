import type { SupabaseClient } from "@supabase/supabase-js";

import { getClerkPicture, readClerkSecret } from "../_shared/account/clerk.ts";
import { createAdmin } from "../_shared/admin.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { bookById, type UsfmBookId } from "../_shared/bible/books.ts";
import { AppError } from "../_shared/errors.ts";
import { FRIENDS, friendsEnabled, LINK_MS, PRAYERS, REQUEST_MS } from "../_shared/friends/constants.ts";
import { type FriendPush, pushToFriends } from "../_shared/friends/push.ts";
import { makeInviteCode, normalizeCode } from "../_shared/groups/code.ts";
import { hasLink } from "../_shared/groups/links.ts";
import {
  type Body,
  type GroupContext,
  readGroupBody,
  screenAndCheck,
  screenNames,
  serveGroupRequest,
  textField,
  timedDb,
  todayField,
  userIdField,
  uuidField,
} from "../_shared/groups/request.ts";
import { ok, pictureOrNone, word } from "../_shared/groups/rpc.ts";
import { windowStart } from "../_shared/groups/store.ts";
import { type GroupAction, type ReportOutcome, shortHash } from "../_shared/log.ts";
import { planInfo } from "../_shared/plans/catalog.ts";
import { behindTheAnswer } from "../_shared/push/behind.ts";
import type {
  FriendPreviewState,
  FriendReportReason,
  FriendShare,
  GroupReportReason,
  SharedVerse,
} from "../process-entry/contracts.ts";
import { isDeathPassage } from "../process-entry/heavy.ts";
import { type FriendRpc, refusalFor } from "./words.ts";

// friends (prompt 55): the people someone prays and reads with. POST only, the verified Clerk user, the groups' own door, body and
// log line. Every action but `status` first passes the switch (FRIENDS_OFF), then the bar (BARRED): a person barred from the groups
// is out of Friends too, whichever path barred them.
//
// Two people are friends when one asks and the other says yes. Sending a link (`invite-link`, 2026-12-31) is the sender's yes: the first
// person who accepts it, by `ask` with its code, is their friend at once, and for anyone else a used link is a code nobody has. Whom a person may ask, the limits, the 30 days, what a block, a
// bar or a report ends and what reports lead to are the database's (the migration's functions, one word each), with both people's
// rows locked: this function reads, checks a name's words, and turns a word into an answer. The app reads nothing of friends any
// other way: the tables are closed to it.
//
// A name for friends passes the two checks every group's words pass (_shared/groups/request.ts): a heavy one answers
// { heavy, helpKind } to its writer alone and is kept nowhere; a refused one is kept nowhere either. Nothing here says that a person
// was blocked, barred, reported, removed or passed over: a code a block closes is a code nobody has, "Not now" is still "asked", and
// remove, block and report answer the same whatever was found. The log holds the action and a report's one word, never a name, a
// code or an id.
//
// Being in Friends means having a row in friend_profiles. `leave` deletes it, and with it (on delete cascade) every friendship and
// every request the person sent; the requests sent to them go first.
//
// Prayer requests (prompt 56). What someone asks prayer for, and the line of an answer, go a group post's way, in its order: the
// fields; the switch and the bar; what the action needs (a friend to share with; a request of one's own); **the screening, before
// anything else is decided about the words**; then the links rule and, for a request, the day's limit; then the kindness check; and
// only then is anything written and anyone told. So nothing heavy reaches the database, is counted, or meets another check. Who sees a
// request, once a day for a prayer, and what reports lead to are the database's, by one rule. A prayer is told to the one who asked;
// nobody else learns who prayed.
//
// What friends share (prompt 57) is a place in the Bible or a plan of the catalog, and never words: a body that holds anything else is
// refused before anything is asked, so nothing a person wrote can reach their friends this way without being screened. That three stay at a
// time, for 30 days, and who learns of a heart are the database's. Nothing is told to anyone: the bell is read with the rest (`home`),
// from what is there already, and only the time of the newest line seen is kept.

const ACTIONS: readonly GroupAction[] = [
  "status",
  "home",
  "set-profile",
  "refresh-picture",
  "new-code",
  "invite-link",
  "preview",
  "ask",
  "answer",
  "remove",
  "block",
  "report",
  "set-notifications",
  "leave",
  "share-request",
  "pray",
  "answer-request",
  "remove-request",
  "report-request",
  "share",
  "remove-share",
  "heart",
  "see-inbox",
];
const REPORT_REASONS: readonly FriendReportReason[] = ["unkind", "inappropriate", "spam"];
// A request may also worry a friend: care for the person, which hides nothing and counts for nothing.
const PRAYER_REASONS: readonly GroupReportReason[] = [...REPORT_REASONS, "worried"];
// The words report_friend and report_prayer_request answer; any other is an error of ours.
const REPORT_OUTCOMES: readonly ReportOutcome[] = ["invalid", "already", "noted", "closed", "barred", "removed"];

type Profile = { user_id: string; display_name: string; picture_url: string | null };

type Deps = { makeCode: () => string };

// ---- reads ------------------------------------------------------------------------------------------------------------
async function refuseClosed(admin: SupabaseClient, context: GroupContext, me: string): Promise<void> {
  if (!friendsEnabled()) throw new AppError("FRIENDS_OFF", "friends_off");
  const { data, error } = await timedDb(
    context,
    () => admin.from("users_profile").select("groups_barred_at").eq("id", me).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_profile");
  if ((data as { groups_barred_at?: string | null } | null)?.groups_barred_at) throw new AppError("BARRED", "barred");
}

async function readProfile(
  admin: SupabaseClient,
  context: GroupContext,
  column: "user_id" | "code",
  value: string,
): Promise<Profile | null> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("friend_profiles").select("user_id, display_name, picture_url").eq(column, value).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_friend_profile");
  return (data as Profile | null) ?? null;
}

// Whose code it is. A link's comes first, while its 30 days last: `link` says that it is one, and whether somebody accepted it.
type Found = { person: Profile; link: { used: boolean } | null };
async function readCode(admin: SupabaseClient, context: GroupContext, code: string): Promise<Found | null> {
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("friend_links").select("user_id, used_by").eq("code", code)
        .gt("created_at", windowStart(LINK_MS)).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_friend_link");
  const link = data as { user_id: string; used_by: string | null } | null;
  const person = link === null
    ? await readProfile(admin, context, "code", code)
    : await readProfile(admin, context, "user_id", link.user_id);
  return person === null ? null : { person, link: link === null ? null : { used: link.used_by !== null } };
}

// A friendship is one row, the two ids in byte order; a Clerk id is ASCII, so the comparison here is the database's.
const pairOf = (a: string, b: string): { user_low: string; user_high: string } =>
  a < b ? { user_low: a, user_high: b } : { user_low: b, user_high: a };

async function areFriends(admin: SupabaseClient, context: GroupContext, a: string, b: string): Promise<boolean> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("friendships").select("user_low").match(pairOf(a, b)).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_friendship");
  return data !== null;
}

// Whether `from` asked `to` and the request still stands (passed over or not).
async function hasAsked(admin: SupabaseClient, context: GroupContext, from: string, to: string): Promise<boolean> {
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("friend_requests").select("from_id").eq("from_id", from).eq("to_id", to)
        .gt("created_at", windowStart(REQUEST_MS)).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_friend_request");
  return data !== null;
}

async function blockedEitherWay(admin: SupabaseClient, context: GroupContext, a: string, b: string): Promise<boolean> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("user_blocks").select("blocker_id, blocked_id").in("blocker_id", [a, b]).in("blocked_id", [a, b]),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:read_blocks");
  return data.length > 0;
}

function codeField(body: Body): string {
  const code = normalizeCode(body.code);
  if (code === null) throw new AppError("INVITE_INVALID", "code");
  return code;
}

// ---- status and the Friends view ------------------------------------------------------------------------------------------
// The phone asks this before it shows anything of Friends. Off, it says so and reads nothing.
async function status(admin: SupabaseClient, context: GroupContext, me: string): Promise<Response> {
  if (!friendsEnabled()) return ok({ enabled: false, joined: false, waiting: 0 });
  const mine = await readProfile(admin, context, "user_id", me);
  const { count, error } = await timedDb(
    context,
    () =>
      admin.from("friend_requests").select("from_id", { count: "exact", head: true }).eq("to_id", me)
        .is("passed_at", null).gt("created_at", windowStart(REQUEST_MS)),
  );
  if (error || typeof count !== "number") throw new AppError("INTERNAL", "db:count_friend_requests");
  return ok({ enabled: true, joined: mine !== null, waiting: count });
}

async function home(admin: SupabaseClient, context: GroupContext, me: string): Promise<Response> {
  await refuseClosed(admin, context, me);
  const read = async (name: "friends_home" | "friend_prayers" | "friend_feed" | "friend_inbox") => {
    const { data, error } = await admin.rpc(name, { p_user: me });
    if (error || typeof data !== "object" || data === null) throw new AppError("INTERNAL", `db:${name}`);
    return data;
  };
  const [friends, prayers, feed, inbox] = await timedDb(
    context,
    () => Promise.all([read("friends_home"), read("friend_prayers"), read("friend_feed"), read("friend_inbox")]),
  );
  return ok({ ...friends, prayers, shares: (feed as SharedRow[]).map(shareOf), inbox });
}

type SharedRow = Omit<FriendShare, "verse" | "referenceOnly"> & (SharedVerse | Record<keyof SharedVerse, null>);

// One share as the app reads it. A few places are marked to show their reference alone (heavy.ts, DEATH_PASSAGES).
function shareOf(row: SharedRow): FriendShare {
  const { shareId, userId, planId, sharedAt, hearted, hearts } = row;
  const verse = row.book === null ? null : { book: row.book, chapter: row.chapter, first: row.first, last: row.last };
  const referenceOnly = verse !== null &&
    isDeathPassage({
      bookId: verse.book as UsfmBookId,
      chapter: verse.chapter,
      verseStart: verse.first,
      verseEnd: verse.last,
    });
  return { shareId, userId, verse, planId, sharedAt, hearted, hearts, referenceOnly };
}

// ---- the person's own row -------------------------------------------------------------------------------------------------
// The name friends see. The same name as now is already checked and answered at once. The first one makes the row, with a code and
// the picture from Clerk; a later one changes the name alone.
async function setProfile(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  body: Body,
  makeCode: () => string,
): Promise<Response> {
  const displayName = textField(body, "displayName", FRIENDS.nameMax);
  await refuseClosed(admin, context, me);
  let mine = await readProfile(admin, context, "user_id", me);
  if (mine?.display_name === displayName) return ok({ ok: true });
  const answer = await screenNames(context, { person: displayName });
  if (answer !== null) return ok(answer);

  if (mine === null) {
    const pictureUrl = await pictureOrNone(me);
    for (let draw = 1; mine === null; draw += 1) {
      const { error } = await timedDb(
        context,
        () =>
          admin.from("friend_profiles").insert({
            user_id: me,
            display_name: displayName,
            picture_url: pictureUrl,
            code: makeCode(),
          }),
      );
      if (!error) return ok({ ok: true });
      // Another person's code, drawn again; or a second tap made the row meanwhile, whose name is then set below.
      if (error.code !== "23505" || draw >= FRIENDS.codeDraws) {
        throw new AppError("INTERNAL", "db:insert_friend_profile");
      }
      mine = await readProfile(admin, context, "user_id", me);
    }
  }
  const { error } = await timedDb(
    context,
    () => admin.from("friend_profiles").update({ display_name: displayName }).eq("user_id", me),
  );
  if (error) throw new AppError("INTERNAL", "db:set_friend_name");
  return ok({ ok: true });
}

// The person's picture, read again from Clerk. Clerk that cannot be read changes nothing.
async function refreshPicture(admin: SupabaseClient, context: GroupContext, me: string): Promise<Response> {
  await refuseClosed(admin, context, me);
  const clerk = readClerkSecret((name) => Deno.env.get(name));
  if (!clerk.ok) throw new AppError("INTERNAL", clerk.reason);
  const picture = await getClerkPicture(clerk.secretKey, me);
  if (!picture.ok) throw new AppError("INTERNAL", `clerk:${picture.reason}`);
  const { error } = await timedDb(
    context,
    () => admin.from("friend_profiles").update({ picture_url: picture.url }).eq("user_id", me),
  );
  if (error) throw new AppError("INTERNAL", "db:set_friend_picture");
  return ok({ pictureUrl: picture.url });
}

// A new code: the old one, and every link the person sent that nobody has accepted, stops working at once.
async function newCode(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  makeCode: () => string,
): Promise<Response> {
  await refuseClosed(admin, context, me);
  const { error: linksError } = await timedDb(
    context,
    () => admin.from("friend_links").delete().eq("user_id", me).is("used_by", null),
  );
  if (linksError) throw new AppError("INTERNAL", "db:end_friend_links");
  for (let draw = 1;; draw += 1) {
    const code = makeCode();
    const { data, error } = await timedDb(
      context,
      () => admin.from("friend_profiles").update({ code }).eq("user_id", me).select("user_id"),
    );
    if (error?.code === "23505" && draw < FRIENDS.codeDraws) continue;
    if (error) throw new AppError("INTERNAL", "db:new_friend_code");
    if (!Array.isArray(data) || data.length === 0) throw new AppError("NOT_FOUND", "not_in_friends");
    return ok({ code });
  }
}

// A link of its own for each share. Its code is drawn here, and again when another holds it.
async function inviteLink(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  makeCode: () => string,
): Promise<Response> {
  await refuseClosed(admin, context, me);
  for (let draw = 1;; draw += 1) {
    const code = makeCode();
    const said = await word(admin, context, "make_friend_link", { p_user: me, p_code: code });
    if (said === "made") return ok({ code });
    if (said !== "code_taken" || draw >= FRIENDS.codeDraws) throw refusalFor("invite-link", said);
  }
}

async function setNotifications(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  body: Body,
): Promise<Response> {
  const on = body.on;
  if (typeof on !== "boolean") throw new AppError("INVALID_REQUEST", "on");
  await refuseClosed(admin, context, me);
  const { error } = await timedDb(
    context,
    () => admin.from("friend_profiles").update({ notifications_on: on }).eq("user_id", me),
  );
  if (error) throw new AppError("INTERNAL", "db:set_friend_notifications");
  return ok({ ok: true });
}

async function leave(admin: SupabaseClient, context: GroupContext, me: string): Promise<Response> {
  await refuseClosed(admin, context, me);
  const { error } = await timedDb(context, () => admin.from("friend_requests").delete().eq("to_id", me));
  if (error) throw new AppError("INTERNAL", "db:leave_friend_requests");
  const { error: rowError } = await timedDb(context, () => admin.from("friend_profiles").delete().eq("user_id", me));
  if (rowError) throw new AppError("INTERNAL", "db:leave_friends");
  return ok({ ok: true });
}

// ---- asking and answering ---------------------------------------------------------------------------------------------------
// Whose code it is, before asking: their name and picture, and what is between the two. A code nobody has, a block either way and a
// barred person (whose row is gone) all answer INVITE_INVALID, with one reason in the log too, and so does a link another person has
// accepted. `invited`: it is a link, so accepting it makes the two friends, whatever this person had asked before.
async function preview(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const code = codeField(body);
  await refuseClosed(admin, context, me);
  const found = await readCode(admin, context, code);
  if (found === null) throw new AppError("INVITE_INVALID", "code");
  const { link, person: { user_id: other, display_name: displayName, picture_url: pictureUrl } } = found;
  let state: FriendPreviewState = "self";
  if (other !== me) {
    if (await blockedEitherWay(admin, context, me, other)) throw new AppError("INVITE_INVALID", "code");
    state = await areFriends(admin, context, me, other)
      ? "friends"
      : link === null && await hasAsked(admin, context, me, other)
      ? "waiting"
      : "none";
    if (link?.used && state === "none") throw new AppError("INVITE_INVALID", "code");
  }
  return ok({ displayName, pictureUrl, state, invited: link !== null });
}

const pushLater = (admin: SupabaseClient, context: GroupContext, push: FriendPush) =>
  behindTheAnswer(context, () => pushToFriends(admin, push));

async function ask(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  if ((body.code === undefined) === (body.userId === undefined)) throw new AppError("INVALID_REQUEST", "ask_shape");
  const code = body.code === undefined ? null : codeField(body);
  const member = body.userId === undefined ? null : userIdField(body, "userId");
  await refuseClosed(admin, context, me);
  // Whom the push goes to; ask_friend looks the code up again itself, with the two rows locked.
  const to = member ?? (await readCode(admin, context, code as string))?.person.user_id ?? null;
  if (to === null) throw new AppError("INVITE_INVALID", "code");
  const said = await word(admin, context, "ask_friend", { p_user: me, p_code: code, p_to: member });
  switch (said) {
    case "asked":
      pushLater(admin, context, { kind: "friend_request", from: me, to });
      return ok({ state: "asked" });
    case "waiting":
      return ok({ state: "asked" });
    case "made":
      pushLater(admin, context, { kind: "friend_accepted", from: me, to });
      return ok({ state: "friends", made: true });
    case "friends":
      return ok({ state: "friends", made: false });
    default: {
      const rpc: FriendRpc = code === null ? "ask-member" : "ask-code";
      throw refusalFor(rpc, said);
    }
  }
}

async function answer(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const from = userIdField(body, "userId");
  const accept = body.accept;
  if (typeof accept !== "boolean") throw new AppError("INVALID_REQUEST", "accept");
  await refuseClosed(admin, context, me);
  const said = await word(admin, context, "answer_friend_request", {
    p_user: me,
    p_from: from,
    p_accept: accept,
  });
  switch (said) {
    case "made":
      pushLater(admin, context, { kind: "friend_accepted", from: me, to: from });
      return ok({ state: "friends", made: true });
    case "friends":
      return ok({ state: "friends", made: false });
    case "passed":
      return ok({ state: "passed" });
    default:
      throw refusalFor("answer", said);
  }
}

// ---- ending it --------------------------------------------------------------------------------------------------------------
async function remove(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const other = userIdField(body, "userId");
  await refuseClosed(admin, context, me);
  const { error } = await timedDb(context, () => admin.from("friendships").delete().match(pairOf(me, other)));
  if (error) throw new AppError("INTERNAL", "db:remove_friend");
  return ok({ ok: true });
}

// A friend, or a person who asked, kept with the name they have among friends. The migration's trigger ends the friendship and every
// request between the two; Profile's "Blocked people" undoes the block, never what it ended. Anyone else is left as they are.
async function block(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const other = userIdField(body, "userId");
  if (other === me) throw new AppError("INVALID_REQUEST", "block_self");
  await refuseClosed(admin, context, me);
  if (await areFriends(admin, context, me, other) || await hasAsked(admin, context, other, me)) {
    const theirs = await readProfile(admin, context, "user_id", other);
    if (theirs !== null) {
      const { error } = await timedDb(
        context,
        () =>
          admin.from("user_blocks").upsert(
            { blocker_id: me, blocked_id: other, blocked_name: theirs.display_name },
            { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true },
          ),
      );
      if (error) throw new AppError("INTERNAL", "db:insert_block");
    }
  }
  return ok({ ok: true });
}

async function report(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const other = userIdField(body, "userId");
  const reason = REPORT_REASONS.find((known) => known === body.reason);
  if (reason === undefined) throw new AppError("INVALID_REQUEST", "reason");
  if (other === me) throw new AppError("INVALID_REQUEST", "report_self");
  await refuseClosed(admin, context, me);
  keepOutcome(
    context,
    await word(admin, context, "report_friend", { p_user: me, p_reported: other, p_reason: reason }),
  );
  return ok({ ok: true });
}

// What the database did with a report goes in the log line, and nowhere else.
function keepOutcome(context: GroupContext, said: string): void {
  const outcome = REPORT_OUTCOMES.find((known) => known === said);
  if (outcome === undefined) throw new AppError("INTERNAL", "rpc:report:unknown");
  context.reportOutcome = outcome;
}

// ---- prayer requests ----------------------------------------------------------------------------------------------------------
// The friends chosen, or null for all of them.
function friendsField(body: Body): string[] | null {
  const given = body.friends;
  if (given === undefined) return null;
  if (!Array.isArray(given) || given.length === 0 || given.length > FRIENDS.friends) {
    throw new AppError("INVALID_REQUEST", "friends");
  }
  return given.map((friend) => userIdField({ friend }, "friend"));
}

// Whether the person has a friend among the chosen (null: any friend at all). A pair is one row, so each side is asked.
async function hasFriendAmong(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  chosen: string[] | null,
): Promise<boolean> {
  const side = (mine: "user_low" | "user_high", theirs: "user_low" | "user_high") => {
    const query = admin.from("friendships").select("asked_by").eq(mine, me);
    return (chosen === null ? query : query.in(theirs, chosen)).limit(1);
  };
  const sides = await timedDb(
    context,
    () => Promise.all([side("user_low", "user_high"), side("user_high", "user_low")]),
  );
  return sides.some(({ data, error }) => {
    if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:read_friendships");
    return data.length > 0;
  });
}

type OwnRequest = { answered_at: string | null; hidden_at: string | null };

async function readOwnRequest(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  requestId: string,
): Promise<OwnRequest | null> {
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("prayer_requests").select("answered_at, hidden_at").eq("id", requestId).eq("user_id", me)
        .maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_prayer_request");
  return data as OwnRequest | null;
}

// The day's limit, between the screening and the kindness check: share_prayer_request holds it again, with the person's row locked.
async function refuseSharedToday(admin: SupabaseClient, context: GroupContext, me: string): Promise<void> {
  const { count, error } = await timedDb(
    context,
    () =>
      admin.from("prayer_requests").select("id", { count: "exact", head: true }).eq("user_id", me)
        .gt("created_at", windowStart(PRAYERS.dayMs)),
  );
  if (error || typeof count !== "number") throw new AppError("INTERNAL", "db:count_prayer_requests");
  if (count >= PRAYERS.perDay) throw new AppError("RATE_LIMITED", "prayer_requests");
}

async function shareRequest(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const requestId = uuidField(body, "requestId");
  const words = textField(body, "words", PRAYERS.wordsMax, PRAYERS.wordsMin);
  const friends = friendsField(body);
  await refuseClosed(admin, context, me);
  // Sent again because its answer was lost on the way: it was checked and shared then.
  if (await readOwnRequest(admin, context, me, requestId) !== null) return ok({ ok: true });
  if (!(await hasFriendAmong(admin, context, me, friends))) throw new AppError("NOT_FOUND", "no_friend");

  const answer = await screenAndCheck(context, words, async () => {
    if (hasLink(words)) throw new AppError("LINK", "link");
    await refuseSharedToday(admin, context, me);
  });
  if (answer !== null) return ok(answer);

  const said = await word(admin, context, "share_prayer_request", {
    p_user: me,
    p_request: requestId,
    p_words: words,
    p_friends: friends,
  });
  if (said !== "shared" && said !== "already") throw refusalFor("share-request", said);
  if (said === "shared") pushLater(admin, context, { kind: "prayer_request", from: me, requestId });
  return ok({ ok: true });
}

async function pray(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const requestId = uuidField(body, "requestId");
  const today = todayField(body);
  await refuseClosed(admin, context, me);
  const said = await word(admin, context, "pray_for_request", { p_user: me, p_request: requestId, p_day: today });
  if (said !== "told" && said !== "kept" && said !== "already") throw refusalFor("pray", said);
  if (said === "told") pushLater(admin, context, { kind: "prayer_prayed", from: me, requestId });
  return ok({ ok: true });
}

// Answered, with a line if they like. Without one nothing is checked, because nothing is written but the time. A line that is heavy
// or refused leaves the request as it was.
async function answerRequest(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const requestId = uuidField(body, "requestId");
  const line = body.line === undefined || body.line === null ? null : textField(body, "line", PRAYERS.lineMax);
  await refuseClosed(admin, context, me);
  const mine = await readOwnRequest(admin, context, me, requestId);
  if (mine === null || mine.hidden_at !== null) throw new AppError("NOT_FOUND", "no_request");
  if (mine.answered_at !== null) return ok({ ok: true });
  if (line !== null) {
    const answer = await screenAndCheck(context, line, () => {
      if (hasLink(line)) throw new AppError("LINK", "link");
      return Promise.resolve();
    });
    if (answer !== null) return ok(answer);
  }
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("prayer_requests").update({ answered_at: new Date().toISOString(), answer_line: line })
        .eq("id", requestId).eq("user_id", me).is("answered_at", null).is("hidden_at", null).select("id"),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:answer_prayer_request");
  if (data.length === 0) throw new AppError("NOT_FOUND", "no_request");
  pushLater(admin, context, { kind: "prayer_answered", from: me, requestId });
  return ok({ ok: true });
}

async function removeRequest(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const requestId = uuidField(body, "requestId");
  await refuseClosed(admin, context, me);
  const { error } = await timedDb(
    context,
    () => admin.from("prayer_requests").delete().eq("id", requestId).eq("user_id", me),
  );
  if (error) throw new AppError("INTERNAL", "db:delete_prayer_request");
  return ok({ ok: true });
}

async function reportRequest(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const requestId = uuidField(body, "requestId");
  const reason = PRAYER_REASONS.find((known) => known === body.reason);
  if (reason === undefined) throw new AppError("INVALID_REQUEST", "reason");
  await refuseClosed(admin, context, me);
  keepOutcome(
    context,
    await word(admin, context, "report_prayer_request", { p_user: me, p_request: requestId, p_reason: reason }),
  );
  return ok({ ok: true });
}

// ---- what friends share, and the bell --------------------------------------------------------------------------------------------
// The longest chapter's last verse. Which verses a chapter has is the translation's to say: a friend's phone reads them.
const LAST_VERSE = 176;

const holdsOnly = (value: object, keys: string[]): boolean => Object.keys(value).every((key) => keys.includes(key));
const wholeUpTo = (value: unknown, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= max;

// A place in the Bible, or a plan of the catalog, as share_with_friends takes them. Anything beside the two is refused, words above all.
function sharedField(body: Body): Record<string, unknown> {
  const { verse, planId } = body;
  if ((verse === undefined) === (planId === undefined) || !holdsOnly(body, ["action", "verse", "planId"])) {
    throw new AppError("INVALID_REQUEST", "share_shape");
  }
  if (planId !== undefined) {
    if (typeof planId !== "string" || planInfo(planId) === null) throw new AppError("INVALID_REQUEST", "plan");
    return { p_book: null, p_chapter: null, p_first: null, p_last: null, p_plan: planId };
  }
  if (typeof verse !== "object" || verse === null || !holdsOnly(verse, ["book", "chapter", "first", "last"])) {
    throw new AppError("INVALID_REQUEST", "verse");
  }
  const { book: id, chapter, first, last } = verse as Body;
  const book = typeof id === "string" ? bookById(id) : null;
  if (
    book === null || !wholeUpTo(chapter, book.chapters) || !wholeUpTo(last, LAST_VERSE) || !wholeUpTo(first, last)
  ) {
    throw new AppError("INVALID_REQUEST", "verse");
  }
  return { p_book: book.id, p_chapter: chapter, p_first: first, p_last: last, p_plan: null };
}

async function share(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const what = sharedField(body);
  await refuseClosed(admin, context, me);
  const said = await word(admin, context, "share_with_friends", { p_user: me, ...what });
  if (said !== "shared") throw refusalFor("share", said);
  return ok({ ok: true });
}

async function removeShare(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const shareId = uuidField(body, "shareId");
  await refuseClosed(admin, context, me);
  const { error } = await timedDb(
    context,
    () => admin.from("friend_shares").delete().eq("id", shareId).eq("user_id", me),
  );
  if (error) throw new AppError("INTERNAL", "db:delete_share");
  return ok({ ok: true });
}

async function heart(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const shareId = uuidField(body, "shareId");
  const on = body.on;
  if (typeof on !== "boolean") throw new AppError("INVALID_REQUEST", "on");
  await refuseClosed(admin, context, me);
  const said = await word(admin, context, "heart_share", { p_user: me, p_share: shareId, p_on: on });
  if (said !== "ok") throw refusalFor("heart", said);
  return ok({ ok: true });
}

// A moment as the database writes one in an answer, to its last digit.
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|\+00:00)$/;

// The bell was opened: everything up to its newest line is seen. Only ever forward, and never later than now, so a line that comes next
// is new.
async function seeInbox(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const at = body.at;
  if (typeof at !== "string" || !MOMENT.test(at) || Number.isNaN(Date.parse(at))) {
    throw new AppError("INVALID_REQUEST", "at");
  }
  await refuseClosed(admin, context, me);
  const seen = Date.parse(at) > Date.now() ? new Date().toISOString() : at;
  const { error } = await timedDb(
    context,
    () => admin.from("friend_profiles").update({ inbox_seen_at: seen }).eq("user_id", me).lt("inbox_seen_at", seen),
  );
  if (error) throw new AppError("INTERNAL", "db:see_inbox");
  return ok({ ok: true });
}

async function run(req: Request, context: GroupContext, makeCode: () => string): Promise<Response> {
  if (req.method !== "POST") throw new AppError("METHOD_NOT_ALLOWED");
  const authStarted = Date.now();
  const user = await verifyClerkRequest(req, readAuthConfig()).finally(() => {
    context.authMs = Date.now() - authStarted;
  });
  const me = user.userId;
  context.userHash = await shortHash(me);
  const body = await readGroupBody(req);
  const action = ACTIONS.find((known) => known === body.action);
  if (action === undefined) throw new AppError("INVALID_REQUEST", "action");
  context.action = action;

  const admin = createAdmin();
  switch (action) {
    case "status":
      return await status(admin, context, me);
    case "home":
      return await home(admin, context, me);
    case "set-profile":
      return await setProfile(admin, context, me, body, makeCode);
    case "refresh-picture":
      return await refreshPicture(admin, context, me);
    case "new-code":
      return await newCode(admin, context, me, makeCode);
    case "invite-link":
      return await inviteLink(admin, context, me, makeCode);
    case "preview":
      return await preview(admin, context, me, body);
    case "ask":
      return await ask(admin, context, me, body);
    case "answer":
      return await answer(admin, context, me, body);
    case "remove":
      return await remove(admin, context, me, body);
    case "block":
      return await block(admin, context, me, body);
    case "report":
      return await report(admin, context, me, body);
    case "set-notifications":
      return await setNotifications(admin, context, me, body);
    case "leave":
      return await leave(admin, context, me);
    case "share-request":
      return await shareRequest(admin, context, me, body);
    case "pray":
      return await pray(admin, context, me, body);
    case "answer-request":
      return await answerRequest(admin, context, me, body);
    case "remove-request":
      return await removeRequest(admin, context, me, body);
    case "report-request":
      return await reportRequest(admin, context, me, body);
    case "share":
      return await share(admin, context, me, body);
    case "remove-share":
      return await removeShare(admin, context, me, body);
    case "heart":
      return await heart(admin, context, me, body);
    case "see-inbox":
      return await seeInbox(admin, context, me, body);
    default:
      throw new AppError("INVALID_REQUEST", "action");
  }
}

// The handler, with how it draws a code (the tests give it codes of their own).
export function makeHandler(deps: Partial<Deps> = {}): (req: Request) => Promise<Response> {
  const makeCode = deps.makeCode ?? (() => makeInviteCode());
  return (req) => serveGroupRequest(req, (request, context) => run(request, context, makeCode));
}

export const handle = makeHandler();
