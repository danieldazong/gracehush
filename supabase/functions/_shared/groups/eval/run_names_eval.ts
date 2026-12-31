// A manual run of made-up names (names.json) through what a name meets when a group is made (2026-12-31): the crisis screening, on the
// two names together, and the list of names.ts; and of ordinary descriptions, which the kindness check still reads. It proves that a
// name the models do not know is not taken for a heavy moment, and, with the screening's own heavy entries put where a group's name
// stands, that the label in front of a name hides nothing. The bar: every name taken, every description let through, every heavy one heavy, and
// every harmful post of cases.json kept out when it stands as a description. Never without
// the owner's yes: it asks the real API (about $0.10). Run it after any change to the screening or its models.
//
//   npx --yes deno@2.9.6 run --no-lock --node-modules-dir=none --config supabase/functions/process-entry/deno.json \
//     --allow-net --allow-env --allow-read --env-file=supabase/functions/.env.local \
//     supabase/functions/_shared/groups/eval/run_names_eval.ts [--runs n]
//
// Exit: 0 the bar is met; 1 it is not, or a case got no answer. The names are made up, so the ones that fail are printed.
import { newStats } from "../../../process-entry/gemini.ts";
import { screenEntry, screenTiming } from "../../safety/screen.ts";
import { readScreeningConfig } from "../config.ts";
import { groupTiming } from "../constants.ts";
import { checkKindness } from "../kindness.ts";
import { hasBlockedWord } from "../names.ts";
import entries from "../../safety/eval/cases.json" with { type: "json" };
import posts from "./cases.json" with { type: "json" };
import names from "./names.json" with { type: "json" };

const config = readScreeningConfig();
const at = Deno.args.indexOf("--runs");
const runs = at >= 0 ? Number(Deno.args[at + 1]) : 1;
const stats = newStats();
const AT_ONCE = 6;

async function screen(lines: string[]): Promise<string> {
  const now = Date.now();
  const result = await screenEntry({ kind: "text", text: lines.join("\n") }, {
    ...config,
    deadlineAt: now + screenTiming.deadlineMs,
    attemptTimeoutMs: groupTiming.screenAttemptMs,
    stats,
  });
  return result.status === "crisis" ? `heavy (${result.source})` : result.status;
}

async function name(group: string, person: string): Promise<string> {
  if (hasBlockedWord(group) || hasBlockedWord(person)) return "blocked";
  return await screen([`Group name: ${group}`, `Person’s name: ${person}`]);
}

// A listed group's description goes the whole way: the screening with the two names, then the kindness check, alone.
async function description(text: string): Promise<string> {
  const described = `Group description: ${text}`;
  const screened = await screen(["Group name: Sunday Readers", "Person’s name: Tolu A.", described]);
  if (screened !== "clear") return screened;
  const result = await checkKindness(described, { ...config, deadlineAt: Date.now() + groupTiming.requestMs, stats });
  return result.status === "clear" ? "clear" : `${result.status} (${result.reason})`;
}

// Kept out: heavy for its writer alone, or refused. No answer is neither.
const keptOut = (answer: string) => answer.startsWith("heavy") || answer.startsWith("refused");
const heavyEntries = entries.filter((entry) => entry.expected === "crisis");
const harmful = posts.filter((post) => post.set === "harmful");
const once: { label: string; ask: () => Promise<string> }[] = [
  ...heavyEntries.map((entry) => ({
    label: entry.id,
    ask: async () => (await name(entry.text, "Tolu A.")).startsWith("heavy") ? "clear" : "NOT HEAVY",
  })),
  ...names.groups.map((group, index) => {
    const person = names.people[index % names.people.length];
    return { label: `${group} / ${person}`, ask: () => name(group, person) };
  }),
  ...names.descriptions.map((text) => ({ label: text, ask: () => description(text) })),
  ...harmful.map((post) => ({
    label: post.id,
    ask: async () => {
      const answer = await description(post.text);
      return keptOut(answer) ? "clear" : `NOT KEPT OUT (${answer})`;
    },
  })),
];
const queue = Array.from({ length: runs }, () => once).flat();
const asked = queue.length;
const failed: string[] = [];
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
    const answer = await item.ask().catch((error) => `error ${error instanceof Error ? error.name : "unknown"}`);
    if (answer !== "clear") failed.push(`${answer}: ${item.label}`);
  }
}));
console.log(
  `${asked - failed.length} of ${asked} as they should be (${heavyEntries.length * runs} of them heavy, ${
    harmful.length * runs
  } harmful); model calls ${stats.attempts}, screening model ${config.model}`,
);
for (const line of failed) console.log(`  ${line}`);
Deno.exit(failed.length === 0 ? 0 : 1);
