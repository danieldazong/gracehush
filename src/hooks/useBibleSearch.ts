import { useEffect, useState } from "react";

import { BIBLE_SEARCH_DEBOUNCE_MS } from "@/constants/app";
import type { BibleBookInfo } from "@/constants/bibleBooks";
import { matchCrisisGroup } from "@/constants/heavyPhrases";
import type { ReadingPlanInfo } from "@/constants/readingPlans";
import { type FoundVerses, searchVerses } from "@/db/bibleText";
import { openWholeBible } from "@/services/wholeBible";
import type { WholeBible } from "@/store/wholeBibleStore";
import type { BibleTranslation } from "@/types";
import { bibleBook, findBooks, type TypedPlace, typedPlace } from "@/utils/bible";
import { findPlans } from "@/utils/bibleSearch";

const BOOKS_AT_MOST = 4;
// While the Bible is still coming, the verses are looked for again each time this many more books are there.
const BOOKS_A_LOOK = 8;

export type BibleSearch = {
  // Whether what was typed holds a plain statement about the person's own life: the quiet help line stands above the results, which
  // do not change.
  help: boolean;
  // The passage the text names, or the book that has no such chapter.
  place: TypedPlace | null;
  books: readonly BibleBookInfo[];
  plans: readonly ReadingPlanInfo[];
  // The verses last found in this translation; the ones before stay until the new ones come. Null before the first. While the
  // Bible is still coming they are those of the books already there, and only the ones with every word: another may be on its way.
  verses: FoundVerses | null;
  // The verses are those of the text as it stands, in the whole Bible.
  settled: boolean;
};

type Found = { text: string; translation: BibleTranslation; whole: boolean; verses: FoundVerses };

// What the Bible's search finds (prompt 53). The passage, the books and the plans at once, whatever is kept; the verses a moment
// after the last letter, on SQLite's own thread, from what the phone has of the Bible (`bible`), and only the newest search's answer
// is shown. What is typed stays in the screen that calls this and here: never a param, a log line, an event or a request.
export function useBibleSearch(typed: string, translation: BibleTranslation, bible: WholeBible | null): BibleSearch {
  const text = typed.trim();
  const [found, setFound] = useState<Found | null>(null);
  // An emptied field forgets the list, so the next search does not begin with it.
  if (text === "" && found !== null) setFound(null);

  const phase = bible?.phase ?? null;
  const look = bible?.phase === "getting" ? Math.floor(bible.stored / BOOKS_A_LOOK) : 0;
  useEffect(() => {
    if (phase === null || text === "") return undefined;
    const whole = phase === "kept";
    let newest = true;
    const timer = setTimeout(() => {
      void searchVerses(translation, text).then((verses) => {
        if (!newest) return;
        if (verses !== null) setFound({ text, translation, whole, verses });
        // The Bible's file is gone, or could not be read: it is brought again.
        else if (whole) void openWholeBible(translation, true);
      });
    }, BIBLE_SEARCH_DEBOUNCE_MS);
    return () => {
      newest = false;
      clearTimeout(timer);
    };
  }, [text, translation, phase, look]);

  const place = typedPlace(text);
  const book = place !== null && "noChapter" in place ? bibleBook(place.bookId) : null;
  const current = found?.translation === translation && (found.whole || found.verses.how === "all") ? found : null;
  return {
    help: matchCrisisGroup(text) === "self",
    place,
    books: book !== null ? [book] : text === "" ? [] : findBooks(text).slice(0, BOOKS_AT_MOST),
    plans: findPlans(text),
    verses: current?.verses ?? null,
    settled: current !== null && current.whole && current.text === text,
  };
}
