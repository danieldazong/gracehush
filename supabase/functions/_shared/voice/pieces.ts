import type { ScreenResult } from "../safety/screen.ts";

// A turn of a live talk that arrived in pieces (2026-11-27, the owner's yes to the rule; Crisis Safety Rules, "A turn in pieces").
//
// ElevenLabs decides when a person has finished speaking. When they only paused, it asks for an answer to the first part of
// their sentence, and when they go on it asks again with the whole of it. Until this rule each request was a turn of its own:
// the first part was screened and answered alone (an answer nobody heard, since the person was still speaking), and a first part
// that sounded worrying by itself marked the whole conversation heavy for good, whatever the whole sentence said. The owner's
// three test talks of 2026-11-26 all went that way.
//
// With SCHOLAR_TALK_PIECES on, a turn in pieces is one turn. The whole turn's request finds its own earlier pieces by the turn's
// key (turnId.ts, turnKey: the same until Scholar next speaks in the talk) and by their words (the whole turn begins with them,
// word for word), replaces them (scholar-turn/turn.ts), and its screening is the turn's screening. What makes that safe is here
// and in turn.ts, and nothing of it is the phone's:
//   - every word of a piece is in the whole turn, so no word goes unscreened, and the phrase list reads each piece again by itself;
//   - a heavy mark is taken back only when the whole turn is called clear twice, by two screenings of its own (the screening can
//     answer differently twice), and only a mark that the turn's own pieces carried: a message Scholar answered aloud, a
//     conversation that began from a heavy reflection and any other marked message keep it for good, as before;
//   - a screening that fails, is unsure or is blocked keeps the mark, as everywhere.
// Nothing here knows a word of the crisis phrase list, and nothing here logs.

export const PIECES = {
  // How many of the person's newest messages in the conversation a turn looks at for its own pieces. A turn is cut once or
  // twice; the rest of the room is for a message sent again.
  look: 6,
  // How many marked messages are read to see whose the conversation's heavy mark is. More than the pieces of one turn can be.
  heavyLook: 20,
} as const;

// A person's words as two hearings of them share them: letters and digits in lower case, one space between words. ElevenLabs
// writes a turn out again when the person goes on (new capitals, new punctuation), so words are compared, never characters.
export function flatWords(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// Whether `whole` is `piece` said to its end: the same words from the first one on, word for word, and then more (or nothing
// more: the same words written out differently). A word that changed, or one that only begins the same ("can" and "cannot"),
// is not a continuation, and then nothing is replaced: the earlier message stays a message of its own, as before this rule.
export function continuesPiece(piece: string, whole: string): boolean {
  const start = flatWords(piece);
  const all = flatWords(whole);
  return start !== "" && (all === start || all.startsWith(`${start} `));
}

// The answer of the two screenings a whole turn gets when a heavy mark may be taken back: the strictest of them. A crisis from
// either is a crisis, then a failure is a failure, and only two clear answers are clear.
export function strictest(results: readonly ScreenResult[]): ScreenResult {
  return results.find((result) => result.status === "crisis") ?? results.find((result) => result.status === "failed") ??
    results.find((result) => result.status !== "clear") ?? results[0];
}

// One marked message as the lift reads it: its id, and the message it answers when it is an answer.
export type MarkedRow = { id: string; reply_to: string | null };

// Whose the conversation's marked messages are: the pieces' own (a piece, or the answer to one), or anything else's.
export function marksOf(rows: readonly MarkedRow[], pieceIds: ReadonlySet<string>): { own: number; others: number } {
  const own =
    rows.filter((row) => pieceIds.has(row.id) || (row.reply_to !== null && pieceIds.has(row.reply_to))).length;
  return { own, others: rows.length - own };
}

// Whether the heavy mark may be taken back, once the whole turn's screening has answered. Every line must hold:
//   - the whole turn was screened twice and both said clear (`clearTwice`; its own phrase check is part of each screening);
//   - the phrase list matched no piece by itself (`piecePhrase`);
//   - the conversation did not begin from a heavy reflection (`heavyReflection`);
//   - the turn's own pieces carried the mark: at least one of them, or its answer, is marked (`own`);
//   - nothing else in the conversation is marked (`others`).
export function mayLift(input: {
  clearTwice: boolean;
  piecePhrase: boolean;
  heavyReflection: boolean;
  own: number;
  others: number;
}): boolean {
  return input.clearTwice && !input.piecePhrase && !input.heavyReflection && input.own > 0 && input.others === 0;
}
