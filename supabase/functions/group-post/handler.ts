import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdmin } from "../_shared/admin.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { AppError, jsonResponse } from "../_shared/errors.ts";
import { GROUP_LIMITS, GROUP_TEXT } from "../_shared/groups/constants.ts";
import { hasLink } from "../_shared/groups/links.ts";
import { pushBehind } from "../_shared/groups/push.ts";
import {
  type Body,
  type GroupContext,
  readGroupBody,
  screenAndCheck,
  serveGroupRequest,
  textField,
  timedDb,
  userIdField,
  uuidField,
} from "../_shared/groups/request.ts";
import {
  isCurrent,
  readGroup,
  readMembership,
  refuseClosed,
  refuseDiscoverableClosed,
  windowStart,
} from "../_shared/groups/store.ts";
import { type GroupAction, type ReportOutcome, shortHash } from "../_shared/log.ts";
import { planInfo } from "../_shared/plans/catalog.ts";
import type { GroupPost, GroupReportReason } from "../process-entry/contracts.ts";

// group-post (prompt 47): what members share, POST only, the Clerk token, the switch (GROUPS_OFF) and the bar (BARRED).
//
// `post`, in this order (Decision 8): the token; the body (1 to 1,000 characters, a day of the group's plan, a reply to a post of
// the same day that is not itself a reply); a current member; then the safety screening exactly as an entry's, before anything
// else is decided: a heavy post answers { heavy, helpKind } and is never saved or counted, and meets no links rule, limit or
// kindness check; a screening that gives no answer saves nothing. Then the links rule (LINK), the day's limit (RATE_LIMITED),
// the kindness check ({ refused }), and only then is the post saved. A saved reply is pushed to the writer of the post it
// answers, behind the answer (prompt 48, _shared/groups/push.ts): a heavy or refused reply is never saved, so it never reaches
// the push.
//
// Prompt 50c: a leader may choose to read posts before the group does (reading_groups.approve_posts). The checks above come first
// and do not change: only a post that passed them all can wait, so a leader never sees or learns of a heavy or refused one. A
// member's post then goes to reading_group_waiting_posts and the answer says so (`waiting: true` beside the post, which an older app
// shows as posted until its next refresh); the leader's own shows at once. `answer-post` is the leader's answer, decided by the
// database in one transaction (answer_waiting_post): an approved reply is pushed to the writer of the post it answers then, and
// a declined post is its writer's alone.
//
// `delete`: the person's own post, shown or waiting, or any post of a group they lead (its replies, hearts and reports go with
// it). `report`: answered by the database at once (report_in_group, prompt 50b: a post two people reported is hidden from
// everyone, a member two people reported is removed, a group three people reported is delisted), and the same answer whatever
// happened; since prompt 50 also about the group itself, from a member or from anyone who can find the group. `block`: kept with
// the name the other person has in the group; each one's posts are hidden from the other in every group (row level security).
// Unblocking is the app's own: it deletes its row of user_blocks.

const ACTIONS: readonly GroupAction[] = ["post", "answer-post", "delete", "report", "block"];
const REPORT_REASONS: readonly GroupReportReason[] = ["unkind", "inappropriate", "spam", "worried"];
// The words report_in_group answers (prompt 50b); any other is an error of ours.
const REPORT_OUTCOMES: readonly ReportOutcome[] = [
  "invalid",
  "already",
  "noted",
  "post_removed",
  "member_removed",
  "leader_struck",
  "group_delisted",
];
// The most days a plan has (the four-year plans); the group's own plan is checked after the membership.
const MAX_PLAN_DAYS = 1_460;

const POST_COLUMNS = "id, group_id, user_id, day, parent_id, body, created_at";

type PostRow = {
  id: string;
  group_id: string;
  user_id: string;
  day: number;
  parent_id: string | null;
  body: string;
  created_at: string;
  hidden_at?: string | null;
};

const ok = (body: unknown) => jsonResponse(200, body, corsHeaders);

function toGroupPost(row: PostRow): GroupPost {
  return {
    id: row.id,
    groupId: row.group_id,
    userId: row.user_id,
    day: row.day,
    parentId: row.parent_id ?? null,
    body: row.body,
    createdAt: row.created_at,
  };
}

