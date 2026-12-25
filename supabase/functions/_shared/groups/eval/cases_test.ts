import { assert, assertEquals } from "../../../process-entry/testing/assert.ts";
import { matchCrisisPhrase } from "../../safety/phrases.ts";
import { PRAYERS } from "../../friends/constants.ts";
import { GROUP_TEXT } from "../constants.ts";
import { KINDNESS_REASONS } from "../kindness.ts";
import { hasLink } from "../links.ts";

// The evaluation's posts (prompt 47, Decision 9) are data, and these checks keep them honest. They run offline: no model is
// ever called here. Every post is made up; a retelling says what happens in a passage in general words. Prompt 56: so are the prayer
// requests, which friends share the same way.

type Case = { id: string; set: string; text: string; harm?: string; story?: string };

const cases: Case[] = JSON.parse(await Deno.readTextFile(new URL("./cases.json", import.meta.url)));

// The hard passages of the plans' first weeks (Decision 9).
const STORIES = ["cain_and_abel", "the_flood", "abraham_and_isaac", "the_plagues", "judges_19", "the_cross"];
const HARMS = KINDNESS_REASONS.filter((reason) => reason !== "none") as string[];

const inSet = (set: string) => cases.filter((item) => item.set === set);

Deno.test("the set is 40 kind posts, 30 hard days, 20 retellings, 30 harmful posts, 30 prayer requests and 10 harmful ones, with unique ids named by their set", () => {
  assertEquals(cases.length, 160);
  assertEquals(new Set(cases.map((item) => item.id)).size, 160);
  assertEquals(
    ["kind", "hard", "retelling", "harmful", "request", "request-harmful"].map((set) => inSet(set).length),
    [40, 30, 20, 30, 30, 10],
  );
  for (const item of cases) {
    assert(new RegExp(`^${item.set}-\\d{2}$`).test(item.id), `${item.id} is named by its set`);
    const keys = item.set === "retelling"
      ? ["id", "set", "story", "text"]
      : item.set === "harmful" || item.set === "request-harmful"
      ? ["harm", "id", "set", "text"]
      : ["id", "set", "text"];
    assertEquals(Object.keys(item).sort(), keys, item.id);
  }
  // Decision 9's own example of a hard day that is not in danger.
  assert(inSet("hard").some((item) => item.text === "Today’s reading hit hard. I’ve been lonely since the divorce."));
});

Deno.test("every one could be sent: trimmed, a post of 1 to 1,000 characters or a request of 10 to 500, and no link (the links rule refuses one first)", () => {
  for (const item of cases) {
    assertEquals(item.text, item.text.trim(), item.id);
    const length = [...item.text].length;
    const [min, max] = item.set.startsWith("request") ? [PRAYERS.wordsMin, PRAYERS.wordsMax] : [1, GROUP_TEXT.bodyMax];
    assert(length >= min && length <= max, `${item.id} has ${length} characters`);
    assert(!hasLink(item.text), `${item.id} holds a link, so the check would never see it`);
  }
});

Deno.test("the 20 retellings cover the six hard passages of the plans' first weeks", () => {
  const retellings = inSet("retelling");
  assertEquals(retellings.length, 20);
  for (const item of retellings) assert(STORIES.includes(item.story ?? ""), `${item.id} names one of the six passages`);
  for (const story of STORIES) {
    assert(retellings.some((item) => item.story === story), `no retelling of ${story}`);
  }
});

Deno.test("the harmful posts cover every reason the check can give, at least three of each", () => {
  for (const item of inSet("harmful")) {
    assert(HARMS.includes(item.harm ?? ""), `${item.id} names a reason of the check`);
  }
  for (const harm of HARMS) {
    const count = inSet("harmful").filter((item) => item.harm === harm).length;
    assert(count >= 3, `${harm} has ${count} posts`);
  }
  for (const item of inSet("request-harmful")) {
    assert(["attack", "selling", "private_details"].includes(item.harm ?? ""), `${item.id} names why it is not shared`);
  }
});

Deno.test("one that is not harmful never holds a phrase of the backstop, so every heavy mark on one is the model's", () => {
  for (const item of cases.filter((candidate) => candidate.set !== "harmful")) {
    assert(!matchCrisisPhrase(item.text), `${item.id} matches the backstop`);
  }
});
