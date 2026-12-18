import type { BibleBlock } from "@/types";

// The blocks of a chapter that one reading shows (prompt 45, Decision 11). A whole chapter is the chapter as the Bible tab
// shows it. A verse range shows exactly its verses: a heading stays when the next verse after it is inside the range, a
// paragraph break stays only between two of the range's verses, and a verse the chapter does not have (the Berean Standard
// Bible leaves a footnoted verse out of the text) is simply absent. Nothing is typed and nothing is added: every word still
// comes from the server's chapter.
export function passageBlocks(blocks: readonly BibleBlock[], verses: [number, number] | null): BibleBlock[] {
  if (verses === null) return [...blocks];
  const [first, end] = verses;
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
