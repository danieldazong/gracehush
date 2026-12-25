import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import type { VersePlace } from "@/constants/verseOfDay";
import { readChapter } from "@/data/bibleRepository";
import { getKnownBibleTranslation } from "@/data/journalRepository";
import type { VerseOfDay } from "@/hooks/useVerseOfDay";
import { knownPrayer, lookForPrayer, subscribeGuidedPrayer } from "@/services/guidedPrayer";
import { retryReadings, startPrayer, stopReadings } from "@/services/readingPlayer";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";
import type { BibleTranslation, GuidedPrayerMoment, GuidedPrayerResponse } from "@/types";
import { passageReference, passageText } from "@/utils/bible";
import { prayerKey } from "@/utils/guidedPrayer";
import { verseOfDayFor } from "@/utils/verseOfDay";

function useKnownPrayer(place: VersePlace | null): GuidedPrayerResponse | null {
  return useSyncExternalStore(subscribeGuidedPrayer, () => (place === null ? null : knownPrayer(place)));
}

// Whether the verse on the Bible home's card has a guided prayer (prompt 58): it does once one is known for its passage. It is looked for
// when the verse is ready, when the home takes focus, when the app returns to the front and when the connection returns; what this session
// knows already is not asked again (services/guidedPrayer.ts).
export function useHasPrayer(verse: VerseOfDay | null): boolean {
  const place = verse?.place ?? null;
  const canSend = useOfflineStore(selectCanSend);
  useFocusEffect(
    useCallback(() => {
      if (place === null) return undefined;
      void lookForPrayer(place);
      const appState = AppState.addEventListener("change", (status) => {
        if (status === "active") void lookForPrayer(place);
      });
      return () => appState.remove();
    }, [place]),
  );
  useEffect(() => {
    if (place !== null && canSend) void lookForPrayer(place);
  }, [place, canSend]);
  return useKnownPrayer(place) !== null;
}

// What the prayer's screen shows (prompt 58, step 4):
//
//   preparing    its opening is on its way
//   playing      a part or a silence is heard; `waiting` while a later part is late
//   paused       the person, or another sound, paused it
//   offline      a part could not be had because the phone has no connection
//   failed       a part could not be had or played
//   unavailable  the server has no such prayer now, or has switched them off: its words leave the screen
//   over         its closing has been heard
export type PrayerStatus = "preparing" | "playing" | "paused" | "offline" | "failed" | "unavailable" | "over";

// The day's verse as the screen shows it: its reference, and its words once the chapter has been read, in the person's translation.
export type PrayerVerse = { reference: string; text: string | null; translation: BibleTranslation | null };

export type GuidedPrayerView = {
  verse: PrayerVerse;
  moments: readonly GuidedPrayerMoment[];
  status: PrayerStatus;
  waiting: boolean;
  // The moment heard, by its place among the moments.
  at: number;
  retry: () => void;
};

// The verse's words, from the chapter kept on the phone or the server's, asked again when the connection returns.
function useVerseWords(place: VersePlace, reference: string): PrayerVerse {
  const canSend = useOfflineStore(selectCanSend);
  const [verse, setVerse] = useState<PrayerVerse>({ reference, text: null, translation: null });
  const isRead = verse.text !== null;
  useEffect(() => {
    if (isRead) return undefined;
    let left = false;
    void readChapter(place.book, place.chapter, getKnownBibleTranslation()).then((result) => {
      if (left || !result.ok) return;
      const text = passageText(result.data.blocks, place.first, place.last);
      setVerse({ reference, text, translation: result.data.translation });
    });
    return () => {
      left = true;
    };
  }, [place, reference, canSend, isRead]);
  return verse;
}

// The guided prayer of a date, for its screen. The prayer starts as the screen opens and ends when it is left. The words it opened with stay
// on it, also when the day turns while it plays and the home has gone on to the next day's.
export function useGuidedPrayer(date: string): GuidedPrayerView {
  const [place] = useState(() => verseOfDayFor(date));
  const key = prayerKey(place);
  const reference = passageReference(place.book, place.chapter, place.first, place.last);
  const verse = useVerseWords(place, reference);
  const known = useKnownPrayer(place);
  const [words, setWords] = useState(known);
  if (known !== null && known !== words) setWords(known);
  // Why there is nothing to play, when the words themselves could not be had.
  const [missing, setMissing] = useState<"offline" | "unavailable" | null>(null);

  const isHere = useRef(false);
  const begin = useCallback(() => {
    const online = selectCanSend(useOfflineStore.getState());
    void lookForPrayer(place).then(() => {
      // Left while the words were on their way: nothing begins behind the person's back.
      if (!isHere.current) return;
      const found = knownPrayer(place);
      if (found === null) setMissing(online ? "unavailable" : "offline");
      else void startPrayer({ prayer: place, date, reference, ...found });
    });
  }, [place, date, reference]);
  useEffect(() => {
    isHere.current = true;
    begin();
    return () => {
      isHere.current = false;
      // Another listen may have taken the player since.
      if (useReadingPlayerStore.getState().prayer === key) stopReadings();
    };
  }, [begin, key]);

  const isLoaded = useReadingPlayerStore((state) => state.prayer === key);
  const heard = useReadingPlayerStore((state) => state.status);
  const buffering = useReadingPlayerStore((state) => state.isBuffering);
  const position = useReadingPlayerStore((state) => state.position);
  const nothingHeard = useReadingPlayerStore((state) => state.position === 0 && state.positionMs === 0);
  const waiting = heard === "loading" || (heard === "playing" && buffering);
  let status: PrayerStatus = "preparing";
  if (missing !== null) status = missing;
  else if (isLoaded && heard === "done") status = "over";
  else if (isLoaded && (heard === "offline" || heard === "failed" || heard === "unavailable" || heard === "paused")) status = heard;
  else if (isLoaded && !(waiting && nothingHeard)) status = "playing";

  return {
    verse,
    moments: status === "unavailable" || words === null ? [] : words.moments,
    status,
    waiting,
    at: isLoaded ? (position ?? 0) : 0,
    // Words that are gone are asked for anew; a part that could not be had is asked for again.
    retry: () => {
      if (status !== "unavailable" && missing === null) return retryReadings();
      setMissing(null);
      begin();
    },
  };
}
