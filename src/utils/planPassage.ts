import type { BibleBlock, PlanReading } from "@/types";

// Where a range of verses ends. The World English Bible prints Romans 16:25–27 at the end of Romans 14, as verses 24 to 26, and
// three Balanced plans read that chapter in parts that end at 23: such a part goes on to the chapter's end, or whoever reads in
// that translation would never meet those three verses (prompt 54). It is the only place of its kind in the four translations and
// the plans, and in the other three the chapter ends at 23, so nothing changes there. The server reads aloud by the same rule
// (_shared/bible/audioScript.ts); supabase/tests/reading-plans/short.cjs holds the two equal.
export function readingEnd(book: string, chapter: number, last: number): number {
  return book === "ROM" && chapter === 14 && last === 23 ? Infinity : last;
}

// The blocks of a chapter that one reading shows (prompt 45, Decision 11). A whole chapter is the chapter as the Bible tab
// shows it. A verse range shows exactly its verses: a heading stays when the next verse after it is inside the range, a
// paragraph break stays only between two of the range's verses, and a verse the chapter does not have (the Berean Standard
// Bible leaves a footnoted verse out of the text) is simply absent. Nothing is typed and nothing is added: every word still
// comes from the server's chapter.
export function passageBlocks(
  blocks: readonly BibleBlock[],
  { book, chapter, verses }: Pick<PlanReading, "book" | "chapter" | "verses">,
): BibleBlock[] {
  if (verses === null) return [...blocks];
  const [first, last] = verses;
  const end = readingEnd(book, chapter, last);
  const shown: BibleBlock[] = [];
  // Headings and paragraph breaks wait for the verse after them, which decides whether they are shown.
  let waiting: BibleBlock[] = [];
  for (const block of blocks) {
    if (block.type !== "verse") {
      waiting.push(block);
      continue;
    }
    if (block.number < first || block.number > end) {
      waiting = [];
      if (block.number > end) break;
      continue;
    }
    for (const kept of waiting) {
      if (kept.type === "heading" || shown.length > 0) shown.push(kept);
    }
    waiting = [];
    shown.push(block);
  }
  return shown;
}
