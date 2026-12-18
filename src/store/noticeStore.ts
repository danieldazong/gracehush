import { create } from "zustand";

import type { EntryOrigin, ReadingRefusal } from "@/types";

// A prayer change the server refused for good (step 29): the sync engine dropped it and read the entry again, and Prayers and
// Reflection say "We couldn't save that change." inline until the next refresh or tab change, never on a timer. Not persisted,
// and the engine clears it when it stops (sign-out), so it never reaches another account. It holds which entry, and nothing the
// person wrote.
interface NoticeState {
  // The entry whose change was dropped: Reflection shows the line only for its own entry, Prayers for any.
  prayerChangeFailed: string | null;
  pushPrayerChangeFailed: (entryId: string) => void;
  clearPrayerChangeFailed: () => void;
  // An entry of the person's own was saved (prompt 42; prompt 44: from Today or from Prayers, and whether the server placed it
  // on Prayers), set by the sync engine when the server saved it: the tab it came from says "Saved." or "Saved and added to
  // Prayers." (Today) or "Saved to your prayers." (Prayers) until its next refresh or tab change. Each tab clears only its own.
  entrySaved: EntrySaved | null;
  setEntrySaved: (saved: EntrySaved | null) => void;
  clearEntrySaved: (origin: EntryOrigin) => void;
  // A reading plan's start the server refused for good (prompt 45): the sync engine dropped the journey from the phone, and the
  // Bible tab says why until the person dismisses it. Cleared when the engine stops, so it never reaches another account.
  readingRefused: ReadingRefusal | null;
  setReadingRefused: (refusal: ReadingRefusal | null) => void;
}

export type EntrySaved = { origin: EntryOrigin; tracked: boolean };

export const useNoticeStore = create<NoticeState>()((set) => ({
  prayerChangeFailed: null,
  pushPrayerChangeFailed: (entryId) => set({ prayerChangeFailed: entryId }),
  clearPrayerChangeFailed: () => set({ prayerChangeFailed: null }),
  entrySaved: null,
  setEntrySaved: (entrySaved) => set({ entrySaved }),
  clearEntrySaved: (origin) => set((state) => (state.entrySaved?.origin === origin ? { entrySaved: null } : state)),
  readingRefused: null,
  setReadingRefused: (readingRefused) => set({ readingRefused }),
}));