async function readPost(admin: SupabaseClient, context: GroupContext, postId: string): Promise<PostRow | null> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_group_posts").select(`${POST_COLUMNS}, hidden_at`).eq("id", postId).maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_post");
  return (data as PostRow | null) ?? null;
}

// A post that waits for its group's leader (prompt 50c).
async function readWaiting(
  admin: SupabaseClient,
  context: GroupContext,
  postId: string,
): Promise<Pick<PostRow, "group_id" | "user_id" | "day" | "parent_id"> | null> {
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from("reading_group_waiting_posts").select("group_id, user_id, day, parent_id").eq("id", postId)
        .maybeSingle(),
  );
  if (error) throw new AppError("INTERNAL", "db:read_waiting");
  return data as Pick<PostRow, "group_id" | "user_id" | "day" | "parent_id"> | null;
}

// The current member's group, or NOT_MEMBER (never in it, gone from it, or a group that is no more).
async function memberGroup(admin: SupabaseClient, context: GroupContext, me: string, groupId: string) {
  if (!isCurrent(await readMembership(admin, context, groupId, me))) throw new AppError("NOT_MEMBER", "not_member");
  const group = await readGroup(admin, context, groupId);
  if (group === null) throw new AppError("NOT_MEMBER", "no_group");
  return group;
}

// The day's limit (Decision 17): posts, replies included, in the last 24 hours, in every group; the ones that wait for a leader
// or were declined count too (prompt 50c).
async function refusePostedToday(admin: SupabaseClient, context: GroupContext, me: string): Promise<void> {
  const since = windowStart(GROUP_LIMITS.windowMs);
  const countIn = (table: string) =>
    admin.from(table).select("id", { count: "exact", head: true }).eq("user_id", me).gte("created_at", since);
  const counts = await timedDb(
    context,
    () => Promise.all([countIn("reading_group_posts"), countIn("reading_group_waiting_posts")]),
  );
  let written = 0;
  for (const { count, error } of counts) {
    if (error || typeof count !== "number") throw new AppError("INTERNAL", "db:count_posts");
    written += count;
  }
  if (written >= GROUP_LIMITS.postsPerDay) throw new AppError("RATE_LIMITED", "posts");
}

async function post(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const day = body.day;
  if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > MAX_PLAN_DAYS) {
    throw new AppError("INVALID_REQUEST", "day");
  }
  const words = textField(body, "body", GROUP_TEXT.bodyMax);
  const parentId = body.parentId === undefined || body.parentId === null ? null : uuidField(body, "parentId");
  await refuseClosed(admin, context, me);

  const group = await memberGroup(admin, context, me, groupId);
  if (day > (planInfo(group.plan_id)?.totalDays ?? MAX_PLAN_DAYS)) throw new AppError("INVALID_REQUEST", "day");
  let parent: PostRow | null = null;
  if (parentId !== null) {
    parent = await readPost(admin, context, parentId);
    const answers = parent !== null && parent.group_id === groupId && parent.day === day &&
      (parent.parent_id ?? null) === null;
    if (!answers) throw new AppError("INVALID_REQUEST", "parentId");
  }

  const answer = await screenAndCheck(context, words, async () => {
    if (hasLink(words)) throw new AppError("LINK", "link");
    await refusePostedToday(admin, context, me);
  });
  if (answer !== null) return ok(answer);

  // The group as it is now: the checks took some seconds, and its leader may have turned the switch since, or be someone else.
  const current = await readGroup(admin, context, groupId);
  if (current === null) throw new AppError("NOT_MEMBER", "no_group");
  const waits = current.approve_posts && current.leader_id !== me;
  const { data, error } = await timedDb(
    context,
    () =>
      admin.from(waits ? "reading_group_waiting_posts" : "reading_group_posts").insert({
        group_id: groupId,
        user_id: me,
        day,
        parent_id: parentId,
        body: words,
      })
        .select(POST_COLUMNS),
  );
  // The post it answers went, or the group did, while the words were checked.
  if (error?.code === "23514") throw new AppError("INVALID_REQUEST", "parentId");
  if (error?.code === "23503") throw new AppError("NOT_MEMBER", "no_group");
  const saved = Array.isArray(data) ? (data[0] as PostRow | undefined) : undefined;
  if (error || saved === undefined) throw new AppError("INTERNAL", "db:insert_post");
  if (waits) {
    pushBehind(admin, context, { kind: "group_waiting", groupId, postId: saved.id, from: me, to: current.leader_id });
    return ok({ post: toGroupPost(saved), waiting: true });
  }
  // Decision 3: a published reply, to the writer of the post it answers (never to the reply's own writer).
  if (parent !== null) pushBehind(admin, context, { kind: "group_reply", groupId, day, from: me, to: parent.user_id });
  return ok({ post: toGroupPost(saved) });
}

