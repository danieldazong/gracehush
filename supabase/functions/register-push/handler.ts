import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdmin } from "../_shared/admin.ts";
import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { corsHeaders, preflightResponse } from "../_shared/cors.ts";
import { AppError, errorResponse, jsonResponse } from "../_shared/errors.ts";
import { blankLogLine, type PushAction, shortHash, writeLog } from "../_shared/log.ts";
import type { RegisterPushResponse } from "../process-entry/contracts.ts";
import { readJsonBody } from "../process-entry/validate.ts";

// register-push (prompt 48, Decision 10): the phone's Expo push token, POST only, the Clerk token. Not behind the reading groups'
// switch, so a phone can always take its token back.
//
// `{ token, platform: "ios" }` saves it. An account in no reading group and not in Friends (prompt 55) keeps nothing: the token is
// this phone's, so it is also taken from an account that held it before. Otherwise the token is upserted (one account a token: it moves to the account
// registering it) and the account keeps its newest five. `{ token, remove: true }` deletes the row only when it is this
// account's. Both answer { ok: true }. The service role bypasses row level security, so every query filters by the verified
// user id or by the token itself. The log line holds the action and how it went, never the token.

// The shape Expo's own library accepts (ExponentPushToken[…] or ExpoPushToken[…]); the migration's check holds the same.
const TOKEN = /^Expo(nent)?PushToken\[[^\s]+\]$/;
const TOKEN_MAX = 200;
// A request holds a token and a word or two.
const MAX_BODY_BYTES = 1_024;
// How many tokens an account keeps: the newest five, one for each phone it is signed in on.
export const TOKENS_PER_ACCOUNT = 5;

type Context = {
  requestId: string;
  startedAt: number;
  userHash: string | null;
  authMs: number;
  dbMs: number;
  action: PushAction | null;
};

async function timedDb<T>(context: Context, work: () => PromiseLike<T>): Promise<T> {
  const started = Date.now();
  try {
    return await work();
  } finally {
    context.dbMs += Date.now() - started;
  }
}

async function readRequest(req: Request): Promise<{ token: string; action: PushAction }> {
  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof AppError && error.code === "PAYLOAD_TOO_LARGE") {
      throw new AppError("INVALID_REQUEST", "body_size");
    }
    throw error;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new AppError("INVALID_REQUEST", "body_shape");
  }
  const { token, platform, remove } = body as Record<string, unknown>;
  if (typeof token !== "string" || [...token].length > TOKEN_MAX || !TOKEN.test(token)) {
    throw new AppError("INVALID_REQUEST", "token");
  }
  if (remove === true && platform === undefined) return { token, action: "remove" };
  if (platform === "ios" && remove === undefined) return { token, action: "save" };
  throw new AppError("INVALID_REQUEST", "push_shape");
}

// Whether anything could be pushed to the person: they are in a reading group now, or in Friends.
async function hasSomethingToHear(admin: SupabaseClient, context: Context, me: string): Promise<boolean> {
  const { data: groups, error } = await timedDb(
    context,
    () => admin.from("reading_group_members").select("group_id").eq("user_id", me).is("left_at", null).limit(1),
  );
  if (error || !Array.isArray(groups)) throw new AppError("INTERNAL", "db:read_groups");
  if (groups.length > 0) return true;
  const { data: friends, error: friendsError } = await timedDb(
    context,
    () => admin.from("friend_profiles").select("user_id").eq("user_id", me).limit(1),
  );
  if (friendsError || !Array.isArray(friends)) throw new AppError("INTERNAL", "db:read_friends");
  return friends.length > 0;
}

async function save(admin: SupabaseClient, context: Context, me: string, token: string): Promise<void> {
  if (!(await hasSomethingToHear(admin, context, me))) {
    const { error: dropError } = await timedDb(context, () => admin.from("push_tokens").delete().eq("token", token));
    if (dropError) throw new AppError("INTERNAL", "db:drop_token");
    return;
  }

  const { error: saveError } = await timedDb(
    context,
    () =>
      admin.from("push_tokens").upsert(
        { token, user_id: me, platform: "ios", updated_at: new Date().toISOString() },
        { onConflict: "token" },
      ),
  );
  if (saveError) throw new AppError("INTERNAL", "db:save_token");

  // The newest five stay; an older one goes.
  const { data: mine, error: mineError } = await timedDb(
    context,
    () => admin.from("push_tokens").select("token, updated_at").eq("user_id", me).limit(100),
  );
  if (mineError || !Array.isArray(mine)) throw new AppError("INTERNAL", "db:read_tokens");
  const older = (mine as { token: string; updated_at: string }[])
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at) || a.token.localeCompare(b.token))
    .slice(TOKENS_PER_ACCOUNT)
    .map((row) => row.token);
  if (older.length === 0) return;
  const { error: trimError } = await timedDb(
    context,
    () => admin.from("push_tokens").delete().eq("user_id", me).in("token", older),
  );
  if (trimError) throw new AppError("INTERNAL", "db:trim_tokens");
}

async function remove(admin: SupabaseClient, context: Context, me: string, token: string): Promise<void> {
  const { error } = await timedDb(
    context,
    () => admin.from("push_tokens").delete().eq("token", token).eq("user_id", me),
  );
  if (error) throw new AppError("INTERNAL", "db:remove_token");
}

async function run(req: Request, context: Context): Promise<Response> {
  if (req.method !== "POST") throw new AppError("METHOD_NOT_ALLOWED");
  const authStarted = Date.now();
  const user = await verifyClerkRequest(req, readAuthConfig()).finally(() => {
    context.authMs = Date.now() - authStarted;
  });
  context.userHash = await shortHash(user.userId);
  const { token, action } = await readRequest(req);
  context.action = action;

  const admin = createAdmin();
  if (action === "save") await save(admin, context, user.userId, token);
  else await remove(admin, context, user.userId, token);
  const body: RegisterPushResponse = { ok: true };
  return jsonResponse(200, body, corsHeaders);
}

export async function handle(req: Request): Promise<Response> {
  const context: Context = {
    requestId: crypto.randomUUID(),
    startedAt: Date.now(),
    userHash: null,
    authMs: 0,
    dbMs: 0,
    action: null,
  };
  let status = 200;
  let failure: AppError | null = null;
  try {
    if (req.method === "OPTIONS") {
      status = 204;
      return preflightResponse();
    }
    const response = await run(req, context);
    status = response.status;
    return response;
  } catch (error) {
    failure = error instanceof AppError
      ? error
      : new AppError("INTERNAL", `unhandled:${error instanceof Error ? error.name : "unknown"}`);
    status = failure.status;
    return errorResponse(failure, context.requestId, corsHeaders);
  } finally {
    // The same allow-list as the other functions: what was asked and how it went. Never the token.
    writeLog(blankLogLine({
      requestId: context.requestId,
      status,
      code: failure?.code ?? null,
      reason: failure?.reason ?? null,
      user: context.userHash,
      authMs: context.authMs,
      dbMs: context.dbMs,
      totalMs: Date.now() - context.startedAt,
      pushAction: context.action,
    }));
  }
}
