import { type HydrateResult, hydrateScripture, readShown } from "../_shared/bible/hydrate.ts";
import { formatReference, type ScriptureRef } from "../_shared/bible/reference.ts";
import { AppError } from "../_shared/errors.ts";
import type { ScriptureOutcome } from "../_shared/log.ts";
import { GeminiBlocked, type GeminiStats, generate } from "./gemini.ts";
import { HEAVY_FALLBACK_PASSAGE, isDeniedPassage } from "./heavy.ts";
import { parseScripturePick } from "./output.ts";
import { buildReplacementInstruction, buildReplacementTurn } from "./prompt.ts";
import { buildScriptureSchema } from "./schema.ts";
import type { BibleTranslation } from "./contracts.ts";

// The model says where a passage is; this turns that into what is stored. The words themselves always come from the Bible
// GraceHush keeps (_shared/bible/store.ts), never from the model or from this code. Chosen in the BSB, shown in theirs (prompt
// 43b): every rule runs on the Berean Standard Bible's text as before, then the same verses are read in the person's
// translation, and that text is what is stored. A passage their translation cannot show (a verse it does not have, or a text too
// long for a card) is asked for again like one that broke a rule, with words that name no translation.
//
//   verified     the passage exists: its exact text is stored, scripture_verified is true
//   replaced     it did not exist, could not be shown in their translation, or (for a heavy moment) is one a heavy moment
//                never gets; one small follow-up request chose another, which exists and can be shown
//   unverified   the Bible text could not be read right now: the reference is kept without its text, and
//                confirm-scripture checks it again later, in the translation stored with it
//   dropped      no valid passage was found: the reflection is still saved, without one
//
// A heavy moment (gen-v2.4, heavy.ts) never gets a passage from heavy.ts's list, and is never left without one: when no other
// can be found it gets Isaiah 41:10 (HEAVY_FALLBACK_PASSAGE), read from the Bible like any passage. It is always read in the BSB,
// whatever the person's translation (prompt 43b): the pastor read its lists in the BSB.

export type ResolvedScripture = {
  outcome: ScriptureOutcome;
  reference: string | null;
  text: string | null;
  verified: boolean;
  // The passage as it is stored, or null for none (gen-v2.5: the affirmations' verses must not fall inside it, verses.ts).
  ref: ScriptureRef | null;
  // The translation its text is in, stored as scripture_translation: the person's, or the BSB for a heavy moment.
  translation: BibleTranslation;
  // Time spent reading the Bible text. The follow-up request to the model counts as model time, in the stats.
  bibleMs: number;
};

export type ResolveArgs = {
  ref: ScriptureRef;
  // What the follow-up request is told about the reflection. Never the person's words.
  title: string;
  emotion: string;
  gemini: { apiKey: string; model: string; thinkingLevel: string };
  deadlineAt: number;
  stats: GeminiStats;
  // A heavy moment (gen-v2.4): its denied passages are replaced, and it always ends with one, in the BSB.
  heavy?: boolean;
  // The person's translation, as the server serves it (translations.ts servedTranslation): the text that is shown.
  translation: BibleTranslation;
};

// The follow-up answers a few numbers. Thinking is counted in this cap, so it is generous for what it needs.
const REPLACEMENT_MAX_OUTPUT_TOKENS = 1_024;

export async function resolveScripture(args: ResolveArgs): Promise<ResolvedScripture> {
  let bibleMs = 0;
  const heavy = args.heavy === true;
  const translation: BibleTranslation = heavy ? "BSB" : args.translation;
  const timed = async (work: Promise<HydrateResult>): Promise<HydrateResult> => {
    const started = Date.now();
    try {
      return await work;
    } finally {
      bibleMs += Date.now() - started;
    }
  };
  // The choice, in the BSB.
  const look = (ref: ScriptureRef) => timed(hydrateScripture(ref, "BSB"));
  // A passage the BSB verified, in the person's translation: the same text when that is the BSB.
  const show = (chosen: Extract<HydrateResult, { status: "verified" }>) =>
    translation === "BSB" ? Promise.resolve(chosen) : timed(readShown(chosen.ref, translation));
  const kept = (outcome: "verified" | "replaced", shown: Extract<HydrateResult, { status: "verified" }>) => ({
    outcome,
    reference: shown.reference,
    text: shown.text,
    verified: true,
    ref: shown.ref,
    translation,
    bibleMs,
  });
  const unverified = (result: Extract<HydrateResult, { status: "unavailable" }>): ResolvedScripture => ({
    outcome: "unverified",
    reference: result.reference,
    text: null,
    verified: false,
    ref: result.ref,
    translation,
    bibleMs,
  });
  const dropped = (): ResolvedScripture => ({
    outcome: "dropped",
    reference: null,
    text: null,
    verified: false,
    ref: null,
    translation,
    bibleMs,
  });

  // What a passage that cannot be used ends as: nothing, or for a heavy moment the fallback passage, read from the Bible (in the
  // BSB, as every heavy passage is).
  const nothing = async (): Promise<ResolvedScripture> => {
    if (!heavy) return dropped();
    const fallback = await look(HEAVY_FALLBACK_PASSAGE);
    if (fallback.status === "verified") return kept("replaced", fallback);
    if (fallback.status === "unavailable") return unverified(fallback);
    return dropped();
  };

  const denied = heavy && isDeniedPassage(args.ref);
  const first = denied ? null : await look(args.ref);
  // A passage the BSB has that the person's translation cannot show is asked for again like one that is not right for this
  // reflection: the follow-up's words name no translation.
  let unshowable = false;
  if (first?.status === "verified") {
    const shown = await show(first);
    if (shown.status === "verified") return kept("verified", shown);
    if (shown.status === "unavailable") return unverified(shown);
    unshowable = true;
  }
  if (first?.status === "unavailable") return unverified(first);

  // The passage does not exist, cannot be shown, or a heavy moment never gets it. Ask once for another, in the time that is
  // left; if that cannot be done, the reflection goes without a passage (a heavy moment with the fallback). A blocked request,
  // an unusable reply and a spent time budget all end up there.
  let pick: ScriptureRef;
  try {
    pick = await generate({
      ...args.gemini,
      system: buildReplacementInstruction(),
      input: {
        kind: "text",
        text: buildReplacementTurn({
          reference: first?.reference ?? formatReference(args.ref),
          note: first?.status === "invalid" ? first.note : "",
          title: args.title,
          emotion: args.emotion,
          denied: denied || unshowable,
          heavy,
        }),
      },
      schema: buildScriptureSchema(),
      deadlineAt: args.deadlineAt,
      validate: parseScripturePick,
      maxAttempts: 1,
      maxOutputTokens: REPLACEMENT_MAX_OUTPUT_TOKENS,
    }, args.stats);
  } catch (error) {
    if (error instanceof AppError || error instanceof GeminiBlocked) return await nothing();
    throw error;
  }

  if (heavy && isDeniedPassage(pick)) return await nothing();
  const second = await look(pick);
  if (second.status === "unavailable") return unverified(second);
  if (second.status === "invalid") return await nothing();
  const shown = await show(second);
  if (shown.status === "verified") return kept("replaced", shown);
  if (shown.status === "unavailable") return unverified(shown);
  return await nothing();
}
