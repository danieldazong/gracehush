import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { BIBLE_TRANSLATIONS, DEFAULT_BIBLE_TRANSLATION } from "@/constants/app";
import type { BibleTranslation } from "@/types";
import { isChapterPlace, type ChapterPlace } from "@/utils/bible";

import { safeStorage } from "./safeStorage";

// The person's place in the Bible (prompt 43): a book id and a number. The Bible tab shows this chapter, and turning to another, on the
// tab or in a chapter opened over it, moves it (2026-12-28); a look at one passage does not. No words, no
// reference and nothing else of what was read. What a person reads is theirs, so it goes at sign-out (signOutCleanup), as the
// chapters kept in the database do. Since prompt 43b it also keeps the translations the server offers, from the last read-bible
// answer (`["BSB"]` until an answer says more): the chapter screen shows its translation chip only when there is a choice. That
// list is the server's and the same for everyone, so it stays at sign-out.
type BibleState = {
  last: ChapterPlace | null;
  offered: BibleTranslation[];
  setLast: (place: ChapterPlace) => void;
  setOffered: (offered: readonly unknown[]) => void;
  forget: () => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The codes the app knows, once each and in the app's order, with the BSB always among them (the server always serves it).
function readOffered(value: unknown): BibleTranslation[] {
  const saved: readonly unknown[] = Array.isArray(value) ? value : [];
  return BIBLE_TRANSLATIONS.filter((code) => code === DEFAULT_BIBLE_TRANSLATION || saved.includes(code));
}

export const useBibleStore = create<BibleState>()(
  persist(
    (set) => ({
      last: null,
      offered: readOffered(null),
      setLast: ({ bookId, chapter }) =>
        set((state) =>
          state.last?.bookId === bookId && state.last.chapter === chapter ? state : { last: { bookId, chapter } },
        ),
      setOffered: (offered) => {
        const next = readOffered(offered);
        set((state) => (state.offered.join() === next.join() ? state : { offered: next }));
      },
      forget: () => set({ last: null }),
    }),
    {
      name: "gracehush.bible",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ last: state.last, offered: state.offered }),
      // A saved place the Bible does not have (a damaged save) is no place: the tab opens where it does the first time. A save from before 1.6
      // has no list of translations: the BSB alone until the server says more.
      merge: (persisted, current) => {
        const saved = isRecord(persisted) && isRecord(persisted.last) ? persisted.last : null;
        const last =
          saved !== null && isChapterPlace(saved.bookId, saved.chapter)
            ? { bookId: saved.bookId, chapter: saved.chapter as number }
            : null;
        return { ...current, last, offered: readOffered(isRecord(persisted) ? persisted.offered : null) };
      },
    },
  ),
);