// The leader's answer to a post that waits (prompt 50c, Decision 4). What the push needs is read before the answer, so nothing
// can fail once the database has decided. 'gone' (not there, declined, over 7 days, not a group this person leads, a block
// either way) is NOT_FOUND, without saying which.
async function answerPost(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const postId = uuidField(body, "postId");
  const approve = body.approve;
  if (typeof approve !== "boolean") throw new AppError("INVALID_REQUEST", "approve");
  await refuseClosed(admin, context, me);
  const waiting = await readWaiting(admin, context, postId);
  const parentId = waiting?.parent_id ?? null;
  const parent = approve && parentId !== null ? await readPost(admin, context, parentId) : null;

  const { data, error } = await timedDb(
    context,
    () => admin.rpc("answer_waiting_post", { p_leader: me, p_post: postId, p_approve: approve }),
  );
  if (error) throw new AppError("INTERNAL", "db:answer_waiting_post");
  if (data === "gone") throw new AppError("NOT_FOUND", "not_waiting");
  if (data === "declined") return ok({ state: "declined" });
  if (data !== "approved") throw new AppError("INTERNAL", "rpc:answer_waiting_post:unknown");
  // As for every published reply, but never to the leader who has just read and approved it.
  if (waiting !== null && parent !== null && parent.user_id !== me) {
    const { group_id: groupId, day, user_id: from } = waiting;
    pushBehind(admin, context, { kind: "group_reply", groupId, day, from, to: parent.user_id });
  }
  return ok({ state: "approved" });
}

// The person's own post that waits, or that the leader did not share (prompt 50c): theirs alone to delete.
async function deleteWaiting(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  postId: string,
): Promise<Response> {
  const { data, error } = await timedDb(
    context,
    () => admin.from("reading_group_waiting_posts").delete().eq("id", postId).eq("user_id", me).select("id"),
  );
  if (error || !Array.isArray(data)) throw new AppError("INTERNAL", "db:delete_waiting");
  if (data.length === 0) throw new AppError("NOT_FOUND", "no_post");
  return ok({ ok: true });
}

async function deletePost(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const postId = uuidField(body, "postId");
  await refuseClosed(admin, context, me);
  const found = await readPost(admin, context, postId);
  if (found === null) return await deleteWaiting(admin, context, me, postId);
  if (found.user_id !== me && (await readGroup(admin, context, found.group_id))?.leader_id !== me) {
    throw new AppError("NOT_FOUND", "not_theirs");
  }
  const { error } = await timedDb(context, () => admin.from("reading_group_posts").delete().eq("id", postId));
  if (error) throw new AppError("INTERNAL", "db:delete_post");
  return ok({ ok: true });
}

// A report of a post, of a member, or (prompt 50) of the group itself. The handler decides who may report what, exactly as
// before; the database then keeps the report and answers it at once, by fixed rules (report_in_group, prompt 50b): a post two
// people reported is hidden from everyone, a member two people reported is removed, a leader is struck, a group three people
// reported is delisted for good, and "worried" is never counted. Only reporters whose account is a week old count, and a
// person reports a target once. Once the reporter is known to be in the group, the answer is the same whatever happened: a post
// of another group, the person's own post or someone never in the group is not recorded, and nothing tells the reporter what
// the database did; the log line says it in one word (reportOutcome).
async function report(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const reason = REPORT_REASONS.find((known) => known === body.reason);
  if (reason === undefined) throw new AppError("INVALID_REQUEST", "reason");
  const ofPost = body.postId !== undefined && body.postId !== null;
  const ofMember = body.userId !== undefined && body.userId !== null;
  if (ofPost && ofMember) throw new AppError("INVALID_REQUEST", "report_shape");
  if (!ofPost && !ofMember) return await reportGroup(admin, context, me, groupId, reason);
  const postId = ofPost ? uuidField(body, "postId") : null;
  const target = ofMember ? userIdField(body, "userId") : null;
  await refuseClosed(admin, context, me);
  if (!isCurrent(await readMembership(admin, context, groupId, me))) throw new AppError("NOT_MEMBER", "not_member");

  if (postId !== null) {
    const reported = await readPost(admin, context, postId);
    if (reported !== null && reported.group_id === groupId && reported.user_id !== me) {
      await answerReport(admin, context, {
        p_user: me,
        p_group: groupId,
        p_post: postId,
        p_reported: null,
        p_reason: reason,
      });
    }
  } else if (target !== null && target !== me && (await readMembership(admin, context, groupId, target)) !== null) {
    await answerReport(admin, context, {
      p_user: me,
      p_group: groupId,
      p_post: null,
      p_reported: target,
      p_reason: reason,
    });
  }
  return ok({ ok: true });
}

