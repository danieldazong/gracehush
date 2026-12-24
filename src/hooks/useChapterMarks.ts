import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

import { readChapterMarks, readMarks, refreshMarks, subscribeMarks } from "@/data/marksRepository";
import { useOfflineStore } from "@/store/offlineStore";
import type { BibleMark } from "@/types";

export type ChapterMarks = ReadonlyMap<number, BibleMark>;
const NONE: ChapterMarks = new Map();

// In focus, and when the app returns to the front, the server is asked for the marks (at most once a minute): another phone's come,
// and what it took off goes.
function useMarksRefresh(dbReady: boolean): void {
  useFocusEffect(
    useCallback(() => {
      if (!dbReady) return undefined;
      void refreshMarks();
      const appState = AppState.addEventListener("change", (status) => {
        if (status === "active") void refreshMarks();
      });
      return () => appState.remove();
    }, [dbReady]),
  );
}

// A chapter's marks by verse (prompt 52), from this phone, read again whenever a mark changes. None while no chapter is open.
export function useChapterMarks(book: string | null, chapter: number | null): ChapterMarks {
  const dbReady = useOfflineStore((state) => state.dbReady);
  const [loaded, setLoaded] = useState<{ book: string; chapter: number; marks: ChapterMarks } | null>(null);
  useMarksRefresh(dbReady);
  useEffect(() => {
    if (!dbReady || book === null || chapter === null) return undefined;
    let alive = true;
    const load = async () => {
      const marks = await readChapterMarks(book, chapter);
      if (alive) setLoaded({ book, chapter, marks: new Map(marks.map((mark) => [mark.verse, mark])) });
    };
    void load();
    const stop = subscribeMarks(() => void load());
    return () => {
      alive = false;
      stop();
    };
  }, [dbReady, book, chapter]);
  return loaded !== null && loaded.book === book && loaded.chapter === chapter ? loaded.marks : NONE;
}

// Every mark of the person's (prompt 52), for the Bible home's row and the list; null until they have been read.
export function useMarks(): readonly BibleMark[] | null {
  const dbReady = useOfflineStore((state) => state.dbReady);
  const [marks, setMarks] = useState<readonly BibleMark[] | null>(null);
  useMarksRefresh(dbReady);
  useEffect(() => {
    if (!dbReady) return undefined;
    let alive = true;
    const load = async () => {
      const all = await readMarks();
      if (alive) setMarks(all);
    };
    void load();
    const stop = subscribeMarks(() => void load());
    return () => {
      alive = false;
      stop();
    };
  }, [dbReady]);
  return marks;
}
