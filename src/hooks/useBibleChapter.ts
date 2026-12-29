import { useCallback, useEffect, useState } from "react";

import { readChapter, readReference, type BibleChapter } from "@/data/bibleRepository";
import type { BibleTranslation } from "@/types";

// The chapter a view of the Bible shows (prompt 43): by its book and number, or by a reference (read on the phone since prompt
// 53, its passage marked), in the translation asked for (prompt 43b: a new one reads the open chapter again). The state follows what
// is asked: a new chapter is loading until its answer comes, and an answer for a chapter no longer asked for is dropped. Since
// 2026-12-29 the open chapter's words stay while it is read again in another translation, so the page is never emptied under the
// person and keeps its place (hooks/useKeptPlace.ts); when the new words cannot be had, the page says so, as for any chapter.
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
  const [settled, setSettled] = useState<{ key: string; place: string; attempt: number; state: Settled } | null>(null);

  useEffect(() => {
    if (key === null || place === null) return undefined;
    let current = true;
    const work =
      reference !== null
        ? readReference(reference, translation)
        : readChapter(bookId ?? "", chapter ?? 0, translation);
    void work.then((result) => {
      if (!current) return;
      const state: Settled = result.ok
        ? { phase: "ready", chapter: result.data }
        : result.code === "NETWORK"
          ? { phase: "offline" }
          : result.code === "NOT_FOUND"
            ? { phase: "notFound" }
            : { phase: "unavailable" };
      setSettled({ key, place, attempt, state });
    });
    return () => {
      current = false;
    };
  }, [key, place, attempt, bookId, chapter, reference, translation]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  if (key === null) return { state: { phase: "idle" }, retry };
  if (settled !== null && settled.attempt === attempt) {
    if (settled.key === key) return { state: settled.state, retry };
    // The same chapter in another translation: its words stay until the new ones come.
    if (settled.place === place && settled.state.phase === "ready") return { state: settled.state, retry };
  }
  return { state: { phase: "loading" }, retry };
}
