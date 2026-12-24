import { create } from "zustand";

import type { BibleTranslation } from "@/types";

// How far the whole Bible is on this phone, for each translation asked about in this run of the app (prompt 53): what the search and
// the books show. It is never saved: services/wholeBible.ts reads the Bible's own files (db/bibleText.ts) and says it here.
export type WholeBible =
  // Not all there, and nothing is on its way.
  | { phase: "none" }
  // On its way: how many of the 66 books are stored.
  | { phase: "getting"; stored: number }
  | { phase: "kept" }
  // It stopped before the end. What is stored stays, and the next try goes on from there.
  | { phase: "failed" };

type WholeBibleState = {
  byTranslation: Partial<Record<BibleTranslation, WholeBible>>;
  say: (translation: BibleTranslation, state: WholeBible) => void;
  forget: () => void;
};

export const useWholeBibleStore = create<WholeBibleState>()((set) => ({
  byTranslation: {},
  say: (translation, state) => set(({ byTranslation }) => ({ byTranslation: { ...byTranslation, [translation]: state } })),
  forget: () => set({ byTranslation: {} }),
}));
