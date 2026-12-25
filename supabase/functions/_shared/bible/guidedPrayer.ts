import type { GuidedPrayerMoment } from "../../process-entry/contracts.ts";
import { isDeniedPassage } from "../../process-entry/heavy.ts";
import { cleanForSpeech } from "../tts/script.ts";
import { isVerseOfDay, type VersePlace } from "./verseOfDay.ts";

// The guided prayer of the day (prompt 58): about three minutes around the verse of the day, written ahead and read by people, never made
// while someone listens. One prayer is one small file, named by its passage, in the private reading-plans bucket (prayerStore.ts reads it).
// This file knows its shape, what is said in which order and how long each silence is. It holds no word of a prayer.
//
// What is checked here is the shape alone, so that a damaged file is never spoken. The rules for the words are the build's
// (supabase/tests/guided-prayer/checks.cjs): no prayer reaches a bucket without passing them.

export type GuidedPrayer = VersePlace & {
  opening: string;
  invitations: [string, string, string];
  closing: string;
};

type Lengths = { sentences: [number, number]; words: [number, number] };
export const OPENING: Lengths = { sentences: [2, 3], words: [20, 45] };
export const INVITATION: Lengths = { sentences: [2, 4], words: [15, 50] };
export const CLOSING: Lengths = { sentences: [5, 7], words: [50, 75] };
export const PRAYER_WORDS: [number, number] = [150, 230];
export const PRAYER_MAX_CHARS = 1_250;

const AMEN = "Amen.";
// The silences, in milliseconds. Time to speak to God after each of the first two invitations, longer after the third, which asks for
// nothing; and a breath around the verse and at the end.
const BEFORE_VERSE_MS = 1_000;
const AFTER_VERSE_MS = 1_500;
const QUIET_MS = 20_000;
const LONG_QUIET_MS = 30_000;
const LAST_BREATH_MS = 2_000;

const KEYS = ["book", "chapter", "first", "last", "opening", "invitations", "closing"];

const between = (value: number, [least, most]: [number, number]): boolean => value >= least && value <= most;
export const countWords = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;
export const sentencesOf = (text: string): string[] =>
  text.split(/(?<=[.!?…]["”’)]*)\s+/).filter((one) => one.trim() !== "");
const fits = (text: string, { sentences, words }: Lengths): boolean =>
  between(sentencesOf(text).length, sentences) && between(countWords(text), words);

// Every text of ours, in the order it is said, as the screen shows it: "Amen." belongs to the closing.
export function prayerTexts({ opening, invitations, closing }: GuidedPrayer): string[] {
  return [opening, ...invitations, `${closing} ${AMEN}`];
}

// Whether the prayer has the lengths a listener was promised: about three minutes, and no part too long to follow.
export function rightLengths(prayer: GuidedPrayer): boolean {
  const own = [prayer.opening, ...prayer.invitations, prayer.closing].join(" ");
  const chars = prayerTexts(prayer).reduce((sum, text) => sum + Array.from(text).length, 0);
  return fits(prayer.opening, OPENING) && prayer.invitations.every((text) => fits(text, INVITATION)) &&
    fits(prayer.closing, CLOSING) && between(countWords(own), PRAYER_WORDS) && chars <= PRAYER_MAX_CHARS;
}

// Whether the calendar may have a prayer here: one of its passages, and none a heavy moment never gets (heavy.ts), because someone in
// the darkest hour may be listening and nobody can tell.
export function mayHavePrayer(
  place: { book: string; chapter: number; first: number; last: number },
): place is VersePlace {
  return isVerseOfDay(place) &&
    !isDeniedPassage({ bookId: place.book, chapter: place.chapter, verseStart: place.first, verseEnd: place.last });
}

export const prayerFileName = ({ book, chapter, first, last }: VersePlace): string =>
  `${book}-${chapter}-${first}-${last}.json`;

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

// A prayer's file, read for one passage: exactly its keys, that passage, and the right lengths. Null for anything else.
export function parseGuidedPrayer(raw: unknown, place: VersePlace): GuidedPrayer | null {
  if (typeof raw !== "object" || raw === null || !mayHavePrayer(place)) return null;
  if (Object.keys(raw).length !== KEYS.length || !KEYS.every((key) => Object.hasOwn(raw, key))) return null;
  const { book, chapter, first, last, opening, invitations, closing } = raw as Record<string, unknown>;
  if (book !== place.book || chapter !== place.chapter || first !== place.first || last !== place.last) return null;
  if (!isText(opening) || !isText(closing) || !Array.isArray(invitations) || invitations.length !== 3) return null;
  const [one, two, three] = invitations;
  if (!isText(one) || !isText(two) || !isText(three)) return null;
  const { book: id, chapter: number, first: from, last: to } = place;
  const prayer: GuidedPrayer = {
    book: id,
    chapter: number,
    first: from,
    last: to,
    opening,
    invitations: [one, two, three],
    closing,
  };
  return rightLengths(prayer) ? prayer : null;
}

// What is heard, in order, with the silences: six spoken parts, of which the second is the verse in the listener's translation.
export function prayerMoments(prayer: GuidedPrayer): GuidedPrayerMoment[] {
  const [opening, one, two, three, closing] = prayerTexts(prayer);
  return [
    { kind: "words", part: 1, text: opening },
    { kind: "quiet", ms: BEFORE_VERSE_MS },
    { kind: "verse", part: 2 },
    { kind: "quiet", ms: AFTER_VERSE_MS },
    { kind: "words", part: 3, text: one },
    { kind: "quiet", ms: QUIET_MS },
    { kind: "words", part: 4, text: two },
    { kind: "quiet", ms: QUIET_MS },
    { kind: "words", part: 5, text: three },
    { kind: "quiet", ms: LONG_QUIET_MS },
    { kind: "words", part: 6, text: closing },
    { kind: "quiet", ms: LAST_BREATH_MS },
  ];
}

export const VERSE_PART = 2;

// One part of ours as the voice gets it, or null: the verse is not ours, and there is no other part.
export function spokenPart(prayer: GuidedPrayer, part: number): string | null {
  const moment = prayerMoments(prayer).find((one) => one.kind === "words" && one.part === part);
  return moment?.kind === "words" ? cleanForSpeech(moment.text) : null;
}
