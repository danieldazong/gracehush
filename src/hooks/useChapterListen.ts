import { useEffect, useRef } from "react";

import { copy } from "@/constants/copy";
import { startReadings, stopReadings } from "@/services/readingPlayer";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";
import type { BibleTranslation } from "@/types";
import type { ChapterPlace } from "@/utils/bible";
import { chapterHeard, chapterListen } from "@/utils/bibleListen";
import type { DayToPlay } from "@/utils/readingAudio";

const keyOf = (place: ChapterPlace | null): string | null => (place === null ? null : `${place.bookId}/${place.chapter}`);

// The open chapter read aloud (2026-12-28): the Bible tab's Listen, and a chapter's opened over the tabs. `mine` is true while the voice
// reads the chapter on the page. The page and the voice then stay together: when the voice goes on to the next chapter the page follows
// (`onFollow`); when the person turns the page the voice goes with them while it speaks, and a paused one is let go. Another
// translation does not end it since 2026-12-29: the voice goes on in it from the verse it was at (hooks/useListenCarry.ts, which takes
// `listenIn`). `translation` is the one the page's words are in. A chapter another page plays, a plan's day and a prayer are not this
// page's: its button then starts its own.
export function useChapterListen(
  place: ChapterPlace | null,
  bookName: string | null,
  translation: BibleTranslation,
  onFollow: (place: ChapterPlace) => void,
): { mine: boolean; start: () => void; listenIn: (translation: BibleTranslation) => DayToPlay | null } {
  const planId = useReadingPlayerStore((state) => state.planId);
  const day = useReadingPlayerStore((state) => state.day);
  const position = useReadingPlayerStore((state) => state.position);
  const loaded = useReadingPlayerStore((state) => state.status !== "idle" && state.status !== "done");
  const heard = loaded ? chapterHeard({ planId, day, position }) : null;
  const placeKey = keyOf(place);
  const heardKey = keyOf(heard);
  const mine = placeKey !== null && placeKey === heardKey;
  // Which listen it is: one begun somewhere else is not this page's to follow.
  const listenKey = heard === null ? null : day;

  const listenAt = (from: ChapterPlace | null, read = translation) =>
    from === null || bookName === null
      ? null
      : chapterListen(from, (chapter) => copy.bible.place(bookName, chapter), copy.bible.translations.names[read]);
  const start = () => {
    const listen = listenAt(place);
    if (listen !== null) void startReadings(listen);
  };

  // What this page and the voice were at when they were last looked at: whoever moved since is followed by the other.
  const seen = useRef({ place: placeKey, heard: heardKey, listen: listenKey });
  useEffect(() => {
    const before = seen.current;
    seen.current = { place: placeKey, heard: heardKey, listen: listenKey };
    const wasMine = before.place !== null && before.place === before.heard;
    if (!wasMine) return;
    const speaking = ["playing", "loading"].includes(useReadingPlayerStore.getState().status);
    if (before.place !== placeKey) {
      // The person turned the page.
      const listen = speaking ? listenAt(place) : null;
      if (listen === null) stopReadings();
      else void startReadings(listen);
    } else if (heard !== null && before.heard !== heardKey && before.listen === listenKey) {
      // The voice went on to the next chapter of the same listen.
      onFollow(heard);
    }
  });

  return { mine, start, listenIn: (read) => listenAt(place, read) };
}
