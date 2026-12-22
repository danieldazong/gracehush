import { useCallback, useEffect, useState } from "react";

import { readChapter, readReference, type BibleChapter } from "@/data/bibleRepository";
import { useBibleStore } from "@/store/bibleStore";
import type { BibleTranslation } from "@/types";

// The chapter the Bible tab shows (prompt 43): by its book and number, or by a reflection's reference (the server reads it and
// marks the passage), in the translation asked for (prompt 43b: a new one reads the open chapter again). The state follows what
// is asked: a new chapter is loading until its answer comes, and an answer for a chapter no longer asked for is dropped. A
// chapter that opens becomes the last one read.
export type BibleChapterState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "ready"; chapter: BibleChapter }
  | { phase: "offline" }
  | { phase: "unavailable" }
  | { phase: "notFound" };

type Settled = Exclude<BibleChapterState, { phase: "idle" } | { phase: "loading" }>;

export function useBibleChapter(
  bookId: string | null,
  chapter: number | null,
  reference: string | null,
  translation: BibleTranslation,
): { state: BibleChapterState; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const place = reference !== null ? `ref:${reference}` : bookId !== null && chapter !== null ? `${bookId}/${chapter}` : null;
  const key = place === null ? null : `${translation}:${place}`;
  const [settled, setSettled] = useState<{ key: string; attempt: number; state: Settled } | null>(null);

  useEffect(() => {
    if (key === null) return undefined;
    let current = true;
    const work =
      reference !== null
        ? readReference(reference, translation)
        : readChapter(bookId ?? "", chapter ?? 0, translation);
    void work.then((result) => {
      if (!current) return;
      if (result.ok) useBibleStore.getState().setLast({ bookId: result.data.bookId, chapter: result.data.chapter });
      const state: Settled = result.ok
        ? { phase: "ready", chapter: result.data }
        : result.code === "NETWORK"
          ? { phase: "offline" }
          : result.code === "NOT_FOUND"
            ? { phase: "notFound" }
            : { phase: "unavailable" };
      setSettled({ key, attempt, state });
    });
    return () => {
      current = false;
    };
  }, [key, attempt, bookId, chapter, reference, translation]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  if (key === null) return { state: { phase: "idle" }, retry };
  const state = settled !== null && settled.key === key && settled.attempt === attempt ? settled.state : { phase: "loading" as const };
  return { state, retry };
}
