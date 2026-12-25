import { blankLogLine, type GroupAction, writeLog } from "../log.ts";
import type { PushCounts } from "./expo.ts";

// Supabase's Edge Runtime keeps the instance alive for work handed to EdgeRuntime.waitUntil after the answer has gone out. Plain
// Deno (the tests, a local run) has none: the work then runs detached, and a test awaits it through the fake it installs.
type EdgeRuntimeLike = { waitUntil?: (promise: Promise<unknown>) => void };

export const nothingSent = (): PushCounts => ({ sent: 0, failed: 0, removed: 0 });

// A push behind the answer (moved here from _shared/groups/push.ts by prompt 55, for the groups' and the friends' pushes), and its own
// log line: the same requestId, the reason "push", the action that caused it, the counts and the time, also when nothing was sent.
// Never a token, a name, a group, a line or an id. A push that fails never fails the action.
export function behindTheAnswer(
  context: { requestId: string; userHash: string | null; action: GroupAction | null },
  send: () => Promise<PushCounts>,
): void {
  const started = Date.now();
  const work = send().catch(nothingSent).then((counts) => {
    writeLog(blankLogLine({
      requestId: context.requestId,
      status: 200,
      reason: "push",
      user: context.userHash,
      totalMs: Date.now() - started,
      groupAction: context.action,
      kindness: null,
      reportOutcome: null,
      pushSent: counts.sent,
      pushFailed: counts.failed,
      pushRemoved: counts.removed,
      pushMs: Date.now() - started,
    }));
  }).catch(() => undefined);
  (globalThis as { EdgeRuntime?: EdgeRuntimeLike }).EdgeRuntime?.waitUntil?.(work);
}
