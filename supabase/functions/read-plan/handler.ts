import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { corsHeaders, preflightResponse } from "../_shared/cors.ts";
import { AppError, errorResponse, jsonResponse } from "../_shared/errors.ts";
import { blankLogLine, shortHash, writeLog } from "../_shared/log.ts";
import { PLAN_CATALOG, type PlanInfo, planInfo } from "../_shared/plans/catalog.ts";
import { loadPlan, makePlanCache } from "../_shared/plans/load.ts";
import { readJsonBody } from "../process-entry/validate.ts";

// Reading plans (prompt 45; the short plans since prompt 54): one plan's file, read from the private reading-plans bucket with the
// service role (the app has no way into the bucket), checked by _shared/plans/validate.ts, and served to a signed-in account in the
// shape the app keeps. It calls no model and touches no table, and it has no count or limit (the plans are free on every
// plan of GraceHush). A plan is the same for everyone, so an instance keeps each plan it has served (_shared/plans/load.ts,
// shared with read-bible-audio since prompt 46). What a person reads is theirs: the log never names the plan.

export { PLANS_BUCKET } from "../_shared/plans/load.ts";
// The largest body this function reads: a request is one plan id.
const MAX_BODY_BYTES = 1_024;
const MAX_PLAN_ID_LENGTH = 64;

type Context = {
  requestId: string;
  startedAt: number;
  userHash: string | null;
  authMs: number;
  // The time spent reading the bucket.
  dbMs: number;
  // "cached" or "fetched": whether this instance already held the plan. Never which plan it was.
  source: "cached" | "fetched" | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    // Nothing this function accepts is anywhere near the size limit, so a body that is too big is just a bad request.
    if (error instanceof AppError && error.code === "PAYLOAD_TOO_LARGE") {
      throw new AppError("INVALID_REQUEST", "body_size");
    }
    throw error;
  }
  if (!isRecord(body)) throw new AppError("INVALID_REQUEST", "body_shape");
  return body;
}

// The plan a request names: a catalog plan, or NOT_FOUND before the bucket is read.
function wanted(body: Record<string, unknown>, catalog: readonly PlanInfo[]): PlanInfo {
  const { planId } = body;
  if (typeof planId !== "string" || planId.length === 0 || planId.length > MAX_PLAN_ID_LENGTH) {
    throw new AppError("INVALID_REQUEST", "plan_id");
  }
  const info = planInfo(planId, catalog);
  if (info === null) throw new AppError("NOT_FOUND", "no_plan");
  return info;
}

// The handler, with the plans it knows and this instance's cache. The tests make one that knows their three-day fixtures.
export function makeHandler(catalog: readonly PlanInfo[] = PLAN_CATALOG): (req: Request) => Promise<Response> {
  const cache = makePlanCache();

  async function run(req: Request, context: Context): Promise<Response> {
    if (req.method !== "POST") throw new AppError("METHOD_NOT_ALLOWED");

    const authStarted = Date.now();
    const user = await verifyClerkRequest(req, readAuthConfig()).finally(() => {
      context.authMs = Date.now() - authStarted;
    });
    context.userHash = await shortHash(user.userId);
    const info = wanted(await readBody(req), catalog);
    const loaded = await loadPlan(info, cache, context);
    context.source = loaded.source;
    return jsonResponse(200, loaded.plan, corsHeaders);
  }

  return async function handle(req: Request): Promise<Response> {
    const context: Context = {
      requestId: crypto.randomUUID(),
      startedAt: Date.now(),
      userHash: null,
      authMs: 0,
      dbMs: 0,
      source: null,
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
      // The allow-listed line (_shared/log.ts): who asked (hashed), how it went and how long it took, and whether the plan came
      // from this instance's cache. Never the plan.
      writeLog(blankLogLine({
        requestId: context.requestId,
        status,
        code: failure?.code ?? null,
        reason: failure?.reason ?? context.source,
        user: context.userHash,
        authMs: context.authMs,
        dbMs: context.dbMs,
        totalMs: Date.now() - context.startedAt,
      }));
    }
  };
}

export const handle = makeHandler();
