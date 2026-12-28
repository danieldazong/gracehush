import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";

import type { VersePlace } from "@/constants/verseOfDay";
import { readChapter } from "@/data/bibleRepository";
import { getKnownBibleTranslation } from "@/data/journalRepository";
import { todayCalendar } from "@/hooks/useReadingPlans";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { BibleTranslation } from "@/types";
import { passageReference, passageText } from "@/utils/bible";
import { isoDate } from "@/utils/planCalendar";
import { verseOfDayFor } from "@/utils/verseOfDay";
import { addDays } from "@/utils/zonedTime";

export type VerseOfDay = {
  // The phone's own date, "2027-03-28".
  date: string;
  place: VersePlace;
  // "Psalm 46:10".
  reference: string;
  // The verse as the server read it, in the translation it was served in.
  text: string;
  translation: BibleTranslation;
};

export type VerseOfDayState =
  | { status: "loading" }
  | { status: "ready"; verse: VerseOfDay }
  // No chapter kept and no connection.
  | { status: "offline"; reference: string }
  | { status: "error"; reference: string };

// The verse of the day, for its card on Today (prompt 51). The calendar on the phone says which passage the phone's own date has, and
// its words come from the chapter the server read (data/bibleRepository.ts), in the person's translation: the kept chapter at
// once, else the server's. It is read when the tab takes focus, when the app returns to the front and when the connection
// returns, so the card turns over with the day and follows a new choice of translation. While online it also reads tomorrow's
// chapter in the same translation, so tomorrow's card opens offline.
export function useVerseOfDay(): { state: VerseOfDayState; retry: () => void } {
  // The chapters kept on the phone can be read, or never will be in this session: until then the card waits.
  const dbSettled = useOfflineStore((state) => state.dbReady || state.dbFailed);
  const canSend = useOfflineStore(selectCanSend);
  const [state, setState] = useState<VerseOfDayState>({ status: "loading" });
  // Of two reads on their way, only the last one's answer is shown.
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!dbSettled) return;
    latest.current += 1;
    const asked = latest.current;
    const today = todayCalendar();
    const date = isoDate(today);
    const place = verseOfDayFor(date);
    const reference = passageReference(place.book, place.chapter, place.first, place.last);
    const translation = getKnownBibleTranslation();
    const result = await readChapter(place.book, place.chapter, translation);
    if (asked !== latest.current) return;
    const text = result.ok ? passageText(result.data.blocks, place.first, place.last) : null;
    if (result.ok && text !== null) {
      setState({ status: "ready", verse: { date, place, reference, text, translation: result.data.translation } });
    } else {
      setState({ status: !result.ok && result.code === "NETWORK" ? "offline" : "error", reference });
    }
    if (!canSend) return;
    const tomorrow = verseOfDayFor(isoDate(addDays(today, 1)));
    void readChapter(tomorrow.book, tomorrow.chapter, translation);
  }, [dbSettled, canSend]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const appState = AppState.addEventListener("change", (status) => {
        if (status === "active") void load();
      });
      return () => appState.remove();
    }, [load]),
  );

  const retry = useCallback(() => {
    setState({ status: "loading" });
    void load();
  }, [load]);
  return { state, retry };
}
