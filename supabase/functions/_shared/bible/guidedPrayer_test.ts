import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import {
  type GuidedPrayer,
  mayHavePrayer,
  parseGuidedPrayer,
  prayerFileName,
  prayerMoments,
  spokenPart,
} from "./guidedPrayer.ts";
import { isVerseOfDay } from "./verseOfDay.ts";

// The guided prayer's file (prompt 58): read for one passage and nothing else, with the lengths a listener was promised, and played in one
// order with its silences.

const sample = JSON.parse(
  Deno.readTextFileSync(new URL("./fixtures/guidedPrayer.json", import.meta.url)),
) as GuidedPrayer;
const { book, chapter, first, last } = sample;
const place = { book, chapter, first, last };

Deno.test("a prayer is read for its own passage and with exactly its keys; anything else is no prayer", () => {
  assertEquals(parseGuidedPrayer(sample, place), sample);
  assertEquals(prayerFileName(place), "PSA-46-10-10.json");
  const { closing: _closing, ...open } = sample;
  for (
    const [what, raw] of [
      ["nothing", null],
      ["a list", [sample]],
      ["words alone", sample.opening],
      ["no closing", open],
      ["a key of its own", { ...sample, author: "x" }],
      ["another passage's", { ...sample, chapter: 45 }],
      ["two invitations", { ...sample, invitations: sample.invitations.slice(0, 2) }],
      ["an empty invitation", { ...sample, invitations: ["", ...sample.invitations.slice(1)] }],
      ["a number for a text", { ...sample, opening: 4 }],
      ["a short opening", { ...sample, opening: "You can begin here. God knows you." }],
      ["a long invitation", {
        ...sample,
        invitations: [`${"You can stay here with God. ".repeat(9)}`, ...sample.invitations.slice(1)],
      }],
      ["a closing of eight sentences", { ...sample, closing: `${sample.closing} I trust you.` }],
    ] as const
  ) {
    assertEquals(parseGuidedPrayer(raw, place), null, what);
  }
});

Deno.test("no passage a heavy moment never gets has a prayer, whatever its file says, and none off the calendar", () => {
  const denied = { book: "JHN" as const, chapter: 14, first: 1, last: 1 };
  assert(isVerseOfDay(denied), "it is a day's passage");
  assertEquals([mayHavePrayer(denied), mayHavePrayer(place)], [false, true]);
  assertEquals(parseGuidedPrayer({ ...sample, ...denied }, denied), null);
  const other = { book: "PSA" as const, chapter: 46, first: 1, last: 1 };
  assertEquals([mayHavePrayer(other), parseGuidedPrayer({ ...sample, ...other }, other)], [false, null]);
});

Deno.test("what is heard: six spoken parts, the second the verse, with a breath around it and 20, 20 and 30 seconds of quiet; “Amen.” ends the closing", () => {
  const moments = prayerMoments(sample);
  assertEquals(moments.map((one) => (one.kind === "quiet" ? one.ms : one.kind === "verse" ? "verse" : one.part)), [
    1,
    1_000,
    "verse",
    1_500,
    3,
    20_000,
    4,
    20_000,
    5,
    30_000,
    6,
    2_000,
  ]);
  const said = moments.flatMap((one) => (one.kind === "words" ? [one.text] : []));
  assertEquals(said, [sample.opening, ...sample.invitations, `${sample.closing} Amen.`]);
});

Deno.test("the voice gets each of our parts cleaned for speech, and there is none for the verse or for a part that is not one", () => {
  assertEquals(spokenPart(sample, 1), sample.opening.replaceAll("’", "'"));
  assert(spokenPart(sample, 6)?.endsWith("I trust you. Amen."));
  assertEquals([spokenPart(sample, 2), spokenPart(sample, 0), spokenPart(sample, 7)], [null, null, null]);
});
