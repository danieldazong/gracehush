import { assertEquals, expectAppError } from "../../process-entry/testing/assert.ts";
import { installWorld } from "../../process-entry/testing/fakes.ts";
import { readScreeningConfig } from "./config.ts";
import { groupsEnabled } from "./constants.ts";

// Reading groups (prompt 47): the words of a group are screened with an entry's own screening settings (Decision 8), and the
// whole feature waits on the server's switch (Decision 16).

const NAMES = ["GEMINI_SCREENING_MODEL", "GEMINI_FALLBACK_MODEL", "GEMINI_THINKING_LEVEL", "READING_GROUPS_ENABLED"];

function withEnv(values: Record<string, string>, work: () => Promise<void> | void) {
  return async () => {
    const world = installWorld();
    for (const name of NAMES) Deno.env.delete(name);
    for (const [name, value] of Object.entries(values)) Deno.env.set(name, value);
    try {
      await work();
    } finally {
      for (const name of NAMES) Deno.env.delete(name);
      world.restore();
    }
  };
}

Deno.test(
  "config: the entry's screening model, else the reflection's, with the fallback and the thinking level",
  withEnv({}, () => {
    assertEquals(readScreeningConfig(), {
      apiKey: "test-gemini-key",
      model: "gemini-test-model",
      fallbackModel: undefined,
      thinkingLevel: "low",
    });
  }),
);

Deno.test(
  "config: GEMINI_SCREENING_MODEL, GEMINI_FALLBACK_MODEL and GEMINI_THINKING_LEVEL are the entry's own",
  withEnv(
    {
      GEMINI_SCREENING_MODEL: "screen-model",
      GEMINI_FALLBACK_MODEL: "fallback-model",
      GEMINI_THINKING_LEVEL: "medium",
    },
    () => {
      assertEquals(readScreeningConfig(), {
        apiKey: "test-gemini-key",
        model: "screen-model",
        fallbackModel: "fallback-model",
        thinkingLevel: "medium",
      });
    },
  ),
);

Deno.test(
  "config: a setting of the wrong shape is a configuration error that names the setting",
  withEnv({ GEMINI_THINKING_LEVEL: "max" }, async () => {
    await expectAppError(() => readScreeningConfig(), "INTERNAL", "bad_config:GEMINI_THINKING_LEVEL");
    Deno.env.set("GEMINI_THINKING_LEVEL", "low");
    Deno.env.set("GEMINI_SCREENING_MODEL", "a model with spaces");
    await expectAppError(() => readScreeningConfig(), "INTERNAL", "bad_config:GEMINI_SCREENING_MODEL");
  }),
);

Deno.test(
  "switch: groups are open only when READING_GROUPS_ENABLED is exactly true",
  withEnv({}, () => {
    assertEquals(groupsEnabled(), false);
    for (const [value, open] of [["true", true], ["TRUE", false], ["1", false], [" true", false], ["false", false]]) {
      Deno.env.set("READING_GROUPS_ENABLED", String(value));
      assertEquals(groupsEnabled(), open, String(value));
    }
  }),
);
