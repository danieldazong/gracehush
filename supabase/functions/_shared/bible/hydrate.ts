import type { BibleTranslation } from "../../process-entry/contracts.ts";
import { bookById } from "./books.ts";
import { formatReference, type RefProblem, type ScriptureRef, validateRefShape } from "./reference.ts";
import { readVerses } from "./store.ts";
import { TRANSLATION_NAMES } from "./translations.ts";

// Turns a passage location into the exact text of a translation GraceHush keeps (store.ts), or says why it cannot. Scripture is
// never typed out by the model or by this code: the words come from the chapter the store holds.
//
// Two reads (prompt 43b, "chosen in the BSB, shown in theirs"):
//   hydrateScripture   the choice: every rule about a passage runs on the text it gives, in the BSB (and in the BSB its notes
//                      for the model keep the words they had before translations, so the model's follow-ups do not change)
//   readShown          the text a person is shown, read in their translation once the BSB has passed: it must exist there and
//                      fit a card. Its notes name no translation ("Romans 16:25 cannot be shown").

// A card shows the passage in full; this keeps it a card.
export const MAX_PASSAGE_CHARS = 1_200;

export type InvalidReason = RefProblem | "VERSE_MISSING" | "TOO_LONG";

export type HydrateResult =
  | { status: "verified"; ref: ScriptureRef; reference: string; text: string }
  // Definitive: this passage does not exist in the translation, or is too long for a card. `note` says so in words, built
  // only from our own book table and the numbers asked for (it is shown to the model when it is asked for another passage,
  // never to a person).
  | { status: "invalid"; reference: string; reason: InvalidReason; note: string }
  // The chapter could not be read (the bucket did not answer, or its file is broken). The passage may be fine: the reference
  // is kept, without its text, and confirm-scripture tries again later.
  | { status: "unavailable"; ref: ScriptureRef; reference: string };

type Notes = { unknownBook: string; missing: (ref: ScriptureRef, verse: number) => string };

function bookName(bookId: string): string {
  return bookById(bookId)?.name ?? bookId;
}

function shapeNote(ref: ScriptureRef, reason: RefProblem, notes: Notes): string {
  switch (reason) {
    case "UNKNOWN_BOOK":
      return notes.unknownBook;
    case "CHAPTER_OUT_OF_RANGE": {
      const chapters = bookById(ref.bookId)?.chapters ?? 0;
      return `${bookName(ref.bookId)} has only ${chapters} chapter${chapters === 1 ? "" : "s"}`;
    }
    case "BAD_VERSES":
      return "those verse numbers are not valid";
    case "RANGE_TOO_LONG":
      return "the passage is too long: it must be one to four verses";
  }
}

async function readPassage(ref: ScriptureRef, translation: BibleTranslation, notes: Notes): Promise<HydrateResult> {
  const reference = formatReference(ref);

  const shape = validateRefShape(ref);
  if (!shape.ok) {
    return { status: "invalid", reference, reason: shape.reason, note: shapeNote(ref, shape.reason, notes) };
  }

  // Whatever goes wrong while reading the chapter, the passage has not been shown to be wrong: it is unavailable. (The
  // shape check above already refused a chapter the book does not have.)
  const chapter = await readVerses(translation, ref.bookId, ref.chapter);
  if (!chapter.ok) return { status: "unavailable", ref, reference };

  // A verse exists when the chapter lists it. (15 chapters of the BSB leave some numbers out, such as Matthew 17:21, which the
  // KJV has; the WEB lacks four the KJV has and prints Romans 16:25–27 at the end of Romans 14.)
  let text = "";
  let previousPoetic = false;
  for (let number = ref.verseStart; number <= ref.verseEnd; number += 1) {
    const verse = chapter.verses.get(number);
    if (!verse) return { status: "invalid", reference, reason: "VERSE_MISSING", note: notes.missing(ref, number) };
    // Lines of a psalm stay on their own lines; prose verses run on.
    text += number === ref.verseStart ? verse.text : `${previousPoetic || verse.poetic ? "\n" : " "}${verse.text}`;
    previousPoetic = verse.poetic;
  }

  if (text.length > MAX_PASSAGE_CHARS) {
    return {
      status: "invalid",
      reference,
      reason: "TOO_LONG",
      note: `the passage is too long to show on a card (over ${MAX_PASSAGE_CHARS} characters)`,
    };
  }
  return { status: "verified", ref, reference, text };
}

// The passage in `translation`, with notes that name it: the choice reads the BSB ("Philippians 4 has no verse 30 in the
// Berean Standard Bible").
export function hydrateScripture(ref: ScriptureRef, translation: BibleTranslation): Promise<HydrateResult> {
  const name = TRANSLATION_NAMES[translation];
  return readPassage(ref, translation, {
    unknownBook: `that book is not in the ${name}`,
    missing: (at, verse) => `${bookName(at.bookId)} ${at.chapter} has no verse ${verse} in the ${name}`,
  });
}

// The text a person is shown, in their translation, with notes that name none.
export function readShown(ref: ScriptureRef, translation: BibleTranslation): Promise<HydrateResult> {
  return readPassage(ref, translation, {
    unknownBook: "that book cannot be shown",
    missing: (at, verse) => `${bookName(at.bookId)} ${at.chapter}:${verse} cannot be shown`,
  });
}
