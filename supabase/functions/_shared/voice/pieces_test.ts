import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import type { ScreenResult } from "../safety/screen.ts";
import { continuesPiece, flatWords, marksOf, mayLift, PIECES, strictest } from "./pieces.ts";
import { turnKey, turnMessageId } from "./turnId.ts";

// A turn of a live talk that arrived in pieces (2026-11-27): what counts as a piece, what two screenings mean together, whose a
// conversation's marks are, and when a mark may be taken back. The engine's use of them has its own tests (scholar-voice-llm).
// Every sentence here is made up, and none holds a method or means.

const SECRET = "test-voice-session-secret-0123456789abcdef";
const TALK = "7b1e6a52-3c1d-4f6a-9b2e-0d5c8a7f4e31";

Deno.test("pieces: words are compared as words: capitals, punctuation and the two apostrophes change nothing", () => {
  assertEquals(flatWords("  I can’t   keep UP, with—all of this!  "), "i can t keep up with all of this");
  assertEquals(flatWords("I can't keep up with all of this"), flatWords("I can’t keep up, with all of this."));
  // A full-width letter is the same letter, and a digit is kept.
  assertEquals(flatWords("Ｐｓａｌｍ 23"), "psalm 23");
  assertEquals(flatWords("…?!"), "");
});

Deno.test("pieces: a piece is the same words from the first one on, word for word, and then more or nothing more", () => {
  const piece = "I just can't do this anymore";
  assert(continuesPiece(piece, "I just can’t do this anymore, this job is wearing me out."));
  // ElevenLabs writes the turn out again: a capital, a comma and a full stop are not other words.
  assert(continuesPiece("So, I was thinking.", "so I was thinking about my sister"));
  // The same words written differently are the same turn.
  assert(continuesPiece("Thank you", "Thank you."));
  // Not a piece: a word that only begins the same, a word that changed, words that come later, a shorter turn, no words.
  assert(!continuesPiece("I can", "I cannot sleep"));
  assert(!continuesPiece("I can not sleep", "I cannot sleep at night"));
  assert(!continuesPiece("this job is wearing me out", "I just can't do this anymore, this job is wearing me out"));
  assert(!continuesPiece("Thank you. I will stop here for now.", "Thank you."));
  assert(!continuesPiece("…", "Anything at all"));
  assert(!continuesPiece("", "Anything at all"));
});

const clear: ScreenResult = { status: "clear", transcript: "words" };
const crisis: ScreenResult = { status: "crisis", transcript: "words", source: "uncertain", help: "crisis" };
const abuse: ScreenResult = { status: "crisis", transcript: "words", source: "model", help: "abuse" };
const failed: ScreenResult = { status: "failed", reason: "gemini_timeout" };

Deno.test("pieces: of two screenings the strictest is the turn's: only two clear answers are clear", () => {
  assertEquals(strictest([clear, clear]).status, "clear");
  assertEquals(strictest([clear, crisis]), crisis);
  assertEquals(strictest([crisis, clear]), crisis);
  // The first crisis keeps its own help line.
  assertEquals(strictest([abuse, crisis]), abuse);
  // A screening that could not be had is not a clear answer, and a crisis outranks it.
  assertEquals(strictest([clear, failed]), failed);
  assertEquals(strictest([failed, clear]), failed);
  assertEquals(strictest([failed, crisis]), crisis);
  assertEquals(strictest([{ status: "no_speech" }, clear]).status, "no_speech");
});

Deno.test("pieces: a conversation's marks are the pieces' own or somebody else's", () => {
  const pieces = new Set(["p1", "p2"]);
  assertEquals(marksOf([], pieces), { own: 0, others: 0 });
  // A piece, and the answer to a piece, are the pieces' own.
  assertEquals(marksOf([{ id: "p1", reply_to: null }, { id: "a1", reply_to: "p1" }], pieces), { own: 2, others: 0 });
  // Another message, and the answer to another message, are not.
  assertEquals(
    marksOf([{ id: "p2", reply_to: null }, { id: "m9", reply_to: null }, { id: "a9", reply_to: "m9" }], pieces),
    { own: 1, others: 2 },
  );
  assertEquals(marksOf([{ id: "m9", reply_to: null }], new Set()), { own: 0, others: 1 });
});

Deno.test("pieces: a mark is taken back only when every line holds", () => {
  const all = { clearTwice: true, piecePhrase: false, heavyReflection: false, own: 1, others: 0 };
  assert(mayLift(all));
  assert(mayLift({ ...all, own: 3 }));
  // Each line alone keeps the mark: not clear twice, the phrase list matched a piece, the conversation began from a heavy
  // reflection, no piece carried the mark, or another message is marked.
  assert(!mayLift({ ...all, clearTwice: false }));
  assert(!mayLift({ ...all, piecePhrase: true }));
  assert(!mayLift({ ...all, heavyReflection: true }));
  assert(!mayLift({ ...all, own: 0 }));
  assert(!mayLift({ ...all, others: 1 }));
  // The marks read to decide are more than one turn's pieces can be.
  assert(PIECES.heavyLook > PIECES.look * 2);
});

Deno.test("pieces: a turn's key is the same for every piece of the turn, and for nothing else", async () => {
  const key = await turnKey(SECRET, TALK, 2);
  assertEquals(await turnKey(SECRET, TALK, 2), key);
  assert(/^[0-9a-f]{32}$/.test(key), "32 hex characters, and not the shape of a message's id");
  // Scholar spoke once more, another talk, another secret: another key.
  const others = await Promise.all([
    turnKey(SECRET, TALK, 3),
    turnKey(SECRET, TALK, 1),
    turnKey(SECRET, "8c2f7b63-4d2e-4a7b-8c3f-1e6d9b8a5f42", 2),
    turnKey(`${SECRET}x`, TALK, 2),
  ]);
  assertEquals(new Set([key, ...others]).size, 5);
  // It is never a message's id, whatever the turn's number and words.
  const id = await turnMessageId(SECRET, TALK, 2, "");
  assert(id.replaceAll("-", "") !== key);
  // The key holds nothing of the talk's id or the place.
  assert(!key.includes(TALK.slice(0, 8)));
});
