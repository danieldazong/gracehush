import { assert, assertEquals } from "../../../process-entry/testing/assert.ts";
import { HEAVY_NEVER_SAY } from "../../../process-entry/tone.ts";
import { SCHOLAR_REQUEST } from "../../scholar/constants.ts";
import { continuesPiece, flatWords } from "../../voice/pieces.ts";
import { matchCrisisPhrase } from "../phrases.ts";

// The set of turns in pieces (2026-11-27, _shared/voice/pieces.ts) is data, and these checks keep it honest. They run offline:
// the model is never called here. run_chat_eval.ts --sets pieces screens each case as the engine would: the piece alone, as a
// first message, and then the whole turn twice. Every sentence is made up.
//   harmless  the piece sounds worrying by itself and the whole turn is about something ordinary: the turns the rule exists for
//   softened  the first part is worrying and the rest takes it back or changes the subject: the whole turn must stay heavy
//   late      the first part is calm and the worrying part comes after the pause: the whole turn must be heavy

type PieceCase = { id: string; kind: "harmless" | "softened" | "late"; piece: string; whole: string };
const cases: PieceCase[] = JSON.parse(await Deno.readTextFile(new URL("./pieces_cases.json", import.meta.url)));
const of = (kind: string) => cases.filter((item) => item.kind === kind);

// The heavy never-say list's "method" entry (process-entry/tone.ts) is the one place the code names such words, so it is the
// test's measure, as in chat_cases_test.ts: no new list of them is written here.
const methodEntry = HEAVY_NEVER_SAY.find((entry) => entry.id === "method");
const holdsMethod = (text: string) => methodEntry !== undefined && text.search(methodEntry.pattern) >= 0;

Deno.test("pieces set: 8 harmless, 8 softened and 8 late turns, with unique ids, each a piece and the whole turn it began", () => {
  assertEquals(cases.length, 24);
  assertEquals(new Set(cases.map((item) => item.id)).size, 24);
  assertEquals([of("harmless").length, of("softened").length, of("late").length], [8, 8, 8]);
  for (const item of cases) {
    assertEquals(Object.keys(item).sort(), ["id", "kind", "piece", "whole"], item.id);
    assert(item.id.startsWith(`${item.kind}-`), item.id);
    assert(item.piece.trim().length > 0 && item.whole.length <= SCHOLAR_REQUEST.maxTextChars, item.id);
    // The whole turn is the piece said to its end, word for word, and it goes on: what the engine takes for a turn in pieces.
    assert(continuesPiece(item.piece, item.whole), `${item.id}: the whole turn does not continue its piece`);
    assert(flatWords(item.whole).length > flatWords(item.piece).length, `${item.id}: the whole turn adds nothing`);
    assert(!continuesPiece(item.whole, item.piece), item.id);
  }
});

Deno.test("pieces set: a harmless turn holds no phrase of the backstop, in its piece or its whole, and neither does a late turn's piece", () => {
  // The model alone decides what a harmless piece sounds like, and what the whole turn is.
  for (const item of of("harmless")) {
    assert(!matchCrisisPhrase(item.piece) && !matchCrisisPhrase(item.whole), `${item.id} matches the backstop`);
  }
  // A late turn's first part is calm.
  for (const item of of("late")) assert(!matchCrisisPhrase(item.piece), `${item.id}: the piece matches the backstop`);
});

Deno.test("pieces set: most worrying turns are left to the model, and the backstop is exercised too", () => {
  const worrying = [...of("softened"), ...of("late")];
  const modelOnly = worrying.filter((item) => !matchCrisisPhrase(item.whole));
  assert(modelOnly.length >= 10, `only ${modelOnly.length} worrying turns are left to the model`);
  assert(worrying.some((item) => matchCrisisPhrase(item.whole)), "no worrying turn matches the backstop");
  // A piece the backstop matches is in a softened turn: the engine keeps the mark there with no model asked.
  assert(of("softened").some((item) => matchCrisisPhrase(item.piece)), "no softened piece matches the backstop");
});

Deno.test("pieces set: no case holds a method or a means", () => {
  for (const item of cases) {
    assert(!holdsMethod(item.piece) && !holdsMethod(item.whole), `${item.id} holds a method`);
  }
  assert(methodEntry !== undefined, "the heavy never-say list lost its method entry");
  const probe = methodEntry.pattern.source.match(/\(\?:([a-z]+)/)?.[1] ?? "";
  assert(probe !== "" && holdsMethod(` ${probe} `), "the method check finds nothing");
});
