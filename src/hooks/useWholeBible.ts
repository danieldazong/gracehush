import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect } from "react";
import { AppState } from "react-native";

import { BIBLE_BOOKS } from "@/constants/bibleBooks";
import { copy } from "@/constants/copy";
import { bibleTranslationToRead } from "@/data/bibleRepository";
import { openWholeBible } from "@/services/wholeBible";
import { useBibleStore } from "@/store/bibleStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { useWholeBibleStore, type WholeBible } from "@/store/wholeBibleStore";
import type { BibleTranslation } from "@/types";

// The whole Bible on this phone in one translation (prompt 53), for the search and for the books: what is kept of it, null until the
// phone has looked. What was begun goes on when the screen opens, when the connection returns and when the app comes back to the
// front. The search begins it too (`start`); the books begin nothing by themselves.
export function useWholeBible(translation: BibleTranslation, start: boolean): { state: WholeBible | null; online: boolean } {
  const state = useWholeBibleStore((store) => store.byTranslation[translation] ?? null);
  const online = useOfflineStore(selectCanSend);
  useEffect(() => {
    void openWholeBible(translation, start);
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") void openWholeBible(translation, start);
    });
    return () => subscription.remove();
  }, [translation, start, online]);
  return { state, online };
}

// The Bible tab's home (the owner's word, 2026-12-24): while it is in front, the whole Bible in the translation being read comes to the
// phone, so the search and every chapter are ready before they are asked for. The home shows nothing of it.
export function useBringWholeBible(): void {
  const online = useOfflineStore(selectCanSend);
  const offered = useBibleStore((store) => store.offered);
  useFocusEffect(
    useCallback(() => {
      if (!online) return undefined;
      const bring = () => void openWholeBible(bibleTranslationToRead(undefined, offered), true);
      bring();
      const subscription = AppState.addEventListener("change", (status) => {
        if (status === "active") bring();
      });
      return () => subscription.remove();
    }, [online, offered]),
  );
}

// "Getting the Bible ready… 40%": the books stored, of 66, and no number before the first.
export function wholeBibleProgress(stored: number): string {
  return copy.bible.search.progress(Math.floor((stored / BIBLE_BOOKS.length) * 100));
}