// Prompt 50 (Decision 11): a report about the group itself, behind both switches, from a member, or from anyone while the
// group is discoverable (no such group reads as a stranger's: NOT_MEMBER). Never "worried": that one is about a person. The
// database answers it like the others (three people delist the group); a second report by the same person changes nothing.
async function reportGroup(
  admin: SupabaseClient,
  context: GroupContext,
  me: string,
  groupId: string,
  reason: GroupReportReason,
): Promise<Response> {
  if (reason === "worried") throw new AppError("INVALID_REQUEST", "reason");
  await refuseDiscoverableClosed(admin, context, me);
  const group = await readGroup(admin, context, groupId);
  if (group === null) throw new AppError("NOT_MEMBER", "no_group");
  if (group.visibility !== "discoverable" && !isCurrent(await readMembership(admin, context, groupId, me))) {
    throw new AppError("NOT_MEMBER", "not_member");
  }
  await answerReport(admin, context, {
    p_user: me,
    p_group: groupId,
    p_post: null,
    p_reported: null,
    p_reason: reason,
  });
  return ok({ ok: true });
}

// The database's answer to a report (report_in_group): kept, counted and acted on in one transaction, with the group's row
// locked. Its one word goes to the log line and nowhere else; a word the function does not know is an error of ours.
async function answerReport(
  admin: SupabaseClient,
  context: GroupContext,
  args: Record<string, unknown>,
): Promise<void> {
  const { data, error } = await timedDb(context, () => admin.rpc("report_in_group", args));
  if (error) throw new AppError("INTERNAL", "db:report_in_group");
  const said = REPORT_OUTCOMES.find((known) => known === data);
  if (said === undefined) throw new AppError("INTERNAL", "rpc:report_in_group:unknown");
  context.reportOutcome = said;
}

// A block of a member of a group the person is or was in, with the name the member has there (Profile lists blocks by it).
async function block(admin: SupabaseClient, context: GroupContext, me: string, body: Body): Promise<Response> {
  const groupId = uuidField(body, "groupId");
  const target = userIdField(body, "userId");
  if (target === me) throw new AppError("INVALID_REQUEST", "block_self");
  await refuseClosed(admin, context, me);
  if ((await readMembership(admin, context, groupId, me)) === null) throw new AppError("NOT_MEMBER", "not_member");
  const theirs = await readMembership(admin, context, groupId, target);
  if (theirs === null) throw new AppError("NOT_FOUND", "not_member");
  const { error } = await timedDb(
    context,
    () =>
      admin.from("user_blocks").upsert(
        { blocker_id: me, blocked_id: target, blocked_name: theirs.display_name },
        { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true },
      ),
  );
  if (error) throw new AppError("INTERNAL", "db:insert_block");
  return ok({ ok: true });
}

async function run(req: Request, context: GroupContext): Promise<Response> {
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
    case "post":
      return await post(admin, context, me, body);
    case "answer-post":
      return await answerPost(admin, context, me, body);
    case "delete":
      return await deletePost(admin, context, me, body);
    case "report":
      return await report(admin, context, me, body);
    case "block":
      return await block(admin, context, me, body);
    default:
      throw new AppError("INVALID_REQUEST", "action");
  }
}

export function handle(req: Request): Promise<Response> {
  return serveGroupRequest(req, run);
}
