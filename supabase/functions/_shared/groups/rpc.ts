import type { SupabaseClient } from "@supabase/supabase-js";

import { getClerkPicture, readClerkSecret } from "../account/clerk.ts";
import { corsHeaders } from "../cors.ts";
import { AppError, jsonResponse } from "../errors.ts";
import { type GroupContext, timedDb } from "./request.ts";

// What reading-group and friends share (moved here from reading-group/common.ts by prompt 55, unchanged): the answer of an
// action, the one word a database function answers, and a person's picture for a new row.

export const ok = (body: unknown) => jsonResponse(200, body, corsHeaders);

// A person's own picture from Clerk for a new membership, request or name for friends, or none (initials are shown then): a
// failure never stops a group from being made or joined, or a person from joining Friends.
export async function pictureOrNone(userId: string): Promise<string | null> {
  const clerk = readClerkSecret((name) => Deno.env.get(name));
  if (!clerk.ok) return null;
  const picture = await getClerkPicture(clerk.secretKey, userId);
  return picture.ok ? picture.url : null;
}

export async function rpcWord(
  admin: SupabaseClient,
  context: GroupContext,
  name: string,
  args: Record<string, unknown>,
): Promise<{ word: string } | { pgCode: string }> {
  const { data, error } = await timedDb(context, () => admin.rpc(name, args));
  if (error) return { pgCode: typeof error.code === "string" ? error.code : "unknown" };
  if (typeof data !== "string") throw new AppError("INTERNAL", `rpc:${name}:shape`);
  return { word: data };
}

export async function word(
  admin: SupabaseClient,
  context: GroupContext,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const answer = await rpcWord(admin, context, name, args);
  if ("pgCode" in answer) throw new AppError("INTERNAL", `db:${name}`);
  return answer.word;
}
