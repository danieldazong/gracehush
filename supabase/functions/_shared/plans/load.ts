import { createAdmin } from "../admin.ts";
import { AppError } from "../errors.ts";
import type { ReadPlanResponse } from "../../process-entry/contracts.ts";
import type { PlanInfo } from "./catalog.ts";
import { parsePlanFile } from "./validate.ts";

// A plan's file (prompt 45), read from the private reading-plans bucket with the service role (the app has no way into the
// bucket), checked by validate.ts, and kept per instance in the shape the app reads. read-plan serves it whole, and
// read-bible-audio (prompt 46) reads one reading of one day from it. A plan is the same for everyone, so an instance keeps each
// plan it has loaded; a faulty file is not kept, so the next call reads the bucket again. The caller's `timing.dbMs` gains the
// time the bucket took, whether or not the read succeeded.

export const PLANS_BUCKET = "reading-plans";

export type PlanCache = Map<string, ReadPlanResponse>;
export type LoadedPlan = { plan: ReadPlanResponse; source: "cached" | "fetched" };

export function makePlanCache(): PlanCache {
  return new Map();
}

// The first 16 hex characters of SHA-256 over the file's bytes: the app asks again when the file changes.
async function versionOf(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function downloadPlan(info: PlanInfo): Promise<Uint8Array> {
  let data: Blob | null = null;
  let failed = false;
  try {
    const result = await createAdmin().storage.from(PLANS_BUCKET).download(`${info.id}.json`);
    data = result.data;
    failed = result.error !== null;
  } catch {
    failed = true;
  }
  // storage-js answers an object that is not there as an error, and the bucket holds nothing else that can fail here.
  if (failed || data === null) throw new AppError("PLAN_UNAVAILABLE", "plan_missing");
  return new Uint8Array(await data.arrayBuffer());
}

export async function loadPlan(info: PlanInfo, cache: PlanCache, timing: { dbMs: number }): Promise<LoadedPlan> {
  const kept = cache.get(info.id);
  if (kept !== undefined) return { plan: kept, source: "cached" };
  const started = Date.now();
  const bytes = await downloadPlan(info).finally(() => {
    timing.dbMs += Date.now() - started;
  });
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AppError("PLAN_UNAVAILABLE", "plan_unreadable");
  }
  const check = parsePlanFile(raw, info);
  if (!check.ok) throw new AppError("PLAN_UNAVAILABLE", `plan_invalid:${check.reason}`);
  const plan: ReadPlanResponse = {
    planId: info.id,
    version: await versionOf(bytes),
    totalDays: check.plan.totalDays,
    eras: check.plan.eras,
    days: check.plan.days,
  };
  cache.set(info.id, plan);
  return { plan, source: "fetched" };
}
