import bsb from "@/constants/wordsOfJesus/BSB.json";
import kjv from "@/constants/wordsOfJesus/KJV.json";
import web from "@/constants/wordsOfJesus/WEB.json";
import type { BibleTranslation } from "@/types";

// Where Jesus' words stand in a verse's text (2026-12-28, the reader's "Jesus’ words in red"). The index is made from the
// publishers' own marks and GraceHush's own Bible files (supabase/functions/_shared/bible/words_of_jesus.ts): for each verse with
// such words, the length of its text and the places in it where they begin and end. It holds places only, never a word: the text
// that is coloured is the one the server sent. The ASV of 1901 marks none, so it has no index.

// A verse's entry: the length of its text, then a start and an end for each run of Jesus' words.
type Places = readonly number[];
type Index = { books: Record<string, Record<string, Record<string, number[]>>> };

const INDEXES: Readonly<Partial<Record<BibleTranslation, Index>>> = { BSB: bsb, KJV: kjv, WEB: web };

// Whether a translation marks Jesus' words at all.
export const marksWordsOfJesus = (translation: BibleTranslation): boolean => INDEXES[translation] !== undefined;

// The verses of a chapter that hold words of Jesus, by verse number; null when the chapter has none (or its translation marks none).
export function wordsOfJesusIn(translation: BibleTranslation, bookId: string, chapter: number): Readonly<Record<string, Places>> | null {
  return INDEXES[translation]?.books[bookId]?.[String(chapter)] ?? null;
}

export type VersePart = { text: string; ofJesus: boolean };

// A verse's text in parts, Jesus' words apart from the rest. A text that is not of the length the index knows is not the text the
// index was made from (a file changed since), and stays whole and plain: nothing is ever coloured by guess.
export function verseParts(text: string, places: Places | undefined): VersePart[] {
  if (places === undefined || places[0] !== text.length) return [{ text, ofJesus: false }];
  const parts: VersePart[] = [];
  let at = 0;
  for (let index = 1; index + 1 < places.length; index += 2) {
    const start = places[index];
    const end = places[index + 1];
    if (start < at || end <= start || end > text.length) return [{ text, ofJesus: false }];
    if (start > at) parts.push({ text: text.slice(at, start), ofJesus: false });
    parts.push({ text: text.slice(start, end), ofJesus: true });
    at = end;
  }
  if (at < text.length) parts.push({ text: text.slice(at), ofJesus: false });
  return parts;
}
