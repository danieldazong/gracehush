import type { SupabaseClient } from "@supabase/supabase-js";

import { getClerkPicture, readClerkSecret } from "../_shared/account/clerk.ts";
import { createAdmin } from "../_shared/admin.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { AppError } from "../_shared/errors.ts";
import { FRIENDS, friendsEnabled, REQUEST_MS } from "../_shared/friends/constants.ts";
import { type FriendPush, pushToFriend } from "../_shared/friends/push.ts";
import { makeInviteCode, normalizeCode } from "../_shared/groups/code.ts";
import {
  type Body,
  type GroupContext,
  readGroupBody,
  screenAndCheck,
  serveGroupRequest,
  textField,
  timedDb,
  userIdField,
} from "../_shared/groups/request.ts";
import { ok, pictureOrNone, word } from "../_shared/groups/rpc.ts";
import { windowStart } from "../_shared/groups/store.ts";
import { type GroupAction, type ReportOutcome, shortHash } from "../_shared/log.ts";
import { behindTheAnswer } from "../_shared/push/behind.ts";
import type { FriendPreviewState, FriendReportReason } from "../process-entry/contracts.ts";
import { type FriendRpc, refusalFor } from "./words.ts";

// friends (prompt 55): the people someone prays and reads with. POST only, the verified Clerk user, the groups' own door, body and
// log line. Every action but `status` first passes the switch (FRIENDS_OFF), then the bar (BARRED): a person barred from the groups
// is out of Friends too, whichever path barred them.
//
// Two people are friends when one asks and the other says yes. Whom a person may ask, the limits, the 30 days, what a block, a
// bar or a report ends and what reports lead to are the database's (the migration's functions, one word each), with both people's
// rows locked: this function reads, checks a name's words, and turns a word into an answer. The app reads nothing of friends any
// other way: the four tables are closed to it.
//
// A name for friends passes the two checks every group's words pass (_shared/groups/request.ts): a heavy one answers
// { heavy, helpKind } to its writer alone and is kept nowhere; a refused one is kept nowhere either. Nothing here says that a person
// was blocked, barred, reported, removed or passed over: a code a block closes is a code nobody has, "Not now" is still "asked", and
// remove, block and report answer the same whatever was found. The log holds the action and a report's one word, never a name, a
// code or an id.
//
// Being in Friends means having a row in friend_profiles. `leave` deletes it, and with it (on delete cascade) every friendship and
// every request the person sent; the requests sent to them go first.

const ACTIONS: readonly GroupAction[] = [
  "status",
  "home",
  "set-profile",
  "refresh-picture",
  "new-code",
  "preview",
  "ask",
  "answer",
  "remove",
  "block",
  "report",
  "set-notifications",
  "leave",
];
const REPORT_REASONS: readonly FriendReportReason[] = ["unkind", "inappropriate", "spam"];
// The words report_friend answers; any other is an error of ours.
const REPORT_OUTCOMES: readonly ReportOutcome[] = ["invalid", "already", "noted", "closed", "barred"];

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
  const { data, error } = await timedDb(context, () => admin.rpc("friends_home", { p_user: me }));
  if (error || typeof data !== "object" || data === null) throw new AppError("INTERNAL", "db:friends_home");
  return ok(data);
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
  const answer = await screenAndCheck(context, displayName);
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

// A new code: the old one, and every link that carries it, stops working at once.
async function newCode(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  makeCode: () => string,
): Promise<Response> {
  await refuseClosed(admin, context, me);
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
// barred person (whose row is gone) all answer INVITE_INVALID, with one reason in the log too.
async function preview(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const code = codeField(body);
  await refuseClosed(admin, context, me);
  const theirs = await readProfile(admin, context, "code", code);
  if (theirs === null) throw new AppError("INVITE_INVALID", "code");
  const { user_id: other, display_name: displayName, picture_url: pictureUrl } = theirs;
  let state: FriendPreviewState = "self";
  if (other !== me) {
    if (await blockedEitherWay(admin, context, me, other)) throw new AppError("INVITE_INVALID", "code");
    state = await areFriends(admin, context, me, other)
      ? "friends"
      : await hasAsked(admin, context, me, other)
      ? "waiting"
      : "none";
  }
  return ok({ displayName, pictureUrl, state });
}

const pushLater = (admin: SupabaseClient, context: GroupContext, push: FriendPush) =>
  behindTheAnswer(context, () => pushToFriend(admin, push));

async function ask(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  if ((body.code === undefined) === (body.userId === undefined)) throw new AppError("INVALID_REQUEST", "ask_shape");
  const code = body.code === undefined ? null : codeField(body);
  const member = body.userId === undefined ? null : userIdField(body, "userId");
  await refuseClosed(admin, context, me);
  // Whom the push goes to; ask_friend looks the code up again itself, with the two rows locked.
  const to = member ?? (await readProfile(admin, context, "code", code as string))?.user_id ?? null;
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
  const said = await word(admin, context, "report_friend", { p_user: me, p_reported: other, p_reason: reason });
  const outcome = REPORT_OUTCOMES.find((known) => known === said);
  if (outcome === undefined) throw new AppError("INTERNAL", "rpc:report_friend:unknown");
  context.reportOutcome = outcome;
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
