import type { PlanInfo } from "../catalog.ts";

// The made-up three-day plans of this folder (prompt 45; the short one, prompt 54), for the tests: a handler made with makeHandler([...PLAN_CATALOG,
// ...FIXTURE_CATALOG]) serves them, and the validator checks each against its day count here. None is ever in the real
// catalog, so none can be asked for from a phone.
export const FIXTURE_CATALOG: readonly PlanInfo[] = [
  { kind: "calendar", id: "fixture-whole", arrangement: "traditional", span: "1_year", totalDays: 3 },
  { kind: "calendar", id: "fixture-range", arrangement: "balanced", span: "4_years", totalDays: 3 },
  { kind: "calendar", id: "fixture-chronological", arrangement: "chronological", span: "1_year", totalDays: 3 },
  { kind: "short", id: "fixture-short", title: "Fixture: a short plan", totalDays: 3 },
];

export function fixtureBytes(name: string): Uint8Array {
  return Deno.readFileSync(new URL(`./${name}.json`, import.meta.url));
}

export function fixtureJson(name: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(fixtureBytes(name)));
}
