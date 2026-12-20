import { optionalEnv, requireEnv } from "../env.ts";
import { AppError } from "../errors.ts";

// The model settings for a group's words (Decision 8): exactly an entry's screening (process-entry's readGeminiConfig), so a
// post or a name is screened as an entry is. GEMINI_SCREENING_MODEL, else GEMINI_MODEL; GEMINI_FALLBACK_MODEL for every
// second attempt; GEMINI_THINKING_LEVEL. The kindness check uses the same. A value of the wrong shape names its setting, never
// its value.

const MODEL_NAME = /^[a-z0-9][a-z0-9._-]{1,63}$/i;

export type ScreeningConfig = {
  apiKey: string;
  model: string;
  fallbackModel: string | undefined;
  thinkingLevel: string;
};

export function readScreeningConfig(): ScreeningConfig {
  const named = optionalEnv("GEMINI_SCREENING_MODEL");
  const model = named ?? requireEnv("GEMINI_MODEL");
  if (!MODEL_NAME.test(model)) {
    throw new AppError("INTERNAL", `bad_config:${named === undefined ? "GEMINI_MODEL" : "GEMINI_SCREENING_MODEL"}`);
  }
  const fallbackModel = optionalEnv("GEMINI_FALLBACK_MODEL");
  if (fallbackModel !== undefined && !MODEL_NAME.test(fallbackModel)) {
    throw new AppError("INTERNAL", "bad_config:GEMINI_FALLBACK_MODEL");
  }
  const thinkingLevel = optionalEnv("GEMINI_THINKING_LEVEL") ?? "low";
  if (!["low", "medium", "high"].includes(thinkingLevel)) {
    throw new AppError("INTERNAL", "bad_config:GEMINI_THINKING_LEVEL");
  }
  return { apiKey: requireEnv("GEMINI_API_KEY"), model, fallbackModel, thinkingLevel };
}
