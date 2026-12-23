// How a plan's cover sets its words over its painting (2026-12-23, PlanCover): the plan's key word, one size on every cover (the
// owner's request), and at most one small line above it. Pure arithmetic in shares of the cover's side, so a cover is the same
// design at every size. Places are baselines counted from the cover's foot, because iOS and Android set a tight line of text
// differently and a baseline is the same on both.

// `word` may take two lines ("Waiting\non God").
export type CoverWords = { above?: string; word: string };
export type CoverLine = { text: string; size: number; baseline: number; small: boolean };
// Where the fade under the words has each of coverFade's five colours, from the cover's top.
export type CoverLayout = { lines: CoverLine[]; fade: readonly [number, number, number, number, number] };

export const COVER_MARGIN = 0.07;
// The word's tracking, and how far a line's box reaches under its baseline (Fraunces' own), in ems.
export const COVER_TRACKING = -0.02;
export const COVER_DESCENT = 0.255;
// A cover narrower than this, in points, has its word alone: a line above it would be too small to read.
export const COVER_LINES_FROM = 100;

// The one size of the word: the largest at which the longest of them ("Forgiveness") keeps its margin. A longer word is caught by
// supabase/tests/reading-plans/covers.cjs, which measures every one in the typeface's own file.
const WORD = 0.155;
const SMALL = 0.085;
const FOOT = 0.1;
const LEADING = 1.06;
const WORD_TO_ABOVE = 0.045;
// The height of Fraunces' tallest letters, in ems.
const ASCENDERS = 0.744;

// The painting melts into the cover's colour from well above the words down to its foot: clear, then 42%, 77% where the words
// begin, 92% and 97%. So a cover keeps most of its painting, and the words read on any painting, even a white one (4.5:1 or
// better, covers.cjs).
export const coverFade = (tint: string) => [`${tint}00`, `${tint}6B`, `${tint}C4`, `${tint}EB`, `${tint}F7`] as const;

// The words' places, and the fade's, on a cover drawn `points` wide.
export function coverLayout(words: CoverWords, points: number): CoverLayout {
  const above = points >= COVER_LINES_FROM ? words.above : undefined;
  const rows = words.word.split("\n");
  const lines: CoverLine[] = rows.map((text, row) => ({
    text,
    size: WORD,
    baseline: FOOT + (rows.length - 1 - row) * LEADING * WORD,
    small: false,
  }));
  let top = lines[0].baseline + ASCENDERS * WORD;
  if (above !== undefined) {
    const baseline = top + WORD_TO_ABOVE;
    lines.push({ text: above, size: SMALL, baseline, small: true });
    top = baseline + ASCENDERS * SMALL;
  }
  const begin = 1 - top;
  return { lines, fade: [begin - 0.31, begin - 0.1, begin, begin + 0.14, 1] };
}
