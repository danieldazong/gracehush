import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { isChapterPlace, type ChapterPlace } from "@/utils/bible";

import { safeStorage } from "./safeStorage";

// The Bible tab's last chapter read (prompt 43): a book id and a number, so the tab opens there next time. No words, no
// reference and nothing else of what was read. What a person reads is theirs, so it goes at sign-out (signOutCleanup), as the
// chapters kept in the database do.
type BibleState = {
  last: ChapterPlace | null;
  setLast: (place: ChapterPlace) => void;
  forget: () => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const useBibleStore = create<BibleState>()(
  persist(
    (set) => ({
      last: null,
      setLast: ({ bookId, chapter }) =>
        set((state) =>
          state.last?.bookId === bookId && state.last.chapter === chapter ? state : { last: { bookId, chapter } },
        ),
      forget: () => set({ last: null }),
    }),
    {
      name: "gracehush.bible",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ last: state.last }),
      // A saved place the Bible does not have (a damaged save) is no place: the tab opens on the books.
      merge: (persisted, current) => {
        const saved = isRecord(persisted) && isRecord(persisted.last) ? persisted.last : null;
        const last =
          saved !== null && isChapterPlace(saved.bookId, saved.chapter)
            ? { bookId: saved.bookId, chapter: saved.chapter as number }
            : null;
        return { ...current, last };
      },
    },
  ),
);
