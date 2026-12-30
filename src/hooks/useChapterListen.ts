import { useEffect, useRef } from "react";

import { copy } from "@/constants/copy";
import { startReadings, stopReadings } from "@/services/readingPlayer";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";
import type { BibleTranslation } from "@/types";
import { bibleBook, type ChapterPlace, nextChapter, previousChapter } from "@/utils/bible";
import { chapterHeard, chapterListen } from "@/utils/bibleListen";
import type { DayToPlay } from "@/utils/readingAudio";

const keyOf = (place: ChapterPlace | null): string | null => (place === null ? null : `${place.bookId}/${place.chapter}`);

// The open chapter read aloud (2026-12-28): the Bible tab's Listen, and a chapter's opened over the tabs. `mine` is true while the voice
// reads the chapter on the page. The page and the voice then stay together: when the voice goes on to the next chapter the page follows
// (`onFollow`); when the person turns the page the voice goes with them while it speaks, and a paused one is let go. Another
// translation does not end it since 2026-12-29: the voice goes on in it from the verse it was at (hooks/useListenCarry.ts, which takes
// `listenIn`). `translation` is the one the page's words are in. A chapter another page plays, a plan's day and a prayer are not this
// page's: its button then starts its own. `before` and `after` (2026-12-30, the lead) are the player's two arrows where the listen
// loaded ends: a new one begins at the chapter before or after, into the next book as the page's own links go, and the page goes with
// it. A voice that speaks speaks on there; a paused one is loaded there in silence, and is not let go.
export function useChapterListen(
  place: ChapterPlace | null,
  bookName: string | null,
  translation: BibleTranslation,
  onFollow: (place: ChapterPlace) => void,
): {
  mine: boolean;
  start: () => void;
  listenIn: (translation: BibleTranslation) => DayToPlay | null;
  before: (() => void) | null;
  after: (() => void) | null;
} {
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

  const listenAt = (from: ChapterPlace | null, read = translation) => {
    // The open book as its page names it; another one by its own name.
    const name = from === null ? null : from.bookId === place?.bookId ? bookName : (bibleBook(from.bookId)?.name ?? null);
    return from === null || name === null
      ? null
      : chapterListen(from, (chapter) => copy.bible.place(name, chapter), copy.bible.translations.names[read]);
  };
  const start = () => {
    const listen = listenAt(place);
    if (listen !== null) void startReadings(listen);
  };
  const goTo = (to: ChapterPlace | null) => {
    const listen = listenAt(to);
    if (to === null || listen === null) return null;
    return () => {
      const paused = useReadingPlayerStore.getState().status === "paused";
      // The player says where it is at once, so the page that follows finds the voice there already.
      void startReadings(listen, paused ? { position: to.chapter, part: 1, at: 0, before: 0, translation, paused } : undefined);
      onFollow(to);
    };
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
      // The two went together, by the player's own arrows: there is nothing to take along.
      if (heardKey === placeKey) return;
      // The person turned the page.
      const listen = speaking ? listenAt(place) : null;
      if (listen === null) stopReadings();
      else void startReadings(listen);
    } else if (heard !== null && before.heard !== heardKey && before.listen === listenKey) {
      // The voice went on to the next chapter of the same listen.
      onFollow(heard);
    }
  });

  return {
    mine,
    start,
    listenIn: (read) => listenAt(place, read),
    before: goTo(place === null ? null : previousChapter(place)),
    after: goTo(place === null ? null : nextChapter(place)),
  };
}
