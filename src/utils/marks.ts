import { MARK_COLORS } from "@/constants/app";
import type { VersePlace } from "@/constants/verseOfDay";
import type { BibleBlock, BibleMark, MarkColor } from "@/types";
import { bookIndex, joinVerses, versesIn } from "@/utils/bible";

// Selecting verses, and the passages of what is marked (prompt 52). Pure. A selection and a passage are always verses in a row in one
// chapter (a VersePlace): "in a row" is by number.

// What a tap on a verse makes of the selection. The verse right after the last one, or right before the first, joins it; the first
// or the last one leaves it, and the only one ends it (null); any other verse, one in the middle included, starts it again there.
// So a selection holds nothing the person did not tap.
export function tapVerse(
  selected: VersePlace | null,
  { book, chapter }: Pick<VersePlace, "book" | "chapter">,
  verse: number,
): VersePlace | null {
  const alone = { book, chapter, first: verse, last: verse };
  if (selected === null || selected.book !== book || selected.chapter !== chapter) return alone;
  const { first, last } = selected;
  if (verse === last + 1) return { ...selected, last: verse };
  if (verse === first - 1) return { ...selected, first: verse };
  if (first === last && verse === first) return null;
  if (verse === first) return { ...selected, first: first + 1 };
  if (verse === last) return { ...selected, last: last - 1 };
  return alone;
}

// What the whole of a passage has: its color when every verse has the same one, and whether every verse is saved.
export function passageMark(
  marks: ReadonlyMap<number, BibleMark>,
  { first, last }: Pick<VersePlace, "first" | "last">,
): { color: MarkColor | null; saved: boolean } {
  const verses = Array.from({ length: last - first + 1 }, (_, index) => marks.get(first + index));
  const color = verses[0]?.color ?? null;
  return {
    color: verses.every((mark) => (mark?.color ?? null) === color) ? color : null,
    saved: verses.every((mark) => (mark?.savedAt ?? null) !== null),
  };
}

const inBibleOrder = (a: BibleMark, b: BibleMark): number =>
  bookIndex(a.book) - bookIndex(b.book) || a.chapter - b.chapter || a.verse - b.verse;

// Marks as passages, in the Bible's order: a verse joins the passage before it when it is the next one of its chapter and
// `together` says the two belong together.
type Passage = VersePlace & { mark: BibleMark };
function passages(marks: readonly BibleMark[], together: (a: BibleMark, b: BibleMark) => boolean): Passage[] {
  const found: Passage[] = [];
  for (const mark of [...marks].sort(inBibleOrder)) {
    const open = found.at(-1);
    if (
      open !== undefined &&
      open.book === mark.book &&
      open.chapter === mark.chapter &&
      open.last === mark.verse - 1 &&
      together(open.mark, mark)
    ) {
      open.last = mark.verse;
    } else {
      found.push({ book: mark.book, chapter: mark.chapter, first: mark.verse, last: mark.verse, mark });
    }
  }
  return found;
}

const toPlace = ({ book, chapter, first, last }: VersePlace): VersePlace => ({ book, chapter, first, last });

// The saved passages, the newest save first: the verses of a chapter that were saved together and stand in a row are one.
export function savedPassages(marks: readonly BibleMark[]): VersePlace[] {
  const saved = marks.filter((mark) => mark.savedAt !== null);
  return passages(saved, (a, b) => a.savedAt === b.savedAt)
    .sort((a, b) => (b.mark.savedAt ?? "").localeCompare(a.mark.savedAt ?? ""))
    .map(toPlace);
}

// The highlighted passages under each color in use, the colors in the bar's order and the passages in the Bible's: verses in a
// row in one color are one.
export function highlightedPassages(marks: readonly BibleMark[]): { color: MarkColor; passages: VersePlace[] }[] {
  return MARK_COLORS.map((color) => ({
    color,
    passages: passages(
      marks.filter((mark) => mark.color === color),
      () => true,
    ).map(toPlace),
  })).filter((group) => group.passages.length > 0);
}

// The words of a marked passage in a chapter: the verses of it that this translation has, or null when it has none of them.
export function markedText(blocks: readonly BibleBlock[], { first, last }: VersePlace): string | null {
  const verses = versesIn(blocks, first, last);
  return verses.length === 0 ? null : joinVerses(verses);
}
