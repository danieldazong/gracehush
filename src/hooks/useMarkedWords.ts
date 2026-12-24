import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";

import { READING_PASSAGES_AT_ONCE } from "@/constants/app";
import { readChapter } from "@/data/bibleRepository";
import { getKnownBibleTranslation } from "@/data/journalRepository";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { BibleBlock, BibleTranslation } from "@/types";

export type ChapterWords =
  | { status: "ready"; blocks: readonly BibleBlock[]; translation: BibleTranslation }
  // No connection, and the chapter is not on this phone.
  | { status: "offline" }
  | { status: "unavailable" };

type Visit = {
  translation: BibleTranslation;
  words: ReadonlyMap<string, ChapterWords>;
  asked: Set<string>;
  running: number;
  // A later visit has begun, in another translation perhaps: what comes for this one is not shown.
  over: boolean;
};

const keyOf = (book: string, chapter: number): string => `${book}/${chapter}`;

// Reads the chapters the rows wait for, in the order they were first wanted, READING_PASSAGES_AT_ONCE at a time.
function readNext(visit: Visit, wanted: ReadonlyMap<string, number>, show: (words: Visit["words"]) => void): void {
  while (!visit.over && visit.running < READING_PASSAGES_AT_ONCE) {
    const key = [...wanted.keys()].find((waiting) => !visit.asked.has(waiting));
    if (key === undefined) return;
    visit.asked.add(key);
    visit.running += 1;
    const [book, chapter] = key.split("/");
    void readChapter(book, Number(chapter), visit.translation).then((result) => {
      visit.running -= 1;
      if (visit.over) return;
      const answer: ChapterWords = result.ok
        ? { status: "ready", blocks: result.data.blocks, translation: result.data.translation }
        : { status: result.code === "NETWORK" ? "offline" : "unavailable" };
      visit.words = new Map(visit.words).set(key, answer);
      show(visit.words);
      readNext(visit, wanted, show);
    });
  }
}

// The words for the rows of "Highlights and saved verses" (prompt 52), by chapter: from the phone where the chapter is kept, else
// from the server. The list can hold hundreds of chapters, so a row asks for its own only while it is on or near the screen, two
// chapters are read at a time, and each is asked for once a visit: a row scrolled past before its turn is not asked for. Coming
// back to the screen, or online, asks again for what could not be read, and for everything when the translation has changed.
export function useMarkedWords() {
  const canSend = useOfflineStore(selectCanSend);
  const [words, setWords] = useState<ReadonlyMap<string, ChapterWords>>(new Map());
  const visit = useRef<Visit | null>(null);
  // How many rows wait for a chapter, in the order the chapters were first wanted.
  const wanted = useRef(new Map<string, number>());

  const begin = useCallback(() => {
    const translation = getKnownBibleTranslation();
    const before = visit.current;
    const kept = new Map(
      before?.translation === translation ? [...before.words].filter(([, answer]) => answer.status === "ready") : [],
    );
    if (before !== null) before.over = true;
    visit.current = { translation, words: kept, asked: new Set(kept.keys()), running: 0, over: false };
    setWords(kept);
    readNext(visit.current, wanted.current, setWords);
  }, []);

  useFocusEffect(begin);
  const wasOffline = useRef(false);
  useEffect(() => {
    if (canSend && wasOffline.current) begin();
    wasOffline.current = !canSend;
  }, [canSend, begin]);

  // A row on or near the screen wants its chapter; what this returns takes the wish back.
  const want = useCallback((book: string, chapter: number) => {
    const key = keyOf(book, chapter);
    const rows = wanted.current;
    rows.set(key, (rows.get(key) ?? 0) + 1);
    if (visit.current !== null) readNext(visit.current, rows, setWords);
    return () => {
      const left = (rows.get(key) ?? 1) - 1;
      if (left > 0) rows.set(key, left);
      else rows.delete(key);
    };
  }, []);

  return {
    want,
    // Null while the chapter has not been read.
    wordsOf: (book: string, chapter: number): ChapterWords | null => words.get(keyOf(book, chapter)) ?? null,
    offline: [...words.values()].some((answer) => answer.status === "offline"),
  };
}
